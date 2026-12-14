import type R from '@dimforge/rapier3d-compat';
import {Layer,MOVE,type Vec3,type SurfaceInfo,type WorldApi} from '../shared/contracts';
import {addTo,copy,cross,dot,down,horizontal,lengthSq,magnitude,normalize,
  plus,point,scale,set,up,zero} from './math';
import {BodyTraffic} from './traffic';

export const solids=Layer.WorldSolid|Layer.WorldThin|Layer.Breakable;
const filter=((Layer.Player<<16)|solids)>>>0;
const bodyFilter=((Layer.Player<<16)|Layer.Projectile|Layer.Trigger|Layer.EnemyBody)>>>0;
const IDENTITY={x:0,y:0,z:0,w:1};
const SKIN=.003;
const TINY=.000005;
const STEPS=6;
const half=(h:number)=>h*.5-MOVE.capsuleRadius;

/** Remove only the inward component. A surf contact turns available velocity
 * into the tangent rather than dissipating it, except head-on at the end of
 * a ramp. Normalize only after there is a well-defined tangent direction. */
export function clipVelocity(v:Vec3,normal:Vec3,carry=false):void {
  const into=dot(v,normal);
  if (into>=0) return;
  const before=lengthSq(v);
  plus(v,normal,-into);
  const after=lengthSq(v);
  if (carry && after>before*.024 && after>.0001) scale(v,Math.sqrt(before/after));
  if (Math.abs(v.x)<TINY) v.x=0;
  if (Math.abs(v.y)<TINY) v.y=0;
  if (Math.abs(v.z)<TINY) v.z=0;
}

/**
 * One visible sensor body, one swept shape and one broad phase. The sensor
 * exposes the centre and stance to game queries. All translations are
 * solved here against the same Rapier world. No second world or per-step
 * character controller is created.
 */
export class Capsule {
  readonly traffic=new BodyTraffic();
  readonly centre=point();
  readonly velocity=point();
  readonly normal=point(0,1,0);
  readonly side=point();
  readonly previous=point();
  readonly body:R.RigidBody;
  readonly collider:R.Collider;
  private readonly physics:R.World;
  private readonly high:R.Capsule;
  private readonly low:R.Capsule;
  private shape:R.Capsule;
  private readonly head=point();
  private readonly out=point();
  private readonly raised=point();
  private readonly direction=point();
  private readonly forward=point();
  private readonly corner=point();
  private readonly initial=point();
  private readonly stairOrigin=point();
  private readonly stairTravel=point();
  private readonly stairPlane=point();
  private stairSurface:SurfaceInfo|null=null;
  private stairHold=0;
  private readonly planes=Array.from({length:STEPS},()=>point());
  private hasBody=true;
  private bumps=0;
  height:number=MOVE.capsuleHeight;
  grounded=false;
  surfing=false;
  touching:SurfaceInfo|null=null;
  wall:SurfaceInfo|null=null;
  ceiling=false;
  crouched=false;
  landingSpeed=0;
  stepRise=0;
  blocked=false;
  casts=0;
  contacts=0;
  stepsUp=0;
  clearanceBlocks=0;
  clipIterations=0;

  constructor(readonly world:WorldApi) {
    const lib=world.rapier as typeof R;
    this.physics=world.physicsWorld as R.World;
    this.high=new lib.Capsule(half(MOVE.capsuleHeight),MOVE.capsuleRadius);
    this.low=new lib.Capsule(half(MOVE.crouchHeight),MOVE.capsuleRadius);
    this.shape=this.high;
    this.body=this.physics.createRigidBody(lib.RigidBodyDesc.kinematicPositionBased()
      .setCanSleep(false).lockRotations().setCcdEnabled(true));
    this.collider=this.physics.createCollider(lib.ColliderDesc
      .capsule(half(this.height),MOVE.capsuleRadius)
      .setSensor(true).setCollisionGroups(bodyFilter),this.body);
    this.place(world.playerStart.position);
  }

  get footY():number {return this.centre.y-this.height*.5;}
  get speed():number {return horizontal(this.velocity);}
  get onTread():boolean {return this.stairHold>0;}

