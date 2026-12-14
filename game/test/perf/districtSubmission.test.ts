import {describe,expect,it,vi} from 'vitest';
import {
  Box3,BufferAttribute,BufferGeometry,Group,InstancedBufferAttribute,InstancedMesh,Matrix4,
  Mesh,MeshBasicMaterial,Object3D,PCFShadowMap,PerspectiveCamera,Scene,StandardDrawingPipeline,
  Vector3,Vector4,WebGPUCoordinateSystem,WebGLCoordinateSystem,VSMShadowMap,
  type Camera,type Material,type WebGPURenderer
} from 'three/webgpu';
import {disposeDeep} from 'kiln-engine/render';
import {DistrictPipeline,LightEpoch,Page,districtSubmission,planPages} from '../../src/perf/districtSubmission';

type Region=InstancedMesh<BufferGeometry,Material>;
const plain=new MeshBasicMaterial();
const maxSize=1<<27;
const ft=(n:number,w:number,v:number)=>new BufferAttribute(new Float32Array(n*w).fill(v),w);

/** Intentionally tiny disjoint records whose packed order and per-camera
 * order differ. A projection result of false is a cull, not a zero-instance
 * draw in these tests. */
function source(z:number,count=2,wide=false,vertices=3):Region {
  const g=new BufferGeometry();
  g.setAttribute('position',ft(vertices,3,z));
  g.setAttribute('normal',ft(vertices,3,1));
  g.setAttribute('pigment',ft(vertices,3,z/10));
  g.setAttribute('uv',ft(vertices,2,z*2));
  g.setAttribute('alloy',ft(vertices,4,7));
  g.setAttribute('districtWeight',new InstancedBufferAttribute(new Float32Array(count).fill(1),1));
  const ix=wide?new Uint32Array([1,2,0]):new Uint16Array([1,2,0]);
  g.setIndex(new BufferAttribute(ix,1));
  g.computeBoundingBox();g.computeBoundingSphere();
  const draw=new InstancedMesh(g,plain,count);
  for (let i=0;i<count;i++) draw.setMatrixAt(i,new Matrix4().makeTranslation(i+z,z,0));
  draw.castShadow=draw.receiveShadow=true;
  draw.matrixAutoUpdate=draw.matrixWorldAutoUpdate=false;
  draw.intersectsFrustum=()=>true;
  return draw;
}
function page(sources:Region[]) {
  const plans=planPages(sources,maxSize);
  expect(plans).toHaveLength(1);
  return new Page(plans[0],0);
}
function camera() {
  const c=new PerspectiveCamera(90,1,.1,120);
  c.coordinateSystem=WebGPUCoordinateSystem;
  c.updateProjectionMatrix();
  c.updateMatrixWorld();
  return c;
}
function mockRenderer(supported=true) {
  return {
    drawingPipeline:new StandardDrawingPipeline(),
    backend:{isWebGPUBackend:true,device:{limits:{maxBufferSize:maxSize},features:{
      has:(feature:string)=>supported&&feature==='indirect-first-instance',
    }}},
    sortObjects:true,shadowMap:{type:PCFShadowMap},
  } as unknown as WebGPURenderer;
}
type Draw={
  id:number;object:Object3D;geometry:BufferGeometry;material:Material;
  z:number;renderOrder:number;groupOrder:number;group:{offsets:number[]}|null;
  clippingContext:unknown;
};
function registry(camera:Camera) {
  const opaque:Draw[]=[];
  return {camera,opaque,
    begin(){opaque.length=0;},finish(){},
    push(object:Object3D,geometry:BufferGeometry,material:Material,groupOrder:number,z:number,
      group:Draw['group'],clippingContext:unknown) {
      opaque.push({id:object.id,object,geometry,material,groupOrder,z:camera.reversedDepth?-z:z,
        group,clippingContext,renderOrder:object.renderOrder});
    },
    sort(){opaque.sort((a,b)=>a.groupOrder-b.groupOrder||a.renderOrder-b.renderOrder||a.z-b.z||a.id-b.id);}
  };
}
function submit(pipe:DistrictPipeline,scene:Scene,cam:Camera) {
  const list=registry(cam);
  pipe.begin(cam,{});
  pipe.beginRenderList(list);
  pipe.project(scene,cam,0,list,null!);
  pipe.finishRenderList(list);
  list.sort();
  return list.opaque;
}

