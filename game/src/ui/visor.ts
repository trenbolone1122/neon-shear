import {Vector3} from 'three/webgpu';
import type {GameEvents,Vec3} from '../shared/contracts';
import type {CityPhysics} from '../world/collision';
import type {Pilot} from '../player/pilot';
import {clamp,dot2,point,range,subtract} from '../player/math';
import type {Context,View} from '../viewmodel/render';
import {EncounterReadout} from './encounters';
import type {Seat} from '../player';
import {element,type Preferences} from './controls';
import {Guidance,chronometer,two,type Cue} from './navigation';
import type {GateRecord} from './visit';

const modeLabel={
  air:'Air',wallrun:'Wall run',grapple:'Reel',surf:'Surf',skate:'Skate',slide:'Slide',dash:'Dash',dead:'Rebuild',
};
const show=(el:HTMLElement,visible:boolean)=>{if (el.hidden===visible) el.hidden=!visible;};
const write=(el:HTMLElement,content:string)=>{if (el.textContent!==content) el.textContent=content;};
const css=(el:HTMLElement,key:string,value:string)=>{
  if (el.style.getPropertyValue(key)!==value) el.style.setProperty(key,value);
};
const ahead=new Vector3();

/** Presentation is sampled once per displayed image; the counters and
 * feedback lifetimes are simulated in game time. There is no CSS timer
 * advancing the game while the pause menu is up. */
export class Visor {
  readonly guide:Guidance;
  private readonly view:View;
  private readonly root=element('visor');
  private readonly cross=element('cross');
  private readonly confirm=element('confirm');
  private readonly danger=element('danger');
  private readonly ripple=element('ripple');
  private readonly injury=element('injury');
  private readonly exit=element('exit-state');
  private readonly combat:EncounterReadout;
  private readonly sector=element('sector');
  private readonly district=element('district-name');
  private readonly gate=element('gate-name');
  private readonly clock=element('clock');
  private readonly timing=element('timing');
  private readonly kills=element('kills');
  private readonly perf=element('perf');
  private readonly mode=element('mode');
  private readonly pace=element('pace');
  private readonly speed=element('velocity');
  private readonly energy=element('energy');
  private readonly ability=element('ability');
  private readonly now=element('now');
  private readonly lookGuide=element('frame-look');
  // Owned by this visit, not a life or a checkpoint. Never hide the
  // inspection key or an incoming threat in order to teach looking.
  private lookRemaining=4.75;
  private readonly rail=element('directive');
  private readonly key=element('active-key');
  private readonly instruction=element('instruction');
  private readonly target=element('anchor');
  private readonly distance=element('distance');
  private readonly offset=point();
  private readonly incident=point();
  private hidden=false;
  private hints=true;
  private fps=false;
  private perfDue=0;
  private nextGuide=0;
  private sectorUntil=0;
  private impactUntil=0;
  private threatUntil=0;
  private source=-1;
  private msgUntil=0;
  private message='';
  private tone='';
  private modeName='';
  private icon='';
  private currentDistrict=-1;
  private renderedGate=-1;
  private impact='';
  private energyRatio=-1;
  private aimDistance=0;
  private clockDigits=-1;
  private score='';
  private killTally=0;
  private killed=new Set<number>();
  private bestChain=0;
  private chain=0;
  private previousDown=-10;
  private start=0;
  private lastScoreTime=-1;
  private complete=-1;
  private progress=0;
  private hold=0;
  private elapsed=0;
  private activeArena=-1;
  private finalField=false;
  private pendingFinish=false;
  private finished=false;
  private deflections=0;
  private armour=0;
  private timeStamp=0;

