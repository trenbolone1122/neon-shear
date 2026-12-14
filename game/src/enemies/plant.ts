import {Quaternion,Vector3} from 'three/webgpu';
import type {WorldApi} from '../shared/contracts';
import type {Frame,Joints} from './joints';
import type {Side,LocalPose} from './capture';
import type {Playback} from './playback';

const v=()=>new Vector3();
const q=()=>new Quaternion();
const up=v().set(0,1,0);
const clamp=(t:number,l:number,h:number)=>Math.max(l,Math.min(h,t));
const smooth=(t:number)=>t*t*(3-2*t);
const quiet=(t:number)=>t*t*t*(10+t*(6*t-15));
const angle=(t:number)=>Math.atan2(Math.sin(t),Math.cos(t));

/** This is a correction layer, not a walk generator. An ankle can only
 * acquire a pin inside an exported support interval. A free foot keeps
 * its captured path, including toe curl and heel roll. Resolve in world
 * metres to account for sidewalk height, body steering and heavy scale.
 * A hinge pole comes from the source knee on every sample, not the
 * direction the agent happens to be looking at. */
class Tread {
  readonly hip:Frame;
  readonly knee:Frame;
  readonly ankle:Frame;
  readonly toe:Frame;
  readonly upperLength:number;
  readonly lowerLength:number;
  readonly span:number;
  readonly pin=v();
  readonly nominal=v();
  readonly real=v();
  private readonly socket=v();
  private readonly joint=v();
  private readonly foot=v();
  private readonly line=v();
  private readonly pole=v();
  private readonly a=v();
  private readonly b=v();
  private readonly reach=v();
  private readonly pad=v();
  private readonly tip=v();
  private readonly heel=v();
  private readonly target=v();
  private readonly pivot=v();
  private readonly easing=v();
  private readonly residual=v();
  private readonly last=v();
  private readonly normal=v();
  private readonly upper=q();
  private readonly lower=q();
  private readonly shoe=q();
  private readonly aligned=q();
  private readonly jointQ=q();
  private readonly delta=q();
  private readonly ankleQ=q();
  private readonly grade=q();
  private readonly swingQ=q();
  private readonly frontPoint=v();
  private readonly rearPoint=v();
  private readonly gradeAxis=v();
  private deckY=0;
  private contactGrade=false;
  private swingGrade=false;
  private readonly inverse=q();
  private readonly from=v();
  private readonly arrive=v();
  private readonly fromQ=q();
  private readonly arriveQ=q();
  private readonly follow=q();
  private readonly offset=v();
  private crossing=0;
  private gap=0;
  private clearance=0;
  private change=0;
  private startY=0;
  private destY=0;
  private transfers=0;
  private carry=false;
  private originYaw=0;
  private offsetYaw=0;
  private release=0;
  private floor=0;
  private toeLoad=0;
  private travel=0;
  private age=0;
  private previous=false;
  locked=false;
  error=0;
  maxError=0;
  supports=0;
  stances=0;
  airborne=0;
  slip=0;
  lastSpeed=0;
  lost=0;
  get graded():boolean {return this.contactGrade&&this.locked||this.swingGrade;}
  constructor(readonly rig:Joints,readonly side:Side) {
    this.hip=rig.get('hip_'+side);
    this.knee=rig.get('knee_'+side);
    this.ankle=rig.get('ankle_'+side);
    this.toe=rig.get('toe_'+side);
    this.upperLength=this.knee.p.length()*rig.size;
    this.lowerLength=this.ankle.p.length()*rig.size;
    this.span=this.upperLength+this.lowerLength;
  }
  clear():void {
    this.carry=false;this.transfers=this.crossing=this.gap=0;
    this.contactGrade=this.swingGrade=false;this.grade.identity();this.deckY=0;
    this.residual.setScalar(0);
    this.previous=this.locked=false;
    this.originYaw=this.offsetYaw=this.release=this.age=0;
    this.error=this.maxError=this.travel=this.supports=this.stances=this.airborne=0;
    this.slip=this.lastSpeed=this.lost=0;
    this.easing.setScalar(0);
  }
  /** Evaluate the leg without touching the render palette. `shoe` is a
   * world rotation, the two pads are ankle-relative, in world metres. */
  read(root:Vector3,frame:Quaternion):void {
    const s=this.rig.size;
    this.socket.copy(this.hip.p).applyQuaternion(frame).multiplyScalar(s).add(root);
    this.upper.copy(frame).multiply(this.hip.q);
    this.lower.copy(this.upper).multiply(this.knee.q);
    this.shoe.copy(this.lower).multiply(this.ankle.q);
    this.joint.copy(this.knee.p).applyQuaternion(this.upper).multiplyScalar(s).add(this.socket);
    this.foot.copy(this.ankle.p).applyQuaternion(this.lower).multiplyScalar(s).add(this.joint);
    // Rear edge of heel and replaceable front pad. Treat the metatarsus
    // as a real additional segment rather than an ankle projection.
    this.heel.set(0,-.121,-.055).applyQuaternion(this.shoe).multiplyScalar(s);
    this.tip.set(0,-.041,.079).applyQuaternion(this.toe.q).add(this.toe.p)
      .applyQuaternion(this.shoe).multiplyScalar(s);
    this.nominal.copy(this.foot);
    this.target.copy(this.foot);
    this.ankleQ.copy(this.shoe);
  }
  /** Read a single leg on the *incoming* head of the mixer. It does
   * not yet have a model matrix. Keep every pivot, scale and the actual
   * body heading, even while the Director is still turning at a target. */
  private destination(pose:LocalPose,heading:Quaternion):void {
    const r=this.rig,t=r.index,end=this.arrive,f=this.follow;
    f.copy(heading).multiply(pose.q[0]);
    end.copy(pose.root).applyQuaternion(heading);
    end.add(this.offset.copy(this.hip.p).applyQuaternion(f));
    f.multiply(pose.q[this.side==='L'?t.hip_L:t.hip_R]);
    end.add(this.offset.copy(this.knee.p).applyQuaternion(f));
    f.multiply(pose.q[this.side==='L'?t.knee_L:t.knee_R]);
    end.add(this.offset.copy(this.ankle.p).applyQuaternion(f));
    this.arriveQ.copy(f).multiply(pose.q[this.side==='L'?t.ankle_L:t.ankle_R]);
    end.multiplyScalar(r.size).add(r.foot);
  }
  /** Incoming double supports are often wholly different stances. If
   * the former walk's contact survives a crossfade, the new leg is
   * silently forced into that old stance for the ENTIRE firing take.
   * Transfer the airborne foot first, retain the other as a support,
   * and only acquire new pins at the two arriving capture positions.
   * This is an ankle constraint, independent of the authored hips,
   * knee poles, upper body, shot marker and collision locator. */
  request(p:Playback,heading:Quaternion):number {
    this.carry=false;
    if (!this.previous) return 0;
    this.destination(p.destination,heading);
    this.from.copy(this.real);this.fromQ.copy(this.ankleQ);
    this.gap=this.from.distanceTo(this.arrive)/this.rig.size;
    const turn=this.fromQ.angleTo(this.arriveQ);
    if (this.gap<.027&&turn<.19) return 0;
    this.clearance=clamp(.012+this.gap*.164+Math.min(.019,.017*turn),.022,.105)*this.rig.size;
    this.change=clamp(.139+this.gap*.125,.155,.219);
    this.startY=this.from.y;
    return this.gap+turn*.09+(this.locked?0:3);
  }
  cancelTransfer():void {this.carry=false;this.crossing=0;}
  transfer(delay:number,fade:number):number {
    this.crossing=-delay;
    this.carry=true;
    this.release=0;
    // The first foot should not pick up an outgoing pin at an early
    // blend sample. Delay contact through the outgoing root's travel.
    if (delay===0) this.change=Math.max(this.change,Math.min(.223,fade));
    this.transfers++;
    return this.change;
  }
  private cross(world:WorldApi|null,p:Playback,heading:Quaternion,dt:number):boolean {
    if (!this.carry) return false;
    this.crossing+=dt;
    const r=this.rig;
    if (this.crossing<=0) {
      this.target.copy(this.from);this.ankleQ.copy(this.fromQ);
      if (this.locked) {
        this.age+=dt;this.supports++;
        this.pad.subVectors(this.pin,this.from);
      } else this.airborne++;
      return true;
    }
    if (this.locked) {this.locked=false;this.age=0;}
    if (this.crossing>=this.change) {this.carry=false;return false;}
    this.airborne++;
    this.destination(p.destination,heading);
    const h=world?.groundHeight(this.arrive.x,this.arrive.z,r.foot.y+.423);
    this.destY=this.arrive.y;
    if (h!=null&&Math.abs(h-r.foot.y)<.39) this.destY+=h-r.foot.y;
    const t=this.crossing/this.change,w=quiet(t);
    this.target.lerpVectors(this.from,this.arrive,w);
    const rise=16*t*t*(1-t)*(1-t);
    this.target.y=this.startY+(this.destY-this.startY)*w+rise*this.clearance;
    this.ankleQ.slerpQuaternions(this.fromQ,this.arriveQ,w);
    this.offsetYaw=0;
    return true;
  }
  private bearing():number {
    const axis=this.normal.set(0,0,1).applyQuaternion(this.shoe);
    return Math.atan2(axis.x,axis.z);
  }
  private unpin():void {
    if (!this.locked) return;
    this.locked=false;this.release=.098;
    // Release the last correction, not a fixed point in space: keeping
    // last tick's ankle pinned to the deck after lift-off would wrench
    // the knee straight when the captured jump accelerates away.
    this.easing.copy(this.residual);
    this.age=0;
  }
  /** Sample both physical pads on the same surface as the collision
   * locator. Lift the toe up a grade, not the entire foot up to the
   * highest sample. The rotation slightly changes sample X/Z; evaluate
   * again there before committing the absolute height. Keep a captured
   * heel roll through swing. Never bridge a hole to a storey below. */
  private gradeFit(world:WorldApi,weight:number,support:boolean,h:number):boolean {
    const rear=this.rearPoint,front=this.frontPoint,foot=this.foot;
    const r=this.rig,s=r.size,permitted=.417*s,ray=h+.432*s;
    rear.copy(this.heel);front.copy(this.tip);
    const back=world.groundHeight(foot.x+rear.x,foot.z+rear.z,ray);
    const fore=world.groundHeight(foot.x+front.x,foot.z+front.z,ray);
    if (back===null||fore===null||Math.abs(back-h)>permitted||Math.abs(fore-h)>permitted) return false;
    const rise=fore-back,fromDeck=Math.max(Math.abs(back-h),Math.abs(fore-h));
    if (fromDeck<.0001) return false;
    const dx=front.x-rear.x,dz=front.z-rear.z;
    const run=Math.hypot(dx,dz);
    if (support&&run<.036*s) return false;
    // A sharp step is not an infinitely steep ramp. Clamp the ankle
    // pitch and put the load on the higher deck in that case.
    // On toe-off the swinging foot can roll almost vertical. Its
    // projected fore/aft axis then becomes ill-conditioned, but the
    // deck under the two pads does not suddenly cease to exist. Fade
    // the *tilt* through that singularity, retaining deck height on
    // both sides. Dropping the entire correction for one tick caused
    // a 129 mm discontinuity on K-41's uphill recovery.
    const roll=support?Math.atan2(front.y-rear.y,run):0;
    const stable=support?1:smooth(clamp((run/s-.012)/.083,0,1));
    const pitch=clamp(Math.atan2(rise,run)-roll,-.362,.362)*weight*stable;
    const tilt=support?this.grade:this.swingQ;
    if(stable>0) tilt.setFromAxisAngle(this.gradeAxis.set(-dz/run,0,dx/run),pitch);
    else tilt.identity();
    rear.applyQuaternion(tilt);front.applyQuaternion(tilt);
    const h1=world.groundHeight(foot.x+rear.x,foot.z+rear.z,ray)??back;
    const h2=world.groundHeight(foot.x+front.x,foot.z+front.z,ray)??fore;
    if (Math.abs(h1-h)>permitted||Math.abs(h2-h)>permitted) return false;
    const baseline=Math.max(h1-rear.y,h2-front.y);
    if (support) this.deckY=baseline;
    else {
      const clearance=Math.max(0,foot.y+Math.min(this.tip.y,this.heel.y)-h);
      this.target.y=foot.y+(baseline+clearance-foot.y)*weight;
      this.ankleQ.premultiply(tilt);
    }
    return true;
  }
  plan(world:WorldApi|null,standing:boolean,dt:number,p:Playback,heading:Quaternion,vault:number):void {
    const r=this.rig,s=r.size,deck=r.foot.y-vault;
    this.swingGrade=false;
    this.error=0;
    const soleHeight=this.foot.y+Math.min(this.tip.y,this.heel.y);
    if (this.previous&&dt>0) this.lastSpeed=clamp((this.travel-soleHeight)/dt,-24,24);
    this.travel=soleHeight;this.previous=true;
    if (this.cross(world,p,heading,dt)) return;
    if (standing) {
      const at=this.line.copy(this.foot).add(this.heel.y<this.tip.y?this.heel:this.tip);
      const h=world?world.groundHeight(at.x,at.z,r.foot.y+.432*s):r.foot.y;
      // The capture's lift is relative to the nominal foot plane, not
      // the downhill pad. Comparing to the latter rejects a true plant
      // with a wide stance before the grade has even been applied.
      standing=h!==null&&Math.abs(h-r.foot.y)<.417*s&&soleHeight<r.foot.y+.234*s;
      if (standing&&!this.locked) {
        this.floor=h!;
        this.toeLoad=smooth(clamp(.5+(this.heel.y-this.tip.y)/(.059*s),0,1));
        this.grade.identity();
        this.contactGrade=!!world&&this.gradeFit(world,1,true,deck);
        this.pin.lerpVectors(this.heel,this.tip,this.toeLoad);
        if (this.contactGrade) {
          this.pin.applyQuaternion(this.grade);
          this.floor=this.deckY+this.pin.y;
        }
        this.pin.add(this.foot);
        this.pin.y=this.floor;
        this.originYaw=this.bearing();
        this.offsetYaw=this.age=this.release=0;
        this.locked=true;
        this.stances++;
      }
    }
    if (!standing) this.unpin();
    if (!this.locked) {
      this.airborne++;
      // Approach the new grade before touching down instead of pulling
      // an already planted foot vertically over the following frames.
      // The foot locator carries vault height for hit detection. It is
      // not a moving floor! Both free feet are allowed to trail the
      // pelvis by any amount above the actual landing surface.
      const clearance=(soleHeight-deck)/s;
      if (world&&clearance<.298&&clearance>-.17) {
        const w=1-smooth(clamp((clearance-.026)/.272,0,1));
        this.swingGrade=this.gradeFit(world,w,false,deck);
      }
      if (this.release>0) {
        this.release=Math.max(0,this.release-dt);
        const weight=smooth(this.release/.098);
        this.target.lerp(this.offset.addVectors(this.foot,this.easing),weight);
        this.ankleQ.premultiply(this.delta.setFromAxisAngle(up,this.offsetYaw*weight));
      }
      // A higher adjacent deck should catch the toe during the last
      // centimetres of swing. Do not invent a floor over an empty gap.
      if (world&&!this.release&&soleHeight<deck-.002&&soleHeight>deck-.17*s) {
        const h=world.groundHeight(this.foot.x,this.foot.z,deck+.418);
        if (h!==null&&Math.abs(h-deck)<.419) {
          this.target.y=Math.max(this.target.y,this.foot.y+h-soleHeight);
        }
      }
      return;
    }
    this.age+=dt;
    this.supports++;
    const drift=angle(this.originYaw-this.bearing());
    // Retain natural heel pivots in turn clips. Heading outside the
    // comfort cone is released around the pad, never about the hip.
    this.offsetYaw=clamp(drift,-.679,.679);
    this.delta.setFromAxisAngle(up,this.offsetYaw);
    if (this.contactGrade) this.delta.premultiply(this.grade);
    this.ankleQ.premultiply(this.delta);
    this.pad.lerpVectors(this.heel,this.tip,this.toeLoad).applyQuaternion(this.delta);
    this.target.copy(this.pin).sub(this.pad);
    // Preserve roll through compression; the ankle is not a floor point.
    const corrected=this.foot.y+this.floor-soleHeight;
    const factor=smooth(clamp((this.age+.002)/.053,0,1));
    if (!this.contactGrade) this.target.y=this.foot.y+clamp((corrected-this.foot.y)*factor,-.164*s,.209*s);
    this.pivot.subVectors(this.target,this.foot).setY(0);
    const amount=this.pivot.length();
    // This branch is reachable when the world has vetoed root travel,
    // or a full turn is interrupted by a hit. The actor must not
    // stretch a shin or cross the opposite planted leg to hide a block.
    const reach=.467*s;
    if (amount>reach) {
      this.pivot.multiplyScalar((amount-reach)/amount);
      this.pin.sub(this.pivot);this.target.sub(this.pivot);
      this.lost++;
    }
  }
  /** A small shared pelvis drop is preferable to a fully extended knee
   * and an ankle sliding toward the actor. Do not infer the bend sign
   * from the facing direction, particularly on back-pedals. */
  lowerBy():number {
    // A descending grade needs the reach BEFORE the foot arrives.
    // Otherwise the pelvis snaps to the full extension on the very
    // first planted sample and jolts the contralateral knee.
    if (!this.locked&&!this.carry&&!this.swingGrade) return 0;
    const v=this.reach.subVectors(this.socket,this.target);
    const limit=this.span-.002*this.rig.size;
    if (v.y<=0||v.lengthSq()<=limit*limit) return 0;
    const remaining=limit*limit-v.x*v.x-v.z*v.z;
    if (remaining<=0) return 0;
    return Math.max(0,v.y-Math.sqrt(remaining));
  }
  /** Analytic two-link reach. Apply swing deltas to the *original*
   * upper and lower orientations to preserve the source's axial twist.
   * No scales, translations of rigid links or negative determinants. */
  solve(frame:Quaternion,drop:number):void {
    this.socket.y-=drop;
    this.joint.y-=drop;
    this.foot.y-=drop;
    const a=this.upperLength,b=this.lowerLength;
    const axis=this.line.subVectors(this.target,this.socket);
    const d=axis.length();
    if (d<1e-6) return;
    axis.multiplyScalar(1/d);
    const distance=clamp(d,Math.abs(a-b)+.0001,a+b-.000016);
    this.real.copy(this.socket).addScaledVector(axis,distance);
    this.residual.subVectors(this.real,this.nominal);
    this.last.subVectors(this.real,this.foot);
    if (this.locked) {
      const at=this.pivot.addVectors(this.real,this.pad);
      this.error=Math.hypot(at.x-this.pin.x,at.z-this.pin.z);
      this.slip+=this.error;
      this.maxError=Math.max(this.maxError,this.error);
    }
    if (this.last.lengthSq()<1e-13&&Math.abs(this.ankleQ.dot(this.shoe))>.999999999) return;
    const u=this.a.subVectors(this.joint,this.socket).normalize();
    const l=this.b.subVectors(this.foot,this.joint).normalize();
    // Rotate the captured limb plane with the new hip→ankle line;
    // projecting the knee directly onto the target plane would allow
    // a small lateral pin change to invert a nearly straight knee.
    const before=this.normal.subVectors(this.foot,this.socket).normalize();
    this.pole.copy(u).addScaledVector(before,-before.dot(u));
    if (this.pole.lengthSq()<1e-7) {
      this.pole.set(0,0,1).applyQuaternion(this.upper);
      this.pole.addScaledVector(before,-before.dot(this.pole));
    }
    this.pole.normalize().applyQuaternion(this.delta.setFromUnitVectors(before,axis));
    const along=(distance*distance+a*a-b*b)/(2*distance);
    const rise=Math.sqrt(Math.max(0,a*a-along*along));
    const point=this.reach.copy(this.socket).addScaledVector(axis,along).addScaledVector(this.pole,rise);
    const parent=this.aligned.setFromUnitVectors(u,this.normal.subVectors(point,this.socket).normalize())
      .multiply(this.upper).normalize();
    const child=this.jointQ.setFromUnitVectors(l,this.normal.subVectors(this.real,point).normalize())
      .multiply(this.lower).normalize();
    this.hip.q.copy(this.inverse.copy(frame).invert()).multiply(parent).normalize();
    this.knee.q.copy(this.inverse.copy(parent).invert()).multiply(child).normalize();
    this.ankle.q.copy(this.inverse.copy(child).invert()).multiply(this.ankleQ).normalize();
  }
  report() {
    return {side:this.side,held:this.locked,seconds:this.age,pins:this.stances,samples:this.supports,
      free:this.airborne,transfers:this.transfers,transfer:this.carry,slip:this.error,
      mean:this.slip/Math.max(1,this.supports),max:this.maxError,
      exhausted:this.lost,at:this.pin.toArray(),contactSpeed:this.lastSpeed};
  }
}

