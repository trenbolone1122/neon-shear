import * as T from 'three/webgpu';
import { MAX_BONES, type Chassis, type Triple } from './data';
import type { Poses } from './armour';
import type { Vec3 } from '../shared/contracts';

const unit=new T.Vector3(1,1,1);
const m=()=>new T.Matrix4();

export class Frame {
  readonly p=new T.Vector3();
  readonly q=new T.Quaternion();
  readonly pp=new T.Vector3();
  readonly pq=new T.Quaternion();
  readonly local=m();
  readonly model=m();
  readonly skin=m();
  readonly inverse=m();
  parent=-1;
  setup(parent:number,p:Triple,bind:Triple):void {
    this.parent=parent;
    this.inverse.makeTranslation(-bind[0],-bind[1],-bind[2]);
    // Rigid offsets are the exported bind pivots. The only animated
    // translation is root; all other joints keep this offset exactly.
    this.p.fromArray(p);
    this.q.identity();
    this.remember();
  }
  remember():void {
    this.pp.copy(this.p);
    this.pq.copy(this.q);
  }
}

/** One skeleton has separate local, model and bind-corrected skin matrices.
 * Collision samples use model-space pivots; rendering and local cut planes
 * use skin. Frame presentation can interpolate these without advancing the
 * simulation. Every allocated transform stays with its actor slot. */
export class Joints {
  readonly body=m();
  readonly origins=Array.from({length:MAX_BONES},()=>new Frame());
  readonly foot=new T.Vector3();
  readonly previousFoot=new T.Vector3();
  yaw=0;
  previousYaw=0;
  size=1;
  private tempPos=new T.Vector3();
  private tempQ=new T.Quaternion();
  private uniformSize=new T.Vector3();
  private yawQ=new T.Quaternion();
  private readonly up=new T.Vector3(0,1,0);
  private kit!:Chassis;
  count=0;
  get index():Record<string,number> { return this.kit.index; }
  get chassis():Chassis {return this.kit;}
  get motion(){return this.kit.motion;}
  setup(kit:Chassis,position:Vec3,yaw:number):void {
    this.kit=kit;
    this.count=kit.spec.joints.length;
    this.previousYaw=this.yaw=yaw;
    this.previousFoot.copy(position);
    this.foot.copy(position);
    this.size=kit.spec.scale;
    for (let i=0;i<this.count;i++) {
      const j=kit.spec.joints[i];
      this.origins[i].setup(j.parent,j.p,j.bind);
    }
  }
  get(name:string):Frame {return this.origins[this.index[name]];}
  remember():void {
    this.previousFoot.copy(this.foot);
    this.previousYaw=this.yaw;
    for (let i=0;i<this.count;i++) this.origins[i].remember();
  }
  /** With a separate destination this samples only the matrices; it
   * cannot leak an interpolated presentation pose into the simulation. */
  build(alpha=1,destination:Joints=this):void {
    if(destination!==this) {
      destination.kit=this.kit;
      destination.count=this.count;
      destination.size=this.size;
    }
    const d=this.yaw-this.previousYaw;
    const heading=this.previousYaw+Math.atan2(Math.sin(d),Math.cos(d))*alpha;
    // The Warden was drafted facing +Z. The game faces -Z at yaw zero.
    this.yawQ.setFromAxisAngle(this.up,heading-Math.PI);
    destination.body.compose(this.tempPos.lerpVectors(this.previousFoot,this.foot,alpha),
      this.yawQ,this.uniformSize.setScalar(this.size));
    for (let i=0;i<this.count;i++) {
      const bone=this.origins[i],out=destination.origins[i];
      if (alpha===1) out.local.compose(bone.p,bone.q,unit);
      else out.local.compose(this.tempPos.lerpVectors(bone.pp,bone.p,alpha),
        this.tempQ.slerpQuaternions(bone.pq,bone.q,alpha),unit);
      const prev=bone.parent<0?destination.body:destination.origins[bone.parent].model;
      out.model.multiplyMatrices(prev,out.local);
      out.skin.multiplyMatrices(out.model,bone.inverse);
    }
  }
  point(name:string,out:T.Vector3,x=0,y=0,z=0):T.Vector3 {
    return out.set(x,y,z).applyMatrix4(this.get(name).model);
  }
  pose(slot:number,poses:Poses,flash:number,color:Vec3|null,strength:number,removed=0):void {
    for (let i=0;i<this.count;i++) {
      const row=poses.row(slot,i);
      if (removed & (1<<i)) poses.hide(row);
      else poses.set(row,this.origins[i].skin,null,0,0,flash,color,strength);
    }
  }
}
