import { Vector3 } from 'three/webgpu';
import type { Rng } from 'kiln-engine';
import type { AmbientEmitterSpot,PlayerApi,Vec3,VfxName,WorldApi } from '../shared/contracts';
import type { Stage } from '../enemies/data';
import type { Joints } from '../enemies/joints';
import type { Solid } from '../world/blueprint';
import type { RainState } from '../lighting/weather';
import type { ScreenSignal } from '../post/signal';
import type { Receiver } from './ambient';
import { Receivers,type ReceiverBand } from './receivers';
import { filmFor } from './wet-metal';
import { up,across,blueWhite,cold,type Spray } from './particles';
import { Brush } from './brushes';
import type { Sheets } from './sheets';

export interface FrontSample {
  base:Vec3;
  tip:Vec3;
  sequence:number;
  inspect?:boolean;
  clip?:string;
  time?:number;
  dt?:number;
}
const V=()=>new Vector3();
const tau=Math.PI*2;
const sat=(x:number)=>Math.max(0,Math.min(1,x));
const smooth=(x:number)=>{const u=sat(x);return u*u*(3-2*u);};
const dropColor=new Vector3(.267,.534,.711);
const neutral=new Vector3(.409,.618,.822);
const down=V().set(0,-1,0);
const offset=.0037;
const segments=13;
const sines=Float32Array.from({length:segments+1},(_,i)=>Math.sin(i/segments*tau));
const cosines=Float32Array.from({length:segments+1},(_,i)=>Math.cos(i/segments*tau));
const folds=Float32Array.from({length:segments+1},(_,i)=>.51+.316*Math.sin(i*4*tau/segments));
const tone:Record<ReceiverBand,number>={prop:.83,pavement:1,rail:.714,ledge:.887};

class Splash {
  readonly p=V();
  readonly n=V();
  readonly color=V();
  readonly u=V();
  readonly v=V();
  readonly drops=new Float32Array(6*5);
  surface:Solid|null=null;
  family:ReceiverBand='pavement';
  wet=0;radius=0;age=0;ttl=0;seed=0;reach=0;duty=0;
  shards=0;energy=0;mist=false;
}

/** An articulated drip leaves the actor, so it retains tangent velocity
 * rather than continuing to rigidly follow the wrist. It either lands
 * on the next upper surface or leaves the bank over a genuine gap. */
class Bead {
  readonly p=V();
  readonly prev=V();
  readonly v=V();
  readonly color=V();
  floor=0;
  age=0;
  ttl=0;
  power=0;
  size=0;
  seed=0;
}

/** The district draws the falling rain and the normal-map ripple field.
 * Here we draw only the impact volume, isolated physically ejected beads,
 * and small near-surface mist. Mesh, shader, sorting and fog come from
 * the existing light/solid sheets; this costs zero extra draw passes.
 *
 * One seeded simulation owns the visible annulus around the player,
 * not one emitter per square metre of city or one physics actor per drop.
 * A locked camera can still see the pattern move. No already-born wet
 * form changes position or alpha simply because the player approached. */
