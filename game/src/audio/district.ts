import {Vector3} from 'three/webgpu';
import type {Voice} from 'kiln-engine/audio';
import type {Context,View} from '../viewmodel/render';
import type {MotionEvent} from '../viewmodel/motion';
import type {GameEvents,Vec3} from '../shared/contracts';
import type {Pilot} from '../player/pilot';
import {approach,clamp,range} from '../player/math';
import {passingSide,sourceBearing} from '../player/response';
import {Foley} from './foley';
import {districtBank,footsteps,lockRoot,lockHigh,sightHz} from './impulses';
import {Score} from './score';
import {Weather} from './weather';

type Anticipation=GameEvents['enemy:windup'];
type Cue={event:MotionEvent;clip:string};
type SightTone={start:number;duration:number;hz:number;voice:Voice|null};
type PendingFall={voices:Voice[];deadline:number};

/** A sound never drives gameplay. Animation and game events can arrive
 * before the first gesture (manual captures) or during an interruption.
 * We count the logical cues but never replay a backlog after unlock. */
export class DistrictMix {
  private readonly sound:Foley;
  private readonly score:Score;
  private readonly weather:Weather;
  private readonly view:View;
  private readonly up=new Vector3();
  private readonly look=new Vector3();
  private pressure=0;
  private intensity=0;
  private speed=0;
  private lastDash=-1;
  private lastLand=-1;
  private lastHook=-1;
  private lastStrike=-1;
  private lastWindup='';
  private lastSurface='';
  private music=0;
  private effects=0;
  private atmosphere=0;
  private awake=false;
  private paused=false;
  private discharges=0;
  private feet=0;
  private rebounds=0;
  private events=0;
  private guarded=0;
  private stops=0;
  private nearMisses=0;
  private incoming=0;
  private strikes=0;
  private landings=0;
  private airCuts=0;
  private impacts=0;
  private locks=0;
  private lifts=0;
  private exits=0;
  private recentExit=-1;
  private recentPhase:GameEvents['world:gate']['state']|null=null;
  private recentGateTime=-1;
  private readonly sights=new Map<number,SightTone>();
  private readonly falls=new Map<number,PendingFall>();
  private cancelledFalls=0;
  private tones=0;
  private committed=0;
  private stopped=0;
  private sightPeak=0;
  private readonly lastPlant=new Map<number,number>();
  private lastLight=-1;
  private lastHeavy=-1;
  private lastSpray=-1;
  private light=0;
  private heavy=0;
  private sprays=0;
  private rear=0;
  private stepSkips=0;
  private surfaceWet=0;
  private pan=0;
  private lastCue='';
  private lastClip='';

  constructor(private ctx:Context,private readonly player:Pilot) {
    this.view=ctx.render as View;
    const sound=this.sound=new Foley(ctx);
    sound.register(districtBank,193812);
    this.weather=new Weather(sound,player.world);
    this.score=new Score(sound.sound);
    this.refresh();
    ctx.scope.add(ctx.settings.onChange(name=>{
      if (name==='atmosphere'||name==='music'||name==='effects') this.refresh();
    }),'mix/user levels');
    ctx.scope.add(ctx.screens.onChange(({paused})=>{
      if (this.paused===paused) return;
      this.paused=paused;
      this.refresh();
    }),'mix/screens');
    ctx.scope.add(ctx.events.on('viewmodel:cue',(cue:Cue)=>this.animate(cue)),'mix/motion');
    ctx.scope.add(ctx.events.on('enemy:windup',(wind:Anticipation)=>this.windup(wind)),'mix/anticipation');
    ctx.scope.add(ctx.events.on('player:surface',(v:{point:Vec3;weight:number;material:string})=>{
      // One quiet, positional deflection per solid contact, not a loop
      // for each of the fixed sweep fibres within the same object.
      if (this.player.seconds-this.lastStrike<.052) return;
      this.lastStrike=this.player.seconds;
      sound.play(v.material==='metal'?'sole/metal':'sole/stone',v.weight*1.5,.837,0,v.point);
      sound.play('ring',v.weight*.479,.847,0,v.point);
    }),'mix/scenery contact');
    this.subscribe();
  }
  private refresh():void {
    const s=this.sound.sound,settings=this.ctx.settings;
    this.music=Number(settings.get('music'));
    this.atmosphere=Number(settings.get('atmosphere'));
    this.effects=Number(settings.get('effects'));
    const open=this.paused?0:1;
    s.setBusGain('music',this.music*open);
    s.setBusGain('ambient',this.atmosphere*open);
    s.setBusGain('sfx',this.effects*open);
    s.setBusGain('motion',this.effects*open);
    s.setBusGain('signal',this.effects*open);
    s.setBusGain('steps',this.effects*open);
  }

