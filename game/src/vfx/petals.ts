import { Vector3 } from 'three/webgpu';
import type { Rng } from 'kiln-engine';
import type { AmbientEmitterSpot,Vec3,VfxName,VfxParams,WorldApi } from '../shared/contracts';
import type { Placement } from '../world/blueprint';
import { Brush } from './brushes';
import { blueWhite,up } from './particles';
import type { Cue } from './cues';
import type { Sheets } from './sheets';

const v=()=>new Vector3();
const tau=Math.PI*2;
const sat=(x:number)=>x<0?0:x>1?1:x;
const ease=(x:number)=>{const t=sat(x);return t*t*(3-2*t);};
// Linear-light equivalent of the open corolla, before lamp bounce.
const neutral=new Vector3(.9301,.60595,.70945);
const ink=new Vector3(.014,.009,.021);
const rim=new Vector3(-.451,.856,.239).normalize();
const softRay=new Vector3(.213,.717,-.461).normalize();
const MAX_PETALS=1792;

type Wake='dash'|'wallrun'|'slash'|'kill'|'branch';
type Booking=(name:VfxName,params:VfxParams)=>number;

/** The world specifies a centre of mass of the canopy, an effective
 * radius in metres and a pink pigment. The same data is used to test
 * a wake. The ground can be below, beside or even above a neighbouring
 * roadway, so interactions are not selected by X and Z alone. */
class Tree {
  readonly until={dash:-1,wallrun:-1,slash:-1,kill:-1,branch:-1};
  prime=-1;
  lastSwing=-1;
  releases=0;
  lift=0;
  readonly direction=v();
  readonly strike=v();
  readonly pins:VfxParams;
  readonly seats:Placement[]=[];
  planter:Placement|null=null;
  constructor(readonly source:AmbientEmitterSpot) {
    this.pins={position:source.position,normal:source.normal,direction:this.direction,
      to:this.strike,scale:source.scale,tint:source.tint};
  }
}

/** Samples a physical, double-curved petal. The opening at the distal
 * edge and the gossamer veins are resolved at the pixel, not a repeated
 * five-sided paper chip in the debris bank. Angles are in radians;
 * the material receives unfolded UVs, local probe RGB and wet glint. */
class Petal {
  readonly p=v();
  readonly prev=v();
  readonly flow=v();
  readonly dye=v();
  readonly bounce=v();
  readonly surface=v();
  readonly tilt=v();
  age=0;life=0;rest=0;wet=0;bottom=0;seed=0;depth=0;
  yaw=0;roll=0;pitch=0;spin=0;bank=0;drag=0;stall=0;
  length=0;width=0;ticket=0;tree=-1;
  settled=false;
  seat=false;
}

/** Long-lived botanical pool. No allocations in step/draw, no per-tree
 * scene nodes, textures or lights. The dew, folded foil and contact
 * shadows use the same prewarmed translucent bank as the other solids.
 * Floor queries are throttled by swept horizontal travel / descent. */
