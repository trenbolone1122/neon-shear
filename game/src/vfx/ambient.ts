import * as T from 'three/webgpu';
import type { Rng } from 'kiln-engine';
import type { AmbientEmitterSpot,Vec3,VfxName,VfxParams,WorldApi } from '../shared/contracts';
import { type Spray,blueWhite,across,up,fire,cold } from './particles';
import { Brush } from './brushes';
import type { Sheets } from './sheets';
import { BLEND_SECONDS,MAX_APPROACH,observeChange } from '../perf/continuity';

const down=new T.Vector3(0,-1,0);
const still=new T.Vector3();
const fade=MAX_APPROACH*BLEND_SECONDS;
const border=fade+5.7;
const canopyDeadline=6;
const soft=(amount:number)=>{const a=Math.max(0,Math.min(1,amount));return a*a*(3-2*a);};
export interface Receiver {
  fixture(spot:AmbientEmitterSpot,count:number,weight:number):number;
}
class Source {
  phase=0;charge=0;gate=0;pulse=0;armed=false;
  starts=0;emissions=0;weight=0;deferredTicks=0;
  readonly label:string;
  readonly reach:number;
  readonly base:number;
  readonly pins:VfxParams;
  readonly tint=new T.Vector3();
  readonly normal=new T.Vector3();
  constructor(readonly spot:AmbientEmitterSpot,readonly rng:Rng) {
    this.label='fixture/'+spot.kind+'/'+spot.id;
    this.reach=spot.kind==='fan'?61:spot.kind==='steam'?42:spot.kind==='petals'?45:31;
    this.phase=rng.next();
    this.tint.copy(spot.tint);
    this.normal.copy(spot.normal).normalize();
    this.gate=rng.range(.033,1.437);
    if (spot.kind==='steam') this.tint.lerp(cold,.524);
    const pressure=this.base=spot.kind==='steam'?.624:spot.kind==='embers'?.513:spot.kind==='hologram'?.873:1;
    this.pins={position:spot.position,direction:this.normal,normal:this.normal,
      tint:this.tint,scale:spot.scale,strength:pressure};
  }
}

/** These are the authored fixtures in the world manifest. They do not
 * duplicate the world's camera-following precipitation, actual turbines,
 * lighting or lettering. A fan stirs edge mist; an illuminated panel emits
 * small failing scan rows over the already vetted sign instead of drawing
 * a second set of text or a fabricated symbol. */
