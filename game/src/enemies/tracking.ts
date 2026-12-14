import {Euler,Quaternion,Vector3} from 'three/webgpu';
import type {Joints} from './joints';
import type {Gesture} from './motion';

const q=()=>new Quaternion();
const v=()=>new Vector3();
const up=v().set(0,1,0);
// Fixed mechanical socket in the right elbow's bind frame. Blender
// retargets the glove onto this same point for every optical capture.
// A slerp of *local* joints still pulls two articulated chains apart.
// Solve it again in FK after mixing, even at carry and on a side step.
const cradle=v().set(.023,-.325,-.149);
const limit=(x:number,extent:number)=>Math.max(-extent,Math.min(extent,x));

/** Additive eye/chest orientation and a late optical constraint over the
 * *captured* elbow pose. Preserve the captured shoulder, bent arm, elbow
 * roll, hand, free arm, hips and recoil. The smallest additional swing
 * turns the actual emitter axis onto the committed line. There is no
 * independent beam animation and no interpolation of a world matrix. */
export class Tracking {
  private readonly facing=q();
  private readonly turn=q();
  private readonly thorax=q();
  private readonly forearm=q();
  private readonly upper=q();
  private readonly goal=q();
  private readonly bias=q();
  private readonly local=new Euler();
  private readonly vision=v();
  private readonly shoulder=v();
  private readonly elbow=v();
  private readonly target=v();
  private readonly offset=v();
  private readonly along=v();
  private readonly link=v();
  private readonly line=v();
  private readonly upperLeft=q();
  private readonly lowerLeft=q();
  private readonly wristLeft=q();
  private readonly newUpper=q();
  private readonly newLower=q();
  private readonly armChange=q();
  private readonly torsoPivot=v();
  private readonly socketLeft=v();
  private readonly elbowLeft=v();
  private readonly wristPivot=v();
  private readonly wristGoal=v();
  private readonly pole=v();
  private readonly prior=v();
  private readonly next=v();
  private readonly aligned=v();
  private readonly plane=v();
  private readonly arm=v();
  private readonly distal=v();
  private weight=0;
  correction=0;
  miss=0;
  reset():void {this.weight=this.correction=this.miss=0;}
  private add(joints:Joints,bone:string,pitch:number,yaw:number,weight:number):void {
    if (weight<=.0001) return;
    const delta=this.turn.setFromEuler(this.local.set(pitch*weight,yaw*weight,0,'YXZ'));
    joints.get(bone).q.premultiply(delta).normalize();
  }
  apply(r:Joints,g:Gesture,dt:number,follow:number,aim:number):void {
    this.correction=this.miss=0;
    this.weight+=((g.tracking?1:0)-this.weight)*(1-Math.exp(-dt*12.61));
    const track=this.weight*follow;
    const optical='projector' in r.index;
    if (!optical&&track<.00001) return;
    this.facing.setFromAxisAngle(up,r.yaw-Math.PI);
    const inv=this.turn.copy(this.facing).invert();
    const look=this.vision.copy(g.aim).applyQuaternion(inv);
    const yaw=limit(Math.atan2(look.x,Math.max(.093,look.z)),.834);
    const pitch=limit(-Math.atan2(look.y,Math.hypot(look.x,look.z)),.627);
    this.add(r,'waist',pitch*.421,yaw*.357,track);
    this.add(r,'head',pitch*.551,yaw*.619,track);
    if (!optical) return;
    const root=r.get('root'),spine=r.get('waist');
    const shoulder=r.get('shoulder_R'),elbow=r.get('elbow_R');
    const upper=this.upper.copy(this.facing).multiply(root.q);
    const torso=this.thorax.copy(upper).multiply(spine.q);
    this.torsoPivot.copy(spine.p).applyQuaternion(upper)
      .add(this.link.copy(root.p).applyQuaternion(this.facing));
    this.shoulder.copy(shoulder.p).applyQuaternion(torso).add(this.torsoPivot);
    upper.copy(torso).multiply(shoulder.q);
    this.elbow.copy(elbow.p).applyQuaternion(upper).add(this.shoulder);
    this.forearm.copy(upper).multiply(elbow.q);
    if (aim>.0001) this.sight(r,g,aim);
    const shift=this.armChange.copy(upper).multiply(elbow.q);
    this.wristGoal.copy(cradle).applyQuaternion(shift).add(this.elbow);
    shift.multiply(this.bias.copy(this.forearm).invert()).normalize();
    this.brace(r,shift);
  }
  private sight(r:Joints,g:Gesture,aim:number):void {
    const socket=r.motion!.spec.joints[r.index.projector];
    const elbow=r.get('elbow_R'),lamp=r.get('projector');
    const line=this.target.subVectors(g.aimAt,r.foot).divideScalar(r.size).sub(this.elbow);
    const offset=this.offset.fromArray(socket.emit!).applyQuaternion(lamp.q).add(lamp.p);
    const ray=this.along.set(0,-1,0).applyQuaternion(lamp.q);
    // Solve |p + t d|² = |aim - elbow|². The positive forward root
    // handles offset hardpoints (the optical axis misses the elbow).
    const proj=offset.dot(ray);
    const radicand=proj*proj+line.lengthSq()-offset.lengthSq();
    if (radicand<=0||line.lengthSq()<.0001) return;
    const t=Math.sqrt(radicand)-proj;
    if (t<0) return;
    const current=this.line.copy(offset).addScaledVector(ray,t).applyQuaternion(this.forearm).normalize();
    this.turn.setFromUnitVectors(current,line.normalize());
    const desired=this.goal.copy(this.turn).multiply(this.forearm);
    desired.premultiply(this.bias.copy(this.upper).invert()).normalize();
    this.correction=elbow.q.angleTo(desired);
    elbow.q.slerp(desired,Math.min(1,aim)).normalize();
  }
  private brace(r:Joints,shift:Quaternion):void {
    const socket=r.get('shoulder_L'),hinge=r.get('elbow_L'),wrist=r.get('wrist_L');
    const upper=this.upperLeft.copy(this.thorax).multiply(socket.q);
    const fore=this.lowerLeft.copy(upper).multiply(hinge.q);
    const hand=this.wristLeft.copy(fore).multiply(wrist.q);
    this.socketLeft.copy(socket.p).applyQuaternion(this.thorax).add(this.torsoPivot);
    this.elbowLeft.copy(hinge.p).applyQuaternion(upper).add(this.socketLeft);
    this.wristPivot.copy(wrist.p).applyQuaternion(fore).add(this.elbowLeft);
    if (this.wristGoal.distanceToSquared(this.wristPivot)<1e-12&&Math.abs(shift.w)>.99999999) return;
    const a=hinge.p.length(),b=wrist.p.length();
    const before=this.prior.subVectors(this.wristPivot,this.socketLeft).normalize();
    const after=this.next.subVectors(this.wristGoal,this.socketLeft);
    const span=after.length();
    if (span<1e-6) return;
    after.multiplyScalar(1/span);
    const d=Math.min(a+b-.000002,Math.max(Math.abs(a-b)+.000002,span));
    this.miss=Math.abs(span-d)*r.size;
    const proximal=this.arm.subVectors(this.elbowLeft,this.socketLeft).normalize();
    const distal=this.distal.subVectors(this.wristPivot,this.elbowLeft).normalize();
    const bend=this.pole.copy(proximal).addScaledVector(before,-before.dot(proximal));
    if (bend.lengthSq()<1e-8) {
      bend.set(1,-.438,-.62).applyQuaternion(this.thorax);
      bend.addScaledVector(before,-before.dot(bend));
    }
    bend.normalize().applyQuaternion(this.bias.setFromUnitVectors(before,after));
    const first=(d*d+a*a-b*b)/(2*d);
    const offset=Math.sqrt(Math.max(0,a*a-first*first));
    const joint=this.aligned.copy(this.socketLeft).addScaledVector(after,first).addScaledVector(bend,offset);
    this.wristGoal.copy(this.socketLeft).addScaledVector(after,d);
    const u=this.newUpper.setFromUnitVectors(proximal,this.plane.subVectors(joint,this.socketLeft).normalize())
      .multiply(upper).normalize();
    const l=this.newLower.setFromUnitVectors(distal,this.plane.subVectors(this.wristGoal,joint).normalize())
      .multiply(fore).normalize();
    socket.q.copy(this.bias.copy(this.thorax).invert()).multiply(u).normalize();
    hinge.q.copy(this.bias.copy(u).invert()).multiply(l).normalize();
    wrist.q.copy(this.bias.copy(l).invert()).multiply(shift).multiply(hand).normalize();
  }
}
