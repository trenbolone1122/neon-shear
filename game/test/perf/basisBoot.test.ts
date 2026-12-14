import {afterEach,describe,expect,it,vi} from 'vitest';
import {basisBoot,decoderFailure,type BasisClient} from '../../src/perf/basisBoot';

const wasm=()=>new Uint8Array([0,97,115,109,1,0,0,0]).buffer;
type Result='ready'|'offline'|'truncated'|'html'|'hang';
function network(outcomes:Result[]) {
  const calls:{init:number;disposed:number;aborts:number}[]=[];
  const delays:number[]=[];
  const pause=async(ms:number)=>{delays.push(ms);};
  const create=():BasisClient=>{
    const result=outcomes[calls.length];
    if(!result)throw Error('Unexpected fourth attempt');
    const info={init:0,disposed:0,aborts:0};
    calls.push(info);
    let reject:undefined|((e:Error)=>void);
    return {
      manager:{abort(){info.aborts++;reject?.(Error('Download interrupted'));}},
      transcoderBinary:result==='ready'?wasm():result==='html'?
        new TextEncoder().encode('<html>unavailable</html>').buffer as ArrayBuffer:
        result==='truncated'?new ArrayBuffer(6):null,
      async init() {
        info.init++;
        if(result==='offline')throw Error('Disconnected');
        if(result==='hang')await new Promise<void>((_,fail)=>{reject=fail;});
      },
      dispose(){info.disposed++;},
    };
  };
  return {calls,delays,create,pause};
}

afterEach(()=>vi.useRealTimers());
describe('Texture decoder boot transaction',()=>{
  it('is lazy and gives all promised channels the same live loader',async()=>{
    const n=network(['ready']);
    const boot=basisBoot(n.create,n.pause);
    expect(n.calls).toEqual([]);
    const first=boot.acquire();
    expect(boot.acquire()).toBe(first);
    const loader=await first;
    expect(await boot.acquire()).toBe(loader);
    expect(n.calls.map(c=>c.init)).toEqual([1]);expect(n.delays).toEqual([]);
    expect(n.calls[0].disposed).toBe(0);
    boot.dispose();boot.dispose();
    expect(n.calls[0].disposed).toBe(1);
    await expect(boot.acquire()).rejects.toThrow('closed');
  });
  it('uses a fresh loader for both interrupted attempts, before parsing any payload',async()=>{
    const n=network(['offline','offline','ready']);
    const boot=basisBoot(n.create,n.pause);
    const resolved=await Promise.all(Array.from({length:4},()=>boot.acquire()));
    expect(new Set(resolved).size).toBe(1);
    expect(n.calls.map(c=>c.init)).toEqual([1,1,1]);
    expect(n.calls.map(c=>c.disposed)).toEqual([1,1,0]);
    expect(n.calls.map(c=>c.aborts)).toEqual([1,1,0]);
    expect(n.delays).toEqual([250,500]);
    boot.dispose();
    expect(n.calls.map(c=>c.disposed)).toEqual([1,1,1]);
  });
  it('preserves the failed promise and an actionable error, even for a late fourth request',async()=>{
    const n=network(['offline','offline','offline']);
    const boot=basisBoot(n.create,n.pause);
    const one=boot.acquire();
    await expect(one).rejects.toThrow(decoderFailure);
    expect(boot.acquire()).toBe(one);
    await expect(boot.acquire()).rejects.toThrow(decoderFailure);
    expect(n.calls.map(c=>c.disposed)).toEqual([1,1,1]);
    expect(n.delays).toEqual([250,500]);
    boot.dispose();
    expect(n.calls.map(c=>c.disposed)).toEqual([1,1,1]);
  });
  it('does not accept a 200 response containing an error page or truncated module header',async()=>{
    const n=network(['html','truncated','ready']);
    const boot=basisBoot(n.create,n.pause);
    expect((await boot.acquire()).transcoderBinary).toEqual(wasm());
    expect(n.delays).toEqual([250,500]);
    boot.dispose();
  });
  it('aborts only the stalled attempt and leaves no timers after recovery',async()=>{
    vi.useFakeTimers();
    const n=network(['hang','ready']);
    const boot=basisBoot(n.create);
    const result=boot.acquire();
    await vi.advanceTimersByTimeAsync(29_999);expect(n.calls[0].aborts).toBe(0);
    await vi.advanceTimersByTimeAsync(1);expect(n.calls[0].aborts).toBe(1);
    await vi.advanceTimersByTimeAsync(249);expect(n.calls.length).toBe(1);
    await vi.advanceTimersByTimeAsync(1);expect(n.calls.length).toBe(2);
    expect((await result).transcoderBinary).toEqual(wasm());
    expect(n.calls.map(c=>c.disposed)).toEqual([1,0]);
    boot.dispose();expect(vi.getTimerCount()).toBe(0);
  });
  it('does not reclassify renderer capability or validation errors as download failures',async()=>{
    const factory=vi.fn(()=>{throw Error('Unsupported renderer');});
    const boot=basisBoot(factory);
    await expect(boot.acquire()).rejects.toThrow('Unsupported renderer');
    expect(factory).toHaveBeenCalledTimes(1);boot.dispose();
  });
});
