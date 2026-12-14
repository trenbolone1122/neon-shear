import { beforeAll, afterAll, describe, expect, it } from 'vitest';
import R from '@dimforge/rapier3d-compat';
import { makeDistrict } from '../../src/world/district';
import { CityPhysics } from '../../src/world/collision';
import { survey } from '../../src/world/survey';
import { V,at,solidMask } from '../../src/world/blueprint';
import { Layer,type CutEvent } from '../../src/shared/contracts';

describe('Sluice Twelve • real Rapier acceptance',()=>{
  let city: CityPhysics;
  beforeAll(async()=>{
    await R.init();
    city=new CityPhysics(makeDistrict(70317),R);
  },45_000); // Boot includes the entire proof for a second 15k-collider district.
  afterAll(()=>city?.dispose());
  it('sweeps the whole route including the upper speed bound',()=>{
    const r=survey(city);
    expect(r.misses,JSON.stringify(r)).toBe(0);
    expect(r.rays).toBeGreaterThan(13000);
    expect(r.throughCasts).toBeGreaterThan(2800);
    expect(r.grappleChecks).toBe(12*city.grappleNodes.length);
    expect(city.sight.issues).toEqual([]);
  });
  it('rejects the entire build if a target is hidden behind the landing roof',()=>{
    const district=makeDistrict(489935321);
    const hall=district.sections[43];
    const roof=hall.solids.find(o=>o.feature==='roof')!;
    expect(roof.size.z).toBe(hall.length-8);
    const covered=at(hall,0,roof.origin.y-hall.origin.y,hall.length/2);
    Object.assign(roof.origin,covered);
    roof.size.z=hall.length;
    expect(()=>new CityPhysics(district,R,1/120)).toThrow(/Blocked grapple sightline: Grapple 2/);
  },30_000); // constructs and tears down a second complete district on a shared CPU
  it('registers every id and tag, including the fractional first Rapier handles',()=>{
    for (const o of city.plan.solids) {
      const c=city.colliders[o.id-1];
      if (city.surfaceOf(c.handle)!==o.surface || (c.collisionGroups()>>>16)!==o.layer) throw new Error('collider mismatch '+o.id);
    }
  });
  it('passes through the solar bores but meets the fly rings and the sealed dynamo in steel',()=>{
    const prop=(id:number,type:string)=>city.plan.props.find(p=>p.section===id&&p.type===type)!;
    const ray=(id:number,x:number,y:number)=>{
      const p=prop(id,id===71?'heliostat':'collector');
      const from=at(p,x,y,-4.13),dir=V(-p.s,0,-p.c);
      return city.raycast(from,dir,7.1,solidMask);
    };
    for(const id of [71,76])for(const x of [-4,0,4])for(const y of [-3,0,3]) {
      expect(ray(id,x,y).hit).toBe(false);
    }
    expect(ray(71,12.85,0).surface?.ownerId).toBe(prop(71,'heliostat').ownerId);
    expect(ray(76,9,0).surface?.ownerId).toBe(prop(76,'flyRing').ownerId);
    expect(ray(76,11.5,0).surface?.ownerId).toBe(prop(76,'collector').ownerId);
    expect(ray(103,0,0).surface?.ownerId).toBe(prop(103,'fluxHub').ownerId);
    expect(ray(103,5,0).surface?.ownerId).toBe(prop(103,'drive').ownerId);
    expect(ray(103,9,0).surface?.ownerId).toBe(prop(103,'flyRing').ownerId);
    expect(ray(103,14.27,0).surface?.ownerId).toBe(prop(103,'collector').ownerId);
  });
  it('finds a path to the patrol marker but never walks across empty air',()=>{
    const q=city.plan.sections.find(q=>q.encounter)!;
    const start=at(q,0,0,3), target=city.enemySpawns[0].position;
    expect(city.findPath(start,target,0.48).length).toBeGreaterThan(0);
    const gap=city.plan.sections.find(q=>q.type==='wall')!;
    const a=at(gap,0,0,-2), b=at(gap,0,0,gap.length+2);
    expect(city.walkable(a,b,0.4)).toBe(false);
    expect(city.findPath(a,b,0.4)).toEqual([]);
  });
  it('changes a nearby actor probe only with the real powered side of a gate',()=>{
    const alarm=city.plan.locks[0],red=alarm.red.on,clear=alarm.clear.on;
    const lamp=city.plan.lamps.find(l=>l.ownerId===alarm.indicator[0])!;
    const probe=()=>{
      const {color,intensity}=city.sampleAmbient(lamp.position);
      expect(Math.max(color.x,color.y,color.z)).toBeCloseTo(1,6);
      return {r:color.x*intensity,b:color.z*intensity};
    };
    try {
      alarm.red.on=true;alarm.clear.on=false;
      const stop=probe();
      alarm.red.on=false;alarm.clear.on=true;
      const go=probe();
      expect(stop.r).toBeGreaterThan(go.r+.23);expect(go.b).toBeGreaterThan(stop.b+.23);
      alarm.red.on=true;alarm.clear.on=false;
      expect(probe()).toEqual(stop);
    } finally {alarm.red.on=red;alarm.clear.on=clear;}
  });
  it('swaps the complete owner and restores the original hit surface on reset',()=>{
    const owner=city.plan.props.find(p=>p.section===0&&p.type==='carryCase'&&p.origin.y===0)!;
    const {origin:p,ownerId:id}=owner;
    const start=V(p.x,p.y+1.789,p.z),down=V(0,-1,0);
    const cast=()=>city.raycast(start,down,1.82,Layer.Breakable);
    const hit=cast();
    expect(hit.hit).toBe(true);
    expect(hit.surface?.ownerId).toBe(id);
    expect(city.nav.clear(p.x,p.y,p.z,.127)).toBe(false);
    const event:CutEvent={swingId:4,attack:'travel',point:hit.point,planeNormal:V(0,1,0),
      edgeDir:V(1,0,0),speed:18,from:V(0,0,-1)};
    const updates:number[]=[];
    city.onBreak=(owner,cut)=>updates.push(cut?owner:-owner);
    expect(city.breakProp(id,event)).toBe(true);
    expect(city.breakProp(id,event)).toBe(false);
    expect(city.breakProp(-1,event)).toBe(false);
    city.step(1/60);
    expect(cast().hit).toBe(false);
    expect(city.nav.clear(p.x,p.y,p.z,.127)).toBe(true);
    expect(city.broken).toBe(1);
    city.reset();city.step(1/60);
    expect(cast().surface?.ownerId).toBe(id);
    expect(city.broken).toBe(0);
    expect(updates).toEqual([id,-id]);
    city.onBreak=null;
  });
  it('registers every street object on the collision side before rendering',()=>{
    const tested=new Set<string>();
    for (const p of city.plan.props) {
      const solid=city.plan.solids[p.ownerId-1];
      const physics=city.colliders[p.ownerId-1];
      expect(solid.section).toBe(p.section);
      expect(solid.surface.ownerId).toBe(p.ownerId);
      expect(physics.isEnabled()).toBe(true);
      expect(physics.containsPoint(solid.origin)).toBe(true);
      tested.add(p.type);
    }
    for (const key of ['carryCase','skip','sack','cask','bench','bollard','hawker','cooler','stool',
      'signalPost','dolly','tent','pallet','chargePort','barrier']) expect(tested.has(key)).toBe(true);
  });
});
