import {SLAM} from '../combat/front';
import type {GameEvents,Vec3} from '../shared/contracts';
import type {Context} from '../viewmodel/render';
import {copy,point} from './math';

/** Never advertise an expanding front as a return opportunity. The
 * intercept glyph appears on top of the floor warning, not instead of
 * it. The listener has a full normal guard lead before first contact.
 * Quantize each phase separately as the actor's state machine does. */
const ticks=(seconds:number)=>Math.ceil(seconds*120-1e-7)/120;
export class FloorWarning {
  readonly at=point();
  actor=-1;
  lead=0;
  direct=0;
  ground=0;
  expires=0;
  private tone=false;
  enter(e:GameEvents['enemy:windup'],now:number):void {
    if (e.kind!=='slam') return;
    this.actor=e.enemyId;copy(this.at,e.at);
    const transition=now+ticks(e.duration);
    // Baked offsets are absolute from the event, not relative to the
    // wind→attack transition. Round each timestamp only once. Legacy
    // actors still quantize their two independent clocks separately.
    this.direct=e.descending!==undefined&&Number.isFinite(e.descending)&&e.descending>=0?
      now+ticks(e.descending):transition+ticks(SLAM.attack*SLAM.descending);
    this.lead=this.direct-20/120;
    this.ground=e.touch!==undefined&&Number.isFinite(e.touch)&&e.touch>this.direct-now?
      now+ticks(e.touch):transition+ticks(SLAM.attack*SLAM.ground);
    this.expires=this.ground+SLAM.spread+.031;
    this.tone=false;
  }
  touch(id:number,at:Vec3,now:number):void {
    if (id!==this.actor) return;
    this.ground=now;
    this.expires=now+SLAM.spread+.031;
    copy(this.at,at);
  }
  cancel(id=this.actor):void {
    if (id===this.actor) this.actor=-1;
  }
  visible(now:number):boolean {return this.actor>=0&&now<this.expires;}
  intercept(now:number):boolean {
    return this.visible(now)&&now+1e-8>=this.lead&&now+1e-8<this.ground;
  }
  ring(now:number):boolean {
    if (!this.intercept(now)||this.tone) return false;
    this.tone=true;
    return true;
  }
  state(now:number) {
    return {actor:this.actor,visible:this.visible(now),intercept:this.intercept(now),
      direct:this.direct,ground:this.ground,expires:this.expires};
  }
}

/** Bind the actual gameplay and test observers to the same event order.
 * A broken shell leaves its actor alive but changes the director's mode
 * to recoil in that tick, before it can send a landing. Clearing the
 * threatening actor here also suppresses a not-yet-due guard prompt.
 * An unrelated cut or a return against another actor must do neither.
 */
export function listenForFront(ctx:Context,attack:FloorWarning,now:()=>number):void {
  const on=<K extends keyof GameEvents>(name:K,fn:(e:GameEvents[K])=>void)=>{
    ctx.scope.add(ctx.events.on(name,fn),'player/warning/'+name);
  };
  on('enemy:windup',e=>attack.enter(e,now()));
  on('enemy:strike',e=>{if (e.kind==='slam') attack.touch(e.enemyId,e.at,now());});
  on('enemy:cut',e=>{if (e.armourBroken) attack.cancel(e.enemyId);});
  on('enemy:killed',e=>attack.cancel(e.enemyId));
  on('player:respawn',()=>attack.cancel());
  on('player:death',()=>attack.cancel());
  on('player:deflect',e=>{
    if (e.enemyId===attack.actor&&attack.intercept(now())) attack.cancel(e.enemyId);
  });
}
