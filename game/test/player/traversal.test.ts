import {afterAll,beforeAll,beforeEach,describe,expect,it} from 'vitest';
import R from '@dimforge/rapier3d-compat';
import {Layer,MOVE,type GameEvents,type Vec3} from '../../src/shared/contracts';
import {at,bankOffset,localStation,localX,surfPoint,type Section} from '../../src/world/blueprint';
import {CityPhysics} from '../../src/world/collision';
import {makeDistrict} from '../../src/world/district';
import {clipVelocity} from '../../src/player/capsule';
import {point,dot,magnitude,normalize,range,copy} from '../../src/player/math';
import {accelerate,Traversal} from '../../src/player/traversal';
import {Controls} from '../../src/player/controls';

const dt=1/120;
const events:(keyof GameEvents)[]=[];
let city:CityPhysics;
let runner:Traversal;
let input:Controls;
function tick(n=1) {
  for (let i=0;i<n;i++) {
    city.step(dt);
    runner.look(input);
    runner.step(dt,input);
    input.clearEdges();
  }
}
function launch(q:Section,x:number,station:number,height=0,speed:number=MOVE.skateMax) {
  input.clear();
  input.forward=1;
  runner.warp(at(q,x,height,station),q.yaw,0,point(-q.s*speed,0,-q.c*speed));
}
function station(q:Section):number {return localStation(q,runner.body.x,runner.body.z);}
function detail(q?:Section) {
  return JSON.stringify({at:runner.body,v:runner.velocity,
    local:q?[localX(q,runner.body.x,runner.body.z),station(q)]:null,
    events:events.slice(-12),...runner.report()});
}

describe('Velocity and projection',()=>{
  it('limits the wish component, not total air speed',()=>{
    const v=point(11.26,-.593,-5);
    const add=accelerate(v,point(0,0,1),3,.14);
    expect(add).toBeCloseTo(.14,7);
    expect(v.x).toBe(11.26);
    expect(v.z).toBeCloseTo(-4.86,6);
    expect(accelerate(v,point(1,0,0),3,1)).toBe(0);
    expect(v.y).toBe(-.593);
  });
  it('keeps tangent speed through a bank but removes a head-on solid impact',()=>{
    const n=normalize(point(.817,.57,.084));
    const v=point(-4.3,-9.1,-21.7);
    const speed=magnitude(v);
    clipVelocity(v,n,true);
    expect(dot(v,n)).toBeCloseTo(0,8);
    expect(magnitude(v)).toBeCloseTo(speed,8);
    clipVelocity(v,point(0,0,1));
    expect(v.z).toBe(0);
    expect(magnitude(v)).toBeLessThan(speed);
  });
});

