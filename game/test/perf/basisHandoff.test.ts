import {describe,it,expect,vi} from 'vitest';
import {Cache} from 'three/webgpu';
import {beginBasis,rememberBasis} from '../../src/perf/basisHandoff';
import {basisBoot,type BasisClient} from '../../src/perf/basisBoot';

const js='file:https://example.test/mount/assets/basis_transcoder-launch.js';
const wasm='file:https://example.test/mount/assets/basis_transcoder-binary.wasm';
const wrapper='function library(){}'.repeat(96);
const magic=()=>Uint8Array.of(0,97,115,109,1,0,0,0,5,6,7,8).buffer;
function first(suffix=wasm,binary=magic()) {
  Cache.add(js,wrapper);
  Cache.add(suffix,binary);
  return Promise.resolve(14);
}
function next(call=()=>{}):BasisClient {
  return {manager:{abort:vi.fn()},dispose:vi.fn(),transcoderBinary:magic(),
    init:async()=>{call();}};
}

describe('Immutable decoder handoff',()=>{
  it('does not enable a global cache and serves exactly one same-renderer, same-digest client',async()=>{
    const owner={},before=Cache.add,lookup=Cache.get;
    expect(await rememberBasis(owner,()=>first())).toBe(14);
    expect(Cache.enabled).toBe(false);
    expect(Cache.add).toBe(before);
    expect(beginBasis({},next()).local).toBe(false);
    const start=beginBasis(owner,next(()=>{
      expect(Cache.get(js)).toBe(wrapper);
      expect(Cache.get(wasm)).toEqual(magic());
      expect(Cache.get(wasm)).not.toBe(Cache.get(wasm));
      expect(Cache.get(js+'?changed')).toBeUndefined();
      expect(Cache.get(js.replace('example.test','other.test'))).toBeUndefined();
    }));
    expect(start.local).toBe(true);
    expect(Cache.get).toBe(lookup);
    await start.promise;
    expect(beginBasis(owner,next()).local).toBe(false);
  });
  it('never publishes a failed load, short header, blob, or mismatched path',async()=>{
    const owner={},before=Cache.add;
    await expect(rememberBasis(owner,async()=>{
      await first();throw Error('Foreground failed');
    })).rejects.toThrow('Foreground failed');
    expect(Cache.add).toBe(before);
    const client=next(()=>{expect(Cache.get(js)).toBeUndefined();});
    for(const load of [async()=>null,()=>first(wasm,new ArrayBuffer(24)),
      ()=>first('file:blob:https://example.test/basis_transcoder-trial.wasm')]) {
      await rememberBasis(owner,load);
      const start=beginBasis(owner,client);
      expect(start.local).toBe(false);
      await start.promise;
    }
    await rememberBasis(owner,()=>first());
    const mismatch=beginBasis(owner,next(()=>{
      Cache.get(js);Cache.get(wasm.replace('binary','unrelated'));
    }));
    expect(mismatch.local).toBe(false);
    await mismatch.promise;
  });
  it('skips the network deadline only for both hits and never aborts a successful release',async()=>{
    vi.useFakeTimers();
    try {
      const owner={};
      await rememberBasis(owner,()=>first());
      let finish!:()=>void;
      const loader=next();
      loader.init=()=>{
        Cache.get(js);Cache.get(wasm);
        return new Promise<void>(done=>{finish=done;});
      };
      const boot=basisBoot(()=>loader,undefined,client=>beginBasis(owner,client));
      const result=boot.acquire();
      await vi.advanceTimersByTimeAsync(45000);
      expect(loader.manager.abort).not.toHaveBeenCalled();
      finish();
      await expect(result).resolves.toBe(loader);
      boot.dispose();
      expect(loader.dispose).toHaveBeenCalledOnce();
      expect(loader.manager.abort).not.toHaveBeenCalled();
    }finally {vi.useRealTimers();}
  });
});