  place(feet:Vec3,velocity:Vec3=zero):void {
    this.traffic.reset();
    this.height=MOVE.capsuleHeight;
    this.shape=this.high;
    this.crouched=false;
    this.collider.setHalfHeight(half(this.height));
    this.collider.setEnabled(true);
    set(this.centre,feet.x,feet.y+this.height*.5+SKIN,feet.z);
    copy(this.velocity,velocity);
    copy(this.normal,up);
    this.grounded=this.ceiling=this.surfing=this.blocked=false;
    this.touching=this.wall=null;
    this.landingSpeed=this.stepRise=this.stairHold=0;
    this.probe(.031);
    copy(this.previous,this.centre);
    this.sync();
  }

  enable(active:boolean):void {this.collider.setEnabled(active);}

  private sync():void {
    this.body.setTranslation(this.centre,true);
    this.body.setNextKinematicTranslation(this.centre);
  }

  /** Crouching and extension keep the feet invariant. Test the entire
   * cylindrical span before extension, not just the optical ray above it. */
  stance(crouch:boolean):void {
    if (this.crouched===crouch) return;
    const next=crouch?MOVE.crouchHeight:MOVE.capsuleHeight;
    copy(this.head,this.centre);
    this.head.y+=(next-this.height)*.5;
    if (!crouch) {
      this.casts++;
      if (this.physics.intersectionWithShape(this.head,IDENTITY,this.high,undefined,filter)||
          this.traffic.cast(this.centre,up,next-this.height,this.height)<Infinity) {
        this.clearanceBlocks++;
        return;
      }
    }
    this.crouched=crouch;
    this.shape=crouch?this.low:this.high;
    this.height=next;
    copy(this.centre,this.head);
    this.collider.setHalfHeight(half(this.height));
  }

  private cast(p:Vec3,d:Vec3,duration:number):R.ColliderShapeCastHit|null {
    this.casts++;
    // The shape has a real skin in world units, independent of speed. A
    // hairline separation is enough to avoid coplanar contacts at t=0.
    return this.physics.castShape(p,IDENTITY,d,this.shape,0,duration,false,undefined,filter);
  }

  private isBank(n:Vec3,s:SurfaceInfo|null):boolean {
    return n.y>.124 && n.y<MOVE.walkableNormalY && s?.kind==='surfRamp';
  }

  /** Re-evaluate support after every displacement. A downward probe is never
   * allowed to turn the last few centimetres of an ascending jump into land. */
  private probe(depth:number):void {
    const hit=this.cast(this.centre,down,depth+SKIN);
    if (!hit) return;
    const n=hit.normal1;
    const surface=this.world.surfaceOf(hit.collider.handle);
    const ramp=this.isBank(n,surface);
    if (!ramp && n.y<MOVE.walkableNormalY) return;
    // A run off a convex edge must not get pulled back to the ledge.
    if (dot(this.velocity,n)>.49 && this.velocity.y>.1) return;
    if (this.velocity.y>1.25 && !ramp && n.y>.991) return;
    if (this.velocity.y>1.25 && ramp && dot(this.velocity,n)>1.) return;
    const stop=SKIN/Math.max(n.y,.25);
    const drop=hit.time_of_impact-stop;
    if (drop>0) this.centre.y-=drop;
    this.grounded=!ramp;
    this.surfing=ramp;
    this.touching=surface;
    copy(this.normal,n);
    if (dot(this.velocity,n)<0) {
      if (!ramp) this.landingSpeed=Math.max(this.landingSpeed,-this.velocity.y);
      clipVelocity(this.velocity,n,ramp);
    }
  }

