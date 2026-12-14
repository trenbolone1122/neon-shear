import {MOVE,type Vec3,type SurfaceKind,type WorldApi,type GrappleNode,
  type MoveState,type Checkpoint,type GameEvents} from '../shared/contracts';
import {Capsule,clipVelocity,solids} from './capsule';
import {Aim,point,zero,copy,set,plus,scale,addTo,dot,dot2,normalize,horizontal,
  lengthSq,magnitude,range,approach,clamp,limit,subtract,finite,inside} from './math';
import type {Controls} from './controls';

export type Emit=<K extends keyof GameEvents>(key:K,data:GameEvents[K])=>void;
const COYOTE=.098;
const BUFFER=.132;
const WALL_BUFFER=.074;
const WALL_KICK_LOCK=.226;
const AIR_ACCEL=27.5;
const AIR_CAP=3.06;
const GROUND_ACCEL=46.;
const GLIDE_ACCEL=19.3;
const DASH_SCALE=.207;
const MAX_AIM=.458;
const GROUND_COOLDOWN=.57;
const CABLE_TENSION=13.4;
const CABLE_DAMP=3.48;
const REEL_LIMIT=34.25;
const CABLE_SPOOL=22.7;
const ROPE_MIN=1.425;
const ONE_DEGREE=Math.PI/180;

/** Accelerate the component along the wish direction. The cap belongs to
 * the dot product only. An air strafe never clips transverse momentum. */
export function accelerate(v:Vec3,wish:Vec3,cap:number,amount:number):number {
  const gain=Math.min(amount,cap-dot(v,wish));
  if (gain>0) plus(v,wish,gain);
  return Math.max(0,gain);
}

/** Physical velocity, a dash displacement stream, and the spring rope all
 * pass through the same continuous capsule casts. None teleports the body.
 * The runner is intentionally independent of DOM, display and animation. */
export class Traversal {
  readonly capsule:Capsule;
  readonly aim=new Aim();
  readonly eye=point();
  readonly eyePrevious=point();
  readonly start=point();
  readonly dashTarget=point();
  readonly wallNormal=point();
  readonly rope=point();
  readonly extra=point();
  private readonly toward=point();
  private readonly wish=point();
  private readonly projected=point();
  private readonly dashDirection=point();
  private readonly preDash=point();
  private readonly cableExit=point();
  private readonly target=point();
  private readonly emit:Emit;
  private cable:GrappleNode|null=null;
  private wallId=-1;
  private wallCooldown=0;
  private blockedWall=-1;
  private wallGrace=0;
  private wallAge=0;
  private buffer=0;
  private coyote=0;
  private dashElapsed=0;
  private groundCooldown=0;
  private dashAimAge=0;
  private wasGrounded=false;
  private slideTime=0;
  private airTime=0;
  private eyeLift=0;
  private springAge=0;
  private ropeLength=0;
  private previousEyeHeight:number=MOVE.eyeHeight;
  private nearNode:GrappleNode|null=null;
  private nodeAge=0;
  private lastAim=point(0,0,-1);
  private wallEntries=0;
  private grapples=0;
  private released=0;
  private dashes=0;
  private jumps=0;
  private kicks=0;
  private banks=0;
  private slides=0;
  private peakSpeed=0;
  private maxWall=0;
  private surfTime=0;
  private slideLength=0;
  private groundDistance=0;
  state:MoveState='skate';
  wallSide=0;
  bankSide=0;
  dashing=false;
  aiming=false;
  airDash=true;
  slowMo=1;
  dashLength=0;
  jumpNow=false;
  jumpWall=false;
  dashNow=false;
  hookNow=false;
  landNow=0;
  blockHead=false;
  yawPrevious=0;
  pitchPrevious=0;
  checkpoint:Checkpoint;
  elapsed=0;
  lastAir=0;
  lastSurface:SurfaceKind='floor';
  nodeDistance=0;
  lastDash=0;
  lastGrappleSpeed=0;

