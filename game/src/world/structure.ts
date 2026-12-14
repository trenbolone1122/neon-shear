import { accents, amber, cyan, isGap, pink, white, type District, type Section, type Solid } from './blueprint';
import { Press, Skin } from './fabricator';
import { isQuay } from './paving';
import { linedSluice } from './outfall';
import { runWall } from './airwell';
import { isTransfer,transferBase } from './transfer';
import { cutGate,floorKit } from './concourse';
import { inhabitedMass } from './skyline';
import {printWorklights} from './worklights';
import {inclinePress} from './circuit-lane';
import {pressHoist} from './crown-hoist';

const dark=0x17232e, rim=0x8998a5, mustard=0xff9d21, edge=0x46545d;
const sides=[-1,1];

function rail(b: Press,o: Solid) {
  b.resetFrame(o);
  const n=Math.ceil(o.size.z/2.55), d=o.size.z;
  b.coat(dark).box(0,-0.455,0,0.14,0.2,d);
  for (const y of [0.015,0.49]) b.coat(y>0.4?o.paint:edge,Skin.Rust).link([0,y,-d/2],[0,y,d/2],0.105,0.105,8);
  for (let i=0;i<=n;i++) {
    const z=(i/n-0.5)*(d-0.095);
    b.coat(edge).box(0,-0.03,z,0.103,1.04,0.093);
    if (b.lod) continue;
    b.coat(dark).box(0,-0.476,z,0.19,0.155,0.24).box(0,0.42,z,0.126,0.17,0.12);
    if (i%3===0) b.light(amber,2.6).box(0,0.374,z,0.144,0.048,0.13);
  }
}

function plate(b: Press,q: Section,o: Solid) {
  const h=o.size.x/2,l=o.size.z, y=o.size.y/2;
  const grate=o.surface.kind==='grate';
  const whiteTier=q.district===9;
  const mat=grate ? Skin.Grate : whiteTier ? Skin.Ceramic : q.district===0?Skin.Road:Skin.Panel;
  b.resetFrame(o).coat(o.paint,mat).box(0,0,0,o.size.x,o.size.y,l);
  if (o.feature==='siding') {
    b.coat(mustard,Skin.Caution).box(0,y+0.004,0,0.09,0.008,l);
    return;
  }
  for (const side of sides) {
    const x=side*(h-0.42);
    const c=side>0?accents[q.district]:pink;
    b.coat(edge).box(x,y+0.012,0,0.84,0.028,l-0.018);
    b.light(c,2.9).box(x-side*0.32,y+0.031,0,0.04,0.014,l-0.1);
    b.coat(dark).box(side*(h+0.012),0,0,0.035,0.81,l-0.2);
    b.light(c,1.45).box(side*(h+0.038),-0.29,0,0.025,0.069,l-0.75);
    for (let s=1.7;s<l;s+=4) {
      b.coat(mustard,Skin.Caution).patch(side*(h-1.13),y+0.008,l/2-s,0.32,1.8,false);
      b.light(white,1.85).patch(side*(h-1.13),y+0.009,l/2-s+0.99,0.345,0.07);
    }
  }
  for (const side of sides) {
    b.coat(edge).box(0,-0.08,side*(l/2+0.01),o.size.x-0.22,0.94,0.022);
    for (let x=-h+0.65;x<h-0.25;x+=2.75) {
      b.light(amber,4.65).box(x,0.277,side*(l/2+0.026),0.72,0.152,0.036);
    }
  }
}

