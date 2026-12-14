/**
 * The district is a folded channel, not a chain of portals. A player on a
 * maintenance roof can quite legitimately approach an exit from above or
 * from outside the pedestrian rail. Each seal therefore terminates at the
 * next channel divider or the perimeter of the playable volume. The returns
 * stop short of the two hairpins. Nothing seals the entry to an arena.
 *
 * There are no teleports or checkpoint-order hacks. Both movement sweeps
 * and line tests see the real position of the rising leaf. A parked leaf
 * lives entirely in the crown of the door and the fixed crown takes over
 * its collision. All pieces use metres, +X right, -Z down the channel.
 */
import type Rapier from '@dimforge/rapier3d-compat';
import type { GameEvents,Vec3 } from '../shared/contracts';
import { District,V,at,frame,rangeBox,type Section,type Solid } from './blueprint';
import { locate,part,setPiece } from './landing';

export const gateWidth=7.0,gateHeight=5.06,leafDepth=.766,leafHeight=5.238;
export const stroke=5.211,travelDuration=1.1,stopperTime=.1;
export const endClearance=3.147;
export const gateColour=0xff1a26,clearColour=0x19ffe8;
export const paintCodes=[0x416276,0x596372,0x935442,0x446771,0x905e42,0x66635f,0x597080,
  0x675649,0x39616e,0x81513e,0x406477,0xc4d4d2,0x633452,0xac6035] as const;
export const gateWidths=[21,25,25,23,21,24,28,22,27,26,34,30,24,44] as const;
export const gateFamilies=[0,2,1,3,2,0,3,1,0,2,3,1,2,3] as const;
export type GateEvent=GameEvents['world:gate'];
type State=GateEvent['state'];
type Switch={on:boolean};
type Range={min:Vec3;max:Vec3};
export interface LockAssembly {
  id:number;section:number;station:number;
  centre:Vec3;forward:Vec3;closedBounds:Range;
  /** Left and right ends of the outer energy curtain in the section frame. */
  left:number;right:number;
  /** The very last confrontation has a signal crown but NO shutter. */
  leaf:number;indicator:[number,number];wards:number[];
  red:Switch;clear:Switch;motion:{lift:number;stroke:number};
  state:State;elapsed:number;duration:number;
}

/** A fine, tensioned induction net, individually drawn by sectionBase.
 * These are real two-sided world solids even when approached from a
 * neighbouring roof or from a dash under the deck. Unlike a wall of
 * concrete, a charged cable net does not cast a weather or fog shadow. */
function ward(plan:District,q:Section,x:number,y:number,s:number,width:number,height:number,variant:number) {
  return plan.block(q,'ward',x,y,s,width,height,.157,'wall','energy',0x2f424c,variant);
}
function limits(plan:District) {
  const a=plan.sections[23],b=plan.sections[29],c=plan.sections[62],d=plan.sections[69];
  if(!a.turn||!b.turn||!c.turn||!d.turn) throw Error('Exit divider dimensions require all four hairpins');
  const west=(a.origin.x+b.end.x)/2,east=(c.origin.x+d.end.x)/2;
  const north=Math.max(a.origin.z,b.end.z)+11;
  const south=Math.min(c.origin.z,d.end.z)-1;
  return {west,east,north,south};
}
function dividers(plan:District) {
  const {west,east,north,south}=limits(plan);
  const lo=plan.boundsMin,hi=plan.boundsMax,cy=(lo.y+hi.y)/2,height=hi.y-lo.y+.312;
  const first=plan.sections[28],last=plan.sections[62],x=first.end.x-endClearance;
  // Each leg meets the next with a solid overlap. The northern reach
  // turns a corner 26 m behind the railhead, not through the turn itself.
  for(const [q,a,b,c,d] of [
    [first,west,north,west,hi.z+.2],
    [first,west,north,x,north],
    [last,east,lo.z-.2,east,south],
  ] as const) {
    const here=V((a+c)*.5,cy,(b+d)*.5);
    const reach=Math.hypot(c-a,d-b);
    plan.add(q,'ward',here,V(reach+.228,height,.157),'wall','energy',0x2b444b,
      a===c?Math.PI/2:0,4);
  }
  return {west,east,north};
}

function signal(plan:District,q:Section,gate:LockAssembly,green:boolean) {
  const flag=green?gate.clear:gate.red,colour=green?clearColour:gateColour;
  const variant=(gate.leaf?0:2)+(green?1:0);
  const mount=locate(q,0,0,gate.station);
  // Distinct supply rails along the lower and upper lip of the relay
  // cabinet. Both pieces stay solid in the unpowered condition; only
  // the luminous covers and the lamps are switched.
  const p=setPiece(plan,q,mount,'gateSignal',variant,colour,
    [0,green?6.317:5.347,.722,3.218,.127,.094],'sign','neon');
  p.active=flag;
  gate.indicator[+green]=p.ownerId;
  plan.signals.set(p.ownerId,flag);
  for (const k of [-1,1]) {
    plan.light(q,k*3.397,2.386,gate.station-1.108,colour,green?41:33,8.47,p.ownerId);
    if(green) plan.light(q,k*2.297,1.218,gate.station+1.015,colour,37,8.2,p.ownerId);
  }
  plan.light(q,0,5.361,gate.station-1.413,colour,green?47:39,10.76,p.ownerId);
}

