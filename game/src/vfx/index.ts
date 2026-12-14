import * as T from 'three/webgpu';
import { defineModule,type Rng } from 'kiln-engine';
import { createLightPool,type LightPool } from 'kiln-engine/render';
import { MOVE,services,type VfxApi,type VfxName,type VfxParams,type GameEvents,type ScreenFx,type Vec3,
  type WorldApi,type PlayerApi } from '../shared/contracts';
import { signalFor,type ScreenSignal } from '../post/signal';
import type { Context,Stage } from '../enemies/data';
import { noiseTile } from './brushes';
import { Sheets } from './sheets';
import { EdgePath } from './ribbons';
import { Spray,across,cyan,up } from './particles';
import { Ambient } from './ambient';
import { Sakura } from './petals';
import { Rupture } from './rupture';
import { Discharge } from './discharge';
import { Wash,type FrontSample } from './wash';
import type { RainState } from '../lighting/weather';
import { Choreography,Cue,cue,names } from './cues';

const capacity=192;
const vec=()=>new T.Vector3();
const saturate=(x:number)=>Math.min(1,Math.max(0,x));

/** The full runner carries the actual contact planes of its solved capsule.
 * Read this optional extension without depending on the player module:
 * headless and isolated VFX inspection may provide only PlayerApi. */
interface GroundContact extends PlayerApi {
  readonly movement?:{
    readonly wallNormal:Vec3;
    readonly capsule:{readonly normal:Vec3;readonly height:number};
  };
}

/** Slots are the four actual point lights that Kiln adds once to the
 * scene. Rank short optical impulses by apparent contribution, not just
 * distance; draw the brightest four without adopting any world fixtures. */
class SpillLights {
  readonly pool:LightPool;
  private readonly winners:Array<Cue|null>=[null,null,null,null];
  private readonly weights=new Float32Array(4);
  emitting=0;
  constructor(readonly stage:Stage) {
    this.pool=createLightPool(stage.scene,stage.camera,{slots:4,fade:0});
  }
  apply(active:Cue[],count:number):void {
    this.winners.fill(null);this.weights.fill(0);
    for (let i=0;i<count;i++) {
      const e=active[i];
      if (e.flux<=.003) continue;
      const score=e.flux/(1+e.p.distanceToSquared(this.stage.camera.position));
      if (score<this.weights[3]) continue;
      let j=3;
      while (j>0 && score>this.weights[j-1]) {
        this.winners[j]=this.winners[j-1];this.weights[j]=this.weights[j-1];j--;
      }
      this.winners[j]=e;this.weights[j]=score;
    }
    this.emitting=0;
    for (let j=0;j<4;j++) {
      const lamp=this.pool.slots[j],e=this.winners[j];
      if (!e) {lamp.intensity=0;continue;}
      lamp.position.copy(e.p).addScaledVector(e.normal,.107*e.scale);
      lamp.intensity=e.flux;
      lamp.distance=e.radius;
      lamp.color.setRGB(e.color.x,e.color.y,e.color.z);
      this.emitting++;
    }
  }
  dispose():void {this.pool.dispose();}
}

/** Handle ownership, gameplay feedback and world fixtures have separate
 * lifetimes. FX never advance gameplay, change an encounter, or run a
 * timer outside the engine. Clock effects are sampled from wall time;
 * mechanics and spray use the world's scaled fixed step. */