describe('Physical player in Sluice Twelve, 120 Hz',{timeout:25000},()=>{
  beforeAll(async()=>{
    await R.init();
    city=new CityPhysics(makeDistrict(70317),R,dt);
    runner=new Traversal(city,name=>events.push(name));
    input=new Controls();
  },45_000);
  afterAll(()=>{runner?.dispose();city?.dispose();});
  beforeEach(()=>{
    input.clear();
    runner.respawn(city.playerStart);
    runner.clearStats();
    events.length=0;
  });
  it('uses foot coordinates for respawn, reaches the glide cap and coasts down',()=>{
    expect(runner.capsule.grounded).toBe(true);
    expect(runner.body.y).toBeCloseTo(.9,2);
    expect(runner.eye.y).toBeCloseTo(MOVE.eyeHeight,2);
    input.forward=1;
    tick(120);
    expect(runner.speed,detail()).toBeCloseTo(MOVE.skateMax,4);
    expect(runner.state).toBe('skate');
    expect(runner.body.z).toBeLessThan(-9);
    tick(24);
    expect(runner.capsule.grounded).toBe(true);
    input.forward=0;
    tick(77);
    expect(runner.speed,detail()).toBeLessThan(.005);
    expect(runner.foot).toBeCloseTo(0,2);
    expect(events.filter(e=>e==='player:land')).toHaveLength(0);
  });
  it('hits the predicted apex, preserves speed and clears every flat jump',()=>{
    for (const q of city.plan.sections.filter(q=>q.type==='jump')) {
      launch(q,0,-.52);
      input.jumpPressed=true;
      let peak=-Infinity;
      for (let i=0;i<89;i++) {
        tick();
        peak=Math.max(peak,runner.foot-q.origin.y);
      }
      expect(peak,detail(q)).toBeCloseTo(MOVE.jumpSpeed**2/(2*MOVE.gravity),2);
      expect(station(q),detail(q)).toBeGreaterThan(q.length+.35);
      expect(runner.capsule.grounded,detail(q)).toBe(true);
      expect(Math.abs(runner.foot-q.end.y)).toBeLessThan(.009);
    }
    for (const fork of city.plan.branches) {
      const q=city.plan.sections[fork.section];
      const x=localX(q,fork.launch.x,fork.launch.z);
      const near=localStation(q,fork.launch.x,fork.launch.z);
      const far=localStation(q,fork.touchdown.x,fork.touchdown.z);
      // Fire escapes allow the gentler 8 m/s approach as well as full glide.
      launch(q,x,near-.52,0,MOVE.runSpeed);
      input.jumpPressed=true;
      tick(89);
      expect(station(q),detail(q)).toBeGreaterThan(far+.35);
      expect(runner.capsule.grounded,detail(q)).toBe(true);
      expect(Math.abs(runner.foot-fork.touchdown.y)).toBeLessThan(.009);
    }
    expect(events.filter(e=>e==='player:land')).toHaveLength(city.report.jumpGaps);
  });
  it('allows the 40 cm step-up but not a 42 cm face, without one-frame eye teleport',()=>{
    const physics=city.physicsWorld;
    for (const rise of [MOVE.stepUp,.42]) {
      const ledge=physics.createCollider(R.ColliderDesc.cuboid(1.6,rise/2,1.5)
        .setTranslation(0,rise/2,-4.5).setCollisionGroups((Layer.WorldSolid<<16)|Layer.Player));
      try {
        runner.respawn(city.playerStart);
        const count=runner.report().physical.steps;
        let peakRise=0,peakEye=0;
        input.forward=1;
        for (let i=0;i<65;i++) {
          const eye=runner.eye.y;
          tick();
          peakRise=Math.max(peakRise,runner.foot);
          peakEye=Math.max(peakEye,runner.eye.y-eye);
        }
        if (rise<=MOVE.stepUp) {
          expect(runner.report().physical.steps,detail()).toBe(count+1);
          expect(peakRise,detail()).toBeCloseTo(rise,2);
          expect(peakEye).toBeLessThan(.09);
        } else {
          expect(runner.body.z,detail()).toBeGreaterThan(-2.67);
          expect(runner.report().physical.steps).toBe(count);
          expect(peakRise).toBeLessThan(.02);
        }
      } finally {
        physics.removeCollider(ledge,false);
      }
    }
  });
  it('accepts a late jump at the lip and latches a press just before landing',()=>{
    const q=city.plan.sections.find(q=>q.type==='jump')!;
    launch(q,0,-.21);
    tick(8);
    expect(runner.state,detail(q)).toBe('air');
    input.jumpPressed=true;
    tick();
    expect(runner.jumpNow,detail(q)).toBe(true);
    expect(runner.velocity.y).toBeGreaterThan(8);
    launch(q,0,q.length+2,.42,0);
    input.forward=0;
    runner.velocity.y=-4.1;
    input.jumpPressed=true;
    tick(13);
    expect(runner.velocity.y,detail(q)).toBeGreaterThan(6.1);
    expect(runner.report().jumps).toBe(2);
  });
  it('holds a slowed aim, integrates the 12 m impulse including its partial step, rejects a second air dash',()=>{
    const q=city.plan.sections.find(q=>q.type==='dash')!;
    launch(q,0,-.75);
    input.jumpPressed=true;tick(12);
    input.dashPressed=input.dash=true;
    tick(9);
    expect(runner.slowMo).toBeLessThan(.3);
    expect(runner.report().dash.aim).toBe(true);
    input.dashReleased=true;input.dash=false;
    tick(22);
    expect(runner.lastDash,detail(q)).toBeCloseTo(MOVE.dashDistance,5);
    expect(runner.slowMo).toBe(1);
    expect(runner.airDash).toBe(false);
    input.dashPressed=true;tick();
    expect(runner.report().dash.count).toBe(1);
    tick(86);
    expect(station(q),detail(q)).toBeGreaterThan(q.length+1);
    expect(runner.capsule.grounded).toBe(true);
    expect(runner.available).toBe(true);
  });
  it('sweeps across each dash lane without a vertical teleport',()=>{
    for (const q of city.plan.sections.filter(q=>q.type==='dash')) {
      launch(q,0,-.49);
      input.jumpPressed=true;tick(18);
      input.dashPressed=true;tick(89);
      expect(station(q),detail(q)).toBeGreaterThan(q.length+.1);
      expect(runner.capsule.grounded,detail(q)).toBe(true);
      expect(runner.inVoid()).toBe(false);
    }
  });
  it('rides all boards on their correct side, including the exit lip',()=>{
    for (const q of city.plan.sections.filter(q=>q.type==='wall')) {
      launch(q,q.side*1.455,-.444);
      input.jumpPressed=true;
      tick(7);
      expect(runner.state,detail(q)).toBe('wallrun');
      expect(runner.wallSide).toBe(q.side);
      expect(runner.speed).toBeGreaterThan(MOVE.wallMinSpeed);
      tick(Math.floor(q.length*120/MOVE.skateMax));
      expect(station(q),detail(q)).toBeGreaterThan(q.length);
      expect(runner.foot-q.origin.y,detail(q)).toBeGreaterThan(-.01);
      tick(103);
      expect(runner.capsule.grounded,detail(q)).toBe(true);
    }
    expect(runner.report().wall.entries).toBe(city.report.wallGaps);
  });
  it('wall jump is up and away; a cooldown prevents recatching the same face',()=>{
    const q=city.plan.sections.find(q=>q.type==='wall')!;
    launch(q,q.side*1.479,-.181);
    input.jumpPressed=true;
    tick(20);
    expect(runner.onWall,detail(q)).toBe(true);
    const n=copy(point(),runner.wallNormal);
    input.jumpPressed=true;
    tick();
    expect(runner.jumpWall).toBe(true);
    expect(dot(n,runner.velocity)).toBeGreaterThan(6.1);
    expect(runner.velocity.y).toBeGreaterThan(MOVE.jumpSpeed);
    tick(14);
    expect(runner.onWall).toBe(false);
  });
  it('will not stand inside a shutter or pass through it at full height',()=>{
    const q=city.plan.sections.find(q=>q.type==='slide')!;
    const shutter=q.length*.56;
    launch(q,0,shutter-5);
    tick(66);
    expect(station(q),detail(q)).toBeLessThan(shutter-1.4);
    launch(q,0,shutter-5);
    input.crouch=true;tick(45);
    expect(runner.state,detail(q)).toBe('slide');
    expect(runner.capsule.height).toBe(MOVE.crouchHeight);
    expect(Math.abs(station(q)-shutter)).toBeLessThan(1.1);
    input.crouch=false;tick(2);
    expect(runner.capsule.crouched).toBe(true);
    expect(runner.blockHead).toBe(true);
    tick(44);
    expect(station(q),detail(q)).toBeGreaterThan(shutter+1.7);
    expect(runner.capsule.crouched).toBe(false);
    expect(runner.capsule.height).toBe(MOVE.capsuleHeight);
  });
  it('retains forward speed on a 54 degree bank and ignores W while surfing',()=>{
    const q=city.plan.sections.find(q=>q.type==='surf')!;
    const p=surfPoint(q,3,.15);
    p.y+=.276;
    const outcomes:Vec3[]=[];
    for (const forward of [0,1]) {
      runner.warp(p,q.yaw,0,point(-q.s*22,-1.4,-q.c*22));
      input.clear();input.strafe=1;
      tick(7);
      expect(runner.state,detail(q)).toBe('surf');
      input.forward=forward;
      tick(20);
      expect(runner.state,detail(q)).toBe('surf');
      expect(runner.speed,detail(q)).toBeGreaterThan(20);
      expect(runner.speed).toBeLessThanOrEqual(MOVE.surfCap+.001);
      outcomes.push(copy(point(),runner.body));
    }
    expect(range(outcomes[0],outcomes[1])).toBeLessThan(.0002);
  });
  it('enters the banks from a platform at skate speed and exits each trough onto the next platform',()=>{
    for (const q of city.plan.sections.filter(q=>q.type==='surf')) for (const approach of [-2.5,4.15]) {
      const side=Math.sign(q.curve)||1;
      launch(q,side*approach,-.5);
      let timeOnBank=0;
      let ascent=0;
      let maximum=0;
      for (let i=0;i<370;i++) {
        tick();
        const t=station(q);
        if (runner.state==='surf') {
          timeOnBank+=dt;
          maximum=Math.max(maximum,runner.speed);
          const offset=localX(q,runner.body.x,runner.body.z)-bankOffset(q,t/q.length);
          input.strafe=Math.sign(offset);
          ascent=Math.max(ascent,Math.abs(offset));
        } else input.strafe=0;
        if (t>q.length+.8) break;
      }
      expect(timeOnBank,detail(q)).toBeGreaterThan(.48);
      expect(maximum,detail(q)).toBeGreaterThan(17.5);
      expect(ascent,detail(q)).toBeGreaterThan(1);
      expect(station(q),detail(q)).toBeGreaterThan(q.length+.6);
      expect(runner.inVoid(),detail(q)).toBe(false);
    }
  });
  it('crosses the grapple span, releases with its existing tangential velocity',()=>{
    for (const q of city.plan.sections.filter(q=>q.type==='grapple')) {
      launch(q,0,-1.36);
      expect(runner.nearest?.id,detail(q)).toBe(q.node?.id);
      input.grapple=input.grapplePressed=true;tick(34);
      expect(runner.state,detail(q)).toBe('grapple');
      const before=copy(point(),runner.velocity);
      input.grapple=false;input.grappleReleased=true;tick();
      expect(runner.hooked).toBe(false);
      expect(Math.abs(runner.velocity.x-before.x)).toBeLessThan(.03);
      expect(Math.abs(runner.velocity.z-before.z)).toBeLessThan(.03);
      launch(q,0,-1.36);
      input.grapple=input.grapplePressed=true;
      let crossed=false;
      for (let k=0;k<230;k++) {
        tick();
        if (station(q)>q.length+.3 && runner.foot>q.end.y) {crossed=true;break;}
      }
      expect(crossed,detail(q)).toBe(true);
      expect(runner.inVoid()).toBe(false);
    }
  });
  it('does not acquire a hook beyond its range or through the back of the camera',()=>{
    const q=city.plan.sections.find(q=>q.type==='grapple')!;
    launch(q,0,-18);
    input.grapple=input.grapplePressed=true;
    tick();
    expect(runner.hooked).toBe(false);
    launch(q,0,-1);
    input.yaw=Math.PI;input.grapple=input.grapplePressed=true;
    tick();
    expect(runner.hooked).toBe(false);
  });
  it('recognizes the local recovery plane without triggering on the same landing',()=>{
    const q=city.plan.sections.find(q=>q.type==='jump')!;
    launch(q,0,q.length*.44,-3,0);
    input.clear();
    tick(8);
    expect(runner.inVoid()).toBe(false);
    tick(144);
    expect(runner.inVoid()).toBe(true);
    runner.respawn(city.playerStart);
    expect(runner.inVoid()).toBe(false);
  });
});
