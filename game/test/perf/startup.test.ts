import {describe,it,expect,vi} from 'vitest';
import {BufferAttribute,BufferGeometry,type WebGPURenderer} from 'three/webgpu';
import {chooseTier,medianMs,scaleLadder,safeDisplay} from '../../src/perf/calibration';
import {UploadWindow,stageGeometry} from '../../src/perf/uploads';
import {schedule,preferredMaster} from '../../src/perf/chassisStream';
import {dimensions} from '../../src/perf/workshop';
import {validateArray} from '../../src/perf/laminates';
import {roleNames,type Blueprint} from '../../src/enemies/data';
import layout from '../../src/perf/chassis-survey.json';

describe('Startup graphics calibration',()=>{
  it('uses filtered medians and requires at least three credible samples',()=>{
    expect(medianMs([1,99,.5])).toBe(1);
    expect(medianMs([3,Infinity,NaN,-15,1,4,2])).toBe(2.5);
    expect(medianMs([1,1])).toBe(Infinity);
    expect(medianMs([])).toBe(Infinity);
  });
  it('requires a measured adapter, enough system capacity and native compression',()=>{
    const p=1920*1080;
    expect(chooseTier(.52,8,p,true)).toBe('ultra');
    expect(chooseTier(.52,6,p,true)).toBe('high');
    expect(chooseTier(3.1,8,p,true)).toBe('medium');
    expect(chooseTier(.52,4,p,true)).toBe('low');
    expect(chooseTier(.52,8,p,false)).toBe('low');
    expect(chooseTier(.52,8,0,true)).toBe('low');
    for(const v of [0,NaN,Infinity,-1,35])expect(chooseTier(v,8,p,true)).toBe('low');
    expect(chooseTier(1.1,8,p*4,true)).not.toBe('ultra');
  });
  it('never removes a post effect or reduces Ultra/High; only scales behind a paused menu',()=>{
    expect(scaleLadder('ultra')).toEqual([{scale:1,off:[]}]);
    expect(scaleLadder('high')).toEqual([{scale:1,off:[]}]);
    for(const tier of ['medium','low'] as const) {
      const rungs=scaleLadder(tier);
      expect(rungs[0].scale).toBe(1);
      expect(rungs.every((r,i)=>!r.off.length&&r.scale>0&&(!i||r.scale<rungs[i-1].scale))).toBe(true);
    }
    for(const s of ['title','pause','result','options']){
      expect(safeDisplay(s,true)).toBe(true);
      expect(safeDisplay(s,false)).toBe(false);
    }
    for(const s of [undefined,'playing','dash','death'])expect(safeDisplay(s,true)).toBe(false);
  });
});

describe('Ferry scheduling and shell survey',()=>{
  it('schedules each missing tier once, retaining near L0 even on 4 GB',()=>{
    const front=['blade','gunner','shield'] as const;
    const full=schedule(roleNames,front,0),low=schedule(roleNames,front,1);
    expect(full.slice(0,4)).toEqual([{role:'blade',level:1},{role:'gunner',level:1},
      {role:'blade',level:0},{role:'gunner',level:0}]);
    expect(full.length).toBe(15);
    expect(new Set(full.map(r=>r.role+'/'+r.level)).size).toBe(full.length);
    expect(low).toEqual(full.filter(job=>job.level!==0));
    for(const quality of ['low','medium','high','ultra','auto',undefined]) {
      const master=preferredMaster(quality);
      expect(master).toBe(0);
      expect(schedule(roleNames,front,master)).toEqual(full);
    }
  });
  it('rejects a stale hull or file length before publishing any projection data',()=>{
    for(const role of roleNames) {
      const record=layout[role];
      const spec={role,seed:record.seed,joints:new Array(record.hulls.length/6),
        meshes:record.wire.map((bytes,i)=>({bytes,name:role+'.'+i+'.glb'}))} as Blueprint;
      expect(dimensions(spec)).toBe(record);
      spec.seed++;
      expect(()=>dimensions(spec)).toThrow();
      spec.seed--;
      spec.meshes[1].bytes++;
      expect(()=>dimensions(spec)).toThrow();
    }
  });
});

