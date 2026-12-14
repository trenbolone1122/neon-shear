import * as Three from 'three/webgpu';
import {afterEach,describe,it,expect} from 'vitest';
import {Emitter,Rng} from 'kiln-engine';
import {type Context,type Stage} from '../../src/enemies/data';
import {services,type WorldApi,type PlayerApi,type GameEvents,type AmbientEmitterSpot,type VfxName} from '../../src/shared/contracts';
import {Effects,subscribe} from '../../src/vfx';
import {ScreenSignal} from '../../src/post/signal';
import {Brush} from '../../src/vfx/brushes';
import {Cue} from '../../src/vfx/cues';
import {dressViewmodel,filmFor} from '../../src/vfx/wet-metal';
import {landingQuery} from '../../src/lighting/rain-events';

const v=(x=0,y=0,z=0)=>new Three.Vector3(x,y,z);
const tree:AmbientEmitterSpot={id:3,kind:'petals',position:v(0,4.76,-4.85),scale:3.3,
  normal:v(0,1,0),tint:v(.99,.546,.633)};
const pin=v(.137,1.137,-4.633);
const fixtures:AmbientEmitterSpot['kind'][]=['steam','sparks','drip','hologram','fan','neonFlicker','rainSheet','embers','petals'];
const surface=(x:number)=>x*.049;
function stage(spots:AmbientEmitterSpot[]=[tree],rain?:unknown) {
  const scene=new Three.Scene(),camera=new Three.PerspectiveCamera(74,16/9,.04,120);
  camera.position.set(0,1.4,0);
  if(rain) scene.userData.rain=rain;
  const probe={color:v(.41,.7,.971),intensity:.676};
  const world={ambientSpots:spots,groundHeight:surface,groundWetness:(x:number)=>x<.2?.96:.34,
    sampleAmbient:()=>probe} as unknown as WorldApi;
  const fx=new Effects(world,new ScreenSignal(),{scene,camera} as Stage,new Rng('rainwalk'));
  services.vfx=fx;
  const bus=new Emitter<Record<string,any>>();
  subscribe({events:bus,scope:{add() {}}} as unknown as Context,fx);
  function dispatch<K extends keyof GameEvents>(name:K,p:GameEvents[K]) {bus.emit(name,p);}
  function walk(ticks:number,player:PlayerApi|null=null) {
    for (let i=0;i<ticks;i++) {fx.step(1/120,player);fx.signal.advance(1/120);}
    fx.draw(.953);
    return fx.state();
  }
  return {fx,camera,probe,scene,dispatch,walk};
}
afterEach(()=>{
  (services.vfx as Effects|null)?.dispose();
  services.vfx=null;services.player=null;
});