export class Effects implements VfxApi {
  readonly light:Sheets;
  readonly solid:Sheets;
  readonly tile:T.DataTexture;
  readonly spray:Spray;
  readonly path=new EdgePath();
  readonly pulse:Choreography;
  readonly lighting:SpillLights;
  readonly emitters=Array.from({length:capacity},()=>new Cue());
  readonly drivers=new Map<VfxName,Cue>();
  readonly ambient:Ambient;
  readonly sakura:Sakura;
  readonly rupture:Rupture;
  readonly discharge:Discharge;
  readonly wash:Wash|null;
  /** Count delivered bus events. These are hooks, not a claim that
   * a muted browser played a particular sample through its hardware. */
  readonly hooks:Record<string,number>=Object.create(null);
  readonly counts=Object.fromEntries(names.map(name=>[name,0])) as Record<VfxName,number>;
  private readonly shoe=vec();private readonly contact=vec();private readonly dir=vec();
  private readonly normal=vec();private readonly d=vec();
  private readonly position:VfxParams={position:this.contact,normal:this.normal,direction:this.dir,velocity:this.d};
  private serial=0;
  private drag=0;
  private skimming=false;
  private grinding=false;
  active=0;peak=0;dropped=0;time=0;called=0;
  constructor(readonly world:WorldApi,readonly signal:ScreenSignal,readonly stage:Stage,readonly dice:Rng) {
    this.tile=noiseTile(dice.fork('volume-noise'));
    this.light=new Sheets(stage.scene,this.tile,false,9216);
    this.solid=new Sheets(stage.scene,this.tile,true,6144);
    this.spray=new Spray(world,dice.fork('ballistics'));
    const book=(n:VfxName,p:VfxParams)=>this.emit(n,p);
    this.ambient=new Ambient(world,this.spray,dice.fork('ambient'),book);
    this.sakura=new Sakura(world,dice.fork('sakura'),book);
    this.rupture=new Rupture(book,this.spray,this.sakura);
    this.discharge=new Discharge(stage,this.spray,book);
    const rain=stage.scene.userData.rain as RainState|undefined;
    this.wash=rain?new Wash(world,stage,rain,dice.fork('runoff'),this.spray,signal):null;
    if (this.wash) this.ambient.receiver=this.wash;
    this.pulse=new Choreography(signal,this.spray);
    this.lighting=new SpillLights(stage);
  }
  get timeScale():number {return this.signal.scale;}
  setScreenBase(fx:Partial<ScreenFx>):void {this.signal.set(fx);}
  pulseScreen(fx:Partial<ScreenFx>,attack:number,hold:number,release:number):void {
    this.signal.pulse(fx,attack,hold,release);
  }
  requestHitStop(seconds:number,scale:number):void {this.signal.stop(seconds,scale);}
  emit(name:VfxName,p:VfxParams):number {
    if (!(name in cue)||!p.position) return 0;
    if (this.active>=capacity) {this.dropped++;return 0;}
    const e=this.emitters[this.active++];
    this.serial=(this.serial+1)%2147483647||1;
    e.assign(name,p,this.serial,this.dice);
    this.pulse.birth(e);
    this.wash?.disturb(name,p.position,e.scale);
    if (name==='petalFall'||name==='petalBurst') this.sakura.admit(e);
    this.counts[name]++;this.called++;this.peak=Math.max(this.peak,this.active);
    return e.ticket;
  }
  private retire(i:number):void {
    const e=this.emitters[i];
    if (this.drivers.get(e.name)===e) this.drivers.delete(e.name);
    this.emitters[i]=this.emitters[--this.active];this.emitters[this.active]=e;e.driven=false;
  }
  stop(handle:number):void {
    if (handle<=0) return;
    for (let i=0;i<this.active;i++) if (this.emitters[i].ticket===handle) {this.retire(i);break;}
    this.spray.cancel(handle);
    this.sakura.cancel(handle);
  }
  /** Address a specific existing cue without restarting its lifetime,
   * redrawing its random seed or launching another burst. Multiple
   * simultaneous enemies each retain their own optical tether. */
  follow(handle:number,p:VfxParams):boolean {
    if (handle<=0) return false;
    for (let i=0;i<this.active;i++) {
      const e=this.emitters[i];
      if (e.ticket===handle) {e.read(p);e.following=true;return true;}
    }
    return false;
  }
  /** Store the blade parameter, never the viewmodel itself. The world
   * and near rig have different lenses and the basis shifts on recoil.
   * Pin only the opening of the ring; it is free to expand and disperse
   * after the flash. This has no effect on the contact event. */
  attachGuard(handle:number,p:PlayerApi,point:Vec3):void {
    if (!handle) return;
    const a=p.bladeBase,b=p.bladeTip;
    const dx=b.x-a.x,dy=b.y-a.y,dz=b.z-a.z;
    const length=dx*dx+dy*dy+dz*dz;
    if (length<.0001 || length>36) return;
    const t=saturate(((point.x-a.x)*dx+(point.y-a.y)*dy+(point.z-a.z)*dz)/length);
    if ((a.x+dx*t-point.x)**2+(a.y+dy*t-point.y)**2+(a.z+dz*t-point.z)**2>.003**2) return;
    for (let i=0;i<this.active;i++) {
      const e=this.emitters[i];
      if (e.ticket===handle) {e.guardT=t;return;}
    }
  }
  reprojectGuards(base:Vec3,tip:Vec3):void {
    for (let i=0;i<this.active;i++) {
      const e=this.emitters[i];
      if (e.guardT<0 || e.age>=.096) continue;
      const target=e.name==='electricArc'?e.to:e.p;
      target.lerpVectors(base,tip,e.guardT);
    }
  }
  drive(name:VfxName,p:VfxParams,active:boolean):void {
    if (name==='bladeTrail') {
      if (active && p.to) {
        if (!this.path.samples) {this.counts.bladeTrail++;this.called++;}
        this.path.add(p.position,p.to,p.tint??cyan,p.strength??1);
      }
      return;
    }
    const old=this.drivers.get(name);
    if (active) {
      if (old) {old.read(p);return;}
      if (!this.emit(name,p)) return;
      const fresh=this.emitters[this.active-1];fresh.driven=true;
      this.drivers.set(name,fresh);
    } else if (old) {
      old.driven=false;old.age=0;
      old.duration=name==='grappleBeam'?.057:.037;
      this.drivers.delete(name);
    }
  }
  private track(player:GroundContact,dt:number):void {
    const running=player.alive;
    const swing=player.blade;
    if (running && swing.active) {
      if (this.path.sequence!==swing.swingId) {
        this.counts.bladeTrail++;this.called++;
      }
      this.path.add(player.bladeBase,player.bladeTip,cyan,
        swing.attack==='dashCut'?1.371:.938,swing.swingId);
      this.sakura.wake('slash',swing.base,swing.tip,swing.edgeDir,
        swing.attack==='dashCut'?1.216:1,swing.swingId);
    }
    const trail=saturate((player.speed-12.34)/23.76);
    const target=running?(player.state==='dash'?1:trail*.56):0;
    this.drag+=(target-this.drag)*(1-Math.exp(-dt*(target>this.drag?18:9)));
    this.signal.movement=this.drag;
    this.signal.dilation=saturate((1-player.slowMo)*1.264);
    const surf=running && (player.state==='surf'||player.state==='slide');
    const wall=running && player.state==='wallrun';
    if (surf||wall||this.skimming||this.grinding) {
      const capsule=player.movement?.capsule;
      const height=capsule?.height??(player.state==='slide'?MOVE.crouchHeight:MOVE.capsuleHeight);
      const radius=MOVE.capsuleRadius;
      // A bank touches the side of the bottom hemisphere. Subtracting
      // the full standing height would bury the nozzle in a bank and
      // would put a right-hand wall's ejecta on the left of the runner.
      this.shoe.copy(player.position);
      this.shoe.y-=height*.5-radius;
      this.dir.copy(player.velocity).normalize().negate();
      this.d.copy(player.velocity).multiplyScalar(.039);
      if (wall) {
        if (player.movement) this.normal.copy(player.movement.wallNormal).normalize();
        else this.normal.crossVectors(player.forward,up).normalize();
      } else this.normal.copy(capsule?.normal??up).normalize();
      if (this.normal.lengthSq()<.0001) this.normal.copy(up);
      this.dir.addScaledVector(this.normal,-this.dir.dot(this.normal)).normalize();
      this.contact.copy(this.shoe).addScaledVector(this.normal,.031-radius).addScaledVector(this.dir,.118);
      this.position.scale=.713+trail*.363;
      if (wall) this.sakura.wake('wallrun',this.contact,player.eye,player.velocity,.83+trail*.413);
      if (surf||this.skimming) this.drive('surfSpray',this.position,surf);
      if (wall||this.grinding) this.drive('wallRunSparks',this.position,wall);
      this.skimming=surf;this.grinding=wall;
    }
  }
  step(dt:number,player:PlayerApi|null):void {
    this.time+=dt;
    this.spray.step(dt,this.time);
    this.path.step(dt);
    this.discharge.step(dt);
    if (player) this.track(player,dt);
    const eye=player?.eye??this.stage.camera.position;
    this.wash?.step(dt,this.time,eye,player);
    this.ambient.step(dt,this.time,eye);
    for (let i=this.active-1;i>=0;i--) {
      const e=this.emitters[i];e.age+=dt;
      if (!e.driven && e.age>=e.duration) {this.retire(i);continue;}
      this.pulse.advance(e,dt);
      if (e.name==='petalFall') this.sakura.advance(e,dt);
    }
    this.sakura.step(dt,this.time,eye);
  }
  draw(alpha:number):void {
    const a=this.light,b=this.solid;
    a.begin(this.stage.camera);b.begin(this.stage.camera);
    this.spray.render(a,b,alpha);
    this.wash?.render(a,b,alpha);
    this.path.render(a);
    this.discharge.render(a,b);
    this.ambient.render(a,this.time);
    for (let i=0;i<this.active;i++) this.pulse.render(this.emitters[i],a,b);
    this.sakura.render(b,alpha);
    this.lighting.apply(this.emitters,this.active);
    b.end();a.end();
  }
  reset():void {
    this.drivers.clear();this.spray.clear();this.path.reset();this.ambient.reset();this.sakura.reset();
    this.rupture.ledger.clear();
    this.discharge.clear();
    this.wash?.reset();
    for (const k in this.hooks) this.hooks[k]=0;
    this.active=this.time=this.peak=this.called=this.dropped=this.drag=0;
    this.light.dropped=this.solid.dropped=0;
    this.grinding=this.skimming=false;
    for (const n of names) this.counts[n]=0;
    this.signal.reset();this.lighting.apply(this.emitters,0);
  }
  state() {
    return {
      particles:this.spray.live,sprayPeak:this.spray.peak,launched:this.spray.launched,
      bounces:this.spray.rebounds,wetMarks:this.spray.wet,particleCapacity:this.spray.capacity,
      emitters:this.active,emitterCapacity:capacity,emitterPeak:this.peak,cues:this.called,
      ambient:this.ambient.count,glows:this.lighting.emitting,
      trailSamples:this.path.samples,lightQuads:this.light.count,volumeQuads:this.solid.count,
      drawCalls:+(this.light.count>0)+ +(this.solid.count>0),timeScale:this.timeScale,
      dropped:this.dropped+this.spray.dropped+this.light.dropped+this.solid.dropped,
      calls:{...this.counts},
      hooks:{...this.hooks},props:Object.fromEntries(this.rupture.ledger),
      screenPeaks:{...this.signal.peaks,wave:this.signal.wavePeak},
      hitStops:this.signal.stops,shocks:this.signal.shocks,
      fixtures:this.ambient.state(),petals:this.sakura.state(),
      discharge:this.discharge.state(),
      rain:this.wash?.state()??null,
      transmission:typeof this.stage.scene.userData.fogSample==='function'?'district':'none',
    };
  }
  dispose():void {this.lighting.dispose();this.light.dispose();this.solid.dispose();this.tile.dispose();}
}

