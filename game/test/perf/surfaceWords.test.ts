import {describe,it,expect} from 'vitest';
import {BufferAttribute,BufferGeometry,Group,Mesh,WebGPURenderer} from 'three/webgpu';
import {packSurfaceWords,WordDictionary} from '../../src/perf/surfaceWords';

const mask=(1<<22)-1;
const decodeFinish=(x:number,y:number)=>(x>>>22)|((y>>>22)<<10);

describe('exact district vertex dictionaries',()=>{
  it('round trips each finite normal, UV and finish word across both address halves',()=>{
    const count=17737;
    const normals=new Float32Array(3*count+3).subarray(3);
    const uv=new Float32Array(2*count+5).subarray(5);
    const finishes=new Float32Array(count);
    const pairs=new Uint32Array(count*2);
    for(let i=0;i<count;i++) {
      normals[i*3]=(i%2?-1:1)*.1473;
      normals[i*3+1]=1/(i+1);
      normals[i*3+2]=(i%7===0?-0:0);
      uv[i*2]=i-4208.238;
      uv[i*2+1]=-20*(i%513);
      finishes[i]=(0xfffff-i*827)&0xfffff;
    }
    const n=new WordDictionary(3,1),t=new WordDictionary(2,2);
    expect(n.press(normals,finishes,pairs)).toBe(true);
    expect(t.press(uv,finishes,pairs)).toBe(true);
    const ni=n.pixels(),ui=t.pixels();
    expect(ni.height).toBe(Math.ceil(count/2048));
    expect(ui.height).toBe(ni.height);
    let errors=0;
    for(let i=0;i<count;i++) {
      const x=pairs[i*2],y=pairs[i*2+1];
      const row=(a:number)=>((a&mask)>>>11)*2048+(a&2047);
      const normal=row(x)*4,coord=row(y)*2;
      for(let k=0;k<3;k++)if(!Object.is(normals[3*i+k],ni.data[normal+k]))errors++;
      for(let k=0;k<2;k++)if(!Object.is(uv[2*i+k],ui.data[coord+k]))errors++;
      if(finishes[i]!==decodeFinish(x,y))errors++;
    }
    expect(errors).toBe(0);
    expect(n.entries).toBe(count);
    expect(t.entries).toBe(count);
    const repeat=new Uint32Array(count*2);
    n.press(normals,finishes,repeat);t.press(uv,finishes,repeat);
    expect(repeat).toEqual(pairs);
    expect(n.entries).toBe(count);
    expect(t.entries).toBe(count);
  });
  it('shares equal records across chart seams without coalescing negative zero',()=>{
    const n=new WordDictionary(3,2);
    const t=new WordDictionary(2,2);
    const finishes=new Float32Array([1,8192,0xfffff,0x40000]);
    const pairs=new Uint32Array(8);
    expect(n.press(new Float32Array([0,1,2,0,1,2,-0,1,2,0,1,2]),finishes,pairs)).toBe(true);
    expect(t.press(new Float32Array([12,0,12,-0,12,-0,12,0]),finishes,pairs)).toBe(true);
    expect(n.entries).toBe(2);
    expect(t.entries).toBe(2);
    expect([...pairs].map(x=>x&mask)).toEqual([0,0,0,1,1,1,0,0]);
    expect([...finishes].map((_,i)=>decodeFinish(pairs[2*i],pairs[2*i+1]))).toEqual([...finishes]);
  });
  it('rejects malformed lengths, address overflow, and non-integral finish addresses',()=>{
    expect(()=>new WordDictionary(3,31)).toThrow();
    const table=new WordDictionary(3);
    expect(()=>table.press(new Float32Array(2),new Float32Array(1),new Uint32Array(2))).toThrow();
    for(const v of [1<<20,-1,1.5,NaN,Infinity])
      expect(table.press(new Float32Array(3),new Float32Array([v]),new Uint32Array(2))).toBe(false);
    expect(table.entries).toBe(0);
  });
});

function mock() {
  const group=new Group();
  const add=(finish=0)=>{
    const g=new BufferGeometry();
    g.setAttribute('normal',new BufferAttribute(new Float32Array([0,1,0]),3));
    g.setAttribute('uv',new BufferAttribute(new Float32Array([0,-0]),2));
    g.setAttribute('finishRow',new BufferAttribute(new Float32Array([finish]),1));
    group.add(new Mesh(g));
    return g;
  };
  const prior=(key:string)=>key==='prior'?'unchanged':null;
  const ctx={getAttribute:prior as (key:string,builder?:any)=>unknown};
  const backend={isWebGPUBackend:true,device:{limits:{maxTextureDimension2D:4096,maxBufferSize:1024}}};
  const renderer={backend,contextNode:{value:ctx}} as unknown as WebGPURenderer;
  return {group,add,prior,ctx,backend,renderer};
}
describe('vertex-context lifecycle',()=>{
  it('uses one upload, restores TSL attributes, keeps other materials and prior contexts independent',()=>{
    const {group,add,ctx,renderer,prior}=mock();
    const g=add(0xfffff);
    group.add(new Mesh(g));
    const other=new BufferGeometry();
    const handler=packSurfaceWords(group,renderer)!;
    expect(handler.stats).toMatchObject({vertices:1,geometries:1,normals:1,coordinates:1});
    expect(g.getAttribute('normal')).toBe(g.getAttribute('districtAddresses'));
    expect(g.getAttribute('districtAddresses').itemSize).toBe(2);
    expect(g.getAttribute('districtAddresses').array).toBeInstanceOf(Uint32Array);
    expect(g.hasAttribute('uv')).toBe(false);
    for(const name of ['uv','normal','finishRow']) {
      expect(ctx.getAttribute(name,{geometry:g})).toBeTruthy();
      expect(ctx.getAttribute(name,{geometry:other})).toBeNull();
    }
    expect(ctx.getAttribute('prior',{geometry:g})).toBe('unchanged');
    handler.dispose();
    expect(ctx.getAttribute).toBe(prior);
  });
  it('leaves all original arrays intact on a failed late page, GL, or a small adapter',()=>{
    const {group,add,renderer,ctx,prior,backend}=mock();
    const g=add(27);
    const normal=g.getAttribute('normal'),coord=g.getAttribute('uv');
    const last=add(1<<20);
    expect(packSurfaceWords(group,renderer)).toBeUndefined();
    last.getAttribute('finishRow').setX(0,7);
    backend.isWebGPUBackend=false;
    expect(packSurfaceWords(group,renderer)).toBeUndefined();
    backend.isWebGPUBackend=true;
    backend.device.limits.maxBufferSize=4;
    expect(packSurfaceWords(group,renderer)).toBeUndefined();
    expect(ctx.getAttribute).toBe(prior);
    expect(g.getAttribute('normal')).toBe(normal);
    expect(g.getAttribute('uv')).toBe(coord);
    expect(g.hasAttribute('districtAddresses')).toBe(false);
  });
});