  private steps(volume:number,pitch:number,pan:number):void {
    const movement=this.player.movement;
    const floor=movement.capsule.touching?.material;
    this.lastSurface=footsteps(floor,movement.onWall);
    this.sound.play(this.lastSurface,volume,pitch,pan);
    // Query once per step, never per audio sample. Preserve the material
    // underneath a surface film and skip wall and in-air contacts.
    const p=this.player;
    const wet=this.surfaceWet=movement.onWall||!movement.capsule.grounded?
      0:clamp(p.world.groundWetness?.(p.position.x,p.position.z)??0,0,1);
    if (wet>.219&&this.lastSurface!=='sole/wet') {
      this.sound.play('sole/wet',volume*(wet-.219)*.877,1.113*pitch,pan);
    }
    this.feet++;
  }

  /** Suppress the atomic heel or dash hit if the physical event owns it.
   * This keeps impacts audible over an uninterrupted action clip without
   * doubling them whenever the corresponding locomotion clip also runs. */
  private animate({event,clip}:Cue):void {
    const p=this.player,m=p.movement;
    const {name,volume,rate,pan}=event;
    this.events++;
    this.lastClip=clip;
    this.lastCue=name;
    switch(name) {
      case 'stride': {
        const r=rate*(.947+.105*this.sound.random.next());
        const balance=m.onWall?m.wallSide*.43:pan;
        this.sound.play(name,volume,r,balance);
        this.steps(volume*.813,r,balance);
        return;
      }
      case 'impact':if (p.seconds-this.lastLand<.104) return;break;
      case 'boost':if (p.seconds-this.lastDash<.174) return;break;
      case 'line':
        if (clip==='grappleThrow'&&p.seconds-this.lastHook<.131) return;
        break;
      case 'pulse':
        this.sound.play(name,volume*clamp(event.value,.35,1.35),rate,pan);
        return;
    }
    this.sound.cue(event);
  }

  private windup(w:Anticipation):void {
    const near=range(w.at,this.player.eye);
    if (near>46) return;
    this.pressure=Math.max(this.pressure,2.193+w.duration);
    this.lastWindup=w.kind;
    if (w.kind==='slam') this.cancelFall(w.enemyId);
    const signal=this.sound.play(w.kind==='slam'?'warning/wave':'warning/guard',1,1,0,w.at,10);
    const ranged=w.kind==='bullet'||w.kind==='laser';
    const depth=w.kind==='slam'||w.kind==='laser'?.817:w.kind==='leap'?1.107:1;
    const speed=clamp(.432/Math.max(.17,w.duration),.78,1.226)*depth;
    const preload=this.sound.play(ranged?'scan':'load',near<9?1.13:.916,speed,0,w.at,ranged?11.2:6.34);
    if (w.kind==='slam') {
      const pending:PendingFall={voices:[],deadline:this.player.floorWarning.expires};
      if (signal) pending.voices.push(signal);
      if (preload) pending.voices.push(preload);
      this.falls.set(w.enemyId,pending);
    }
    if (w.kind==='laser') {
      this.stopSight(w.enemyId);
      const voice=this.sound.play('warning/lock',1,1,0,w.at,16.58,true);
      this.sights.set(w.enemyId,{start:this.player.seconds,duration:w.duration,hz:lockRoot,voice});
      this.tones++;
    }
    this.sound.sound.duck('music',.581,.022,Math.min(.289,w.duration),.198);
  }