  constructor(readonly world:WorldApi,emit:Emit) {
    this.emit=emit;
    this.capsule=new Capsule(world);
    this.checkpoint=world.playerStart;
    this.warp(world.playerStart.position,world.playerStart.yaw);
  }

  get body():Vec3 {return this.capsule.centre;}
  get foot():number {return this.capsule.footY;}
  get velocity():Vec3 {return this.capsule.velocity;}
  get speed():number {return this.capsule.speed;}
  get onWall():boolean {return this.wallId!==-1;}
  get hooked():boolean {return this.cable!==null;}
  get nearest():GrappleNode|null {return this.nearNode;}
  get available():boolean {return !this.dashing && this.airDash && this.groundCooldown<=0;}
  /** The three slits on the cuff are one energy level, not spare dashes.
   * A spent air charge remains empty until a real surface is found. */
  get readiness():number {
    if (!this.airDash||this.dashing) return 0;
    if (this.aiming) return clamp(1-this.dashAimAge/MAX_AIM,0,1);
    return clamp(1-this.groundCooldown/GROUND_COOLDOWN,0,1);
  }
  get airborne():boolean {return !this.capsule.grounded&&!this.capsule.surfing;}

  private mode(next:MoveState):void {
    if (this.state===next) return;
    const from=this.state;
    this.state=next;
    if (next==='surf') this.banks++;
    if (next==='slide') this.slides++;
    this.emit('player:state',{from,to:next});
  }

  warp(feet:Vec3,yaw:number,pitch=0,velocity:Vec3=zero):void {
    this.capsule.place(feet,velocity);
    this.aim.set(yaw,pitch);
    this.yawPrevious=this.aim.yaw;
    this.pitchPrevious=this.aim.pitch;
    this.cable=this.nearNode=null;
    this.nodeDistance=this.nodeAge=this.springAge=this.ropeLength=0;
    this.wallId=this.blockedWall=-1;
    this.wallAge=this.wallCooldown=this.wallGrace=this.wallSide=this.bankSide=0;
    this.groundCooldown=this.dashElapsed=this.dashAimAge=this.dashLength=0;
    this.airDash=true;
    this.dashing=this.aiming=this.jumpNow=this.jumpWall=this.dashNow=this.hookNow=false;
    this.slowMo=1;
    this.wasGrounded=this.capsule.grounded;
    this.coyote=this.wasGrounded?COYOTE:0;
    this.buffer=this.slideTime=this.airTime=this.landNow=0;
    this.previousEyeHeight=MOVE.eyeHeight;
    this.eyeLift=0;
    copy(this.extra,zero);
    this.updateEye(0);
    copy(this.eyePrevious,this.eye);
    this.mode(this.capsule.grounded?'skate':this.capsule.surfing?'surf':'air');
    this.scanNodes(true);
  }

  respawn(cp:Checkpoint):void {
    this.checkpoint=cp;
    this.warp(cp.position,cp.yaw);
  }

  die():void {
    this.mode('dead');
    this.capsule.enable(false);
    copy(this.velocity,zero);
    copy(this.eyePrevious,this.eye);
    this.pitchPrevious=this.aim.pitch;
    this.yawPrevious=this.aim.yaw;
    this.dashing=this.aiming=this.jumpNow=this.jumpWall=this.dashNow=this.hookNow=false;
    this.landNow=0;
    this.slowMo=1;
    this.cutLine();
    this.detachWall(false);
  }

  clearStats():void {
    this.wallEntries=this.grapples=this.released=this.dashes=this.jumps=this.kicks=0;
    this.banks=this.slides=this.peakSpeed=this.maxWall=this.elapsed=this.surfTime=0;
    this.slideLength=this.groundDistance=this.lastAir=this.lastDash=this.lastGrappleSpeed=0;
  }

  /** Apply a deliberate camera turn before resolving an action. Use the
   * same exact basis for input, aim assistance, blade and grapple queries. */
  look(input:Controls):void {
    this.yawPrevious=this.aim.yaw;
    this.pitchPrevious=this.aim.pitch;
    this.aim.turn(input.yaw,input.pitch);
  }

