import {describe,it,expect,vi} from 'vitest';
import {
  Box3,BufferAttribute,BufferGeometry,Frustum,Group,InstancedBufferAttribute,
  InstancedBufferGeometry,InstancedMesh,Matrix4,Mesh,MeshBasicMaterial,NodeMaterial,
  PerspectiveCamera,Scene,Vector3,WebGPUCoordinateSystem,
} from 'three/webgpu';
import {float} from 'three/tsl';
import {Skin} from '../../src/world/fabricator';
import {Page,planPages,type CameraList,type DrawItem} from '../../src/perf/districtSubmission';
import {PoseWindow} from '../../src/perf/poseWindow';
import {InstanceWindow} from '../../src/perf/passBounds';
import {CompleteDepth} from '../../src/perf/completeDepth';

function view(x:number):Frustum {
  const c=new PerspectiveCamera(64,1,.1,100);
  c.position.x=x;
  c.coordinateSystem=WebGPUCoordinateSystem;
  c.updateProjectionMatrix();
  c.updateMatrixWorld();
  return new Frustum().setFromProjectionMatrix(
    new Matrix4().multiplyMatrices(c.projectionMatrix,c.matrixWorldInverse),c.coordinateSystem,c.reversedDepth);
}
const front=view(0),water=view(40),neither=view(80);
const unit=new Box3(new Vector3(-.5,-.5,-.5),new Vector3(.5,.5,.5));

function props(xs:number[],values=xs.map(()=>1)) {
  const g=new BufferGeometry();
  for(const [name,n] of [['position',3],['uv',2],['normal',3],['alloy',4],['pigment',3]] as const) {
    const array=new Float32Array(3*n);
    if(name==='alloy')array.fill(Skin.Alloy);
    g.setAttribute(name,new BufferAttribute(array,n));
  }
  g.setIndex([0,1,2]);g.computeBoundingBox();g.computeBoundingSphere();
  const weight=new InstancedBufferAttribute(new Float32Array(values),1);
  g.setAttribute('districtWeight',weight);
  const material=new NodeMaterial();
  material.name='Alloy / Galvanic';
  material.maskNode=float(1).greaterThan(.5);
  const mesh=new InstancedMesh(g,material,xs.length);
  mesh.receiveShadow=mesh.castShadow=true;
  mesh.matrixAutoUpdate=mesh.matrixWorldAutoUpdate=false;
  const bounds=new InstanceWindow(mesh);
  function place(i:number,x:number) {
    const m=new Matrix4().makeTranslation(x,i/10,-8);
    bounds.install(i,m,unit.clone().applyMatrix4(m));
  }
  xs.forEach((x,i)=>place(i,x));
  bounds.commit(xs.length);
  const plans=planPages([mesh],1<<23,3);
  expect(plans).toHaveLength(1);
  const page=new Page(plans[0],0,false,true);
  const compact=page.compact!;
  const select=(bank:1|2,f:Frustum)=>{
    compact.use(bank);
    const at=compact.select(page.slots[0],f);
    compact.commit();
    return at;
  };
  const decode=(offset:number)=>{
    const k=offset/4,first=page.words[k+4],count=page.words[k+1];
    const m=new Matrix4();
    return Array.from({length:count},(_,i)=>{
      page.draw.getMatrixAt(first+i,m);
      return [m.elements[12],Math.round(10*m.elements[13]),page.weights.array[first+i]];
    });
  };
  return {mesh,page,weight,place,bounds,select,decode,material};
}

describe('Single-draw camera-local placement banks',()=>{
  it('keeps noncontiguous survivors in original order, including signed dissolve weights',()=>{
    const {page,select,decode}=props([0,40,1,41,2],[1,-.625,.25,1,-1]);
    const master=decode(0);
    const primary=select(1,front);
    const mirror=select(2,water);
    expect([primary,mirror]).toEqual([20,40]);
    expect(decode(primary)).toEqual([[0,0,1],[1,2,.25],[2,4,-1]]);
    expect(decode(mirror)).toEqual([[40,1,-.625],[41,3,1]]);
    expect(decode(0)).toEqual(master);
    expect(page.words[4]).toBe(0);
    expect(page.words[9]).toBe(5);
    expect(page.words[14]).toBe(10);
    expect(page.words.length).toBe(15);
  });
  it('reuses contiguous spans without copying and fails open for a changed source or no proof',()=>{
    const {page,mesh,select,decode}=props([41,0,1,2,42]);
    const v=page.draw.instanceMatrix.version;
    expect(decode(select(1,front)).map(r=>r[1])).toEqual([1,2,3]);
    expect(page.words[9]).toBe(1);
    expect(page.draw.instanceMatrix.version).toBe(v);
    expect(select(2,neither)).toBe(0);
    mesh.frustumCulled=false;
    expect(select(1,front)).toBe(0);
    mesh.frustumCulled=true;
    mesh.intersectsFrustum=()=>true;
    expect(select(1,front)).toBe(0);
  });
  it('unions pending uploads and refreshes both matrix and coverage on a recycled slot',()=>{
    const {page,select,decode,weight,bounds,place}=props([0,40,1,41]);
    const attrs=[page.draw.instanceMatrix,page.weights,page.indirect];
    select(1,front);select(2,water);
    // Even before either view reaches Three, all pending changes must
    // fit into the one queued range per driver stream.
    expect(attrs[0].updateRanges).toEqual([{start:0,count:10*16}]);
    expect(attrs[1].updateRanges).toEqual([{start:0,count:10}]);
    expect(attrs[2].updateRanges).toEqual([{start:6,count:9}]);
    attrs.forEach(a=>a.clearUpdateRanges());
    const versions=attrs.map(a=>a.version);
    select(1,front);select(2,water);
    expect(attrs.map(a=>a.version)).toEqual(versions);
    place(2,3);bounds.commit(4);
    weight.setX(2,-.75);weight.needsUpdate=true;
    page.sync();
    expect(decode(select(1,front))).toEqual([[0,0,1],[3,2,-.75]]);
    expect(attrs[0].updateRanges).toEqual([{start:0,count:6*16}]);
    expect(attrs[1].updateRanges).toEqual([{start:0,count:6}]);
    expect(decode(select(2,water))).toEqual([[40,1,1],[41,3,1]]);
  });
  it('uses the live compacted weights for the exact prepass, not stale master coverage',()=>{
    const {page,material,select}=props([0,40,1,41],[1,.625,-1,1]);
    const root=new Group();root.add(page.draw);
    const depth=new CompleteDepth(root,[page]);
    function mask(offset:number) {
      const item:DrawItem={object:page.draw,geometry:page.draw.geometry,material,id:page.draw.id,
        groupOrder:0,renderOrder:0,z:0,clippingContext:null,group:{offsets:[offset]}};
      const list:CameraList={camera:new PerspectiveCamera(),opaque:[item],sort(){}};
      depth.prepare(list);
      return list.opaque[1].material.name;
    }
    expect(mask(select(1,front))).toBe('Complete depth / position');
    expect(mask(select(2,water))).toBe('Complete depth / coverage');
    expect(mask(0)).toBe('Complete depth / coverage');
    depth.dispose();
  });
});