  /** A real actor owns the loop, not the camera and not the last arena.
   * One cancelled sight must not cut off a different actor's warning. */
  private stopSight(id:number):void {
    const note=this.sights.get(id);
    if (!note) return;
    note.voice?.stop(.016);
    this.sights.delete(id);
    this.stopped++;
  }
  private stopSights():void {
    for (const id of this.sights.keys()) this.stopSight(id);
  }
  /** The load, high warning and following air rush are one cancellable
   * movement. Fade only their actual returned handles. In particular
   * don't stop the entire signal bus, a different visor, a sight loop
   * or the release sound once the fists have actually landed. */
  private cancelFall(id:number):void {
    const pending=this.falls.get(id);
    if (!pending) return;
    for (const voice of pending.voices) if (voice.playing) voice.stop(.016);
    this.falls.delete(id);
    this.cancelledFalls++;
  }
  private stopFalls():void {
    for (const id of this.falls.keys()) this.cancelFall(id);
  }
  private silencePlants():void {
    this.lastPlant.clear();
    this.lastLight=this.lastHeavy=this.lastSpray=-1;
    this.sound.sound.stopAll('steps',.037);
  }
  private groundStep(e:GameEvents['enemy:step']):void {
    const p=this.player,at=e.at,now=p.seconds;
    const reach=range(p.eye,at);
    const big=e.size==='big';
    const last=this.lastPlant.get(e.enemyId)??-1;
    // Allow a light and a heavy to arrive together. Light bodies must
    // never occupy the priority window for a heavy approaching behind.
    if (!p.alive||reach>(big?26.7:14.3)||now-last<.105||
        now-(big?this.lastHeavy:this.lastLight)<(big?.104:.13)) {
      this.stepSkips++;
      return;
    }
    this.lastPlant.set(e.enemyId,now);
    const dx=at.x-p.eye.x,dz=at.z-p.eye.z;
    const behind=(dx*p.forward.x+dz*p.forward.z)<-.218*Math.hypot(dx,dz);
    const pace=clamp(Math.abs(e.speed)/7,.012,1);
    const film=clamp(e.wet,0,1);
    // Close rear arrivals have a deeper, stronger piston report. Use a
    // spatial source in all cases: the actual moving camera is Kiln's
    // listener, not a pan computed from a screen-space approximation.
    const force=(big?.848:.786)+.307*pace;
    const pitch=(e.side==='L'?.982:1.014)*(.936+.112*pace);
    if (big) {
      this.lastHeavy=now;
      this.heavy++;
      if (behind) this.rear++;
      this.sound.play('plant/heavy',force*(behind?1.182:1)*(1-.136*film),
        pitch*(behind?.923:1),0,at,behind?7.24:5.978);
    } else {
      this.lastLight=now;
      this.light++;
      this.sound.play('plant/light',force*(1-.258*film),pitch,0,at,3.192);
    }
    if (film>.086&&reach<(big?16.1:8.77)&&now-this.lastSpray>.146) {
      this.lastSpray=now;
      this.sprays++;
      this.sound.play('plant/spray',force*Math.sqrt(film)*(big?1.19:.863),
        pitch*(big?.837:1.11),0,at,big?4.656:3.19);
    }
  }
  private followSights():void {
    if (!this.sights.size) return;
    const p=this.player;
    const roster=p.services.enemies?.list();
    for (const [id,note] of this.sights) {
      const age=p.seconds-note.start;
      // Leaving a plaza retires its live actors without sending a
      // kill event. Look the owner up by ID, never by recyclable slot.
      let active=!roster;
      if (roster) for (let i=0;i<roster.length;i++) if (roster[i].id===id) {
        active=roster[i].alive&&roster[i].alert;
        break;
      }
      // A blocked launch deliberately emits no fire. It still has an
      // exact end time and must not leave a high note on the signal bus.
      if (!active||!p.alive||age<0||age+1e-8>=note.duration) {
        this.stopSight(id);
        continue;
      }
      const hz=sightHz(age,note.duration);
      if (note.hz===hz) continue;
      if (hz===lockHigh) this.committed++;
      this.sightPeak=Math.max(this.sightPeak,hz);
      note.hz=hz;
      note.voice?.setRate(hz/lockRoot,.009);
    }
  }