  constructor(readonly ctx:Context,readonly pilot:Pilot,private readonly seat:Seat,
    private readonly prefs:Preferences,private readonly finish:()=>void) {
    this.guide=new Guidance((pilot.world as CityPhysics).plan);
    this.combat=new EncounterReadout(pilot.world.enemySpawns);
    this.view=ctx.render as View;
    this.hidden=!!ctx.flags.nohud;
    this.hints=!!ctx.settings.get('hints');
    this.fps=!!(ctx.flags.perf||ctx.settings.get('telemetry'));
    ctx.scope.add(ctx.settings.onChange((name,value)=>{
      if (name==='hints') this.hints=!!value;
      if (name==='telemetry') this.fps=!!(ctx.flags.perf||value);
    }),'visor/options');
    const on=<K extends keyof GameEvents>(key:K,fn:(payload:GameEvents[K])=>void)=>{
      ctx.scope.add(ctx.events.on(key,fn),'visor/'+key);
    };
    on('player:checkpoint',()=>{this.sectorUntil=pilot.seconds+1.64;this.nextGuide=0;});
    on('player:death',()=>{
      this.chain=0;
      this.previousDown=-10;
      this.impactUntil=this.threatUntil=this.msgUntil=0;
    });
    on('player:respawn',()=>{
      this.combat.retry();
      this.activeArena=-1;
      this.finalField=false;
      this.guide.reset();
      this.nextGuide=this.threatUntil=this.impactUntil=0;
      this.sectorUntil=pilot.seconds+1.92;
      this.notify('Gate '+two(pilot.checkpoint.id+1)+'  /  Restored','signal',.69);
    });
    on('encounter:start',({encounter})=>{
      this.activeArena=encounter;
      this.finalField=encounter===pilot.world.encounters.at(-1)?.id;
      this.combat.start(encounter,this.finalField);
      this.notify(this.finalField?'The Last Dynamo':'Contact','warn',1.05);
    });
    on('encounter:clear',({encounter})=>{
      this.combat.clear(encounter);
      if (this.activeArena===encounter) this.activeArena=-1;
      this.notify('Sector clear','signal',1.07);
      if (encounter!==pilot.world.encounters.at(-1)?.id) return;
      this.pendingFinish=true;
      this.complete=pilot.seconds;
    });
    on('world:gate',gate=>{
      if (this.combat.exit(gate,pilot.seconds)&&gate.state==='open'&&pilot.alive)
        this.notify('Exit open','signal',.853);
    });
    on('enemy:hit',event=>this.combat.contact(event,pilot.movement,pilot.seconds));
    on('enemy:cut',hit=>{
      if (hit.armourBroken) {
        this.armour++;
        this.notify('Armour broken','amber',.608);
      }
      this.hit(hit.killed?'cut':hit.armourBroken?'armour':'contact',hit.killed?.217:.123);
    });
    on('enemy:killed',({enemyId,size})=>{
      this.combat.down(enemyId);
      if (enemyId===this.source) this.threatUntil=0;
      if (!this.killed.has(enemyId)) {
        this.killed.add(enemyId);
        this.killTally++;
      }
      this.chain=pilot.seconds-this.previousDown<1.815?this.chain+1:1;
      this.bestChain=Math.max(this.chain,this.bestChain);
      this.previousDown=pilot.seconds;
      this.hit('cut',.22);
      if (this.chain>1) this.notify('Chain  /  '+two(this.chain),'signal',.671);
      else if (size==='big') this.notify('Core down','signal',.641);
    });
    on('enemy:windup',e=>{
      if (e.kind==='slam'||range(e.at,pilot.eye)>36) return;
      const travel=e.kind==='leap'?.419:e.kind==='rush'?.338:e.kind==='slash'?.282:.106;
      this.warn(e.at,clamp(e.duration+travel,.132,2.381),e.enemyId);
    });
    on('enemy:fire',e=>this.warn(e.from,e.kind==='laser'?.63:e.kind==='rocket'?.85:.32,e.enemyId));
    on('player:deflect',event=>{
      this.deflections++;
      if (event.enemyId===undefined||event.enemyId===this.source) this.threatUntil=0;
      this.hit('return',.199);
      this.notify('Returned','signal',.453);
    });
    this.reset();
  }

  get time():number {return this.elapsed;}
  get count():number {return this.killTally;}
  get streak():number {return this.bestChain;}
  get hiddenHud():boolean {return this.hidden;}
  checkpoint(cleared:number[]):GateRecord {
    return {checkpoint:this.pilot.checkpoint.id,cleared,down:[...this.killed],
      elapsed:this.elapsed,deaths:this.pilot.deaths,best:this.bestChain};
  }