  private updateEye(dt:number):void {
    const body=this.capsule;
    const target=body.crouched?.851:MOVE.eyeHeight;
    this.previousEyeHeight=approach(this.previousEyeHeight,target,24.,dt);
    // The eye may not lag into the blocking ceiling after lowering. A
    // separate rise settle hides the instantaneous collision-height change.
    this.previousEyeHeight=Math.min(this.previousEyeHeight,body.height-.072);
    const climb=body.stepRise;
    if (climb>0) this.eyeLift=Math.min(.415,this.eyeLift+climb);
    this.eyeLift=approach(this.eyeLift,0,16.,dt);
    set(this.eye,this.body.x,this.foot+this.previousEyeHeight-this.eyeLift,this.body.z);
  }

  private scanNodes(force=false):void {
    if (!force&&this.nodeAge>0&&dot(this.lastAim,this.aim.forward)>.996) return;
    this.nodeAge=.044;
    copy(this.lastAim,this.aim.forward);
    this.nearNode=null;
    this.nodeDistance=0;
    let best=-1;
    for (const node of this.world.grappleNodes) {
      subtract(this.target,node.position,this.eye);
      const squared=lengthSq(this.target);
      const max=Math.min(node.range,MOVE.grappleRange);
      if (squared>max*max||squared<.25) continue;
      const distance=Math.sqrt(squared);
      scale(this.target,1/distance);
      const facing=dot(this.target,this.aim.forward);
      if (facing<Math.cos(43*ONE_DEGREE)) continue;
      const score=facing-.00315*distance;
      if (score<=best) continue;
      const r=this.world.raycast(this.eye,this.target,distance-.12,solids);
      if (r.hit) continue;
      best=score;
      this.nearNode=node;
      this.nodeDistance=distance;
    }
  }

  private hook():void {
    this.scanNodes(true);
    if (!this.nearNode) return;
    this.cable=this.nearNode;
    this.hookNow=true;
    this.grapples++;
    this.detachWall(false);
    this.aiming=false;
    this.slowMo=1;
    copy(this.rope,this.cable.position);
    this.ropeLength=Math.max(ROPE_MIN,range(this.eye,this.rope)-6.9);
    this.springAge=0;
    normalize(subtract(this.cableExit,this.rope,this.eye));
    plus(this.velocity,this.cableExit,3.5);
    this.velocity.y=Math.max(5.6,this.velocity.y);
    this.coyote=0;
  }

  cutLine():void {
    if (!this.cable) return;
    this.released++;
    this.lastGrappleSpeed=magnitude(this.velocity);
    this.cable=null;
    this.springAge=0;
    this.ropeLength=0;
    // No friction or assignment to velocity here: release is ballistic.
  }

  private spring(dt:number):void {
    this.springAge+=dt;
    this.ropeLength=Math.max(ROPE_MIN,this.ropeLength-CABLE_SPOOL*dt);
    subtract(this.toward,this.rope,this.eye);
    const len=magnitude(this.toward);
    if (len<2.15||dot(this.toward,this.cableExit)<1.65||this.springAge>2.26) {
      this.cutLine();
      return;
    }
    scale(this.toward,1/len);
    if (this.springAge>.085 && this.world.raycast(this.eye,this.toward,len-.179,solids).hit) {
      this.cutLine();
      return;
    }
    const speed=dot(this.velocity,this.toward);
    const stretch=Math.max(0,len-this.ropeLength);
    const pull=clamp(stretch*CABLE_TENSION-CABLE_DAMP*(speed-CABLE_SPOOL),0,108);
    plus(this.velocity,this.toward,pull*dt);
    // A small tangential correction is applied by the reel fairlead.
    // It biases upward when the node is overhead but never cancels gravity.
    this.velocity.y+=Math.min(12,Math.max(0,this.toward.y*20))*dt;
    limit(this.velocity,REEL_LIMIT);
  }

