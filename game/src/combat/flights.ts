import { Vector3 } from 'three/webgpu';
import { MOVE,type GameEvents,type PlayerApi,type Vec3,type WorldApi } from '../shared/contracts';
import { barriers,capsuleTime,ClosestPass,guardContact } from './contact';
import { pulseSpeed } from './front';
import { cyan,rose,signalRed } from '../vfx/particles';
import type { Effects } from '../vfx';
import type { Context } from '../enemies/data';

const v=()=>new Vector3();
const pool=32;
const returningLight=cyan;
export type Pulse='bullet'|'laser';
export interface Returns {
  centre(id:number,out:Vector3):boolean;
  reflected(a:Vector3,b:Vector3,serial:number,power:number):boolean;
}
interface FlightHost {
  world:WorldApi;
  fx:Effects;
  bus:Pick<Context,'events'>;
  targets:Returns;
}

/** Independent light pulses move through world space. A visible line is
 * not a hit test. Trail length is in metres and is independent of frame
 * cadence. A reflected pulse turns cyan, can strike another machine on
 * the return trip, and cannot subsequently hit the runner. */
class PulseSlot {
  readonly origin=v();
  readonly previous=v();
  readonly p=v();
  readonly velocity=v();
  readonly next=v();
  readonly target=v();
  readonly dir=v();
  readonly tail=v();
  readonly pass=new ClosestPass();
  readonly incidence=v();
  readonly along=v();
  readonly path={position:this.tail,direction:this.dir,to:this.p,scale:1,strength:1,duration:1,tint:signalRed};
  age=0;range=0;speed=0;span=0;active=false;returned=false;source=-1;
  kind:Pulse='bullet';
  serial=0;ticket=0;whistled=false;
  constructor(readonly host:FlightHost) {}
  launch(source:number,kind:Pulse,start:Vec3,direction:Vec3,serial:number,range:number):void {
    this.active=true;this.source=source;this.kind=kind;this.serial=serial;
    this.age=this.range=0;this.returned=this.whistled=false;
    const fast=kind==='laser';
    this.speed=fast?pulseSpeed(range):23.6;
    // Time-calibrated streak: at arm's length it should read as a
    // distinct moving head, not a solid bar from the lens to the eye.
    this.span=fast?Math.min(4.468,Math.max(.351,this.speed*.064)):1.513;
    this.origin.copy(start);this.p.copy(start);this.previous.copy(start);
    this.dir.copy(direction).normalize();
    this.velocity.copy(this.dir).multiplyScalar(this.speed);
    this.path.tint=fast?rose:signalRed;
    this.path.scale=fast?1.673:1.273;
    this.path.strength=fast?1.492:1.238;
    this.path.duration=3.61;
    this.tail.copy(this.p).addScaledVector(this.dir,-.03);
    this.ticket=this.host.fx.emit('bulletTracer',this.path);
  }
  clear():void {
    if (this.ticket) this.host.fx.stop(this.ticket);
    this.ticket=0;this.active=false;
  }
  tick(dt:number,player:PlayerApi,last:Vec3):number {
    const {fx,world,targets,bus}=this.host;
    this.age+=dt;
    if (this.age>3.54 || this.range>76) {this.clear();return 0;}
    this.previous.copy(this.p);
    const length=this.speed*dt;
    this.next.copy(this.p).addScaledVector(this.velocity,dt);
    // Copy ray data before any callback can consume the ring of results.
    const wall=world.raycast(this.p,this.dir,length,barriers);
    const blocked=wall.hit;
    if (blocked) {
      this.next.copy(wall.point);
      this.target.copy(wall.normal);
    }
    if (this.returned) {
      if (targets.reflected(this.p,this.next,this.serial,this.speed)) {
        this.clear();
        return 3;
      }
    } else if (player.alive) {
      const low=player.state==='slide'||player.eye.y-player.position.y<.584;
      const center=player.position;
      const stride=low?.154:.551;
      const parry=player.deflecting && this.dir.dot(player.forward)<-.099;
      const t=capsuleTime(this.p,this.next,last,center,stride,parry?.812:.412);
      if (t<=1 && (!blocked||t<.999)) {
        this.p.lerp(this.next,t);
        if (parry) {
          this.returned=true;
          guardContact(player,this.p,this.p);
          if (targets.centre(this.source,this.target)) this.dir.subVectors(this.target,this.p).normalize();
          else this.dir.copy(player.forward).normalize();
          this.speed=Math.max(this.speed,54.61);
          this.velocity.copy(this.dir).multiplyScalar(this.speed);
          this.path.tint=returningLight;
          this.range=0;this.age=0;
          this.tail.copy(this.p).addScaledVector(this.dir,-.244);
          fx.stop(this.ticket);
          this.ticket=fx.emit('bulletTracer',this.path);
          const payload:GameEvents['player:deflect']={point:this.p.clone(),enemyId:this.source};
          bus.events.emit('player:deflect',payload);
          return 1;
        }
        bus.events.emit('enemy:hit',{enemyId:this.source,kind:this.kind,intent:this.kind,
          at:this.p.clone(),dir:this.dir.clone(),damage:1});
        player.kill(this.kind==='laser'?'laser':'projectile',this.dir);
        this.clear();
        return 2;
      }
      if (!this.whistled) {
        this.pass.test(this.p,this.next,last,center,stride);
        const t=this.pass.at,miss=this.pass.distance-MOVE.capsuleRadius;
        if (t>=0 && t<1 && miss>.061 && miss<1.943) {
          this.whistled=true;
          const at=this.incidence.lerpVectors(this.p,this.next,t);
          bus.events.emit('enemy:nearMiss',{enemyId:this.source,kind:this.kind,at:at.clone(),
            dir:this.dir.clone(),distance:miss});
        }
      }
    }
    this.p.copy(this.next);
    this.range+=length;
    if (blocked) {
      const surface=wall.surface;
      const material=surface?.material??'metal';
      const wet=surface?.kind==='water'?1:this.target.y>.351?
        Math.max(0,Math.min(1,world.groundWetness?.(this.p.x,this.p.z)??0)):0;
      if (this.target.lengthSq()<.01) this.target.copy(this.dir).negate();
      this.along.crossVectors(this.dir,this.target);
      if (this.along.lengthSq()<1e-8) {
        if (Math.abs(this.target.y)<.91) this.along.set(-this.target.z,0,this.target.x);
        else this.along.set(this.target.y,-this.target.x,0);
      }
      this.along.normalize();
      // Let the district own the swap, fragments, world:break event and
      // disabled collider. Do not leave a scorch hanging in empty space.
      const destroyed=!!surface && surface.kind==='breakable' && world.breakProp(surface.ownerId,
        {attack:this.kind,swingId:-this.serial,speed:this.speed,point:this.p.clone(),from:this.dir.clone(),
          planeNormal:this.target.clone(),edgeDir:this.along.clone()});
      fx.discharge.impact(this.p,this.target,this.dir,material,wet,this.kind,destroyed);
      bus.events.emit('enemy:impact',{enemyId:this.source,kind:this.kind,at:this.p.clone(),
        normal:this.target.clone(),material,wet});
      this.clear();
      return 4;
    }
    this.tail.copy(this.p).addScaledVector(this.dir,-Math.min(this.span,this.range));
    if (this.ticket) fx.follow(this.ticket,this.path);
    return 0;
  }
}

