import { Quaternion,Vector3 } from 'three/webgpu';
import type { Blueprint,Context,Role } from './data';
import type { Joints } from './joints';

/** Publish only verified banks. A listed actor cannot silently fall back
 * if a retarget, alias or binary is missing in a production build. */
export const released:readonly Role[]=['blade','gunner','leaper','sniper','shield','brute'];

/** Agreed Blender sidecar v1. A frame is one pelvis in the extracted
 * root frame, planar travel in bind metres / radians, and one local
 * quaternion per *real* shell pivot. There is no surrogate skin. The
 * renderer, cut solver and melee sockets consume the same matrices. */
export const markerNames=[
  'wind','lock','active','contact','fire','recover','end',
  'close','descending','touch','settle','launch','land',
] as const;
export type Marker=typeof markerNames[number];
export type Side='L'|'R';
type Interval=[number,number];
export interface CaptureTrack {
  offset:number;
  frames:number;
  loop:boolean;
  duration:number;
  distance:number;
  events:Partial<Record<Marker,number>>;
  plants:Record<Side,Interval[]>;
  steps:[number,Side][];
}
export interface CaptureManifest {
  version:1;
  role:Role;
  fps:number;
  joints:string[];
  stride:number;
  clips:Record<string,CaptureTrack>;
}

/** A pose has no world-space bones. Blending adjacent pose samples before
 * FK avoids the length changes produced by blending model matrices. */
export class LocalPose {
  readonly root=new Vector3();
  readonly q:Quaternion[];
  constructor(count:number) {
    this.q=Array.from({length:count},()=>new Quaternion());
  }
  copy(other:LocalPose):this {
    this.root.copy(other.root);
    for (let j=0;j<this.q.length;j++) this.q[j].copy(other.q[j]);
    return this;
  }
  mix(other:LocalPose,t:number):this {
    if (t<=0) return this;
    if (t>=1) return this.copy(other);
    this.root.lerp(other.root,t);
    for (let j=0;j<this.q.length;j++) this.q[j].slerp(other.q[j],t);
    return this;
  }
  apply(rig:Joints):void {
    if (rig.count!==this.q.length) throw Error('Captured pose uses another joint count');
    rig.origins[0].p.copy(this.root);
    for (let j=0;j<rig.count;j++) rig.origins[j].q.copy(this.q[j]);
  }
}

/** Translation in XZ, yaw about Y. Incremental deltas are always given
 * in the body's heading at the START of the preceding sample. This
 * permits a turning stride to cross a loop seam without losing lateral
 * displacement or reapplying the source's accumulated orientation. */
export class Travel {
  x=0;z=0;yaw=0;
  set(x=0,z=0,yaw=0):this {this.x=x;this.z=z;this.yaw=yaw;return this;}
  append(a:Travel,b:Travel):void {
    const r=this.yaw-a.yaw,c=Math.cos(r),s=Math.sin(r);
    const x=b.x-a.x,z=b.z-a.z;
    this.x+=x*c+z*s;
    this.z+=z*c-x*s;
    const tilt=b.yaw-a.yaw;
    this.yaw+=Math.atan2(Math.sin(tilt),Math.cos(tilt));
  }
  addScaled(other:Travel,weight:number):void {
    this.x+=(other.x-this.x)*weight;
    this.z+=(other.z-this.z)*weight;
    this.yaw+=(other.yaw-this.yaw)*weight;
  }
}

export type Beat=Marker|Side;
export const maskFor=(beat:Beat)=>1<<(beat==='L'?14:beat==='R'?15:markerNames.indexOf(beat));
interface Point {at:number;mask:number;name:Beat}
const valid=(f:number)=>Number.isFinite(f);
const eps=.00001;
const closeTime=(x:number,d:number)=>x<-eps||x>d+eps||!valid(x);
const bound=(t:number,d:number)=>Math.max(0,Math.min(d,t));