describe('shared district rain clock',()=>{
  it('accounts separately for city valves, idle mist and the two foreground discharges',()=>{
    const spots=Array.from({length:4},(_,id):AmbientEmitterSpot=>({
      ...tree,id,kind:'steam',position:v(id-2,.047,-1.27),scale:.84,
    }));
    const {fx,walk}=stage(spots);
    for (let cycle=0;cycle<2;cycle++) {
      expect(fx.ambient.valvePulses).toBe(0);
      const a=fx.emit('steamVent',{position:v(-.481,.047,-.371)});
      const b=fx.emit('steamVent',{position:v(.682,.047,-.371)});
      expect(a).toBeGreaterThan(0);expect(b).toBeGreaterThan(0);expect(b).not.toBe(a);
      // Long enough for every first valve, shorter than the shortest
      // recharge. The parallel idle plumes produce many more particles.
      const report=walk(186);
      expect(report.fixtures.valvePulses).toBe(4);
      expect(report.calls.steamVent).toBe(6);
      expect(report.fixtures.kinds.steam.emissions).toBeGreaterThan(4);
      expect(report.dropped).toBe(0);
      fx.reset();
      expect(fx.counts.steamVent).toBe(0);
    }
  });
  it('places foreground crowns on the actual drops with sub-tick ages, across an optical reset',()=>{
    const elevation=(x:number)=>surface(x)+.022;
    const rain={wind:{x:-.681,z:.317},intensity:.897,exposureAt:()=>1,disturb:()=>{},
      landings:landingQuery(elevation)};
    // Make a second immutable reference, never ask Wash which index
    // it prefers, and never retain a reference to its pooled buffer.
    const reference=landingQuery(elevation);
    const {fx,camera}=stage([],rain);
    const wash=fx.wash!;
    let events=0,matched=0,time=0;
    const dt=1/120;
    for(let tick=1;tick<=186;tick++) {
      if(tick===91) {
        fx.reset();
        expect(wash.live).toBe(0);
        expect(wash.state().synchronized).toBe(0);
      }
      time+=dt;
      camera.position.x=Math.sin(.028*tick)*2.847;
      camera.position.z-=.029;
      const agreed=reference(time,dt,camera.position);
      const count=wash.state().synchronized;
      fx.step(dt,null);
      events+=wash.state().synchronized-count;
      const normal=v(-.049,1,0).normalize();
      for(let i=0;i<wash.live;i++) {
        const contact=wash.splashes[i];
        if(contact.age>=dt) continue;
        const point=contact.p.clone().addScaledVector(normal,-.0031);
        expect(contact.n.dot(normal)).toBeGreaterThan(.999999);
        let best=Infinity,age=-1;
        for(let k=0;k<agreed.count*5;k+=5) {
          const distance=Math.hypot(point.x-agreed.data[k],point.y-agreed.data[k+1],
            point.z-agreed.data[k+2]);
          if(distance<best) {best=distance;age=agreed.data[k+4];}
        }
        // No rails, authored fixtures, props, character or runoff
        // exist in this fixture. Every birth must be a real landing.
        expect(best).toBeLessThan(.000003);
        expect(contact.age).toBeCloseTo(age,7);
        matched++;
      }
    }
    expect(events).toBeGreaterThan(300);
    expect(matched).toBe(events);
    expect(wash.state()).toMatchObject({outer:0,recycled:0});
  });
  it('rejects shielded and missing supports without stacking drops underneath a roof',()=>{
    const rain={wind:{x:0,z:0},intensity:1,disturb:()=>{},exposureAt:()=>0,
      landings:landingQuery(()=>3.1)};
    const {fx,walk}=stage([],rain);
    const a=walk(62).rain!;
    expect(a.concealed).toBeGreaterThan(61);
    expect(a.impacts).toBe(0);
    expect(a.live).toBe(0);
    expect(a.synchronized).toBe(0);
    // Even a real tread cannot eject a splash through an upper slab.
    fx.wash!.footfall(v(0,.008,0),1,6.72,1.31);
    expect(fx.wash!.live).toBe(0);
    // Runoff is independent: an actual drain *can* shed water on
    // sheltered pavement. It must not be recorded as a falling drop.
    fx.wash!.fixture({...tree,position:v(0,1.77,0),kind:'drip'},2,1);
    const b=walk(104).rain!;
    expect(b.runoff).toBe(2);
    expect(b.synchronized).toBe(0);
  });
});