export function subscribe(ctx:Context,fx:Effects):void {
  const at=vec(),direction=vec();
  function event<K extends keyof GameEvents>(name:K,callback?:(payload:GameEvents[K])=>void) {
    fx.hooks[name]=0;
    ctx.scope.add(ctx.events.on(name,(payload:GameEvents[K])=>{
      fx.hooks[name]++;
      callback?.(payload);
    }),'vfx / '+name);
  }
  event('enemy:cut');event('enemy:alert');event('enemy:fire');
  event('encounter:start');event('encounter:clear');
  event('enemy:windup');event('enemy:nearMiss');event('enemy:hit');event('enemy:strike');event('enemy:impact');
  event('enemy:land');
  event('world:gate',p=>{
    if (p.state!=='opening') return;
    fx.emit('checkpointPulse',{position:p.at,direction:across,scale:1.37,strength:.844});
    fx.emit('electricArc',{position:p.at,normal:up,direction:across,scale:.618,strength:.752});
  });
  event('enemy:killed',p=>fx.sakura.wake('kill',p.at,p.at,up,p.size==='big'?1.68:1));
  // The foreground projection includes interpolated wrist recoil and
  // camera roll. Only the leading sample follows that optical correction.
  // Sweeps, the historical ribbon, and an already-fading swing must stay
  // in the original fixed-step world coordinates.
  ctx.scope.add(ctx.events.on('player:trailTip',
    (frame:FrontSample)=>{
      fx.wash?.foreground(frame);
      const {base,tip,sequence}=frame;
      fx.reprojectGuards(base,tip);
      const path=fx.path;
      if (sequence<0 || !path.samples || path.sequence!==sequence) return;
      path.track[0].a.copy(base);path.track[0].b.copy(tip);
    }),'vfx / foreground trail anchor');
  event('player:dash',p=>{
    direction.subVectors(p.to,p.from).normalize();
    fx.emit('dashStreak',{position:p.from,to:p.to,direction});
    fx.emit('speedLines',{position:p.from,to:p.to,direction,strength:.906});
    fx.sakura.wake('dash',p.from,p.to,direction,1.284);
  });
  event('player:land',p=>{
    const player=services.player;
    if (!player || Math.abs(p.speed)<1.733) return;
    at.copy(player.position);at.y-=.877;
    fx.emit('landingDust',{position:at,scale:.434+saturate(Math.abs(p.speed)/18),normal:up});
    if (p.surface==='water'||p.surface==='floor') fx.emit('rainSplash',{position:at,scale:1.547});
  });
  event('player:death',p=>fx.emit('glitchDeath',{position:p.at}));
  event('player:respawn',p=>{
    fx.signal.stopLeft=0;fx.path.reset();
    const location=fx.world.checkpoints.find(q=>q.id===p.checkpoint)?.position;
    if (location) fx.emit('respawnRebuild',{position:location});
  });
  event('player:checkpoint',p=>{
    const location=fx.world.checkpoints.find(q=>q.id===p.checkpoint)?.position;
    if (!location) return;
    at.copy(location);at.y+=.077;
    fx.emit('checkpointPulse',{position:at,direction:across});
  });
  event('player:deflect',p=>{
    const runner=services.player;
    const ring=fx.emit('deflectRing',{position:p.point,normal:runner?.forward,direction:across});
    if (runner) fx.attachGuard(ring,runner,p.point);
    fx.requestHitStop(.043,.117);
    services.player?.impulse('deflect',.771);
  });
  event('world:break',p=>{
    const player=services.player;
    fx.rupture.dispatch(p,player?.blade.active?player.blade.edgeDir:player?.forward);
  });
}

