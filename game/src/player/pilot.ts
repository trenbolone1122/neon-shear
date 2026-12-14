import type {Checkpoint,GameServices,MoveState,PlayerApi,Vec3,WorldApi} from '../shared/contracts';
import {Inspection,MotionDeck,type InspectRequest,type InspectStop,type MotionAtlas,
  type MotionSink} from '../viewmodel/motion';
import {Blade} from './blade';
import {Controls} from './controls';
import {Response} from './response';
import {FloorWarning} from './warning';
import {Traversal,type Emit} from './traversal';
import {clamp,copy,dot2,finite,point,zero} from './math';

const RECOVER=.291666666666667;
const BUFFER=.148;
const DEFLECT_START=.0333333;
const DEFLECT_END=.2416667;
const STROKES=['slashL','slashR','crossDownL','crossUpR','overhead','rising','crossDownR',
  'crossUpL','backhand','quickSweep'] as const;
const POINTS=['thrust','thrustLow','quickPoint','thrustHigh','doublePoint','followPoint'] as const;
const CHAINS=['chainOne','chainTwo','chainThree','spin'] as const;
type Death=Parameters<PlayerApi['kill']>[0];
type Impact=Parameters<PlayerApi['impulse']>[0];
type Action='attack'|'point'|'parry'|'chain';

/** The player service has no DOM, clock or rendering dependency. It can be
 * run at the exact game cadence in a headless district with the production
 * motion binary. Input edges are translated into deterministic state here. */
export class Pilot implements PlayerApi {
  readonly movement:Traversal;
  readonly deck:MotionDeck;
  readonly inspection:Inspection;
  readonly response=new Response();
  readonly floorWarning=new FloorWarning();
  readonly edge:Blade;
  readonly lastDeath=point();
  readonly fatalDirection=point();
  private attackIndex=0;
  private pointIndex=0;
  private sequenceIndex=0;
  private held=0;
  private queued:Action|null=null;
  private queueAge=0;
  private counter=0;
  private rebound=false;
  private wallCounter=0;
  private lastPress=-10;
  private repeated=0;
  private contactSeconds=0;
  private time=0;
  private recover=0;
  private diedAt=-1;
  private latestRecovery=0;
  private cause='';
  private bladeLast='';
  private cancellations=0;
  private committed=0;
  private deflects=0;
  private guards=0;
  private falls=0;
  private retries=0;
  private cinematic=0;
  private voluntary=0;
  private lastGroundSpeed=0;
  private lastMode:MoveState='skate';
  deaths=0;
  respawns=0;
  cuts=0;
  phase=0;

  constructor(readonly world:WorldApi,readonly services:GameServices,atlas:MotionAtlas,
    private readonly emit:Emit,random:()=>number,sink?:MotionSink) {
    this.movement=new Traversal(world,emit);
    this.deck=new MotionDeck(atlas,'draw',sink);
    this.inspection=new Inspection(this.deck,random);
    this.edge=new Blade(this.movement,services,emit);
    this.edge.sample(1/120,this.deck);
  }

  get position():Vec3 {return this.movement.body;}
  get eye():Vec3 {return this.movement.eye;}
  get velocity():Vec3 {return this.movement.velocity;}
  get forward():Vec3 {return this.movement.aim.forward;}
  get yaw():number {return this.movement.aim.yaw;}
  get pitch():number {return this.movement.aim.pitch;}
  get state():MoveState {return this.movement.state;}
  get speed():number {return this.movement.speed;}
  get alive():boolean {return this.state!=='dead';}
  get slowMo():number {return this.movement.slowMo;}
  get blade() {return this.edge.sweep;}
  get bladeBase():Vec3 {return this.edge.visualBase;}
  get bladeTip():Vec3 {return this.edge.visualTip;}
  get deflecting():boolean {
    if (!this.alive) return false;
    // A deliberate guard covers the incoming beat. A moving cutting edge
    // can also return a projectile exactly during its authored contact.
    return this.blade.active||(this.deck.name==='deflect'&&this.deck.time>=DEFLECT_START&&this.deck.time<=DEFLECT_END);
  }
  get seconds():number {return this.time;}
  get checkpoint():Checkpoint {return this.movement.checkpoint;}
  get counterReady():boolean {return this.counter>0;}

  impulse(kind:Impact,strength:number):void {
    if (!Number.isFinite(strength)) return;
    this.response.shakeAt(kind,strength);
    if (kind==='deflect'&&this.alive) {
      this.deflects++;
      this.counter=.549;
    }
    if (kind==='kill'||kind==='bigKill') this.cuts++;
    if (kind==='hit'&&this.alive&&!this.inspection.active) {
      // The armour event is emitted from within resolveBlade(). Overwriting
      // the attack here would erase the rest of its active arc (and later
      // beats in a chain). Queue only the short recovery, not a second hit
      // or a hit-pause. An immediately chained action owns the hands first.
      if (this.edge.attacking) this.rebound=true;
      else if (this.deck.clip.kind==='locomotion') this.deck.play('hitStop',.031);
    }
  }