describe('Per-light caster cache',()=>{
  it('compares the exact camera transform and depth convention, not a mutable frustum identity',()=>{
    const epoch=new LightEpoch(0),mat=new Matrix4(),cam=camera();
    epoch.select(mat,cam);epoch.select(mat.clone(),cam);
    expect(epoch.version).toBe(1);
    mat.elements[12]+=Number.EPSILON;
    epoch.select(mat,cam);
    expect(epoch.version).toBe(2);
    cam.coordinateSystem=WebGLCoordinateSystem;
    epoch.select(mat,cam);
    expect(epoch.version).toBe(3);
    Object.defineProperty(cam,'reversedDepth',{value:true});
    epoch.select(mat,cam);
    expect(epoch.version).toBe(4);
  });
  it('changes only the recalculated caster or light, including a count-only contraction',()=>{
    const a=source(-9),b=source(-6),sun=camera(),work=camera(),eye=camera();
    const testA=vi.spyOn(a,'intersectsFrustum'),testB=vi.spyOn(b,'intersectsFrustum');
    const pipeline=new DistrictPipeline([sun,work],[a,b],[],true);
    pipeline.renderer=mockRenderer();
    function query(cam:Camera) {
      pipeline.begin(cam,{});
      expect(pipeline.isCulled(a,cam)).toBe(false);
      expect(pipeline.isCulled(b,cam)).toBe(false);
    }
    query(sun);query(work);query(sun);query(work);
    expect([testA.mock.calls.length,testB.mock.calls.length]).toEqual([2,2]);
    a.count=1;
    query(sun);query(work);query(work);
    expect([testA.mock.calls.length,testB.mock.calls.length]).toEqual([4,2]);
    b.instanceMatrix.needsUpdate=true;
    query(work);query(sun);
    expect([testA.mock.calls.length,testB.mock.calls.length]).toEqual([4,4]);
    sun.position.x+=.125;sun.updateMatrixWorld();
    query(sun);query(work);
    expect([testA.mock.calls.length,testB.mock.calls.length]).toEqual([5,5]);
    query(eye);query(eye);
    expect([testA.mock.calls.length,testB.mock.calls.length]).toEqual([7,7]);
  });
  it('does not suppress warm-up draws, dynamic objects or VSM shadow receivers',()=>{
    const sourceA=source(-8),dynamic=source(-6),sun=camera();
    sourceA.castShadow=false;
    const pipeline=new DistrictPipeline([sun],[sourceA],[],true);
    const renderer=mockRenderer();
    pipeline.renderer=renderer;
    pipeline.begin(sun,{});
    expect(pipeline.isCulled(sourceA,sun)).toBe(true);
    sourceA.frustumCulled=false;
    expect(pipeline.isCulled(sourceA,sun)).toBe(false);
    sourceA.frustumCulled=true;
    const test=vi.spyOn(dynamic,'intersectsFrustum');
    pipeline.isCulled(dynamic,sun);pipeline.isCulled(dynamic,sun);
    expect(test).toHaveBeenCalledTimes(2);
    renderer.shadowMap.type=VSMShadowMap;
    pipeline.begin(sun,{});
    expect(pipeline.isCulled(sourceA,sun)).toBe(false);
  });
  it('uses the current projection when a moving caster replaces a fixed binding',()=>{
    const s=source(-4),spot=camera();
    let box=new Box3(new Vector3(0,0,-7),new Vector3(.8,.6,-6));
    s.intersectsFrustum=f=>f.intersectsBox(box);
    const pipeline=new DistrictPipeline([spot],[s],[],true);
    pipeline.renderer=mockRenderer();
    pipeline.begin(spot,{});
    expect(pipeline.isCulled(s,spot)).toBe(false);
    box=box.translate(new Vector3(40,0,0));
    s.instanceMatrix.needsUpdate=true;
    expect(pipeline.isCulled(s,spot)).toBe(true);
    s.intersectsFrustum=()=>true;
    expect(pipeline.isCulled(s,spot)).toBe(false);
  });
});