  private subscribe():void {
    const ctx=this.ctx,p=this.player,s=this.sound;
    const on=<K extends keyof GameEvents>(key:K,f:(event:GameEvents[K])=>void)=>{
      ctx.scope.add(ctx.events.on(key,f),'mix/'+key);
    };
    on('player:dash',()=>{
      this.lastDash=p.seconds;
      s.play('boost',.92,.986+.037*s.random.next());
    });
    // Leave a brief pocket in the wind, not in the danger/warning bus.
    // The event is per stroke, so a three-beat action gets three separate
    // transients without restarting its authored whoosh or its score.
    on('player:attack',()=>{
      s.sound.duck('motion',.684,.015,.074,.088);
    });
    on('player:state',({from,to})=>{
      if (to==='grapple') {
        this.lastHook=p.seconds;
        s.play('line',.774,.976,-.26);
      } else if (from==='grapple'&&to!=='dead') s.play('release',.714,1.08,-.241);
      if (to==='surf') s.play('skid',.474,.768,p.movement.bankSide*.537);
      if (to==='slide') s.play('sole/rubber',.821,.782,.116);
      if (to==='wallrun') s.play('grip',.627,.78,p.movement.wallSide*.573);
    });
    on('player:jump',({wall})=>{
      if (wall) s.play('impact',.471,1.195,p.movement.wallSide*.51);
      else if (p.edge.attacking) s.play('stride',.567,.927);
    });
    on('player:land',({speed})=>{
      if (speed<1.74) return;
      this.lastLand=p.seconds;
      const gain=clamp(.214+speed*.048,.25,1.062);
      const pitch=clamp(1.129-speed*.017,.741,1.062);
      s.play('impact',gain,pitch);
      this.steps(gain*1.204,pitch,.073);
    });
    on('player:checkpoint',({checkpoint})=>{
      if (checkpoint!==p.world.playerStart.id) s.play('gate',.912,checkpoint%2===0?1:.943874);
    });
    on('player:death',()=>{
      this.pressure=0;
      this.stopFalls();
      this.stopSights();
      this.silencePlants();
      s.sound.stopAll('signal',.043);
      s.sound.duck('music',.205,.015,.133,.481);
    });
    on('player:respawn',()=>{
      this.stopFalls();
      this.stopSights();
      this.silencePlants();
      this.lastDash=this.lastHook=this.lastStrike=this.lastLand=-1;
      this.pressure=0;
      this.weather.reset();
    });
    on('player:deflect',({point,enemyId})=>{
      if (enemyId!==undefined&&p.floorWarning.actor!==enemyId) this.cancelFall(enemyId);
      this.guarded++;
      this.pressure=Math.max(this.pressure,2.77);
      s.play('return',.962,1.029,0,point,7.24);
      s.sound.duck('music',.419,.012,.092,.224);
    });
    on('enemy:alert',({enemyId})=>{
      const list=p.services.enemies?.list();
      if (!list) return;
      for (let i=0;i<list.length;i++) if (list[i].id===enemyId) {
        const target=list[i];
        if (range(target.position,p.eye)<31) {
          s.play('alert',.98,target.size==='big'?.793:1,0,target.position,8);
          this.pressure=Math.max(this.pressure,3.541);
        }
        return;
      }
    });
    on('enemy:fire',({enemyId,from,kind})=>{
      if (kind==='laser') this.stopSight(enemyId);
      if (range(p.eye,from)>54) return;
      s.play(kind==='bullet'?'blink':kind==='rocket'?'flare':'flux',.913,.963+.071*s.random.next(),0,from,8.82);
      this.discharges++;
      this.pressure=Math.max(this.pressure,2.219);
    });
    on('enemy:nearMiss',event=>{
      if (!p.alive) return;
      const gap=clamp(event.distance,0,2.4);
      this.nearMisses++;
      this.pan=passingSide(event.at,p.movement)*.924;
      this.pressure=Math.max(this.pressure,1.431);
      // Fixed stereo rather than HRTF: the extreme near field is inside
      // the listener radius. Preserve a crossing on the correct channel.
      s.play('warning/pass',1.129/(1+1.761*gap),event.kind==='laser'?1.237:.983,this.pan);
      s.sound.duck('motion',.56,.008,.067,.139);
    });
    on('enemy:hit',event=>{
      this.incoming++;
      this.pan=Math.sin(sourceBearing(event.dir,p.movement))*.649;
      const pitch=event.kind==='laser'?1.263:
        event.intent==='slam'||event.intent==='rush'?.756:event.kind==='melee'?.907:1;
      // This is on SFX: death cancels outstanding telegraphs on signal,
      // not the sound of the actual contact in the very same fixed tick.
      s.play('visor/strike',clamp(event.damage,.217,1.11),pitch,this.pan);
    });
    on('enemy:strike',event=>{
      if (event.kind==='slam') this.falls.delete(event.enemyId);
      if (range(p.eye,event.at)>23.47) return;
      this.strikes++;
      const pitch=event.kind==='slam'?.659:event.kind==='rush'?.798:event.kind==='leap'?1.274:1;
      s.play('actor/release',1,pitch,0,event.at,5.32);
      if (event.kind==='slam') s.play('impact',.91,.684,0,event.at,6.385);
    });
    on('enemy:step',e=>this.groundStep(e));
    on('enemy:land',({at,speed,wet,enemyId})=>{
      // The two heels settle after the strike. Never time this off the
      // strike or the player's own landing. A stagger before plant can
      // remove it entirely. Use the same receiver and moisture as the
      // visible spray; one body hit and one metallic sole, plus water
      // only where a film exists. The death camera still hears nearby
      // landings, since only the signal bus stops on player death.
      if (range(p.eye,at)>23.47) return;
      this.lastPlant.set(enemyId,p.seconds);
      this.landings++;
      const drive=clamp(Math.abs(speed)/13,0,1);
      const force=.652+.435*drive;
      const pitch=1.086-.209*drive;
      const water=clamp(wet,0,1);
      s.play('impact',force*.657,pitch*.864,0,at,5.21);
      s.play('sole/metal',force*(.819-.403*water),pitch,0,at,5.12);
      if (water>.04) s.play('sole/wet',force*Math.sqrt(water)*1.461,pitch*1.093,0,at,5.78);
    });
    on('enemy:impact',({kind,at,material,wet})=>{
      if (range(p.eye,at)>27.9) return;
      this.impacts++;
      s.play('surface/contact',.869,kind==='laser'?1.247:1,0,at,4.271);
      if (material==='concrete') s.play('sole/stone',.498,.772,0,at,3.287);
      else if (material==='metal'||material==='neon'||material==='glass')
        s.play('ring',.426,material==='glass'?1.551:1.273,0,at,4.2);
      if (wet>.189) s.play('sole/wet',.531*clamp(wet,0,1),1.347,0,at,4.839);
    });
    on('enemy:cut',hit=>{
      const at=hit.event.point;
      const weight=clamp(.631+hit.event.speed*.008,.643,1.07);
      s.play('seam',weight,.89+.159*s.random.next(),0,at,5.176);
      if (hit.armourBroken) {
        this.cancelFall(hit.enemyId);
        s.play('panel',.851,.747,0,at,5.13);
      }
      this.pressure=Math.max(this.pressure,2.19);
      this.rebounds++;
    });
    on('enemy:killed',({enemyId,size,at})=>{
      this.cancelFall(enemyId);
      this.stopSight(enemyId);
      const big=size==='big';
      s.play('core',big?1.098:.687,big?.713:1.071,0,at,5.2);
      if (big) s.play('flare',.614,.83,0,at,7.31);
      s.sound.duck('music',big?.352:.729,.012,big?.172:.064,big?.289:.163);
    });
    on('world:break',({at,kind})=>{
      s.play('panel',.932,kind==='glass'?1.207:kind==='sign'?1.098:.988,0,at,4.31);
    });
    on('world:gate',({at,state,encounter})=>{
      // A retry can restore the lock and enter the same encounter in
      // one tick. Suppress the second copy before it reaches the mixer,
      // not just at the level of AudioEngine's per-buffer rate limit.
      // Do not conflate a second room or the next actuator phase.
      const age=p.seconds-this.recentGateTime;
      if (this.recentExit===encounter&&this.recentPhase===state&&age>=0&&age<2.5/120) return;
      this.recentExit=encounter;this.recentPhase=state;this.recentGateTime=p.seconds;
      if (state==='opening') {
        this.lifts++;
        s.play('exit/raise',1,1,0,at,13.33);
      } else {
        const open=state==='open';
        if (open) this.exits++;
        else this.locks++;
        s.play('exit/stop',open?.862:1.089,open?1.183:.827,0,at,12.31);
      }
    });
    on('encounter:start',()=>{this.pressure=Math.max(4.091,this.pressure);});
    on('encounter:clear',()=>{
      this.pressure=0;
      this.stopFalls();
      this.stopSights();
      this.silencePlants();
      s.play('clear',.982);
    });
  }

