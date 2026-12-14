/**
 * Run the world and its event/FX boundary, not a synthetic break message.
 * There is no DOM in this test: only the GPU surface and word texture are
 * stubbed. The generated city, Rapier broad phase, emitter identities,
 * world-break hook, bus, physical effect instances and their pools are real.
 */
import * as T from 'three/webgpu';
import {beforeAll,afterAll,describe,expect,it,vi} from 'vitest';
import {Emitter,Rng} from 'kiln-engine';
import {Layer,services,type CutEvent,type GameEvents,type Vec3,type VfxName} from '../../src/shared/contracts';
import {createWorldModule,type CityPhysics,type WorldContext} from '../../src/world';
import {V,at,solidMask,type Placement} from '../../src/world/blueprint';
import {trade} from '../../src/world/trade';
import {repairYard} from '../../src/world/repair-yard';
import {salvage} from '../../src/world/salvage';
import {chargePort,cooler,cask,sack,skip} from '../../src/world/freight';
import {pallet} from '../../src/world/market';
import {paperLight} from '../../src/world/saffron-kit';
import {Press} from '../../src/world/fabricator';
import {Effects,subscribe} from '../../src/vfx';
import {ScreenSignal} from '../../src/post/signal';
import type {Stage,Context} from '../../src/enemies/data';

vi.mock('../../src/world/view',()=>({
  buildView:()=>({groundWetness:()=>.71,dispose(){},stats:()=>({})}),
}));
vi.mock('../../src/lighting/surfaces',()=>({loadWordSheet:async()=>null}));