  private resetAction():void {
    this.edge.end();
    this.rebound=false;
    this.held=this.queueAge=this.counter=this.wallCounter=this.contactSeconds=this.repeated=0;
    this.lastPress=-10;
    this.queued=null;
  }

  private replace(cause:InspectStop,name:string,blend:number):void {
    if (this.inspection.cancel(cause,name,blend)) {
      if (cause!=='complete'&&cause!=='reset') this.cancellations++;
    } else this.deck.play(name,blend);
  }

  kill(cause:Death,from:Vec3):void {
    if (!this.alive) return;
    this.deaths++;
    if (cause==='void') this.falls++;
    this.cause=cause;
    this.diedAt=this.time;
    this.recover=RECOVER;
    copy(this.fatalDirection,from);
    copy(this.lastDeath,this.position);
    if (!finite(this.lastDeath)) copy(this.lastDeath,this.checkpoint.position);
    this.resetAction();
    this.movement.die();
    this.replace('damage','death',.039);
    if (cause==='void'||cause==='explosion') this.response.shakeAt('explosion',.837);
    else this.response.incoming(from,this.movement,cause);
    this.emit('player:death',{cause,at:this.lastDeath});
  }

  respawn(at:Checkpoint):void {
    if (!this.alive) this.latestRecovery=this.time-this.diedAt;
    this.resetAction();
    this.respawns++;
    this.phase++;
    this.recover=0;
    this.response.clear();
    this.movement.respawn(at);
    this.lastMode=this.state;
    this.replace('reset','respawn',0);
    this.edge.sample(1/120,this.deck);
    // Enemy encounters and VFX own their own subscriptions. Repeating the
    // reset here would spawn duplicate actors or clear just-started effects.
    this.emit('player:respawn',{checkpoint:at.id});
  }

  retry():void {
    this.retries++;
    this.respawn(this.checkpoint);
  }

  /** A harness can seat a body at measured FOOT coordinates before a
   * take. This is not used by the controller to move a live player or
   * by the shot camera to reposition one during a move. */
  place(feet:Vec3,yaw:number,pitch=0,velocity:Vec3=zero):boolean {
    if (!finite(feet)||!finite(velocity)||!Number.isFinite(yaw)||!Number.isFinite(pitch)) return false;
    this.resetAction();
    this.phase++;
    this.response.clear();
    this.recover=0;
    this.movement.warp(feet,yaw,pitch,velocity);
    this.lastMode=this.state;
    this.replace('reset',this.locomotion(),0);
    this.edge.sample(1/120,this.deck);
    return true;
  }

  restart():void {
    this.resetAction();
    this.inspection.reset();
    this.phase++;
    this.edge.clearStats();
    this.movement.clearStats();
    this.response.freshRun();
    this.movement.respawn(this.world.playerStart);
    this.lastMode=this.state;
    this.cause=this.bladeLast='';
    this.cancellations=this.committed=this.deflects=this.guards=this.falls=this.retries=this.cinematic=0;
    this.voluntary=this.lastGroundSpeed=this.deaths=this.respawns=this.cuts=0;
    this.attackIndex=this.sequenceIndex=this.pointIndex=0;
    this.time=this.recover=this.latestRecovery=0;
    this.diedAt=-1;
    this.replace('reset','draw',0);
    this.edge.sample(1/120,this.deck);
  }

  inspect(request:InspectRequest='auto'):boolean {
    const busy=this.edge.attacking||this.deck.name==='deflect'||this.movement.aiming||
      this.deck.name==='dashRelease'&&!this.deck.done;
    return this.inspection.request(this.time,this.state,busy,request);
  }

  private nextGround(input:Controls):string {
    const p=this.movement;
    if (this.counterReady) return 'counter';
    if (p.dashing||p.aiming&&(input.dashReleased||!input.dash)) return 'dashCut';
    if (p.capsule.crouched||p.state==='slide') return 'slideCut';
    if (p.onWall||p.state==='surf') return dot2(p.aim.right,p.wallNormal)>0?'crossUpR':'backhand';
    if (p.hooked||p.state==='air'&&p.velocity.y>3.82) return 'vaultPoint';
    if (p.state==='air'&&(p.velocity.y< -3.2||this.pitch<-.19)) return 'plunge';
    if (Math.abs(input.strafe)>.74&&input.forward<-.37) return 'spin';
    if (input.strafe<-.45) return this.bladeLast==='crossDownL'?'crossUpL':'crossDownL';
    if (input.strafe>.45) return this.bladeLast==='crossDownR'?'crossUpR':'crossDownR';
    if (this.pitch>.4) return 'rising';
    if (this.pitch<-.42) return 'overhead';
    let name=STROKES[this.attackIndex++%STROKES.length];
    if (name===this.bladeLast) name=STROKES[this.attackIndex++%STROKES.length];
    return name;
  }

