import {describe,it,expect,afterEach} from 'vitest';
import {
  Box3,BufferAttribute,BufferGeometry,Float32BufferAttribute,Frustum,InstancedBufferAttribute,
  InstancedBufferGeometry,InstancedMesh,Matrix4,Mesh,MeshBasicMaterial,Plane,Vector3
} from 'three/webgpu';
import {StaticRanges} from '../../src/perf/staticRanges';
import {actorReflection,mirrorGeometry} from '../../src/perf/mirrorSelection';
import {submissionPolicy} from '../../src/perf/picture';

const identity=new Matrix4();
const stride=384*3;
const front=new Frustum().setFromProjectionMatrix(identity);
const piece=(inside:number,away:number,right=false)=>[
  ...Array.from({length:inside},()=>0),
  ...Array.from({length:away},()=>right?5:-5)];
function press(centres:number[],tail=0) {
  const p=[],ix=[];
  for(let b=0;b<centres.length;b++){
    const x=centres[b],base=3*b;
    p.push(x,-.05,0,x+.12,-.05,0,x,.05,0);
    for(let j=0;j<384;j++)ix.push(base,base+1,base+2);
  }
  for(let j=0;j<tail;j++)ix.push(0,1,2);
  const g=new BufferGeometry().setIndex(ix);
  g.setAttribute('position',new Float32BufferAttribute(p,3));
  g.setAttribute('alloy',new Float32BufferAttribute(new Float32Array(4*p.length/3),4));
  g.setAttribute('pigment',new Float32BufferAttribute(new Float32Array(p.length),3));
  const mesh=new Mesh(g,new MeshBasicMaterial());
  mesh.matrixAutoUpdate=mesh.matrixWorldAutoUpdate=false;
  mesh.name='District · Street';
  return mesh;
}
describe('per-camera, immutable triangle interval proof',()=>{
  it('keeps identity draws on an unchanged list and all-visible blocks',()=>{
    const m=press(piece(64,0),67);
    const plan=StaticRanges.forMesh(m)!;
    expect(plan).toBeDefined();
    expect(plan.select({},front,m.material)).toBeUndefined();
    expect(m.geometry.groups).toEqual([]);
    expect(m.geometry.drawRange.count).toBe(Infinity);
    expect(m.geometry.index!.count).toBe(64*stride+67*3);
  });
  it('omits only wholly excluded groups; equality and ambiguous contacts remain',()=>{
    const away=press(piece(0,13)),touch=press([1,1.017,1.023,1]);
    const neither=StaticRanges.forMesh(away)!;
    expect(neither.select({},front,away.material)?.size).toBe(0);
    expect(StaticRanges.forMesh(touch)!.select({},front,touch.material)).toBeUndefined();
    const odd=press([...piece(0,6),NaN,...piece(0,4)]);
    const current=StaticRanges.forMesh(odd)!.select({},front,odd.material)!;
    expect(current.size).toBe(1);
    expect(current.groups[0]).toMatchObject({start:6*stride,count:stride});
  });
  it('splits at 6144+ hidden triangles but never generates a fifth submission',()=>{
    const blocks=Array.from({length:10},()=>piece(1,20)).flat();
    const m=press(blocks,5),r=StaticRanges.forMesh(m)!;
    const list={};
    const view=r.select(list,front,m.material)!;
    expect(view.size).toBe(4);
    for(let i=0;i<3;i++)expect(view.groups[i]).toMatchObject({start:21*i*stride,count:stride});
    expect(view.groups[3].start+view.groups[3].count).toBe(m.geometry.index!.count);
    const short=press([...piece(3,15),1]);
    expect(StaticRanges.forMesh(short)!.select({},front,short.material)).toBeUndefined();
  });
  it('keeps a nested camera from overwriting a parent render-list span',()=>{
    const m=press([...piece(0,21),...piece(4,18,true)]);
    const plan=StaticRanges.forMesh(m)!;
    const parentList={},mirrorList={},shadowList={};
    const main=plan.select(parentList,front,m.material)!;
    expect(main.groups[0]).toEqual({start:21*stride,count:4*stride,materialIndex:0});
    const mirror=plan.select(mirrorList,new Frustum().setFromProjectionMatrix(
      new Matrix4().makeTranslation(5,0,0)),m.material)!;
    const shadow=plan.select(shadowList,new Frustum().setFromProjectionMatrix(
      new Matrix4().makeTranslation(-5,0,0)),m.material)!;
    expect(main.groups[0]).toEqual({start:21*stride,count:4*stride,materialIndex:0});
    expect(mirror.groups[0]).toMatchObject({start:0,count:21*stride});
    expect(shadow.groups[0]).toMatchObject({start:25*stride,count:18*stride});
    expect(mirror.groups[0]).not.toBe(shadow.groups[0]);
    expect(plan.select(parentList,front,m.material)).toBe(main);
  });
  it('fails open on a changed draw range, transform, binding, position or index',()=>{
    const m=press(piece(0,19)),g=m.geometry,plan=StaticRanges.forMesh(m)!;
    expect(plan.select({},front,new MeshBasicMaterial())).toBeUndefined();
    g.drawRange.start=3;
    expect(plan.select({},front,m.material)).toBeUndefined();
    g.drawRange.start=0;m.matrixWorld.makeTranslation(1,2,3);
    expect(plan.select({},front,m.material)).toBeUndefined();
    m.matrixWorld.identity();g.index!.needsUpdate=true;
    expect(plan.select({},front,m.material)).toBeUndefined();
    const newPlan=StaticRanges.forMesh(m)!;
    (g.getAttribute('position') as BufferAttribute).needsUpdate=true;
    expect(newPlan.select({},front,m.material)).toBeUndefined();
    m.material.transparent=true;
    expect(StaticRanges.forMesh(m)).toBeUndefined();
    const instanced=new InstancedMesh(g,new MeshBasicMaterial(),2);
    instanced.name=m.name;instanced.matrixAutoUpdate=instanced.matrixWorldAutoUpdate=false;
    expect(StaticRanges.forMesh(instanced)).toBeUndefined();
  });
  it('retains each intersecting triangle for arbitrary oblique homogeneous half-spaces',()=>{
    const anchors=Array.from({length:153},(_,i)=>Math.sin(i*.071)*21);
    const m=press(anchors);
    const plan=StaticRanges.forMesh(m)!;
    const camera={};
    for(let j=0;j<79;j++) {
      const q=j*.753;
      const clip=new Frustum();
      for(let i=0;i<6;i++)clip.planes[i].copy(new Plane(
        new Vector3(Math.cos(q+i),Math.sin(q*2+i),Math.sin(i-3*q)).normalize(),.62));
      const ranges=plan.select(camera,clip,m.material);
      for(const [i,x] of anchors.entries()) {
        const box=new Box3(new Vector3(x,-.05,0),new Vector3(x+.12,.05,0));
        if(!clip.intersectsBox(box)||!ranges)continue;
        expect(ranges.groups.slice(0,ranges.size).some(r=>
          r.start<=i*stride&&(i+1)*stride<=r.start+r.count)).toBe(true);
      }
    }
  });
});
const safe={...submissionPolicy};
afterEach(()=>{Object.assign(submissionPolicy,safe);});
describe('reflection-only actor submission',()=>{
  it('does nothing when no reduced camera set was selected',()=>{
    const owner=new Mesh(new InstancedBufferGeometry(),new MeshBasicMaterial());
    const address=new InstancedBufferAttribute(new Float32Array(44),4);
    expect(actorReflection(owner,press([1]).geometry,address)).toBeUndefined();
    expect(mirrorGeometry(owner)).toBeUndefined();
  });
  it('references the exact same bone-address rows, without touching the source mesh',()=>{
    const far=press([1]).geometry;
    const near=new InstancedBufferGeometry();near.instanceCount=5;
    const owner=new Mesh(near,new MeshBasicMaterial());
    owner.castShadow=owner.receiveShadow=true;
    const address=new InstancedBufferAttribute(new Float32Array(64),4);
    near.setAttribute('_address',address);
    submissionPolicy.prepareProxy=true;
    const proxy=actorReflection(owner,far,address)!;
    expect(mirrorGeometry(owner)).toBe(proxy);
    expect(proxy.parent).toBeNull();
    expect(owner.geometry).toBe(near);
    expect(owner.castShadow).toBe(true);
    expect(proxy.castShadow).toBe(false);
    expect(proxy.receiveShadow).toBe(true);
    expect(proxy.geometry.index).toBe(far.index);
    expect(proxy.geometry.getAttribute('position')).toBe(far.getAttribute('position'));
    expect(proxy.geometry.getAttribute('_address')).toBe(near.getAttribute('_address'));
    expect(proxy.geometry.instanceCount).toBe(5);
    expect(proxy.material).toBe(owner.material);
    expect(near.index).toBeNull();
  });
});
