/** The Blender baker writes roots, joint quaternions, a palm-relative prop
 * transform and optics in a single interleaved stream. This reader has no
 * browser dependency. The simulation and the camera use the same sampler. */
import type { MoveState } from '../shared/contracts';

export type MotionKind='inspection'|'locomotion'|'action'|'attack'|'recovery';
export interface MotionEvent {
  t:number;
  name:string;
  volume:number;
  rate:number;
  pan:number;
  value:number;
}
export interface Clip {
  offset:number;
  frames:number;
  duration:number;
  loop:boolean;
  kind:MotionKind;
  events:readonly MotionEvent[];
  contact:readonly [number,number][];
  source:string;
  notes:string;
  recovery:number;
}
export interface MotionManifest {
  format:string;
  fps:number;
  bytes:number;
  stride:number;
  roots:readonly string[];
  joints:readonly string[];
  offset:{prop:number;base:number;tip:number;lens:number};
  clips:Record<string,Clip>;
}

const clamp01=(x:number)=>x<0?0:x>1?1:x;
const smooth=(x:number)=>x*x*(3-2*x);

/** Short-arc unit interpolation of a contiguous XYZW block. A near-zero
 * separation takes the normalized linear path, with no acos precision loss.
 * Both source sequences can be backed by the same typed array. */
function rotations(out:Float32Array,i:number,a:Float32Array,j:number,b:Float32Array,k:number,mix:number):void {
  const ax=a[j],ay=a[j+1],az=a[j+2],aw=a[j+3];
  const bx=b[k],by=b[k+1],bz=b[k+2],bw=b[k+3];
  const dot=ax*bx+ay*by+az*bz+aw*bw;
  const cosine=Math.abs(dot);
  let l=1-mix,r=mix;
  if (cosine<.9995) {
    const theta=Math.acos(cosine);
    const inv=1/Math.sin(theta);
    l=Math.sin(l*theta)*inv;
    r=Math.sin(r*theta)*inv;
  }
  if (dot<0) r=-r;
  const x=l*ax+r*bx,y=l*ay+r*by,z=l*az+r*bz,w=l*aw+r*bw;
  const s=1/Math.sqrt(x*x+y*y+z*z+w*w);
  out[i]=x*s;
  out[i+1]=y*s;
  out[i+2]=z*s;
  out[i+3]=w*s;
}

/** A valid elbow channel is Rx(flexion) · Ry(pronation), not a free
 * ball-and-socket. A geodesic between valid endpoints generally contains
 * an illegal lateral component when BOTH values change. Split the angles
 * on the main joint, preserve the shortest roll in projective quaternion
 * space (period π for a half angle), then recompose without allocating.
 * Flexion is in [-150°,150°], so its cos(half) never vanishes. */
function hinge(out:Float32Array,i:number,a:Float32Array,j:number,b:Float32Array,k:number,t:number):void {
  const ax=a[j],ay=a[j+1],az=a[j+2],aw=a[j+3];
  const bx=b[k],by=b[k+1],bz=b[k+2],bw=b[k+3];
  const flexA=Math.atan2(ax*aw+az*ay,ay*ay+aw*aw);
  const flexB=Math.atan2(bx*bw+bz*by,by*by+bw*bw);
  const rollA=Math.atan2(ay,aw);
  const delta=Math.atan2(by*aw-bw*ay,bw*aw+by*ay);
  const roll=rollA+(delta-Math.PI*Math.round(delta/Math.PI))*t;
  const flex=flexA+(flexB-flexA)*t;
  const sf=Math.sin(flex),cf=Math.cos(flex);
  const sr=Math.sin(roll),cr=Math.cos(roll);
  out[i]=sf*cr;
  out[i+1]=cf*sr;
  out[i+2]=sf*sr;
  out[i+3]=cf*cr;
}

export class MotionAtlas {
  readonly data:Float32Array;
  readonly qStart:number;
  readonly qEnd:number;
  readonly lens:number;
  readonly prop:number;
  readonly count:number;
  private readonly leftElbow:number;
  private readonly rightElbow:number;