function install(plan:District,q:Section,edges:ReturnType<typeof dividers>) {
  const id=q.encounter!.id,terminal=q.type==='finish';
  // The industrial wall-run approach has a full-height inboard nose and
  // proud service cabinet. Leave a separate landing between its footprints
  // and the lift channel, even at the full width of a sliding entry.
  const station=q.length-endClearance-(plan.sections[q.id+1]?.type==='wall'?1.071:0);
  if(plan.locks.length!==id||Math.abs(q.width-gateWidths[id])>.001)
    throw Error('Wrong exit assembly for '+q.name);
  const lo=plan.boundsMin,hi=plan.boundsMax;
  const left=q.c<0?q.origin.x-edges.east:q.s<0?lo.z-q.origin.z:
    (q.origin.x>edges.east?edges.east:lo.x)-q.origin.x;
  const right=q.c<0?q.origin.x-edges.west:q.s<0?edges.north-q.origin.z:
    (q.origin.x>edges.east?hi.x:edges.west)-q.origin.x;
  const centre=at(q,0,gateHeight/2,station);
  const closedBounds=rangeBox(q,-gateWidth/2-.039,(gateHeight-leafHeight)/2,station-leafDepth/2,
    gateWidth/2+.039,(gateHeight+leafHeight)/2,station+leafDepth/2);
  const gate:LockAssembly={id,section:q.id,station,centre,forward:V(-q.s,0,-q.c),closedBounds,left,right,
    leaf:0,wards:[],indicator:[0,0],red:{on:true},clear:{on:false},motion:{lift:0,stroke:terminal?0:stroke},
    state:'locked',elapsed:0,duration:terminal?0:travelDuration};
  plan.locks.push(gate);
  const origin=locate(q,0,0,station),paint=paintCodes[id];
  const support=setPiece(plan,q,origin,'gateHeader',id,paint,[0,5.897,0,9.918,1.674,1.421]);
  for(const k of [-1,1]) {
    part(plan,support,[k*4.192,2.53,0,1.384,5.072,1.376]);
    part(plan,support,[k*4.217,.304,0,1.426,.608,1.79]);
    part(plan,support,[k*4.179,6.929,0,1.197,.451,1.035],'pipe');
    if(!terminal) {
      const w=q.width*.5-4.83;
      part(plan,support,[k*(4.83+w*.5),2.844,0,w,5.733,.719]);
      part(plan,support,[k*3.841,8.559,0,.778,3.434,1.222],'rail');
      part(plan,support,[k*3.895,10.252,0,.82,.652,1.394]);
      part(plan,support,[k*2.714,10.302,.23,1.159,.816,.816],'pipe');
    }
  }
  if(!terminal) {
    part(plan,support,[0,10.569,0,8.774,.349,1.105]);
    const leaf=setPiece(plan,q,frame(origin.origin,origin.yaw),'gateLeaf',gateFamilies[id],paint,
      [0,gateHeight/2,0,gateWidth+.078,leafHeight,leafDepth]);
    gate.leaf=leaf.ownerId;
    leaf.motion=gate.motion;
    const slab=plan.solids[leaf.ownerId-1];
    slab.movingLeaf=true;
    plan.signals.set(leaf.ownerId,gate.red);
    const low=lo.y-q.origin.y-.137,high=hi.y-q.origin.y+.137;
    const add=(a:number,b:number,c:number,d:number,kind:number)=>{
      if(a>=b||c>=d) throw Error('Inverted gate barrier for '+q.name);
      gate.wards.push(ward(plan,q,(a+b)/2,(c+d)/2,station,b-a,d-c,kind).id);
    };
    add(left-.117,-gateWidth/2,low,high,0);
    add(gateWidth/2,right+.117,low,high,1);
    add(-gateWidth/2-.154,gateWidth/2+.154,gateHeight,high,2);
    add(-gateWidth/2-.154,gateWidth/2+.154,low,-.002,3);
  }
  signal(plan,q,gate,false);signal(plan,q,gate,true);
}

export function fitLocks(plan:District) {
  if(plan.locks.length) throw Error('Interlocks have already been installed');
  const edges=dividers(plan);
  for (const q of plan.sections) if(q.encounter) install(plan,q,edges);
}