  private dash(input:Controls):void {
    if (!this.available) return;
    this.aiming=false;
    this.slowMo=1;
    this.cutLine();
    this.detachWall(false);
    this.airDash=false;
    this.groundCooldown=GROUND_COOLDOWN;
    this.dashElapsed=0;
    this.dashNow=this.dashing=true;
    this.dashLength=0;
    this.dashes++;
    const forward=input.forward<-.42?-1:Math.abs(input.strafe)>.16?Math.max(.17,input.forward):1;
    scale(copy(this.dashDirection,this.aim.forward),forward);
    plus(this.dashDirection,this.aim.right,input.strafe);
    normalize(this.dashDirection);
    copy(this.preDash,this.velocity);
    copy(this.start,this.body);
    addTo(this.dashTarget,this.start,this.dashDirection,MOVE.dashDistance);
    this.emit('player:dash',{from:this.start,to:this.dashTarget});
  }

  private aimDash(input:Controls,dt:number):void {
    if (input.dashPressed&&this.available&&!this.aiming) {
      this.aiming=true;
      this.dashAimAge=0;
    }
    if (!this.aiming) return;
    this.dashAimAge+=dt;
    this.slowMo=DASH_SCALE;
    if (input.dashReleased||!input.dash||this.dashAimAge>=MAX_AIM) this.dash(input);
  }

  private dashMove(dt:number):void {
    const end=Math.min(MOVE.dashTime,this.dashElapsed+dt);
    const part=(end-this.dashElapsed)/MOVE.dashTime;
    // Integrate the last fractional tick. Rounding .18 to 22 steps would
    // add over 22 cm of unintentional distance at 120 Hz.
    scale(copy(this.velocity,this.dashDirection),MOVE.dashDistance*part/dt);
    this.capsule.move(dt,zero,false,false);
    this.dashLength=range(this.body,this.start);
    this.dashElapsed=end;
    if (end>=MOVE.dashTime-1e-7||this.capsule.blocked||this.capsule.ceiling) {
      this.lastDash=this.dashLength;
      this.dashing=false;
      const preserve=Math.max(9.4,Math.min(MOVE.surfCap,horizontal(this.preDash)));
      const exit=this.velocity;
      if (this.capsule.blocked||this.capsule.ceiling) limit(exit,preserve);
      else {
        scale(copy(exit,this.dashDirection),preserve);
        exit.y=clamp(this.preDash.y*.39+this.dashDirection.y*8.4,-8.15,8.15);
      }
      if (this.capsule.grounded) exit.y=Math.max(0,exit.y);
    }
  }

  private detachWall(reject:boolean):void {
    if (this.onWall) {
      this.blockedWall=reject?this.wallId:-1;
      this.wallCooldown=reject?WALL_KICK_LOCK:.048;
    }
    this.wallId=-1;
    this.wallAge=this.wallGrace=0;
    this.wallSide=0;
  }

  private board():boolean {
    if (this.capsule.grounded||this.capsule.surfing||this.dashing||this.hooked) return false;
    const c=this.capsule;
    if (this.onWall) {
      scale(copy(this.toward,this.wallNormal),-1);
      c.findWall(this.toward,.139);
    } else if (!c.wall) {
      if (this.speed<=MOVE.wallMinSpeed||this.wallCooldown>0) return false;
      if (!c.findWall(this.aim.right,.072)) {
        scale(copy(this.toward,this.aim.right),-1);
        c.findWall(this.toward,.072);
      }
    }
    const w=c.wall;
    if (!w?.wallRunnable) return this.onWall&&this.wallGrace>0;
    if (this.blockedWall===w.ownerId||this.wallCooldown>0) return false;
    const n=c.side;
    const lateral=dot2(this.velocity,n);
    const along=Math.sqrt(Math.max(0,this.speed*this.speed-lateral*lateral));
    if (along<MOVE.wallMinSpeed||lateral>3.55) return false;
    // Side metadata certifies the full height band. Do not catch end caps
    // of the board or accept the gate beam above it as a runnable surface.
    if (Math.abs(dot2(this.aim.right,n))<.309) return false;
    const entry=this.wallId!==w.ownerId;
    this.wallId=w.ownerId;
    this.wallGrace=WALL_BUFFER;
    this.wallSide=dot2(this.aim.right,n)>0?-1:1;
    copy(this.wallNormal,n);
    if (entry) {
      this.wallEntries++;
      this.wallAge=0;
      const speed=this.speed;
      plus(this.velocity,n,-lateral);
      const tangential=Math.max(.001,horizontal(this.velocity));
      this.velocity.x*=speed/tangential;
      this.velocity.z*=speed/tangential;
      this.velocity.y=clamp(this.velocity.y,1.93,3.61);
      this.coyote=0;
    }
    return true;
  }