  constructor(readonly manifest:MotionManifest,bytes:Uint8Array) {
    const m=this.manifest;
    this.qStart=m.roots.length*3;
    this.prop=m.offset.prop;
    this.qEnd=this.prop+4;
    this.lens=m.offset.lens;
    this.count=Object.keys(m.clips).length;
    this.leftElbow=this.qStart+4*m.joints.indexOf('mixamorig:LeftForeArm');
    this.rightElbow=this.qStart+4*m.joints.indexOf('mixamorig:RightForeArm');
    if (m.format!=='shear-animation-2'||m.stride!==this.lens+8||
        this.leftElbow<this.qStart||this.rightElbow<this.qStart||
        this.prop!==this.qStart+m.joints.length*4||m.bytes!==bytes.byteLength||
        bytes.byteLength%(m.stride*4)!==0||!(m.fps>0)) {
      throw new Error('Motion manifest does not match its sample stream');
    }
    const aligned=bytes.byteOffset%4===0?bytes:bytes.slice();
    this.data=new Float32Array(aligned.buffer,aligned.byteOffset,aligned.byteLength/4);
    for (const [name,c] of Object.entries(m.clips)) {
      if (c.frames<2||c.offset<0||c.offset+c.frames*m.stride>this.data.length||
          Math.abs((c.frames-1)/m.fps-c.duration)>1e-5) {
        throw new Error('Invalid motion interval: '+name);
      }
      let last=-1;
      for (const event of c.events) {
        if (event.t<last||event.t<0||event.t>c.duration) throw new Error('Invalid cue track: '+name);
        last=event.t;
      }
    }
  }

  clip(name:string):Clip {
    const clip=this.manifest.clips[name];
    if (!clip||typeof clip.offset!=='number') throw new Error('No authored animation: '+name);
    return clip;
  }

  row():Float32Array {return new Float32Array(this.manifest.stride);}

  interpolate(out:Float32Array,a:Float32Array,j:number,b:Float32Array,k:number,t:number):void {
    for (let i=0;i<this.qStart;i++) out[i]=a[i+j]+(b[i+k]-a[i+j])*t;
    for (let i=this.qStart;i<this.qEnd;i+=4) {
      if (i===this.leftElbow||i===this.rightElbow) hinge(out,i,a,j+i,b,k+i,t);
      else rotations(out,i,a,j+i,b,k+i,t);
    }
    for (let i=this.qEnd;i<out.length;i++) out[i]=a[i+j]+(b[i+k]-a[i+j])*t;
  }

  at(clip:Clip,seconds:number,out:Float32Array):void {
    const exact=clamp01(seconds/clip.duration)*(clip.frames-1);
    const frame=Math.floor(exact);
    const index=clip.offset+frame*this.manifest.stride;
    const mix=exact-frame;
    if (mix<1e-6||frame>=clip.frames-1) {
      for (let i=0;i<out.length;i++) out[i]=this.data[index+i];
    } else this.interpolate(out,this.data,index,this.data,index+this.manifest.stride,mix);
  }
}

export type MotionSink=(event:MotionEvent,clip:string)=>void;

/** Changes happen in fixed(), never during a draw. A transition snapshots
 * the current *resolved* pose. This keeps an interrupted transition as
 * continuous as an interruption of an ordinary playing clip. */
export class MotionDeck {
  readonly row:Float32Array;
  readonly previous:Float32Array;
  private readonly source:Float32Array;
  private readonly next:Float32Array;
  private index=0;
  private blend=0;
  private age=0;
  private crossfade=1;
  // A transition can snapshot the result of another unfinished transition.
  // Carry one extra scalar alongside the two atlas samples and the source.
  // Merely testing the name of the current clip misses this contribution.
  private observed=0;
  private earlier=0;
  private sourceWeight=0;
  private picture=0;
  private cycles=0;
  private serial=0;
  private cueCount=0;
  private recent='';
  private pulseCount=0;
  private lastPulse=0;
  private lastTime=0;
  name:string;
  clip:Clip;
  time=0;
  done=false;