export class Flights {
  private readonly bank:PulseSlot[];
  private readonly previous=v();
  private synced=false;
  private serial=0;
  active=0;peak=0;fired=0;dropped=0;parried=0;landed=0;kills=0;walls=0;
  constructor(readonly host:FlightHost) {
    this.bank=Array.from({length:pool},()=>new PulseSlot(host));
  }
  fire(source:number,kind:Pulse,from:Vec3,direction:Vec3,range:number):void {
    for (const shot of this.bank) {
      if (shot.active) continue;
      shot.launch(source,kind,from,direction,++this.serial,range);
      this.active++;this.fired++;this.peak=Math.max(this.peak,this.active);
      this.host.fx.emit('muzzleFlash',{position:from,direction,scale:kind==='laser'?1.438:.871});
      this.host.bus.events.emit('enemy:fire',{enemyId:source,from:shot.p.clone(),dir:shot.dir.clone(),kind});
      return;
    }
    this.dropped++;
  }
  update(dt:number,p:PlayerApi):void {
    if (!p.alive) {this.clear();return;}
    if (!this.synced || this.previous.distanceToSquared(p.position)>9) this.previous.copy(p.position);
    this.synced=true;
    for (const shot of this.bank) {
      if (!shot.active) continue;
      const outcome=shot.tick(dt,p,this.previous);
      if (!shot.active) this.active--;
      if (outcome===1) this.parried++;
      else if (outcome===2) {this.kills++;break;}
      else if (outcome===3) this.landed++;
      else if (outcome===4) this.walls++;
    }
    this.previous.copy(p.position);
  }
  clear(all=false):void {
    this.synced=false;
    for (const shot of this.bank) if (shot.active) shot.clear();
    this.active=0;
    if (all) this.serial=this.peak=this.fired=this.dropped=this.parried=this.landed=this.kills=this.walls=0;
  }
  state() {
    return {capacity:pool,active:this.active,highWater:this.peak,fired:this.fired,dropped:this.dropped,
      parries:this.parried,returned:this.landed,fatal:this.kills,stopped:this.walls,
      live:this.bank.filter(s=>s.active).map(s=>({source:s.source,kind:s.kind,at:s.p.toArray(),
        step:s.velocity.toArray(),returned:s.returned,age:s.age,metres:s.range}))};
  }
}
