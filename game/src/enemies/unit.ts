import { Vector3 } from 'three/webgpu';
import type R from '@dimforge/rapier3d-compat';
import { Layer,MOVE,type EnemySpawn,type EnemyView,type Encounter,type PlayerApi,
  type Vec3,type WorldApi,type VfxParams } from '../shared/contracts';
import type { Context,Chassis,Role } from './data';
import { Joints } from './joints';
import { skinClearance } from './bounds';
import { Articulation } from './motion';
import type { AttackWindow } from './attack';
import type { Choreography } from './choreography';
import type { Side } from './capture';
import { barriers,capsuleTime,guardContact } from '../combat/contact';
import { ContactBand } from '../combat/sockets';
import { LOCK_ON,SIGHT,SLAM,frontRadius } from '../combat/front';
import type { Fracture } from '../combat/fracture';
import type { Flights } from '../combat/flights';
import { rose,signalRed,up } from '../vfx/particles';
import type { Effects } from '../vfx';

const v=()=>new Vector3();
const unit=(t:number)=>t<0?0:t>1?1:t;
const ease=(t:number)=>unit(t)**2*(3-2*unit(t));
const limit=(x:number,a:number,b:number)=>Math.max(a,Math.min(x,b));
const distance=(p:Vec3,q:Vec3)=>Math.hypot(p.x-q.x,p.z-q.z);
const wrap=(a:number)=>Math.atan2(Math.sin(a),Math.cos(a));
const groups=(Layer.EnemyBody<<16)|Layer.Player|Layer.Projectile;
// Only the signed distance and a caller-owned normal leave this
// synchronous query. No simulation or palette row is ever written.
const clearancePose=new Joints();
type Mode='sleep'|'patrol'|'approach'|'windup'|'attack'|'recover'|'stagger'|'down';
type Task='patrol'|'scan'|'investigate'|'chase'|'flank'|'space'|'peek'|'cover'|'perch'|'ready';
type Stimulus='none'|'motion'|'hearing'|'sight'|'memory';
export type Intent='slash'|'leap'|'slam'|'rush'|'bullet'|'laser';
export interface Windup {enemyId:number;kind:Intent;at:Vec3;duration:number;descending?:number;touch?:number}
interface Pattern {
  intent:Intent;
  /** Standoff; invitation distance; speed; yaw speed; hold the aim
   * still for the final part of the warning, then commit to that line. */
  hold:number;reach:number;stride:number;turn:number;
  warn:number;lock:number;active:number;recover:number;wait:number;
}
const patterns:Record<Role,Pattern>={
  blade: {intent:'slash',hold:1.39,reach:2.56,stride:4.93,turn:6.7,warn:.54,lock:.224,active:.238,recover:.573,wait:.34},
  leaper:{intent:'leap',hold:2.3,reach:6.93,stride:5.76,turn:7.6,warn:.615,lock:.282,active:.461,recover:.673,wait:.43},
  shield:{intent:'rush',hold:1.553,reach:4.45,stride:3.41,turn:4.7,warn:.791,lock:.34,active:.391,recover:.727,wait:.639},
  brute: {intent:'slam',hold:1.77,reach:2.984,stride:3.68,turn:4.2,warn:.912,lock:.339,active:SLAM.attack,recover:.883,wait:.583},
  gunner:{intent:'bullet',hold:10.37,reach:25.7,stride:3.26,turn:5.33,warn:.628,lock:.193,active:.13,recover:.58,wait:1.072},
  sniper:{intent:'laser',hold:18.67,reach:39.24,stride:2.24,turn:4.17,warn:LOCK_ON.warn,lock:LOCK_ON.lock,active:.139,recover:.841,wait:1.847},
};

export interface Company {
  readonly bus:Pick<Context,'events'>;
  readonly world:WorldApi;
  readonly allies:readonly Unit[];
  readonly fx:Effects;
  readonly flights:Flights;
  reserve(unit:Unit):boolean;
}

/** Display and simulation deliberately have different ownership. Each
 * location owns one permanent articulated stance, even far outside the
 * active encounter. A simulation slot borrows that stance, never replaces
 * it. Hurt shapes, skin, wetness sockets and field therefore all see the
 * same matrices across both hand-offs. Only the 12 active slots own
 * colliders, path following, attack state and fracture geometry. */
export class Watch {
  readonly joints=new Joints();
  readonly motion=new Articulation(this.joints);
  readonly phase:number;
  readonly height:number;
  removed=0;
  settle=0;
  flash=0;
  private landing=0;
  constructor(readonly spawn:EnemySpawn,readonly field:Encounter,readonly kit:Chassis,readonly world:WorldApi) {
    this.phase=(spawn.id*1.836771433+field.id*.59731)%6.2831853;
    this.height=(kit.spec.size==='big'?1.69:1.788)*kit.spec.scale;
    this.reset();
  }
  reset():void {
    this.removed=this.settle=this.flash=0;
    this.joints.setup(this.kit,this.spawn.position,this.spawn.yaw);
    this.motion.setup(this.kit.spec.role,this.phase);
    this.motion.gesture.aim.set(-Math.sin(this.spawn.yaw),0,-Math.cos(this.spawn.yaw));
    this.motion.gesture.floor=this.spawn.position.y;
    this.motion.animate(0,this.world);
    this.joints.remember();
  }
  park(broken:number,flash:number):void {
    this.removed=broken;this.flash=flash;
    const g=this.motion.gesture;
    this.landing=this.joints.foot.y-g.vault;
    this.settle=.261;
    this.motion.captured.coast();
  }
  remote(dt:number):void {
    if (this.settle) this.coast(dt);
    else this.motion.captured.driftBy(dt);
  }
  poseAt(alpha:number,dt:number,resume=false):void {
    if (!this.settle) this.motion.captured.sampleIdle(alpha,dt,resume);
  }
  /** Retiring during a windup, leap or recoil is not a teleport back
   * to the authored spawn. Finish placing the feet and ease the raised
   * arm down to the waiting guard before freezing the remote matrices. */
  coast(dt:number):void {
    if (!this.settle) return;
    this.joints.remember();
    const g=this.motion.gesture;
    const t=Math.min(1,dt/this.settle),left=1-t;
    this.settle=Math.max(0,this.settle-dt);
    this.flash=Math.max(0,this.flash-3.78*dt);
    g.t+=dt;
    g.vault*=left;g.velocity.multiplyScalar(left);
    if (!this.settle) g.tracking=false;
    g.floor=this.landing;
    this.joints.foot.y=this.landing+g.vault;
    this.motion.animate(dt,this.world);
    if (!this.settle) this.joints.remember();
  }
}

/** One recyclable body per resident machine. Root position is the foot
 * plane, not capsule centre. Only the district integrates Rapier; this
 * kinematic capsule records movement but cannot shove a skating player
 * into a wall. The limb contacts use the exact posed ellipsoids instead. */