  /** Continue counters without replaying events from an earlier
   * document. Unfinished rooms re-arm, like a normal gate retry.
   * Their previous downs still count once in the district tally. */
  resume(record:GateRecord):void {
    this.reset();
    this.elapsed=record.elapsed;
    this.pilot.deaths=record.deaths;
    this.bestChain=record.best;
    for (const id of record.down) this.killed.add(id);
    this.killTally=this.killed.size;
    const last=this.pilot.world.encounters.at(-1)?.id;
    this.combat.resume(record.cleared,last);
    if (last!==undefined&&record.cleared.includes(last)) {
      this.pendingFinish=true;
      this.complete=this.pilot.seconds;
    }
    this.notify('Gate '+two(record.checkpoint+1)+'  /  Restored','signal',1.62);
    this.draw();
  }
  show(enabled:boolean):boolean {
    this.hidden=!enabled;
    this.draw();
    return !this.hidden;
  }
  private hit(type:string,duration:number):void {
    this.impact=type;
    this.impactUntil=this.pilot.seconds+duration;
  }
  private warn(position:Vec3,duration:number,actor:number):void {
    this.source=actor;
    this.incident.x=position.x;
    this.incident.y=position.y;
    this.incident.z=position.z;
    this.threatUntil=this.pilot.seconds+duration;
  }
  private notify(message:string,tone:string,duration:number):void {
    this.message=message;
    this.tone=tone;
    this.msgUntil=this.pilot.seconds+duration;
  }

  reset():void {
    this.combat.reset();
    this.guide.reset();
    this.chain=this.killTally=this.deflections=this.armour=this.bestChain=0;
    this.pendingFinish=this.finalField=this.finished=false;
    this.complete=this.activeArena=this.clockDigits=this.lastScoreTime=-1;
    this.elapsed=this.hold=this.start=this.progress=0;
    this.impactUntil=this.threatUntil=this.msgUntil=this.perfDue=this.nextGuide=0;
    this.previousDown=-10;
    this.sectorUntil=3.63;
    this.currentDistrict=this.renderedGate=-1;
    this.message=this.tone=this.icon=this.score=this.impact='';
    // A fresh stationary run has an empty mode label. Invalidate the
    // previous draw explicitly, even while a menu still hides the HUD.
    this.modeName='';
    write(this.mode,'');
    this.energyRatio=-1;
    this.killed.clear();
    this.timeStamp=0;
    this.guide.update(this.pilot);
    this.draw();
  }

  fixed(dt:number):void {
    const p=this.pilot,t=p.seconds;
    if (!this.finished) this.elapsed+=dt;
    if (this.lookRemaining>0&&this.showLookGuide()) this.lookRemaining=Math.max(0,this.lookRemaining-dt);
    if (this.pendingFinish&&t-this.complete>.91) {
      // Honour the last elimination and its effects before the result.
      this.pendingFinish=false;
      this.finished=true;
      this.finish();
    }
    if (t<this.nextGuide&&this.timeStamp<=t) return;
    this.timeStamp=t;
    this.nextGuide=t+.041;
    this.guide.update(p);
    if (this.currentDistrict!==this.guide.section.district) {
      this.currentDistrict=this.guide.section.district;
      this.sectorUntil=t+3.09;
    }
    this.progress=clamp(this.guide.metres/this.guide.city.length,0,1);
  }

  private bearing():void {
    const p=this.pilot;
    const wave=p.floorWarning,active=wave.visible(p.seconds),contact=wave.intercept(p.seconds);
    show(this.ripple,active);
    const pose=p.movement.aim;
    if (active) {
      subtract(this.offset,wave.at,p.position);
      const direction=Math.atan2(dot2(this.offset,pose.right),dot2(this.offset,pose.level));
      css(this.ripple,'--bearing',direction.toFixed(3)+'rad');
      css(this.ripple,'opacity',Math.min(1,(wave.expires-p.seconds)*11).toFixed(2));
    }
    const left=(contact?wave.ground:this.threatUntil)-p.seconds;
    const target=this.danger;
    show(target,left>0);
    if (left<=0) return;
    subtract(this.offset,contact?wave.at:this.incident,p.position);
    const radians=Math.atan2(dot2(this.offset,pose.right),dot2(this.offset,pose.level));
    css(target,'--bearing',radians.toFixed(3)+'rad');
    css(target,'opacity',contact?'1':Math.min(1,left*11).toFixed(2));
  }

