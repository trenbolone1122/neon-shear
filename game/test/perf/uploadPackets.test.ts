import {it,expect,describe,vi} from 'vitest';
import {UploadPackets,type PacketDriver} from '../../src/perf/uploadPackets';

type Staging=ReturnType<PacketDriver['device']['createBuffer']>;
type Native=Parameters<PacketDriver['device']['queue']['writeBuffer']>[0];
type Stream=ReturnType<PacketDriver['getBufferAttribute']>;

function rig() {
  const memory=new Map<Native,Uint32Array>();
  const staging:Staging[]=[];
  const events:string[]=[];
  const target={size:1024,usage:40,destroy:vi.fn()};
  memory.set(target,new Uint32Array(256));
  const send=vi.fn((list:unknown)=>{
    for(const task of list as (()=>void)[])task();
  });
  const fallback=vi.fn(),retire=vi.fn();
  const driver:PacketDriver={
    isWebGPUBackend:true,
    device:{
      limits:{maxBufferSize:1<<26},
      queue:{
        writeBuffer(buffer,offset,src,start,count){
          events.push('raw');
          memory.get(buffer)!.set(src.subarray(start,start+count),offset/4);
        },
        submit:send,
      },
      createBuffer({size,usage}){
        const bits=new ArrayBuffer(size);
        const buffer:Staging={size,usage,mapAsync:()=>Promise.resolve(),
          getMappedRange:()=>bits,unmap:vi.fn(),destroy:vi.fn()};
        memory.set(buffer,new Uint32Array(bits));staging.push(buffer);
        return buffer;
      },
      createCommandEncoder(){
        const ops:(()=>void)[]=[];
        return {
          copyBufferToBuffer(from,a,to,b,bytes) {
            ops.push(()=>{
              events.push('copy');
              memory.get(to)!.set(memory.get(from)!.subarray(a/4,(a+bytes)/4),b/4);
            });
          },
          finish:()=>()=>{for(const op of ops)op();},
        };
      },
    },
    getBufferAttribute:a=>a as Stream,
    get:()=>({buffer:target}),updateAttribute:fallback,destroyAttribute:retire,
  };
  const packets=UploadPackets.install(driver)!;
  return {driver,packets,target,events,send,staging,bits:memory.get(target)!,fallback,retire};
}

describe('WebGPU upload packets and submission boundaries',()=>{
  it('snapshots typed subviews at update time including bit payloads, orders overlap, never edits the caller list',()=>{
    const {driver,packets,target,events,send,bits}=rig();
    const storage=Uint32Array.of(0,0,0x7fc00053,9,8,0x80000000);
    const a:Stream={array:new Float32Array(storage.buffer,4),updateRanges:[{start:1,count:4}],
      clearUpdateRanges(){this.updateRanges.length=0;}};
    driver.updateAttribute(a);
    expect(a.updateRanges).toHaveLength(0);
    storage.fill(0);
    packets.writeBuffer(target,8,Uint32Array.of(37,38),0,2);
    expect(events).toHaveLength(0);
    const list=[()=>events.push('draw')];
    packets.submit(list,send);
    expect(list).toHaveLength(1);
    expect(events).toEqual(['copy','copy','draw']);
    expect(Array.from(bits.slice(0,5))).toEqual([0,0x7fc00053,37,38,0x80000000]);
    expect(packets.stats).toMatchObject({captured:2,bytes:24,packets:1,moved:2,ordinary:0});
    packets.dispose();
  });
  it('combines only adjacent intervals on a single target and drains on destruction',()=>{
    const {driver,target,packets,events,retire,bits}=rig();
    const words=Uint32Array.of(23,24,25,26);
    packets.writeBuffer(target,4,words,1,1);
    packets.writeBuffer(target,8,words,2,2);
    words.fill(0);
    driver.destroyAttribute({});
    expect(events).toEqual(['raw']);
    expect(bits.slice(0,4)).toEqual(Uint32Array.of(0,24,25,26));
    expect(retire).toHaveBeenCalledOnce();
    packets.dispose();
  });
  it('uses ordinary writes under ring pressure, preserves final order and restores all entry points',async()=>{
    const {driver,target,packets,staging,send,bits,fallback,retire}=rig();
    for(let j=0;j<19;j++){
      packets.writeBuffer(target,0,Uint32Array.of(j),0,1);
      packets.writeBuffer(target,8,Uint32Array.of(j+2),0,1);
      packets.submit([],send);
      expect([bits[0],bits[2]]).toEqual([j,j+2]);
    }
    expect(packets.stats.missed).toBeGreaterThan(0);
    await Promise.resolve();
    const before=packets.stats.packets;
    packets.writeBuffer(target,0,Uint32Array.of(1),0,1);
    packets.writeBuffer(target,4,Uint32Array.of(2),0,1);
    packets.writeBuffer(target,0,Uint32Array.of(3),0,1);
    packets.submit([],send);
    expect(packets.stats.packets).toBe(before+1);
    expect(bits.slice(0,2)).toEqual(Uint32Array.of(3,2));
    packets.dispose();
    expect(driver.updateAttribute).toBe(fallback);
    expect(driver.destroyAttribute).toBe(retire);
    for(const row of staging)expect(row.destroy).toHaveBeenCalledOnce();
  });
  it('leaves other renderers and non-32-bit uploads on the original path',()=>{
    const {driver,packets,fallback}=rig();
    const attribute={array:new Uint8Array(5),updateRanges:[]};
    driver.updateAttribute(attribute);
    expect(fallback).toHaveBeenCalledWith(attribute);
    packets.dispose();
    driver.isWebGPUBackend=false;
    expect(UploadPackets.install(driver)).toBeUndefined();
    expect(UploadPackets.install({isWebGPUBackend:true})).toBeUndefined();
  });
});