describe('branch and carpet simulation',()=>{
  it('primes behind the loader without advancing the live sequence or producing a visible cue',()=>{
    const {fx,walk}=stage();
    const before=fx.sakura.random.save();
    const state=fx.sakura.state();
    const records=new Set(fx.sakura.bank);
    fx.sakura.rehearse(new Cue());
    expect(fx.sakura.random.save()).toBe(before);
    expect(fx.sakura.state()).toEqual(state);
    expect(fx.active).toBe(0);
    expect(fx.counts.petalFall).toBe(0);
    expect(fx.sakura.bank.every(item=>records.has(item))).toBe(true);
    const a=walk(1);
    expect(a.petals.born).toBeGreaterThan(150);
    expect(a.calls.petalFall).toBe(1);
    expect(()=>fx.sakura.rehearse(new Cue())).toThrow('active botanical pool');
  });
  it('keeps every visible canopy immediate and carries only offscreen arrivals',()=>{
    const all=[-9,-21,-46,-47,-49,-51].map((z,id)=>({...tree,id,position:v(0,4.76,z)}));
    const {fx,walk,camera}=stage(all);
    const first=walk(1);
    const foreground=first.petals.sources.map(s=>s[0]);
    expect(foreground).toEqual([0,1]);
    expect(first.petals.born).toBeGreaterThan(300);
    expect(first.calls.petalFall).toBe(2);
    for(let n=3;n<=6;n++)expect(walk(1).calls.petalFall).toBe(n);
    expect(fx.sakura.state().sources.every(s=>s[1]>=150)).toBe(true);
    expect(fx.dropped).toBe(0);
    fx.reset();camera.position.set(0,1.4,0);walk(1);
    camera.position.z=192;
    const departed=walk(6);
    expect(departed.calls.petalFall).toBe(2);
    expect(departed.petals.live).toBe(0);
    fx.reset();camera.position.z=0;walk(1);
    // A camera relocation can overtake the carry budget. All four
    // pending trees are now visible; none waits for a later tick.
    camera.position.z=-49;
    expect(walk(1).calls.petalFall).toBe(6);
  });
  it('pre-rolls once and samples the same slope, puddles and local neon as the district',()=>{
    const {fx,walk,probe}=stage();
    const a=walk(2).petals;
    expect(a.targets).toBe(1);
    expect(a.airborne).toBeGreaterThan(45);expect(a.settled).toBeGreaterThan(84);
    expect(a.puddles).toBeGreaterThan(23);expect(a.puddles).toBeLessThan(a.settled);
    expect(a.panels).toBeGreaterThan(a.drawn);
    const bank=fx.sakura.bank.slice(0,a.live);
    const p=bank.find(t=>t.settled&&t.wet>.75)!;
    expect(p.p.y-surface(p.p.x)).toBeGreaterThan(.003);
    expect(p.p.y-surface(p.p.x)).toBeLessThan(.013);
    expect(p.tilt.dot(v(-.049,1,0).normalize())).toBeGreaterThan(.9999);
    const old=p.bounce.clone();probe.color.set(1,0,0);
    expect(p.bounce.equals(old)).toBe(true);
    const leaf=bank.find(b=>!b.settled&&b.p.y>1.27)!;
    const x=leaf.p.x,roll=leaf.roll;
    walk(55);
    expect(Math.abs(leaf.p.x-x)).toBeGreaterThan(.003);
    expect(Math.abs(leaf.roll-roll)).toBeGreaterThan(.003);
    const b=walk(394);
    expect(b.calls.petalFall).toBe(2);
    expect(b.petals.born-a.born).toBeLessThan(95);
    expect(b.petals.landings).toBeGreaterThan(14);expect(b.petals.wetLandings).toBeGreaterThan(8);
    expect(b.dropped).toBe(0);
    expect(b.drawCalls).toBe(1);
    const bytes=fx.solid.data.subarray(0,fx.solid.count*4*13);
    expect(bytes.every(Number.isFinite)).toBe(true);
    expect(bytes.some((x,i)=>i%13===9&&x===Brush.Petal)).toBe(true);
    expect(bytes.some((x,i)=>i%13===9&&x===Brush.ContactShade)).toBe(true);
  });
  it('uses actual blade, dash and wall contact paths, with no repeats from a held swing',()=>{
    const {fx,walk,dispatch}=stage();
    walk(1);
    const point=v(.17,1.07,-4.53);
    const actor={position:point,eye:v(.17,1.73,-4.53),state:'skate',bladeBase:pin,
      bladeTip:v(.94,1.197,-5.06),velocity:v(8,0,-4),forward:v(0,0,-1),speed:10,slowMo:1,
      alive:true,blade:{active:true,swingId:7,attack:'slashL',base:pin,tip:v(0,1.33,-6),edgeDir:v(-1,0,0)}};
    const runner=actor as unknown as PlayerApi;
    walk(59,runner);
    expect(fx.counts.bladeTrail).toBe(1);
    expect(fx.sakura.impulse.slash).toBe(1);
    actor.blade.swingId=8;
    walk(2,runner);
    expect(fx.sakura.impulse.slash).toBe(2);
    actor.blade.active=false;actor.state='wallrun';
    walk(23,runner);
    expect(fx.sakura.impulse.wallrun).toBe(1);
    dispatch('player:dash',{from:v(-9,1,-5),to:v(8,1,-5)});
    dispatch('enemy:killed',{enemyId:5,size:'big',at:v(7.32,1,-5)});
    dispatch('world:break',{ownerId:610,kind:'breakable',at:pin,propType:'cherryBough'});
    dispatch('player:dash',{from:v(-9,1,32),to:v(9,1,32)});
    dispatch('enemy:killed',{enemyId:8,size:'small',at:v(0,14,-5)});
    const report=walk(3);
    expect(report.petals.impulses).toEqual({wallrun:1,dash:1,slash:2,kill:1,branch:1});
    expect(report.calls.petalBurst).toBe(6);expect(report.petals.lifted).toBeGreaterThan(24);
    expect(report.petals.released).toBeGreaterThan(162);
    expect(report.calls.speedLines).toBe(2);expect(report.calls.dashStreak).toBe(2);
    expect(report.screenPeaks.speedLines).toBeGreaterThan(.8);
    expect(report.props.cherryBough).toBe(1);
    expect(report.dropped).toBe(0);
  });
  it('ages, culls, recycles and cancels by ticket without allocating a new object',()=>{
    const {fx,camera,walk}=stage();
    const pool=new Set(fx.sakura.bank);
    walk(17);camera.position.z=153;
    const far=walk(2);
    expect(far.petals.live).toBe(0);expect(far.petals.culled).toBeGreaterThan(100);
    fx.reset();fx.ambient.enabled=false;camera.position.z=0;
    const params={position:tree.position,scale:tree.scale,direction:v(-1,0,0),duration:.009};
    const one=fx.emit('petalBurst',params);
    walk(2);
    const two=fx.emit('petalBurst',params);
    fx.stop(one);fx.stop(one);
    expect(fx.sakura.live).toBeGreaterThan(24);
    expect(fx.sakura.bank.slice(0,fx.sakura.live).every(t=>t.ticket===two)).toBe(true);
    fx.stop(two);expect(fx.sakura.live).toBe(0);
    for (let i=0;i<46;i++) fx.emit('petalBurst',params);
    const storm=walk(27);
    expect(storm.petals.peak).toBe(storm.petals.capacity);
    expect(storm.petals.reclaimed).toBeGreaterThan(0);expect(storm.dropped).toBe(0);
    expect(fx.sakura.bank.every(t=>pool.has(t))).toBe(true);
    fx.reset();
    expect(fx.sakura.state().live).toBe(0);expect(fx.sakura.state().sources).toHaveLength(0);
  });
});

