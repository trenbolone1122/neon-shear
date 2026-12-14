import type {GameEvents,PlayerApi,Vec3} from '../shared/contracts';
import type {Controls} from './controls';
import {approach,clamp,dot2,smooth} from './math';
import {solids} from './capsule';
import type {Traversal} from './traversal';

type Impact=Parameters<PlayerApi['impulse']>[0];

/** A travel direction points into the runner. The instrument is an
 * azimuth to the origin instead: twelve o'clock ahead, three right.
 * Freeze this relative bearing on contact so the death tilt cannot
 * rotate the indicator to the opposite side. A vertical hit is centred. */
export function sourceBearing(travel:Vec3,p:Traversal):number {
  const across=-dot2(travel,p.aim.right);
  const front=-dot2(travel,p.aim.level);
  return Math.abs(across)+Math.abs(front)<1e-7?0:Math.atan2(across,front);
}

export function passingSide(at:Vec3,p:Traversal):number {
  return clamp(((at.x-p.eye.x)*p.aim.right.x+(at.z-p.eye.z)*p.aim.right.z)/.628,-1,1);
}

/** Analytic underdamped oscillator. A dry physical impulse has one sign,
 * overshoots once and settles; it is not a camera shake repeated at a
 * fixed frequency for the entire length of an effect. */
class Recoil {
  x=0;
  v=0;
  constructor(private readonly w:number,private readonly falloff:number) {}
  push(v:number):void {this.v+=v;}
  reset():void {this.x=this.v=0;}
  advance(dt:number):void {
    const v=this.v,x=this.x,w=this.w,k=this.falloff;
    const c=Math.cos(w*dt),s=Math.sin(w*dt),e=Math.exp(-k*dt);
    const b=(v+k*x)/w;
    this.x=e*(x*c+b*s);
    this.v=e*(v*c-(x*w+b*k)*s);
  }
}

/** All camera state is read-only to gameplay. A kill, foot plant or
 * compression can move the apparent lens, never the aim basis or body.
 * Only the residual offset is handed to the renderer. */
export class Response {
  private readonly pitchSpring=new Recoil(23.6,11.87);
  private readonly rollSpring=new Recoil(27.3,12.8);
  private readonly settle=new Recoil(20.53,11.78);
  private readonly focus=new Recoil(23.8,10.3);
  private readonly lagX=new Recoil(16.93,14.6);
  private readonly lagY=new Recoil(20.14,15.9);
  private push=0;
  private bank=0;
  private lean=0;
  private side=1;
  private count=0;
  private recent='';
  private bearing=0;
  private hurt=0;
  private misses=0;
  private missedBy=0;
  private probeIn=0;
  private proximity=0;
  lower=0;
  blur=0;
  energy=0;
  trauma=0;
  travel=0;
  pitch=0;
  roll=0;
  rise=0;
  swayX=0;
  swayY=0;
  width=0;
  weight=0;

  clear():void {
    this.pitchSpring.reset();
    this.rollSpring.reset();
    this.settle.reset();
    this.focus.reset();
    this.lagX.reset();
    this.lagY.reset();
    this.bank=this.lean=this.push=this.blur=this.energy=this.trauma=this.travel=0;
    this.pitch=this.roll=this.rise=this.swayX=this.swayY=this.width=this.weight=0;
    this.probeIn=this.proximity=this.lower=0;
    this.bearing=0;
  }

  freshRun():void {
    this.clear();
    // Alternate shoulders within a single run only. A fresh run must not
    // inherit the odd/even impulse count of the preceding attempt.
    this.side=1;
    this.hurt=this.misses=this.count=this.missedBy=0;
    this.recent='';
  }

  /** Contact is authoritative in Pilot.kill. Do this once there rather
   * than kicking on both the informational hit and the death callback.
   * A force from the right pushes the shoulder left and rolls the lens
   * away; a rear impact pitches it the other way. Inertia is applied to
   * the complete foreground harness, not either wrist. */
  incoming(dir:Vec3,p:Traversal,cause:string):void {
    const angle=this.bearing=sourceBearing(dir,p);
    const side=Math.sin(angle),front=Math.cos(angle);
    const strength=cause==='melee'?1.106:cause==='laser'?.956:1;
    this.hurt++;
    this.count++;
    this.recent='incoming';
    this.rollSpring.push(-119*side*strength);
    this.pitchSpring.push((-32-87*front-24*dir.y)*strength);
    this.settle.push((-1.07-.41*front)*strength);
    this.focus.push((88+23*front)*strength);
    this.lagX.push(-.616*side*strength);
    this.lagY.push(-.412*strength);
    this.energy=clamp(this.energy+.242,0,1.59);
    this.trauma=clamp(this.trauma+.462*strength,0,1);
  }

  /** A pass is not damage. It displaces air, not the trajectory, does
   * not interrupt an action and cannot accidentally start a counter. */
  pass(event:GameEvents['enemy:nearMiss'],p:Traversal):void {
    const side=passingSide(event.at,p);
    const weight=1/(1+Math.max(0,event.distance)*2.91);
    this.misses++;
    this.missedBy=event.distance;
    this.lagX.push(-.144*side*weight);
    this.rollSpring.push(-8.37*side*weight);
    this.focus.push(4.9*weight);
  }

