import {describe,expect,it} from 'vitest';
import {combineUniformRanges,submitUniform} from '../../src/perf/uniformEnvelope';

function group() {
  const memory=new ArrayBuffer(4*32769);
  const buffer=new Float32Array(memory,4,32768);
  const raw=new Uint32Array(memory,4,32768);
  const gpu=new Uint32Array(raw.length);
  // NaN payloads and signed zeros must survive a JS→queue copy unchanged.
  for(let i=0;i<raw.length;i++) raw[i]=i%3===0?0x7f800001+i:i%3===1?0x80000000:i*961;
  gpu.set(raw);
  let forwarded=0;
  const calls:number[][]=[];
  const destination={usage:72,size:buffer.byteLength};
  const u={isUniformsGroup:true,isUniformBuffer:true,updateRanges:[
    {start:4,count:3},{start:8,count:4},{start:12,count:4},{start:32,count:12}
  ],buffer};
  const backend={isWebGPUBackend:true,get:()=>({buffer:destination}),
    device:{queue:{writeBuffer(target:typeof destination,off:number,b:Float32Array,start:number,n:number){
      if(target!==destination) throw Error('Wrong GPU target');
      calls.push([off,start,n]);
      gpu.set(new Uint32Array(b.buffer,b.byteOffset+start*4,n),off/4);
    }}},
    updateBinding(_binding:unknown){forwarded++;},
  };
  return {backend,u,calls,raw,gpu,destination,forwarded:()=>forwarded};
}
describe('Bounded uniform write envelopes',()=>{
  it('preserves unmodified gaps, NaN words, offset views and queue ordering',()=>{
    const {backend,u,calls,raw,gpu}=group();
    const spans=JSON.stringify(u.updateRanges);
    for(const r of u.updateRanges) raw[r.start]^=0x112233;
    expect(submitUniform(backend,u)).toBe(true);
    expect(calls).toEqual([[16,4,40]]);
    expect(Buffer.compare(Buffer.from(raw.buffer,raw.byteOffset,raw.byteLength),Buffer.from(gpu.buffer))).toBe(0);
    expect(JSON.stringify(u.updateRanges)).toBe(spans);
    raw[8]^=0x120;
    expect(gpu[8]).not.toBe(raw[8]);
    expect(submitUniform(backend,u)).toBe(true);
    expect(calls).toHaveLength(2);
    expect(gpu[8]).toBe(raw[8]);
  });
  it('does not override a storage binding, oversized sparse range, conflict or missing group',()=>{
    for(const [index,n] of [0,2,5,5000,32767].entries()){
      const x=group();x.u.updateRanges[2].start=n;
      expect(submitUniform(x.backend,x.u),'invalid location '+index).toBe(false);
    }
    const x=group();
    x.destination.usage|=128;
    expect(submitUniform(x.backend,x.u)).toBe(false);
    x.destination.usage=72;x.u.isUniformsGroup=false;
    expect(submitUniform(x.backend,x.u)).toBe(false);
    x.u.isUniformsGroup=true;x.destination.size=8;
    expect(submitUniform(x.backend,x.u)).toBe(false);
    expect(x.calls).toHaveLength(0);
  });
  it('falls back for a contiguous update and restores the exact renderer callback',()=>{
    const x=group();
    const original=x.backend.updateBinding;
    const done=combineUniformRanges(x.backend);
    x.backend.updateBinding(x.u);
    expect(x.calls).toHaveLength(1);
    x.u.updateRanges=x.u.updateRanges.slice(1,3);
    x.backend.updateBinding(x.u);
    expect(x.forwarded()).toBe(1);
    done();
    expect(x.backend.updateBinding).toBe(original);
    x.backend.updateBinding(x.u);
    expect(x.forwarded()).toBe(2);
  });
});