  private changeable():boolean {
    const d=this.deck;
    if (this.edge.attacking) return d.progress>=d.clip.recovery;
    if (d.name==='deflect') return this.counterReady||d.progress>=d.clip.recovery;
    return true;
  }

  /** Exposed for authored shot lists; the very same recovery gates, exact
   * windows, collision and root displacement apply when chosen by name. */
  attack(name:string):boolean {
    const d=this.deck;
    if (!this.alive||!this.changeable()) return false;
    const clip=d.atlas.manifest.clips[name];
    if (!clip||clip.kind!=='attack'||!clip.contact.length) return false;
    this.bladeLast=name;
    this.rebound=false;
    this.counter=0;
    this.queued=null;
    this.queueAge=0;
    const mix=Math.min(.079,clip.contact[0][0]*.71);
    this.replace('attack',name,mix);
    this.edge.begin(name,clip);
    this.committed++;
    return true;
  }

  parry():boolean {
    if (!this.alive||!this.changeable()||this.wallCounter>0) return false;
    this.queued=null;
    this.queueAge=0;
    this.guards++;
    this.edge.end();
    this.rebound=false;
    this.replace('deflect','deflect',.036);
    this.wallCounter=.319;
    return true;
  }

  private tryRequest(action:Action,input:Controls):boolean {
    if (!this.changeable()) return false;
    if (action==='parry') return this.parry();
    if (action==='point') {
      const name=this.state==='air'?'vaultPoint':POINTS[this.pointIndex++%POINTS.length];
      return this.attack(name);
    }
    if (action==='chain'&&!this.counterReady&&this.state==='skate'&&!this.movement.aiming) {
      return this.attack(CHAINS[this.sequenceIndex++%CHAINS.length]);
    }
    return this.attack(this.nextGround(input));
  }

  private actionStep(dt:number,input:Controls):void {
    this.wallCounter=Math.max(0,this.wallCounter-dt);
    this.counter=Math.max(0,this.counter-dt);
    if (this.edge.attacking&&this.deck.done) {
      this.edge.end();
      if (this.rebound&&this.state==='skate'&&!this.movement.aiming) this.deck.play('hitStop',.031);
      this.rebound=false;
    }
    if (this.queued) {
      this.queueAge-=dt;
      if (this.queueAge<=0) this.queued=null;
    }
    this.held=input.attacking?this.held+dt:0;
    if (input.attackPressed||input.thrustPressed||input.parryPressed) {
      if (input.attackPressed) {
        this.repeated=this.time-this.lastPress<.493?this.repeated+1:1;
        this.lastPress=this.time;
      }
      this.queued=input.parryPressed?'parry':input.thrustPressed?'point':
        this.repeated>=3?'chain':'attack';
      if (this.repeated>=3) this.repeated=0;
      this.queueAge=BUFFER;
      this.voluntary++;
    }
    if (this.queued) this.tryRequest(this.queued,input);
    else if (this.held>=.28&&this.changeable()) this.tryRequest('chain',input);
    if (input.inspectPressed) this.inspect();
  }

  private locomotion():string {
    const p=this.movement;
    if (!this.alive) return 'death';
    if (p.aiming) return 'dashHold';
    switch (p.state) {
      case 'air':return 'fall';
      case 'dash':return 'dashRelease';
      case 'grapple':return 'grappleReel';
      case 'surf':return p.bankSide<0?'surfL':'surfR';
      case 'wallrun':return p.wallSide<0?'wallL':'wallR';
      case 'slide':return 'slide';
      case 'skate': {
        if (p.speed<(this.deck.name==='idle'?.86:.42)) return 'idle';
        return p.speed<(this.deck.name==='skate'?8.1:9.12)?'run':'skate';
      }
      default:return 'idle';
    }
  }

  private transition(next:string,mix:number):void {
    if (this.deck.name===next&&!this.deck.done) return;
    this.deck.play(next,mix);
  }

