import R from '@dimforge/rapier3d-compat';
import {afterAll,beforeAll,describe,expect,it} from 'vitest';
import {MOVE,type Vec3} from '../../src/shared/contracts';
import {PracticalSurvey,SourcePose} from '../../src/lighting/emitters';
import {CityPhysics,movementMask} from '../../src/world/collision';
import {at,solidMask,V,type Section} from '../../src/world/blueprint';
import {makeDistrict} from '../../src/world/district';
import {Press} from '../../src/world/fabricator';
import {gateHeader,gateSignal} from '../../src/world/gate-kit';
import {gateHeight,gateWidth,leafHeight,stopperTime,stroke,travelDuration,
  type LockAssembly} from '../../src/world/locks';
import {approach,podium} from '../../src/world/watch';

const Hz=120,dt=1/Hz;
const low=MOVE.crouchHeight,high=MOVE.capsuleHeight;
const lift=(p:Vec3,y:number)=>V(p.x,p.y+y,p.z);
const look=(a:Vec3,b:Vec3)=>V(b.x-a.x,b.y-a.y,b.z-a.z);
const rot={x:0,y:0,z:0,w:1};

describe('District interlocks • actual seeded raid and Rapier world',()=>{
  let world:CityPhysics;
  const sequence:string[]=[];
  const fixtures=new Map<number,number>();
  let lamps:PracticalSurvey;
  beforeAll(async()=>{
    await R.init();
    const city=makeDistrict(489935321);
    world=new CityPhysics(city,R,dt);
    world.onGate=e=>sequence.push(e.encounter+':'+e.state);
    lamps=new PracticalSurvey(city,[]);
    for(const p of city.props) if(p.type==='gateHeader'||p.type==='gateSignal') {
      const b=new Press();
      (p.type==='gateHeader'?gateHeader:gateSignal)(b,p.variation);
      fixtures.set(p.ownerId,b.phosphors.length);
      lamps.capture(b.phosphors,p.section,[p]);
    }
    lamps.finish();
  },55_000);
  afterAll(()=>world?.dispose());
  function checkPower(g:LockAssembly) {
    const pose=new SourcePose();
    for(let i=0;i<2;i++) {
      const owner=g.indicator[i],on=g.state==='locked'?i===0:i===1;
      expect(world.plan.unpowered(owner)).toBe(!on);
      expect(fixtures.get(owner)).toBeGreaterThan(7);
      const circuit=lamps.points.filter(p=>p.signal===owner);
      expect(circuit.length).toBe(i===0?3:5);
      for(const p of circuit) {
        expect(p.emitter?.owner).toBe(owner);
        pose.write(p.emitter,world.plan);
        expect(pose.centre.w>0).toBe(on);
      }
    }
  }
  function shot(g:LockAssembly,q:Section,x:number,y:number,extent=1.149) {
    return world.raycast(at(q,x,y,g.station-extent),g.forward,2*extent,solidMask);
  }
  function sweep(g:LockAssembly,q:Section,x:number,h:number,y=0,metres=2.824) {
    const r=MOVE.capsuleRadius;
    const shape=new R.Capsule(h/2-r,r);
    const p=at(q,x,h/2+.033+y,g.station-metres*.5);
    const velocity=V(g.forward.x*MOVE.surfCap,0,g.forward.z*MOVE.surfCap);
    return world.physicsWorld.castShape(p,rot,velocity,shape,0,metres/MOVE.surfCap,true,undefined,movementMask);
  }
  function through(g:LockAssembly,q:Section,open:boolean) {
    const a=at(q,0,0,g.station-1.446),b=at(q,0,0,g.station+1.446);
    expect(world.walkable(a,b,.38)).toBe(open);
    expect(world.findPath(a,b,.38).length>0).toBe(open);
    for(const x of [-2.69,-1.31,0,1.31,2.69]) for(const h of [low,high]) {
      const hit=sweep(g,q,x,h);
      if(open) expect(hit).toBeNull();
      else expect(hit?.collider).toBe(world.colliders[g.leaf-1]);
    }
    for(let i=-31;i<=31;i++) for(const y of [.113,.539,1.127,1.666,2.76,3.81,4.79]) {
      const hit=shot(g,q,.1*i,y);
      if(open===hit.hit) throw Error('Aperture '+g.id+' '+i+' '+y+' on '+hit.surface?.ownerId);
    }
  }
  function perimeter(g:LockAssembly,q:Section) {
    const left=g.left+.011,right=g.right-.011;
    // Wall routes, ledger edges, both deck seams, street rails, the split
    // between the moving element and the header, and the vertical shell.
    const sides=[left,left+.137,-q.width/2,-gateWidth/2-.011,-gateWidth/2+.011,0,
      gateWidth/2-.011,gateWidth/2+.011,q.width/2,right-.137,right];
    const height=[world.boundsMin.y-q.origin.y+.119,-8,-.033,.031,.511,1.622,2.648,
      4.999,gateHeight-.008,gateHeight+.008,6.631,10.887,17.991,world.boundsMax.y-q.origin.y-.119];
    for(const x of sides) for(const y of height) {
      const hit=shot(g,q,x,y);
      if(!hit.hit) throw Error('Open net on '+g.id+' at '+x+','+y);
    }
    // Continuous sweep at skating / dash / grapple / surfing height from
    // shoulder to shoulder, including outside the street walls.
    for(let x=left+.37;x<right-.37;x+=2.54) for(const y of [-4,0,2.6,5.8,13.71,26.73]) {
      if(!sweep(g,q,x,low,y)) throw Error('Escape from '+g.id+' at '+x+','+y);
    }
  }
  for(let id=0;id<13;id++) it('holds, physically lifts and clears exit '+id,()=>{
    const g=world.plan.locks[id],q=world.plan.sections[g.section],c=world.colliders[g.leaf-1];
    expect(g.id).toBe(id);
    sequence.length=0;
    expect(world.gates.start(id)).toBe(true);
    expect(world.gates.start(id)).toBe(false);
    expect(g.wards.length).toBe(4);
    expect(c.isEnabled()).toBe(true);
    checkPower(g);perimeter(g,q);through(g,q,false);
    expect(world.gates.clear(id)).toBe(true);
    expect(world.gates.clear(id)).toBe(false);
    expect(g.state).toBe('opening');
    checkPower(g);
    let last=0,sawLow=false,sawHigh=false;
    const count=Math.round(travelDuration*Hz);
    for(let step=1;step<=count;step++) {
      world.step(dt);
      const s=world.gates.status(id)!;
      if(step<=Math.round(stopperTime*Hz)) expect(s.lift).toBe(0);
      if(step<count) {
        expect(s.colliderEnabled).toBe(true);
        expect(s.state).toBe('opening');
      }
      expect(s.lift>=last).toBe(true);
      expect(Math.abs(c.translation().y-g.centre.y-s.lift)).toBeLessThan(.0001);
      const sill=s.lift+(gateHeight-leafHeight)/2;
      for(const h of [low,high]) {
        const gap=sill-(h+.033);
        if(Math.abs(gap)<.003) continue;
        const pass=!sweep(g,q,0,h);
        if(pass!==(gap>0))throw Error('Sweep desynchronised '+g.id+' at tick '+step+', gap '+gap);
        if(pass&&h===low)sawLow=true;
        if(pass&&h===high)sawHigh=true;
      }
      if(sawHigh&&!sawLow)throw Error('Standing capsule crossed before crouching capsule');
      last=s.lift;
    }
    expect(sawLow&&sawHigh).toBe(true);
    expect(last).toBe(stroke);
    expect(c.isEnabled()).toBe(false);
    expect(g.state).toBe('open');
    expect(sequence).toEqual([id+':locked',id+':opening',id+':open']);
    checkPower(g);through(g,q,true);
    world.gates.respawn();
    expect(g.state).toBe('open');
  },15_000);
  it('never seals or emits a fourteenth false exit at the last fight',()=>{
    const g=world.plan.locks[13],q=world.plan.sections[g.section];
    sequence.length=0;
    expect(world.gates.snapshot().length).toBe(13);
    expect(g.leaf).toBe(0);expect(g.wards).toEqual([]);
    world.gates.start(13);checkPower(g);through(g,q,true);
    world.gates.clear(13);checkPower(g);through(g,q,true);
    expect(g.state).toBe('open');
    expect(sequence).toEqual([]);
  });
  it('retries unfinished rooms but never strands a returning player',()=>{
    const g=world.plan.locks[2],q=world.plan.sections[g.section];
    world.gates.start(2);world.step(dt);
    sequence.length=0;
    world.gates.respawn();world.step(dt);
    expect(g.state).toBe('locked');through(g,q,false);
    expect(sequence).toEqual([]);
    world.gates.start(2);
    expect(sequence).toEqual(['2:locked']);
    world.gates.clear(2);world.step(.361);
    expect(g.motion.lift).toBeGreaterThan(.4);
    world.gates.respawn();world.step(.811);
    expect(g.state).toBe('open');
    world.gates.start(3);world.gates.respawn();
    expect(g.state).toBe('open');
    sequence.length=0;
    world.reset();world.step(dt);
    expect(world.gates.snapshot().every(s=>s.state==='locked'&&s.colliderEnabled&&!s.lift)).toBe(true);
    expect(sequence).toEqual([]);
    through(g,q,false);
  });
  it('restores exactly completed encounters without a second opening cue or stale collider',()=>{
    const locks=world.gates,gates=world.plan.locks;
    const restored=[0,1,4,9,12];
    locks.start(3);locks.clear(3);world.step(.39);
    expect(gates[3].state).toBe('opening');
    sequence.length=0;
    expect(locks.restore(restored)).toBe(true);
    world.step(dt);
    for(const gate of gates) {
      const open=restored.includes(gate.id);
      expect(gate.state).toBe(open?'open':'locked');
      checkPower(gate);
      if(!gate.leaf)continue;
      const entry=world.colliders[gate.leaf-1];
      expect(entry.isEnabled()).toBe(!open);
      expect(gate.motion.lift).toBe(open?stroke:0);
      expect(entry.translation().y).toBeCloseTo(gate.centre.y+gate.motion.lift,4);
      through(gate,world.plan.sections[gate.section],open);
    }
    const snapshot=locks.snapshot();
    for(const malformed of [[0,-1],[0,3,3],[gates.length],[2.5],[Number.NaN]]) {
      expect(locks.restore(malformed)).toBe(false);
      expect(locks.snapshot()).toEqual(snapshot);
    }
    locks.respawn();
    world.step(.93);
    expect(locks.snapshot()).toEqual(snapshot);
    expect(sequence).toEqual([]);
    expect(locks.restore([])).toBe(true);
    world.step(dt);
    expect(locks.snapshot().every(g=>g.state==='locked'&&g.colliderEnabled&&!g.lift)).toBe(true);
    expect(sequence).toEqual([]);
  });
  it('keeps every patrol, raised approach and firing lane navigable',()=>{
    let posts=0;
    expect(world.enemySpawns.length).toBe(69);
    for(const e of world.enemySpawns) {
      const radius=e.size==='big'?.68:.38;
      let p=e.position;
      for(const point of e.patrol) {
        expect(world.findPath(p,point,radius).length,e.id+' patrol').toBeGreaterThan(0);
        p=point;
      }
      if(e.archetype!=='gunner'&&e.archetype!=='sniper') continue;
      posts++;
      const q=world.plan.sections[world.plan.locks[e.encounter].section],a=approach(q);
      for(const point of [e.cover!,e.peek!,e.perch!]) {
        expect(point.y-q.origin.y).toBeCloseTo(podium.height,6);
        expect(world.findPath(e.position,point,radius).length,e.id+' approach').toBeGreaterThan(0);
        const floor=world.raycast(lift(point,.2),V(0,-1,0),.3,solidMask);
        expect(floor.point.y).toBeCloseTo(point.y,4);
        expect(floor.normal.y).toBeGreaterThan(.9999);
        const d=look(a,lift(point,1.517));
        const obstructed=world.raycast(a,d,Math.hypot(d.x,d.y,d.z),solidMask);
        expect(obstructed.hit,e.id+' at '+point.x+' '+point.z).toBe(point===e.cover);
      }
      expect(world.walkable(e.cover!,e.peek!,radius)).toBe(true);
      expect(world.walkable(e.peek!,e.perch!,radius)).toBe(true);
    }
    expect(posts).toBe(33);
  },20_000);
});