export class Unit {
  private watch!:Watch;
  get joints():Joints {return this.watch.joints;}
  get motion():Articulation {return this.watch.motion;}
  get position():Vector3 {return this.joints.foot;}
  readonly view:EnemyView&{radius:number;height:number;clearance(point:Vec3,normal:Vec3,alpha?:number):number}={
    id:-1,alive:false,alert:false,archetype:'',size:'small',position:v(),radius:.3,height:1.8,
    clearance:(point,normal,alpha=1)=>{
      if(!this.alive||!this.resident) return Infinity;
      // The camera is resolved before the display has prepared the
      // current palette. Never rely on last frame's presentation pose.
      this.joints.build(alpha,clearancePose);
      return skinClearance(clearancePose,this.wreck.broken,point,normal);
    },
  };
  readonly body:R.RigidBody;
  readonly capsule:R.Collider;
  get velocity():Vector3 {return this.motion.gesture.velocity;}
  readonly desired=v();
  get gaze():Vector3 {return this.motion.gesture.aim;}
  readonly eyes=v();
  readonly contact=new ContactBand();
  readonly origin=v();
  readonly aim=v();
  readonly axis=v();
  readonly sightNormal=v();
  readonly endpoint=v();
  readonly goal=v();
  readonly drift=v();
  private readonly rebound=v();
  readonly target=v();
  readonly mark=v();
  readonly anchor=v();
  readonly start=v();
  private readonly bearing=v();
  private readonly partner=v();
  private readonly toeContact=v();
  private readonly station=v();
  private readonly fresh=v();
  private readonly shock=v();
  private readonly guard=v();
  private readonly wrist=v();
  private readonly lip=v();
  private readonly right=v();
  private readonly scratch=v();
  private readonly pathTarget=v();
  private readonly lastSeen=v();
  private readonly heading=v();
  private readonly delta=v();
  private readonly advance=v();
  private readonly stepOrigin=v();
  private readonly anticipated=v();
  private candidate!:AttackWindow;
  private window:AttackWindow|null=null;
  private yawGoal=0;
  private turnLimit=0;
  private leftSteps=0;
  private rightSteps=0;
  private landingDue=false;
  private fallSpeed=0;
  private readonly warning:VfxParams={position:this.mark,normal:up,direction:this.heading,tint:signalRed};
  private readonly optic:VfxParams={position:this.origin,to:this.endpoint,direction:this.aim,normal:this.sightNormal};
  private readonly arc:VfxParams={position:this.origin,to:this.wrist,normal:up,direction:this.heading,tint:signalRed};
  private readonly bridge:VfxParams={position:this.wrist,to:this.guard,direction:this.heading,normal:up,
    scale:1.072,strength:1.131,duration:.096};
  private path:Vec3[]=[];
  private waypoint=0;
  private recalibrate=0;
  private scan=0;
  private patrol=0;
  private rest=0;
  private memory=0;
  private investigating=0;
  private nerve=0;
  private received=0;
  private watched=0;
  private searches=0;
  private routeTries=0;
  private snap=0;
  private flank=0;
  private releases=0;
  private collisions=0;
  private launchError=0;
  private actualYaw=0;
  private contactHeight=0;
  private otherHeight=0;
  private plantedAt=0;
  private surge=1;
  private rushRead=0;
  private interrupted=0;
  private arrival:'none'|'direct'|'front'='none';
  private peakVelocity=0;
  private task:Task='patrol';
  private stimulus:Stimulus='none';
  private protectedAim=false;
  private warningId=0;
  private opticId=0;
  private arcId=0;
  private bridgeId=0;
  private known=false;
  private swung=false;
  private landed=false;
  private planted=false;
  private locked=false;
  private fired=false;
  private speed=0;
  private side=1;
  private blocked=0;
  private cooldown=0;
  private phase=0;
  private vaultBase=0;
  private mount='edge';
  private modeTime=0;
  private tuning=patterns.blade;
  private readonly heavyRadius=.553;
  readonly world:WorldApi;
  kit!:Chassis;
  spawn!:EnemySpawn;
  field!:Encounter;
  resident=false;
  radius=.3;
  height=1.8;
  role:Role='blade';
  ranged=false;
  active=false;
  mode:Mode='sleep';
  sight=false;
  flash=0;
  swungAt=-Infinity;
  level=-1;
  travel=0;
  attacks=0;
  deflected=0;
  constructor(readonly slot:number,readonly company:Company,readonly wreck:Fracture) {
    this.world=company.world;
    const lib=this.world.rapier as typeof R;
    const space=this.world.physicsWorld as R.World;
    this.body=space.createRigidBody(lib.RigidBodyDesc.kinematicPositionBased().setCanSleep(false));
    this.capsule=space.createCollider(lib.ColliderDesc.capsule(.6,.3)
      .setCollisionGroups(groups).setSensor(true),this.body);
    this.body.setEnabled(false);
  }
  get id():number {return this.view.id;}
  get alive():boolean {return this.view.alive;}
  get intent():Intent {return this.tuning.intent;}
  get occupied():boolean {return this.mode==='windup'||this.mode==='attack';}
  get shielded():boolean {return this.role==='shield' && !this.wreck.broken;}
  /** Called by the director while reserving a turn. A warning may
   * overlap another one but never line up a shot with the instant
   * the heavy's hands land. Use the actual playing clip clock here:
   * breaking the plate or parrying releases the lane immediately. */
  competesWithFront(a:Unit):boolean {
    if(!this.ranged||a.intent!=='slam'||!a.occupied||!a.window) return false;
    const lead=this.candidate.contact-this.candidate.wind;
    const due=a.window.contact-a.motion.captured.age;
    return lead<due+SLAM.spacing;
  }
  /** Re-evaluate the authored reach after every completed branch. An
   * intact tower, a bare gauntlet and a jumping K-77 do not have the
   * same approach, action times or planted footprint. */
  private select(broken:boolean):void {
    const captured=this.motion.captured,base=patterns[this.role];
    const w=this.candidate=captured.choose(broken,this.attacks);
    this.tuning={...base,hold:this.ranged?base.hold:w.gap,reach:this.ranged?base.reach:w.range,
      warn:w.warningOffset,lock:w.wind+w.warningOffset-w.lock,
      active:w.action,recover:w.rest};
  }
  /** Seed all local clocks deterministically. Replaying an encounter
   * never inherits the previous victim's elbow pose, warning or timer. */
  bind(watch:Watch,damaged=false):void {
    this.release();
    this.watch=watch;
    const {spawn,field,kit}=watch;
    watch.poseAt(1,0,true);
    this.kit=kit;this.spawn=spawn;this.field=field;
    this.role=kit.spec.role;
    this.tuning=patterns[this.role];
    this.ranged=this.role==='gunner'||this.role==='sniper';
    const heavy=kit.spec.size==='big';
    this.mount=this.ranged?'projector':this.role==='shield'&&!damaged?'shield':heavy?'hammer':'edge';
    this.height=watch.height;
    this.radius=heavy?this.heavyRadius:.3;
    this.view.height=this.height;this.view.radius=this.radius;
    this.rebound.setScalar(0);
    this.resident=true;this.active=false;
    this.view.alive=true;this.view.alert=false;
    this.view.id=spawn.id;
    this.view.position=this.position;
    this.view.archetype=this.role;
    this.view.size=kit.spec.size;
    this.phase=watch.phase;
    this.side=spawn.id%2?1:-1;
    this.motion.gesture.broken=damaged;
    this.motion.gesture.floor=this.joints.foot.y-this.motion.gesture.vault;
    this.contact.reset();
    this.company.fx.discharge.begin(this.slot);
    this.company.fx.wash?.forget(this.slot);
    if (damaged) this.wreck.resumeUnplated(kit);
    this.joints.build();
    this.body.setEnabled(true);
    this.capsule.setRadius(this.radius);
    this.capsule.setHalfHeight(this.height*.5-this.radius);
    this.body.setTranslation(this.centre(this.scratch),false);
    this.body.setNextKinematicTranslation(this.scratch);
    this.mode='patrol';this.modeTime=0;
    this.recalibrate=this.phase*.019;
    this.patrol=spawn.patrol.length>1?1:0;
    this.rest=.29+.107*this.phase;
    this.cooldown=0;this.blocked=0;
    this.scan=0;this.known=this.sight=false;
    this.pathTarget.copy(this.position);
    this.goal.copy(this.position);
    this.speed=this.memory=0;this.flash=watch.flash;
    this.investigating=this.nerve=this.received=this.watched=this.searches=this.routeTries=0;
    this.snap=this.flank=this.releases=this.collisions=this.launchError=this.peakVelocity=0;
    this.actualYaw=this.joints.yaw;this.protectedAim=false;
    this.contactHeight=this.otherHeight=0;
    this.stimulus='none';this.task='patrol';
    this.lastSeen.copy(this.position);
    this.anchor.copy(this.position).addScaledVector(up,this.height*.73);
    this.travel=this.attacks=this.deflected=this.interrupted=this.plantedAt=0;
    this.surge=1;this.rushRead=0;
    this.window=null;
    this.leftSteps=this.rightSteps=this.fallSpeed=0;this.landingDue=false;
    this.yawGoal=this.joints.yaw;
    this.turnLimit=this.tuning.turn;
    this.select(damaged);
    this.arrival='none';
    this.swungAt=-Infinity;
    this.locked=this.swung=this.fired=this.landed=this.planted=false;
    this.level=-1;
  }
  centre(out:Vector3):Vector3 {out.copy(this.position);out.y+=this.height*.5;return out;}
  notify():void {
    if (!this.active || this.view.alert || !this.alive) return;
    this.view.alert=true;
    if (this.mode==='approach') this.motion.captured.alert();
    this.company.bus.events.emit('enemy:alert',{enemyId:this.id});
  }
  wake(index:number):void {
    if (!this.alive||this.active) return;
    this.active=true;
    this.cooldown=.28+Math.min(4,index)*.167+this.phase*.044+(this.ranged?.283:0);
    this.scan=0;this.recalibrate=0;
    // The floor sensor reports an entrance breach, not the intruder's
    // constantly updated location. Investigate the authored gate until
    // there is sight, sound, or a radio report from another machine.
    this.station.copy(this.world.checkpoints?.[this.field.checkpoint]?.position??this.field.triggerMin);
    this.constrain(this.station);
    this.station.y=this.spawn.position.y;
    this.lastSeen.copy(this.station);this.stimulus='motion';this.nerve=.32+.057*index;
    this.task='scan';
    this.transition('approach');
  }
  private transition(mode:Mode):void {
    this.mode=mode;
    this.modeTime=0;
  }
  private cancel():void {
    if (this.warningId) this.company.fx.stop(this.warningId);
    if (this.opticId) this.company.fx.stop(this.opticId);
    if (this.arcId) this.company.fx.stop(this.arcId);
    if (this.bridgeId) this.company.fx.stop(this.bridgeId);
    this.warningId=this.opticId=this.arcId=this.bridgeId=0;
  }
  breakArmour(dir:Vec3):void {
    this.rebound.setScalar(0);
    if(this.intent==='slam'&&this.occupied&&!this.planted) this.interrupted++;
    this.cancel();
    this.flash=.663;
    this.motion.gesture.broken=true;
    if (this.role==='shield') this.mount='hammer';
    this.drift.copy(dir).setY(0).normalize().multiplyScalar(2.386);
    this.velocity.copy(this.drift);
    this.recalibrate=.15;
    this.cooldown=.998;
    this.transition('stagger');
    this.motion.captured.react('fracture',dir);
    this.window=null;
    this.notify();
  }
  kill():void {
    this.cancel();
    this.view.alive=false;this.view.alert=false;
    this.body.setEnabled(false);
    this.transition('down');
  }
  private sense(dt:number,p:PlayerApi,range:number):void {
    this.scan-=dt;
    this.memory=Math.max(0,this.memory-dt);
    this.nerve=Math.max(0,this.nerve-dt);
    this.eyes.copy(this.position);this.eyes.y+=this.height*.849;
    if (this.scan<=0 || this.mode==='windup') {
      this.scan=.073+this.phase*.00371;
      const ray=this.delta.subVectors(p.eye,this.eyes);
      const aim=-(Math.sin(this.joints.yaw)*ray.x+Math.cos(this.joints.yaw)*ray.z)/Math.max(.001,range);
      const inCone=range<1.744 || aim>(this.view.alert?-.229:this.ranged?.319:.13);
      const reach=this.role==='sniper'?49.4:this.ranged?41.07:33.62;
      const height=Math.abs(ray.y);
      const rayLength=ray.length();
      const visible=inCone && range<reach && height<Math.max(4.91,range*1.38);
      const occluded=visible && this.world.raycast(this.eyes,ray,rayLength-.087,barriers).hit;
      this.sight=visible&&!occluded;
      if (this.sight) {
        this.known=true;this.memory=2.186;this.investigating=0;
        this.stimulus='sight';this.watched++;
        this.lastSeen.copy(p.position);
        this.notify();
      } else {
        // Hard footfalls carry farther than a skating glide and an
        // attack advertises itself. Intervening masonry muffles the cue.
        const loud=p.state==='dash'||p.blade.active?11.83:p.state==='air'?1.227:
          p.state==='slide'?5.294:2.25+Math.min(p.speed,18)*.631;
        const audible=range<loud && height<5 && (range<loud*.54||!this.world.raycast(
          this.eyes,ray,rayLength-.061,barriers).hit);
        if (audible) {
          this.lastSeen.copy(p.position);
          this.known=true;this.memory=1.316;this.investigating=0;
          this.stimulus='hearing';this.received++;
          this.notify();
        } else {
          if (this.known) this.stimulus='memory';
          if (this.nerve<=0 && !this.memory) {
            for (const friend of this.company.allies) {
              if (!friend.alive||friend===this||!friend.sight||!friend.active||friend.field!==this.field) continue;
              this.lastSeen.copy(friend.lastSeen);
              this.stimulus='motion';
              this.known=true;this.memory=.821;this.nerve=1.116;this.investigating=0;
              this.notify();
              break;
            }
          }
        }
      }
    }
    this.target.copy(this.sight?p.position:this.lastSeen);
    if (!this.sight && !this.memory) {
      this.investigating+=dt;
      const clock=this.investigating;
      if (clock>1.633 || distance(this.position,this.target)<.531) {
        const bearing=this.phase+Math.floor(clock*.691)*2.39996;
        const radius=limit(clock*1.266,.918,6.318);
        this.target.x+=Math.cos(bearing)*radius;
        this.target.z+=Math.sin(bearing)*radius;
      }
    }
    // Keep a nav goal even while the player is above the deck. The
    // optical target and the expected impact point keep their height.
    this.target.y=this.spawn.position.y;
    this.constrain(this.target);
    this.bearing.subVectors(this.target,this.position).setY(0).normalize();
    this.right.set(-this.bearing.z,0,this.bearing.x);
  }
  private constrain(q:Vector3):void {
    const {arenaMin:a,arenaMax:b}=this.field;
    q.x=limit(q.x,a.x+this.radius,b.x-this.radius);
    q.z=limit(q.z,a.z+this.radius,b.z-this.radius);
  }
  private turn(look:Vector3,weight=1):void {
    if (Math.abs(look.x)+Math.abs(look.z)<.001) return;
    this.yawGoal=Math.atan2(-look.x,-look.z);
    this.turnLimit=this.tuning.turn*weight;
  }
  private moveTo(dt:number,goal:Vector3,speed:number):void {
    this.recalibrate-=dt;
    if (this.recalibrate<=0 || this.pathTarget.distanceToSquared(goal)>2.39) {
      this.routeTries++;
      this.pathTarget.copy(goal);
      this.recalibrate=.18+this.phase*.031;
      this.waypoint=0;
      if (!this.world.walkable(this.position,this.pathTarget,this.radius)) {
        if (this.world.walkable(this.pathTarget,this.pathTarget,this.radius)) {
          this.path=this.world.findPath(this.position,this.pathTarget,this.radius);
          this.searches++;
        } else {
          this.path.length=0;
          this.pathTarget.lerp(this.position,.211);
        }
      } else this.path.length=0;
    }
    const path=this.path;
    while (this.waypoint<path.length && distance(path[this.waypoint],this.position)<.244) this.waypoint++;
    const target=this.waypoint<path.length?path[this.waypoint]:this.pathTarget;
    this.desired.subVectors(target,this.position).setY(0);
    const remain=this.desired.length();
    this.desired.multiplyScalar(remain>.026?Math.min(speed,remain*5.21)/remain:0);
    if (!this.active) this.turn(this.desired,.457);
  }
  private neighbours(p:PlayerApi):void {
    for (const other of this.company.allies) {
      if (other===this || !other.alive) continue;
      const d=this.delta.subVectors(this.position,other.position).setY(0);
      const min=this.radius+other.radius+(other.occupied?.407:.234);
      const gap=d.lengthSq();
      if (gap>min*min) continue;
      if (gap<1e-6) d.set(this.id<other.id?-1:1,0,0);
      this.desired.addScaledVector(d.normalize(),(min-Math.sqrt(gap))*8.3);
    }
    const toward=this.delta.subVectors(this.position,p.position).setY(0);
    const gap=toward.length(),threshold=this.radius+.446;
    if (gap<threshold && gap>.0001 && Math.abs(this.position.y+.739-p.position.y)<1.346) {
      this.desired.addScaledVector(toward,Math.min(4.186,(threshold-gap)*11.521)/gap);
    }
  }
  /** Movement is constrained along each proposed step, not just at path
   * selection time. A strafe can slide along a post without walking off
   * the deck or cancelling the entire attack. */
  private travelTo(q:Vector3,p:PlayerApi):boolean {
    this.constrain(q);
    const feet=this.position;
    const y=this.world.groundHeight(q.x,q.z,feet.y+.401);
    if (y===null || Math.abs(feet.y-y)>.408) return false;
    q.y=y;
    // The player has already integrated this tick. Clip the *extracted*
    // trajectory, not the recorded strike sockets, against the same
    // upright capsule even after lethal contact disables the sensor.
    // The nearest pair of axial endpoints rounds a high/low pass.
    const mid=p.position;
    const crouch=p.state==='slide'||p.eye.y-mid.y<.56;
    const half=(crouch?MOVE.crouchHeight:MOVE.capsuleHeight)*.5-MOVE.capsuleRadius;
    const floor=y+this.motion.gesture.vault;
    const dy=Math.max(0,floor+this.radius-mid.y-half,mid.y-half-floor-this.height+this.radius);
    const sum=this.radius+MOVE.capsuleRadius+.023;
    const limit2=sum*sum-dy*dy;
    if (limit2>0) {
      const ax=feet.x-mid.x,az=feet.z-mid.z;
      const dx=q.x-feet.x,dz=q.z-feet.z;
      const along=ax*dx+az*dz;
      const len=dx*dx+dz*dz;
      const c=ax*ax+az*az-limit2;
      const d=along*along-len*c;
      if (along<0&&len>1e-12&&d>=0) {
        const t=Math.max(0,(-along-Math.sqrt(d))/len);
        if(t<1) {
          // Reject inward travel after first touch while retaining
          // the tangential component for a glancing slide.
          const nx=ax+dx*t,nz=az+dz*t;
          const back=Math.min(0,(dx*nx+dz*nz)*(1-t)/Math.max(1e-10,nx*nx+nz*nz));
          q.x-=back*nx;q.z-=back*nz;
          const corrected=this.world.groundHeight(q.x,q.z,feet.y+.401);
          if(corrected===null||Math.abs(feet.y-corrected)>.408) return false;
          q.y=corrected;
        }
      }
    }
    if (!this.world.walkable(feet,q,this.radius)) return false;
    for (const other of this.company.allies) {
      if (other===this || !other.alive || Math.abs(other.position.y-feet.y)>1.712) continue;
      const gap=distance(other.position,q);
      if (gap<this.radius+other.radius+.024 && gap<distance(other.position,feet)-.0001) {
        this.collisions++;return false;
      }
    }
    this.travel+=distance(feet,q);
    feet.copy(q);
    return true;
  }
  private post(dt:number):void {
    const points=this.spawn.patrol;
    this.rest=Math.max(0,this.rest-dt);
    if (!points.length || this.rest) return;
    this.goal.copy(points[this.patrol]);this.constrain(this.goal);
    if (distance(this.goal,this.position)<.187 || this.modeTime>5) {
      this.patrol=(this.patrol+1)%points.length;
      this.rest=.447+.081*this.phase;this.modeTime=0;
      return;
    }
    this.moveTo(dt,this.goal,.742);
  }
  private track(p:PlayerApi):void {
    if (this.sight) {
      this.anchor.copy(p.position);
      this.anchor.y+=(p.eye.y-p.position.y)*.26;
    } else {
      this.anchor.copy(this.target);
      this.anchor.y+=1.159;
    }
    this.gaze.subVectors(this.anchor,this.eyes).normalize();
  }
  /** Eye, foreground controller and discs are not sight blockers. The
   * actual bodies of the other sentries are. A gunner should lean or
   * move out of formation instead of firing straight through a partner. */
  private crowded(a:Vec3,b:Vec3):boolean {
    for (const other of this.company.allies) {
      if (other===this||!other.alive) continue;
      const centre=other.centre(this.partner);
      if (capsuleTime(a,b,centre,centre,other.height*.5-other.radius,other.radius+.072)<=1) return true;
    }
    return false;
  }
  private sightLane():boolean {
    if (!this.ranged) return true;
    this.protectedAim=this.crowded(this.eyes,this.anchor);
    if (this.protectedAim) this.flank=Math.max(.542,this.flank);
    return !this.protectedAim;
  }
  private shooterGoal(range:number):number {
    const tune=this.tuning,post=this.spawn;
    const t=this.motion.gesture.t;
    const sniper=this.role==='sniper';
    let speed=tune.stride;
    const space=range<Math.min(5.37,tune.hold*.354);
    if (!space && !this.flank && sniper && post.perch && (this.sight || this.investigating<.627)) {
      this.goal.copy(post.perch);
      this.task='perch';speed*=.843;
    } else if (!space && !this.flank && post.cover && post.peek && (!sniper || this.sight)) {
      const low=this.cooldown>.526 && this.attacks>0 && this.sight;
      this.goal.copy(low?post.cover:post.peek);
      this.task=low?'cover':'peek';
    } else if (this.sight) {
      const around=Math.sin(t*.847+this.phase);
      const base=sniper?.947:2.336;
      this.goal.addScaledVector(this.bearing,-tune.hold);
      this.goal.addScaledVector(this.right,this.flank>0?this.side*3.146:around*base);
      if (range<tune.hold-1) speed*=.758;
      this.task=this.flank>0?'flank':space?'space':'ready';
    }
    return speed;
  }
  private approach(dt:number,player:PlayerApi,range:number):void {
    const tune=this.tuning;
    this.flank=Math.max(0,this.flank-dt);
    this.track(player);
    if (!this.sight && !this.memory && this.investigating>.428) {
      const f=Math.sin(this.investigating*1.941+this.phase)*.776;
      this.gaze.x+=this.right.x*f;
      this.gaze.z+=this.right.z*f;
      this.gaze.normalize();
    }
    this.turn(this.gaze);
    const facing=-(Math.sin(this.joints.yaw)*this.gaze.x+Math.cos(this.joints.yaw)*this.gaze.z)/
      Math.max(.01,Math.hypot(this.gaze.x,this.gaze.z));
    const elevation=player.position.y-this.position.y;
    const evade=elevation>2.583&&range<1.39;
    // K-58's captured brace extends farther than the old resting
    // clearance. Back up *before* claiming a warning if a full release
    // would start inside the minimum beam travel. Still check the live
    // line when it fires: the player can rush the frozen sight.
    const opticalRoom=this.role!=='sniper'||
      range>=SIGHT.minimum+this.candidate.reachLocal+.136;
    // A charging runner can travel a dozen metres between first tell
    // and the two fist contacts. Do not wait for a point-blank target
    // to *start* the long capture. Project only the closing component
    // onto the present lane and reject a runner already moving away.
    // This remains a committed, planted opening: no homing ring,
    // foot teleport, boosted playback rate or late change in reach.
    let surge=false;
    if(this.role==='brute'&&!this.attacks&&!this.wreck.broken) {
      this.rushRead=Math.max(0,this.rushRead-dt*(this.sight?6.42:21.41));
      if(this.sight&&range>5.12&&range<=SLAM.approachLimit&&elevation<1.537&&elevation>-.061) {
        const v=player.velocity;
        const closing=-(this.bearing.x*v.x+this.bearing.z*v.z);
        const front=SLAM.reach*SLAM.overdrive+this.candidate.contactZ-.16;
        // Preserve momentum through a brief hesitation, not after a
        // stop, lateral run or retreat. Occlusion rapidly erases it.
        this.rushRead=Math.max(closing,this.rushRead);
        const projected=front+SLAM.stepRead+limit(this.rushRead,0,14.22)*(this.candidate.contact-this.candidate.wind);
        surge=closing>1.1&&range<projected;
      }
    }
    const close=(range<tune.reach||surge) && opticalRoom && !evade && (this.ranged || elevation<2.349&&elevation>-.147);
    const awake=this.cooldown===0||surge&&this.modeTime>.41;
    if (this.sight && close && facing>(this.ranged?.857:.714) && awake &&
        this.motion.captured.canAttack&&
        this.sightLane() && this.company.reserve(this)) {
      this.surge=surge?SLAM.overdrive:1;
      this.prepare(player,range);
      return;
    }
    this.goal.copy(this.target);
    this.task=this.sight?'chase':this.known?'investigate':'scan';
    let speed=tune.stride;
    if (evade && this.sight) {
      this.goal.copy(this.position).addScaledVector(this.right,1.837*this.side);
      this.task='space';
    } else if (this.ranged) {
      speed=this.shooterGoal(range);
    } else if (this.sight) {
      if (this.role==='brute'&&range<9.94) {
        // The planted K-77's advance is his deliberate captured walk;
        // the charge cycle belongs to a long chase, never a tiny step
        // immediately before raising both gauntlets.
        const recorded=this.motion.captured.bank.get('walk').speed*this.joints.size;
        speed=Math.min(speed,recorded*1.108);
      }
      const w=this.flank>0?1.577:range>3.626?Math.min(.764,(range-3.626)*.164):
        this.occupied||this.cooldown===0?0:Math.sin(this.motion.gesture.t*2.16+this.phase)*.333;
      this.goal.addScaledVector(this.bearing,-tune.hold)
        .addScaledVector(this.right,w*this.side);
      if (range<tune.hold+.324) speed*=.478;
      if (Math.abs(w)>.331) this.task='flank';
    }
    if (!this.sight) speed*=this.view.alert?.847:.576;
    this.constrain(this.goal);
    this.moveTo(dt,this.goal,speed);
  }
  private prepare(p:PlayerApi,range:number):void {
    this.transition('windup');
    this.cancel();
    this.locked=this.fired=this.swung=this.landed=this.planted=false;
    this.arrival='none';
    this.window=this.candidate;
    this.motion.captured.begin(this.window,range);
    this.landingDue=false;
    this.fallSpeed=0;this.vaultBase=this.position.y;
    this.plantedAt=0;
    this.contact.neutral();
    this.company.fx.discharge.begin(this.slot);
    this.start.copy(this.position);
    // Use the observed horizontal bearing, not a path point clamped
    // against the arena border. A player on the lip is still targetable.
    this.heading.subVectors(p.position,this.position).setY(0).normalize();
    if (this.heading.lengthSq()<.01) this.heading.set(-Math.sin(this.joints.yaw),0,-Math.cos(this.joints.yaw));
    this.track(p);
    this.attacks++;
    this.speed=range;
    const kind=this.intent,duration=this.tuning.warn;
    this.markerPosition(this.window);
    this.warning.scale=kind==='slam'?SLAM.reach*this.surge:kind==='rush'?1.19:kind==='leap'?1.31:kind==='slash'?1.055:.427;
    this.warning.duration=this.window.contact-this.window.wind;
    this.warning.strength=this.ranged?.573:.911;
    this.warning.tint=kind==='slam'?SLAM.palette:signalRed;
    this.emitter();
    this.warning.to=kind==='slam'?undefined:this.origin;
    this.warningId=this.company.fx.emit('attackWarning',this.warning);
    if (this.ranged) {
      this.optic.duration=duration;
      this.optic.strength=kind==='laser'?1:.612;
      this.optic.tint=kind==='laser'?rose:signalRed;
      this.optic.scale=kind==='laser'?1.211:.744;
      this.project();
      this.opticId=this.company.fx.emit(kind==='laser'?'laserTelegraph':'searchBeam',this.optic);
    }
    const payload:Windup={enemyId:this.id,kind,at:this.eyes.clone(),duration};
    if (!this.ranged) {
      payload.descending=this.window.descending-this.window.wind;
      payload.touch=this.window.contact-this.window.wind;
    }
    this.company.bus.events.emit('enemy:windup',payload);
  }
  private markerPosition(w:AttackWindow):void {
    if (this.ranged) {
      this.mark.copy(this.position);
      this.mark.y+=.024;
      return;
    }
    // Translate the sampled end effector (not a hand-drawn radial
    // distance) and account for the planned scaling of extracted drive.
    const m=this.anticipated.copy(w.footprint);
    m.z+=w.advance*(w.warp(this.speed)-1);
    m.y=0;
    m.applyAxisAngle(up,Math.atan2(this.heading.x,this.heading.z));
    this.mark.copy(this.start).add(m);
    this.mark.y=(this.world.groundHeight(this.mark.x,this.mark.z,this.start.y+.431)??this.start.y)+.024;
  }
  private emitter():void {
    const socket=this.kit.spec.joints[this.kit.index[this.mount]];
    this.joints.point(this.mount,this.origin,...socket.emit!);
    if (this.ranged) this.axis.setFromMatrixColumn(this.joints.get('projector').model,1).normalize().negate();
  }
  private project():void {
    this.aim.subVectors(this.anchor,this.origin).normalize();
    // Show the exact aiming line and stop at the first actual surface.
    // A sweep is allowed to pass across the player's foreground; never
    // terminate a decal on an invisible plane just behind their head.
    const dist=Math.max(2,this.origin.distanceTo(this.anchor));
    const trace=this.world.raycast(this.origin,this.aim,Math.min(66,dist+18.13),barriers);
    this.endpoint.copy(trace.point);
    if (trace.hit) this.sightNormal.copy(trace.normal);
    else this.sightNormal.copy(this.aim).negate();
  }
  private discharge(kind:'bullet'|'laser',player:PlayerApi):void {
    const fx=this.company.fx;
    this.fired=true;
    this.project();
    // The sight stays committed to its original line. Entering the
    // shoulder clearance while it is frozen cannot create an instant
    // hit. Back out under the normal steering rules and telegraph anew.
    const distance=Math.min(this.origin.distanceTo(this.anchor),this.origin.distanceTo(player.position));
    const crowded=kind==='laser' && distance<SIGHT.minimum;
    const blocked=this.crowded(this.origin,this.anchor);
    const delta=this.delta.subVectors(this.origin,this.eyes);
    const behind=this.world.raycast(this.eyes,delta,delta.length(),barriers);
    this.launchError=Math.acos(limit(this.axis.dot(this.aim),-1,1))*180/Math.PI;
    if (behind.hit || blocked || crowded) {
      // If a moving ally entered the lane during the lock, interlock the
      // release and take a new firing position. Never fire through them.
      this.protectedAim=true;this.flank=1.126;this.side*=-1;
      if (behind.hit) fx.emit('bladeSparks',{position:behind.point,normal:behind.normal,scale:.391});
      this.cooldown=crowded?this.tuning.recover+1.044:.621;
      this.cancel();this.transition('recover');
      return;
    }
    this.releases++;
    this.company.flights.fire(this.id,kind,this.origin,this.aim,distance);
    fx.discharge.vent(this.slot,kind,this.origin,this.axis,true);
  }
  private stamp(point:Vector3):number {
    const ground=this.world.groundHeight(point.x,point.z,this.vaultBase+.384);
    if (ground===null) return Infinity;
    const above=point.y-ground;
    point.y=ground+.008;
    return above;
  }
  private strike(kind:'slash'|'leap'|'rush'|'slam',player:PlayerApi):void {
    const fx=this.company.fx,c=this.contact;
    const at=this.origin;
    if (kind==='slam') {
      this.contactHeight=this.stamp(this.wrist.copy(c.tip));
      this.otherHeight=this.stamp(this.lip.copy(c.other));
      // A moving edge of a roof, an intervening crate, or a turn can
      // leave a fist over air. Refuse to invent the second surface.
      // Keep testing during compression; the first valid pair fires.
      if (!(Math.max(Math.abs(this.contactHeight),Math.abs(this.otherHeight))<=.135)) return;
      this.shock.lerpVectors(this.wrist,this.lip,.5);
      // A fist on a shelter boundary can strike a dry stair while the
      // other throws water. Resolve and flash at the actual two pads.
      const wetA=this.world.groundWetness?.(this.wrist.x,this.wrist.z)??0;
      const wetB=this.world.groundWetness?.(this.lip.x,this.lip.z)??0;
      fx.discharge.slam(this.slot,this.wrist,this.lip,this.heading,wetA,wetB,this.surge);
      const proximity=1-ease((this.shock.distanceTo(player.position)-1.29)/8.154);
      if (player.alive&&proximity>.018) player.impulse('explosion',.377*proximity);
      this.planted=true;
      this.plantedAt=this.modeTime;
    } else {
      this.wrist.copy(c.base);
      this.arc.scale=kind==='leap'?.966:kind==='rush'?1.178:1.014;
      const w=this.window!;
      this.arc.duration=Math.max(.087,w.close-w.contact+.067);
      this.arc.strength=kind==='rush'?.753:1.077;
      this.arcId=fx.emit('slashArc',this.arc);
      fx.emit('electricArc',{position:at,to:c.base,direction:this.heading,scale:.331,duration:.076});
      if (kind==='rush' && this.shielded) {
        fx.emit('shieldHit',{position:at,normal:this.heading,direction:up,scale:.547,strength:.311});
      }
    }
    this.swung=true;this.releases++;
    this.company.bus.events.emit('enemy:strike',{enemyId:this.id,kind,dir:this.heading.clone(),
      at:(kind==='slam'?this.shock:at).clone()});
  }
  private heel(descent:number):void {
    if (this.planted) return;
    this.joints.point('ankle_L',this.wrist,0,-.108,.062);
    this.joints.point('ankle_R',this.lip,0,-.108,.062);
    this.contactHeight=this.stamp(this.wrist);
    this.otherHeight=this.stamp(this.lip);
    // Do not project a hovering foot onto an unrelated roof deep below
    // a lip. The remaining compression frames can still find support.
    if (!(Math.max(Math.abs(this.contactHeight),Math.abs(this.otherHeight))<=.135)) return;
    this.planted=true;
    this.plantedAt=this.modeTime;
    const p=this.toeContact.lerpVectors(this.wrist,this.lip,.5);
    const wet=this.world.groundWetness?.(p.x,p.z)??0;
    // This.speed stores the launch *range*. Use the actual derivative
    // at landing, not range or the last fractional tick of a clamped
    // arc. A parry has its own falling velocity and lateral knockback.
    const speed=Math.hypot(this.velocity.x,descent,this.velocity.z);
    this.company.fx.discharge.land(p,this.heading,wet,.76+Math.min(.438,this.speed*.074));
    this.company.bus.events.emit('enemy:land',{enemyId:this.id,at:p.clone(),speed,wet});
  }
  /** Expanding K-77 ground front. The marked radius, real grounded
   * release points and the visible shock have one clock. This is not
   * an auxiliary forward capsule. Hopping a front or using an upright
   * barrier to intercept the front is a valid escape. */
  private wave(p:PlayerApi):boolean {
    if (!this.planted || this.modeTime-this.plantedAt>SLAM.spread) return false;
    const floor=p.position.y-(p.state==='slide'?.5:.9);
    const height=floor-this.shock.y;
    if (height<-.215 || height>.344) return false;
    const radius=frontRadius(this.modeTime-this.plantedAt,this.surge);
    const gap=distance(this.shock,p.position);
    if (gap>radius+.296 || gap<radius-1.013) return false;
    const origin=this.scratch.copy(this.shock);origin.y+=.134;
    const ray=this.delta.subVectors(p.position,origin);
    if (this.world.raycast(origin,ray,ray.length()-.043,barriers).hit) return false;
    this.contact.point.copy(this.shock);
    this.contact.point.x=p.position.x;this.contact.point.z=p.position.z;
    this.contact.point.y+=.064;
    return true;
  }
  private resolve(p:PlayerApi,parry:boolean):void {
    this.landed=true;
    const incoming=this.delta.subVectors(p.position,this.position).normalize();
    if (incoming.lengthSq()<.078) incoming.copy(this.heading);
    if (parry) {
      const point=guardContact(p,this.contact.point,this.guard);
      this.cancel();
      if (this.intent==='slash') {
        // The simulation tests the entire hostile edge, not just the
        // tip. Transfer the impulse visually to the nearest point of
        // the foreground blade without enlarging that collision sweep.
        const fx=this.company.fx;
        this.wrist.copy(this.contact.tip);
        this.bridgeId=fx.emit('electricArc',this.bridge);
        fx.attachGuard(this.bridgeId,p,point);
      }
      this.company.bus.events.emit('player:deflect',{point:point.clone(),enemyId:this.id});
      this.deflected++;
      // A captured parry can have in-place feet. Store its physical
      // response separately: rootStep publishes measured velocity and
      // therefore cannot also retain a pending impulse for next tick.
      this.cooldown=.874;
      this.rebound.copy(incoming).setY(0);
      if(this.rebound.lengthSq()<.0001) this.rebound.copy(this.heading).setY(0);
      this.rebound.normalize().multiplyScalar(this.shielded?-5.82:-2.762);
      this.velocity.copy(this.rebound);
      this.transition('stagger');
      this.motion.captured.react('parry');
      if (this.motion.captured.act!=='fall') this.window=null;
      return;
    }
    this.company.bus.events.emit('enemy:hit',{enemyId:this.id,kind:'melee',intent:this.intent,
      at:this.contact.point.clone(),dir:incoming.clone(),damage:1});
    p.kill('melee',incoming);
  }
  private combat(p:PlayerApi):void {
    this.emitter();
    const fx=this.company.fx,kind=this.intent;
    if (this.warningId && !fx.follow(this.warningId,this.warning)) this.warningId=0;
    const player=this.motion.captured.play,w=this.window!;
    const time=player.seconds;
    if (this.mode==='windup'||this.ranged&&this.mode==='attack'&&time<w.contact-1e-8) {
      if (this.opticId) {
        const phase=(time-w.wind)/this.tuning.warn;
        this.optic.strength=(kind==='laser'?1.164:.682)*(.501+.638*ease(phase*1.62));
        this.project();fx.follow(this.opticId,this.optic);
      } else if (!this.ranged) {
        this.contact.take(this.joints,p,kind,this.shielded);
        if (kind==='slam') fx.discharge.brace(this.slot,this.contact.tip,this.contact.other,
          .123+.596*ease(this.modeTime/this.tuning.warn));
        this.contact.end(p);
      }
      return;
    }
    if (kind==='laser'||kind==='bullet') {
      if (!this.fired&&this.mode==='attack'&&player.fired('fire')) this.discharge(kind,p);
      else if (this.fired) fx.discharge.vent(this.slot,kind,this.origin,this.axis);
      return;
    }
    if (this.mode!=='attack') return;
    const u=this.modeTime/this.tuning.active;
    const c=this.contact;
    c.take(this.joints,p,kind,this.shielded);
    const smash=kind==='slam',jump=kind==='leap',rush=kind==='rush';
    const lo=w.phase(w.contact),hi=w.phase(w.close);
    const descending=w.phase(w.descending);
    const band=u+1e-8>=lo&&(u<=hi+1e-8||player.fired(smash?'settle':'close'));
    if (smash && u<lo) {
      fx.discharge.brace(this.slot,c.tip,c.other,.717+.637*ease(u/Math.max(.008,descending)));
    }
    const onset=smash?descending*.613:lo*.478;
    const trailEnd=hi+(1-hi)*.716;
    if (u>=onset&&u<trailEnd) {
      const fraction=unit((u-onset)/Math.max(.001,trailEnd-onset));
      const energy=.127+(smash?.397:rush?.612:.821)*Math.sin(Math.PI*fraction);
      const seq=this.id*1e5+this.attacks;
      fx.discharge.ribbon(this.slot,seq,c.base,c.tip,energy);
      if (smash||jump) fx.discharge.ribbon(this.slot,seq,c.start,c.other,energy,true);
    }
    if (band&&!this.swung) this.strike(kind,p);
    if (smash&&this.planted) fx.discharge.compression(this.slot,c.tip,c.base,c.other,c.start);
    if (this.arcId) {
      this.wrist.copy(c.base);
      if (!fx.follow(this.arcId,this.arc)) this.arcId=0;
    }
    if (!this.landed && p.alive) {
      // On the descent, the two articulated contacts can be turned back.
      // A registered parry exits the attack before either hand plants.
      // After that instant the expanding front is evasion-only. Testing
      // a stationary parked fist as an infinite parry target would let a
      // player hit guard late and retroactively cancel the shock.
      const armed=smash?u+1e-8>=descending&&u<lo-1e-8:band;
      if (armed && c.sweep(this.world,this.position,this.heading,p,true)) {
        this.arrival='direct';
        if (smash && c.deflected) this.interrupted++;
        this.resolve(p,c.deflected);
      } else if (smash && this.wave(p)) {
        this.arrival='front';
        this.resolve(p,false);
      }
    }
    c.end(p);
  }
  private footfall(actor:Choreography,side:Side):void {
    if (!actor.step(side)) return;
    const tread=side==='L'?actor.plants.left:actor.plants.right;
    const at=this.stepOrigin;
    this.joints.point(side==='L'?'ankle_L':'ankle_R',at,0,-.108,.062);
    const floor=this.world.groundHeight(at.x,at.z,this.vaultBase+.408);
    if (floor===null||Math.abs(at.y-floor)>.187*this.joints.size) return;
    at.y=floor+.008;
    const wet=this.world.groundWetness?.(at.x,at.z)??0;
    const speed=Math.hypot(this.velocity.x,Math.max(0,tread.lastSpeed),this.velocity.z);
    this.company.fx.wash?.footfall(at,wet,speed,this.joints.size);
    if (side==='L') this.leftSteps++;else this.rightSteps++;
    this.company.bus.events.emit('enemy:step',{enemyId:this.id,at:at.clone(),side,speed,wet,size:this.view.size});
  }
  /** Constrain one extracted delta. Failed travel is consumed now; no
   * stored catch-up step is applied after a blocker leaves the lane. */
  private rootStep(actor:Choreography,dt:number,slide:boolean,p:PlayerApi):void {
    const q=this.position;
    let dx=actor.delta.x,dz=actor.delta.z;
    if(this.mode==='stagger'&&this.rebound.lengthSq()>.00001) {
      // Exact integral of a damped impulse. Do not let the blended-out
      // charge drag the blocking arm through the player's guard.
      const rate=this.shielded?7.63:8.71;
      const left=Math.exp(-rate*dt);
      const weight=(1-left)/rate;
      const into=(dx*this.rebound.x+dz*this.rebound.z)/this.rebound.lengthSq();
      const amount=weight-Math.min(0,into);
      dx+=this.rebound.x*amount;dz+=this.rebound.z*amount;
      this.rebound.multiplyScalar(left);
    }
    const x=q.x,z=q.z;
    q.y=this.motion.gesture.floor;
    if (Math.abs(dx)+Math.abs(dz)>1e-7) {
      const to=this.advance.set(x+dx,q.y,z+dz);
      if (this.travelTo(to,p)) this.blocked=0;
      else if (slide) {
        this.blocked+=dt;
        if (Math.abs(dx)<.000001||!this.travelTo(to.set(x+dx,q.y,z),p)) {
          if (Math.abs(dz)>.000001) this.travelTo(to.set(x,q.y,z+dz),p);
        }
        if (this.blocked>.27) {this.blocked=0;this.side*=-1;this.recalibrate=0;this.flank=.831;}
      }
    }
    this.vaultBase=q.y;
    q.y+=this.motion.gesture.vault;
    this.velocity.set((q.x-x)/dt,0,(q.z-z)/dt);
    actor.record();
  }
  private cue(actor:Choreography,dt:number,p:PlayerApi):void {
    const w=this.window!;
    if (!this.locked&&this.sight&&actor.age<w.lock) {
      this.track(p);
      if (this.intent==='laser') {
        const phase=unit((actor.age-w.wind)/Math.max(.012,w.lock-w.wind));
        const radius=(1-ease(phase))*limit(this.speed*.049,.344,1.53);
        this.anchor.addScaledVector(this.right,Math.sin(phase*7.21+this.phase)*radius);
        this.anchor.y+=Math.sin(phase*4.687+.69)*radius*.391;
        this.gaze.subVectors(this.anchor,this.eyes).normalize();
      }
    }
    const goal=this.ranged?this.gaze:this.heading;
    actor.perform(dt,Math.atan2(-goal.x,-goal.z),this.tuning.turn*(this.ranged?.793:.603));
    const t=actor.age;
    this.locked=t+1e-8>=w.lock;
    if (t+1e-8>=w.recover) {
      if (this.mode!=='recover') {
        this.cancel();
        this.cooldown=Math.max(this.cooldown,this.tuning.wait+w.rest);
        this.transition('recover');
      }
      this.modeTime=t-w.recover;
    } else if (t+1e-8>=w.active) {
      if (this.mode==='windup') this.transition('attack');
      this.modeTime=t-w.active;
    } else this.modeTime=t-w.wind;
    if (t+1e-8>=w.contact&&this.opticId) {
      this.company.fx.stop(this.opticId);this.opticId=0;
    }
  }
  private capturedTick(actor:Choreography,dt:number,p:PlayerApi):void {
    this.yawGoal=this.joints.yaw;this.turnLimit=this.tuning.turn;
    if (this.mode==='patrol') {
      this.post(dt);
      this.gaze.set(-Math.sin(this.joints.yaw),-.067,-Math.cos(this.joints.yaw));
    } else if (this.mode==='approach') this.approach(dt,p,distance(this.position,p.position));
    const locomotion=this.mode==='approach'||this.mode==='patrol';
    if (locomotion) {
      this.neighbours(p);
      actor.navigate(dt,this.desired,this.yawGoal,this.turnLimit,!!this.wreck.broken,!this.view.alert);
    } else if (this.mode==='stagger') actor.recoil(dt);
    else this.cue(actor,dt,p);
    this.rootStep(actor,dt,locomotion,p);
    this.animate(dt,p);
    // Only this incoming playback head is allowed to emit. Neither a
    // blended-out walk nor rendering an in-between pose emits a step.
    this.footfall(actor,'L');this.footfall(actor,'R');
    if (this.role==='leaper'&&actor.inAction) {
      if (actor.play.fired('land')) {
        this.landingDue=true;
        this.fallSpeed=actor.verticalSpeed;
      }
      if (this.landingDue) {
        this.heel(this.fallSpeed);
        if (this.planted) this.landingDue=false;
      }
      if (actor.act==='fall'&&actor.landed) {
        actor.react('parry');this.window=null;
      }
    }
    const completed=this.mode==='recover'&&this.window&&actor.age>=this.window.end-1e-8;
    if (completed||this.mode==='stagger'&&actor.act==='recoil'&&actor.play.finished) {
      actor.finish();this.window=null;
      this.select(!!this.wreck.broken);
      this.recalibrate=0;this.transition(this.active?'approach':'patrol');
    }
    this.body.setNextKinematicTranslation(this.centre(this.scratch));
  }
  private animate(dt:number,p:PlayerApi):void {
    const g=this.motion.gesture;
    const wound=this.mode==='windup',strike=this.mode==='attack',recovery=this.mode==='recover';
    g.t+=dt;
    g.floor=this.position.y-g.vault;
    g.aimAt.copy(this.anchor);
    g.tracking=wound||strike||recovery||this.active&&this.sight;
    this.motion.animate(dt,this.world);
    if (this.bridgeId) {
      // While hit-stop releases, follow only the registry socket. A
      // fresh sweep here would advance the melee band a second time.
      this.contact.edgeTip(this.joints,this.wrist);
      if (!this.company.fx.follow(this.bridgeId,this.bridge)) this.bridgeId=0;
    }
    this.company.fx.wash?.armour(this.slot,this.joints,this.wreck.broken,this.velocity,dt);
    this.peakVelocity=Math.max(this.peakVelocity,this.velocity.length());
    this.snap=Math.max(this.snap,Math.abs(wrap(this.actualYaw-this.joints.yaw)));
    this.actualYaw=this.joints.yaw;
    if (wound||strike||(this.ranged&&recovery)) this.combat(p);
  }
  tick(dt:number,p:PlayerApi):void {
    this.wreck.step(dt);
    if (!this.alive) return;
    // Continue the committed blow and recoil while the runner falls.
    // Freezing the aggressor on the fatal contact produces a false pose.
    if (!p.alive && !this.occupied && this.mode!=='recover' && this.mode!=='stagger') return;
    if (this.watch.settle>0) {
      // The same post may have been reacquired before the coast ended.
      // Continue the transition instead of snapping to a new guard.
      this.watch.coast(dt);this.flash=this.watch.flash;
      this.body.setNextKinematicTranslation(this.centre(this.scratch));
      return;
    }
    this.joints.remember();
    this.desired.setScalar(0);
    this.flash=Math.max(0,this.flash-3.78*dt);
    this.cooldown=Math.max(0,this.cooldown-dt);
    this.modeTime+=dt;
    if (this.active) this.sense(dt,p,distance(p.position,this.position));
    this.capturedTick(this.motion.captured,dt,p);
  }
  state() {
    return {slot:this.slot,id:this.id,encounter:this.field.id,role:this.role,alive:this.view.alive,
      active:this.active,alert:this.view.alert,mode:this.mode,age:this.modeTime,position:this.position.toArray(),
      yaw:this.joints.yaw,velocity:this.velocity.toArray(),intent:this.intent,level:this.level,
      cooldown:this.cooldown,sight:this.sight,warning:this.warningId,optic:this.opticId,armour:
        this.view.size==='big'&&!this.wreck.broken,locked:this.locked,distance:this.travel,
      task:this.task,stimulus:this.stimulus,hearing:this.received,observations:this.watched,
      known:this.known,memory:this.memory,lastKnown:this.lastSeen.toArray(),replans:this.routeTries,
      searches:this.searches,turnPerStep:this.snap,obstructions:this.collisions,peakVelocity:this.peakVelocity,
      sightBlocked:this.protectedAim,mount:this.mount,axis:this.axis.toArray(),launchError:this.launchError,
      lockPoint:this.endpoint.toArray(),releases:this.releases,melee:this.ranged?null:this.contact.state(),
      planted:this.planted,groundContact:[this.contactHeight,this.otherHeight],
      interrupted:this.interrupted,contactType:this.arrival,plantedAt:this.plantedAt,surge:this.surge,
      height:this.height,attacks:this.attacks,deflections:this.deflected,emitter:this.origin.toArray(),
      target:this.anchor.toArray(),phase:this.motion.gesture.t,vault:this.motion.gesture.vault,
      steps:[this.leftSteps,this.rightSteps],capture:this.motion.captured.state(),
      core:this.joints.point('core',this.scratch,0,.016,-.044).toArray(),
      wreck:this.wreck.broken?this.wreck.state():null};
  }
  release():void {
    this.cancel();
    this.path.length=0;this.waypoint=0;
    this.body.setEnabled(false);
    this.view.alive=false;this.view.alert=false;
    this.active=this.resident=false;
    this.mode='sleep';this.wreck.reset();
  }
  dispose():void {
    this.release();
    (this.world.physicsWorld as R.World).removeRigidBody(this.body);
    this.wreck.dispose();
  }
}
