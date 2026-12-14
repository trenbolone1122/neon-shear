import { describe,it,expect } from 'vitest';
import { Rng } from 'kiln-engine';
import { MotionDeck,Inspection,inspectNames,canInspect,type InspectStop } from '../../src/viewmodel/motion';
import { testAtlas } from './atlas';

const atlas=testAtlas();
const step=1/120;
function stage(seed=321) {
  const rng=new Rng(seed);
  const events:string[]=[];
  const deck=new MotionDeck(atlas,'idle',e=>events.push(e.name));
  const inspect=new Inspection(deck,()=>rng.next());
  return {deck,inspect,events};
}

describe('first-person motion atlas',()=>{
  it('has all three complete sampled inspections, normalized bones and no near-plane crossing',()=>{
    const row=atlas.row();
    const {offset}=atlas.manifest;
    expect(atlas.manifest.joints).toHaveLength(50);
    expect(atlas.manifest.fps).toBe(120);
    for (const [i,name] of inspectNames.entries()) {
      const clip=atlas.clip(name);
      expect(clip.duration).toBe([5.6,2.55,8.6][i]);
      const names=clip.events.map(x=>x.name);
      expect(names).toContain('ring');
      expect(names).toContain('whoosh');
      expect(names).toContain('pulse');
      let minDepth=Infinity,peakRelease=0,worst=0,discontinuity=0;
      const last=atlas.row();
      for (let k=0;k<clip.frames*2-1;k++) {
        atlas.at(clip,k/240,row);
        minDepth=Math.min(minDepth,-row[offset.base+2],-row[offset.tip+2]);
        peakRelease=Math.max(peakRelease,Math.hypot(row[offset.prop+4],row[offset.prop+5],row[offset.prop+6]));
        for (let j=atlas.qStart;j<atlas.qEnd;j+=4) {
          const n=Math.hypot(row[j],row[j+1],row[j+2],row[j+3]);
          worst=Math.max(worst,Math.abs(n-1));
          if (k) {
            const dot=last[j]*row[j]+last[j+1]*row[j+1]+last[j+2]*row[j+2]+last[j+3]*row[j+3];
            discontinuity=Math.max(discontinuity,1-Math.abs(dot));
          }
        }
        last.set(row);
      }
      expect(minDepth).toBeGreaterThan(.19);
      expect(worst).toBeLessThan(.00001);
      expect(discontinuity).toBeLessThan(.003);
      if (name==='inspectOrbit') expect(peakRelease).toBeGreaterThan(.3);
      else expect(peakRelease).toBeLessThan(.000001);
    }
  });
  it('fires events once on crossing their timeline markers even for uneven frame intervals',()=>{
    for (const name of inspectNames) {
      const {deck,inspect,events}=stage();
      expect(inspect.request(0,'skate',false,name)).toBe(true);
      let i=0;
      while (!deck.done) deck.advance([.0002,.045,.0078,.026,.016][i++%5]);
      deck.advance(step);
      expect(events).toEqual(deck.clip.events.map(e=>e.name));
      expect(deck.progress).toBe(1);
      expect(inspect.cancel('complete','idle')).toBe(true);
      expect(inspect.state().progress).toBe(1);
    }
  });
  it('chooses without repeats, opens with the study and reserves a minority of rolls for orbit',()=>{
    const {inspect}=stage();
    let last='';
    let rare=0;
    for (let i=0;i<1100;i++) {
      expect(inspect.request(i,'air',false)).toBe(true);
      if (!i) expect(inspect.variant).toBe('inspectStudy');
      expect(inspect.variant).not.toBe(last);
      last=inspect.variant!;
      if (last==='inspectOrbit') rare++;
      inspect.cancel('reset','idle',0);
    }
    expect(rare).toBeGreaterThan(35);
    expect(rare).toBeLessThan(130);
  });
  it('blocks attacks and non-traversal states, with interrupt priority on every frame including mid-flight',()=>{
    for (const state of ['skate','air'] as const) {
      expect(canInspect(state,false)).toBe(true);
      expect(canInspect(state,true)).toBe(false);
    }
    for (const state of ['dead','surf','dash','slide','grapple','wallrun'] as const) {
      expect(canInspect(state,false)).toBe(false);
    }
    const causes:InspectStop[]=['attack','jump','dash','wallrun','damage','deflect','grapple'];
    for (const cause of causes) {
      const {deck,inspect,events}=stage();
      expect(inspect.request(0,'skate',true)).toBe(false);
      inspect.request(1,'skate',false,'orbit');
      deck.seek(5.208);
      expect(deck.detached).toBe(true);
      expect(inspect.cancel(cause,'idle')).toBe(true);
      expect(inspect.state().active).toBe(false);
      expect(inspect.state().reason).toBe(cause);
      expect(deck.name).toBe('idle');
      for (let k=0;k<9;k++) deck.advance(step);
      expect(deck.mix).toBe(1);
      expect(deck.detached).toBe(false);
      expect(events).toHaveLength(0);
    }
  });
});
