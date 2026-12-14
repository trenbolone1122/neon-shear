import { District, V, accents, amber, at, cyan, isGap, localStation, localX, pink, type Section } from './blueprint';
import { planRoute } from './route';
import { fitLanding } from './landing';
import { streetLife } from './street-life';
import { outfallSystems } from './outfall';
import { fitAirwell } from './airwell';
import { fitTransfers } from './transfer';
import { canopy } from './canopy';
import { seatInserts } from './concourse';
import { saffron } from './saffron';
import { fitWallPlant } from './wall-plant';
import { tenants } from './skyline';
import { fitLocks } from './locks';
import { fitWatches } from './watch';
import {boltWorklights} from './worklights';
import {gardens} from './gardens';
import {trades} from './fixtures';
import {porcelainTerrace} from './tea-terrace';
import {pressureExchange} from './pressure';
import {railhead} from './railhead';
import {relayRoofs} from './relay-roofs';
import {duskArray} from './dusk';
import {liftStack} from './lift-stack';
import {fluxFoundry} from './flux-foundry';
import {crowns} from './crowns';

/** Structural steel is put down before the facade and the small-objects pass. Disabled
 * rails at fork entrances and the sides of a turn are deliberately omitted from BOTH
 * the art and the collision manifest. */
function framing(world: District,q: Section) {
  const h=q.width/2, l=q.length;
  const rng=world.rng.fork('structure:'+q.id);
  if (q.type==='surf' || isGap(q.type)) return;
  const open=!['corridor','slide','riser'].includes(q.type);
  const prev=world.sections[q.id-1], next=world.sections[q.id+1];
  if (open) {
    for (const k of [-1,1]) {
      if (q.turn===k) continue;
      const start = prev?.branch===k ? 8 : 1.1, end=next?.branch===k ? l-8 : l-1.1;
      if (end-start>5 && (q.turn || q.type!=='station' || k<0) && q.id!==0 && q.id!==2) {
        world.block(q,'rail',k*(h-0.19),0.555,(start+end)/2,0.19,1.11,end-start,'rail','metal',0xcd8434,k);
      }
      const accent=k===1?accents[q.district]:pink;
      for (let s=4;s<l-2 && q.id!==0 && q.id!==2;s+=13) {
        world.spill(q,k*(h-1.9),2.7,s,accent,rng.range(25,42),12.5);
      }
      world.emitter(q,'rainSheet',k*(h+(q.type==='station'&&k>0?4.56:.8)),4.3,l*0.5,0x6eacdd,2.8);
      if (l>20) world.emitter(q,'steam',k*(h-0.7),0.05,k>0?l*0.28:l*0.69,k<0?cyan:amber,1.3);
    }
  }
  if (q.type==='riser') return;
  const pier = q.type==='arena' || q.type==='turn' || q.type==='finish' || q.type==='pier';
  const deep=world.boundsMin.y-q.origin.y-43;
  const b=pier?3.3:1.55;
  for (let k=-1;k<=1;k+=2) {
    world.block(q,'truss',k*(h-1.05),-1.88,l/2,0.6,1.22,l-0.22,'wall','metal',0x28343f,k);
    for (const s of (pier?[l*0.25,l*0.75]:[l*0.5])) {
      world.block(q,'base',k*(h-b/2-0.78),(deep-1.28)/2,s,b,-deep-1.28,b*1.45,'wall','concrete',0x3c4954,k);
    }
  }
}