export class Ambient {
  receiver?:Receiver;
  /** Accepted pressure-valve cues; do not count idle plume particles
   * or foreground jets with these, even when the cameras coincide. */
  valvePulses=0;
  readonly spots:Source[];
  // Reserve the full manifest at boot. Clearing length and pushing on
  // every crossing used to release and regrow the backing store in V8.
  private readonly active:Source[];
  count=0;
  enabled=true;
  private readonly left=new T.Vector3();
  private readonly right=new T.Vector3();
  private readonly p=new T.Vector3();
  private readonly here=new T.Vector3();
  private readonly plume=new T.Vector3();
  private readonly tangent=new T.Vector3();
  private census=0;
  private canopyQuota=1;
  private last=new T.Vector3(1e6,1e6,1e6);
  constructor(readonly world:WorldApi,readonly spray:Spray,dice:Rng,
    private readonly book:(name:VfxName,p:VfxParams)=>number) {
    this.spots=world.ambientSpots.map(spot=>new Source(spot,dice.fork('fixture'+spot.id)));
    this.active=new Array<Source>(this.spots.length);
  }
  private choose(eye:Vec3):void {
    this.count=0;
    let canopies=0;
    this.last.copy(eye);
    for (const s of this.spots) {
      // Probe ahead by an entire optical transition plus a census. The
      // additional retention skirt keeps a grazing camera from repeatedly
      // arming the same emitter. Never restart the particles already out.
      const reach=s.reach+border+(s.armed?6.78:0);
      const near=this.last.distanceToSquared(s.spot.position)<reach*reach;
      if (!near) {
        if (s.armed) observeChange(s.label,'effect',1,0,s.spot.position,s.spot.scale,BLEND_SECONDS);
        s.armed=false;s.weight=s.pulse=s.deferredTicks=0;continue;
      }
      if (!s.armed) {
        observeChange(s.label,'effect',0,1,s.spot.position,s.spot.scale,BLEND_SECONDS);
        s.armed=true;s.charge=s.phase;s.starts++;
        if (s.spot.kind==='petals') s.gate=0;
      }
      if(s.spot.kind==='petals')canopies++;
      this.active[this.count++]=s;
    }
    // Current tape: up to six simultaneous entrants. A camera elsewhere
    // can intersect the roof and promenade at once: admit a second whole
    // hidden canopy per step in larger clusters, not a burst on step six.
    this.canopyQuota=Math.max(1,Math.ceil(canopies/canopyDeadline));
    this.census=.082;
  }
  step(dt:number,time:number,eye:Vec3):void {
    if (!this.enabled) return;
    this.census-=dt;
    if (this.census<=0 || this.last.distanceToSquared(eye)>25) this.choose(eye);
    this.here.copy(eye);
    let seeded=0;
    for (let i=0;i<this.count;i++) {
      const s=this.active[i];
      const {position:p,scale,kind}=s.spot;
      const distance=this.here.distanceTo(p);
      const weight=s.weight=soft((s.reach+fade-distance)/fade);
      if (!weight&&kind!=='petals') continue;
      s.pins.strength=s.base*weight;
      const normal=s.normal;
      const jitter=Math.sin(s.phase*31+time*2.291);
      const rate=kind==='steam'?4.771+jitter*1.342:kind==='fan'?6.843:
        kind==='rainSheet'?(this.receiver?17.35:64.12):kind==='drip'?.941+Math.abs(jitter)*.782:kind==='embers'?2.941:0;
      s.charge+=dt*rate;
      s.gate-=dt;
      s.pulse=Math.max(0,s.pulse-dt);
      if (s.gate<=0) {
        if (kind==='petals') {
          // A reset can move six trees inside the pre-roll skirt at
          // once. Keep all potentially visible canopies immediate.
          // The actual particle cut-off is 37 m; add the full XZ birth
          // radius, 1.93 m seeded drift and over a metre of headroom.
          // Test horizontally: a tree high above the road can shed all
          // the way down to the camera. Never delay a wake or a blade.
          const dx=p.x-eye.x,dz=p.z-eye.z;
          const safe=40.5+1.25*Math.max(.59,scale);
          if (seeded>=this.canopyQuota&&s.deferredTicks<canopyDeadline-1&&dx*dx+dz*dz>safe*safe) {
            // This source's expired gate IS its pending ticket. Retry
            // next tick, with neither an allocation nor a random draw.
            // Cap the wait even if a camera cut repeatedly introduces
            // higher-priority entrants while this one stays in range.
            s.deferredTicks++;
            continue;
          }
          s.deferredTicks=0;
          seeded++;
        }
        s.gate=s.rng.range(.53,3.37);
        if (kind==='petals') {
          // Renew only the authoring cue. Its settled and airborne
          // body is carried independently, with no re-seeding pulse.
          s.gate=this.book('petalFall',s.pins)?3.677:.096;
          if (s.gate>1) s.emissions++;
        } else if (kind==='sparks') {
          this.plume.copy(normal).multiplyScalar(.22).addScaledVector(down,.64);
          this.plume.x+=jitter*.77;
          this.spray.cast('shower',s.rng.int(11,29),0,p,this.plume,fire,scale,.881*weight);
          this.spray.cast('hot',s.rng.int(4,11),0,p,this.plume,s.tint,scale*.436,.821*weight);
          s.pulse=.096;s.emissions++;
        } else if (kind==='neonFlicker'||kind==='hologram') {
          s.pulse=s.rng.range(.047,.243);
          if (kind==='hologram') this.book('hologramFlicker',s.pins);
          s.emissions++;
        } else if (kind==='steam'||kind==='embers') {
          // A valve popping on top of its thin idle plume; an
          // intermittent flare over the otherwise cool fire basket.
          if (this.book(kind==='steam'?'steamVent':'embers',s.pins)) {
            s.emissions++;
            if (kind==='steam') this.valvePulses++;
          }
          s.gate=s.rng.range(4.823,8.609);
        }
      }
      const count=Math.floor(s.charge);
      if (count===0) continue;
      s.charge-=count;
      // Native weather already draws these falling columns. Retain the
      // emitter as a pressure/impact location, not a second downpour.
      if (this.receiver&&(kind==='rainSheet'||kind==='drip')) {
        s.emissions+=this.receiver.fixture(s.spot,count,weight);
        continue;
      }
      s.emissions+=count;
      switch (kind) {
        case 'steam':
          this.plume.copy(normal).addScaledVector(across,jitter*.198);
          this.spray.cast('steam',count,0,p,this.plume,s.tint,scale,.829*weight,still,across,.091*scale);
          break;
        case 'rainSheet':
          this.spray.cast('rain',count,0,p,down,s.tint,.846,.837*weight,still,across,scale*.436);
          break;
        case 'drip':
          this.spray.cast('drop',count,0,p,down,s.tint,scale,.821*weight,still,across,.067);
          break;
        case 'embers':
          this.spray.cast('ember',count,0,p,normal,s.tint,scale,.786*weight,still,across,.213);
          break;
        case 'fan': {
          const t=s.rng.range(0,Math.PI*2);
          const radius=s.rng.range(.427,1.037)*scale;
          this.p.copy(p);this.p.x+=radius*Math.cos(t);this.p.y+=radius*Math.sin(t);
          this.tangent.set(-Math.sin(t)*.773,Math.cos(t)*.773,.864);
          this.spray.cast('steam',count,0,this.p,this.tangent,s.tint,scale*.536,.237*weight,this.tangent);
          break;
        }
      }
    }
  }
  render(s:Sheets,time:number):void {
    if (!this.enabled) return;
    for (let index=0;index<this.count;index++) {
      const e=this.active[index];
      if (e.pulse<=0||e.weight<=0) continue;
      const spot=e.spot;
      if (spot.kind==='sparks') {
        s.card(spot.position,.217,.147,.13,Brush.Glint,blueWhite,e.pulse*9.411*e.weight,0,e.phase);
      } else if (spot.kind==='hologram' || spot.kind==='neonFlicker') {
        const shock=Math.sin(e.phase*51.5+Math.floor(time*19));
        const size=spot.scale*(spot.kind==='hologram'?1:.47);
        for (let i=0;i<4;i++) {
          const offset=shock*size*.337;
          this.left.copy(spot.position).addScaledVector(s.right,offset-.342*size)
            .addScaledVector(up,Math.sin(i*149.14+shock*3)*size*.38);
          this.right.copy(this.left).addScaledVector(s.right,size*(.274+.247*Math.sin(i*43+shock)));
          s.line(this.left,this.right,.009*size,.008*size,Brush.Digit,spot.tint,.529*e.weight,e.pulse,e.phase);
        }
      }
    }
  }
  reset():void {
    this.census=0;this.count=0;this.valvePulses=0;this.canopyQuota=1;
    for (const e of this.spots) {
      e.pulse=e.charge=e.starts=e.emissions=e.weight=e.deferredTicks=0;e.armed=false;e.gate=e.phase*1.34;
    }
  }
  state() {
    const kinds:Record<string,{total:number;entered:number;emitted:number;emissions:number}>={};
    let entered=0,emitted=0;
    for (const s of this.spots) {
      const k=kinds[s.spot.kind]??={total:0,entered:0,emitted:0,emissions:0};
      k.total++;k.emissions+=s.emissions;
      if (s.starts>0) {k.entered++;entered++;}
      if (s.emissions>0) {k.emitted++;emitted++;}
    }
    return {total:this.spots.length,entered,emitted,valvePulses:this.valvePulses,kinds};
  }
}
