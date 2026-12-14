import type {Box3,Frustum,Vector3} from 'three/webgpu';
import {DetailBlend,MAX_APPROACH,observeBox} from './continuity';

// Both the raster fallback and volume integration drive the source
// transmittance to precisely zero at 205 radial metres. Leave an extra
// metre for transforms, packed vertices and camera jitter, then keep a
// further six metres on the retreat side of the hysteresis.
export const OPAQUE_RANGE=206;
export const DORMANT_RANGE=212;
const SETTLE=.052;
const L2_METRES=84;
const enum Layer {Close=0,Middle=1,Far=2}

/** One immutable spatial identity for every mutually exclusive tier of
 * a given placement. Never base the outgoing tier's decision on a second
 * bounding box. The whole envelope includes moving rails and glazing.
 * Every tier lives in memory and is compiled during load. Prediction is
 * used for blend lead, never to decide whether a resource exists. */
export class RangeTrack {
  readonly blend=new DetailBlend();
  private distance=Infinity;
  private target=-1;
  private initialized=false;
  private radial=false;
  private inView=false;
  private minimum=Infinity;
  private incoming=false;
  tiers=1;
  glass=false;
  display=false;
  caster=false;
  constructor(readonly name:string,readonly bounds:Box3,readonly near:number) {}
  include(extent:Box3,tier:number,glazed=false):void {
    this.bounds.union(extent);
    this.tiers=Math.max(this.tiers,tier+1);
    if (glazed) this.glass=true;
  }
  private choose(distance:number,closing:number,previous:number):number {
    if (this.tiers<2) return Layer.Close;
    const ahead=Math.min(MAX_APPROACH,Math.max(0,closing))*(this.blend.seconds+SETTLE);
    const advancing=distance-ahead;
    // A brake just after a high-speed approach must not immediately undo
    // the transition. Require a real reversal in radial travel, not bob.
    if (previous>=0&&this.incoming&&distance<this.minimum+1.45) {
      if (previous===Layer.Close) return previous;
      if (previous===Layer.Middle&&advancing>=this.near) return previous;
    }
    if (advancing<this.near+(previous===Layer.Close?2.25:0)) return Layer.Close;
    if (this.tiers<3||advancing<L2_METRES+(previous>=0&&previous<=Layer.Middle?6:0))
      return Layer.Middle;
    return Layer.Far;
  }
  update(eye:Vector3,frustum:Frustum,dt:number,cut:boolean,mirror?:Frustum):void {
    const reset=!this.initialized||cut;
    const d=this.bounds.distanceToPoint(eye);
    const old=this.radial;
    const radial=d<=(old&&!reset?DORMANT_RANGE:OPAQUE_RANGE);
    if (this.initialized&&old!==radial)
      observeBox(this.name,'stream',+old,+radial,this.bounds,0,false,cut);
    this.initialized=true;
    this.radial=radial;
    if (!radial) {
      // Only the submission goes dormant. No disposed buffer, asynchronous
      // load, allocation or pipeline creation is necessary on the return.
      this.target=-1;
      this.display=this.caster=this.inView=this.incoming=false;
      this.minimum=this.distance=Infinity;
      if (this.blend.primary!==-1) this.blend.reset(-1);
      return;
    }
    const start=reset||!old;
    const visible=frustum.intersectsBox(this.bounds);
    if (!start&&visible!==this.inView)
      observeBox(this.name,'visibility',+this.inView,+visible,this.bounds,0,true);
    this.inView=visible;
    this.display=visible||!!mirror?.intersectsBox(this.bounds);
    const prev=start?-1:this.target;
    if (start) {
      this.incoming=false;
      this.minimum=d;
    } else {
      this.minimum=Math.min(this.minimum,d);
      if (d>=this.minimum+1.45) this.incoming=false;
    }
    const speed=!start&&dt>0?(this.distance-d)/dt:0;
    const next=this.choose(d,speed,prev);
    this.distance=d;
    if (next!==prev) {
      this.incoming=prev>next;
      this.minimum=d;
    }
    if (prev>=0&&prev!==next) {
      const duration=this.blend.seconds;
      observeBox(this.name,'lod',prev,next,this.bounds,duration);
      if ((prev===0)!==(next===0)) observeBox(this.name,'shadow',+(prev===0),+(next===0),this.bounds,duration);
      if (this.glass) observeBox(this.name,'interior',prev,next,this.bounds,duration);
    }
    this.target=next;
    if (start) this.blend.reset(next);
    else if (this.blend.active||this.blend.primary!==next) this.blend.step(next,dt);
    this.caster=this.blend.weight(0)!==0;
  }
}