  private wallStep(dt:number,input:Controls):void {
    this.wallAge+=dt;
    this.maxWall=Math.max(this.maxWall,this.wallAge);
    const n=this.wallNormal;
    const into=input.strafe*dot2(n,this.aim.right);
    if (this.wallAge>=MOVE.wallRunMaxTime||into>.81) {
      this.detachWall(true);
      plus(this.velocity,n,into>.81?3.31:1.72);
      return;
    }
    this.wallGrace-=dt;
    plus(this.velocity,n,-dot2(this.velocity,n));
    // Keep the original tangent speed on entry; cruising provides only
    // modest acceleration to recover from imperfect wall transfers.
    copy(this.projected,this.aim.level);
    plus(this.projected,n,-dot(this.projected,n));
    normalize(this.projected);
    if (input.forward>.01) accelerate(this.velocity,this.projected,MOVE.skateMax,dt*5.623*input.forward);
    plus(this.extra,n,-1.59);
  }

  private tryJump():boolean {
    const wall=this.onWall;
    if (this.buffer<=0||this.dashing||this.hooked) return false;
    if (!wall&&!this.capsule.grounded&&this.coyote<=0) return false;
    if (this.capsule.crouched) {
      this.capsule.stance(false);
      if (this.capsule.crouched) return false;
    }
    this.jumpNow=true;
    this.jumpWall=wall;
    this.jumps++;
    this.buffer=this.coyote=0;
    this.velocity.y=MOVE.jumpSpeed;
    if (wall) {
      this.kicks++;
      plus(this.velocity,this.wallNormal,6.84-dot2(this.velocity,this.wallNormal));
      this.velocity.y+=.49;
      this.detachWall(true);
    }
    this.capsule.grounded=this.capsule.surfing=false;
    this.emit('player:jump',{wall});
    return true;
  }

  private ground(dt:number,input:Controls):void {
    const v=this.velocity,c=this.capsule;
    const glide=input.forward>.087;
    const wishScale=Math.min(1,Math.hypot(input.strafe,input.forward));
    const movable=wishScale>.005;
    const slide=c.crouched&&this.speed>4.42;
    const resistance=slide?.435:glide?.398:movable?6.38:7.12;
    const speed=magnitude(v);
    const friction=(slide||glide?speed:Math.max(4.1,speed))*dt*resistance;
    if (speed>0) scale(v,Math.max(0,1-friction/speed));
    if (movable) {
      const wish=this.wish;
      scale(copy(wish,this.aim.level),input.forward);
      plus(wish,this.aim.right,input.strafe);
      plus(wish,c.normal,-dot(wish,c.normal));
      normalize(wish);
      if (slide) {
        // A slide can bend its path but is not a free speed boost.
        const now=magnitude(v);
        accelerate(v,wish,MOVE.skateMax,dt*6.4);
        limit(v,now);
      } else {
        const cap=(c.crouched?4.95:glide?MOVE.skateMax:MOVE.runSpeed)*wishScale;
        const accel=speed<MOVE.runSpeed?GROUND_ACCEL:GLIDE_ACCEL;
        // A changed wish must not generate arbitrary diagonal overspeed.
        const carried=Math.max(cap,magnitude(v));
        accelerate(v,wish,cap,accel*dt*wishScale);
        limit(v,carried);
      }
    }
    if (c.normal.y>.999) v.y=0;
    else clipVelocity(v,c.normal,false);
    if (slide) this.slideTime+=dt;
    else this.slideTime=0;
    if (!c.onTread) plus(this.extra,c.normal,-.371);
    this.coyote=COYOTE;
  }

