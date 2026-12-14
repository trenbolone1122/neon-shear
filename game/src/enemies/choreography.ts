import {Vector3} from 'three/webgpu';
import type {WorldApi,Vec3} from '../shared/contracts';
import {Playback} from './playback';
import {Plants} from './plant';
import {Tracking} from './tracking';
import {attackFor,type AttackWindow} from './attack';
import type {MotionBank,Side} from './capture';
import type {Joints} from './joints';
import type {Gesture} from './motion';

const tau=Math.PI*2;
const clamp=(x:number,a:number,b:number)=>Math.max(a,Math.min(b,x));
const unit=(t:number)=>clamp(t,0,1);
const ease=(t:number)=>unit(t)**2*(3-2*unit(t));
const wrap=(x:number)=>Math.atan2(Math.sin(x),Math.cos(x));
const v=()=>new Vector3();
const forward=(x:number,z:number)=>Math.atan2(-x,-z);
const movement=(id:string)=>id==='walk'||id==='run'||id==='left'||id==='right'||id==='back'||
  id==='unplatedWalk'||id==='unplatedRun';

type Reaction='parry'|'fracture'|'hit';
type Act='idle'|'alert'|'turn'|'move'|'attack'|'recoil'|'fall'|'coast';

/** One cursor per persistent actor, not one per LOD, material or
 * simulation slot. Clips are read lazily from immutable shared banks.
 * Input commands select a capture, the extracted track supplies the
 * actual travel and the caller accepts or clips it against the level. */