function streetscape(world: District) {
  // Stop massing blocks on a corner from straddling the next lane. Distant massing
  // leaves a permanent clear band for split routes and suspended infrastructure.
  const masses: {x:number;z:number;r:number}[]=[];
  for (const q of world.sections) {
    const rng=world.rng.fork('city:'+q.id);
    if (q.length<16 || q.turn) continue;
    for (const k of [-1,1]) {
      if (q.district===8 || (q.type==='wall' && k!==q.side && rng.chance(0.65))) continue;
      const w=rng.range(9.5,18.5), d=Math.min(rng.range(14,27),q.length-2), r=Math.hypot(w,d)/2;
      // The apartment & lift houses in this street extend below grade.
      // Reserve the *whole* furnished depth, not just the protruding glazing,
      // then another 3.75 m for stairs and gantries on the tower's lee side.
      const easement=q.id===3||q.id===4?27.31:q.id===5?25.18:
        q.id<=12||q.id===46?q.width*.5+13.351:q.width*.5+8.724;
      // Relief paths leave the main beam 5 m before and after a gap.
      // In particular the Porcelain landing is wider than its run-up.
      // Reserve the entire walk plus the widest stair cassette, not just
      // the tower's empty core, on both sides of that turn-out.
      let clear=easement;
      for(const neighbour of [q.id-1,q.id,q.id+1]) {
        const fork=world.sections[neighbour];
        if(fork?.branch!==k) continue;
        const span=Math.max(world.sections[neighbour-1].width,world.sections[neighbour+1].width);
        clear=Math.max(clear,span*.5+3.5+2+4.176);
      }
      const x=k*(Math.max(clear,q.width/2+rng.range(7,23))+w/2), s=q.length/2;
      const p=at(q,x,0,s);
      if (world.sections.some(other => {
        const u=Math.abs(localX(other,p.x,p.z));
        const v=Math.abs(localStation(other,p.x,p.z)-other.length/2);
        const along=Math.abs(q.c*other.c+q.s*other.s)>.5;
        const wx=along?w:d,wz=along?d:w;
        return u<other.width/2+wx/2+(other.branch?13:4) && v<other.length/2+wz/2+(other.branch?9:1);
      })) continue;
      if (masses.some(m=>Math.hypot(m.x-p.x,m.z-p.z)<(r+m.r)*0.8)) continue;
      masses.push({x:p.x,z:p.z,r});
      const y0=world.boundsMin.y-115, y1=q.origin.y+rng.range(29,113);
      const variant=rng.int(0,15);
      world.add(q,'tower',V(p.x,(y0+y1)*0.5,p.z),V(w,y1-y0,d),'wall','metal',
        rng.pick([0x244155,0x2b4149,0x51616e,0x1e2837]),q.yaw,variant*k);
    }
  }
  // Another occupied plane, spaced and stepped independently of the first.
  // This is geometry, with parallax when looking up from the pedestrian deck.
  // Never fill a neighbouring street, a relief line or the central sky well.
  for(const q of world.sections) {
    const rng=world.rng.fork('outer pylons '+q.id);
    if(q.turn||q.id>7&&q.id%3===2) continue;
    for(const k of [-1,1]) {
      if(q.id>7&&rng.chance(.272)) continue;
      const width=rng.range(13.73,27.343),depth=rng.range(15.78,29.29);
      const r=Math.hypot(width,depth)*.5;
      const x=k*(q.width*.5+rng.range(55,88)),s=q.length*rng.range(.036,.968);
      const p=at(q,x,0,s);
      if(world.sections.some(o=>{
        const dx=Math.abs(localX(o,p.x,p.z)),ds=Math.abs(localStation(o,p.x,p.z)-o.length*.5);
        return dx<o.width*.5+r+18&&ds<o.length*.5+r+14;
      })) continue;
      if(masses.some(m=>Math.hypot(m.x-p.x,m.z-p.z)<(r+m.r)*.899)) continue;
      const v=rng.int(1,15),y0=world.boundsMin.y-115,y1=q.origin.y+rng.range(49,147);
      world.add(q,'tower',V(p.x,(y0+y1)*.5,p.z),V(width,y1-y0,depth),'wall','metal',
        rng.pick([0x25455b,0x354957,0x3e4456,0x202d3e]),q.yaw,v*k);
      masses.push({x:p.x,z:p.z,r});
    }
  }
}

export function makeDistrict(seed: number) {
  const district=planRoute(seed);
  for (const q of district.sections) framing(district,q);
  streetscape(district);
  fitLanding(district);
  streetLife(district);
  outfallSystems(district);
  fitAirwell(district);
  fitWallPlant(district);
  fitTransfers(district);
  canopy(district);
  saffron(district);
  tenants(district);
  seatInserts(district);
  fitLocks(district);
  gardens(district);
  porcelainTerrace(district);
  pressureExchange(district);
  railhead(district);
  crowns(district);
  relayRoofs(district);
  duskArray(district);
  liftStack(district);
  fluxFoundry(district);
  trades(district);
  fitWatches(district);
  boltWorklights(district);
  return district;
}
