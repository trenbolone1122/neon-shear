import { Vector3 } from 'three/webgpu';
import type { Stage } from '../enemies/data';
import type { Pulse } from '../combat/flights';
import { SLAM } from '../combat/front';
import type { RainState } from '../lighting/weather';
import type { Vec3,SurfaceMaterial,VfxName,VfxParams } from '../shared/contracts';
import { Brush } from './brushes';
import { EdgePath } from './ribbons';
import { amber,blueWhite,carbon,cold,fire,ivory,rose,rust,signalRed,up,type Spray } from './particles';
import type { Sheets } from './sheets';

const V=()=>new Vector3();
const ash=new Vector3(.316,.298,.346);
const quartz=new Vector3(.418,.864,.946);
const tungsten=new Vector3(1,.413,.107);
const asphalt=new Vector3(.132,.17,.211);
const sparks=new Vector3(1.09,.673,.221);
const oxide=new Vector3(.068,.038,.029);
const dry=(x:number)=>Math.max(0,Math.min(1,x));
const tint:Record<SurfaceMaterial,Vec3>={
  metal:tungsten,energy:rose,wetAsphalt:asphalt,concrete:ash,neon:rose,glass:quartz,
  carbon:carbon,plastic:ivory,flesh:rust,
};

/** Eroded substrate plus a separate fast incandescence. This pool owns
 * no geometry; it writes tangent cards into the pre-warmed wet bank.
 * A district object which actually shattered never receives a mark. */
class Pit {
  readonly p=V();
  readonly n=V();
  readonly tint=V();
  scale=0;wet=0;seed=0;age=0;ttl=0;stretch=1;
  angle=0;baked=0;
  get live():boolean {return this.age<this.ttl;}
}

/** The projector has three separate outlets. Light bleeds at the physical
 * aperture, pressure vents from paired slits behind it. The detached fog
 * keeps its inertia, while the hot metal moves back with recoil. */
class Heat {
  readonly p=V();
  readonly axis=V();
  readonly side=V();
  readonly top=V();
  readonly color=V();
  intensity=0;ttl=0;age=0;rest=0;fired=false;
  get live():boolean {return this.fired&&this.age<this.ttl;}
}

/** A slot supplies two independent measured filaments: one on each
 * leaper claw and one on each brute fist, or the two sides of a
 * charging barrier. Their lifetime is independent of the AI token. */
class Wake {
  readonly a=new EdgePath();
  readonly b=new EdgePath();
  readonly heat=new Heat();
  readonly right=V();
  readonly left=V();
  readonly stamps=[V(),V()];
  readonly cuffs=[V(),V()];
  readonly caps=[V(),V()];
  warning=0;
  impact=Infinity;
}