export class Plants {
  readonly left:Tread;
  readonly right:Tread;
  private readonly root=v();
  private readonly heading=q();
  private readonly frame=q();
  private lower=0;
  private changes=-1;
  constructor(readonly rig:Joints) {
    this.left=new Tread(rig,'L');
    this.right=new Tread(rig,'R');
  }
  clear():void {
    this.left.clear();this.right.clear();this.lower=0;this.changes=-1;
  }
  private arrive(p:Playback):void {
    this.left.cancelTransfer();this.right.cancelTransfer();
    const clip=p.track,at=p.seconds;
    const until=Math.min(clip.duration,at+.421);
    if (p.blend>=1||clip.distance>.0001||Math.abs(clip.turn)>.02) return;
    // A long stance foot may be paired with a stepping rear foot
    // (K41), a folding knee (K58), or the leading guard step (K19).
    // Transfer that support by the end of the mix. Do not synthesize
    // a second contact on the opposite limb if the mocap lifts it.
    const span=(side:Side)=>{
      for (const [a,b] of clip.meta.plants[side]) if (a<=at+1e-6&&b>=until-1e-6) return true;
      return false;
    };
    const left=span('L'),right=span('R');
    if (!left||!right) {
      const role=p.bank.role;
      if (clip.meta.events.lock==null||!(role==='gunner'||role==='sniper'||role==='blade')) return;
      const hold=left?this.left:right?this.right:null;
      if (hold&&hold.request(p,this.heading)>0) hold.transfer(0,p.mixTime);
      return;
    }
    const l=this.left.request(p,this.heading),r=this.right.request(p,this.heading);
    if (l>=r) {
      if (l>0) {
        const t=this.left.transfer(0,p.mixTime);
        if (r>0) this.right.transfer(t,p.mixTime);
      }
    } else {
      const t=this.right.transfer(0,p.mixTime);
      if (l>0) this.left.transfer(t,p.mixTime);
    }
  }
  update(p:Playback,world:WorldApi|null,dt:number,canLower:number,vault:number):void {
    const r=this.rig;
    const pelvis=r.get('root');
    this.heading.setFromAxisAngle(up,r.yaw-Math.PI);
    if (this.changes!==p.changes) {
      this.changes=p.changes;
      this.arrive(p);
    }
    this.frame.copy(this.heading).multiply(pelvis.q);
    this.root.copy(pelvis.p).applyQuaternion(this.heading).multiplyScalar(r.size).add(r.foot);
    this.left.read(this.root,this.frame);
    this.right.read(this.root,this.frame);
    this.left.plan(world,vault<=.018&&p.supports('L'),dt,p,this.heading,vault);
    this.right.plan(world,vault<=.018&&p.supports('R'),dt,p,this.heading,vault);
    // The old 68 mm bind-space limit exhausted leg reach on the first
    // stride out of a 180° turn. Permit the same compression as a step
    // down off a grate. Never lower the torso on a committed strike.
    const slope=this.left.graded||this.right.graded;
    const required=Math.min((slope?.285:.108)*r.size,Math.max(this.left.lowerBy(),this.right.lowerBy()));
    this.lower=Math.max(required,this.lower-dt*.573)*(slope?1:canLower);
    // In the committed part of a strike the exported root wins;
    // changing it would shift the arm contact and its timing.
    pelvis.p.y-=this.lower/r.size;
    this.left.solve(this.frame,this.lower);
    this.right.solve(this.frame,this.lower);
  }
  state(){return {left:this.left.report(),right:this.right.report(),lower:this.lower};}
}
