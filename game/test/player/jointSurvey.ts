import {Quaternion} from 'three/webgpu';
import type {MotionAtlas} from '../../src/viewmodel/motion';

const degrees=180/Math.PI;
const bones=['Upper','ForeArm','Radius','Ulna','Hand'] as const;
type Coordinates={x:number;y:number;z:number;w:number};
type Side='Right'|'Left';

/** Independent of the baker and the runtime's interpolation algebra. The
 * rotated downstream vector supplies the two components of the swing.
 * This is also well-conditioned for a twist whose representative crosses
 * the quaternion sign boundary. All quantities are in degrees except for
 * the two skin-radius bounds and the fraction of total roll (percent). */
class Joint {
  radial=0;flexion=0;twist=0;bend=0;
  measure(q:Coordinates):void {
    const {x,y,z,w}=q;
    const unit=x*x+y*y+z*z+w*w;
    if (!Number.isFinite(unit)||Math.abs(1-unit)>.00001) throw new Error('Non-unit joint channel');
    const dx=2*(x*y-w*z);
    const dy=w*w-x*x+y*y-z*z;
    const dz=2*(w*x+y*z);
    const s=Math.hypot(dx,dz);
    this.bend=Math.atan2(s,dy)*degrees;
    const scale=s>1e-12?this.bend/s:0;
    this.radial=dz*scale;
    this.flexion=-dx*scale;
    this.twist=Math.abs(2*Math.atan2(y*(w<0?-1:1),Math.abs(w))*degrees);
  }
}

function offsets(atlas:MotionAtlas,side:Side) {
  return bones.map(key=>{
    const id=key==='Radius'||key==='Ulna'?'VM'+side+key:
      'mixamorig:'+side+(key==='Upper'?'Arm':key);
    const n=atlas.manifest.joints.indexOf(id);
    if (n<0) throw new Error('Missing joint: '+id);
    return atlas.qStart+n*4;
  });
}

const radiusLoss=(angle:number)=>100*(1-Math.cos(angle*.5/degrees));
const limits={
  absFlexion:35,radial:20,ulnar:35,twist:.01,wristShare:30,
  elbow:150,offPlane:.01,backwards:.01,helperSwing:.01,sleeveLoss:5,cuffLoss:8,
};
type Measurement=keyof typeof limits;
const keys=Object.keys(limits) as Measurement[];
const uniform=(v:number)=>Object.fromEntries(keys.map(key=>[key,v])) as Record<Measurement,number>;

/** Compose the actual common foreground rotation with the two assigned
 * joint chains, then read the relative orientation back off their world
 * transforms. Translation of the pair, including socket and near-plane
 * fits, cancels identically in the angular part. This is deliberately not
 * an audit of the untransformed file alone. */
export class JointSurvey {
  readonly peak=uniform(0);
  readonly minimum={elbow:Infinity};
  private readonly sample=uniform(0);
  private readonly arms:[number[],number[]];
  private readonly parent=new Quaternion();
  private readonly world=new Quaternion();
  private readonly local=new Quaternion();
  private readonly fore=new Joint();
  private readonly radius=new Joint();
  private readonly ulna=new Joint();
  private readonly hand=new Joint();
  private readonly chain=[this.fore,this.radius,this.ulna,this.hand];
  frames=0;
  constructor(atlas:MotionAtlas) {
    this.arms=[offsets(atlas,'Right'),offsets(atlas,'Left')];
  }
  record(row:Float32Array,label:string,inertia?:Quaternion):void {
    this.frames++;
    for (let arm=0;arm<this.arms.length;arm++) {
      const indices=this.arms[arm],sign=arm?-1:1;
      this.parent.fromArray(row,indices[0]).normalize();
      if (inertia) this.parent.premultiply(inertia);
      for (let k=1;k<indices.length;k++) {
        this.local.fromArray(row,indices[k]);
        this.world.multiplyQuaternions(this.parent,this.local);
        this.local.copy(this.parent).invert().multiply(this.world);
        this.chain[k-1].measure(this.local);
        this.parent.copy(this.world).normalize();
      }
      const {fore,radius,ulna,hand,sample}=this;
      const total=fore.twist+radius.twist+ulna.twist+hand.twist;
      sample.absFlexion=Math.abs(hand.flexion);
      sample.radial=Math.max(hand.radial*sign,0);
      sample.ulnar=Math.max(-hand.radial*sign,0);
      sample.twist=hand.twist;
      sample.wristShare=total>.01?100*hand.twist/total:0;
      sample.elbow=fore.bend;
      sample.offPlane=Math.abs(fore.flexion);
      sample.backwards=Math.max(-sign*fore.radial,0);
      sample.helperSwing=Math.max(radius.bend,ulna.bend);
      sample.sleeveLoss=radiusLoss(Math.max(radius.twist,ulna.twist));
      sample.cuffLoss=radiusLoss(Math.hypot(hand.twist,hand.bend));
      this.minimum.elbow=Math.min(this.minimum.elbow,fore.bend);
      for (const key of keys) {
        const n=sample[key];
        if (n>limits[key]||!Number.isFinite(n))
          throw new Error(label+' '+(arm?'L':'R')+' '+key+' '+n+' exceeds '+limits[key]);
        this.peak[key]=Math.max(this.peak[key],n);
      }
    }
  }
  result() {
    return {frames:this.frames,armFrames:this.frames*2,minElbow:this.minimum.elbow,peak:this.peak};
  }
}