  /** Actions own the hands, not the legs. Traversal and collision always
   * run, even in presentation poses. Hard movement beats pre-empt inspection
   * on the same tick. A locomotion change cannot cancel a live attack. */
  private bodyStep(input:Controls):void {
    const p=this.movement,d=this.deck;
    if (this.edge.attacking||d.name==='deflect'&&!d.done) return;
    if (p.dashNow) {
      this.replace('dash','dashRelease',.047);
      return;
    }
    if (p.aiming) {
      if (d.name!=='dashHold') this.replace('dash','dashHold',.089);
      return;
    }
    if (p.hookNow) {
      this.replace('grapple','grappleThrow',.045);
      return;
    }
    if (p.jumpNow) {
      this.replace('jump','jump',.05);
      return;
    }
    if (this.inspection.active) {
      let cause:InspectStop|null=null;
      if (input.jumpPressed) cause='jump';
      else if (input.dashPressed) cause='dash';
      else if (p.onWall) cause='wallrun';
      else if (p.hooked) cause='grapple';
      else if (p.state==='surf'||p.state==='slide') cause=p.state;
      else if (d.done) cause='complete';
      if (cause) this.replace(cause,this.locomotion(),cause==='complete'?.121:.063);
      return;
    }
    if (p.onWall) {
      this.transition(this.locomotion(),.085);
      return;
    }
    if (p.hooked) {
      if (d.name!=='grappleThrow'||d.done) this.transition('grappleReel',.08);
      return;
    }
    if (p.state==='slide'||p.state==='surf') {
      this.transition(this.locomotion(),.09);
      return;
    }
    if (p.landNow>2.39) {
      this.transition(p.landNow>12.37?'landHard':'land',.046);
      return;
    }
    if (!d.done&&!d.clip.loop) {
      if (d.name==='jump'&&p.state==='air') return;
      if (d.name==='dashRelease') return;
      if (d.name==='respawn'||d.name==='draw') {
        if (p.speed<.9||d.progress<d.clip.recovery) return;
      } else if ((d.name==='land'||d.name==='landHard'||d.name==='hitStop')&&d.progress<.89) return;
    }
    this.transition(this.locomotion(),p.state==='air'?.114:.144);
  }

  private pace():number {
    switch(this.deck.name) {
      case 'run':return clamp(this.speed/7.85,.53,1.16);
      case 'skate':return clamp(this.speed/15,.791,1.384);
      case 'wallL':case 'wallR':return clamp(this.speed/14.6,.65,1.44);
      case 'surfL':case 'surfR':return clamp(this.speed/21.6,.81,1.36);
      case 'slide':return clamp(this.speed/14.4,.67,1.27);
      case 'fall':return 1+clamp(-this.velocity.y*.008,-.064,.18);
      default:return 1;
    }
  }

  step(dt:number,input:Controls):void {
    this.time+=dt;
    if (input.retry) {
      this.retry();
      return;
    }
    if (!this.alive) {
      this.recover=Math.max(0,this.recover-dt);
      this.deck.advance(dt);
      this.edge.sample(dt,this.deck);
      this.response.step(dt,this.movement,input,false,false);
      if (this.recover<1e-7) this.respawn(this.checkpoint);
      return;
    }
    const p=this.movement;
    p.look(input);
    this.actionStep(dt,input);
    const extra=this.edge.displacement(dt,this.deck.time,input.dashPressed||input.grapplePressed);
    this.lastMode=p.state;
    if (p.capsule.grounded) this.lastGroundSpeed=p.speed;
    p.capsule.traffic.watch(this.services.enemies?.list());
    p.step(dt,input,extra);
    if (p.inVoid()) {
      this.kill('void',zero);
      return;
    }
    this.bodyStep(input);
    this.deck.advance(dt,this.pace());
    if (this.inspection.active) this.cinematic+=dt;
    this.edge.sample(dt,this.deck);
    if (this.blade.active) this.contactSeconds+=dt;
    this.response.step(dt,p,input,this.inspection.active,this.edge.attacking||this.deflecting);
  }

  report() {
    const p=this.movement;
    return {alive:this.alive,state:this.state,speed:this.speed,slowMo:this.slowMo,
      position:{...this.position},eye:{...this.eye},velocity:{...this.velocity},forward:{...this.forward},
      yaw:this.yaw,pitch:this.pitch,time:this.time,checkpoint:p.checkpoint.id,
      deaths:this.deaths,respawns:this.respawns,grounded:p.capsule.grounded,deflecting:this.deflecting,
      attacks:this.committed,kills:this.cuts,guards:this.guards,returns:this.deflects,counter:this.counter,
      movement:p.report(),blade:this.edge.state(),motion:this.deck.state(),
      inspect:{...this.inspection.state(),cancellations:this.cancellations,total:this.cinematic},
      coordination:{held:this.held,queued:this.queued,remaining:this.queueAge,manual:this.voluntary,
        previous:this.lastMode,groundSpeed:this.lastGroundSpeed,contactSeconds:this.contactSeconds},
      life:{cause:this.cause,at:{...this.lastDeath},from:{...this.fatalDirection},falls:this.falls,retries:this.retries,
        remaining:this.recover,recovery:this.latestRecovery,deathAt:this.diedAt,transition:this.phase},
      feedback:this.response.state()};
  }
  dispose():void {this.movement.dispose();}
}
