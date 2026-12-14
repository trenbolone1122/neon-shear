import {describe,expect,it} from 'vitest';
import {RadianceWriter,type Encode} from '../../src/perf/radiance';

// Encode one channel as its EXACT 32-bit accumulated sum. Recompile for
// each channel; even a discrepancy below a packed 8-bit threshold fails.
const encode=(component:number):Encode=>(buf,dst)=>{
  const bits=new Uint32Array(buf.buffer,buf.byteOffset,buf.length);
  const out=new Uint32Array(dst.buffer,dst.byteOffset,dst.length/4);
  for(let p=0;p<out.length;p++) out[p]=bits[p*3+component];
};
const on=(id:number)=>!inactive.has(id);
const inactive=new Set<number>();
const city={unpowered:(id:number)=>inactive.has(id)};
const zeros=()=>new Float32Array(3*4);
const room=32*1024*1024;

function matrix(owners:number[],budget=room) {
  const writer=new RadianceWriter(12);
  inactive.clear();
  const source=[101,111,121];
  for (let channel=0;channel<3;channel++) {
    writer.begin(owners);
    const active=writer.source(owners[0],city);
    const behind=writer.through(active,owners[1]);
    const behindBoth=writer.through(behind,owners[2]);
    expect(writer.through(behind,owners[2])).toBe(behindBoth);
    const first=writer.source(0,city);
    const late=writer.source(owners[owners.length-1],city);
    // Static prefix, conditionally visible light, static carry AFTER that,
    // then light through two independently movable neighboring leaves.
    writer.contribute(first,0,.03891,1/99,3.814697265625e-6);
    writer.contribute(active,0,.61639,.4665531136617652,.23);
    writer.contribute(first,0,Math.PI,.473,1.067265);
    writer.contribute(behindBoth,0,9.23,.00006734,.0061);
    writer.contribute(behind,3,.00002123982,.8339,23.712);
    writer.contribute(first,3,.003,1,1/7);
    writer.contribute(first,6,source[0],source[1],source[2]);
    writer.contribute(late,9,.875,.3838,.619);
    writer.contribute(first,9,62001.19,.0625,1.318);
    const convert=encode(channel);
    const path=writer.finish(zeros(),convert,budget);
    expect(path.compiled).toBe(owners.length<=3&&budget>0);
    expect(path.bytes).toBeGreaterThan(0);
    const actual=new Uint8Array(16),reference=new Uint8Array(16);
    const scratch=zeros();
    for (let mask=0;mask<16;mask++) {
      inactive.clear();
      for(let i=0;i<3;i++) if(mask>>i&1) inactive.add(owners[i]);
      if(mask&8) inactive.add(owners[owners.length-1]);
      const buf=zeros();
      const add=(p:number,x:number,y:number,z:number)=>{
        buf[p]+=x;buf[p+1]+=y;buf[p+2]+=z;
      };
      add(0,.03891,1/99,3.814697265625e-6);
      if(on(owners[0])) add(0,.61639,.4665531136617652,.23);
      add(0,Math.PI,.473,1.067265);
      if(on(owners[0])&&!on(owners[1])&&!on(owners[2])) add(0,9.23,.00006734,.0061);
      if(on(owners[0])&&!on(owners[1])) add(3,.00002123982,.8339,23.712);
      add(3,.003,1,1/7);
      add(6,source[0],source[1],source[2]);
      if(on(owners[owners.length-1])) add(9,.875,.3838,.619);
      add(9,62001.19,.0625,1.318);
      convert(buf,reference);
      expect(path.render(city,scratch,actual,convert)).toEqual(reference);
    }
  }
}

describe('mutable district radiance',()=>{
  it('retains every pre-pack bit for all combinations of emitter and occluders',()=>{
    matrix([47,10009,352]);
  });
  it('replays the same arithmetic with no lookup space left',()=>{
    matrix([44,77,99],0);
  });
  it('does not truncate a circuit above 32 overlapping owners or explode its lookup',()=>{
    matrix(Array.from({length:39},(_,j)=>j+300));
  });
  it('shares only byte-identical states and never treats powered as invisible',()=>{
    inactive.clear();
    const writer=new RadianceWriter(12);
    writer.begin([1,2,3]);
    const light=writer.source(1,city);
    const convert=encode(0);
    writer.contribute(light,0,.32,.34,.36);
    const path=writer.finish(zeros(),convert,room);
    expect(path.paths).toBe(8);
    expect(path.bytes).toBe(32);
    const sample=()=>path.render(city,zeros(),new Uint8Array(16),convert);
    const previous=sample();
    inactive.add(2);
    expect(sample()).toBe(previous);
    inactive.add(1);
    expect(sample()).not.toBe(previous);
    expect(sample().every(x=>x===0)).toBe(true);
    inactive.clear();
    expect(sample()).toBe(previous);
  });
  it('requires every moving occluder to have an explicit circuit address',()=>{
    inactive.clear();
    const writer=new RadianceWriter(12);
    writer.begin([3]);
    inactive.add(90);
    expect(writer.source(90,city)).toBe(-1);
    expect(writer.source(12,city)).toBe(0);
    expect(()=>writer.through(0,44)).toThrow(/Unregistered volume occluder/);
  });
});
