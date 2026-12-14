import {describe,it,expect} from 'vitest';
import {QualitySession,announceQuality,parseTier,qualitySetting,readQuality} from '../../src/perf/quality';

describe('Quality selection without live graph changes',()=>{
  it('clamps invalid or corrupt storage to automatic, never to a forced tier',()=>{
    for(const v of [true,0,undefined,null,'constructor','Ultra','low ',{}]) expect(parseTier(v)).toBe('auto');
    for(const v of qualitySetting.options) expect(parseTier(v)).toBe(v);
  });
  it('keeps automatic as the saved selection even with an explicit override',()=>{
    const s=new QualitySession('auto','ultra','Fixed by launch options.');
    expect(s.read().tier).toBe('ultra');
    expect(s.read().requested).toBe('auto');
    s.select('ultra');
    const prior=s.read();
    expect(prior.pending).toBe(true);
    s.select('low');
    expect(s.read().tier).toBe('ultra');
    expect(s.read().selected).toBe('low');
    expect(prior.selected).toBe('ultra');
    s.select(s.read().requested);
    expect(s.read().pending).toBe(false);
    expect(s.read().reason).toBe('Fixed by launch options.');
  });
  it('does not allocate while reading or repeating current values',()=>{
    const s=new QualitySession('low','low','Saved preference.');
    const prior=s.read();
    s.select('low');
    expect(s.read()).toBe(prior);
    expect(Object.isFrozen(s.read())).toBe(true);
  });
  it('releases exactly the active listener and cannot revoke a newer boot',()=>{
    type Choice=(name:string,value:unknown)=>void;
    const listeners=new Set<Choice>();
    const settings={
      get:()=> 'high',
      onChange:(listener:Choice)=>{ listeners.add(listener);return ()=>{listeners.delete(listener);}; },
    };
    const stop=announceQuality(settings,'medium','First');
    const newer=announceQuality(settings,'high','Second');
    try {
      stop();
      expect(listeners.size).toBe(1);
      for(const l of listeners) l('quality','medium');
      expect(readQuality().selected).toBe('medium');
      expect(readQuality().requested).toBe('high');
      expect(readQuality().tier).toBe('high');
      expect(readQuality().pending).toBe(true);
      for(const l of listeners) l('volume','high');
      expect(readQuality().pending).toBe(true);
      for(const l of listeners) l('quality','high');
      expect(readQuality().reason).toBe('Second');
    } finally { newer(); }
    expect(listeners.size).toBe(0);
  });
});