  constructor(readonly atlas:MotionAtlas,initial:string,private readonly sink?:MotionSink) {
    this.name=initial;
    this.clip=atlas.clip(initial);
    this.observed=this.earlier=+(this.clip.kind==='inspection');
    this.row=atlas.row();
    this.previous=atlas.row();
    this.source=atlas.row();
    this.next=atlas.row();
    atlas.at(this.clip,0,this.row);
    this.previous.set(this.row);
  }

  get progress():number {return this.time/this.clip.duration;}
  get mix():number {return this.crossfade;}
  get poseStamp():number {return this.picture;}
  inspectionWeight(alpha:number):number {
    // Use exactly the early-outs from draw(). An almost-zero residual
    // is NOT clean when either sample still affects the visible pose.
    if(alpha>=.99999)return this.observed;
    if(alpha<=.00001)return this.earlier;
    return (1-alpha)*this.earlier+alpha*this.observed;
  }
  get energy():number {return this.row[this.atlas.lens+4];}
  get detached():boolean {return this.row[this.atlas.lens+7]>.00001;}

  private sample():void {
    this.crossfade=this.blend>0?smooth(clamp01(this.age/this.blend)):1;
    this.observed=(1-this.crossfade)*this.sourceWeight+this.crossfade*+(this.clip.kind==='inspection');
    if (this.crossfade<1) {
      this.atlas.at(this.clip,this.time,this.next);
      this.atlas.interpolate(this.row,this.source,0,this.next,0,this.crossfade);
    } else this.atlas.at(this.clip,this.time,this.row);
  }

  private cues(deliver:boolean):void {
    const list=this.clip.events;
    while (this.index<list.length&&list[this.index].t<=this.time+1e-8) {
      const e=list[this.index++];
      if (!deliver) continue;
      this.recent=e.name;
      this.lastTime=e.t;
      this.cueCount++;
      if (e.name==='pulse') {
        this.pulseCount++;
        this.lastPulse=e.value;
      }
      this.sink?.(e,this.name);
    }
  }

  play(name:string,blend=.082,offset=0):void {
    const next=this.atlas.clip(name);
    this.sourceWeight=this.earlier=this.observed;
    this.source.set(this.row);
    this.previous.set(this.row);
    this.name=name;
    this.clip=next;
    this.index=0;
    this.cycles=0;
    this.serial++;
    this.time=Math.max(0,Math.min(offset,next.duration));
    this.age=0;
    this.blend=Math.max(0,blend);
    this.done=false;
    this.cues(offset===0);
    this.sample();
    if (!this.blend){
      this.earlier=this.observed;
      this.previous.set(this.row);
    }
  }

  /** QA and contact-sheet scrub. Does not synthesize missed audio cues. */
  seek(seconds:number):void {
    if (!Number.isFinite(seconds)) return;
    this.time=Math.max(0,Math.min(seconds,this.clip.duration));
    this.done=!this.clip.loop&&this.time>=this.clip.duration;
    this.index=0;
    this.age=this.blend;
    this.cues(false);
    this.sample();
    this.earlier=this.observed;
    this.previous.set(this.row);
  }

  advance(dt:number,rate=1):void {
    this.previous.set(this.row);
    this.earlier=this.observed;
    if (dt<=0||rate<0) return;
    this.picture++;
    this.age+=dt;
    if (!this.done) {
      let end=this.time+dt*rate;
      const duration=this.clip.duration;
      if (this.clip.loop) {
        while (end>=duration) {
          this.time=duration;
          this.cues(true);
          this.index=0;
          this.cycles++;
          end-=duration;
        }
      } else if (end>=duration-1e-8) {
        end=duration;
        this.done=true;
      }
      this.time=end;
      this.cues(true);
    }
    this.sample();
  }