describe('Native district command ranges',()=>{
  it('preserves the complete float32 layout and all original uint16 values beyond the 65535th vertex',()=>{
    const a=source(-3,4,false,39000),b=source(-6,2,false,39000);
    const priorA=a.geometry.getAttribute('pigment').array.slice();
    const priorB=b.geometry.getAttribute('pigment').array.slice();
    const result=page([a,b]);
    expect(result.draw.geometry.index!.array).toBeInstanceOf(Uint16Array);
    expect([...result.draw.geometry.index!.array]).toEqual([1,2,0,1,2,0]);
    const pigment=result.draw.geometry.getAttribute('pigment').array;
    expect(pigment.length).toBe(78000*3);
    expect(pigment.every((v,i)=>v===(i<priorA.length?priorA[i]:priorB[i-priorA.length]))).toBe(true);
    expect([...result.words]).toEqual([3,4,0,0,0,3,2,3,39000,4]);
    expect(a.geometry.getAttribute('pigment').array.length).toBe(0);
    expect(b.geometry.index!.array.length).toBe(0);
    expect(b.geometry.boundingBox!.min.z).toBe(-6);
  });
  it('preserves native index types and splits under device limits without degrading material',()=>{
    const a=source(-8,1),b=source(-9,1),c=source(-8,1,true);
    const plans=planPages([a,c,b],maxSize);
    expect(plans.map(p=>p.sources.length)).toEqual([2,1]);
    expect(plans.map(p=>p.short)).toEqual([true,false]);
    expect(planPages([a,b],96)).toHaveLength(2);
    expect(planPages([a,b],32)).toHaveLength(0);
    const wide=new Page(plans[1],0);
    expect(wide.draw.geometry.index!.array).toBeInstanceOf(Uint32Array);
    expect(wide.draw.material).toBe(c.material);
  });
  it('performs all preflight validation before transferring any storage',()=>{
    const a=source(-8),b=source(-3);
    b.matrix.makeTranslation(0,1,0);
    expect(planPages([a,b],maxSize)).toHaveLength(0);
    expect(a.geometry.getAttribute('position').array.length).toBe(9);
    b.matrix.identity();
    b.geometry.deleteAttribute('districtWeight');
    expect(planPages([a,b],maxSize)).toHaveLength(0);
    expect(planPages([a,a],maxSize)).toHaveLength(0);
  });
  it('accumulates pending edits and uploads only changed substreams',()=>{
    const a=source(-5,2),b=source(-7,3),c=source(-9,4),p=page([a,b,c]);
    const matrix=p.draw.instanceMatrix;
    matrix.clearUpdateRanges();
    p.weights.clearUpdateRanges();p.indirect.clearUpdateRanges();
    const before=[matrix.version,p.weights.version,p.indirect.version];
    p.sync();
    expect([matrix.version,p.weights.version,p.indirect.version]).toEqual(before);
    b.count=1;
    p.sync();
    expect(matrix.version).toBe(before[0]);
    expect(p.weights.version).toBe(before[1]);
    expect(p.words[6]).toBe(1);
    expect(p.indirect.updateRanges).toEqual([{start:6,count:1}]);
    const values=b.geometry.getAttribute('districtWeight') as InstancedBufferAttribute;
    values.setX(0,-.25);
    values.needsUpdate=true;
    c.setMatrixAt(2,new Matrix4().makeTranslation(-15,11,6));c.instanceMatrix.needsUpdate=true;
    p.sync();
    expect(p.weights.array[2]).toBe(-.25);
    expect(p.weights.updateRanges).toEqual([{start:2,count:3}]);
    expect(matrix.updateRanges).toEqual([{start:5*16,count:4*16}]);
    a.setMatrixAt(0,new Matrix4().makeTranslation(9,7,5));a.instanceMatrix.needsUpdate=true;
    p.sync();
    expect(matrix.updateRanges).toEqual([{start:0,count:9*16}]);
    const m=new Matrix4();
    p.draw.getMatrixAt(7,m);
    expect(new Vector3().setFromMatrixPosition(m).toArray()).toEqual([-15,11,6]);
  });
  it('combines only adjacent sorted submissions and preserves an interleaved object exactly',()=>{
    const a=source(-8),b=source(-4),c=source(-9),d=source(-2),e=source(-3);
    const middle=source(-5);
    const p=page([a,b,c,d,e]);
    const cam=camera(),scene=new Scene();
    scene.add(p.draw,middle);
    const pipeline=new DistrictPipeline([],[],[p],false);
    pipeline.renderer=mockRenderer();
    const rendered=submit(pipeline,scene,cam);
    const list=[a,b,c,d,e,middle].sort((x,y)=>{
      const depth=(m:Region)=>{
        const v=m.geometry.boundingSphere!.center;
        return new Vector4(v.x,v.y,v.z,1).applyMatrix4(cam.projectionMatrix).z;
      };
      return depth(x)-depth(y)||x.id-y.id;
    });
    const emitted=rendered.flatMap(item=>item.group?
      item.group.offsets.map(offset=>p.slots[offset/20].source):[item.object]);
    expect(emitted.map(s=>s.id)).toEqual(list.map(s=>s.id));
    expect(rendered.map(v=>v.object.id)).toEqual([p.draw.id,middle.id,p.draw.id]);
    expect(rendered[0].group!.offsets).toEqual([60,80,20]);
    expect(rendered[2].group!.offsets).toEqual([0,40]);
  });
  it('retains the primary offsets during a nested light draw and reports native counts, not groups',()=>{
    const a=source(-6,2),b=source(-3,4);
    b.castShadow=false;
    const p=page([a,b]),cam=camera(),sun=camera(),scene=new Scene();
    scene.add(p.draw);
    const pipeline=new DistrictPipeline([sun],[a,b],[p],true);
    pipeline.renderer=mockRenderer();
    const primary=submit(pipeline,scene,cam)[0];
    const shadow=submit(pipeline,scene,sun)[0];
    const counts:number[]=[];
    const mock={info:{update:(_o:Mesh,n:number,instances:number)=>counts.push(n*instances/3)}};
    const begin=(item:Draw)=>p.draw.onBeforeRender(mock as never,scene,cam,item.geometry,item.material,item.group as never);
    const end=(item:Draw)=>p.draw.onAfterRender(mock as never,scene,cam,item.geometry,item.material,item.group as never);
    begin(primary);
    expect(p.draw.geometry.indirectOffset).toEqual([20,0]);
    begin(shadow);
    expect(p.draw.geometry.indirectOffset).toEqual([0]);
    end(shadow);
    expect(p.draw.geometry.indirectOffset).toEqual([20,0]);
    end(primary);
    expect(p.draw.geometry.indirectOffset).toEqual([]);
    expect(counts).toEqual([2,4,2]);
  });
  it('does not override an unsupported adapter or custom renderer, and releases the installed pipeline',()=>{
    const root=new Group(),scene=new Scene(),s=source(-2);
    root.add(s);scene.add(root);
    const unsupported=mockRenderer(false);
    const first=districtSubmission(unsupported,scene,root,[s],{pages:true,memoize:false});
    expect(first.stats().packed).toBe(0);
    expect(root.children[0]).toBe(s);
    const renderer=mockRenderer();
    class Custom extends StandardDrawingPipeline {}
    const other=renderer.drawingPipeline=new Custom();
    const held=districtSubmission(renderer,scene,root,[s],{pages:true,memoize:true});
    expect(held.stats().packed).toBe(0);
    expect(renderer.drawingPipeline).toBe(other);
    const previous=renderer.drawingPipeline=new StandardDrawingPipeline();
    const packed=districtSubmission(renderer,scene,root,[s],{pages:true,memoize:true});
    expect(packed.stats().packed).toBe(1);
    expect(root.children[0]).not.toBe(s);
    const indirect=(root.children[0] as Region).geometry.indirect!;
    const drop=vi.spyOn(indirect,'dispose');
    packed.dispose();
    expect(renderer.drawingPipeline).toBe(previous);
    disposeDeep(root,{material:false});
    expect(drop).toHaveBeenCalledOnce();
  });
});