  /** A stair candidate has three independent witnesses: upward clearance,
   * clear swept shoulder passage, and walkable support at the far end.
   * A narrow rail or the underside of a shutter cannot satisfy all three. */
  private tryStep(v:Vec3,remaining:number):boolean {
    const needed=horizontal(v)*remaining;
    if (needed<TINY) return false;
    const lift=MOVE.stepUp+SKIN*1.5;
    const roof=this.cast(this.centre,up,lift);
    if (roof&&roof.time_of_impact<lift-SKIN) return false;
    addTo(this.raised,this.centre,up,lift);
    set(this.forward,v.x,0,v.z);
    normalize(this.forward);
    const reach=needed+MOVE.capsuleRadius+SKIN*4;
    const blocker=this.cast(this.raised,this.forward,reach);
    if (blocker&&blocker.time_of_impact<needed+SKIN) return false;
    if (this.traffic.cast(this.raised,this.forward,needed+SKIN,this.height)<Infinity) return false;
    addTo(this.out,this.raised,this.forward,Math.min(reach,blocker?blocker.time_of_impact-SKIN:reach));
    const support=this.cast(this.out,down,lift+SKIN*2);
    if (!support||support.normal1.y<MOVE.walkableNormalY) return false;
    const surface=this.world.surfaceOf(support.collider.handle);
    if (surface?.kind==='rail'||surface?.wallRunnable) return false;
    const required=lift-support.time_of_impact+SKIN;
    if (required<.001||required>MOVE.stepUp+.0003) return false;
    const rise=Math.min(MOVE.stepUp,required);
    addTo(this.out,this.centre,this.forward,needed);
    this.out.y+=rise;
    this.casts++;
    if (this.physics.intersectionWithShape(this.out,IDENTITY,this.shape,undefined,filter)) return false;
    copy(this.centre,this.out);
    this.stepRise=rise;
    this.stepsUp++;
    this.grounded=true;
    this.surfing=false;
    this.touching=surface;
    copy(this.normal,support.normal1);
    // The round sole meets the riser one radius ahead of the body.
    // Preserve that proven tread while our centre crosses the edge;
    // resampling the rounded corner as a slope would kick us upwards.
    copy(this.stairOrigin,this.centre);
    copy(this.stairTravel,this.forward);
    copy(this.stairPlane,this.normal);
    this.stairSurface=surface;
    this.stairHold=.123;
    v.y=0;
    return true;
  }

  private bridgeStep(dt:number,canStep:boolean):boolean {
    if (this.stairHold<=0) return false;
    this.stairHold=Math.max(0,this.stairHold-dt);
    const x=this.centre.x-this.stairOrigin.x,z=this.centre.z-this.stairOrigin.z;
    const travelled=x*this.stairTravel.x+z*this.stairTravel.z;
    const sideways=x*this.stairTravel.z-z*this.stairTravel.x;
    if (!canStep || travelled<-.002 || travelled>=MOVE.capsuleRadius+.021 ||
        Math.abs(sideways)>.171 || this.stairHold===0 || this.blocked || this.velocity.y>.5) {
      this.stairHold=0;
      return false;
    }
    this.grounded=true;
    this.surfing=false;
    this.touching=this.stairSurface;
    copy(this.normal,this.stairPlane);
    return true;
  }

  /** Accumulate planes at corners. Sequential one-plane projection alone
   * can return velocity into an earlier plane and oscillate indefinitely. */
  private constrain(v:Vec3,n:Vec3,carry:boolean):void {
    clipVelocity(v,n,carry);
    for (let i=0;i<this.bumps;i++) {
      const old=this.planes[i];
      if (dot(old,n)>.9999) return;
      if (dot(v,old)>=-.0001) continue;
      cross(this.corner,n,old);
      if (lengthSq(this.corner)<1e-8) {
        copy(v,zero);
        return;
      }
      normalize(this.corner);
      const along=dot(this.initial,this.corner);
      scale(copy(v,this.corner),along);
      for (let j=0;j<this.bumps;j++) if (dot(v,this.planes[j])<-.0001) {
        copy(v,zero);
        return;
      }
    }
    if (this.bumps<STEPS) copy(this.planes[this.bumps++],n);
  }