  private airborneStep(dt:number,input:Controls):void {
    const surf=this.capsule.surfing;
    const forward=surf?0:input.forward;
    const lateral=input.strafe;
    if (Math.abs(lateral)+Math.abs(forward)>.005) {
      scale(copy(this.wish,this.aim.level),forward);
      plus(this.wish,this.aim.right,lateral);
      const weight=Math.min(1,magnitude(this.wish));
      normalize(this.wish);
      const cap=surf?3.69:AIR_CAP;
      accelerate(this.velocity,this.wish,cap*weight,(surf?33.7:AIR_ACCEL)*weight*dt);
    }
    if (surf) {
      // Pressing into the plane redirects gravity along the bank. There
      // is no ground friction and forward input is deliberately ignored.
      const n=this.capsule.normal;
      this.bankSide=dot2(n,this.aim.right)>0?-1:1;
      clipVelocity(this.velocity,n,true);
      plus(this.extra,n,-.57);
      this.surfTime+=dt;
    }
  }

  private vertical(dt:number):void {
    const g=this.onWall?MOVE.wallRunGravityScale:1;
    this.velocity.y-=MOVE.gravity*g*dt;
  }

  private resolveMode(previous:MoveState):void {
    const c=this.capsule;
    if (this.dashing) this.mode('dash');
    else if (this.hooked) this.mode('grapple');
    else if (c.grounded) {
      this.blockedWall=-1;
      this.airDash=true;
      this.detachWall(false);
      this.mode(c.crouched&&this.speed>4.42?'slide':'skate');
      if (!this.wasGrounded&&!this.jumpNow&&this.airTime>.057&&c.landingSpeed>.47) {
        this.landNow=c.landingSpeed;
        this.lastAir=this.airTime;
        this.emit('player:land',{speed:this.landNow,surface:c.touching?.kind??'floor'});
      }
      this.airTime=0;
      this.lastSurface=c.touching?.kind??'floor';
    } else if (c.surfing) {
      this.airDash=true;
      this.blockedWall=-1;
      this.detachWall(false);
      // The synchronously dispatched state event pans the contact to
      // this bank. Publish its actual side before notifying listeners.
      this.bankSide=dot2(c.normal,this.aim.right)>0?-1:1;
      this.lastSurface='surfRamp';
      this.mode('surf');
      this.airTime=0;
    } else if (this.board()) this.mode('wallrun');
    else {
      if (this.onWall) this.detachWall(false);
      this.mode('air');
    }
    if (previous==='surf'&&this.state!=='surf') this.bankSide=0;
  }

  /** The movement order is friction, wish acceleration, sweep, plane clip.
   * Half gravity on each side of the sweep keeps the discrete apex within
   * a millimetre of v²/2g. The rope and dash never bypass collision. */
  step(dt:number,input:Controls,impulse:Vec3=zero):void {
    const c=this.capsule;
    this.elapsed+=dt;
    copy(this.eyePrevious,this.eye);
    const previous=this.state;
    this.wasGrounded=c.grounded;
    this.jumpNow=this.jumpWall=this.hookNow=this.dashNow=false;
    this.landNow=0;
    this.nodeAge-=dt;
    this.buffer=input.jumpPressed?BUFFER:Math.max(0,this.buffer-dt);
    this.coyote=Math.max(0,this.coyote-dt);
    this.groundCooldown=Math.max(0,this.groundCooldown-dt);
    this.wallCooldown=Math.max(0,this.wallCooldown-dt);
    if (!this.dashing) c.stance(input.crouch&&!this.onWall&&!this.hooked);
    this.blockHead=!input.crouch&&c.crouched;
    if (this.hooked&&(input.grappleReleased||!input.grapple||input.jumpPressed)) {
      this.cutLine();
      if (input.jumpPressed) this.buffer=0;
    }
    if (input.grapplePressed&&!this.hooked&&!this.dashing) this.hook();
    this.aimDash(input,dt);
    copy(this.extra,impulse);
    if (this.dashing) this.dashMove(dt);
    else {
      this.tryJump();
      if (this.hooked) this.spring(dt);
      if (this.onWall) this.wallStep(dt,input);
      if (c.grounded&&!this.hooked&&!this.onWall) this.ground(dt,input);
      else {
        this.vertical(dt*.5);
        if (!this.onWall&&!this.hooked) this.airborneStep(dt,input);
      }
      limit(this.velocity,MOVE.surfCap);
      c.move(dt,this.extra,!this.jumpNow&&!this.hooked,!this.jumpNow&&!this.hooked);
      if (!c.grounded) {
        this.vertical(dt*.5);
        if (c.surfing) clipVelocity(this.velocity,c.normal,true);
        limit(this.velocity,MOVE.surfCap);
      }
    }
    if (!this.wasGrounded||!c.grounded) this.airTime+=dt;
    this.resolveMode(previous);
    const travelled=range(this.body,c.previous);
    if (c.grounded) this.groundDistance+=travelled;
    if (this.state==='slide') this.slideLength+=travelled;
    if (this.state!=='dash') this.peakSpeed=Math.max(this.peakSpeed,this.speed);
    this.updateEye(dt);
    this.scanNodes();
    this.activateGate();
  }