/** The fixed-step actuator is independent of renderer visibility. Never
 * clear a collider on an animation timer while leaving the leaf behind. */
export class EncounterLocks {
  private active=-1;
  private moving=0;
  constructor(readonly plan:District,private readonly colliders:Rapier.Collider[],
    private readonly emit:(e:GateEvent)=>void) {}
  private raise(g:LockAssembly,metres:number) {
    if(!g.leaf) return;
    const solid:Solid=this.plan.solids[g.leaf-1];
    const collider=this.colliders[g.leaf-1];
    const parked=metres>=g.motion.stroke;
    g.motion.lift=metres;
    solid.origin.y=g.centre.y+metres;
    collider.setTranslation(solid.origin);
    if(collider.isEnabled()===parked) collider.setEnabled(!parked);
    // The navigation index contains the same Solid object. Its XZ bucket
    // never changes and its vertical clearance therefore follows the leaf.
  }
  private signal(g:LockAssembly,state:State) {
    g.state=state;g.red.on=state==='locked';g.clear.on=!g.red.on;
    if(g.leaf) this.emit({encounter:g.id,state,at:g.centre});
  }
  private lock(g:LockAssembly,announce:boolean) {
    if(g.state==='opening') this.moving--;
    g.elapsed=0;
    if(g.motion.lift) this.raise(g,0);
    if(announce) this.signal(g,'locked');
    else {g.state='locked';g.red.on=true;g.clear.on=false;}
  }
  start(id:number) {
    const g=this.plan.locks[id];
    if (!g||this.active===id&&g.state==='locked') return false;
    this.active=id;this.lock(g,true);
    return true;
  }
  clear(id:number) {
    const g=this.plan.locks[id];
    if(!g||g.state!=='locked') return false;
    if(this.active===id) this.active=-1;
    if(!g.leaf) {this.signal(g,'open');return true;}
    this.moving++;this.signal(g,'opening');
    return true;
  }
  respawn() {
    // Mirror Director.respawn: retry only the unfinished encounter.
    // Clearing a room and then falling in the next gap must not strand
    // the player behind a gate whose opponents no longer exist.
    const g=this.plan.locks[this.active];
    // Respawn retries a sealed room; it is not itself a second encounter
    // start. The normal approach handler can re-enter in this same tick.
    // Reseat the mechanical state silently and let that single approach
    // be the source of the HUD cue and the sound of the stops engaging.
    if(g&&g.state==='locked') this.lock(g,false);
    this.active=-1;
  }
  reset() {
    for(const g of this.plan.locks) this.lock(g,false);
    this.active=-1;this.moving=0;
  }
  /** Restore a freshly built district, never by replaying a clear event.
   * A room may contain more than one checkpoint. Reaching the further
   * one is not proof of a clear. The exact IDs come from the encounter
   * director's one-shot recovery record, not from the player's position.
   */
  restore(cleared:readonly number[]):boolean {
    const gates=this.plan.locks;
    if(!Array.isArray(cleared)||cleared.length>gates.length)return false;
    const seen=new Set<number>();
    for(const id of cleared) {
      if(!Number.isInteger(id)||id<0||id>=gates.length||seen.has(id))return false;
      seen.add(id);
    }
    this.reset();
    for(const id of seen) {
      const gate=gates[id];
      gate.elapsed=gate.duration;
      this.raise(gate,gate.motion.stroke);
      gate.state='open';
      gate.red.on=false;
      gate.clear.on=true;
    }
    return true;
  }
  step(dt:number) {
    if(!this.moving||!(dt>0)) return;
    const locks=this.plan.locks;
    for(let i=0;i<locks.length;i++) {
      const gate=locks[i];
      if(gate.state!=='opening') continue;
      gate.elapsed=Math.min(gate.duration,gate.elapsed+dt);
      if(gate.elapsed<=stopperTime) continue;
      if(gate.elapsed+1e-8>=gate.duration) {
        this.raise(gate,gate.motion.stroke);
        this.moving--;this.signal(gate,'open');
      } else {
        const t=(gate.elapsed-stopperTime)/(gate.duration-stopperTime);
        // Smooth lift with a short, positively seated final phase.
        this.raise(gate,gate.motion.stroke*t*t*(3-2*t));
      }
    }
  }
  status(id:number) {
    const g=this.plan.locks[id];
    if(!g) return null;
    return {encounter:id,section:g.section,centre:g.centre,forward:g.forward,
      state:g.state,colliderEnabled:!!g.leaf&&this.colliders[g.leaf-1].isEnabled(),
      lift:g.motion.lift,stroke:g.motion.stroke,duration:g.duration,closedBounds:g.closedBounds};
  }
  snapshot() {
    return this.plan.locks.filter(g=>g.leaf).map(g=>this.status(g.id)!);
  }
}
