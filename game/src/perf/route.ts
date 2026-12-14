import {at,districts,type District} from '../world/blueprint';
import type {AnyRecord} from './marks';

export type Command=[string,...Array<number|string|boolean>];
export type Cue={tick:number;call?:Command;input?:Record<string,number>};
export type Leg={title:string;ticks:number;cues:Cue[]};
const call=(tick:number,...args:Command):Cue=>({tick,call:args});
const press=(tick:number,input:Record<string,number>):Cue=>({tick,input});
const origin=()=>call(0,'player.place',0,0,0,0,-.082);
const inspect=(name:string,seconds:number):Leg=>({
  title:'inspect-'+name,ticks:Math.round((seconds+.2)*120),
  cues:[origin(),call(1,'player.inspect',name)]
});

/** A sequence of short reproducible traversals, not a rail camera. The
 * controller and AI still advance in Kiln fixed(); the only inputs are the
 * registered commands and action map. A relocation is declared at every
 * leg boundary, never edited out of the cost distribution. */
export function itinerary(plan:District,extras=true):Leg[] {
  const parcel=plan.solids.find(s=>s.section===0&&s.surface.kind==='breakable');
  const rope=plan.sections.find(s=>s.type==='grapple');
  if (!parcel||!rope) throw new Error('District no longer contains benchmark anchors');
  const p=parcel.origin,r=at(rope,0,0,-1.36);
  const legs:Leg[]=[
    {title:'launch',ticks:136,cues:[origin()]},
    {title:'dash-skate',ticks:246,cues:[origin(),press(0,{forward:1}),
      press(36,{jump:1}),press(46,{jump:0}),press(61,{dash:1}),press(74,{dash:0})]},
    {title:'parcel',ticks:102,cues:[call(0,'player.place',p.x,p.y-parcel.size.y*.5,p.z+2.4,0,-.402),
      call(18,'player.attack','overhead')]},
    {title:'first-fight',ticks:674,cues:[
      call(0,'world.teleport',2),call(0,'player.place',-1.646,0,-49.36,0,-.168),
      // Post-retarget benchmark. Keep the initial death and reset; tick
      // 274 is no longer playable in this animation set. The encounter
      // must still clear in real play and the door must reach full travel
      // inside the same 674-tick leg. No changes to the game controller.
      call(381,'player.look',.125,-.194),call(381,'player.attack','slashR'),
      call(416,'player.aimAt',3.075,1.23,-60.719),call(490,'player.deflect')]},
    // This is an independent fresh spawn, not a continuation of a
    // cleared encounter. Begin on the far side of the locked door. The
    // preceding leg, not this traversal, is the opening-gate measurement.
    {title:'wall-lift',ticks:232,cues:[
      call(0,'player.place',-1.455,0,-75,0,-.089,0,0,-15),press(0,{forward:1}),
      press(10,{jump:1}),press(21,{jump:0}),press(110,{jump:1}),press(121,{jump:0})]},
    {title:'court',ticks:157,cues:[call(0,'player.place',5.363,0,-103.943,0,-.08247),
      press(60,{forward:1})]},
    {title:'heavy',ticks:248,cues:[
      call(0,'world.teleport',6),call(0,'player.place',-4.7,0,-164.2,0,-.031),
      call(84,'player.look',.079,.163),call(84,'player.attack','slashL'),
      call(144,'player.look',-.024,-.023),call(144,'player.attack','slashR')]},
    {title:'counter-five',ticks:1421,cues:[
      // Real combat under the attack discriminator. No hidden despawn,
      // time scale, health override, synthetic signal or gate bypass.
      call(0,'world.teleport',43),call(0,'player.look',-3.042,.02),
      call(261,'player.deflect'),call(284,'player.look',-3.047,-.13),call(284,'player.attack','counter'),
      call(396,'player.look',3.045,-.019),call(396,'player.deflect'),
      call(500,'player.look',2.59,-.019),call(500,'player.deflect'),
      call(642,'player.look',2.93,-.02),call(642,'player.deflect'),call(934,'player.deflect'),
      call(952,'player.look',-3.129,-.062),press(976,{jump:1}),press(1025,{jump:0}),
      call(1025,'player.look',3.12,-.54),call(1025,'player.attack','slashR'),
      call(1098,'player.look',-3.126,-.04),call(1098,'player.attack','slashL'),
      call(1125,'player.aimAt',174.16,-10.4,-458.72),press(1125,{forward:1}),press(1185,{forward:0}),
      call(1244,'player.deflect')]},
    {title:'grapple',ticks:170,cues:[
      call(0,'player.place',r.x,r.y,r.z,rope.yaw,0,-rope.s*15,0,-rope.c*15),
      press(0,{forward:1,grapple:1}),press(144,{grapple:0})]},
    {title:'banks',ticks:288,cues:[
      call(0,'player.place',175.2,1.2,-226,-Math.PI,-.235,0,0,15),
      press(0,{forward:1}),press(144,{strafe:1})]},
    inspect('study',5.6),inspect('flourish',2.55),inspect('orbit',8.6)
  ];
  if (extras) {
    // One additional timed entry per authored district, including the
    // as-yet undecorated route skeletons, so new art inherits coverage.
    for (let i=1;i<districts.length;i++) {
      if (i===6) continue;
      const s=plan.sections.find(s=>s.district===i&&s.length>=12&&!s.turn&&!s.rise&&
        ['bridge','station','corridor','arena','deck','pier','finish'].includes(s.type));
      if (!s) continue;
      const e=at(s,0,0,.88);
      legs.push({title:'zone-'+i,ticks:100,cues:[
        call(0,'player.place',e.x,e.y,e.z,s.yaw,-.06,-s.s*14,0,-s.c*14),press(0,{forward:1})]});
    }
  }
  return legs;
}

export function drive(ctx:AnyRecord,legs:Leg[]) {
  const commands=ctx.modules.commands();
  const invoke=([key,...args]:Command)=>{
    const command=commands[key];
    if (typeof command!=='function') throw new Error('Unknown benchmark command: '+key);
    return command(...args);
  };
  let index=0,elapsed=0,cursor=0,finished=false;
  const failures:string[]=[];
  const events:AnyRecord[]=[];
  function step() {
    if (finished) return;
    if (elapsed>=legs[index].ticks) {
      index++;
      elapsed=cursor=0;
      if (index>=legs.length) {finished=true;return;}
    }
    const leg=legs[index];
    let dirty=false;
    if (!elapsed) {
      ctx.actions.clearInjected();
      dirty=true;
      if (index!==0) invoke(['ui.restart']);
    }
    while (cursor<leg.cues.length && leg.cues[cursor].tick===elapsed) {
      const q=leg.cues[cursor++];
      if (q.call) {
        const accepted=invoke(q.call)!==false;
        events.push({step:ctx.loop.clock.step,leg:leg.title,at:elapsed,command:q.call,accepted});
        if (!accepted) failures.push(leg.title+' @'+elapsed+' rejected '+q.call[0]);
      }
      if (q.input) {
        for (const [key,value] of Object.entries(q.input)) ctx.actions.inject(key,value);
        dirty=true;
      }
    }
    // Only re-poll when a scripted edge occurs mid-display-frame. No time
    // is advanced here. All consumed edges retain Kiln's endStep latch.
    if (dirty) ctx.actions.update(0);
    elapsed++;
  }
  return {
    step,failures,events,
    get name(){return legs[Math.min(index,legs.length-1)].title;},
    get absolute(){return elapsed;},
    get done(){return finished;},
    get length(){return legs.reduce((n,l)=>n+l.ticks,0);}
  };
}
