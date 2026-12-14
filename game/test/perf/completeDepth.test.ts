import {describe,expect,it} from 'vitest';
import {
  BufferAttribute,BufferGeometry,EqualDepth,Group,InstancedBufferAttribute,
  InstancedMesh,LessEqualDepth,Mesh,MeshBasicMaterial,NodeMaterial,PerspectiveCamera,
  Scene,type Material,
} from 'three/webgpu';
import {float} from 'three/tsl';
import {Skin} from '../../src/world/fabricator';
import {Page,planPages,type CameraList,type DrawItem,type Slice} from '../../src/perf/districtSubmission';
import {CompleteDepth} from '../../src/perf/completeDepth';

function family(kind='Alloy / Galvanic'){
  const m=new NodeMaterial();
  m.name=kind;
  m.maskNode=float(1).greaterThan(.2);
  return m;
}
function section(skin:Skin,material:NodeMaterial){
  const g=new BufferGeometry();
  const add=(name:string,w:number)=>{
    const a=new Float32Array(3*w);
    g.setAttribute(name,new BufferAttribute(a,w));
    return a;
  };
  add('position',3).set([0,0,0,1,0,0,0,1,0]);
  add('normal',3);add('uv',2);add('pigment',3);
  const a=add('alloy',4);
  for(let i=0;i<3;i++)a[4*i]=skin;
  g.setIndex([0,1,2]);
  g.computeBoundingSphere();g.computeBoundingBox();
  const o=new Mesh(g,material);
  o.name='Pier · slab';o.matrixAutoUpdate=o.matrixWorldAutoUpdate=false;
  return o;
}
function draw(o:Mesh<BufferGeometry,Material>,offset?:number):DrawItem {
  const group:Slice|null=offset===undefined?null:{start:0,count:Infinity,materialIndex:0,offsets:[offset]};
  return {id:o.id,object:o,geometry:o.geometry,material:o.material,groupOrder:3,renderOrder:5,
    z:-1.799,group,clippingContext:null};
}
function list(...opaque:DrawItem[]):CameraList {
  return {camera:new PerspectiveCamera(),scene:new Scene(),opaque,sort(){}};
}
function pages(){
  const root=new Group(),material=family();
  const instances=[Skin.Alloy,Skin.Bark,Skin.Streak].map(skin=>{
    const g=section(skin,material).geometry;
    g.setAttribute('districtWeight',new InstancedBufferAttribute(new Float32Array([1,-1]),1));
    const o=new InstancedMesh<BufferGeometry,Material>(g,material,2);
    o.matrixAutoUpdate=o.matrixWorldAutoUpdate=false;
    o.castShadow=o.receiveShadow=true;
    return o;
  });
  const plans=planPages(instances,1<<24);
  expect(plans.length).toBe(1);
  const page=new Page(plans[0],0);
  root.add(page.draw);
  const z=new CompleteDepth(root,[page]);
  return {z,page,material,make:(offset:number)=>draw(page.draw,offset)};
}
const spans=(item:DrawItem)=>(item.group as Slice).offsets;
describe('Native-grid district depth prefix',()=>{
  it('keeps the ordinary colour order, cuts and identity for every shared material',()=>{
    const root=new Group(),m=family(),road=family('Slab / fresh rain');
    const kinds=[Skin.Alloy,Skin.Decal,Skin.Streak,Skin.Floret,Skin.Bark];
    const objects=kinds.map((kind,i)=>section(kind,i===4?road:m));
    root.add(...objects);
    const z=new CompleteDepth(root,[]);
    expect(m.depthFunc).toBe(EqualDepth);
    expect(road.depthFunc).toBe(EqualDepth);
    const primary=objects.map(o=>draw(o)),camera=list(...primary);
    const before=primary.map(row=>({...row}));
    z.prepare(camera);
    expect(camera.opaque.length).toBe(10);
    for(let i=0;i<primary.length;i++){
      const original=camera.opaque[i],depth=camera.opaque[i+5];
      expect(original).toBe(primary[i]);
      expect(original).toEqual(before[i]);
      expect(depth.object).toBe(original.object);
      expect(depth.geometry).toBe(original.geometry);
      expect(depth.groupOrder).toBeLessThan(original.groupOrder);
      expect(depth.material.colorWrite).toBe(false);
      expect(depth.material.depthWrite).toBe(true);
      expect(depth.material.depthFunc).toBe(LessEqualDepth);
      expect((depth.material as NodeMaterial).maskNode).toBe(i>0&&i<4?m.maskNode:null);
    }
    z.dispose();
    expect(m.depthFunc).toBe(LessEqualDepth);
    expect(road.depthFunc).toBe(LessEqualDepth);
  });
  it('preserves custom materials, disabled writes, override and shadow lists',()=>{
    const root=new Group(),standard=family(),other=family('Clouds'),noWrite=family();
    noWrite.depthWrite=false;
    const objects=[standard,other,noWrite].map(m=>section(Skin.Panel,m));
    root.add(...objects);
    const z=new CompleteDepth(root,[]);
    const view=list(...objects.map(o=>draw(o)));
    view.scene!.overrideMaterial=new MeshBasicMaterial();
    z.prepare(view);
    expect(view.opaque.length).toBe(3);
    view.scene!.overrideMaterial=null;
    z.prepare(view);
    expect(view.opaque.length).toBe(4);
    expect(view.opaque[3].object).toBe(objects[0]);
    expect(other.depthFunc).toBe(LessEqualDepth);
    expect(noWrite.depthFunc).toBe(LessEqualDepth);
    z.dispose();
  });
  it('folds only the depth list; a nested camera cannot rewrite its parent offsets',()=>{
    const {z,make,material}=pages();
    const outer=list(make(20),make(40),make(0));
    const inner=list(make(0),make(20));
    z.prepare(outer);
    expect(outer.opaque.length).toBe(5);
    expect(spans(outer.opaque[3])).toEqual([20,0]);
    expect(spans(outer.opaque[4])).toEqual([40]);
    expect((outer.opaque[4].material as NodeMaterial).maskNode).toBe(material.maskNode);
    z.prepare(inner);
    expect(spans(inner.opaque[2])).toEqual([0,20]);
    expect(spans(outer.opaque[3])).toEqual([20,0]);
    expect(outer.opaque.slice(0,3).map(spans)).toEqual([[20],[40],[0]]);
    z.dispose();
  });
  it('uses the signed rank for an active transition, the cutout for a mixed span and warms once',()=>{
    const {z,make,page,material}=pages();
    page.draw.frustumCulled=false;
    const warm=list(make(0),make(20));
    z.prepare(warm);
    expect(z.stats.warmed).toBe(1);
    expect(z.stats.folded).toBe(1);
    expect(warm.opaque[2].material.name).toContain('position');
    const signed=warm.opaque[3].material as NodeMaterial;
    expect(signed.name).toContain('coverage');
    expect(signed.maskNode).toBeTruthy();
    expect(signed.maskNode).not.toBe(material.maskNode);
    page.draw.frustumCulled=true;
    page.weights.array[0]=-.75;
    const active=list(make(0),make(20));
    z.prepare(active);
    expect(active.opaque[2].material).toBe(signed);
    expect(active.opaque[3].material.name).toContain('position');
    const item=make(0);spans(item).push(40);
    const mixed=list(item);
    z.prepare(mixed);
    expect((mixed.opaque[1].material as NodeMaterial).maskNode).toBe(material.maskNode);
    expect(z.stats.warmed).toBe(1);
    z.dispose();
  });
});
