import {MOVE,type EnemyView,type Vec3} from '../shared/contracts';
import {capsuleTime} from '../combat/contact';
import {addTo,clamp,copy,dot,lengthSq,normalize,point,set} from './math';

/** An active enemy publishes foot coordinates. The director is the only
 * owner of its body, and publishes the exact standing dimensions when a
 * slot is bound. Legacy fixtures describe just the two nominal sizes.
 * Nothing here creates a second sensor, changes a nav route or touches
 * the actor's articulated hurt volumes. */
export type Resident=EnemyView&{
  readonly radius?:number;
  readonly height?:number;
  clearance?(eye:Vec3,normal:Vec3,alpha?:number):number;
};

const ordinary:Readonly<Record<string,number>>={
  blade:1.788,gunner:1.788*1.019,sniper:1.788*1.039,leaper:1.788*.976,
  shield:1.69*1.481,brute:1.69*1.524,
};
const none:readonly Resident[]=[];
const playerRadius=MOVE.capsuleRadius;
const radius=(actor:Resident)=>actor.radius??(actor.size==='big'?.553:.3);
const height=(actor:Resident)=>actor.height??ordinary[actor.archetype]??(actor.size==='big'?2.5:1.788);

/** The player moves first in the fixed phase. Test against the last
 * committed feet, not Rapier's *next* kinematic transforms and never
 * an interpolated render pose. The other half-step belongs to the AI:
 * it sees the runner's just-committed position and stops its own travel
 * there. A dead actor can cease to block a subsequent tick immediately.
 *
 * Minkowski difference of two parallel upright capsules: a single
 * capsule with the SUM of the half-axis lengths and the SUM of the
 * radii. Time of impact therefore works at a walk, in a lunge and on
 * the entire 12 m dash, including a curved shoulder crossing on which
 * both endpoints of the current step could be clear.
 */
export class BodyTraffic {
  private units:readonly Resident[]=none;
  private readonly target=point();
  private readonly end=point();
  private readonly axis=point();
  readonly normal=point();
  id=-1;
  bumps=0;
  tests=0;
  last=-1;

  watch(units?:readonly EnemyView[]):void {
    this.units=units??none;
  }

  reset():void {
    this.bumps=this.tests=0;
    this.id=this.last=-1;
    this.units=none;
  }

  hit():void {
    this.bumps++;
    this.last=this.id;
  }

  /** Return seconds, just like a zero-offset Rapier shape cast. The
   * ordinary world cast and this result compete for the same travel
   * interval; neither can push the player past the earlier contact. */
  cast(p:Vec3,velocity:Vec3,duration:number,ownHeight:number):number {
    this.id=-1;
    if (!this.units.length||duration<=0) return Infinity;
    const end=addTo(this.end,p,velocity,duration);
    const x0=Math.min(p.x,end.x),x1=Math.max(p.x,end.x);
    const z0=Math.min(p.z,end.z),z1=Math.max(p.z,end.z);
    const y0=Math.min(p.y,end.y)-ownHeight*.5,y1=Math.max(p.y,end.y)+ownHeight*.5;
    let best=Infinity;
    for (let i=0;i<this.units.length;i++) {
      const actor=this.units[i];
      if (!actor.alive) continue;
      const feet=actor.position;
      const r=radius(actor),span=playerRadius+r;
      if (feet.x<x0-span||feet.x>x1+span||feet.z<z0-span||feet.z>z1+span||feet.y>y1) continue;
      const h=height(actor);
      if (feet.y+h<y0) continue;
      const half=Math.max(0,(ownHeight+h)*.5-span);
      const target=set(this.target,feet.x,feet.y+h*.5,feet.z);
      this.tests++;
      const t=capsuleTime(p,end,target,target,half,span);
      if (t>1||t>best||(t===best&&actor.id>=this.id)) continue;
      const y=p.y-target.y+velocity.y*duration*t;
      const axis=set(this.axis,p.x-target.x+velocity.x*duration*t,
        y-clamp(y,-half,half),p.z-target.z+velocity.z*duration*t);
      // An externally seated overlap must always have an escape:
      // separating and tangential motion are not hits. At the precise
      // centreline any transverse motion increases distance.
      if (lengthSq(axis)<1e-14||dot(velocity,normalize(axis))>=-.00004) continue;
      copy(this.normal,axis);
      this.id=actor.id;
      best=t;
    }
    return best*duration;
  }
}
