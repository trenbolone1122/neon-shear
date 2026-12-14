import {describe,it,expect} from 'vitest';
import {Rng} from 'kiln-engine/core';
import {makeDistrict} from '../../src/world/district';
import {V} from '../../src/world/blueprint';
import {BLEND_SECONDS,MAX_APPROACH} from '../../src/perf/continuity';
import {Ambient} from '../../src/vfx/ambient';
import {Spray} from '../../src/vfx/particles';
import type {Vec3,WorldApi} from '../../src/shared/contracts';

/** Upper bound on simultaneous arrivals, including unreachable eye
 * locations. Discard elevation: a point contained in k 3D balls must
 * still be in their k projected disks. Equal-radius disks achieving
 * maximum overlap contain either an input centre or one of the pairwise
 * circle intersections (a tangency supplies only one intersection).
 * This is deliberately independent of the renderer and the perf tape.
 */
function maximumOverlap(points:Vec3[],radius:number) {
  let most=0;
  function sample(x:number,z:number) {
    let count=0;
    for(const p of points)if(Math.hypot(p.x-x,p.z-z)<=radius+1e-7)count++;
    most=Math.max(most,count);
  }
  for(let i=0;i<points.length;i++) {
    const a=points[i];
    sample(a.x,a.z);
    for(let j=0;j<i;j++) {
      const b=points[j],dx=b.x-a.x,dz=b.z-a.z,d=Math.hypot(dx,dz);
      if(!d||d>2*radius)continue;
      const ox=(a.x+b.x)/2,oz=(a.z+b.z)/2;
      const h=Math.sqrt(Math.max(0,radius**2-d*d*.25))/d;
      sample(ox-dz*h,oz+dx*h);
      sample(ox+dz*h,oz-dx*h);
    }
  }
  return most;
}

describe('arrival envelope',()=>{
  it('bounds a full-map camera relocation and drains a dense hidden cluster in at most six ticks',()=>{
    const rng=new Rng('sluice');
    const plan=makeDistrict(rng.fork('world').seed);
    const trees=plan.ambientSpots.filter(s=>s.kind==='petals');
    const reach=45+MAX_APPROACH*BLEND_SECONDS+5.7;
    const entering=maximumOverlap(trees.map(s=>s.position),reach);
    const retained=maximumOverlap(trees.map(s=>s.position),reach+6.78);
    expect(trees.length).toBeGreaterThan(6);
    expect(entering).toBeGreaterThanOrEqual(6);
    expect(retained).toBeGreaterThanOrEqual(entering);
    // The maximum is not the six simultaneous trees in the speed tape.
    // Even admitting unreachable XZ intersections and the retention
    // skirt, two per tick must suffice without a deadline burst.
    expect(Math.ceil(retained/6)).toBe(2);

    // Place the whole worst-case group in the pre-roll skirt, each
    // outside even the safety margin. No geometry or texture work here:
    // this test only exercises manifest admission and handoff order.
    const mock=trees.slice(0,retained).map((s,i)=>({...s,position:V(i,4,-55)}));
    const world={ambientSpots:mock} as unknown as WorldApi;
    let booked=0;
    const ambient=new Ambient(world,new Spray(world,rng.fork('mist')),rng.fork('air'),()=>{
      return ++booked;
    });
    const eye=V(0,1.62,0);
    for(let tick=1;tick<=7;tick++) {
      ambient.step(1/120,tick/120,eye);
      expect(booked).toBe(Math.min(tick*2,retained));
    }
  });
  it('prevents queue starvation when successive camera cuts bring in foreground work first',()=>{
    const rng=new Rng('busy-skirt');
    // Alternate a 22 m lateral cut, retaining both distant trees while
    // the first two rearm in turn. The test deliberately makes each new
    // entry outrank the hidden trees by authoring order.
    const points=[V(-49,4,0),V(49,4,0),V(0,4,-52),V(0,4,-53)];
    const ambientSpots=points.map((position,id)=>({id,kind:'petals',position,
      scale:3.3,tint:V(1,.5,.5),normal:V(0,1,0)}));
    const world={ambientSpots} as unknown as WorldApi;
    const times=points.map(()=>0);
    let tick=0;
    const ambient=new Ambient(world,new Spray(world,rng.fork('mist')),rng,(_name,request)=>{
      times[points.indexOf(request.position)]=tick;
      return 1;
    });
    for(tick=1;tick<=6;tick++) {
      ambient.step(1/120,tick/120,V(tick%2?-21:21,1.62,0));
    }
    expect(times.slice(2)).toEqual([6,6]);
  });
});