  fixed(dt:number):void {
    const p=this.player;
    this.followSights();
    if (this.falls.size) for (const [id,fall] of this.falls) {
      if (p.seconds>=fall.deadline) this.cancelFall(id);
    }
    const warning=p.floorWarning;
    if (p.alive&&warning.ring(p.seconds)) {
      const pending=this.falls.get(warning.actor);
      const ring=this.sound.play('warning/guard',1.069,1,0,warning.at,6.874);
      if (ring) pending?.voices.push(ring);
      // The pressure crest in rush() is at 133 ms. Start low, under
      // the high-frequency guard signal; align that crest with the
      // first descending arm sample, not the later ground shock.
      const untilContact=warning.direct-p.seconds;
      if (untilContact>.04&&range(p.eye,warning.at)<23.47) {
        const rush=this.sound.play('whoosh',.781,clamp(.133/untilContact,.656,1.21),0,warning.at,6.17);
        if (rush) pending?.voices.push(rush);
        this.airCuts++;
      }
    }
    this.pressure=Math.max(0,this.pressure-dt);
    const now=clamp(this.pressure*.831,0,1);
    this.intensity=approach(this.intensity,now,now>this.intensity?5.238:1.118,dt);
    this.speed=approach(this.speed,clamp((p.speed-2.98)/13.28,0,1),p.speed>5?3.78:1.28,dt);
  }