  draw(out:Float32Array,alpha:number):Float32Array {
    if (alpha>=.99999) return this.row;
    if (alpha<=.00001) return this.previous;
    this.atlas.interpolate(out,this.previous,0,this.row,0,alpha);
    return out;
  }

  state() {
    return {clip:this.name,kind:this.clip.kind,seconds:this.time,duration:this.clip.duration,
      progress:this.progress,mix:this.mix,cycles:this.cycles,serial:this.serial,
      complete:this.done,source:this.clip.source,detached:this.detached,
      cues:this.cueCount,lastCue:this.recent,lastCueAt:this.lastTime,
      pulses:this.pulseCount,lastPulse:this.lastPulse,librarySize:this.atlas.count};
  }
}

export const inspectNames=['inspectStudy','inspectFlourish','inspectOrbit'] as const;
export type InspectName=typeof inspectNames[number];
export type InspectStop='attack'|'dash'|'jump'|'wallrun'|'damage'|'deflect'|'grapple'|'reset'|'complete'|'slide'|'surf';
export type InspectRequest='study'|'flourish'|'orbit'|InspectName|'auto';

export function canInspect(mode:MoveState,attacking:boolean):boolean {
  return !attacking&&(mode==='skate'||mode==='air');
}

/** Inspection is not a movement mode. The fixed-step player controller owns
 * priority and time. Orbit has a small independent draw, not a predictable
 * every-third-press pattern. Explicit requests are reserved for QA. */
export class Inspection {
  active=false;
  variant:InspectName|null=null;
  start=-1;
  count=0;
  reason:InspectStop|null=null;
  private last=0;
  private completed=0;
  private blocked=0;
  private duration=0;

  constructor(readonly deck:MotionDeck,private readonly random:()=>number) {}

  /** A district restart restores the opening prompt and the first study.
   * A gate respawn or individual cancellation must not reset the sequence:
   * those are still part of the current run. The caller starts a fresh
   * draw pose immediately, so this does not emit any animation events. */
  reset():void {
    this.active=false;
    this.variant=this.reason=null;
    this.start=-1;
    this.count=this.completed=this.blocked=this.duration=this.last=0;
  }

  private choose(request:InspectRequest):InspectName|null {
    switch (request) {
      case 'study':case 'inspectStudy':return 'inspectStudy';
      case 'flourish':case 'inspectFlourish':return 'inspectFlourish';
      case 'orbit':case 'inspectOrbit':return 'inspectOrbit';
      case 'auto':{
        if (!this.variant) return 'inspectStudy';
        const r=this.random();
        if (this.variant==='inspectOrbit') return r<.72?'inspectStudy':'inspectFlourish';
        if (r<.087) return 'inspectOrbit';
        return this.variant==='inspectStudy'?'inspectFlourish':'inspectStudy';
      }
      default:return null;
    }
  }

  request(now:number,mode:MoveState,attacking:boolean,request:InspectRequest='auto'):boolean {
    if (this.active||!canInspect(mode,attacking)) {
      this.blocked++;
      return false;
    }
    const name=this.choose(request);
    if (!name) return false;
    this.active=true;
    this.start=now;
    this.variant=name;
    this.reason=null;
    this.count++;
    this.last=0;
    this.deck.play(name,.089);
    this.duration=this.deck.clip.duration;
    return true;
  }

  /** The controlling action is live on this very tick. Only the rendered
   * pose interpolates; there is no uninterruptible interval or input delay. */
  cancel(reason:InspectStop,replacement:string,blend=.073,offset=0):boolean {
    if (!this.active) return false;
    this.last=this.deck.progress;
    this.active=false;
    this.reason=reason;
    if (reason==='complete') this.completed++;
    this.deck.play(replacement,blend,offset);
    return true;
  }

  state() {
    const progress=this.active?this.deck.progress:this.last;
    return {active:this.active,start:this.start,variant:this.variant,progress,
      seconds:progress*this.duration,duration:this.duration,count:this.count,
      completions:this.completed,blocked:this.blocked,reason:this.reason};
  }
}