  private reticle():void {
    const p=this.pilot,m=p.movement;
    const next=p.counterReady?'riposte':p.deflecting?'guard':m.aiming?'aim':m.hooked?'line':'free';
    if (this.icon!==next) {
      this.icon=next;
      this.cross.dataset.icon=next;
    }
    this.bearing();
    const life=this.impactUntil-p.seconds;
    show(this.confirm,life>0);
    if (life>0) {
      this.confirm.dataset.type=this.impact;
      css(this.confirm,'opacity',Math.min(1,life*12).toFixed(2));
      css(this.confirm,'--radius',(7+30*life).toFixed(2)+'px');
    }
    const node=m.hooked?m.rope:m.nearest?.position;
    this.aimDistance=0;
    if (node&&this.hints) {
      ahead.copy(node).applyMatrix4(this.view.camera.matrixWorldInverse);
      if (ahead.z<-.2) {
        ahead.applyMatrix4(this.view.camera.projectionMatrix);
        if (Math.abs(ahead.x)<.923&&Math.abs(ahead.y)<.904) {
          this.aimDistance=range(node,p.eye);
          show(this.target,true);
          css(this.target,'left',(50+ahead.x*50).toFixed(2)+'%');
          css(this.target,'top',(50-ahead.y*50).toFixed(2)+'%');
          this.target.classList.toggle('pull',m.hooked);
          write(this.distance,Math.round(this.aimDistance)+' m');
          return;
        }
      }
    }
    show(this.target,false);
  }

  private feedback():void {
    const p=this.pilot,m=p.movement;
    const title=m.aiming?'Vector':p.speed<.31&&p.state==='skate'?'':modeLabel[p.state];
    if (this.modeName!==title) {
      this.modeName=title;
      write(this.mode,title);
    }
    write(this.speed,two(Math.min(99,Math.round(p.speed))));
    const amount=Math.round(m.readiness*120);
    if (this.energyRatio!==amount) {
      css(this.energy,'transform','scaleX('+(amount/120).toFixed(3)+')');
      this.energyRatio=amount;
    }
    this.pace.classList.toggle('aim',m.aiming);
    write(this.ability,m.aiming?'Release':!m.airDash?'Spent':m.available?'Dash':'Charging');
    const left=this.msgUntil-p.seconds;
    show(this.now,left>0);
    if (left>0) {
      write(this.now,this.message);
      this.now.dataset.tone=this.tone;
      css(this.now,'opacity',Math.min(1,left*7.9).toFixed(2));
    }
    let action:Cue=this.guide.action;
    let message=this.guide.message;
    let warning='';
    const wave=p.floorWarning;
    if (wave.visible(p.seconds)) {
      if (wave.intercept(p.seconds)) {
        action='parry';message='Parry the arms';warning='guard';
      } else {
        action='jump';message='Wave  /  Jump or dash';warning='wave';
      }
    } else if (this.threatUntil>p.seconds&&!p.counterReady) {
      action='parry';message='Parry';warning='guard';
    }
    const hint=this.hints&&!!message;
    if (this.rail.dataset.warning!==warning) this.rail.dataset.warning=warning;
    show(this.rail,hint);
    if (hint) {
      write(this.instruction,message);
      const key=this.prefs.label(action);
      show(this.key,!!key);
      write(this.key,key);
    }
  }