describe('district surfaces',()=>{
  it('routes each of the 21 fixtures by its stored prop identity, never a blanket glass response',()=>{
    const {fx,dispatch}=stage([]);
    const cuts:Record<string,VfxName[]> = {
      carryCase:['bladeSparks','debrisSmoke'],pallet:['debrisSmoke'],cask:['oilSpray','bladeSparks'],
      sack:['debrisSmoke'],skip:['bladeSparks'],neonStand:['neonShatter','electricArc','hologramFlicker'],
      tubeRail:['electricArc','neonShatter'],paperLight:['embers'],gardenLantern:['glassShatter','embers'],
      counterGlass:['glassShatter'],bottleRack:['glassShatter'],cooler:['glassShatter','coolantSpray','steamVent'],
      chargePort:['electricArc','explosion','neonShatter'],junction:['electricArc','bladeSparks','embers'],
      dropLamp:['electricArc','glassShatter'],powerLead:['electricArc'],relayDrone:['oilSpray','electricArc','explosion'],
      steamRiser:['steamVent','bladeSparks'],grocer:['debrisSmoke'],flowerPot:['debrisSmoke','petalBurst'],
      cherryBough:['petalBurst'],
    };
    let id=0;
    for (const [name,expected] of Object.entries(cuts)) {
      fx.reset();
      dispatch('world:break',{ownerId:id++,kind:'breakable',propType:name,material:'metal',at:pin});
      expect(fx.state().hooks['world:break']).toBe(1);
      expect(fx.state().props[name]).toBe(1);
      expect(Object.keys(fx.counts).filter(k=>fx.counts[k as VfxName]).sort(),name).toEqual(expected.sort());
      expect(fx.state().dropped).toBe(0);
    }
    expect(id).toBe(21);
    fx.reset();
    for (const material of ['neon','energy','metal','glass','plastic','wetAsphalt'] as const) {
      dispatch('world:break',{ownerId:id++,kind:'breakable',at:pin,material});
    }
    expect(fx.counts).toMatchObject({neonShatter:1,electricArc:1,bladeSparks:1,glassShatter:1,debrisSmoke:1,rainSplash:1});
  });
  it('services the whole fixture vocabulary and clears per-source counters',()=>{
    const {fx,walk}=stage(fixtures.map((kind,id)=>({...tree,id,kind,scale:kind==='petals'?3.3:.673})));
    const observed=walk(342);
    expect(observed.fixtures).toMatchObject({total:9,entered:9,emitted:9});
    for (const k of fixtures) expect(observed.fixtures.kinds[k].emissions,k).toBeGreaterThan(0);
    expect(observed.calls.steamVent).toBeGreaterThan(0);
    expect(observed.calls.hologramFlicker).toBeGreaterThan(0);
    expect(observed.calls.embers).toBeGreaterThan(0);
    fx.reset();
    expect(fx.state().fixtures.emitted).toBe(0);expect(fx.sakura.live).toBe(0);
  });
  it('admits each physical surface once and leaves an independent atelier dry',()=>{
    const a=new Three.Scene(),b=new Three.Scene();
    const material=new Three.MeshPhysicalNodeMaterial({roughness:.411,clearcoat:.61});
    dressViewmodel(material,a,'blade');
    const sleeve=material.clearcoatNormalNode;
    expect(sleeve).toBeTruthy();
    dressViewmodel(material,a,'blade');
    expect(sleeve).toBe(material.clearcoatNormalNode);
    filmFor(a).update(91.244,.663,.74,-.86);
    expect(filmFor(a).variant.blade).toBe(1);
    expect(filmFor(a).water.value.z).toBe(.74);
    expect(filmFor(b).water.value.z).toBe(0);
    material.dispose();
  });
});