export class Sakura {
  readonly trees:Tree[];
  readonly bank=Array.from({length:MAX_PETALS},()=>new Petal());
  readonly impulse={dash:0,wallrun:0,slash:0,kill:0,branch:0};
  private readonly aim=v();
  private readonly axis=v();
  private readonly p=v();
  private readonly face=v();
  private readonly view=v();
  private readonly long=v();
  private readonly wide=v();
  private readonly thorn=v();
  private readonly reflect=v();
  private readonly light=v();
  private readonly color=v();
  private readonly lattice=Array.from({length:9},v);
  private readonly bins=new Int32Array(48);
  private readonly next=new Int32Array(MAX_PETALS);
  private readonly cap=new Uint8Array(MAX_PETALS);
  private clock=0;
  private recycle=0;
  live=0;peak=0;drawn=0;panels=0;planted=0;floating=0;airborne=0;
  born=0;released=0;impacts=0;wetImpacts=0;lifted=0;reclaimed=0;culled=0;
  constructor(readonly world:WorldApi,readonly random:Rng,private readonly book:Booking) {
    this.trees=world.ambientSpots.filter(s=>s.kind==='petals').map(s=>new Tree(s));
    // Bind to the real, installed solids. A bench in an unrelated
    // district cannot acquire petals just because it shares a mesh
    // master with one in the garden. Bare physics probes used in tests
    // have no city manifest; their only receiver is the sampled floor.
    const plan=(world as WorldApi&{plan?:{props:Placement[]}}).plan;
    if(plan)for(const p of plan.props) {
      if(p.type!=='cherry'&&p.type!=='bench')continue;
      let closest:Tree|undefined,best=5.81*5.81;
      for(const t of this.trees) {
        const centre=t.source.position,h=centre.y-p.origin.y;
        if(h<3.85||h>5.34)continue;
        const dx=centre.x-p.origin.x,dz=centre.z-p.origin.z,d2=dx*dx+dz*dz;
        if(d2<best) {best=d2;closest=t;}
      }
      if(!closest)continue;
      if(p.type==='bench')closest.seats.push(p);
      else if(best<.002)closest.planter=p;
    }
  }
  /** Touch the actual fixed-capacity records, projection path, slope,
   * wetness and lighting code during loading. No ticket is booked and
   * the first real emission sees the original untouched random stream.
   * This is a private startup rehearsal, never a visible warm frame. */
  rehearse(cue:Cue):void {
    if (this.live||this.born||this.clock) throw Error('Cannot prime an active botanical pool');
    const state=this.random.save();
    try {
      for (let i=0;i<Math.min(6,this.trees.length);i++) {
        const tree=this.trees[i];
        cue.assign('petalFall',tree.pins,1,this.random);
        this.admit(cue);
      }
      if (this.live)this.step(1/120,1/120,this.trees[0].source.position);
    } finally {
      this.reset();
      this.random.restore(state);
    }
  }
  /** All affected trees, not just the one nearest the middle of a dash.
   * Slash is sampled over every real blade segment but admitted at most
   * once for the same swing per tree. Project wake velocity into XZ; the
   * upper and lower stream sheets get independent upward impulses. */
  wake(kind:Wake,from:Vec3,to:Vec3,direction:Vec3,power=1,sequence=-1):number {
    const range=kind==='kill'?3.73*power:kind==='dash'?2.811:kind==='wallrun'?2.272:1.147;
    const ab=this.axis.subVectors(to,from);
    const sq=ab.lengthSq();
    let touched=0;
    for (const tree of this.trees) {
      if (tree.until[kind]>this.clock) continue;
      if (kind==='slash'&&sequence>=0&&tree.lastSwing===sequence) continue;
      const {position,scale}=tree.source;
      const line=this.aim.subVectors(position,from);
      const closest=sq>1e-7?sat(line.dot(ab)/sq):0;
      tree.strike.copy(from).addScaledVector(ab,closest);
      line.subVectors(position,tree.strike);
      const gap=Math.hypot(line.x,line.z);
      if (gap>scale+range || line.y< -scale-1.09 || line.y>scale*1.67+2.117) continue;
      const draft=tree.direction.copy(direction);
      if (kind==='kill') draft.copy(line);
      draft.y=0;
      if (draft.lengthSq()<.01) draft.set(-.88,0,.349);
      draft.normalize();
      tree.pins.strength=power*(.57+.57*ease(1-gap/(scale+range)));
      if (!this.book('petalBurst',tree.pins)) continue;
      this.impulse[kind]++;touched++;
      if (kind==='slash') tree.lastSwing=sequence;
      tree.until[kind]=this.clock+(kind==='wallrun'?.644:kind==='dash'?.24:0);
    }
    return touched;
  }
  /** A detached bough can itself be far enough from the trunk that
   * no intact canopy lies over its fragments. Still release its petals. */
  split(p:Vec3,tangent:Vec3):void {
    if (this.wake('branch',p,p,tangent,1.127)) return;
    if (this.book('petalBurst',{position:p,to:p,direction:tangent,normal:up,scale:.81,
      tint:neutral,strength:1.037})) this.impulse.branch++;
  }
  private source(p:Vec3):Tree|null {
    for (const s of this.trees) if (this.aim.copy(p).distanceToSquared(s.source.position)<.000003) return s;
    return null;
  }
  private request():Petal {
    if (this.live===this.bank.length) {
      // Saturation erodes the old carpet, never unfinished kill debris
      // or a foreground leaf. Move the replacement cursor between calls.
      let id=this.recycle;
      for (let k=0;k<64;k++) {
        const j=(this.recycle+k)%this.live;
        const p=this.bank[j];
        if (p.settled && (!this.bank[id].settled||p.rest>this.bank[id].rest)) id=j;
      }
      this.recycle=(id+1)%this.live;this.reclaimed++;
      return this.bank[id];
    }
    const slot=this.bank[this.live++];
    this.peak=Math.max(this.peak,this.live);
    return slot;
  }
  private remove(index:number):void {
    const p=this.bank[index];
    this.bank[index]=this.bank[--this.live];this.bank[this.live]=p;
  }
  private sample(b:Petal):void {
    // The probe is a borrowed world ring entry; take a copy now. Cap
    // local sign influence to retain pale pink paper at strong sources.
    if (!this.world.sampleAmbient) {b.bounce.set(.97,.846,.934);return;}
    const lamp=this.world.sampleAmbient(b.p),gain=Math.min(1.436,lamp.intensity*.693);
    b.bounce.set(.563,.508,.579).addScaledVector(lamp.color,.245+gain);
  }
  private ground(b:Petal):number {
    const {x,y,z}=b.p;
    let bottom=this.world.groundHeight(x,z,y+.284)??-Infinity;
    b.seat=false;
    // Navigation intentionally ignores high obstacles. Cast against
    // just the nearby seating and the planter rim as well. The .125 m
    // slat is narrower than its .145 m pitch: the gaps are real.
    for(const tree of this.trees) {
      const {position}=tree.source;
      if(Math.abs(x-position.x)>7.1||Math.abs(z-position.z)>7.1)continue;
      const ring=tree.planter;
      if(ring) {
        const r2=(x-ring.origin.x)**2+(z-ring.origin.z)**2;
        if(r2<1.237**2) {
          const surface=ring.origin.y+(r2<1.057**2?.549:.598);
          if(surface>bottom&&y>=surface-.039)bottom=surface;
        }
      }
      for(const seat of tree.seats) {
        const plane=seat.origin.y+.507;
        if(plane<bottom||y<plane-.039)continue;
        const dx=x-seat.origin.x,dz=z-seat.origin.z;
        const along=dx*seat.c-dz*seat.s,across=dx*seat.s+dz*seat.c;
        if(Math.abs(along)>1.049||Math.abs(across)>.277)continue;
        const i=Math.round(across/.145+1.5);
        if(i<0||i>3||Math.abs(across-(i-1.5)*.145)>.056)continue;
        b.seat=true;bottom=plane;
      }
    }
    return bottom;
  }
  private settle(b:Petal,old=false):void {
    b.settled=true;
    b.rest=old?this.random.range(.83,6.46):0;
    b.wet=b.seat?.289:sat(this.world.groundWetness?.(b.p.x,b.p.z)??.5);
    b.life=this.random.range(10.97,18.36)+b.rest+b.wet*5.78+(b.seat?31:0);
    b.p.y=b.bottom+(b.seat?.00072:.0037)+b.seed*(b.seat?.0011:.0024)+b.wet*.0017;
    b.surface.copy(b.p);
    // The two finite differences use the same accepted contact plane
    // as AI feet. Do not bridge across a missing tile or a high kerb.
    const h=b.bottom;
    const x=this.world.groundHeight(b.p.x+.034,b.p.z,h+.115)??h;
    const z=this.world.groundHeight(b.p.x,b.p.z+.034,h+.115)??h;
    b.tilt.set(Math.abs(h-x)<.038?h-x:0,.034,Math.abs(h-z)<.038?h-z:0).normalize();
    if(b.seat)b.tilt.copy(up);
    b.flow.y=0;
    b.flow.multiplyScalar(b.seat?.006:.092+.146*b.wet);
    if (old) {
      b.prev.copy(b.p);b.roll=0;b.pitch=0;b.flow.setScalar(0);
    } else {
      this.impacts++;
      if (b.wet>.52) this.wetImpacts++;
    }
    this.sample(b);
  }
  private create(e:Cue,tree:Tree|null,mode:'seed'|'rug'|'fall'|'wake'|'dust'):void {
    const b=this.request(),rng=this.random;
    this.born++;
    const initial=mode==='seed'||mode==='rug';
    const gust=mode==='wake'||mode==='dust';
    const under=mode==='dust';
    const src=under&&e.targeted?e.to:e.p;
    const scale=Math.max(.59,e.scale);
    const azimuth=rng.next()*tau;
    const shell=Math.sqrt(rng.next());
    const radial=scale*shell*(under?.637:initial?1.248:.946);
    b.p.copy(src);
    b.p.x+=Math.cos(azimuth)*radial;
    b.p.z+=Math.sin(azimuth)*radial*.947;
    b.p.y+=scale*(rng.range(-.333,.175)-shell*shell*.138);
    b.bottom=this.ground(b);
    if (initial) {
      const low=Number.isFinite(b.bottom)?b.bottom:b.p.y-4.43;
      const offset=rng.next();
      b.p.y=low+.127+Math.max(0,b.p.y-low)*offset;
      b.p.x-=(1-offset)*rng.range(.39,1.63);
      b.p.z+=(1-offset)*rng.range(.14,1.03);
      b.bottom=this.ground(b);
    }
    if(mode==='rug'&&tree&&tree.seats.length&&tree.releases%5===1) {
      const seat=tree.seats[tree.releases%tree.seats.length];
      // Wind traps small drifts at the arms and beneath the back rail,
      // with a few caught farther out on the two leading slats.
      const side=rng.sign();
      const along=side*(rng.chance(.721)?rng.range(.539,.781):rng.range(.028,.973));
      const slat=rng.chance(.56)?0:rng.int(1,3);
      const across=(slat-1.5)*.145+rng.range(-.038,.038);
      b.p.set(seat.origin.x+along*seat.c+across*seat.s,seat.origin.y+.53,
        seat.origin.z-along*seat.s+across*seat.c);
      b.bottom=this.ground(b);
    }
    if (under) b.p.y=Number.isFinite(b.bottom)?b.bottom+rng.range(.039,.243):src.y+.07;
    b.flow.set(rng.range(-.832,.216),rng.range(-.631,.137),rng.range(-.227,.716));
    if (gust) {
      this.released++;
      const impulse=rng.range(1.79,5.77)*Math.sqrt(e.gain);
      const outward=this.aim.subVectors(b.p,src).setY(0).normalize();
      b.flow.addScaledVector(e.dir,impulse*.842).addScaledVector(outward,impulse*.67);
      b.flow.y+=under?rng.range(1.219,3.449):rng.range(-1.56,1.796);
    }
    b.seed=rng.next();
    b.yaw=azimuth;b.roll=rng.range(-.813,.734);b.pitch=rng.range(-.833,.706);
    b.spin=rng.sign()*rng.range(.643,2.946)*(gust?3.1:1);
    b.bank=rng.range(3.191,7.939);
    b.depth=rng.range(.073,.199);
    b.drag=rng.range(1.113,2.381);
    b.stall=rng.range(.278,.683);
    // The lattice extends from -length to +length. The old full
    // extent was twice the size of a blossom, never a single petal.
    b.length=rng.range(.0082,.0115)*(gust?1.037:1);
    b.width=b.length*rng.range(.807,.973);
    b.age=initial?rng.range(.29,.966):0;
    b.life=13.72;
    b.rest=b.wet=0;
    b.settled=false;b.tilt.copy(up);
    b.ticket=e.ticket;b.tree=tree?.source.id??-1;
    b.dye.copy(e.color).lerp(neutral,.834).multiplyScalar(rng.range(.933,1.093));
    b.dye.y*=rng.range(.912,1.039);b.dye.z*=rng.range(.961,1.048);
    b.surface.copy(b.p);
    if (mode==='rug'&&Number.isFinite(b.bottom)) this.settle(b,true);
    else this.sample(b);
    b.prev.copy(b.p);
    if (tree) tree.releases++;
  }
  admit(e:Cue):void {
    const tree=this.source(e.p);
    if (e.name==='petalFall') {
      // Pre-roll only on arrival. Retained airborne and settled matter
      // keeps evolving through following emitter renewals.
      if (tree&&tree.prime>this.clock) {tree.prime=this.clock+e.duration+.213;return;}
      if (tree) tree.prime=this.clock+e.duration+.213;
      const n=tree?Math.ceil(31+scaleCount(e.scale)*11):6;
      for (let i=0;i<n;i++) this.create(e,tree,'seed');
      if (tree) for (let i=0;i<Math.ceil(n*2.11);i++) this.create(e,tree,'rug');
      return;
    }
    const n=Math.ceil(22+Math.min(69,20*scaleCount(e.scale)*e.gain));
    let carried=0;
    for (let i=0;i<this.live&&carried<23;i++) {
      const p=this.bank[i];
      if (!p.settled || p.p.distanceToSquared(e.p)>e.scale**2*7.1) continue;
      if (tree&&p.tree!==tree.source.id) continue;
      if (p.wet>.859&&p.seed<.683) continue;
      p.settled=false;p.age=0;p.life=13.72;p.rest=0;
      p.flow.copy(e.dir).multiplyScalar(this.random.range(.691,3.616));
      p.flow.y=this.random.range(.86,2.177)*(1-.49*p.wet);
      p.spin+=this.random.range(-7.216,7.384);p.ticket=e.ticket;
      carried++;this.lifted++;
    }
    if (tree) tree.lift+=carried;
    for (let i=0;i<n;i++) this.create(e,tree,i%4===1&&e.targeted?'dust':'wake');
  }
  advance(e:Cue,dt:number):void {
    // The first arrival is a mostly settled carpet. Thereafter release
    // only four to five individual petals per second per tree, plus
    // short physical wakes from the runner and detached branches.
    const count=1.31+scaleCount(e.scale)*1.87;
    e.charge+=dt*count*e.gain;
    if (e.charge<1) return;
    const tree=this.source(e.p);
    while (e.charge>=1) {this.create(e,tree,'fall');e.charge--;e.spends++;}
  }
  cancel(ticket:number):void {
    for (let i=this.live-1;i>=0;i--) if (this.bank[i].ticket===ticket) this.remove(i);
  }
  /** Shared downpour direction is negative X, positive Z. The coherent
   * gust is evaluated once per step; a slow travelling cross-eddy and
   * individual stalls keep air parcels from looking like snowfall. */
  step(dt:number,time:number,eye:Vec3):void {
    this.clock=time;
    this.planted=this.floating=this.airborne=0;
    const gale=.396+.337*Math.sin(time*.711)+.286*Math.sin(time*1.831);
    const tacking=.311+.21*Math.cos(time*.64);
    for (let i=this.live-1;i>=0;i--) {
      const b=this.bank[i],p=b.p;
      if (p.distanceToSquared(eye)>61**2) {this.remove(i);this.culled++;continue;}
      b.prev.copy(p);
      b.age+=dt;
      if (b.settled) {
        b.rest+=dt;
        if (b.rest>b.life) {this.remove(i);continue;}
        const damping=Math.exp(-dt*(10.84-6.72*b.wet));
        b.flow.multiplyScalar(damping);
        if (b.rest<1.16) {
          p.addScaledVector(b.flow,dt);
          b.pitch*=damping;b.roll*=damping;
          b.yaw+=b.spin*dt*damping*(1-ease(b.rest/.477));
        }
        if (b.wet>.52) {
          const float=(b.wet-.52)*2.083;
          const tide=time*2.876+b.seed*32.71;
          p.y=b.surface.y+.00106*Math.sin(tide)*float;
          p.x-=dt*float*(.003+.005*Math.sin(tide*.073));
          p.z+=dt*float*(.0027+.006*Math.cos(tide*.73));
          b.yaw+=dt*float*(.041+Math.sin(tide*.292)*.093);
          this.floating++;
        }
        this.planted++;
        continue;
      }
      if (b.age>=b.life) {this.remove(i);continue;}
      const phase=tau*b.seed;
      const swirl=phase+b.age*b.bank;
      const flow=b.flow;
      const oscillation=Math.sin(swirl);
      const gust=.386*Math.sin(.437*p.x-.273*p.z+time*1.593);
      const sash=Math.cos(phase+b.age*b.bank*.663);
      const q=1-Math.exp(-dt*b.drag);
      flow.x+=(-gale+gust+.915*oscillation-flow.x)*q;
      flow.z+=(tacking+.741*sash-.263*gust-flow.z)*q;
      const stall=.27+.317*(1-sash*sash);
      flow.y+=(-b.stall-stall+.381*Math.cos(swirl*1.472)-flow.y)*q;
      p.addScaledVector(flow,dt);
      b.yaw+=dt*(b.spin+.616*oscillation);
      b.spin*=Math.exp(-dt*.0976);
      const fold=1-Math.exp(-dt*6.36);
      b.pitch+=(oscillation*1.17+sash*.41-b.pitch)*fold;
      b.roll+=(Math.cos(swirl*.888)*1.591+Math.sin(phase+time*.715)*.511-b.roll)*fold;
      // Only refresh an in-flight height when lateral drift invalidates
      // the probe. Recast at touchdown to avoid floating across edges.
      const dx=p.x-b.surface.x,dz=p.z-b.surface.z;
      if ((dx*dx+dz*dz>.112&&p.y-b.bottom<1.516) || p.y<=b.bottom+.01 ||
          (!Number.isFinite(b.bottom)&&dx*dx+dz*dz>.386)) {
        b.bottom=this.ground(b);b.surface.copy(p);
      }
      if (p.y<=b.bottom+.009&&flow.y<=0) {
        this.settle(b);this.planted++;
        if (b.wet>.52) this.floating++;
      } else this.airborne++;
    }
  }
  private arrange(s:Sheets,alpha:number):void {
    this.bins.fill(-1);
    const look=this.aim.crossVectors(s.up,s.right);
    for (let i=0;i<this.live;i++) {
      const b=this.bank[i];
      const q=this.p.lerpVectors(b.prev,b.p,alpha).sub(s.eye);
      const depth=look.dot(q),dist=q.lengthSq();
      if (depth<.034 || dist>37**2) continue;
      if (Math.abs(s.right.dot(q))>depth*2.5+.13 || Math.abs(s.up.dot(q))>depth*1.18+.13) continue;
      const bin=Math.min(47,(depth*1.39)|0);
      this.next[i]=this.bins[bin];this.bins[bin]=i;
      this.cap[i]=dist<8.7**2?2:1;
    }
  }
  private card(s:Sheets,b:Petal,alpha:number,steps:number):void {
    const p=this.p.lerpVectors(b.prev,b.p,alpha);
    const view=this.view.subVectors(s.eye,p);
    const d=view.length();
    if (d<.059) return;
    view.multiplyScalar(1/d);
    const alive=b.settled?ease((b.life-b.rest)*.519):ease((b.life-b.age)*.53);
    const opacity=alive*ease((37-d)/10)*ease((d-.059)/.126)*ease(b.age*9.2);
    if (opacity<.006) return;
    const yaw=b.yaw,cy=Math.cos(yaw),sy=Math.sin(yaw);
    const damp=b.settled?1-ease(b.rest/.519):1;
    const pitch=b.pitch*damp,roll=b.roll*damp;
    const inPlane=Math.cos(pitch);
    const long=this.long.set(sy*inPlane,Math.sin(pitch),cy*inPlane);
    const wide=this.wide.set(cy,0,-sy);
    if (b.settled) {
      long.addScaledVector(b.tilt,-long.dot(b.tilt)).normalize();
      wide.crossVectors(b.tilt,long).normalize();
    }
    const face=this.face.crossVectors(long,wide).normalize();
    wide.multiplyScalar(Math.cos(roll)).addScaledVector(face,Math.sin(roll));
    face.crossVectors(long,wide).normalize();
    const facing=Math.abs(view.dot(face));
    const fill=.561+.32*Math.abs(face.dot(softRay))+.195*(1-facing);
    const bounce=this.color.copy(b.dye).multiply(b.bounce).multiplyScalar(fill);
    const wet=b.settled?b.wet:0;
    bounce.addScaledVector(b.bounce,.043+.128*wet);
    const reflection=this.reflect.copy(view).reflect(face);
    const half=Math.max(0,-reflection.dot(rim));
    const sheen=(.159+.713*wet)*half**17+.199*(1-facing)**4;
    const width=b.width;
    const length=b.length;
    const bend=length*b.depth*(b.settled?.17:1);
    // A dark attachment to the wet surface and short capillary ripples
    // on impact. Stability matters on a shallow specular plane: both
    // rest on the sampled tilt, never on the camera-facing sheet.
    if (b.settled&&steps===2) {
      this.thorn.copy(p).addScaledVector(b.tilt,-.0014);
      s.card(this.thorn,width*1.717,length*1.546,yaw,Brush.ContactShade,ink,.217*opacity,0,b.seed,b.tilt);
      if (wet>.52&&b.rest<.493) {
        const t=b.rest/.493;
        const size=.025+.093*t;
        s.card(this.thorn,size,size,0,Brush.Ripple,blueWhite,.193*wet*(1-t),t,b.seed,b.tilt);
      }
    }
    // Across the midrib and along the length. Four patches share the
    // same three-by-three control lattice, with a very small asymmetric
    // twist; in the distance a single true-oriented patch suffices.
    const lattice=this.lattice;
    for (let row=0;row<=steps;row++) for (let i=0;i<=steps;i++) {
      const x=i*2/steps-1,y=row*2/steps-1;
      const twist=bend*(.818*x*x+.394*y*y+.277*x*y*(b.seed-.48)+y*.086);
      lattice[row*3+i].copy(p).addScaledVector(wide,x*width)
        .addScaledVector(long,y*length).addScaledVector(face,twist);
    }
    for (let j=0;j<steps;j++) for (let i=0;i<steps;i++) {
      const k=j*3+i;
      const paper=this.light.copy(bounce).multiplyScalar(steps===2?1+(i-.5)*.168*(1-facing):1);
      s.quad(lattice[k],lattice[k+1],lattice[k+4],lattice[k+3],
        Brush.Petal,paper,opacity,wet,b.seed,sheen,i/steps,(i+1)/steps,j/steps,(j+1)/steps);
    }
    this.drawn++;
  }
  render(s:Sheets,alpha:number):void {
    this.drawn=this.panels=0;
    if (!this.live) return;
    this.arrange(s,alpha);
    const start=s.count;
    for (let i=47;i>=0;i--) for (let id=this.bins[i];id!==-1;id=this.next[id]) {
      const detail=s.count+this.live*2<s.capacity-16?this.cap[id]:1;
      this.card(s,this.bank[id],alpha,detail);
    }
    this.panels=s.count-start;
  }
  reset():void {
    this.clock=this.recycle=this.live=this.peak=this.drawn=this.panels=0;
    this.planted=this.floating=this.airborne=this.born=this.released=this.impacts=0;
    this.wetImpacts=this.lifted=this.reclaimed=this.culled=0;
    for (const t of this.trees) {
      t.prime=t.lastSwing=-1;t.releases=t.lift=0;
      t.until.dash=t.until.wallrun=t.until.slash=t.until.kill=t.until.branch=-1;
    }
    this.impulse.dash=this.impulse.wallrun=this.impulse.slash=this.impulse.kill=this.impulse.branch=0;
  }
  state() {
    return {targets:this.trees.length,capacity:this.bank.length,live:this.live,peak:this.peak,
      drawn:this.drawn,panels:this.panels,settled:this.planted,puddles:this.floating,airborne:this.airborne,
      born:this.born,released:this.released,landings:this.impacts,wetLandings:this.wetImpacts,
      lifted:this.lifted,reclaimed:this.reclaimed,culled:this.culled,impulses:{...this.impulse},
      sources:this.trees.filter(t=>t.releases>0).map(t=>[t.source.id,t.releases,t.lift])};
  }
}
const scaleCount=(size:number)=>Math.min(2.465,Math.max(.42,size*.503));