export class Discharge {
  private readonly bank=Array.from({length:48},()=>new Pit());
  private readonly arms=Array.from({length:12},()=>new Wake());
  private readonly emitter=V();
  private readonly incoming=V();
  private readonly through=V();
  private readonly left=V();
  private readonly right=V();
  private readonly path=V();
  private readonly shade=V();
  private readonly event:VfxParams={position:this.emitter,normal:up,direction:this.through,tint:this.shade};
  private cursor=0;
  private tick=0;
  hits=0;
  hot=0;
  pitted=0;
  evaporated=0;
  landings=0;
  pairs=0;
  slams=0;
  showers=0;
  slides=0;
  compressions=0;
  readonly ledger=new Map<SurfaceMaterial,number>();
  constructor(readonly stage:Stage,readonly spray:Spray,private readonly book:(n:VfxName,p:VfxParams)=>number) {}
  private get weather():RainState|undefined {return this.stage.scene.userData.rain as RainState|undefined;}
  private pit(at:Vec3,n:Vec3,dir:Vec3,scale:number,col:Vec3,wet:number,light:number):void {
    const card=this.bank[this.cursor++%this.bank.length];
    card.p.copy(at).addScaledVector(n,.0061);card.n.copy(n);
    card.age=0;card.ttl=4.331-2.297*wet;card.wet=wet;card.scale=scale;
    card.seed=(this.cursor*.7548776662467)%1;
    card.tint.copy(col).lerp(oxide,.576);
    card.baked=light;
    this.left.crossVectors(n,Math.abs(n.y)>.897?{x:1,y:0,z:0}:up).normalize();
    this.right.crossVectors(n,this.left).normalize();
    card.angle=Math.atan2(this.right.dot(dir),this.left.dot(dir));
    card.stretch=1+.671*(1-Math.abs(card.n.dot(dir)));
    this.pitted++;
  }
  /** Surface response is both a palette and a material. Flakes can
   * bounce on concrete, quartz transmits, asphalt absorbs. No metal
   * spark shower on a plastic planter or a puddle. */
  impact(point:Vec3,normal:Vec3,dir:Vec3,material:SurfaceMaterial,wet:number,kind:Pulse,broken:boolean):void {
    const fast=kind==='laser';
    const scale=fast?1.175:.813;
    const base=tint[material];
    this.hits++;this.ledger.set(material,(this.ledger.get(material)??0)+1);
    const at=this.emitter.copy(point).addScaledVector(normal,.0187);
    const tangent=this.through.copy(dir).reflect(this.incoming.copy(normal).normalize())
      .addScaledVector(normal,.261).normalize();
    this.shade.copy(base);
    const e=this.event;
    e.normal=normal;e.strength=.733;e.scale=scale;
    switch (material) {
      case 'metal':case 'energy':
        this.shade.lerp(fast?rose:sparks,.273);
        e.scale=scale*.749;
        this.book('bladeSparks',e);
        this.spray.cast('slag',fast?7:3,0,at,tangent,rust,.737);
        this.spray.cast('smoke',fast?4:2,0,at,normal,cold,.408,.56);
        if (fast||material==='energy') {
          e.scale=scale*.376;e.strength=.437;
          this.book('electricArc',e);
        }
        break;
      case 'glass':case 'neon':
        if (!broken) this.spray.cast('glass',fast?26:13,0,at,tangent,base,scale*.767,.876);
        this.spray.cast('fleck',fast?16:9,0,at,normal,base,.578,1.377);
        if (material==='neon') {
          e.scale=scale*.519;e.strength=.736;
          this.book('electricArc',e);
        }
        break;
      case 'concrete':
        this.spray.cast('tile',fast?26:11,0,at,tangent,base,.71*scale,.817);
        this.spray.cast('ash',fast?19:9,0,at,normal,carbon,.87,.711);
        this.spray.cast('fog',fast?6:4,0,at,normal,ash,.638,.763);
        this.spray.cast('hot',fast?10:4,0,at,tangent,rust,.373,.615);
        break;
      case 'wetAsphalt':
        this.spray.cast('ash',fast?21:11,0,at,tangent,carbon,.688,.831);
        this.spray.cast('fog',fast?6:3,0,at,normal,asphalt,.793,.568);
        break;
      case 'carbon':case 'plastic':case 'flesh':
        this.spray.cast('ash',fast?14:9,0,at,normal,base,.792,.744);
        this.spray.cast('smoke',fast?8:4,0,at,tangent,cold,.531,.733);
        break;
    }
    if (wet>.092) {
      this.shade.copy(blueWhite);e.scale=(.83+wet)*scale;e.strength=.313+wet*.699;
      this.book('rainSplash',e);this.showers++;
      this.spray.cast('water',Math.ceil(14*wet),0,at,tangent,quartz,.876,.787);
      this.vaporize(at,wet*scale);
    }
    if (!broken && material!=='energy' && wet<.962) {
      this.pit(point,normal,dir,fast?.167:.081,base,wet,fast?1.643:.719);
    }
  }
  private vaporize(point:Vec3,scale:number):void {
    if (scale<.05) return;
    this.spray.cast('steam',Math.ceil(4*scale),0,point,up,cold,.337+.307*scale,.689);
    this.weather?.disturb(point,1.447*scale,.27+scale*.149,.916);
    this.evaporated++;
  }
  /** Contact follows the true grounded tips of K-77, including on a
   * turn. Two pits, two splashes and one shared expanding wave. */
  slam(slot:number,a:Vec3,b:Vec3,direction:Vec3,wetA:number,wetB:number,scale=1):void {
    const mid=this.emitter.lerpVectors(a,b,.5);
    mid.y+=.021;
    this.book('groundSlam',{position:mid,normal:up,direction,tint:SLAM.palette,scale});
    this.weather?.disturb(mid,3.713*Math.sqrt(scale),.569,1.712);
    const wake=this.arms[slot];
    wake.stamps[0].copy(a);wake.stamps[1].copy(b);wake.impact=0;wake.warning=0;
    this.slams++;
    this.punch(a,direction,wetA);this.punch(b,direction,wetB);
  }
  /** A luminous shock travels *up* each arm under compression. The
   * impact decals must not move with it. Keep the original, actual
   * knuckle strikes and the evolving FK from the hold in separate slots. */
  compression(slot:number,capA:Vec3,baseA:Vec3,capB:Vec3,baseB:Vec3):void {
    const wake=this.arms[slot];
    if (wake.impact>.224) return;
    wake.caps[0].copy(capA);wake.caps[1].copy(capB);
    wake.cuffs[0].copy(baseA);wake.cuffs[1].copy(baseB);
    this.compressions++;
  }
  private punch(at:Vec3,dir:Vec3,wet:number):void {
    this.book('bladeSparks',{position:at,normal:up,direction:dir,scale:.782});
    this.pit(at,up,dir,.332,ash,wet,1.42);
    this.spray.cast('tile',9,0,at,up,ash,.697,.736);
    this.spray.cast('fog',7,0,at,up,cold,.922,.781-.233*wet);
    if (wet>.082) {
      this.book('rainSplash',{position:at,normal:up,scale:1.73+wet*.596,strength:.875});
      this.vaporize(at,.451+.354*wet);
      this.spray.cast('water',Math.ceil(19*wet),0,at,up,quartz,1.353,.967);
      this.showers++;
    }
  }
  land(at:Vec3,direction:Vec3,wet:number,scale:number):void {
    this.landings++;
    this.book('landingDust',{position:at,direction,scale:.717*scale});
    this.weather?.disturb(at,1.963*scale,.408,.787);
    if (wet>.051) {
      this.book('rainSplash',{position:at,direction,scale:scale*(1.631+wet),strength:.467+wet*.416});
    }
    const away=this.through.copy(direction).negate().addScaledVector(up,.353);
    this.spray.cast('water',17,0,at,away,blueWhite,.849,.721);
    this.spray.cast('fleck',10,0,at,away,amber,.637,.741);
  }
  begin(slot:number):void {
    const limb=this.arms[slot];
    if (limb) {limb.a.reset();limb.b.reset();limb.heat.fired=false;limb.warning=0;limb.impact=Infinity;}
  }
  /** Two separate coral flares are attached to moving tips, never to
   * the amber floor light. They go out before the evasion-only front. */
  brace(slot:number,right:Vec3,left:Vec3,energy:number):void {
    const arm=this.arms[slot];
    if (!arm) return;
    arm.right.copy(right);arm.left.copy(left);arm.warning=energy;
  }
  ribbon(slot:number,id:number,base:Vec3,tip:Vec3,energy:number,twin=false):void {
    const pair=this.arms[slot];
    if (!pair) return;
    (twin?pair.b:pair.a).add(base,tip,twin?rose:signalRed,energy,id);
    this.pairs++;
  }
  /** Follow the recoil in the *animated* pose; don't just leave the
   * flare where the muzzle happened to be on the firing frame. */
  vent(slot:number,kind:Pulse,muzzle:Vec3,axis:Vec3,start=false):void {
    const heat=this.arms[slot]?.heat;
    if (!heat) return;
    if (start) {
      this.hot++;heat.fired=true;heat.age=0;heat.rest=.031;
      const fast=kind==='laser';
      heat.ttl=fast?.547:.378;
      heat.intensity=fast?1.68:1.096;
      heat.color.copy(fast?rose:fire);
      this.weather?.disturb(muzzle,fast?1.746:1.209,.317,.624);
    }
    if (!heat.live) return;
    heat.p.copy(muzzle);
    const axisN=heat.axis.copy(axis).normalize();
    heat.side.crossVectors(axisN,Math.abs(axisN.y)<.941?up:amber).normalize();
    heat.top.crossVectors(heat.side,axisN).normalize();
    if (heat.rest<=0 && heat.age<heat.ttl*.741) {
      const gain=(1-heat.age/heat.ttl)*heat.intensity;
      heat.rest=.037+.021*heat.age;
      for (let side=-1;side<=1;side+=2) {
        this.emitter.copy(heat.p).addScaledVector(axisN,-.147).addScaledVector(heat.side,.069*side);
        this.through.copy(heat.top).addScaledVector(heat.side,.789*side).addScaledVector(axisN,.314);
        this.spray.cast('smoke',1,0,this.emitter,this.through,cold,.453,.548*gain);
        if (gain>.931) this.spray.cast('fleck',1,0,this.emitter,this.through,sparks,.328,gain*.54);
      }
    }
  }
  step(dt:number):void {
    this.tick+=dt;
    for (const v of this.arms) {
      v.warning=0;
      v.impact+=dt;
      if (v.a.samples) v.a.step(dt);
      if (v.b.samples) v.b.step(dt);
      if (v.heat.live) {
        v.heat.age+=dt;v.heat.rest-=dt;
      }
    }
    for (const p of this.bank) if (p.live) p.age+=dt;
  }
  render(light:Sheets,solid:Sheets):void {
    for (const p of this.bank) {
      if (!p.live) continue;
      const u=dry(p.age/p.ttl),r=p.scale;
      const shade=(1-u*u*u)*(.891-.371*p.wet);
      solid.card(p.p,r*p.stretch,r,p.angle,Brush.Scorch,p.tint,shade,u,p.seed,p.n);
      const heat=Math.max(0,1-p.age/.52);
      if (heat>0) {
        light.card(p.p,r*.707,r*.697,p.angle,Brush.Blob,fire,
          heat*heat*p.baked,u,p.seed,p.n);
      }
    }
    for (const v of this.arms) {
      if (v.a.samples) v.a.render(light);
      if (v.b.samples) v.b.render(light);
      if (v.impact<.224) {
        const u=v.impact/.224;
        const t=1-(1-u)*(1-u),l=1-u*u;
        for (let i=0;i<2;i++) {
          const mark=v.stamps[i],curve=i===0?1:-1;
          const axis=this.through.subVectors(v.cuffs[i],v.caps[i]).normalize();
          const rim=this.left.crossVectors(axis,Math.abs(axis.y)<.813?up:amber).normalize();
          const h=this.right.crossVectors(axis,rim).normalize();
          const p=this.path.lerpVectors(v.caps[i],v.cuffs[i],t*.799+.081);
          const radius=.148+.131*t;
          // Short broken strokes encircle the posed cuff. The glint
          // belongs on the front rim, not inside the opaque knuckle.
          const facet=this.shade.subVectors(this.stage.camera.position,p);
          facet.addScaledVector(axis,-axis.dot(facet)).normalize();
          const flare=this.emitter.copy(p).addScaledVector(facet,radius*1.14);
          light.card(flare,.26,.258,curve*.63,Brush.Glint,amber,l*2.433,u,.817);
          light.card(flare,.473,.022,curve*.144,Brush.Diffraction,fire,l*2.892,u,.117);
          for (let j=0;j<15;j++) {
            const a=j*.41887902+t*.77*curve;
            this.incoming.copy(p).addScaledVector(rim,radius*Math.cos(a)).addScaledVector(h,radius*Math.sin(a));
            this.emitter.copy(p).addScaledVector(rim,radius*Math.cos(a+.361))
              .addScaledVector(h,radius*Math.sin(a+.361));
            light.line(this.incoming,this.emitter,.013*l,.009*l,Brush.Plasma,amber,1.437*l,u,.619);
          }
          const splash=.226+.741*t;
          light.card(mark,splash,splash,curve*.591,Brush.Ripple,amber,l*1.694,u,.442,up);
        }
      }
      if (v.warning>0) {
        const w=v.warning;
        for (let i=0;i<2;i++) {
          const p=i===0?v.right:v.left;
          const spin=this.tick*(i===0?.783:-.783);
          light.card(p,.163,.164,spin,Brush.Glint,signalRed,1.823*w,.3,.667);
          light.card(p,.363,.027,(i===0?.077:-.077),Brush.Diffraction,rose,1.751*w,.18,.431);
          light.card(p,.227,.218,spin*.27,Brush.Warning,signalRed,.532*w,.23,.731);
        }
      }
      const h=v.heat;
      if (!h.live) continue;
      const q=h.age/h.ttl,energy=(1-q)*(1-q)*h.intensity;
      const at=this.path.copy(h.p).addScaledVector(h.axis,.006);
      light.card(at,.082,.083,this.tick*2,Brush.Coal,h.color,1.834*energy,q,.171);
      light.card(at,.157,.024,.031,Brush.Diffraction,h.color,.683*energy,q,.194);
      for (let side=-1;side<=1;side+=2) {
        const edge=this.left.copy(at).addScaledVector(h.axis,-.128).addScaledVector(h.side,side*.064);
        this.right.copy(edge).addScaledVector(h.axis,-.081);
        light.line(edge,this.right,.0083,.0061,Brush.Plasma,h.color,.749*energy,q,.88);
      }
    }
  }
  clear():void {
    this.tick=this.hits=this.hot=this.evaporated=this.landings=this.pitted=this.cursor=0;
    this.slides=this.pairs=this.slams=this.showers=this.compressions=0;
    for (const arm of this.arms) {
      arm.a.reset();arm.b.reset();arm.heat.fired=false;arm.warning=0;arm.impact=Infinity;
    }
    for (const p of this.bank) p.ttl=0;
    this.ledger.clear();
  }
  state() {
    return {impact:this.hits,materials:Object.fromEntries(this.ledger),hotVents:this.hot,
      burning:this.arms.reduce((acc,a)=>acc+Number(a.heat.live),0),
      pits:this.pitted,burningPits:this.bank.reduce((acc,p)=>acc+Number(p.live),0),
      contacts:this.arms.flatMap((v,slot)=>v.impact<.224?[{slot,seconds:v.impact,
        right:v.stamps[0].toArray(),left:v.stamps[1].toArray()}]:[]),
      compressions:this.compressions,
      vapor:this.evaporated,touches:this.landings,filaments:this.pairs,slams:this.slams,pools:this.showers};
  }
}