  late(dt:number):void {
    const p=this.player,engine=this.sound.sound;
    if (engine.isMuted||engine.state!=='running'||this.paused||document.hidden) return;
    const cam=this.view.camera;
    this.look.set(0,0,-1).applyQuaternion(cam.quaternion);
    this.up.set(0,1,0).applyQuaternion(cam.quaternion);
    engine.setListener(cam.position,this.look,this.up);
    const scrape=p.state==='surf'?1:p.state==='slide'?.739:p.state==='wallrun'?.412:
      p.state==='skate'?clamp((p.speed-7.9)/16,0,.66):0;
    this.weather.update(dt,cam.position,p.speed,scrape,p.movement.hooked,p.movement.aiming,p.alive);
    this.score.sync(this.speed,this.intensity,p.inspection.active,p.alive);
    this.awake=true;
  }
  reset():void {
    this.stops++;
    this.stopFalls();
    this.cancelledFalls=0;
    this.stopSights();
    this.silencePlants();
    this.heavy=this.light=this.rear=this.sprays=this.stepSkips=0;
    this.tones=this.committed=this.stopped=this.sightPeak=0;
    this.pressure=this.intensity=this.speed=0;
    this.lastDash=this.lastLand=this.lastStrike=this.lastHook=-1;
    this.lastCue=this.lastClip=this.lastSurface=this.lastWindup='';
    this.discharges=this.feet=this.rebounds=this.guarded=this.events=0;
    this.nearMisses=this.incoming=this.strikes=this.impacts=this.locks=this.lifts=this.exits=0;
    this.landings=this.airCuts=0;
    this.recentExit=this.recentGateTime=-1;this.recentPhase=null;
    this.pan=this.surfaceWet=0;
    this.score.reset();
    this.weather.reset();
    this.sound.sound.stopAll(undefined,.073);
    this.refresh();
  }
  state() {
    return {...this.sound.state(),mix:{awake:this.awake,screenMuted:this.paused,music:this.music,
      atmosphere:this.atmosphere,effects:this.effects,windup:this.lastWindup,surface:this.lastSurface,
      intensity:this.intensity,travel:this.speed,lastCue:this.lastCue,lastClip:this.lastClip,
      events:this.events,footfalls:this.feet,discharges:this.discharges,returns:this.guarded,
      seams:this.rebounds,resets:this.stops,nearMisses:this.nearMisses,incoming:this.incoming,
      strikes:this.strikes,landings:this.landings,armPasses:this.airCuts,
      falls:{pending:this.falls.size,interrupted:this.cancelledFalls},
      plants:{heavy:this.heavy,light:this.light,rear:this.rear,sprays:this.sprays,skipped:this.stepSkips},
      sight:{starts:this.tones,commits:this.committed,stops:this.stopped,peak:this.sightPeak,
        live:this.sights.size,hz:Array.from(this.sights.values(),tone=>tone.hz),
        voiced:Array.from(this.sights.values()).filter(tone=>tone.voice?.playing).length},
      impacts:this.impacts,pan:this.pan,wet:this.surfaceWet,
      locks:this.locks,lifts:this.lifts,exits:this.exits},weather:this.weather.state(),score:this.score.state()};
  }
}
