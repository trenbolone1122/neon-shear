import { Vector3 } from 'three/webgpu';
import { LocalPose,Travel,maskFor,type MotionBank,type Capture,type Beat,type Side } from './capture';
import type { Joints } from './joints';

const endTolerance=1e-8;
const saturate=(s:number)=>Math.max(0,Math.min(1,s));
const fit=(t:number)=>t*t*t*(10+t*(-15+t*6));
const angle=(a:number)=>Math.atan2(Math.sin(a),Math.cos(a));
const slow=['walk','left','right','back'] as const;
const fast=['run','left','right','back'] as const;
export type EmitBeat=(name:Beat,seconds:number)=>void;

/** Fixed-step cursor. Absolute times, inclusive end, exclusive start.
 * A marker at zero belongs to the first evaluation or wrap only. A
 * render, inspection, or seek never generates a gameplay contact. */
class Cursor {
  readonly delta=new Travel();
  readonly a=new Travel();
  readonly b=new Travel();
  clip!:Capture;
  time=0;
  rate=1;
  cycles=0;
  events=0;
  finished=false;
  private first=true;
  private next=0;
  start(clip:Capture,time:number,includeStart:boolean):void {
    this.clip=clip;
    this.rate=1;
    this.time=saturate(time/clip.duration)*clip.duration;
    this.cycles=this.events=this.next=0;
    this.finished=false;
    this.first=includeStart;
    this.delta.set();
    const threshold=this.time+(includeStart?-endTolerance:endTolerance);
    while (this.next<clip.markers.length && clip.markers[this.next].at<=threshold) this.next++;
  }
  copy(cursor:Cursor):void {
    this.start(cursor.clip,cursor.time,false);
    this.rate=cursor.rate;
    this.finished=cursor.finished;
  }
  private emit(post?:EmitBeat):void {
    const markers=this.clip.markers;
    while (this.next<markers.length) {
      const marker=markers[this.next];
      if (marker.at>this.time+endTolerance) break;
      this.next++;
      this.events|=marker.mask;
      post?.(marker.name,marker.at);
    }
  }
  private segment(stop:number,post?:EmitBeat):void {
    const clip=this.clip;
    clip.travel(this.time,this.a);
    clip.travel(stop,this.b);
    this.delta.append(this.a,this.b);
    this.time=stop;
    this.emit(post);
  }
  advance(dt:number,rate:number,post?:EmitBeat):void {
    this.rate=rate;
    this.delta.set();this.events=0;
    if (this.first) {this.emit(post);this.first=false;}
    if (this.finished || rate===0 || dt===0) return;
    const clip=this.clip;
    let remainder=dt*rate;
    while (this.time+remainder>=clip.duration-endTolerance) {
      remainder=Math.max(0,remainder-(clip.duration-this.time));
      this.segment(clip.duration,post);
      if (!clip.meta.loop) {this.finished=true;return;}
      this.cycles++;
      this.next=0;this.time=0;
      this.emit(post);
    }
    if (remainder>endTolerance) this.segment(this.time+remainder,post);
  }
}

/** Dual-head clip player, sampled before FK. The outgoing track keeps
 * its own cadence, shift, and closing step through a fade. Only the
 * incoming head owns gameplay events. Interrupting a fade snapshots its
 * *actual* blended output, so a parry or broken plate cannot snap back
 * to the unblended animation. No per-bone or per-step allocation. */