function cast(xs:number[]){
  const n=xs.length;
  const addr=new InstancedBufferAttribute(new Float32Array(n*6),2);
  function wrap(index:number[]){
    const g=new InstancedBufferGeometry();
    g.setAttribute('_address',addr);
    g.setIndex(index);
    g.instanceCount=n;
    return g;
  }
  const geometry=wrap([0,2,1,1,2,3]),material=new MeshBasicMaterial();
  const mesh=new Mesh(geometry,material);
  const window=new PoseWindow(addr,mesh);
  const bounds=new Box3();
  const atlas=new Float32Array(24*n);
  const hull=new Float32Array([0,0,0,.5,.5,.5]);
  for(let i=0;i<n;i++){
    addr.setXY(i,i*97,i%2?.375:-.625);
    new Matrix4().makeTranslation(xs[i],0,-8).toArray(atlas,24*i);
    atlas[24*i+3]=1;
    window.append(bounds,i,hull,atlas,i);
  }
  mesh.userData.visibilityBounds=bounds;
  const info:number[][]=[];
  const fake={info:{update:(_m:Mesh,k:number,count:number)=>info.push([k,count])}};
  const scene=new Scene(),camera=new PerspectiveCamera();
  const start=(group?:unknown)=>mesh.onBeforeRender(fake as never,scene,camera,mesh.geometry,material,group as never);
  const end=(group?:unknown)=>mesh.onAfterRender(fake as never,scene,camera,mesh.geometry,material,group as never);
  return {window,mesh,geometry,wrap,addr,start,end,info};
}

describe('Warden selection and command ordering',()=>{
  it('leaves master rows, both coverage signs and an outer command untouched by nested projections',()=>{
    const {window,mesh,addr,geometry,start,end,info}=cast([0,40,1,41,2]);
    const base=[...addr.array.slice(0,10)];
    expect(PoseWindow.of(mesh)).toBe(window);
    const primary=window.select(front,1),mirror=window.select(water,2);
    expect(primary).toMatchObject({bank:1,kept:3});
    expect(mirror).toMatchObject({bank:2,kept:2});
    expect([...addr.array.slice(0,10)]).toEqual(base);
    expect([...addr.array.slice(10,16)]).toEqual([0,-.625,194,-.625,388,-.625]);
    expect([...addr.array.slice(20,24)]).toEqual([97,.375,291,.375]);
    start(primary);
    expect(geometry.indirectOffset).toEqual([7*20]);
    start(mirror);
    expect(geometry.indirectOffset).toEqual([11*20]);
    start();
    expect(geometry.indirectOffset).toEqual([4*20]);
    end();
    expect(geometry.indirectOffset).toEqual([11*20]);
    end(mirror);
    expect(geometry.indirectOffset).toEqual([7*20]);
    end(primary);
    expect(info).toEqual([[6,5],[6,2],[6,3]]);
  });
  it('keeps the original command during warm-up, partial coverage and unbounded poses',()=>{
    const {window,mesh,geometry}=cast([0,1]);
    expect(window.select(front,1)).toBeUndefined();
    expect(window.select(neither,2)).toBe(false);
    mesh.frustumCulled=false;
    expect(window.select(neither,1)).toBeUndefined();
    mesh.frustumCulled=true;
    window.boxes[1].makeEmpty();
    expect(window.select(neither,2)).toMatchObject({kept:1});
    geometry.instanceCount=1;
    expect(window.select(neither,2)).toBe(false);
    delete mesh.userData.visibilityBounds;
    expect(window.select(neither,1)).toBeUndefined();
  });
  it('changes a streamed index count without rewriting the retired command table',()=>{
    const {window,mesh,geometry,wrap}=cast([0,40]);
    window.select(front,1);
    const original=geometry.indirect!;
    const dispose=vi.spyOn(original,'dispose');
    mesh.geometry=wrap([0,1,2]);
    window.select(water,2);
    expect(mesh.geometry.indirect).not.toBe(original);
    expect(original.array[0]).toBe(6);
    expect(mesh.geometry.indirect!.array[0]).toBe(3);
    expect(dispose).not.toHaveBeenCalled();
    geometry.dispose();
    expect(dispose).toHaveBeenCalledOnce();
  });
});