export class Choreography {
  readonly play:Playback;
  readonly plants:Plants;
  readonly tracking=new Tracking();
  readonly delta=v();
  private readonly smooth=v();
  private readonly home=v();
  private actual=0;
  private captured=0;
  private steering=0;
  private orbit=0;
  private turnScale=1;
  private turnLeft=0;
  private actionScale=1;
  private walk=false;
  private run=false;
  private pending=false;
  private lastIdle='idleA';
  private idleCycle=0;
  private idleRate=1;
  private yawStep=0;
  private descent=0;
  private steps=0;
  private turns=0;
  private leapHeight=0;
  private waitForGround=false;
  private retiring=false;
  private coastTime=0;
  private phase=0;
  private serial=0;
  private lockLine=0;
  private handoff=0;
  private drift=0;
  private visualTime=0;
  private sampled=false;
  act:Act='idle';
  contact:AttackWindow|null=null;
  constructor(readonly rig:Joints,readonly bank:MotionBank,readonly gesture:Gesture,phase:number) {
    this.play=new Playback(bank);
    this.plants=new Plants(rig);
    this.reset(phase);
  }
  get optical():boolean {return this.bank.role==='gunner'||this.bank.role==='sniper';}
  get inAction():boolean {return this.act==='attack'||this.act==='fall';}
  get inTurn():boolean {return this.act==='turn';}
  get inAlert():boolean {return this.act==='alert';}
  get age():number {return this.play.seconds;}
  get landed():boolean {
    return !!this.contact&&this.play.seconds+1e-8>=this.contact.land;
  }
  get verticalSpeed():number {return this.descent;}
  get canAttack():boolean {
    return (!this.inAlert||this.play.phase>.54)&&(!this.inTurn||this.play.phase>.879)&&!this.inAction;
  }
  reset(phase:number):void {
    this.phase=phase;
    this.lastIdle=phase>=Math.PI&&this.bank.clips.has('idleB')?'idleB':'idleA';
    this.idleRate=.969+.053*Math.sin(phase*1.376);
    this.play.restart(this.lastIdle,this.bank.get(this.lastIdle).duration*((phase/tau+.237)%1));
    this.plants.clear();this.tracking.reset();
    this.smooth.setScalar(0);this.delta.setScalar(0);
    this.turnScale=this.actionScale=1;
    this.actual=this.captured=this.steering=this.orbit=this.turnLeft=0;
    this.idleCycle=this.yawStep=this.descent=this.steps=this.turns=this.leapHeight=0;
    this.serial=this.lockLine=this.handoff=this.drift=this.visualTime=this.coastTime=0;
    this.waitForGround=this.retiring=this.sampled=false;
    this.pending=this.walk=this.run=false;
    this.act='idle';this.contact=null;
  }
  choose(broken:boolean,count:number):AttackWindow {
    let name='attackA';
    if (this.bank.role==='shield'&&broken) {
      name=count%2&&this.bank.clips.has('attackC')?'attackC':'attackB';
    } else if (this.bank.role==='brute'&&count%3===2) {
      // Two planted blows between jumping variants. The next invitation
      // distance is recomputed using the selected clip, not attack A.
      const variant=count%6===2?'attackB':'attackC';
      if (this.bank.clips.has(variant)) name=variant;
    } else if (this.bank.role==='blade') {
      // Thrust Slash is the capture with a real forward step. Lead
      // each exchange with that closer; the short outward sweep and
      // high cut belong on the second beat, never out of a sprint.
      const variant=count%2===0?'attackC':count%4===1?'attackA':'attackB';
      if (this.bank.clips.has(variant)) name=variant;
    } else if (this.bank.role==='leaper'&&count>0) {
      const variant=count%4===1?'attackB':count%4===3?'attackC':'attackA';
      if (this.bank.clips.has(variant)) name=variant;
    }
    return attackFor(this.rig.chassis,this.bank.get(name));
  }
  private moveYaw(goal:number,budget:number):void {
    this.rig.yaw+=clamp(wrap(goal-this.rig.yaw),-budget,budget);
  }
  private playIdle(fade:number):void {
    const p=this.play;
    if (this.act!=='idle'&&this.act!=='coast') {
      this.act='idle';
      this.idleCycle=0;
      const start=((this.phase/tau+this.serial*.1817)%1)*this.bank.get(this.lastIdle).duration;
      p.cross(this.lastIdle,fade,false,false,start);
    }
    if (p.cycles>this.idleCycle&&p.blend===1) {
      if (this.bank.clips.has('idleB')) {
        this.lastIdle=this.lastIdle==='idleA'?'idleB':'idleA';
        p.cross(this.lastIdle,.39);
      } else this.idleCycle=p.cycles;
    }
  }
  alert():void {
    if (this.inAction||this.act==='recoil'||this.act==='coast'||!this.bank.clips.has('alert')) return;
    this.play.cross('alert',.154,false,true);
    this.walk=this.run=false;this.act='alert';
  }
  private pivot(error:number):boolean {
    const abs=Math.abs(error);
    const extent=abs>2.291?180:90;
    const name=(error>0?'turnL':'turnR')+extent;
    const track=this.bank.clips.get(name);
    if (!track||track.turn*error<=.17||track.meta.loop) return false;
    this.play.cross(name,.141,false,true);
    this.turnScale=clamp(error/track.turn,.73,1.319);
    this.turnLeft=error;
    this.act='turn';
    this.walk=this.run=false;
    this.turns++;
    return true;
  }
  private advance(dt:number,rate:number,steer=0,scale=1):void {
    const p=this.play,r=this.rig;
    this.home.copy(r.foot);
    p.advance(dt,rate);
    p.displacement(this.delta,r.yaw,r.size,steer);
    this.captured+=Math.hypot(p.delta.x,p.delta.z)*r.size;
    this.delta.multiplyScalar(scale);
    this.yawStep=p.delta.yaw;
    if (this.act==='turn') {
      const lower=Math.min(-.007,this.turnLeft),upper=Math.max(.007,this.turnLeft);
      this.yawStep=clamp(this.yawStep*this.turnScale,lower,upper);
      this.turnLeft-=this.yawStep;
    }
    r.yaw+=this.yawStep;
    this.sampled=true;
  }
  /** Select the nearest authored sector with hysteresis. Match travel
   * by changing cadence, not by running the body at its nominal speed
   * and dragging the root behind a separately integrated velocity. */
  navigate(dt:number,velocity:Vector3,yaw:number,turn:number,broken:boolean,unaware=false):void {
    const r=this.rig,p=this.play;
    this.contact=null;
    this.smooth.lerp(velocity,1-Math.exp(-dt*13.4));
    const speed=this.smooth.length(),error=wrap(yaw-r.yaw);
    const continueAlert=this.inAlert&&!p.finished&&p.phase<.921;
    if (continueAlert) {
      this.moveYaw(yaw,turn*.513*dt);
      this.advance(dt,1);
      return;
    }
    const retained=this.inTurn&&!p.finished&&p.phase<.929&&Math.abs(error)>.103;
    const threshold=speed>.661?1.274:.912;
    if (retained||Math.abs(error)>threshold&&this.pivot(error)) {
      this.advance(dt,clamp(1+Math.abs(error)*.122,.975,1.373));
      return;
    }
    this.moveYaw(yaw,turn*dt);
    this.walk=speed>(this.walk?.147:.274);
    if (!this.walk) {
      this.run=false;
      this.playIdle(.171);
      this.advance(dt,this.idleRate,this.steering);
      this.steering*=Math.exp(-dt*13);
      return;
    }
    const walkSpeed=this.bank.get('walk').speed*r.size;
    const runSpeed=this.bank.get('run').speed*r.size;
    const centre=walkSpeed+(runSpeed-walkSpeed)*.429;
    this.run=speed>centre+(this.run?-.193:.219);
    const heading=forward(this.smooth.x,this.smooth.z);
    const bearing=wrap(heading-r.yaw);
    let id=p.sector(bearing,this.run);
    if (unaware&&id==='walk'&&this.bank.clips.has('patrol')) id='patrol';
    if (broken&&(id==='walk'||id==='run')) {
      const unplated=id==='walk'?'unplatedWalk':'unplatedRun';
      if (this.bank.clips.has(unplated)) id=unplated;
    }
    if (id!==p.name) {
      const stride=movement(p.name);
      this.handoff=this.steering;
      p.cross(id,stride?.144:.183,stride);
    }
    this.act='move';
    const nominal=p.track.speed*r.size;
    if (nominal<.01) throw Error('No extracted root travel for '+this.bank.role+'/'+p.name);
    const cadence=clamp(speed/nominal,.537,1.361);
    const warp=clamp(speed/(cadence*nominal),.727,1.113);
    this.orbit=wrap(bearing-p.track.bearing);
    // A heading change is blended with the old track rather than
    // reorienting the outgoing stride toward a brand-new nav corner.
    const amount=p.blend<1?p.blend:1;
    const newSteer=this.handoff+wrap(this.orbit-this.handoff)*amount;
    this.steering+=clamp(wrap(newSteer-this.steering),-dt*9.41,dt*9.41);
    this.steering=wrap(this.steering);
    this.advance(dt,cadence,this.steering,warp);
  }
  /** Cut at the warning marker. `pending` makes this a zero-duration
   * first evaluation: the warning and the held wind frame are tick 0.
   * No extra tick is added for lock, active, fire or recovery changes. */
  begin(attack:AttackWindow,range:number):void {
    this.contact=attack;
    this.serial++;
    this.actionScale=attack.warp(range);
    this.play.cross(attack.clip.name,Math.min(.163,attack.duration*.429),false,true,attack.wind);
    this.act='attack';this.pending=true;
    this.walk=this.run=this.waitForGround=false;
    this.smooth.setScalar(0);this.descent=this.leapHeight=0;
  }
  /** Fixed lane for the isolated retarget stage. Use the actual motion
   * player, heading and root extraction, with no AI acceleration. */
  lane(id:string,dt:number):void {
    if (this.play.name!==id) {
      this.play.restart(id);
      this.act='move';this.contact=null;
    }
    this.advance(dt,1);
  }
  perform(dt:number,yaw:number,turn:number):void {
    const w=this.contact!,p=this.play;
    const step=this.pending?0:dt;
    this.pending=false;
    if (!this.waitForGround&&p.seconds<w.lock-1e-7) this.moveYaw(yaw,turn*dt);
    const steer=this.steering*(1-p.blend);
    this.advance(step,1,steer,this.actionScale);
    const airborne=this.bank.role==='leaper';
    if (airborne) {
      const height=w.vault(p.seconds,p.pose.root.y);
      const speed=step>0?(this.leapHeight-height)/step:0;
      // Keep a short derivative envelope: the fractional last interval
      // can be a very thin slice of the descent into leg compression.
      this.descent=Math.max(0,speed,this.descent*Math.exp(-dt*6.97));
      this.leapHeight=height;
      this.gesture.vault=height;
    }
  }
  react(kind:Reaction,direction?:Vec3):void {
    const p=this.play,r=this.rig;
    if (kind==='parry'&&this.bank.role==='leaper'&&this.inAction&&!this.landed) {
      // Do not cross from a free-falling root to a grounded recoil.
      // Finish the same airborne arc, suppress its contact and branch
      // to the captured parry reaction the instant the ankles settle.
      this.act='fall';this.waitForGround=true;
      return;
    }
    let name=kind==='parry'?'parry':'hitFront';
    if (kind==='fracture'&&this.bank.clips.has('break')) name='break';
    else if (direction&&kind!=='parry') {
      const bearing=wrap(forward(-direction.x,-direction.z)-r.yaw);
      const abs=Math.abs(bearing);
      name=abs>2.34?'hitBack':abs<.79?'hitFront':bearing>0?'hitLeft':'hitRight';
    }
    if (!this.bank.clips.has(name)) name='stagger';
    p.cross(name,kind==='parry'?.092:.117,false,true);
    this.act='recoil';this.waitForGround=this.pending=false;
    this.contact=null;this.gesture.vault=0;
    this.walk=this.run=false;this.smooth.setScalar(0);
    this.steering=0;
  }
  recoil(dt:number):void {
    if (this.waitForGround) this.perform(dt,this.rig.yaw,0);
    else this.advance(dt,1);
  }
  finish():void {
    this.contact=null;
    this.playIdle(.211);
    this.steering=0;
    this.gesture.vault=0;
  }
  coast():void {
    this.play.cross(this.lastIdle,.239);
    this.retiring=true;this.coastTime=0;this.act='coast';this.contact=null;
    this.smooth.setScalar(0);
    this.walk=this.run=this.waitForGround=this.pending=false;
  }
  /** Idle phase advances for an unassigned watch even outside the
   * frustum. Sample only on display or agency transfer. The instant of
   * handoff belongs to this same clip and exact fractional phase. */
  driftBy(dt:number):void {
    this.drift+=dt*this.idleRate;
  }
  sampleIdle(alpha:number,dt:number,resume:boolean):void {
    const r=this.rig,p=this.play;
    if (!this.drift) return;
    if (this.contact||!p.track.meta.loop) throw Error('A remote actor still holds a combat clip');
    const t=this.drift-(1-alpha)*dt*this.idleRate;
    const seconds=(p.seconds+Math.max(0,t))%p.track.duration;
    if (resume) {
      p.seek(seconds);p.apply(r);
      this.plants.clear();this.tracking.reset();
      this.drift=this.visualTime=0;
    } else {
      if (this.visualTime===t) return;
      this.visualTime=t;
      p.track.sample(seconds,p.pose);p.apply(r);
    }
    r.remember();
  }
  apply(dt:number,world:WorldApi|null):void {
    const r=this.rig,p=this.play,g=this.gesture;
    if (!this.sampled) {
      p.advance(dt,this.idleRate);
    }
    this.sampled=false;
    p.apply(r);
    if (g.vault>0) {
      // Unit's foot/body locator also carries the airborne height so
      // collision, target cones and debris see the same world-space
      // centre. Strip that component from the captured pelvis once.
      const fromTrack=this.act==='coast'?1-p.blend:1;
      r.get('root').p.y-=g.vault*fromTrack/r.size;
    }
    const w=this.contact;
    let look=1,optic=0,lower=1;
    if (w) {
      const t=p.seconds,prep=ease((t-w.wind)/Math.max(.011,w.lock-w.wind));
      const recovery=ease((t-w.recover)/w.rest);
      const busy=prep*(1-recovery);
      look=this.optical?1:1-busy;
      lower=this.optical?1:1-busy;
      if (this.optical) {
        // The beam owns the line through the fixed step which fires it.
        // Continuing to pin the optics over the recovery interval would
        // procedurally cancel the shoulder give and climb in the capture.
        const released=ease((t-w.contact-.009)/.054);
        optic=prep*(1-released);
      }
    } else if (this.act==='recoil'||this.act==='turn') look=1-p.blend;
    this.lockLine=optic;
    this.plants.update(p,world,dt,lower,g.vault);
    this.tracking.apply(r,g,dt,look,optic);
    if (this.retiring) {
      // Hand over the *same* idle phase to remote rendering. Allow the
      // remaining stance and eye corrections to decay under the blend
      // rather than removing them all when the slot is released.
      this.coastTime+=dt;
      const resume=ease(this.coastTime/.243);
      r.get('root').p.lerp(p.pose.root,resume);
      for (let j=0;j<r.count;j++) r.origins[j].q.slerp(p.pose.q[j],resume);
      if (resume>=1&&p.blend>=1) {
        this.retiring=false;this.act='idle';
        this.steering=this.drift=this.visualTime=0;
        this.plants.clear();this.tracking.reset();
      }
    }
    r.build();
  }
  record():void {
    this.actual+=Math.hypot(this.home.x-this.rig.foot.x,this.home.z-this.rig.foot.z);
  }
  step(side:Side):boolean {
    const present=this.play.fired(side);
    if (present) this.steps++;
    return present;
  }
  state() {
    return {act:this.act,player:this.play.state(),phaseOffset:this.phase,steer:this.steering,
      sourceTravel:this.captured,acceptedTravel:this.actual,turns:this.turns,
      steps:this.steps,actionScale:this.actionScale,tracking:this.tracking.correction,locked:this.lockLine,
      vertical:this.descent,air:this.leapHeight,braceMiss:this.tracking.miss,footholds:this.plants.state(),
      strike:this.contact?{id:this.contact.clip.name,markers:this.contact.clip.meta.events,
        range:this.contact.range,gap:this.contact.gap,point:this.contact.footprint.toArray()}:null};
  }
}