export class Playback {
  private readonly main=new Cursor();
  private readonly off=new Cursor();
  private readonly source:LocalPose;
  private readonly incoming:LocalPose;
  readonly pose:LocalPose;
  readonly delta=new Travel();
  readonly total=new Travel();
  private readonly origin=new Travel();
  private readonly partial=new Travel();
  private readonly atTime=new Travel();
  private readonly current=new Travel();
  private readonly ext=new Vector3();
  private fade=0;
  private elapsed=0;
  private staticSource=false;
  blend=1;
  changes=0;
  constructor(readonly bank:MotionBank,id='idleA',start=0) {
    this.pose=new LocalPose(bank.count);
    this.source=new LocalPose(bank.count);
    this.incoming=new LocalPose(bank.count);
    this.restart(id,start);
  }
  get track():Capture {return this.main.clip;}
  get name():string {return this.main.clip.name;}
  get seconds():number {return this.main.time;}
  get phase():number {return this.main.time/this.track.duration;}
  get rate():number {return this.main.rate;}
  get cycles():number {return this.main.cycles;}
  get finished():boolean {return this.main.finished;}
  get mask():number {return this.main.events;}
  /** The destination BEFORE the local-quaternion crossfade. A plant
   * transfer needs this pose: a midpoint of two leg configurations is
   * neither their contact point nor their interpolated ankle position. */
  get destination():LocalPose {return this.blend<1?this.incoming:this.pose;}
  get mixTime():number {return this.fade;}
  fired(name:Beat):boolean {return (this.main.events&maskFor(name))!==0;}
  supports(side:Side):boolean {
    const incoming=this.main.clip.planted(side,this.main.time);
    // Leave an outgoing fixed support early if the incoming stride
    // immediately lifts it. Holding it through half the blend first
    // drives the leg to full extension, then folds it in one frame
    // when the other foot takes the weight (alert → walk in particular).
    if (!incoming&&this.blend>.009&&this.main.clip.distance>.001) return false;
    if (this.blend>=.5 || this.staticSource) return incoming;
    return this.off.clip.planted(side,this.off.time);
  }
  restart(id:string,start=0):void {
    const track=this.bank.get(id);
    this.main.start(track,start,true);
    this.fade=this.elapsed=0;this.blend=1;
    this.delta.set();this.total.set();
    track.sample(this.main.time,this.pose);
    this.changes=0;
  }
  /** phaseMatch=true aligns *support* on locomotion changes, not just
   * phase modulo one. A mirrored strafe can start half a cycle later.
   * One-frame shot, strike and step events are never retroactively
   * emitted just because the incoming clip starts mid-cycle. */
  private matching(track:Capture):number {
    const left=this.supports('L'),right=this.supports('R');
    const a=this.phase*track.duration,b=((this.phase+.5)%1)*track.duration;
    if (left===right) return a;
    const side=left?'L':'R';
    return !track.planted(side,a)&&track.planted(side,b)?b:a;
  }
  cross(id:string,duration:number,phaseMatch=false,force=false,start=0):boolean {
    const clip=this.bank.get(id);
    if (!force&&clip===this.track) return false;
    const sync=phaseMatch&&clip.meta.loop&&this.track.meta.loop;
    const at=sync?this.matching(clip):start;
    this.staticSource=this.blend<1;
    this.partial.set(this.delta.x,this.delta.z,this.delta.yaw);
    if (this.staticSource) this.source.copy(this.pose);
    else this.off.copy(this.main);
    this.main.start(clip,at,!sync);
    this.fade=Math.max(0,duration);
    this.elapsed=0;
    this.blend=this.fade>0?0:1;
    this.changes++;
    this.total.set();this.delta.set();
    if (!this.fade) clip.sample(at,this.pose);
    return true;
  }
  /** Non-eventful, exact audition. Destructive to this player's loop
   * history, never called on a live combat cursor. */
  seek(seconds:number):void {
    const clip=this.track;
    if (!Number.isFinite(seconds)) throw Error('Invalid capture seek');
    this.main.start(clip,seconds,false);
    this.fade=this.elapsed=0;this.blend=1;
    this.delta.set();
    clip.sample(this.seconds,this.pose);
    this.total.set();
    this.total.append(clip.travel(0,this.origin),clip.travel(this.seconds,this.current));
  }
  advance(dt:number,rate=1,post?:EmitBeat):void {
    if (!(dt>=0&&dt<=4&&rate>=0&&rate<=10)) throw Error('Out-of-range animation interval');
    this.main.advance(dt,rate,post);
    const d=this.main.delta;
    this.delta.set(d.x,d.z,d.yaw);
    if (this.blend<1) {
      this.elapsed+=dt;
      this.blend=fit(saturate(this.elapsed/this.fade));
      if (!this.staticSource) {
        this.off.advance(dt,this.off.rate);
        this.off.clip.sample(this.off.time,this.source);
      }
      this.track.sample(this.seconds,this.incoming);
      this.pose.copy(this.source).mix(this.incoming,this.blend);
      this.delta.addScaled(this.staticSource?this.partial:this.off.delta,1-this.blend);
    } else this.track.sample(this.seconds,this.pose);
    this.total.append(this.origin.set(),this.delta);
  }
  apply(rig:Joints):void {
    this.pose.apply(rig);
  }
  /** Source heading and lateral swing are preserved when a path solver
   * steers a stride. scale only converts bind metres to game metres.
   * The caller applies floor, column and squad spacing constraints. */
  displacement(out:Vector3,yaw:number,scale:number,steer=0):Vector3 {
    const h=yaw-Math.PI+steer,c=Math.cos(h),s=Math.sin(h);
    const d=this.delta;
    return out.set((d.x*c+d.z*s)*scale,0,(d.z*c-d.x*s)*scale);
  }
  travelAt(seconds:number,origin:number,yaw:number,scale:number,out=this.ext):Vector3 {
    this.current.set();
    this.current.append(this.track.travel(origin,this.origin),this.track.travel(seconds,this.atTime));
    const c=Math.cos(yaw-Math.PI),s=Math.sin(yaw-Math.PI),d=this.current;
    return out.set((d.x*c+d.z*s)*scale,0,(d.z*c-d.x*s)*scale);
  }
  /** Choose the nearest authored sector with hysteresis. An angle near
   * the diagonal may cross zero several times on a navigation corner. */
  sector(bearing:number,running:boolean):string {
    let best=running?'run':'walk',error=Infinity;
    for (const id of running?fast:slow) {
      const clip=this.bank.clips.get(id);
      if (!clip||clip.distance<.001) continue;
      const merit=Math.abs(angle(bearing-clip.bearing))-(this.name===id?.182:0);
      if (merit<error) {error=merit;best=id;}
    }
    return best;
  }
  state() {
    return {slot:this.name,time:this.seconds,sourceFps:this.track.rate,duration:this.track.duration,
      phase:this.phase,rate:this.rate,loops:this.cycles,finished:this.finished,
      markers:this.mask,blend:this.blend,changes:this.changes,
      support:[this.supports('L'),this.supports('R')],root:[this.total.x,this.total.z,this.total.yaw]};
  }
}