describe('Street fixtures / installed owners to VFX',()=>{
  const stage={camera:new T.PerspectiveCamera(76,16/9,.04,520),scene:new T.Scene(),
    host:{renderer:{backend:{}}}};
  const events=new Emitter<GameEvents>(),bin:(()=>void)[]=[];
  const scope={add:(fn:()=>void)=>bin.push(fn)};
  const ctx={scope,events,render:stage,rng:new Rng('sluice'),flags:{debug:false},loop:{fixedDt:1/120}};
  const module=createWorldModule();
  const log:GameEvents['world:break'][]=[];
  let world:CityPhysics,fx:Effects;
  beforeAll(async()=>{
    await module.init!(ctx as unknown as WorldContext);
    world=services.world as CityPhysics;
    fx=new Effects(world,new ScreenSignal(),stage as unknown as Stage,new Rng('fixture acceptance'));
    services.vfx=fx;
    subscribe(ctx as unknown as Context,fx);
    scope.add(events.on('world:break',e=>log.push(e)));
  },45000);
  afterAll(()=>{
    fx?.dispose();
    services.vfx=null;
    for(const release of bin.reverse()) release();
  });

  function cut(p:Placement,point:Vec3) {
    const event:CutEvent={swingId:41,attack:'travel',point,planeNormal:V(0,1,0),
      edgeDir:V(1,0,0),speed:18,from:V(0,0,-1)};
    const n=log.length;
    expect(world.breakProp(p.ownerId,event)).toBe(true);
    expect(world.breakProp(p.ownerId,event)).toBe(false);
    world.step(1/120);
    expect(log.length).toBe(n+1);
    expect(log[n]).toMatchObject({ownerId:p.ownerId,propType:p.type,kind:'breakable',at:point});
    expect(fx.state().props[p.type]).toBeGreaterThan(0);
  }
  function visit(p:Vec3,n=4) {
    stage.camera.position.copy(p);
    for(let i=0;i<n;i++) {fx.step(1/120,null);fx.signal.advance(1/120);}
    fx.draw(.91);
  }
  it('ties each of the twenty cherry trees to one crown emitter, one root and six cut spans',()=>{
    const trees=world.plan.props.filter(p=>p.type==='cherry');
    const boughs=world.plan.props.filter(p=>p.type==='cherryBough');
    const emitters=world.ambientSpots.filter(s=>s.kind==='petals');
    expect(trees.length).toBeGreaterThanOrEqual(20);
    expect(boughs.length).toBe(trees.length);
    expect(emitters.length).toBe(trees.length);
    for(const tree of trees) {
      const branch=boughs.find(b=>b.origin.x===tree.origin.x&&b.origin.z===tree.origin.z)!;
      const spot=emitters.find(s=>s.position.x===tree.origin.x&&s.position.z===tree.origin.z)!;
      expect(spot.position.y-tree.origin.y).toBeGreaterThan(4);
      const spans=world.plan.solids.filter(o=>o.surface.ownerId===branch.ownerId);
      expect(spans.length).toBe(6);
      expect(spans.every(o=>o.limb&&o.layer===Layer.Breakable)).toBe(true);
      expect(world.nav.clear(tree.origin.x,tree.origin.y,tree.origin.z,.23)).toBe(false);
    }
  });
  it('disables only a cut low branch and restores the canopy without a second burst',()=>{
    fx.reset();
    const tree=world.plan.props.find(p=>p.section===2&&p.type==='cherry')!;
    const branch=world.plan.props.find(p=>p.section===2&&p.type==='cherryBough')!;
    const spans=world.plan.solids.filter(o=>o.surface.ownerId===branch.ownerId);
    const ray=()=>{
      const {x,y,z}=spans.at(-2)!.origin;
      return world.raycast(V(x,y+.38,z),V(0,-1,0),.665,Layer.Breakable);
    };
    const trunk=()=>world.raycast(at(tree,0,1.57,-1.131),V(-tree.s,0,-tree.c),1.37,Layer.WorldSolid);
    const basin=()=>world.raycast(at(tree,.783,.922,0),V(0,-1,0),1,Layer.WorldSolid);
    visit(at(tree,.7,1.57,-3.41));
    expect(fx.counts.petalFall).toBeGreaterThan(0);
    expect(fx.sakura.live).toBeGreaterThan(64);
    expect(ray().surface?.ownerId).toBe(branch.ownerId);
    expect(trunk().surface?.ownerId).toBe(tree.ownerId);
    expect(basin().surface?.ownerId).toBe(tree.ownerId);
    cut(branch,ray().point);
    expect(fx.counts.petalBurst).toBe(1);
    expect(ray().hit).toBe(false);
    expect(spans.every(o=>o.broken&&!world.colliders[o.id-1].isEnabled())).toBe(true);
    expect(trunk().surface?.ownerId).toBe(tree.ownerId);
    expect(basin().surface?.ownerId).toBe(tree.ownerId);
    world.reset();world.step(1/120);
    expect(ray().surface?.ownerId).toBe(branch.ownerId);
    expect(fx.counts.petalBurst).toBe(1);
    expect(fx.dropped).toBe(0);
  });
  it('emits sparks from the installed charcoal tray, not just from a synthetic call',()=>{
    fx.reset();
    const trays=world.ambientSpots.filter(q=>q.kind==='embers');
    const kitchens=world.plan.props.filter(p=>p.type==='hawker');
    expect(trays.length).toBeGreaterThanOrEqual(kitchens.length);
    const vent=trays[0];
    visit(vent.position,283);
    expect(fx.counts.embers).toBeGreaterThan(0);
    expect(fx.state().fixtures.kinds.embers.emissions).toBeGreaterThan(0);
    expect(fx.dropped).toBe(0);
  });
  it('casts against installed parts, takes only the matching circuit down, emits once and restores',()=>{
    const expected:Record<string,VfxName[]>={
      carryCase:['bladeSparks','debrisSmoke'],pallet:['debrisSmoke'],cask:['oilSpray','bladeSparks'],
      sack:['debrisSmoke'],skip:['bladeSparks'],neonStand:['neonShatter','electricArc','hologramFlicker'],
      tubeRail:['electricArc','neonShatter'],paperLight:['embers'],gardenLantern:['glassShatter','embers'],
      counterGlass:['glassShatter'],bottleRack:['glassShatter'],cooler:['glassShatter','coolantSpray','steamVent'],
      chargePort:['electricArc','explosion','neonShatter'],junction:['electricArc','bladeSparks','embers'],
      dropLamp:['electricArc','glassShatter'],powerLead:['electricArc'],relayDrone:['oilSpray','electricArc','explosion'],
      steamRiser:['steamVent','bladeSparks'],grocer:['debrisSmoke'],flowerPot:['debrisSmoke','petalBurst'],
      cherryBough:['petalBurst'],
    };
    const propList=Array.from(world.plan.breakableProps.values());
    expect(Array.from(new Set(propList.map(p=>p.type))).sort()).toEqual(Object.keys(expected).sort());
    const fired=new Set<string>();
    // Require at least one reachable exposed surface of each kind.
    // An origin embedded in another solid is NOT evidence of a hit.
    for(const [name,responses] of Object.entries(expected)) {
      let target:{prop:Placement;point:Vec3}|undefined;
      approach: for(const prop of propList) {
        if(prop.type!==name)continue;
        const group=world.plan.sections[prop.section].solids.filter(o=>o.surface.ownerId===prop.ownerId);
        for(const o of group) {
          if(o.layer!==Layer.Breakable) continue;
          for(const [dx,dy,dz] of [[0,0,1],[1,0,0],[-1,0,0],[0,0,-1],[0,1,0],[0,-1,0]]) {
            const span=.411+Math.abs(dx*o.size.x+dy*o.size.y+dz*o.size.z)/2;
            const eye=at(o,dx*span,dy*span,-dz*span);
            const ray=world.raycast(eye,V(o.origin.x-eye.x,o.origin.y-eye.y,o.origin.z-eye.z),span+.011,solidMask);
            if(ray.hit&&ray.distance>.182&&ray.surface?.kind==='breakable'&&ray.surface.ownerId===prop.ownerId) {
              target={prop,point:{...ray.point}};
              break approach;
            }
          }
        }
      }
      expect(target,'No exposed surface: '+name).toBeDefined();
      const {prop,point}=target!,key=prop.ownerId;
      const group=world.plan.sections[prop.section].solids.filter(o=>o.surface.ownerId===key);
      const lamps=world.plan.lamps.filter(l=>l.ownerId===key);
      const before=world.sampleAmbient(point).intensity;
      fx.reset();
      cut(prop,point);
      expect(world.broken).toBe(1);
      expect(world.plan.unpowered(key)).toBe(true);
      for(const part of group) {
        const remote=part.layer!==Layer.Breakable;
        expect(part.broken).toBe(!remote);
        expect(world.colliders[part.id-1].isEnabled()).toBe(remote);
      }
      if(lamps.length)expect(world.sampleAmbient(point).intensity).toBeLessThanOrEqual(before);
      const report=fx.state();
      expect(report.hooks['world:break']).toBe(1);
      const names=Object.keys(fx.counts).filter(k=>fx.counts[k as VfxName]);
      expect(names.sort(),name).toEqual(responses.sort());
      for(const n of names)fired.add(n);
      visit(point,5);
      expect(fx.dropped).toBe(0);
      world.reset();world.step(1/120);
      expect(world.broken).toBe(0);
      expect(world.plan.unpowered(key)).toBe(false);
      expect(world.sampleAmbient(point).intensity).toBeCloseTo(before,5);
      expect(group.every(o=>!o.broken&&world.colliders[o.id-1].isEnabled())).toBe(true);
      expect(fx.state().hooks['world:break']).toBe(1);
    }
    for(const name of ['neonShatter','glassShatter','embers','explosion','petalBurst'])expect(fired.has(name)).toBe(true);
  });
  it('has a finite mesh with no lit surfaces after disconnection, for each installed variation',()=>{
    const make:Record<string,(b:Press,k:number)=>void>={
      chargePort,cooler,cask,sack,skip,pallet,paperLight,...salvage,...trade,...repairYard,
    };
    const visited=new Set<string>();
    for(const p of world.plan.breakableProps.values()) {
      if(p.type==='carryCase'||p.type==='cherryBough')continue;
      const key=p.type+'-'+p.variation;
      if(visited.has(key))continue;
      visited.add(key);
      const normal=make[p.type],wreck=make[p.type+'-broken'];
      expect(wreck,p.type).toBeDefined();
      expect(normal,p.type).toBeDefined();
      for(let i=0;i<3;i++) {
        const press=new Press(i%2);
        (i===2?wreck:normal)(press,p.variation);
        const g=press.finish();
        try {
          for(const a of ['position','normal','uv','alloy','pigment']) {
            expect(g.getAttribute(a).array.every(Number.isFinite),key+' / '+a).toBe(true);
          }
          expect(g.index!.count).toBeGreaterThan(180);
          const extent=g.boundingBox!.getSize(new T.Vector3());
          expect(extent.length(),key+' exceeds the installed footprint').toBeLessThan(4.5);
          const limit=p.type==='paperLight'?-1:p.type==='dropLamp'?-.26:-.059;
          expect(g.boundingBox!.min.y,key+' protrudes below its base').toBeGreaterThan(limit);
          if(i===2)expect(press.phosphors.length,p.type).toBe(0);
        } finally {g.dispose();}
      }
    }
    expect(visited.size).toBeGreaterThan(28);
  });
});