  private stamp():void {
    const p=this.pilot;
    const gate=p.checkpoint.id;
    const left=this.sectorUntil-p.seconds;
    show(this.sector,left>0);
    if (left>0) {
      if (gate!==this.renderedGate) {
        write(this.gate,'Gate '+two(gate+1)+' / '+p.world.checkpoints.length);
        this.renderedGate=gate;
      }
      write(this.district,this.guide.sector);
      css(this.sector,'opacity',Math.min(1,left*2.1).toFixed(2));
    }
    const t=Math.floor(this.elapsed*100);
    if (t!==this.clockDigits) {
      write(this.clock,chronometer(this.elapsed));
      this.clockDigits=t;
    }
    const current=two(this.killTally)+' down   /   '+two(p.deaths)+' falls';
    if (this.score!==current) {
      this.score=current;
      write(this.kills,current);
    }
    show(this.perf,this.fps);
    if (this.fps&&p.seconds>=this.perfDue) {
      this.perfDue=p.seconds+.24;
      const stats=this.ctx.loop.stats();
      const host=this.view.host;
      write(this.perf,(this.ctx.loop.manual?'Manual':Math.round(stats.fps)+' fps')+
        '  /  '+Math.round(host.renderScale*100)+'%');
    }
  }

  private showLookGuide():boolean {
    return this.lookRemaining>0&&this.seat.input.denied&&
      !this.ctx.env.mobile&&!this.ctx.flags.manual&&this.ctx.raw.lastDevice==='keyboard'&&
      !this.ctx.screens.depth&&this.hints&&!this.hidden&&!this.view.pinned&&this.pilot.alive&&
      !this.pilot.inspection.active&&!this.pilot.floorWarning.visible(this.pilot.seconds)&&
      this.threatUntil<=this.pilot.seconds;
  }

  draw():void {
    const p=this.pilot;
    const enabled=!this.hidden&&!this.view.pinned&&!this.ctx.screens.depth;
    const clean=p.inspection.active;
    show(this.root,enabled);
    const explain=enabled&&this.showLookGuide();
    show(this.lookGuide,explain);
    if (explain) css(this.lookGuide,'opacity',Math.min(1,this.lookRemaining*3.7).toFixed(2));
    if (!enabled) return;
    show(this.timing,!clean||this.fps);
    show(this.clock,!clean);
    show(this.kills,!clean);
    const hit=this.combat.impactUntil-p.seconds;
    show(this.injury,hit>0);
    if (hit>0) {
      css(this.injury,'--bearing',this.combat.bearing.toFixed(5)+'rad');
      css(this.injury,'opacity',Math.min(1,hit*8.51).toFixed(3));
    }
    const label=p.alive&&!clean?this.combat.line(p.seconds):'';
    show(this.exit,!!label);
    if (label) {
      write(this.exit,label);
      if (this.exit.dataset.phase!==this.combat.phase) this.exit.dataset.phase=this.combat.phase;
    }
    show(this.cross,!clean&&p.alive);
    show(this.pace,!clean&&p.alive);
    if (clean||!p.alive) {
      show(this.sector,false);
      show(this.confirm,false);
      show(this.now,false);
      show(this.danger,false);
      show(this.ripple,false);
      show(this.rail,false);
      show(this.target,false);
      return;
    }
    this.stamp();
    this.reticle();
    this.feedback();
  }

  state() {
    const t=this.pilot.seconds;
    return {visible:!this.root.hidden,hidden:this.hidden,clean:this.pilot.inspection.active,
      cross:this.icon,marker:this.aimDistance,energy:this.pilot.movement.readiness,
      elapsed:this.elapsed,display:chronometer(this.elapsed),progress:this.progress,
      killed:this.count,chain:this.chain,best:this.bestChain,deflections:this.deflections,
      armour:this.armour,threat:t<this.threatUntil,confirm:t<this.impactUntil?this.impact:'',
      feedback:t<this.msgUntil?this.message:'',hints:this.hints,telemetry:this.fps,route:this.guide.state(),
      prompt:!this.rail.hidden?this.key.textContent:'',lookGuide:!this.lookGuide.hidden,
      arena:this.activeArena,final:this.finalField,
      combat:this.combat.state(t),wave:this.pilot.floorWarning.state(t),
      warning:this.rail.dataset.warning??'',clear:this.finished};
  }
}