  /** Swept displacement with continuous time of impact. Travel never
   * depends on render cadence; even a dash crossing a thin sign checks
   * the complete interval. Physical velocity is separate from a temporary
   * impulse so a lunge cannot permanently accelerate the runner. */
  move(dt:number,added:Vec3=zero,canStep=true,snap=true):void {
    const grounded=this.grounded,riding=this.surfing;
    copy(this.previous,this.centre);
    this.wall=null;
    this.touching=null;
    this.grounded=this.surfing=this.ceiling=this.blocked=false;
    this.landingSpeed=this.stepRise=this.bumps=0;
    const v=addTo(this.direction,this.velocity,added,1);
    copy(this.initial,v);
    let remaining=dt;
    for (let bump=0;bump<STEPS&&remaining>TINY;bump++) {
      this.clipIterations++;
      const speed=magnitude(v);
      if (speed<.00001) break;
      const hit=this.cast(this.centre,v,remaining);
      const contact=this.traffic.cast(this.centre,v,remaining,this.height);
      if (contact<(hit?.time_of_impact??Infinity)) {
        // Dynamic bodies can be glanced off but never used as a stair,
        // wall-run board or fresh air charge. Keep both the player's
        // velocity and this tick's temporary displacement tangent. Any
        // remaining travel is swept again against streets AND actors.
        const n=this.traffic.normal;
        const fraction=Math.max(0,contact-SKIN/Math.max(.01,-dot(v,n)));
        plus(this.centre,v,fraction);
        remaining-=fraction;
        this.traffic.hit();
        this.blocked=true;
        this.constrain(v,n,false);
        clipVelocity(this.velocity,n);
        continue;
      }
      if (!hit) {
        plus(this.centre,v,remaining);
        break;
      }
      const n=hit.normal1;
      const into=dot(v,n);
      const travel=Math.max(0,Math.min(remaining,hit.time_of_impact));
      if (into>-.00004) {
        // Grazing contact from a seam: try a skin-sized nudge before any
        // further travel, never tunnel through the next object in line.
        const tiny=Math.min(remaining,Math.max(travel,SKIN/speed));
        plus(this.centre,v,tiny);
        plus(this.centre,n,SKIN*.16);
        remaining-=tiny;
        continue;
      }
      this.contacts++;
      const surface=this.world.surfaceOf(hit.collider.handle);
      const bank=this.isBank(n,surface);
      const contactTime=Math.max(0,travel-SKIN/Math.max(.01,-into));
      if (contactTime>0) plus(this.centre,v,contactTime);
      remaining-=contactTime;
      if (grounded && canStep && n.y<.7 && n.y>-.1 && !bank&&!surface?.wallRunnable &&
          this.tryStep(v,remaining)) {
        this.velocity.y=0;
        break;
      }
      if (n.y>=MOVE.walkableNormalY||bank) {
        if (!bank) this.landingSpeed=Math.max(this.landingSpeed,-this.velocity.y);
        this.touching=surface;
        copy(this.normal,n);
      } else if (n.y<-.5) this.ceiling=true;
      else {
        this.blocked=true;
        if (surface?.wallRunnable && Math.abs(n.y)<.065) {
          this.wall=surface;
          copy(this.side,n);
        }
      }
      if (hit.time_of_impact<TINY) plus(this.centre,n,SKIN*.24);
      this.constrain(v,n,bank);
      clipVelocity(this.velocity,n,bank);
    }
    if (!this.stepRise&&!this.bridgeStep(dt,canStep)) this.probe(!snap?.006:grounded?.24:riding?.128:.018);
    if (this.grounded&&this.normal.y>.99965&&Math.abs(this.velocity.y)<.17) this.velocity.y=0;
    if (!this.grounded&&!this.surfing) {
      this.touching=null;
      copy(this.normal,up);
    }
    this.sync();
  }

  /** The board may be carried by an adjacent patch; its metadata rather
   * than a raw collider handle decides whether it is runnable. */
  findWall(towards:Vec3,distance:number):SurfaceInfo|null {
    const r=this.world.raycast(this.centre,towards,MOVE.capsuleRadius+distance,solids);
    if (!r.hit||!r.surface?.wallRunnable||Math.abs(r.normal.y)>.061) return null;
    this.wall=r.surface;
    copy(this.side,r.normal);
    return r.surface;
  }

  dispose():void {
    if (!this.hasBody) return;
    this.hasBody=false;
    this.physics.removeRigidBody(this.body);
  }
}
