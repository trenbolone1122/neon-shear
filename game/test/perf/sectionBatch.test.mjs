import {describe,expect,it,vi} from 'vitest';
import {readFileSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {Sections,SECTION_CAPACITY} from '../../src/combat/section';
import {SECTION_BLOCK} from '../../src/enemies/data';
import {prepareSectionBatch,withSectionBatch,allocateSection} from '../../src/perf/sectionBatch';
import {BufferAttribute,BufferGeometry} from 'three/webgpu';
import {buildIslands} from '../../src/perf/islands';

const proof=fileURLToPath(new URL('./sectionProof.mjs',import.meta.url));
const binary=readFileSync(new URL('../../src/perf/section-kernel.wasm',import.meta.url));
const candidates=['blade','gunner','leaper','sniper','shield','brute'];
const start=bytes=>prepareSectionBatch({bytes},[{}],1,SECTION_CAPACITY,SECTION_BLOCK);
function isolated(role='blade') {
  const p=new Float32Array([0,0,0,1,0,0,0,1,0]);
  const idx=new Uint32Array([0,1,2]);
  const islands=buildIslands(p,idx,new Uint8Array(12),[1],1);
  const geometry=new BufferGeometry()
    .setAttribute('position',new BufferAttribute(p,3)).setIndex(new BufferAttribute(idx,1));
  const spec={joints:[{}],role};
  const kit={geometry:[geometry],spec,islands};
  const bytes=Object.fromEntries(Object.entries(islands).map(([k,v])=>[k,v.byteLength]));
  return {kit,slot:{role,bytes}};
}
async function pending(slots) {
  const assets={bytes:async()=>binary};
  return prepareSectionBatch(assets,[],1,SECTION_CAPACITY,SECTION_BLOCK,slots);
}

describe('Resident section program',()=>{
  it('rolls back a cancelled provisional rehearsal and reuses its exact reservation',async()=>{
    const {kit,slot}=isolated();
    const batch=await pending([slot]);
    const old=kit.islands;
    let provisional;
    await expect(batch.attach(kit,()=>{},async candidate=>{
      provisional=candidate.islands;
      expect(provisional).not.toBe(old);
      expect(candidate.geometry[0].index.array).toBe(provisional.indices);
      throw Error('rehearsal cancelled');
    })).rejects.toThrow('rehearsal cancelled');
    expect(kit.islands).toBe(old);
    expect(kit.geometry[0].index.array).toBe(old.indices);
    expect(kit.geometry[0].attributes.position.array).toBe(old.p);
    await batch.attach(kit,()=>{},async candidate=>{
      expect(candidate.islands.p.buffer).toBe(provisional.p.buffer);
      expect(candidate.islands.p.byteOffset).toBe(provisional.p.byteOffset);
    });
    expect(kit.islands).not.toBe(old);
    await expect(batch.attach(kit,()=>{})).rejects.toThrow('no free reservation');
  });
  it('attaches asynchronously without detaching an earlier victim or deferred role',async()=>{
    const blade=isolated(),guard=isolated('shield');
    const batch=await pending([blade.slot,guard.slot]);
    const victim=withSectionBatch(batch,()=>new Sections());
    const arena=victim.positions.buffer,bytes=arena.byteLength;
    victim.positions[0]=27;
    let total=0;
    await batch.attach(guard.kit,async n=>{total+=n;await Promise.resolve();});
    expect(total).toBe(Object.values(guard.slot.bytes).reduce((a,b)=>a+b,0));
    const prior=guard.kit.islands.p;
    await batch.attach(blade.kit,()=>{});
    expect(victim.positions[0]).toBe(27);
    expect(prior.buffer).toBe(arena);
    expect(prior.byteLength).toBe(36);
    expect(blade.kit.geometry[0].index.array.buffer).toBe(arena);
    expect(blade.kit.geometry[0].attributes.position.array).toBe(blade.kit.islands.p);
    expect(blade.kit.islands.indices.buffer).toBe(arena);
    expect(blade.kit.islands.indices.byteOffset).not.toBe(guard.kit.islands.indices.byteOffset);
    expect(arena.byteLength).toBe(bytes);
    await expect(batch.attach(guard.kit,()=>{})).rejects.toThrow(/no free reservation/);
    victim.dispose();
  });
  it('retains JS geometry when a pending copy is interrupted or contains an invalid vertex',async()=>{
    const {kit,slot}=isolated();
    const batch=await pending([slot]);
    const original=kit.islands;
    await expect(batch.attach(kit,async()=>{throw Error('cancelled');})).rejects.toThrow('cancelled');
    expect(kit.islands).toBe(original);
    expect(kit.geometry[0].index.array).toBe(original.indices);
    original.indices[2]=37;
    await expect(batch.attach(kit,()=>{})).rejects.toThrow(/vertex/);
    expect(kit.geometry[0].attributes.position.array).toBe(original.p);
    original.indices[2]=2;
    await batch.attach(kit,()=>{});
    expect(kit.islands).not.toBe(original);
  });
  it('declines repeated roles, stale extents and competing writes to a reservation',async()=>{
    const {kit,slot}=isolated();
    expect(await pending([slot,slot])).toBeUndefined();
    const wrong=await pending([{...slot,bytes:{...slot.bytes,indices:4}}]);
    await expect(wrong.attach(kit,()=>{})).rejects.toThrow(/extent/);
    const batch=await pending([slot]);
    let release;
    const gate=new Promise(r=>{release=r;});
    const copy=batch.attach(kit,()=>gate);
    await expect(batch.attach(kit,()=>{})).rejects.toThrow(/no free reservation/);
    release();
    await copy;
  });
  it('falls back to original JS on blocked fetch, invalid binary and missing WebAssembly',async()=>{
    expect(await start(async()=>{throw Error('The file could not be retrieved');})).toBeUndefined();
    expect(await start(async()=>new Uint8Array([1,2,3]))).toBeUndefined();
    const get=vi.fn(async()=>binary);
    vi.stubGlobal('WebAssembly',undefined);
    try {
      expect(await start(get)).toBeUndefined();
      expect(get).not.toHaveBeenCalled();
    } finally {vi.unstubAllGlobals();}
    const plain=withSectionBatch(undefined,()=>new Sections(8));
    expect(plain.positions.length).toBe(8*18);
    expect(plain.details.length).toBe(8*24);
    expect(plain.positions.buffer).not.toBe(plain.details.buffer);
    plain.dispose();
  });
  it('does not retain a stale arena or retry from a gameplay hit after a failed instantiation',async()=>{
    const ctor=vi.spyOn(WebAssembly,'Instance').mockImplementation(function(){
      throw new RangeError('Memory unavailable');
    });
    try {
      expect(await start(async()=>binary)).toBeUndefined();
      expect(ctor).toHaveBeenCalledTimes(1);
      expect(allocateSection(8)).toBeUndefined();
      const plain=new Sections(8);
      plain.clear();
      expect(ctor).toHaveBeenCalledTimes(1);
      plain.dispose();
    } finally {ctor.mockRestore();}
  });
  it('restores constructor-local scope on nested construction and exceptions',()=>{
    const pool={take:n=>n===2?'outer':undefined};
    expect(()=>withSectionBatch(pool,()=>{
      expect(allocateSection(2)).toBe('outer');
      expect(withSectionBatch(undefined,()=>allocateSection(2))).toBeUndefined();
      expect(allocateSection(2)).toBe('outer');
      throw Error('constructor');
    })).toThrow('constructor');
    expect(allocateSection(2)).toBeUndefined();
  });
  it('agrees byte-for-byte with all L0 JS results for six roles × 44 planes plus all released motion banks',()=>{
    // Avoid retaining six decoded L0s alongside the district/physics
    // suites in a reused Vitest process. Run one role at a time. Unlike
    // an optional benchmark, absence of files or native calls is fatal.
    const output=execFileSync(process.execPath,['--expose-gc',proof,'--check'],{
      encoding:'utf8',stdio:['ignore','pipe','pipe'],timeout:210000,
    });
    const {report,released}=JSON.parse(output.trim().split('\n').at(-1));
    expect(report.map(q=>q.role)).toEqual(expect.arrayContaining(candidates));
    expect(report.reduce((a,q)=>a+q.baseline,0)).toBeGreaterThanOrEqual(264);
    for(const r of report){
      expect(r.baseline).toBe(44);
      expect(r.motion).toBe(released.includes(r.role)?6:0);
      expect(r.native).toBeGreaterThan(r.cuts);
      expect(r.equalBytes).toBeGreaterThan(0);
      expect(r.referenceDigest).toBe(r.trialDigest);
      expect([r.open,r.overflow]).toEqual([0,0]);
    }
  },220000);
});