describe('Upload handoff',()=>{
  const page=1024*1024;
  it('grants only a bounded FIFO, never pays down a wall-clock backlog',async()=>{
    const now=vi.spyOn(performance,'now').mockReturnValue(1000);
    const window=new UploadWindow();
    try {
      const granted:number[]=[];
      const items=Array.from({length:9},(_,i)=>
        Promise.resolve(window.slice(page)).then(()=>granted.push(i)));
      await Promise.resolve();
      expect(granted).toEqual([]);
      window.end(false);
      await Promise.resolve();
      expect(granted).toEqual([0,1]);
      now.mockReturnValue(999999);
      window.end(true);
      await Promise.resolve();
      expect(granted).toEqual([0,1,2,3,4,5,6,7]);
      window.end(false);
      await Promise.all(items);
      expect(granted[8]).toBe(8);
      expect(window.total).toBe(9*page);
      expect(window.waits).toBe(9);
      now.mockReturnValue(1000001);
      const blocked=Promise.resolve(window.slice(0));
      window.dispose();
      await expect(blocked).rejects.toThrow('cancelled');
      expect(()=>window.slice(8)).toThrow('cancelled');
    } finally {now.mockRestore();window.dispose();}
  });
  it('only registers aliases once and publishes nothing before its queue fence',async()=>{
    const now=vi.spyOn(performance,'now').mockReturnValue(1000);
    const window=new UploadWindow();
    let done!:()=>void;
    const fence=new Promise<void>(resolve=>{done=resolve;});
    const seen=new Map<BufferAttribute,{buffer?:unknown}>();
    const handoff:number[]=[],uploads:number[]=[];
    const renderer={
      _attributes:{update:(a:BufferAttribute,kind:number)=>{
        expect(seen.get(a)?.buffer).toBeDefined();
        handoff.push(kind);
      }},
      backend:{isWebGPUBackend:true,
        get:(a:BufferAttribute)=>{if(!seen.has(a))seen.set(a,{});return seen.get(a);},
        device:{limits:{maxBufferSize:page*8},createBuffer:()=>({destroy:vi.fn()}),queue:{
          writeBuffer:(_b:unknown,_o:number,v:Uint8Array)=>uploads.push(v.byteLength),
          onSubmittedWorkDone:()=>fence,
        }},
      },
    } as unknown as WebGPURenderer;
    const g=new BufferGeometry();
    g.setIndex(new BufferAttribute(new Uint32Array([0,1,2]),1));
    const pos=new BufferAttribute(new Float32Array(9),3);
    const normal=new BufferAttribute(new Int16Array(12),4,true);
    g.setAttribute('position',pos);
    g.setAttribute('normal',normal);
    g.setAttribute('_nrm',normal);
    try {
      window.end(false);
      const task=stageGeometry(renderer,g,window,'fixture');
      await Promise.resolve();
      expect(uploads).toEqual([12,36,24]);
      expect(handoff).toEqual([]);
      expect([...seen.values()].every(o=>!o.buffer)).toBe(true);
      done();
      expect(await task).toBe(72);
      expect(handoff).toEqual([2,1,1]);
      expect(await stageGeometry(renderer,g,window,'alias')).toBe(0);
      expect(handoff).toEqual([2,1,1]);
    } finally {done();now.mockRestore();window.dispose();g.dispose();}
  });
});

describe('Compressed surface invariants',()=>{
  it('requires an independent, complete UASTC tail and calibrated transfer function',()=>{
    const size=1024,levels=11,descriptor=80+24*levels;
    const data=new Uint8Array(descriptor+48+levels);
    const view=new DataView(data.buffer);
    const words=[0x58544bab,0xbb303220,0x0a1a0a0d,0,1,size,size,0,3,1,levels,2,descriptor,48];
    words.forEach((v,i)=>view.setUint32(i*4,v,true));
    data[descriptor+12]=166;
    data[descriptor+14]=2;
    for(let i=0;i<levels;i++) {
      const p=80+i*24;
      view.setBigUint64(p,BigInt(data.length-1-i),true);
      view.setBigUint64(p+8,1n,true);
      view.setBigUint64(p+16,BigInt(Math.ceil((size>>i)/4)**2*16*3),true);
    }
    expect(()=>validateArray(data,size,'base')).not.toThrow();
    expect(()=>validateArray(data,size,'orm')).toThrow();
    expect(()=>validateArray(data,4096,'base')).toThrow();
    data[descriptor+14]=1;
    expect(()=>validateArray(data,size,'orm')).not.toThrow();
    view.setBigUint64(80+24*(levels-1)+16,16n,true);
    expect(()=>validateArray(data,size,'orm')).toThrow();
  });
});