function generic(b: Press,o: Solid,q: Section) {
  const {x:w,y:h,z:d}=o.size;
  if(o.feature==='beam'||o.feature==='grapple') {
    pressHoist(b,q,o);
    return;
  }
  if(o.feature==='facade') {
    // Keep the resident collision mask at the street face, but the solid
    // spine and side returns sit BEHIND the furnished front rooms.
    const depth=3.089;
    b.resetFrame(o).coat(o.paint,Skin.Facade).box(0,0,-depth*.5,w,h,d-depth);
    for(const k of sides) b.coat(dark,Skin.Facade).box(k*(w*.5-.039),0,(d-depth)*.5,.078,h,depth);
    b.coat(0x384756,Skin.Facade).box(0,(47-h)*.5,d*.5-depth*.5,w,47,depth);
    return;
  }
  b.resetFrame(o).coat(o.paint,Skin.Panel).box(0,0,0,w,h,d);
  if (o.feature==='housing') {
    const x=-o.variant*(w/2+0.023);
    b.light(accents[q.district],3.8).box(x,h*0.34,0,0.072,0.08,d);
    b.light(amber,3.3).box(x,-h*0.44,0,0.075,0.057,d);
    for (let i=-d*0.5+1;i<d/2;i+=4.25) {
      b.coat(rim).box(x,0,i,0.12,h,0.2);
    }
  }
  if (o.feature==='gate') {
    b.coat(mustard,Skin.Caution).box(0,-h/2+0.28,0,w,0.56,d+0.06);
    b.light(amber,6).box(0,-h/2+0.06,0,w,0.10,d+0.081);
    b.coat(0x748592,Skin.Slats).panel(0,0.25,d/2+0.027,w-0.28,1.93,false);
  }
}

function markings(b: Press,q: Section,plan: District) {
  if (isGap(q.type) || q.type==='riser' || q.type==='surf') return;
  const next=plan.sections[q.id+1];
  const l=q.length, color=next?.type==='grapple'?amber:next?.type==='wall'?pink:cyan;
  b.resetFrame(q);
  for (let s=2;s<l-1;s+=3.25) {
    for (const side of sides) {
      const x=side*1.86;
      if (q.turn && s>l/2) continue;
      b.coat(0x9cb6bf,Skin.Mark,0.16).patch(x,0.006,-s,0.055,1.82);
      b.light(color,1.7).patch(x,0.008,-s-1.06,0.055,0.2);
    }
  }
  if (!next) return;
  const x=next.type==='wall'?next.side*1.35:0;
  const z=q.turn?-l/2:-l+3;
  b.local(x,0.016,z,-q.turn*Math.PI/2,()=>{
    for (let j=0;j<3;j++) for (const side of sides) {
      const d=j*0.68;
      b.light(color,2.25-j*0.4).link([0,0,d],[side*0.73,0,d+0.45],0.095,0.009);
    }
  });
  if (isGap(next.type) || next.type==='surf') {
    b.coat(mustard,Skin.Caution).patch(0,0.012,-l+0.34,q.width-2,0.51,false);
    b.light(color,3.9).patch(0,0.014,-l+0.08,q.width-2,0.079);
  }
}

export function sectionBase(plan: District,q: Section,b: Press) {
  for (const o of q.solids) {
    switch (o.feature) {
      // Wide, optically thin ward spans have independent bounds in view.ts.
      case 'shell': case 'prop': case 'ward': break;
      case 'gate': cutGate(b,o);break;
      case 'base': case 'roof': case 'beam': case 'truss':
      case 'housing': case 'grapple': generic(b,o,q); break;
      case 'surface': case 'siding':
        if (isTransfer(q) && o.feature==='surface') transferBase(b,q);
        else if (!isQuay(q)&&(o.feature==='siding'||floorKit(q)<0)) plate(b,q,o);
        break;
      case 'tower': inhabitedMass(b,o,q); break;
      case 'board': runWall(b,o); break;
      case 'bank': case 'trough': linedSluice(b,q,o); break;
      case 'riser':
        b.coat(o.paint,Skin.Grate).shell(o.geometry!,q);
        inclinePress(b,q);
        break;
      case 'rail': rail(b,o); break;
      default: generic(b,o,q);
    }
  }
  if (!isQuay(q) && !isTransfer(q) && floorKit(q)<0) markings(b,q,plan);
  printWorklights(b,q);
}