  private activateGate():void {
    if (this.state==='dead'||!this.capsule.grounded) return;
    const here=this.body;
    // Gates are ordered along the route, but a legal relief line can skip
    // one. Search a short window forward to avoid collecting unrelated
    // platforms in adjacent sections of the vertical stack.
    const list=this.world.checkpoints;
    const lo=this.checkpoint.order+1;
    for (let i=Math.min(lo+3,list.length-1);i>=lo;i--) {
      const cp=list[i];
      if (Math.abs(cp.position.y-this.foot)>1.1) continue;
      const dx=cp.position.x-here.x,dz=cp.position.z-here.z;
      if (dx*dx+dz*dz>cp.radius*cp.radius) continue;
      this.checkpoint=cp;
      this.emit('player:checkpoint',{checkpoint:cp.id});
      return;
    }
  }

  inVoid():boolean {
    const p=this.body;
    if (!finite(p)||!inside(p,this.world.boundsMin,this.world.boundsMax)) return true;
    for (const v of this.world.killVolumes) if (inside(p,v.min,v.max)) return true;
    return false;
  }

  report() {
    const c=this.capsule;
    return {mode:this.state,grounded:c.grounded,surfing:c.surfing,surface:c.touching?.kind??null,
      support:{...c.normal},foot:this.foot,height:c.height,crouched:c.crouched,blockedHead:this.blockHead,
      speed:this.speed,peak:this.peakSpeed,airTime:this.airTime,lastAir:this.lastAir,
      jumps:this.jumps,kicks:this.kicks,coyote:this.coyote,buffer:this.buffer,
      dash:{ready:this.available,energy:this.readiness,air:this.airDash,aim:this.aiming,elapsed:this.dashElapsed,
        hold:this.dashAimAge,cooldown:this.groundCooldown,count:this.dashes,distance:this.dashLength,last:this.lastDash},
      wall:{side:this.wallSide,owner:this.wallId,elapsed:this.wallAge,longest:this.maxWall,
        normal:{...this.wallNormal},entries:this.wallEntries},
      surf:{side:this.bankSide,time:this.surfTime,entries:this.banks},
      slide:{time:this.slideTime,entries:this.slides,distance:this.slideLength},
      hook:{active:this.hooked,target:this.cable?.id??-1,nearest:this.nearest?.id??-1,distance:this.nodeDistance,
        length:this.ropeLength,age:this.springAge,lastExit:this.lastGrappleSpeed,count:this.grapples,releases:this.released},
      physical:{casts:c.casts,contacts:c.contacts,steps:c.stepsUp,iterations:c.clipIterations,
        actorSweeps:c.traffic.tests,actorBlocks:c.traffic.bumps,lastActor:c.traffic.last,
        headBlocks:c.clearanceBlocks,clearance:c.stepRise,travel:this.groundDistance}};
  }

  dispose():void {this.capsule.dispose();}
}