export class Wash implements Receiver {
  readonly atlas:Receivers;
  readonly splashes=Array.from({length:224},()=>new Splash());
  readonly beads=Array.from({length:208},()=>new Bead());
  readonly film:ReturnType<typeof filmFor>;
  readonly receivers:Record<ReceiverBand,number>={pavement:0,prop:0,rail:0,ledge:0};
  readonly exposure=new Float32Array(12);
  readonly burden=new Float32Array(12);
  readonly sinks=new Uint32Array(12);
  readonly lamps=new Uint32Array(12);
  private readonly eye=V();
  private readonly focus=V();
  private readonly tip=V();
  private readonly grip=V();
  private readonly slope=V();
  private readonly point=V();
  private readonly move=V();
  private readonly bias=V();
  private readonly inherited=V();
  private readonly velocity=V();
  private readonly q=V();
  private readonly a=V();
  private readonly b=V();
  private readonly c=V();
  private readonly d=V();
  private readonly hue=V();
  private readonly axis=V();
  private readonly tangent=V();
  private readonly gleam=V();
  private readonly prism=V();
  private readonly palette=Array.from({length:32},V);
  private readonly sampleAt=Array.from({length:32},V);
  private readonly when=new Float32Array(32);
  private charge=0;
  private rainTime=0;
  private surfaceClock=0;
  private synchronized=0;
  private unsynced=0;
  private unavailable=0;
  private id=0;
  private thrown=0;
  private skim=0;
  private glint=0;
  private front=false;
  private shine=false;
  private downSign=1;
  private cooldown=0;
  private sheet=0;
  private windup=0;
  private epoch=0;
  private handSample=0;
  private handCharge=0;
  private bladeCharge=0;
  private pressure=0;
  private visorCharge=0;
  private pressureLock=0;
  private exposed=0;
  private probeCount=0;
  private painted=0;
  private ripple=0;
  private glow=0;
  private mist=0;
  private sprayCount=0;
  private twirl=0;
  private slash=0;
  private metal=0;
  private fed=0;
  private spills=0;
  private hits=0;
  private recycled=0;
  live=0;
  loose=0;
  highWater=0;
  peakBeads=0;
  hand=0;
  edge=0;
  constructor(readonly world:WorldApi,readonly stage:Stage,readonly rain:RainState,
      readonly rng:Rng,readonly spray:Spray,readonly screen:ScreenSignal) {
    this.atlas=new Receivers(world,rain);
    this.film=filmFor(stage.scene);
    this.when.fill(-1e5);
  }
  /** A short-lived cache avoids sampling every point light in the
   * district for every tiny water bead. Samples are always interpolated
   * in linear colour, and are copied out of the world's probe ring. */
  private sample(at:Vec3,out:Vector3):void {
    const x=Math.floor(at.x/3.1),z=Math.floor(at.z/3.1);
    const i=(x*811+z*1091)&31;
    const here=this.sampleAt[i];
    if (this.when[i]<this.rainTime-.266 || here.distanceToSquared(at)>10.631) {
      const sample=this.world.sampleAmbient(at);
      this.palette[i].copy(sample.color).multiplyScalar(.47+.107*Math.min(2.4,sample.intensity))
        .lerp(neutral,.31);
      this.when[i]=this.rainTime;
      here.copy(at);this.probeCount++;
    }
    out.copy(this.palette[i]);
  }
  private crown(scale:number,energy:number,runoff=false,age=0):void {
    if (this.live>=this.splashes.length) {this.recycled++;return;}
    const hit=this.atlas,r=this.rng;
    const pkt=this.splashes[this.live++];
    this.highWater=Math.max(this.highWater,this.live);
    pkt.p.copy(hit.point);pkt.n.copy(hit.normal);pkt.surface=hit.source;pkt.family=hit.type;
    pkt.wet=hit.wet;pkt.age=age;pkt.seed=r.next();
    pkt.radius=scale*tone[pkt.family]*r.range(.0219,.0473)*(1+.213*hit.wet);
    pkt.ttl=r.range(.187,.296)+.091*hit.wet;
    pkt.reach=pkt.p.distanceTo(this.eye);
    pkt.energy=energy*r.range(.632,1.061);
    pkt.duty=r.range(.296,.621);
    this.sample(pkt.p,pkt.color);
    this.tangent.crossVectors(pkt.n,across).normalize();
    this.axis.crossVectors(pkt.n,this.tangent);
    const angle=6.283*pkt.seed;
    pkt.u.copy(this.tangent).multiplyScalar(Math.cos(angle)).addScaledVector(this.axis,Math.sin(angle));
    pkt.v.crossVectors(pkt.n,pkt.u);
    pkt.mist=r.next()<.136+.113*hit.wet || runoff;
    const distance=pkt.reach;
    pkt.shards=distance<7.1?r.int(3,6):distance<12.3?r.int(1,4):1;
    for (let i=0;i<pkt.shards;i++) {
      const k=5*i;
      const dir=tau*(i+r.next()*.607)/pkt.shards;
      const speed=r.range(.476,1.189);
      pkt.drops[k]=speed*Math.cos(dir);
      pkt.drops[k+1]=speed*Math.sin(dir);
      pkt.drops[k+2]=r.range(.917,2.19);
      pkt.drops[k+3]=r.range(.561,.93);
      pkt.drops[k+4]=r.range(.041,.113);
    }
    if (pkt.mist) this.mist++;
    this.sprayCount+=pkt.shards;
    this.receivers[pkt.family]++;
    this.hits++;
  }
  private collect(x:number,z:number,ceiling:number,base:number,power:number,scale:number,runoff=false,age=0):boolean {
    if (!this.atlas.sample(x,z,ceiling,base,runoff)) return false;
    const h=this.atlas;
    const mix=1-smooth((this.eye.distanceTo(h.point)-9.36)/8.74);
    const gain=mix*h.exposure*power;
    if (gain<.013) return false;
    this.crown(scale,gain,runoff,age);
    return true;
  }
  /** The tread supplies the real marker position, not the projected
   * actor centre. A boot coming down through a film throws one wide
   * crown and a much smaller one on the trailing tread lug. */
  footfall(at:Vec3,wet:number,speed:number,size:number):void {
    if (wet<.083||this.eye.distanceToSquared(at)>18.2**2) return;
    const pressure=Math.min(1.3,.247+speed*.138)*size;
    const force=pressure*wet;
    if (!this.collect(at.x,at.z,at.y+.053,at.y-.081,force,.823+pressure*.632)) return;
    if (force>.392) {
      const az=tau*this.rng.next(),r=size*.061;
      this.collect(at.x+Math.cos(az)*r,at.z+Math.sin(az)*r,at.y+.049,at.y-.073,
        force*.683,.463+pressure*.371);
    }
  }
  private release(at:Vec3,velocity:Vec3,color:Vec3,power:number,scale=1):boolean {
    if (this.loose>=this.beads.length || power<.013) return false;
    const e=this.beads[this.loose++];
    e.p.copy(at);e.prev.copy(at);
    e.v.copy(velocity);e.color.copy(color);e.power=power;e.seed=this.rng.next();
    e.floor=this.atlas.top(at.x,at.z,at.y-.016);
    e.age=0;e.ttl=this.rng.range(.693,1.177);
    e.size=scale*this.rng.range(.0023,.0049);
    this.peakBeads=Math.max(this.loose,this.peakBeads);
    this.thrown++;return true;
  }
  private fly(dt:number):void {
    for (let j=this.loose-1;j>=0;j--) {
      const e=this.beads[j];
      e.age+=dt;
      e.v.x+=(this.rain.wind.x*.48-e.v.x)*dt*.619;
      e.v.z+=(this.rain.wind.z*.48-e.v.z)*dt*.619;
      e.v.y-=18.748*dt;
      e.prev.copy(e.p);e.p.addScaledVector(e.v,dt);
      // Only probe a different support near the actual prospective
      // contact, or on every eighth sub-step for fast lateral throws.
      if (e.p.y<=e.floor+.061||((this.epoch+j)&7)===0) {
        e.floor=this.atlas.top(e.p.x,e.p.z,e.prev.y+.034);
      }
      const land=e.v.y<0&&e.p.y<=e.floor+offset;
      if (!land && e.age<e.ttl) continue;
      if (land && this.collect(e.p.x,e.p.z,e.prev.y+.039,e.floor-.082,e.power,.779,true)) this.spills++;
      this.beads[j]=this.beads[--this.loose];this.beads[this.loose]=e;
    }
    for (let j=this.live-1;j>=0;j--) {
      const e=this.splashes[j];
      e.age+=dt;
      if (e.age<e.ttl && !e.surface?.broken) continue;
      this.splashes[j]=this.splashes[--this.live];this.splashes[this.live]=e;
    }
  }
  /** A fixture is a roof seam or drain lip, never another falling
   * sheet. Runoff starts at its authored edge then reaches the actual
   * live surface beneath it. Sheet pressure gets a little lens spray. */
  fixture(spot:AmbientEmitterSpot,count:number,weight:number):number {
    const r=this.rng,p=spot.position,s=spot.scale;
    if (this.eye.distanceToSquared(p)>18.16**2) return 0;
    let made=0;
    for (let i=0;i<count;i++) {
      const seam=spot.kind==='drip';
      const q=this.point.copy(p);
      const n=spot.normal,offset=r.range(-1,1)*(seam?.047:.481)*s;
      q.x+=Math.abs(n.y)>.9?offset:offset*n.z;
      q.z+=Math.abs(n.y)>.9?r.range(-.042,.042):offset*-n.x;
      if (seam) {
        this.move.set(r.range(-.076,.076),-r.range(.383,.826),r.range(-.081,.081));
        this.hue.copy(spot.tint).lerp(blueWhite,.614);
        if (this.release(q,this.move,this.hue,.817*weight,1.527)) made++;
      } else {
        const g=this.collect(q.x,q.z,q.y+.031,this.eye.y-11.4,weight,.917+r.next()*.438,true);
        if (g) made++;
        if (Math.hypot(q.x-this.eye.x,q.z-this.eye.z)<1.477 && q.y>=this.eye.y-.84) this.sheet=.166;
      }
    }
    this.fed+=made;
    return made;
  }
  /** Rain collects on the projected hand even in a steady idle shot.
   * Exposure is measured at both ends; cover dries rather than snapping
   * beads away. A camera cut or manual snap carries no throw velocity. */
  foreground(frame:FrontSample):void {
    const {base,tip,inspect,sequence}=frame;
    const dt=frame.dt??0;
    const first=!this.front || dt<=0 || dt>.14 || this.tip.distanceToSquared(tip)>5.16;
    this.velocity.subVectors(tip,this.tip);
    this.bias.subVectors(base,this.grip);
    this.tip.copy(tip);this.grip.copy(base);
    this.front=true;
    const wet=this.rain.intensity;
    const open=this.rain.exposureAt(base.x,base.y,base.z);
    const end=this.rain.exposureAt(tip.x,tip.y,tip.z);
    this.slope.subVectors(tip,base);
    const height=this.slope.y/Math.max(.079,this.slope.length());
    if (Math.abs(height)>.116) this.downSign=height>0?1:-1;
    if (first) {
      if (!this.handSample) {this.hand=wet*open*.807;this.edge=wet*end*.836;}
    } else {
      const ramp=(a:number,b:number)=>a+(b-a)*(1-Math.exp(-dt*(b>a?2.377:.269)));
      this.hand=ramp(this.hand,wet*open);
      this.edge=ramp(this.edge,wet*(end*.73+open*.27));
    }
    this.film.update(this.rainTime,this.hand,this.edge,this.downSign);
    this.handSample++;
    if (first) return;
    this.velocity.multiplyScalar(1/dt);
    this.bias.multiplyScalar(1/dt);
    // Subtract common forward travel. A stationary blade during a
    // straight dash is different from a bright, high-spin flourish.
    this.move.subVectors(this.velocity,this.bias);
    const rotation=this.move.length();
    const weight=sequence>=0?1:inspect?.726:.317;
    const peel=smooth((rotation-3.463)/9.631)*this.edge*weight;
    const gravity=Math.abs(height)>.521?1:.093;
    this.bladeCharge+=dt*(.716*gravity*this.edge+63.41*peel);
    this.handCharge+=dt*(.373*this.hand+4.213*this.hand*smooth((this.bias.length()-3.64)/7.864));
    this.glint+=dt*(.697+21.69*peel)*this.edge;
    if (this.glint>1) {this.glint-=1;this.shine=true;this.skim=this.rng.range(.423,.984);}
    const rng=this.rng;
    const total=Math.min(8,Math.floor(this.bladeCharge));
    this.bladeCharge-=total;
    for (let j=0;j<total;j++) {
      const t=peel>.071?rng.range(.263,.986):height>.05?.072:.99;
      this.point.lerpVectors(base,tip,t);
      this.inherited.lerpVectors(this.bias,this.velocity,t).multiplyScalar(peel>.071?.419:.124).clampLength(0,10.418);
      this.inherited.x+=rng.range(-.311,.311);this.inherited.y-=rng.range(.103,.427);
      this.inherited.z+=rng.range(-.318,.318);
      if (this.release(this.point,this.inherited,neutral,.41+.446*this.edge,.759)) {
        if (sequence>=0) this.slash++;
        else if (inspect) this.twirl++;
        this.edge*=.989;
      }
    }
    if (this.handCharge>=1) {
      this.handCharge-=1;
      this.point.copy(base);this.point.y-=.068;
      this.inherited.copy(this.bias).multiplyScalar(.147).clampLength(0,3.77);this.inherited.y-=.24;
      this.release(this.point,this.inherited,dropColor,.647*this.hand,.719);
    }
  }
  /** Only sampled, actual joints can drip. Never originate a drop on
   * a detached pauldron or a missing shield; exclude fully hidden
   * distant units before any additional matrix transforms. */
  armour(slot:number,joints:Joints,broken:number,speed:Vec3,dt:number):void {
    if (slot>=this.exposure.length || dt<=0) return;
    const r=this.eye.distanceTo(joints.foot);
    const fade=1-smooth((r-6.24)/8.976);
    if (fade<=.002) return;
    const height=joints.foot.y+joints.size*1.793;
    const open=this.rain.exposureAt(joints.foot.x,height,joints.foot.z)*this.rain.intensity;
    const mix=this.exposure[slot]+(open-this.exposure[slot])*(1-Math.exp(-dt*(open>this.exposure[slot]?3.461:.674)));
    this.exposure[slot]=mix;
    const k=Math.min(11,Math.hypot(speed.x,speed.z));
    this.burden[slot]+=dt*mix*fade*(2.47+k*.437);
    if (this.burden[slot]<1) return;
    this.burden[slot]--;
    const id=this.sinks[slot]++;
    const side=(id+slot)%2?1:-1;
    let bone:string;
    if (id%4===0 && joints.index.shield!==undefined && !(broken&(1<<joints.index.shield))) bone='shield';
    else if (id%3===1) bone=side>0?'pauldron_L':'pauldron_R';
    else bone=side>0?'wrist_L':'wrist_R';
    const n=joints.index[bone];
    if (n===undefined || (broken&(1<<n))) return;
    const p=this.point;
    if (bone==='shield') joints.point(bone,p,side*.197,-.544,.204);
    else if (bone.startsWith('pauldron')) joints.point(bone,p,.104*side,-.052,.064);
    else joints.point(bone,p,.047*side,-.112,.041);
    this.inherited.copy(speed).multiplyScalar(.462).addScaledVector(down,.48);
    this.inherited.x+=this.rng.range(-.164,.164);
    this.sample(p,this.hue);
    if (this.release(p,this.inherited,this.hue,.827*mix*fade,1.787)) {this.metal++;this.lamps[slot]++;}
  }
  forget(slot:number):void {
    this.burden[slot]=this.exposure[slot]=0;
    this.sinks[slot]=0;
  }
  /** Shared weather fields disperse around very hot and fast events.
   * A continuous stroke cannot overwrite all eight wave fronts in a
   * single frame. The separately owned muzzle and fists initiate theirs
   * directly in Discharge; they aren't counted a second time here. */
  disturb(name:VfxName,at:Vec3,scale:number):void {
    let radius=0,duration=0,energy=0;
    switch(name) {
      case 'bigKillShock':radius=3.184;duration=.577;energy=1.512;break;
      case 'coreBurst':radius=2.196;duration=.436;energy=1.346;break;
      case 'cutFlash':radius=1.663;duration=.315;energy=.892;break;
      case 'deflectRing':radius=1.711;duration=.226;energy=.997;break;
      case 'dashStreak':radius=2.334;duration=.358;energy=1.286;break;
      case 'explosion':radius=4.781;duration=.764;energy=2.384;break;
      default:return;
    }
    this.rain.disturb(at,radius*scale,duration,energy);this.pressure++;
    if ((name==='coreBurst'||name==='explosion'||name==='cutFlash')&&
        this.rain.exposureAt(at.x,at.y,at.z)>.19) {
      this.spray.cast('steam',name==='cutFlash'?2:5,0,at,up,cold,.471*scale,.608);
      this.windup++;
    }
  }
  private vision(dt:number,p:PlayerApi):void {
    const power=this.exposed*smooth((p.speed-13.41)/14.62);
    this.visorCharge+=dt*(power*2.31+(this.sheet>0?3.683:0));
    if (this.cooldown<=0 && this.visorCharge>=1 && (power>.034||this.sheet>0)) {
      const seed=this.rng.next();
      this.screen.splash(seed,.267+.473*Math.max(power,this.sheet>0?.719:0));
      this.cooldown=.349+seed*.197;this.visorCharge=0;
    }
    if ((p.state==='dash'||p.blade.active)&&this.pressureLock<=0 && this.exposed>.02) {
      const dash=p.state==='dash';
      this.rain.disturb(dash?p.position:p.bladeTip,dash?1.769:.813,dash?.238:.167,dash?.876:.421);
      this.pressureLock=.082;this.pressure++;
    }
  }
  step(dt:number,time:number,eye:Vec3,player:PlayerApi|null):void {
    this.epoch++;
    this.rainTime=time;
    this.sheet=Math.max(0,this.sheet-dt);
    this.pressureLock=Math.max(0,this.pressureLock-dt);
    this.cooldown=Math.max(0,this.cooldown-dt);
    this.eye.copy(eye);
    this.fly(dt);
    this.atlas.gather(eye);
    // Stay phase-locked to the district's fixed clock. Clearing a VFX
    // shot resets local emitters, not the trajectories over the city.
    // A rain query returns one reusable buffer, already sampled without
    // replacement. Read it once, never in the particle or draw loops.
    this.surfaceClock+=dt;
    const {data,count}=this.rain.landings(this.surfaceClock,dt,eye);
    let cursor=0;
    const density=this.rain.intensity;
    this.exposed=this.rain.exposureAt(eye.x,eye.y,eye.z)*density;
    this.film.update(time,this.hand,this.edge,this.downSign);
    if (player?.alive) this.vision(dt,player);
    // Alternate a forward-biased distribution with a complete circle.
    // Turning quickly never reveals an empty tile or queues a burst.
    if (player) this.focus.copy(player.forward).setY(0).normalize();
    else this.focus.set(0,0,-1).applyQuaternion(this.stage.camera.quaternion).setY(0).normalize();
    const speed=player?.speed??0;
    this.charge+=dt*density*(271.81+Math.min(18,speed)*1.683);
    const n=Math.min(12,Math.floor(this.charge));this.charge-=n;
    for (let i=0;i<n;i++) {
      const r=this.rng;
      const detail=(++this.id%4===0)?this.atlas.choose(r):null;
      if (detail) {
        const at=this.atlas.aim;
        this.collect(at.x,at.z,eye.y+6.236,eye.y-9.66,.969,1.027);
      } else {
        // Use the exact end of a visible trajectory. Reject concealed
        // pads instead of snapping a hidden landing down to pavement
        // behind a shelter. The age carries the sub-tick impact time.
        let paired=false;
        while (cursor<count) {
          const k=5*cursor++,h=data[k+1],mass=data[k+3];
          if (this.collect(data[k],data[k+2],h+.31,h-.39,.69+.42*mass,.83+.31*mass,false,data[k+4])) {
            this.synchronized++;paired=true;break;
          }
          this.unavailable++;
        }
        if (paired) continue;
        // The near bank need not cover an entire opened view. A wider
        // scatter still belongs to the outer, free-fall rain curtain.
        const angle=tau*r.next();
        const radial=r.range(.596,13.47);
        const bias=this.id%3===0?0:4.846;
        const x=eye.x+Math.sin(angle)*radial+this.focus.x*bias;
        const z=eye.z+Math.cos(angle)*radial+this.focus.z*bias;
        if (this.collect(x,z,eye.y+3.472,eye.y-9.73,.836,1)) this.unsynced++;
      }
    }
  }
  /** Build a foldable, open central cup on the surface tangent, with
   * separate launch and return times per bead. Not a vertical billboard.
   * One radial ink pass only for discrete runoff and foreground contact;
   * the city's own water shader draws rain rings in the broader field. */
  private paint(packet:Splash,age:number,light:Sheets,solid:Sheets):void {
    const {p,n,u,v,radius:r,seed,energy}=packet;
    const t=sat(age/packet.ttl);
    const flare=1-smooth((t-.361)/.617);
    const scale=r*(.217+.883*(1-(1-t)*(1-t)));
    const power=flare*energy*(1-smooth((this.eye.distanceTo(p)-11.831)/7.89));
    if (power<.002) return;
    const x=this.a,y=this.b,w=this.c,h=this.d;
    const color=packet.color;
    const k=sat(t/packet.duty),tall=Math.sin(Math.PI*k);
    if (k<1 && packet.reach<10.913) {
      const turn=t*tau+seed*tau;
      const amplitude=r*(.574+.267*packet.wet)*tall;
      for (let j=0;j<=segments;j++) {
        const peak=folds[j]+.527*smooth(.36+.637*Math.sin(j*5*tau/segments+turn));
        const dir=this.axis.copy(u).multiplyScalar(cosines[j]).addScaledVector(v,sines[j]);
        w.copy(p).addScaledVector(dir,scale*(1.118+.074*peak))
          .addScaledVector(n,amplitude*(.521+peak));
        h.copy(p).addScaledVector(dir,scale*.576).addScaledVector(n,.0021);
        if (j) solid.quad(x,h,w,y,Brush.Crown,color,power*.823,k,seed,.1,(j-1)/segments,j/segments);
        x.copy(h);y.copy(w);
      }
      this.painted++;
    }
    if (packet.reach<10.536 || packet.wet>.529) {
      const ring=r*(.181+2.38*Math.sqrt(t))*(.684+.491*packet.wet);
      solid.card(p,ring,ring,seed*6,Brush.Ripple,color,power*(.394+.368*packet.wet),t,seed,n);
      this.ripple++;
    }
    const spray=packet.drops;
    for (let j=0;j<packet.shards;j++) {
      const i=j*5,s=sat(t/spray[i+3]);
      if (s>=1) continue;
      const position=this.q.copy(p)
        .addScaledVector(u,r*(.47+1.833*s)*spray[i])
        .addScaledVector(v,r*(.47+1.833*s)*spray[i+1])
        .addScaledVector(n,r*4*s*(1-s)*spray[i+2]);
      const gain=power*(1-s*s)*.831;
      const size=Math.max(r*spray[i+4],.000913*packet.reach);
      solid.card(position,size,size*(1.186+s*.437),seed+j*.436,Brush.Drop,color,gain,t,seed);
      if (j===0 && packet.reach<7.616) {
        light.card(position,size*2.317,size*1.921,seed,Brush.Glint,blueWhite,gain*.383,t,seed);
      }
    }
    if (packet.mist) {
      const fog=this.prism.copy(p).addScaledVector(n,r*(.528+1.484*t));
      const wind=this.rain.wind;
      fog.x+=wind.x*t*.037;fog.z+=wind.z*t*.037;
      solid.card(fog,r*(1.31+1.936*t),r*(.481+.628*t),seed*.241,Brush.Cloud,
        color,power*.257,t,seed);
    }
  }
  render(light:Sheets,solid:Sheets,alpha:number):void {
    const due=(1-alpha)/120;
    for (let i=0;i<this.live;i++) {
      const e=this.splashes[i];
      if(e.age>=due)this.paint(e,e.age-due,light,solid);
    }
    for (let i=0;i<this.loose;i++) {
      const e=this.beads[i];
      const p=this.q.lerpVectors(e.prev,e.p,alpha);
      const along=light.eye.distanceTo(p);
      const age=e.age/e.ttl,gain=e.power*smooth((1-age)/.32)*smooth((along-.114)/.214);
      const size=Math.max(.00078*along,e.size);
      if (gain<.004||along>16.53) continue;
      solid.card(p,size,size*(1.057+Math.min(.829,Math.abs(e.v.y)*.067+.241)),e.seed,
        Brush.Drop,e.color,gain,age,e.seed);
      if (along<3.743) {
        light.card(p,size*2.326,size*1.423,e.seed,Brush.Glint,blueWhite,gain*.311,age,e.seed);
      }
    }
    if (this.shine&&this.front) {
      this.shine=false;
      const p=this.gleam.lerpVectors(this.grip,this.tip,this.skim);
      const amount=.128*this.edge;
      light.card(p,.027,.011,-.737,Brush.Glint,blueWhite,amount,.228,.367);
      this.glow++;
    }
  }
  reset():void {
    this.live=this.loose=this.highWater=this.peakBeads=0;
    this.hand=this.edge=this.rainTime=this.charge=this.epoch=this.id=this.thrown=0;
    this.handCharge=this.bladeCharge=this.handSample=this.sheet=this.cooldown=this.glint=0;
    this.visorCharge=this.pressureLock=this.pressure=this.windup=this.exposed=this.skim=0;
    this.painted=this.ripple=this.glow=this.mist=this.sprayCount=this.twirl=this.slash=this.metal=0;
    this.fed=this.spills=this.hits=this.recycled=this.probeCount=0;
    this.synchronized=this.unsynced=this.unavailable=0;
    this.front=this.shine=false;
    this.sinks.fill(0);this.exposure.fill(0);this.burden.fill(0);this.lamps.fill(0);
    this.receivers.prop=this.receivers.ledge=this.receivers.rail=this.receivers.pavement=0;
    this.when.fill(-1e5);this.film.update(0,0,0,1);this.atlas.reset();
  }
  state() {
    return {live:this.live,capacity:this.splashes.length,highWater:this.highWater,
      beads:this.loose,beadPeak:this.peakBeads,beadCapacity:this.beads.length,
      intensity:this.rain.intensity,exposure:this.exposed,wetHand:this.hand,wetEdge:this.edge,
      coats:{...this.film.variant},garmentFrames:this.handSample,glints:this.glow,
      rings:this.ripple,painted:this.painted,impacts:this.hits,rejected:this.atlas.rejected,types:{...this.receivers},
      synchronized:this.synchronized,outer:this.unsynced,concealed:this.unavailable,
      coverage:this.atlas.solids,details:this.atlas.details,mist:this.mist,secondaries:this.sprayCount,
      spin:this.twirl,slash:this.slash,shells:this.metal,actors:Array.from(this.lamps),fixtures:this.fed,
      thrown:this.thrown,runoff:this.spills,lens:this.screen.splashes,pressure:this.pressure,
      dissipated:this.windup,recycled:this.recycled,probes:this.probeCount};
  }
}
