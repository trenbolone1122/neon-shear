import {describe,it,expect,vi} from 'vitest';
import {
  BufferAttribute,BufferGeometry,Group,Mesh,MeshBasicMaterial,PerspectiveCamera,Scene,
} from 'three/webgpu';
import type {DrawItem,CameraList} from '../../src/perf/districtSubmission';
import {SectionRows,type SectionDriver} from '../../src/perf/sectionRows';

function site(seed=0) {
  const root=new Group(),material=new MeshBasicMaterial();
  material.name='Alloy / Galvanic';
  const sections=[0,1,2,3].map(n=>{
    const g=new BufferGeometry();
    const p=new Float32Array([n,0,-0,1,0,0,0,1,n]);
    g.setAttribute('position',new BufferAttribute(p,3));
    const a=new BufferAttribute(new Uint32Array([n,0,1,2,3,0xffff0000+seed]),2);
    g.setAttribute('normal',a);g.setAttribute('districtAddresses',a);
    g.setIndex([0,1,2,0,2,1]);
    g.computeBoundingSphere();g.computeBoundingBox();
    const m=new Mesh(g,material);
    m.name='City · '+n;
    m.matrixAutoUpdate=m.matrixWorldAutoUpdate=false;
    m.castShadow=m.receiveShadow=true;
    root.add(m);
    return m;
  });
  const original:SectionDriver['_draw']=function(r,info,_c,_p,_b,_v,params,encoder) {
    encoder.drawIndexed(params.vertexCount,1,params.firstVertex,0,0);
    info.update(r.object,params.vertexCount,1);
  };
  const driver:SectionDriver={isWebGPUBackend:true,device:{limits:{maxBufferSize:4096}},_draw:original};
  const item=(i:number,start=0,count=6):DrawItem=>{
    const object=sections[i];
    return {id:object.id,object,geometry:object.geometry,material,groupOrder:2,renderOrder:0,z:-1,
      group:start||count!==6?{start,count,materialIndex:0}:null,clippingContext:null};
  };
  const view=(...opaque:DrawItem[]):CameraList=>({opaque,camera:new PerspectiveCamera(),scene:new Scene(),sort:vi.fn()});
  return {root,sections,driver,item,view,original};
}

describe('Ordered immutable section rows',()=>{
  it('preserves addresses, binary positions, preselected index ranges and nested draw order',()=>{
    const {root,sections,driver,item,view,original}=site(37);
    const table=SectionRows.create(root,driver)!;
    expect(table.stats).toMatchObject({sections:4,pages:1});
    const list=view(item(3),item(0,3,3),item(1));
    table.combine(list,true);
    expect(list.sort).toHaveBeenCalledOnce();
    expect(list.opaque.length).toBe(1);
    const first=list.opaque[0];
    expect(first.id).toBe(sections[3].id);
    expect(first.geometry.getAttribute('position').array[2]).toBe(-0);
    expect(first.geometry.getAttribute('districtAddresses').array[5]).toBe(0xffff0025);
    expect(Array.from(first.geometry.index!.array.slice(18,24))).toEqual([9,10,11,9,11,10]);
    const inner=view(item(1,3,3),item(3));
    table.combine(inner,true);
    const pass={drawIndexed:vi.fn()},info={update:vi.fn()};
    driver._draw(first,info,null,null,null,null,{instanceCount:1,firstVertex:18,vertexCount:6},pass,null);
    expect(pass.drawIndexed.mock.calls).toEqual([[6,1,18,0,0],[9,1,3,0,0]]);
    expect(info.update.mock.calls.map(r=>r.slice(1))).toEqual([[6,1],[9,1]]);
    expect(inner.opaque[0].group).toMatchObject({start:9,count:3,pairs:[18,6]});
    table.dispose();
    expect(driver._draw).toBe(original);
  });
  it('does not cross a material, clipping, object or sort-key boundary',()=>{
    const {root,driver,item,view}=site();
    const table=SectionRows.create(root,driver)!;
    const list=view(item(0),{...item(1),material:new MeshBasicMaterial()},
      {...item(1),clippingContext:{}},{...item(2),groupOrder:-2},item(3),
      {...item(1),object:new Mesh()},item(2));
    table.combine(list,false);
    expect(list.opaque.length).toBe(7);
    expect(list.sort).not.toHaveBeenCalled();
    expect(()=>table.combine(view(item(1,3,6)),true)).toThrow('escaped');
    table.dispose();
  });
  it('refuses shared attributes and unsupported renderers before any mutation',()=>{
    const {root,sections,driver,original}=site();
    const pos=sections[0].geometry.getAttribute('position');
    driver.isWebGPUBackend=false;
    expect(SectionRows.create(root,driver)).toBeUndefined();
    driver.isWebGPUBackend=true;
    sections[2].geometry.setAttribute('position',pos);
    expect(SectionRows.create(root,driver)).toBeUndefined();
    expect(pos.array.length).toBe(9);
    expect(driver._draw).toBe(original);
  });
});
