import type {District,Section} from '../world/blueprint';
import {districts,localStation,localX} from '../world/blueprint';
import type {Pilot} from '../player/pilot';
import {clamp} from '../player/math';

export const two=(value:number)=>String(Math.floor(value)).padStart(2,'0');
export function chronometer(time:number):string {
  const ticks=Math.max(0,Math.floor(time*100+1e-6));
  return two(ticks/6000)+':'+two((ticks%6000)/100)+'.'+two(ticks%100);
}

export type Cue = 'forward'|'backward'|'jump'|'crouch'|'left'|'right'|'bank'|
  'grapple'|'attack'|'parry'|'inspect'|'dash'|'look'|'';

/** A slot in the signal rail, always expressed as a logical action rather
 * than as keycap text. This is important for a rebound movement axis and
 * for players changing from keyboard to pad while a cue is on screen. */
export class Guidance {
  action:Cue='';
  message='';
  section:Section;
  along=0;
  outside=0;
  metres=0;
  private previous=-1;
  private choice=-1;
  private best=Infinity;
  private next=-1;
  private elapsed=0;
  private launch=0;
  private strafe=0;
  private entered=0;

  constructor(readonly city:District) {this.section=city.sections[0];}

  reset():void {
    this.choice=this.previous=this.next=-1;
    this.elapsed=this.launch=this.strafe=this.entered=0;
    this.section=this.city.sections[0];
    this.set('','');
  }

  get sector():string {return districts[this.section.district];}
  get lastRoom():boolean {return this.section.type==='finish';}
  get nearExit():boolean {return this.lastRoom&&this.along>this.section.length*.81;}

  /** Stationing is measured in the site's own local frame. At a right
   * angle the outgoing pier is closer than the incoming extension. At a
   * stacked crossing the vertical component disambiguates both routes. */
  private consider(q:Section,pilot:Pilot):void {
    const p=pilot.position;
    const along=localStation(q,p.x,p.z);
    const a=Math.max(0,-along,along-q.length);
    const x=localX(q,p.x,p.z);
    const b=Math.max(0,Math.abs(x)-q.width*.5);
    const elevation=q.origin.y+q.rise*clamp(along/q.length,0,1);
    const height=Math.max(0,Math.abs(pilot.movement.foot-elevation)-3.4);
    const error=a*a+1.75*b*b+.56*height*height;
    if (error>=this.best) return;
    this.best=error;
    this.choice=q.id;
    this.along=along;
    this.outside=x;
    this.metres=Math.max(0,q.distance+q.travel*clamp(along/q.length,0,1));
  }

  private locate(pilot:Pilot):void {
    const gate=this.city.checkpoints[pilot.checkpoint.id];
    const sections=this.city.sections;
    const start=gate?.section??0;
    this.best=Infinity;
    // Ordinarily this covers less than a tenth of the district. A free
    // camera test or a long airborne bypass may have left that window.
    for (let i=Math.max(0,start-2);i<=Math.min(start+5,sections.length-1);i++) this.consider(sections[i],pilot);
    if (this.best>.05) for (const q of sections) this.consider(q,pilot);
    if (this.choice!==this.previous) {
      this.entered=this.elapsed;
      this.previous=this.choice;
      this.section=sections[Math.max(0,this.choice)];
      this.next=this.choice+1;
    }
  }

  private set(action:Cue,message:string):void {
    this.action=action;
    this.message=message;
  }

  private obstacle(q:Section,p:Pilot,metres:number):void {
    const movement=p.movement;
    const running=movement.speed>8;
    if (q.branch&&Math.abs(this.outside)>q.width*.64) {
      this.set('jump','Cross the relief line');
      return;
    }
    switch (q.type) {
      case 'jump':
        if (movement.airborne) return;
        if (!running&&metres>3) this.set('forward','Build speed before the gap');
        else this.set('jump',metres>2.3?'Jump at the lip':'Jump now');
        return;
      case 'wall':
        if (movement.onWall) this.set('jump','Kick away from the wall');
        else if (!movement.airborne&&metres>2.55)
          this.set('jump',q.side<0?'Jump toward the left wall':'Jump toward the right wall');
        else this.set(q.side<0?'left':'right','Lean into the wall');
        return;
      case 'dash':
        if (movement.dashing||!movement.available) return;
        if (!movement.airborne) this.set('jump','Jump, then dash across');
        else this.set('dash','Hold to aim, release to dash');
        return;
      case 'grapple':
        if (movement.hooked) this.set('grapple','Release to carry speed');
        else if (movement.nearest) this.set('grapple','Hold to reel in');
        else this.set('look','Look up toward the amber node');
        return;
      case 'surf':
        if (movement.capsule.surfing) this.set(movement.bankSide<0?'left':'right','Press into the bank');
        else this.set('bank','Strafe onto a bank');
        return;
      case 'slide':
        if (metres>-q.length*.56&&!movement.capsule.crouched) this.set('crouch','Slide under the gate');
        return;
      case 'turn':
        this.set('look',q.turn<0?'Turn left at the gantry':'Turn right at the gantry');
        return;
    }
  }

  update(p:Pilot):void {
    this.elapsed=p.seconds;
    this.locate(p);
    this.set('','');
    if (!p.alive||p.inspection.active) return;
    const m=p.movement,q=this.section;
    if (m.aiming) return this.set('dash','Release to dash');
    if (m.hooked) return this.set('grapple','Release to carry speed');
    if (m.onWall) {
      if (q.length-this.along<10) this.set('jump','Kick away from the wall');
      return;
    }
    if (m.dashing) return;
    if (m.capsule.surfing && this.elapsed-this.entered<1.58)
      return this.set(m.bankSide<0?'left':'right','Press into the bank');
    if (p.counterReady) return this.set('attack','Counter');
    const ahead=this.city.sections[this.next];
    const remain=q.length-this.along;
    if (q.type==='jump'||q.type==='wall'||q.type==='grapple'||q.type==='dash'||q.type==='surf'||
       q.type==='slide'||q.type==='turn') {
      if (q.turn&&Math.cos(q.exitYaw-p.yaw)>.85) return;
      this.obstacle(q,p,-this.along);
      return;
    }
    if (ahead&&remain<Math.max(12,Math.min(21,p.speed*1.12))) {
      this.obstacle(ahead,p,remain);
      if (this.action) return;
    }
    if (m.nearest) return this.set('grapple','Hold to reel in');
    if (q.id===0&&p.speed<1) {
      if (p.seconds<4.15&&!p.inspection.count) this.set('inspect','Inspect katana');
      else if (p.seconds<9.76) this.set('forward','Hold to skate');
    }
    if (q.id===2&&p.services.enemies&&this.along<q.length*.64&&!p.edge.attacking)
      this.set('attack','Cut  /  Hold for combo');
  }

  state() {
    return {district:this.sector,section:this.section.id,along:this.along,offset:this.outside,metres:this.metres,
      action:this.action,message:this.message};
  }
}