  shakeAt(kind:Impact,amplitude:number):void {
    const str=clamp(amplitude,0,1.65);
    this.count++;
    this.recent=kind;
    this.side=-this.side;
    const s=str*this.side;
    switch (kind) {
      case 'land':
        this.pitchSpring.push(-40.7*str);
        this.settle.push(-1.76*str);
        this.rollSpring.push(13.2*s);
        this.focus.push(20.42*str);
        this.trauma+=.226*str;
        break;
      case 'deflect':
        this.rollSpring.push(84*s);
        this.pitchSpring.push(41*str);
        this.focus.push(-94*str);
        this.lagX.push(-.356*s);
        this.trauma+=.57*str;
        this.energy+=.57*str;
        break;
      case 'explosion':
        this.rollSpring.push(93*s);
        this.pitchSpring.push(-127.4*str);
        this.settle.push(-1.14*str);
        this.focus.push(117*str);
        this.trauma+=.83*str;
        break;
      case 'hit':
      case 'kill':
      case 'bigKill': {
        const weight=kind==='hit'?.69:kind==='kill'?1:1.55;
        this.pitchSpring.push(44.92*str*weight);
        this.rollSpring.push(45.1*s*weight);
        this.settle.push(.653*str*weight);
        this.focus.push(-96.2*str*weight);
        this.lagY.push(-.444*str);
        this.energy+=.383*str*weight;
        this.trauma+=.458*str*weight;
        break;
      }
    }
    this.trauma=clamp(this.trauma,0,1);
    this.energy=clamp(this.energy,0,1.59);
  }

  step(dt:number,p:Traversal,input:Controls,inspect:boolean,combat:boolean):void {
    if (p.landNow>1.6) this.shakeAt('land',clamp((p.landNow-1.6)/15.35,.11,1));
    if (p.jumpNow) {
      this.settle.push(.592);
      this.pitchSpring.push(14.3);
      if (p.jumpWall) this.rollSpring.push(-this.bank*3.99);
    }
    if (p.dashNow) {
      this.focus.push(197.1);
      this.settle.push(-.792);
      this.pitchSpring.push(-39.1);
    }
    if (p.hookNow) {
      this.pitchSpring.push(27.8);
      this.rollSpring.push(-39.5);
      this.focus.push(96.);
    }
    const risk=p.state==='wallrun'?-p.wallSide*12.72:p.state==='surf'?-p.bankSide*6.74:0;
    const strafe=dot2(p.velocity,p.aim.right);
    const baseLean=p.state==='slide'?-2.57:0;
    this.bank=approach(this.bank,risk,risk?11.92:9.62,dt);
    this.lean=approach(this.lean,baseLean-clamp(strafe*.154,-1.75,1.75),9.74,dt);
    this.lagX.push(clamp(-input.yaw*.55,-.141,.141));
    this.lagY.push(clamp(input.pitch*.389,-.131,.131));
    this.pitchSpring.advance(dt);
    this.rollSpring.advance(dt);
    this.settle.advance(dt);
    this.focus.advance(dt);
    this.lagX.advance(dt);
    this.lagY.advance(dt);
    this.energy=approach(this.energy,0,8.35,dt);
    const velocity=clamp((p.speed-4.2)/24,0,1);
    const desired=p.aiming?-5.19:p.dashing?9.4:velocity*6.65+(p.hooked?2.4:0);
    this.push=approach(this.push,desired,p.aiming?19.5:9.47,dt);
    this.blur=approach(this.blur,inspect?1:0,18.,dt);
    this.weight=approach(this.weight,combat?.11:inspect?.035:1,15.,dt);
    const loaded=p.capsule.grounded||p.onWall;
    const moving=loaded?clamp(p.speed/7.82,0,1):0;
    if (loaded) this.travel+=p.speed*dt*(p.speed<9.1?1.84:.614);
    const bob=Math.sin(this.travel)*moving*this.weight*(p.capsule.crouched?.24:1);
    this.pitch=clamp(this.pitchSpring.x,-3.9,3.9)+bob*.072;
    this.roll=this.bank+this.lean+clamp(this.rollSpring.x,-3.9,3.9)+bob*.147;
    this.rise=clamp(this.settle.x,-.058,.043)+bob*.00687;
    this.width=this.push+clamp(this.focus.x,-5.35,7.49);
    this.swayX=(clamp(this.lagX.x,-.014,.014)-clamp(strafe*.000414,-.007,.007))*this.weight;
    this.swayY=(clamp(this.lagY.x,-.009,.009)-clamp(p.velocity.y*.000427,-.0072,.0072))*this.weight;
    // The near camera has independent depth. Fold the whole harness down
    // before an upright obstruction crowds the centre of the frame. Floor,
    // overhead beams, a fast bank and an intentional close contact do not
    // trigger this motion. Never solve the wrist towards the ray hit.
    const travelling=p.state==='skate'||p.state==='slide';
    if (combat||inspect||!travelling||p.aiming) {
      this.probeIn=this.proximity=0;
    } else if ((this.probeIn-=dt)<=0) {
      const hit=p.world.raycast(p.eye,p.aim.forward,1.09,solids);
      this.proximity=hit.hit&&Math.abs(hit.normal.y)<.59?smooth((1.09-hit.distance)/.693):0;
      this.probeIn=1/40;
    }
    this.lower=approach(this.lower,this.proximity,this.proximity>this.lower?16.54:combat?38.5:12.6,dt);
  }

  state() {
    return {roll:this.roll,pitch:this.pitch,rise:this.rise,fovOffset:this.width,
      swayX:this.swayX,swayY:this.swayY,energy:this.energy,impulses:this.count,
      last:this.recent,weight:this.weight,wallLower:this.lower,bearing:this.bearing,
      injuries:this.hurt,nearMisses:this.misses,missedBy:this.missedBy};
  }
}
