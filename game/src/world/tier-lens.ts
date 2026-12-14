/**
 * Optional control used ONLY by the standalone world.html acceptance
 * viewer. The shipped module graph does not import this file. The two
 * modes must not be confused:
 *
 * - A forced still changes only the final geometry coverage of the named
 *   kit. It is intentionally brutal, including the 84 m crown held a few
 *   centimetres from the camera. The normal range selector still runs.
 * - On a continuous rail NO result of the selector is changed. Read the
 *   weights supplied to the real instance compositor, including the sign
 *   on outgoing coverage, and record abrupt changes in the same frustum.
 */
import {RangeTrack} from '../perf/distance';

type Family='tree'|'facade'|'rail';
type Previous={
  frame:number;
  l0:number;
  l1:number;
  l2:number;
  active:boolean;
};
const empty=()=>({
  visible:0,forced:0,near:0,middle:0,horizon:0,blending:0,
  tree:0,facade:0,treeBlends:0,facadeBlends:0,fromHorizon:0,
  entries:0,settled:0,largestStep:0,worst:'',hard:0,invalid:0,
});

/** No controls are exposed in the game or even in a normal scout
 * session. Replacing update instead of exporting a production debug
 * branch also allows an RC snapshot to be audited byte for byte. */
export function tierLens() {
  let family:Family='rail',tier=-1,serial=0;
  let counts=empty();
  const previous=new WeakMap<RangeTrack,Previous>();
  const native=RangeTrack.prototype.update;
  const tree=/^(?:cherry|cherryBough)\//;
  const building=/^(?:upper|arcade|bathPavilion|compressor|roofline|wellColumn)\//;
  const instrument:typeof native=function(this:RangeTrack,eye,frustum,dt,cut,mirror) {
    native.call(this,eye,frustum,dt,cut,mirror);
    if(this.tiers<2||!this.display)return;
    const main=frustum.intersectsBox(this.bounds);
    const isTree=tree.test(this.name),isFacade=!isTree&&building.test(this.name);
    if(tier>=0&&(family==='tree'?isTree:isFacade)) {
      if(tier>=this.tiers)throw Error('No requested representation: '+this.name);
      this.blend.reset(tier);
      this.caster=tier===0;
      if(main)counts.forced++;
    }
    if(!main)return;
    counts.visible++;
    if(isTree)counts.tree++;
    if(isFacade)counts.facade++;
    const b=this.blend;
    const l0=Math.abs(b.weight(0)),l1=Math.abs(b.weight(1)),l2=Math.abs(b.weight(2));
    const sum=l0+l1+l2;
    if(!Number.isFinite(sum)||Math.abs(sum-1)>1e-6)counts.invalid++;
    if(l0>0)counts.near++;
    if(l1>0)counts.middle++;
    if(l2>0)counts.horizon++;
    if(b.active) {
      counts.blending++;
      if(isTree)counts.treeBlends++;
      if(isFacade)counts.facadeBlends++;
      if(b.secondary===2)counts.fromHorizon++;
    }
    const old=previous.get(this);
    if(old&&old.frame===serial-1&&!cut&&tier<0) {
      if(!old.active&&b.active)counts.entries++;
      if(old.active&&!b.active)counts.settled++;
      const step=Math.max(Math.abs(old.l0-l0),Math.abs(old.l1-l1),Math.abs(old.l2-l2));
      if(step>counts.largestStep){counts.worst=this.name;counts.largestStep=step;}
      if(step>=.999999)counts.hard++;
    }
    if(old){
      old.frame=serial;old.l0=l0;old.l1=l1;old.l2=l2;old.active=b.active;
    }else previous.set(this,{frame:serial,l0,l1,l2,active:b.active});
  };
  RangeTrack.prototype.update=instrument;
  return {
    select(next:Family,level=-1) {
      if(!['rail','tree','facade'].includes(next)||!Number.isInteger(level)||
        (next==='rail'?level!==-1:level<0||level>(next==='tree'?2:1)))throw Error('Invalid tier lens');
      tier=level;family=next;serial+=3;
      counts=empty();
      return {family,tier};
    },
    // One call between each pair of recorded frames. Reading without
    // step permits settling temporal history without advancing the sim.
    reset(){serial++;counts=empty();return serial;},
    sample:()=>({family,tier,serial,...counts}),
    restore(){if(RangeTrack.prototype.update===instrument)RangeTrack.prototype.update=native;},
  };
}