export class Capture {
  readonly markers:Point[]=[];
  readonly duration:number;
  readonly rate:number;
  readonly distance:number;
  readonly bearing:number;
  readonly turn:number;
  readonly speed:number;
  private readonly end=new Quaternion();
  private frame=0;
  private next=0;
  private mix=0;
  constructor(readonly bank:MotionBank,readonly name:string,readonly meta:CaptureTrack) {
    const bad=(why:string):never=>{throw Error(bank.role+' / '+name+': '+why);};
    const {frames,offset,loop,events,steps,plants,duration,distance}=meta;
    this.duration=(frames-1)/bank.manifest.fps;
    this.rate=bank.manifest.fps;
    this.distance=distance;
    if (!Number.isInteger(frames)||frames<2 || !Number.isInteger(offset)||offset<0 ||
        offset+frames*bank.stride>bank.values.length || typeof loop!=='boolean'||
        !valid(duration)||Math.abs(duration-this.duration)>eps || !valid(distance)||distance<0) {
      bad('inconsistent sample extent, timing or stride');
    }
    const add=(name:Beat,at:number)=>{
      if (closeTime(at,this.duration)) bad('event outside track: '+name);
      this.markers.push({name,at:bound(at,this.duration),mask:maskFor(name)});
    };
    if (!events||!Array.isArray(steps)||!plants) bad('missing event, support or step table');
    for (const k of Object.keys(events) as Marker[]) {
      if (!markerNames.includes(k)) bad('unrecognized marker: '+k);
      add(k,events[k]!);
    }
    for (const [at,side] of steps) {
      if (side!=='L'&&side!=='R') bad('footstep without leg');
      add(side,at);
    }
    this.markers.sort((a,b)=>a.at-b.at||a.mask-b.mask);
    for (const side of ['L','R'] as const) {
      if (!Array.isArray(plants[side])) bad('missing support intervals: '+side);
      let prior=-1;
      for (const [a,b] of plants[side]) {
        if (closeTime(a,this.duration)||closeTime(b,this.duration)||a>b||a<prior-eps) {
          bad('invalid or unordered support intervals: '+side);
        }
        prior=b;
      }
    }
    const start=this.travel(0,new Travel()),finish=this.travel(this.duration,new Travel());
    this.bearing=Math.atan2(finish.x-start.x,finish.z-start.z);
    this.turn=finish.yaw-start.yaw;
    this.speed=distance/this.duration;
  }
  planted(side:Side,seconds:number):boolean {
    const spans=this.meta.plants[side];
    for (let i=0;i<spans.length;i++) {
      if (spans[i][0]>seconds+eps) return false;
      if (spans[i][1]>=seconds-eps) return true;
    }
    return false;
  }
  private locate(time:number):void {
    const last=this.meta.frames-1;
    const f=bound(time*this.rate,last),whole=Math.min(last-1,Math.floor(f));
    this.mix=f-whole;
    this.frame=this.meta.offset+whole*this.bank.stride;
    this.next=this.frame+this.bank.stride;
  }
  private at(i:number):number {
    const f=this.bank.values,a=f[this.frame+i];
    return a+(f[this.next+i]-a)*this.mix;
  }
  travel(time:number,out:Travel):Travel {
    this.locate(time);
    const f=this.bank.values,r=f[this.frame+5],diff=f[this.next+5]-r;
    return out.set(this.at(3),this.at(4),r+Math.atan2(Math.sin(diff),Math.cos(diff))*this.mix);
  }
  pelvis(time:number,out:Vector3):Vector3 {
    this.locate(time);
    return out.set(this.at(0),this.at(1),this.at(2));
  }
  sample(time:number,out:LocalPose):void {
    this.pelvis(time,out.root);
    const f=this.bank.values,t=this.mix;
    for (let j=0,k=6;j<out.q.length;j++,k+=4) {
      const a=out.q[j].fromArray(f,this.frame+k).normalize();
      if (t>0) a.slerp(this.end.fromArray(f,this.next+k).normalize(),t);
    }
  }
}

/** Shared immutable sample data. Aliases may reuse an entire source
 * interval but never part of one; bad offsets should fail while loading,
 * not produce an intermittent spike in an arm several encounters later. */
export class MotionBank {
  readonly clips=new Map<string,Capture>();
  readonly role:Role;
  readonly stride:number;
  readonly values:Float32Array;
  readonly count:number;
  constructor(readonly spec:Blueprint,readonly manifest:CaptureManifest,bytes:Uint8Array) {
    this.role=spec.role;
    this.count=spec.joints.length;
    this.stride=6+4*this.count;
    if (manifest.version!==1 || manifest.role!==spec.role || manifest.fps!==60 ||
        manifest.stride!==this.stride || manifest.joints.length!==this.count ||
        manifest.joints.some((name,i)=>name!==spec.joints[i].name)) {
      throw Error('Captured rig order, rate or format does not match '+spec.role);
    }
    if (bytes.byteLength%4!==0 || !bytes.byteLength) throw Error('Truncated motion binary '+spec.role);
    if (new Uint8Array(new Uint32Array([1]).buffer)[0]!==1) {
      const view=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength);
      this.values=Float32Array.from({length:bytes.byteLength/4},(_,i)=>view.getFloat32(4*i,true));
    } else {
      const aligned=bytes.byteOffset%4?bytes.slice():bytes;
      this.values=new Float32Array(aligned.buffer,aligned.byteOffset,aligned.byteLength/4);
    }
    const ranges=new Map<number,number>();
    const v=this.values;
    for (const [id,record] of Object.entries(manifest.clips)) {
      if (!id || !record) throw Error('Empty captured track for '+spec.role);
      const track=new Capture(this,id,record);
      const start=record.offset,end=start+record.frames*this.stride;
      if (ranges.get(start)!==end) {
        for (const [lo,hi] of ranges) {
          if (start<hi&&end>lo) throw Error('Partially overlapping capture: '+spec.role+'/'+id);
        }
        ranges.set(start,end);
        for (let i=start;i<end;i+=this.stride) {
          for (let j=0;j<6;j++) if (!valid(v[i+j])) throw Error('Non-finite travel '+id);
          for (let k=i+6;k<i+this.stride;k+=4) {
            const l=v[k]**2+v[k+1]**2+v[k+2]**2+v[k+3]**2;
            if (!(Math.abs(l-1)<.005)) throw Error('Corrupt rotation '+spec.role+'/'+id+' @ '+k);
          }
        }
      }
      this.clips.set(id,track);
    }
    if (!this.clips.size) throw Error('No captured movement for '+spec.role);
  }
  get(id:string):Capture {
    const motion=this.clips.get(id);
    if (!motion) throw Error('Missing captured track '+this.role+'/'+id);
    return motion;
  }
}

/** A sibling .bin always accompanies the selected sidecar. Candidate
 * paths are accepted only by the in-engine inspection page, and are
 * limited to local content; no cross-origin model fetch or fixed URL. */
export async function loadMotion(ctx:Context,spec:Blueprint,
  sidecar='assets/enemies/'+spec.role+'.motion.json'):Promise<MotionBank> {
  if (!/^(?:[A-Za-z0-9_-]+\/)*[A-Za-z0-9_-]+\.motion\.json$/.test(sidecar)) {
    throw Error('Invalid local motion sidecar path');
  }
  const binary=sidecar.slice(0,-4)+'bin';
  ctx.assets.expect([sidecar,binary]);
  const [manifest,bytes]=await Promise.all([
    ctx.assets.json<CaptureManifest>(sidecar),ctx.assets.bytes(binary),
  ]);
  return new MotionBank(spec,manifest,bytes);
}