export function createVfxModule() {
  return defineModule<Context>({
    name:'vfx',requires:['world'],
    init(ctx) {
      const signal=signalFor(ctx);
      const fx=new Effects(services.world!,signal,ctx.render as Stage,ctx.rng.fork('shear-effects'));
      fx.sakura.rehearse(new Cue());
      services.vfx=fx;
      ctx.scope.add(()=>{if (services.vfx===fx) services.vfx=null;fx.dispose();},'effects');
      subscribe(ctx,fx);
      let previous=ctx.loop.clock.wall;
      this.fixed=dt=>fx.step(dt,services.player);
      this.update=()=>{
        const now=ctx.loop.clock.wall;
        signal.advance(Math.min(.5,Math.max(0,now-previous)));
        previous=now;
      };
      this.render=alpha=>fx.draw(alpha);
      this.state=()=>fx.state();
      this.text=()=>fx.active+' VFX cues, '+fx.spray.live+' particles, '+fx.lighting.emitting+' spill lights.';
      this.commands={
        emit:(name:VfxName,params:VfxParams)=>fx.emit(name,params),
        stop:(handle:number)=>fx.stop(handle),
        ambient:(enabled:boolean)=>{fx.ambient.enabled=enabled;return enabled;},
        clear:()=>fx.reset(),
      };
      this.reset=()=>{fx.reset();previous=ctx.loop.clock.wall;};
    },
  });
}
