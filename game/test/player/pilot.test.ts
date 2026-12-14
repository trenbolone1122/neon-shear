import {afterAll,beforeAll,beforeEach,describe,expect,it} from 'vitest';
import {readFileSync} from 'node:fs';
import R from '@dimforge/rapier3d-compat';
import {Rng} from 'kiln-engine';
import {PerspectiveCamera,Vector3} from 'three/webgpu';
import {Layer,MOVE,type BladeSweep,type CutResult,type EnemyApi,type EnemyView,
  type GameEvents,type GameServices,type Vec3} from '../../src/shared/contracts';
import {at} from '../../src/world/blueprint';
import {makeDistrict} from '../../src/world/district';
import {CityPhysics} from '../../src/world/collision';
import {point,copy,range,finite,magnitude,dot,DEG} from '../../src/player/math';
import {Pilot} from '../../src/player/pilot';
import {Controls} from '../../src/player/controls';
import {Lens,handGate} from '../../src/viewmodel/optics';
import {Guidance} from '../../src/ui/navigation';
import {EncounterReadout} from '../../src/ui/encounters';
import {CameraDirector} from 'kiln-engine/camera';
import {EyeCamera} from '../../src/player/camera';
import {nearSphere} from '../../src/player/clearance';
import {BodyTraffic} from '../../src/player/traffic';
import {guardContact} from '../../src/combat/contact';
import {sourceBearing,passingSide} from '../../src/player/response';
import {FloorWarning} from '../../src/player/warning';
import {ScreenSignal} from '../../src/post/signal';
import type {Context,View} from '../../src/viewmodel/render';
import {testAtlas} from './atlas';
import {JointSurvey} from './jointSurvey';

const atlas=testAtlas();
const dt=1/120;
let city:CityPhysics;
let pilot:Pilot;
let services:GameServices;
let input:Controls;
let recorder:ContactRecorder;
const signals:(keyof GameEvents)[]=[];
const sounds:string[]=[];

/** Records the actual segments handed across the combat interface. It
 * deliberately returns an unfiltered cone candidate, so tests also verify
 * the runner's own range, occlusion and heading protection. */
class ContactRecorder implements EnemyApi {
  alive=1;
  target:EnemyView={id:19,alive:true,archetype:'sentry',size:'small',alert:true,position:point(0,0,-8)};
  readonly seen:number[]=[];
  readonly result:CutResult[]=[];
  readonly targets=[this.target];
  maxReach=0;
  minDepth=Infinity;
  minX=Infinity;
  maxX=-Infinity;
  nearestInCone() {return this.target.alive?this.target:null;}
  resetEncounter() {this.target.alive=true;}
  resetAll() {this.resetEncounter();}
  list() {return this.targets;}
  resolveBlade(s:BladeSweep,eye:Vec3):CutResult[] {
    if (!s.active) throw new Error('A dormant edge reached combat');
    this.seen.push(s.swingId);
    this.maxReach=Math.max(this.maxReach,range(eye,s.tip));
    this.minDepth=Math.min(this.minDepth,-s.tip.z);
    this.minX=Math.min(this.minX,s.tip.x);
    this.maxX=Math.max(this.maxX,s.tip.x);
    return this.result;
  }
}

function tick(n=1) {
  for (let i=0;i<n;i++) {
    city.step(dt);
    pilot.step(dt,input);
    input.clearEdges();
  }
}
function state() {return JSON.stringify(pilot.report());}

function streetCamera(aspect=16/9,fov=69,motion=1) {
  const book=JSON.parse(readFileSync('public/assets/viewmodel/alignment.json','utf8'));
  const settings={get:(name:string)=>name==='fov'?fov:motion,onChange:()=>()=>{}};
  const ctx={settings,scope:{add:()=>{}}} as unknown as Context;
  const camera=new PerspectiveCamera(fov,aspect,.06,640);
  const view={camera,director:new CameraDirector(),pinned:false,
    vm:{book,camera:new PerspectiveCamera(book.fov,aspect,.0075,4.5),ambient:()=>{}}} as unknown as View;
  const eye=new EyeCamera(pilot,view,ctx);
  return {camera,eye};
}

/** Analytic control for the camera response. Actor tests separately
 * evaluate the real articulated meshes. A known moving sphere allows
 * a distance assertion independent of the actor's OBB implementation. */
function roundedPanel(actor:EnemyView,centre:Vec3,radius:number,dx=0) {
  actor.position=point(0,0,-1.1);
  actor.size='big';
  actor.radius=.553;
  actor.height=2.5;
  actor.clearance=(p,n,alpha=1)=>{
    n.x=p.x-centre.x-dx*(1-alpha);
    n.y=p.y-centre.y;
    n.z=p.z-centre.z;
    const d=magnitude(n);
    if (d>1e-9) {n.x/=d;n.y/=d;n.z/=d;}
    else {n.x=n.y=0;n.z=1;}
    return d-radius;
  };
}

describe('Dynamic body geometry',()=>{
  it('sweeps both rounded capsules, preserving free space over the shoulder',()=>{
    const q=new BodyTraffic();
    const unit:EnemyView={id:37,position:point(),archetype:'shield',size:'big',alive:true,
      radius:.553,height:2.5,alert:false};
    const farther={...unit,id:39,position:point(0,0,-2.5)};
    q.watch([farther,unit]);
    // Both endpoints are clear; the full line must still report the first
    // contact. Reversing list order must not make the rear actor win.
    for (const order of [[farther,unit],[unit,farther]]) {
      q.watch(order);
      const t=q.cast(point(0,.9,2),point(0,0,-60),.11,1.8);
      expect(t).toBeCloseTo((2-.903)/60,10);
      expect(q.id).toBe(37);
      expect(q.normal.z).toBeCloseTo(1,9);
    }
    // The eye and head are above the surface. The rounded sole must
    // still see the spherical top when coming down instead of across.
    expect(q.cast(point(0,3.42,2),point(0,0,-60),.11,1.8)).toBe(Infinity);
    expect(q.cast(point(0,3.62,0),point(0,-20,0),.11,1.8)).toBeCloseTo(.011,8);
    expect(q.normal.y).toBeCloseTo(1,8);
    expect(q.cast(point(0,.5,.62),point(0,0,3),dt,1)).toBe(Infinity);
    expect(q.cast(point(0,.5,.62),point(0,0,-3),dt,1)).toBe(0);
    unit.alive=false;
    expect(q.cast(point(0,.5,1),point(0,0,-60),.04,1)).toBe(Infinity);
  });
  it('encloses all four corners at the physical near depth for every display shape',()=>{
    for (const aspect of [9/16,1,16/9,21/9,32/9]) for (const fov of [45,69,91,107]) {
      const view=new PerspectiveCamera(fov,aspect,.06,640);
      for (const x of [-1,1]) for (const y of [-1,1]) {
        const corner=new Vector3(x,y,-1).unproject(view);
        expect(nearSphere(view.near,fov,aspect)).toBeCloseTo(corner.length(),10);
      }
    }
  });
});

/** Survey order is not an identity. The little 244 mm pallet below
 * the load and the carry case above it have independent break groups.
 * Resolve by owner as in the production break callback so both the
 * passive control and every swing use the same real, loaded fixture. */
function carryCase() {
  const item=city.plan.solids.find(s=>s.section===0&&s.surface.kind==='breakable'&&
    city.plan.breakableProps.get(s.surface.ownerId)?.type==='carryCase');
  if (!item) throw new Error('Missing carry case in the starting district');
  return item;
}

describe('Pilot / production clip binary, actual collision district',()=>{
  beforeAll(async()=>{
    await R.init();
    city=new CityPhysics(makeDistrict(70317),R,dt);
    services={world:city,player:null,enemies:null,vfx:null};
    const random=new Rng(699);
    pilot=new Pilot(city,services,atlas,name=>signals.push(name),()=>random.next(),e=>sounds.push(e.name));
    services.player=pilot;
    input=new Controls();
  },45_000);
  afterAll(()=>{pilot?.dispose();city?.dispose();});
  beforeEach(()=>{
    city.reset();
    input.clear();
    services.enemies=null;
    pilot.restart();
    signals.length=sounds.length=0;
    recorder=new ContactRecorder();
  });

  it('sweeps a full dash into each living body size, with no traction from a disabled actor',()=>{
    services.enemies=recorder;
    for (const r of [.3,.553]) {
      const actor=recorder.target;
      actor.size=r===.3?'small':'big';
      actor.radius=r;
      actor.height=r===.3?1.788:2.5;
      actor.alive=true;
      actor.position=point(0,0,-4.4);
      pilot.place(point(),0);
      input.clear();
      input.dash=input.dashPressed=true;
      tick(3);
      input.dash=false;
      input.dashReleased=true;
      tick(26);
      const report=pilot.report().movement;
      expect(report.physical.actorBlocks).toBeGreaterThan(0);
      expect(report.physical.lastActor).toBe(actor.id);
      expect(report.dash.last).toBeCloseTo(4.4-.35-r-.003,4);
      expect(pilot.position.z-actor.position.z).toBeGreaterThanOrEqual(.35+r);
      expect(Math.abs(pilot.velocity.z)).toBeLessThan(.0001);
      expect(pilot.movement.onWall).toBe(false);
      actor.alive=false;
      input.forward=1;
      tick(43);
      expect(pilot.position.z).toBeLessThan(actor.position.z-.5);
    }
  });

  it('carries tangential velocity past a shoulder without treating it as a stair or wall',()=>{
    services.enemies=recorder;
    recorder.target.position=point(.41,0,-1.08);
    pilot.place(point(),0,0,point(0,0,-14));
    input.forward=1;
    tick(11);
    const q=pilot.report().movement;
    expect(q.physical.actorBlocks).toBeGreaterThan(0);
    expect(q.physical.steps).toBe(0);
    expect(pilot.position.x).toBeLessThan(-.12);
    expect(pilot.velocity.z).toBeLessThan(-1);
    expect(q.foot).toBeCloseTo(0,2);
    expect(pilot.movement.onWall).toBe(false);
  });

  it('uses the interpolated silhouette at a live guard, releases smoothly and never moves aim',()=>{
    services.enemies=recorder;
    const centre=point(0,pilot.eye.y,-.268);
    roundedPanel(recorder.target,centre,.357,.56);
    const {eye,camera}=streetCamera(21/9,91);
    const actual=point();
    input.parryPressed=true;
    tick(10);
    expect(pilot.deflecting).toBe(true);
    pilot.impulse('deflect',.901);
    // Measure precisely the optical passes. Comparing across ten full
    // physics ticks would also include the independent floor solver.
    const where={...pilot.position},orientation={...pilot.forward};
    eye.fixed();
    eye.late(dt,.74);
    const q=eye.state().clearance;
    expect(q.offset).toBeGreaterThan(.1);
    expect(q.before!).toBeLessThan(q.required);
    expect(q.after!).toBeGreaterThanOrEqual(q.required);
    expect(q.after!).toBeCloseTo(recorder.target.clearance!(camera.position,actual,.74),7);
    expect(q.blockedNow).toBe(false);
    expect(pilot.position).toEqual(where);
    expect(pilot.forward).toEqual(orientation);
    const origin=eye.state().origin;
    eye.late(0,.74);
    expect(eye.state().origin).toEqual(origin);
    centre.z=-3;
    eye.late(dt,1);
    const next=eye.state().clearance.offset;
    expect(next).toBeGreaterThan(0);
    expect(next).toBeLessThan(q.offset);
    for (let i=0;i<78;i++) eye.late(dt,1);
    expect(eye.state().clearance.offset).toBeLessThan(.0001);
  });

  it('clears an incoming panel during the disabled death sensor and forgets the offset on retry',()=>{
    const {camera,eye}=streetCamera();
    const position={...pilot.position},origin={...pilot.eye};
    services.enemies=recorder;
    const centre=point(0,pilot.eye.y,-.691);
    roundedPanel(recorder.target,centre,.483);
    pilot.kill('melee',point(0,0,1));
    for (let i=0;i<34;i++) {
      centre.z=-.691+.016*i;
      tick();
      eye.late(dt,1);
      const q=eye.state().clearance;
      expect(q.after!,JSON.stringify(q)).toBeGreaterThanOrEqual(q.required-1e-6);
      expect(q.blockedNow).toBe(false);
      expect(range(camera.position,centre)).toBeGreaterThan(.483+q.gate);
      expect(pilot.position).toEqual(position);
      expect(pilot.eye).toEqual(origin);
      expect(pilot.alive).toBe(false);
    }
    expect(eye.state().clearance.afterDeath).toBeGreaterThan(20);
    expect(eye.state().clearance.offset).toBeGreaterThan(.37);
    recorder.target.alive=false;
    tick();
    eye.late(dt,1);
    expect(pilot.alive).toBe(true);
    expect(eye.state().clearance.offset).toBe(0);
    expect(range(camera.position,pilot.eye)).toBeLessThan(1e-6);
  });

  it('finds side clearance when a rear wall makes straight retreat impossible, even at zero shake',()=>{
    const {camera,eye}=streetCamera(16/9,69,0);
    const physics=city.physicsWorld;
    const wall=physics.createCollider(R.ColliderDesc.cuboid(2,1.5,.027).setTranslation(0,1.5,.436)
      .setCollisionGroups((Layer.WorldSolid<<16)|Layer.Player));
    try {
      tick();
      const centre=point(0,pilot.eye.y,-.119);
      roundedPanel(recorder.target,centre,.426);
      services.enemies=recorder;
      pilot.kill('melee',point(0,0,1));
      eye.late(dt,1);
      const q=eye.state().clearance;
      expect(q.wall,JSON.stringify(q)).toBe(true);
      expect(q.blockedNow,JSON.stringify(q)).toBe(false);
      expect(camera.position.z+q.gate).toBeLessThan(.409);
      expect(range(camera.position,centre)).toBeGreaterThan(.426+q.gate);
      expect(Math.abs(camera.position.x)).toBeGreaterThan(.1);
    } finally {physics.removeCollider(wall,false);}
  });

  it('projects all 25 FBX takes, retaining 1.08 m geometry, exact contact beats and monotonic swing IDs',()=>{
    const sources=new Set<string>();
    const beats=new Set<number>();
    let contacts=0;
    let expected=0;
    let worstDeviation=0;
    let worstUnit=0;
    let worstPlane=0;
    let worstReach=0;
    let invalid=0;
    recorder.target.alive=false;
    services.enemies=recorder;
    for (const [name,clip] of Object.entries(atlas.manifest.clips)) {
      if (clip.kind!=='attack') continue;
      sources.add(clip.source);
      const count=signals.filter(s=>s==='player:attack').length;
      expect(pilot.attack(name),name).toBe(true);
      for (let i=1;i<=clip.frames;i++) {
        tick();
        const sec=i*dt;
        const active=clip.contact.some(([a,b])=>sec>=a-1e-7&&sec<=b+1e-7);
        if (active!==pilot.blade.active) invalid++;
        if (!active) continue;
        contacts++;
        const b=pilot.blade;
        beats.add(b.swingId);
        if (!finite(b.tip)||!finite(b.prevTip)||!finite(b.base)||!finite(b.prevBase)) invalid++;
        worstDeviation=Math.max(worstDeviation,Math.abs(range(pilot.bladeTip,pilot.bladeBase)-Math.hypot(1.08,.03)));
        worstUnit=Math.max(worstUnit,Math.abs(magnitude(b.planeNormal)-1),Math.abs(magnitude(b.edgeDir)-1));
        worstPlane=Math.max(worstPlane,Math.abs(dot(b.edgeDir,b.planeNormal)));
        worstReach=Math.max(worstReach,range(pilot.eye,b.tip));
      }
      expected+=clip.contact.length;
      expect(signals.filter(s=>s==='player:attack').length-count,name).toBe(clip.contact.length);
    }
    expect(sources.size).toBe(25);
    expect(expected).toBe(34);
    expect(beats.size).toBe(expected);
    expect([...beats]).toEqual(Array.from({length:expected},(_,i)=>i+1));
    expect(invalid).toBe(0);
    expect(worstUnit).toBeLessThan(.000005);
    expect(worstPlane).toBeLessThan(.05);
    expect(worstDeviation).toBeLessThan(.001);
    expect(worstReach).toBeCloseTo(MOVE.attackReach,7);
    expect(recorder.seen.length).toBe(contacts);
    expect(recorder.minX).toBeLessThan(-1.86);
    expect(recorder.maxX).toBeGreaterThan(1.86);
  },25000);

  it('caps a long assist at 5.000 m and does not turn the camera or carry lunge speed',()=>{
    services.enemies=recorder;
    recorder.target.position.z=-8.38;
    input.attackPressed=true;
    tick(26);
    expect(pilot.report().blade.lunge.distance,state()).toBeCloseTo(5,7);
    expect(pilot.position.z,state()).toBeCloseTo(-5,3);
    expect(pilot.speed).toBeLessThan(.001);
    expect(pilot.yaw).toBe(0);
    expect(pilot.pitch).toBe(0);
    expect(recorder.maxReach).toBeCloseTo(3.4,7);
    expect(recorder.minX).toBeLessThan(0);
    expect(recorder.maxX).toBeGreaterThan(0);
    tick(60);
    expect(pilot.report().blade.lunge.last).toBeCloseTo(5,7);
    expect(pilot.position.z).toBeCloseTo(-5,3);
  });

  it('does not pull the body toward off-axis, rear, far or occluded candidates',()=>{
    services.enemies=recorder;
    for (const at of [point(3,0,-4),point(0,0,5),point(0,0,-8.41)]) {
      pilot.place(point(),0);
      copy(recorder.target.position,at);
      expect(pilot.attack('thrust')).toBe(true);
      tick(22);
      expect(pilot.position.z,state()).toBeCloseTo(0,4);
    }
    pilot.place(point(),0);
    copy(recorder.target.position,point(0,0,-4));
    const physics=city.physicsWorld;
    const screen=physics.createCollider(R.ColliderDesc.cuboid(4,3,.038).setTranslation(0,1,-1.5)
      .setCollisionGroups((Layer.WorldSolid<<16)|Layer.Player));
    try {
      tick();
      recorder.minDepth=Infinity;
      expect(pilot.attack('slashL')).toBe(true);
      tick(30);
      expect(pilot.position.z,state()).toBeCloseTo(0,4);
      expect(recorder.minDepth).toBeGreaterThan(1.415);
      expect(recorder.minDepth).toBeLessThan(1.465);
      expect(pilot.blade.tip.z).toBeGreaterThan(-1.5);
    } finally {physics.removeCollider(screen,false);}
  });

  it('can break a district carry case once and never by looking or moving through a passive pose',()=>{
    const object=carryCase();
    expect(object).toBeDefined();
    const foot=point(object.origin.x,object.origin.y-object.size.y*.5,object.origin.z+2.4);
    pilot.place(foot,0,-.402);
    tick(18);
    expect(city.broken).toBe(0);
    pilot.attack('overhead');
    tick(52);
    expect(city.broken,state()).toBe(1);
    expect(object.broken).toBe(true);
    expect(pilot.report().blade.propCuts).toBe(1);
    tick(22);
    pilot.attack('overhead');
    tick(52);
    expect(city.broken).toBe(1);
  });

  const attacks=Object.entries(atlas.manifest.clips).filter(([,c])=>c.kind==='attack');
  it('selects all 25 actions through gameplay controls without the named attack command',()=>{
    // The port fixture prevents contacts feeding a lunge back into the
    // next case. Every selection must still reach an ACTIVE fixed sample
    // and be handed to resolveBlade, not merely occupy a recovery pose.
    recorder.target.alive=false;
    services.enemies=recorder;
    const seen=new Set<string>();
    const step=(ticks=1)=>{
      for (let i=0;i<ticks;i++) {
        const before=recorder.seen.length;
        tick();
        if (!pilot.blade.active) continue;
        const clip=pilot.deck.name;
        if (pilot.blade.attack!==clip||recorder.seen.length!==before+1||
          recorder.seen[before]!==pilot.blade.swingId) throw new Error('missing fixed delivery: '+clip);
        seen.add(clip);
      }
    };
    const tap=(primary=true)=>{
      input.attacking=input.attackPressed=primary;
      input.thrustPressed=!primary;
      step();
      input.attacking=false;
      step(96);
    };
    const ready=()=>{
      input.clear();
      pilot.restart();
      step(99);
      expect(pilot.deck.name).toBe('idle');
    };
    ready();
    for (let i=0;i<10;i++) tap();
    for (let i=0;i<6;i++) tap(false);
    input.attacking=input.attackPressed=true;
    step(561);
    ready();
    input.jumpPressed=true;
    step(9);
    tap(false);
    step(39);
    input.jumpPressed=true;
    step(62);
    tap();
    ready();
    input.forward=1;
    step(63);
    input.crouch=true;
    step(8);
    expect(pilot.state).toBe('slide');
    tap();
    ready();
    input.dash=input.dashPressed=true;
    step(12);
    input.dash=false;
    input.dashReleased=true;
    tap();
    ready();
    input.parryPressed=true;
    step(11);
    expect(pilot.deflecting).toBe(true);
    // The only external event in this selection fixture is the same
    // callback issued by the VFX listener on a successful return.
    pilot.impulse('deflect',.771);
    tap();
    expect([...seen].sort()).toEqual(attacks.map(([name])=>name).sort());
  },25000);

  it.each(attacks)('delivers %s to both the real breakable and the enemy port on the same stroke',(name,clip)=>{
    // This fixture is a stock map object. Do not substitute a giant
    // trigger box, intercept raycast, or feed a fabricated hit to either
    // service: the production broad phase and material test must run.
    const prop=carryCase();
    const id=prop.surface.ownerId;
    expect(prop.broken).toBe(false);
    const hits:{attack:string;stroke:number;owner:number;active:boolean;speed:number}[]=[];
    const prior=city.onBreak;
    city.onBreak=(owner,hit)=>{
      if (hit) hits.push({attack:hit.attack,stroke:hit.swingId,owner,
        active:pilot.blade.active,speed:hit.speed});
      prior?.(owner,hit);
    };
    try {
      recorder.target.alive=false;
      services.enemies=recorder;
      const foot=point(prop.origin.x,prop.origin.y-prop.size.y*.5,prop.origin.z+2.4);
      pilot.place(foot,0,-.402);
      tick(8);
      expect(hits).toHaveLength(0);
      expect(pilot.attack(name)).toBe(true);
      tick(clip.frames+2);
      const caseHits=hits.filter(h=>h.owner===id);
      expect(prop.broken,name).toBe(true);
      expect(caseHits,name).toHaveLength(1);
      const cut=caseHits[0];
      expect(cut.attack).toBe(name);
      expect(cut.active).toBe(true);
      expect(Number.isFinite(cut.speed)).toBe(true);
      expect(cut.speed).toBeGreaterThan(0);
      expect(recorder.seen).toContain(cut.stroke);
      expect(new Set(recorder.seen).size).toBe(clip.contact.length);
      expect(pilot.report().blade.propCuts).toBe(hits.length);
    } finally {
      city.onBreak=prior;
    }
  });

  it('never accepts a second tap inside a live window, buffers late presses, separates hold chains',()=>{
    input.attackPressed=true;
    tick(19);
    expect(pilot.blade.active).toBe(true);
    expect(pilot.attack('rising')).toBe(false);
    expect(pilot.inspect()).toBe(false);
    expect(pilot.parry()).toBe(false);
    tick(16);
    input.attackPressed=true;
    tick(12);
    expect(pilot.deck.name).toBe('slashR');
    expect(pilot.blade.swingId).toBe(2);
    input.attacking=true;
    tick(51);
    expect(pilot.deck.name).toBe('chainOne');
    tick(94);
    expect(pilot.blade.swingId).toBeGreaterThanOrEqual(5);
    expect(signals.filter(e=>e==='player:attack')).toHaveLength(pilot.blade.swingId);
  });

  it('parries only during the authored beat; a successful deflection unlocks a counter',()=>{
    input.parryPressed=true;
    tick(2);
    expect(pilot.deflecting).toBe(false);
    tick(8);
    expect(pilot.deflecting).toBe(true);
    pilot.impulse('deflect',.9);
    input.attackPressed=true;
    tick();
    expect(pilot.deck.name).toBe('counter');
    expect(pilot.counterReady).toBe(false);
    tick(62);
    expect(pilot.deflecting).toBe(false);
    expect(pilot.parry()).toBe(true);
    tick(31);
    expect(pilot.deflecting).toBe(false);
  });

  it('meets the incoming light on the registered visual segment every 120 Hz guard tick',()=>{
    const {fov}=JSON.parse(readFileSync('public/assets/viewmodel/alignment.json','utf8'));
    const settings={get:(name:string)=>name==='fov'?79:1,onChange:()=>()=>{}};
    const ctx={settings,scope:{add:()=>{}}} as unknown as Context;
    let sampleCount=0,peak=0;
    for (const aspect of [9/16,16/9,21/9]) {
      pilot.restart();
      tick(117);
      pilot.movement.aim.set(-1.24,.31);
      const street=new PerspectiveCamera(79,aspect,.035,350);
      const foreground=new PerspectiveCamera(fov,aspect,.003,4);
      const view={camera:street,director:new CameraDirector(),pinned:false,
        vm:{book:{fov},camera:foreground,ambient:()=>{}}} as unknown as View;
      const eye=new EyeCamera(pilot,view,ctx);
      const lens=new Lens();
      const a=new Vector3(),b=new Vector3(),q=new Vector3();
      const rendered=new Vector3(),contact=new Vector3();
      const {base,tip}=atlas.manifest.offset;
      let guards=0;
      input.parryPressed=true;
      for (let i=0;i<53;i++) {
        input.yaw=.0062;
        tick();
        eye.fixed();
        expect(pilot.blade.active).toBe(false);
        if (!pilot.deflecting) continue;
        guards++;
        lens.solve(pilot,1,79,1);
        street.fov=lens.aperture;
        street.position.copy(lens.eye);
        street.rotation.set(lens.pitch,lens.yaw,lens.roll,'YXZ');
        street.updateProjectionMatrix();street.updateMatrixWorld(true);
        foreground.fov=2*Math.atan(handGate(fov+lens.shift,aspect))/DEG;
        foreground.updateProjectionMatrix();
        a.fromArray(pilot.deck.row,base).applyQuaternion(lens.inertia).add(lens.root);
        b.fromArray(pilot.deck.row,tip).applyQuaternion(lens.inertia).add(lens.root);
        // Separate from the gameplay reach. Guard does not damage, and
        // interpolating the displayed endpoints is not a damaging sweep.
        for (const side of [-.376,0,.341]) {
          q.copy(pilot.eye).addScaledVector(pilot.forward,.78)
            .addScaledVector(pilot.movement.aim.right,side);
          guardContact(pilot,q,contact);
          const ratio=contact.distanceTo(pilot.bladeBase)/range(pilot.bladeBase,pilot.bladeTip);
          expect(ratio).toBeLessThanOrEqual(1.00000001);
          rendered.lerpVectors(a,b,ratio).project(foreground);
          contact.project(street);
          peak=Math.max(peak,Math.hypot(rendered.x-contact.x,rendered.y-contact.y));
          sampleCount++;
        }
      }
      input.yaw=0;
      expect(guards).toBe(26);
      expect(eye.state().trail.guards).toBe(guards);
      expect(eye.state().trail.samples).toBe(0);
    }
    expect(sampleCount).toBe(234);
    expect(peak).toBeLessThan(1e-10);
  });

  it('never offers to parry a wave or silences its approach on another enemy return',()=>{
    const cue=new FloorWarning(),eye=point(3,1,-2);
    for (const kind of ['bullet','laser','slash','rush','leap'] as const) {
      cue.enter({enemyId:12,at:eye,kind,duration:.51},0);
      expect(cue.visible(.079)).toBe(false);
    }
    cue.enter({enemyId:24,at:eye,kind:'slam',duration:.912},7.351);
    eye.x=18;
    expect(cue.at.x).toBe(3);
    expect((cue.direct-7.351)*120).toBeCloseTo(129,9);
    expect((cue.ground-7.351)*120).toBeCloseTo(142,9);
    let rings=0;
    for (let n=0;n<178;n++) {
      const t=7.351+n/120;
      if (n===111||n===133) cue.cancel(12);
      if (n===142) cue.touch(24,point(3,0,-2),t);
      expect(cue.intercept(t),String(n)).toBe(n>=109&&n<142);
      if (cue.ring(t)) rings++;
      if (n>=142&&n<160) expect(cue.visible(t),String(n)).toBe(true);
    }
    expect(rings).toBe(1);
    expect(cue.visible(9)).toBe(false);
    cue.enter({enemyId:24,at:eye,kind:'slam',duration:.912},10);
    cue.cancel(24);
    expect(cue.visible(11)).toBe(false);
    expect(cue.ring(11.013)).toBe(false);
  });

  it('drives real post base from all three rack-focus tracks, without retaining it on cancellation',()=>{
    const {fov}=JSON.parse(readFileSync('public/assets/viewmodel/alignment.json','utf8'));
    const settings={get:(name:string)=>name==='fov'?69:1,onChange:()=>()=>{}};
    const ctx={settings,scope:{add:()=>{}}} as unknown as Context;
    const view={camera:new PerspectiveCamera(69,16/9,.035,350),
      director:new CameraDirector(),pinned:false,
      vm:{book:{fov},camera:new PerspectiveCamera(fov,16/9,.003,4),ambient:()=>{}}} as unknown as View;
    const eye=new EyeCamera(pilot,view,ctx);
    const signal=new ScreenSignal();
    let writes=0;
    const old=services.vfx;
    services.vfx={setScreenBase(v){signal.set(v);writes++;}} as GameServices['vfx'];
    try {
      for (const variant of ['study','flourish','orbit'] as const) {
        pilot.restart();tick(111);
        expect(pilot.inspect(variant)).toBe(true);
        let peak=0,samples=0;
        while (pilot.inspection.active&&samples<1800) {
          tick();eye.fixed();signal.advance(dt);samples++;
          peak=Math.max(peak,signal.output.vignette);
          expect(signal.output.vignette).toBeLessThanOrEqual(.11700001);
        }
        expect(peak,variant).toBeGreaterThan(.024);
        expect(signal.output.vignette).toBe(0);
      }
      expect(writes).toBeGreaterThan(24);
      tick(100);
      expect(pilot.inspect('study')).toBe(true);
      tick(108);eye.fixed();
      expect(signal.base.vignette).toBeGreaterThan(.02);
      input.jumpPressed=true;
      tick();eye.fixed();
      expect(pilot.inspection.active).toBe(false);
      expect(signal.base.vignette).toBe(0);
    } finally {services.vfx=old;}
  });

  it('uses the source bearing, moves both lens and hands on a hit and clears it on rebuild',()=>{
    const hud=new EncounterReadout(city.enemySpawns);
    const survey=new JointSurvey(atlas);
    const lens=new Lens();
    const scratch=atlas.row();
    const causes=['projectile','laser','melee','melee','melee','melee'] as const;
    const intents=['bullet','laser','slash','leap','rush','slam'] as const;
    for (let i=0;i<causes.length;i++) {
      pilot.restart();hud.reset();
      tick(111);
      const angle=[0,Math.PI/2,-Math.PI/2,Math.PI,Math.PI*.335,-Math.PI*.734][i];
      const yaw=i*.539-.793;
      pilot.movement.aim.set(yaw,.359);
      const dir=point(-Math.sin(angle-yaw),0,Math.cos(angle-yaw));
      const bearing=sourceBearing(dir,pilot.movement);
      expect(Math.sin(bearing)).toBeCloseTo(Math.sin(angle),9);
      expect(Math.cos(bearing)).toBeCloseTo(Math.cos(angle),9);
      expect(pilot.inspect('study')).toBe(true);tick(47);
      const event:GameEvents['enemy:hit']={enemyId:988,dir,kind:i===0?'bullet':i===1?'laser':'melee',
        intent:intents[i],at:pilot.eye,damage:1};
      hud.contact(event,pilot.movement,pilot.seconds);
      const checkpoint=pilot.checkpoint.id;
      const original=pilot.deck.row.slice();
      pilot.kill(causes[i],dir);
      pilot.kill(causes[i],dir);
      expect(pilot.response.state().injuries).toBe(1);
      expect(pilot.inspection.active).toBe(false);
      expect(pilot.deck.name).toBe('death');
      expect(hud.state(pilot.seconds).hit.visible).toBe(true);
      expect(hud.bearing).toBeCloseTo(pilot.response.state().bearing,9);
      let moved=0,kick=0;
      for (let j=1;j<35;j++) {
        tick();
        expect(pilot.alive).toBe(false);
        lens.solve(pilot,.5,71,1);
        const row=pilot.deck.draw(scratch,.5);
        survey.record(row,'incoming '+event.intent,lens.inertia);
        kick=Math.max(kick,Math.hypot(pilot.response.pitch,pilot.response.roll));
        for (let d=atlas.qStart;d<atlas.lens;d++) moved=Math.max(moved,Math.abs(row[d]-original[d]));
        if (j===7&&Math.abs(Math.sin(angle))>.89)
          expect(Math.sign(pilot.response.roll)).toBe(-Math.sign(Math.sin(angle)));
      }
      expect(moved).toBeGreaterThan(.09);
      expect(kick).toBeGreaterThan(1);
      tick();hud.retry();
      expect(hud.state(pilot.seconds).hit.visible).toBe(false);
      expect(pilot.deck.name).toBe('respawn');
      expect(pilot.alive).toBe(true);
      expect(pilot.checkpoint.id).toBe(checkpoint);
      expect(pilot.response.state().roll).toBe(0);
      expect(pilot.blade.active).toBe(false);
      expect(pilot.respawns).toBe(1);
      expect(sounds).toContain('crash');expect(sounds).toContain('reload');
    }
  });

  it('a close pass makes a side-dependent motion without causing a hit or cancelling travel',()=>{
    tick(111);
    pilot.movement.aim.set(.5,.18);
    const dir=point(0,0,1);
    const right=pilot.movement.aim.right;
    const at=new Vector3().copy(pilot.eye).addScaledVector(right,.59);
    const count=pilot.response.state().impulses;
    expect(passingSide(at,pilot.movement)).toBeGreaterThan(.8);
    pilot.response.pass({enemyId:1,kind:'bullet',distance:.24,dir,at},pilot.movement);
    tick(6);
    expect(pilot.response.state().nearMisses).toBe(1);
    expect(pilot.response.state().impulses).toBe(count);
    expect(pilot.alive).toBe(true);
    expect(pilot.counterReady).toBe(false);
    expect(pilot.response.roll).toBeLessThan(-.03);
    expect(pilot.response.swayX).toBeLessThan(0);
  });

  it('counts distinct arena IDs across retries, both nested gate orders, and a gateless finale',()=>{
    const hud=new EncounterReadout(city.enemySpawns);
    const ids=city.encounters.map(e=>e.id);
    let now=0;
    for (const id of ids) {
      const members=city.enemySpawns.filter(e=>e.encounter===id);
      const final=id===ids.at(-1);
      expect(members.length).toBeGreaterThan(0);
      if (!final) hud.exit({encounter:id,at:point(),state:'locked'},now);
      hud.start(id,final);
      expect(hud.remaining).toBe(members.length);
      hud.down(members[0].id);hud.down(members[0].id);
      expect(hud.remaining).toBe(members.length-1);
      hud.retry();
      expect(hud.line(now)).toBe('');
      hud.start(id,final);
      expect(hud.remaining).toBe(members.length);
      for (const m of members) hud.down(m.id);
      expect(hud.remaining).toBe(0);
      if (id%2===0) hud.clear(id);
      if (!final) hud.exit({encounter:id,at:point(),state:'opening'},now);
      if (id%2!==0) hud.clear(id);
      if (!final) {
        expect(hud.line(now)).toBe('Exit opening');
        hud.exit({encounter:id,at:point(),state:'open'},now+1.1);
        expect(hud.line(now+1.1)).toBe('Exit open');
        expect(hud.line(now+3)).toBe('');
      } else expect(hud.line(now)).toBe('');
      now+=6;
    }
    expect(hud.state(now).open).toEqual(ids.slice(0,-1));
    expect(hud.state(now).clears).toBe(ids.length);
    hud.reset();
    expect(hud.state(now).open).toEqual([]);
  });

  it('reserves the authored recoil for free hands, preserving hits and later beats',()=>{
    tick(110);
    input.attackPressed=true;tick(20);
    expect(pilot.deck.name).toBe('slashL');
    expect(pilot.edge.attacking).toBe(true);
    pilot.impulse('hit',.516);
    expect(pilot.deck.name).toBe('slashL');
    tick(37);
    expect(pilot.deck.name).toBe('hitStop');
    expect(pilot.edge.attacking).toBe(false);
    expect(pilot.blade.active).toBe(false);
    expect(signals.filter(n=>n==='player:attack')).toHaveLength(1);
    tick(22);
    expect(pilot.deck.name).toBe('idle');
    input.attackPressed=true;tick(20);
    pilot.impulse('hit',.516);
    input.attacking=true;tick(36);
    expect(pilot.deck.name).toBe('chainOne');
    pilot.impulse('hit',.516);
    input.attacking=false;
    // Observe through the last (.725–.842 s) contact instead of
    // presuming it has happened two-thirds of a second into the clip.
    tick(99);
    expect(pilot.deck.name).toBe('chainOne');
    expect(pilot.blade.swingId).toBe(5);
    pilot.kill('void',point());
    tick(99);
    expect(pilot.deck.name).toBe('idle');
  });

  it('audits actual 120 Hz procedural layers with the same root as rendering and optical markers',()=>{
    const lens=new Lens(),audit=new JointSurvey(atlas);
    const scratch=atlas.row(),clipNames=new Set<string>();
    const seen=new Set<string>();
    let sway=0,roll=0,lower=0,bob=0;
    function survey(steps:number) {
      for (let k=0;k<steps;k++) {
        tick();
        const response=pilot.response;
        const tag=pilot.state+'/'+pilot.deck.name;
        seen.add(pilot.state);
        clipNames.add(pilot.deck.name);
        sway=Math.max(sway,Math.hypot(response.swayX,response.swayY));
        roll=Math.max(roll,Math.abs(response.roll));
        lower=Math.max(lower,response.lower);
        bob=Math.max(bob,Math.abs(response.rise));
        for (const alpha of [.5,1]) {
          lens.solve(pilot,alpha,69,1);
          expect(lens.inertia.lengthSq()).toBeCloseTo(1,9);
          audit.record(pilot.deck.draw(scratch,alpha),tag,lens.inertia);
        }
      }
    }
    survey(110);
    input.inspectPressed=true;survey(31);
    input.forward=1;input.yaw=.197;input.pitch=-.093;
    input.attackPressed=true;survey(68);
    input.parryPressed=true;survey(51);
    input.crouch=true;survey(25);
    input.crouch=false;input.jumpPressed=true;survey(12);
    input.dashPressed=input.dash=true;survey(10);
    input.dashReleased=true;input.dash=false;survey(22);
    const corridor=city.plan.sections.find(q=>q.type==='corridor'&&q.id>18)!;
    input.clear();
    pilot.place(at(corridor,0,0,corridor.length*.5),corridor.yaw-Math.PI/2);
    input.forward=1;
    survey(90);
    input.forward=0;
    survey(48);
    const obstruction=city.raycast(pilot.eye,pilot.forward,1.09,Layer.WorldSolid|Layer.WorldThin|Layer.Breakable);
    expect(obstruction.hit).toBe(true);
    expect(obstruction.distance).toBeLessThan(.42);
    expect(pilot.response.lower).toBeGreaterThan(.92);
    input.yaw=Math.PI/2;survey(45);
    expect(pilot.response.lower).toBeLessThan(.025);
    for (const sign of [-1,1]) {
      const wall=city.plan.sections.find(q=>q.type==='wall'&&q.side===sign)!;
      input.clear();
      pilot.place(at(wall,sign*1.455,0,-.444),wall.yaw,0,point(-wall.s*15,0,-wall.c*15));
      input.forward=1;input.jumpPressed=true;survey(75);
      input.jumpPressed=true;survey(35);
      expect(clipNames.has(sign<0?'wallL':'wallR')).toBe(true);
    }
    const bank=city.plan.sections.find(q=>q.type==='surf')!;
    for (const sign of [-1,1]) {
      input.clear();
      pilot.place(at(bank,sign*3.1,0,-.45),bank.yaw,0,point(-bank.s*15,0,-bank.c*15));
      input.forward=1;
      survey(41);
      input.strafe=sign;survey(64);
    }
    input.clear();
    const hook=city.plan.sections.find(q=>q.type==='grapple')!;
    pilot.place(at(hook,0,0,-1.35),hook.yaw,.16,point(-hook.s*15,0,-hook.c*15));
    input.forward=1;input.grapplePressed=input.grapple=true;survey(74);
    input.grappleReleased=true;input.grapple=false;survey(32);
    pilot.kill('void',point());survey(43);
    expect([...seen].sort()).toEqual(['air','dash','dead','grapple','skate','slide','surf','wallrun']);
    expect([...clipNames]).toEqual(expect.arrayContaining(['inspectStudy','slashL','deflect',
      'dashHold','dashRelease','surfL','surfR','grappleThrow','grappleReel','respawn']));
    expect(roll).toBeGreaterThan(9);
    expect(sway).toBeGreaterThan(.002);
    expect(bob).toBeGreaterThan(.006);
    console.log('Live procedural joint gate',JSON.stringify({sway,bob,roll,lower,...audit.result()}));
  },25000);

  it('restores control in under half a second after exactly one death event, even from a loose orbit',()=>{
    expect(pilot.inspect('orbit')).toBe(true);
    pilot.deck.seek(5.302);
    expect(pilot.deck.detached).toBe(true);
    const begin=pilot.seconds;
    pilot.kill('projectile',point(0,0,1));
    pilot.kill('laser',point());
    expect(pilot.alive).toBe(false);
    expect(pilot.inspection.reason).toBe('damage');
    expect(pilot.deflecting).toBe(false);
    expect(pilot.blade.active).toBe(false);
    expect(pilot.deck.name).toBe('death');
    expect(pilot.attack('slashR')).toBe(false);
    tick(34);
    expect(pilot.alive).toBe(false);
    tick();
    expect(pilot.alive).toBe(true);
    expect(pilot.deck.name).toBe('respawn');
    expect(pilot.seconds-begin).toBeLessThan(.5);
    expect(pilot.report().life.recovery).toBeCloseTo(35/120,7);
    expect(signals.filter(e=>e==='player:death')).toHaveLength(1);
    expect(signals.filter(e=>e==='player:respawn')).toHaveLength(1);
    input.attackPressed=true;
    tick();
    expect(pilot.deck.clip.kind).toBe('attack');
    expect(sounds).toContain('crash');
    expect(sounds).toContain('reload');
  });

  it('cancels inspection on its actual input tick, catches a moving wall and respects air/skate rules',()=>{
    expect(pilot.inspect('orbit')).toBe(true);
    pilot.deck.seek(5.238);
    input.attackPressed=true;
    tick();
    expect(pilot.inspection.reason).toBe('attack');
    expect(pilot.deck.name).toBe('slashL');
    tick(12);
    expect(pilot.deck.detached).toBe(false);
    pilot.place(point(),0);
    input.inspectPressed=true;
    tick();
    input.jumpPressed=true;
    tick();
    expect(pilot.inspection.reason).toBe('jump');
    expect(pilot.deck.name).toBe('jump');
    input.inspectPressed=true;
    tick();
    expect(pilot.inspection.active).toBe(true);
    input.dash=input.dashPressed=true;
    tick();
    expect(pilot.inspection.reason).toBe('dash');
    expect(pilot.deck.name).toBe('dashHold');
    expect(pilot.slowMo).toBeLessThan(.25);
    input.clear();
    const q=city.plan.sections.find(q=>q.type==='wall')!;
    pilot.place(at(q,q.side*1.47,.25,.76),q.yaw,0,point(-q.s*15,2,-q.c*15));
    expect(pilot.inspect('study')).toBe(true);
    tick();
    expect(pilot.inspection.reason).toBe('wallrun');
    expect(pilot.deck.name).toBe(q.side<0?'wallL':'wallR');
    expect(pilot.inspect()).toBe(false);
    tick(22);
    expect(Math.abs(pilot.response.roll)).toBeGreaterThan(8);
  });

  it('registers the whole visible edge through two lenses without changing physical contact',()=>{
    const {fov}=JSON.parse(readFileSync('public/assets/viewmodel/alignment.json','utf8'));
    const camera=new PerspectiveCamera(69,16/9,.035,640);
    const near=new PerspectiveCamera(fov,16/9,.0075,4.5);
    const lens=new Lens();
    const {base,tip}=atlas.manifest.offset;
    const street=new Vector3(),hand=new Vector3();
    let samples=0,worst=0,depth=0,rolled=0;
    const orientations=[
      [0,0],[-1.571,-.65],[3.105,.94],[-3.21,-1.335],
    ];
    for (const [yaw,pitch] of orientations) {
      pilot.place(point(0,0,-13),yaw,pitch,point(2.5,0,-3.76));
      expect(pilot.attack('slashL')).toBe(true);
      input.yaw=.11;
      input.pitch=.037;
      tick(18);
      pilot.impulse('bigKill',.81);
      for (let k=0;k<4;k++) {
        tick();
        expect(pilot.blade.active).toBe(true);
        const before=structuredClone(pilot.blade);
        const origin={...pilot.position},aim={...pilot.forward};
        for (const aspect of [9/16,4/3,16/9,21/9]) for (const vertical of [54,69,91]) {
          for (const gain of [0,.377,1]) {
            lens.solve(pilot,1,vertical,gain);
            lens.register(pilot,fov,aspect);
            if (gain===0) {
              expect(lens.aperture).toBe(vertical);
              expect(lens.roll).toBeCloseTo(0,11);
              expect(lens.eye.distanceTo(pilot.eye)).toBeLessThan(1e-11);
              expect(lens.root.lengthSq()).toBe(0);
            }
            near.aspect=camera.aspect=aspect;
            near.fov=2*Math.atan(handGate(fov+lens.shift,aspect))/DEG;
            near.updateProjectionMatrix();
            near.updateMatrixWorld(true);
            camera.fov=lens.aperture;
            camera.position.copy(lens.eye);
            camera.rotation.set(lens.pitch,lens.yaw,lens.roll,'YXZ');
            camera.updateProjectionMatrix();
            camera.updateMatrixWorld(true);
            rolled=Math.max(rolled,Math.abs(lens.roll));
            for (const index of [base,tip]) {
              hand.fromArray(pilot.deck.row,index).applyQuaternion(lens.inertia).add(lens.root);
              street.copy(index===base?pilot.bladeBase:pilot.bladeTip);
              const z=street.applyMatrix4(camera.matrixWorldInverse).z;
              depth=Math.max(depth,Math.abs(z-hand.z));
              street.applyMatrix4(camera.projectionMatrix);
              hand.project(near);
              worst=Math.max(worst,Math.hypot(street.x-hand.x,street.y-hand.y));
              samples++;
            }
          }
        }
        expect(pilot.blade).toEqual(before);
        expect(pilot.position).toEqual(origin);
        expect(pilot.forward).toEqual(aim);
      }
    }
    expect(samples).toBe(1152);
    expect(rolled).toBeGreaterThan(.004);
    expect(depth).toBeLessThan(1e-11);
    expect(worst).toBeLessThan(1e-10);
    // Never crop the prop on the narrow axis. Wide gates instead retain
    // their vertical field and gain peripheral visibility at both sides.
    expect(handGate(fov,9/16)*9/16).toBeCloseTo(handGate(fov,16/9)*16/9,12);
    expect(handGate(fov,21/9)).toBe(handGate(fov,16/9));
  });

  it('keeps the inspection history at gates but restores a fresh study and cue on restart',()=>{
    const guide=new Guidance(city.plan);
    tick(129);
    guide.update(pilot);
    expect(guide.action).toBe('inspect');
    expect(pilot.inspect()).toBe(true);
    expect(pilot.deck.name).toBe('inspectStudy');
    tick(52);
    guide.update(pilot);
    expect(guide.action).toBe('');
    pilot.retry();
    tick(37);
    guide.reset();
    guide.update(pilot);
    expect(pilot.inspection.count).toBe(1);
    expect(pilot.inspection.reason).toBe('reset');
    expect(guide.action).toBe('forward');
    expect(pilot.inspect()).toBe(true);
    expect(pilot.deck.name).not.toBe('inspectStudy');
    pilot.restart();
    guide.reset();
    guide.update(pilot);
    expect(pilot.deck.name).toBe('draw');
    expect(pilot.inspection.state()).toEqual({
      active:false,start:-1,variant:null,progress:0,seconds:0,duration:0,
      count:0,completions:0,blocked:0,reason:null,
    });
    expect(guide.action).toBe('inspect');
    expect(pilot.inspect()).toBe(true);
    expect(pilot.deck.name).toBe('inspectStudy');
  });

  it('tracks route cues on both sides of a turn, over real gap lips and through the final trigger',()=>{
    const guide=new Guidance(city.plan);
    const sections=city.plan.sections;
    const jump=sections.find(q=>q.type==='jump')!;
    pilot.place(at(jump,0,0,-7),jump.yaw);
    guide.update(pilot);
    expect(guide.action).toBe('forward');
    pilot.place(at(jump,0,0,-.67),jump.yaw,0,point(0,0,-15));
    guide.update(pilot);
    expect(guide.action).toBe('jump');
    expect(guide.message).toBe('Jump now');
    input.forward=1;
    input.jumpPressed=true;
    tick(16);
    guide.update(pilot);
    expect(guide.section.id).toBe(jump.id);
    expect(guide.action).toBe('');
    input.clear();
    for (const q of sections.filter(q=>q.type==='turn')) {
      const gate=city.checkpoints[q.checkpoints[0]];
      pilot.respawn(gate);
      pilot.place(at(q,0,0,q.length*.4),q.yaw);
      guide.update(pilot);
      expect(guide.section.id).toBe(q.id);
      expect(guide.action).toBe('look');
      expect(guide.message).toContain(q.turn<0?'left':'right');
      pilot.place(at(q,q.turn*1.91,0,q.length*.5),q.exitYaw);
      guide.update(pilot);
      expect(guide.action).toBe('');
      const exit=sections[q.id+1];
      pilot.place(at(exit,0,0,2),exit.yaw);
      guide.update(pilot);
      expect(guide.section.id).toBe(exit.id);
      expect(guide.along).toBeCloseTo(2,3);
      expect(guide.metres).toBeGreaterThan(q.distance+q.travel);
    }
    const last=sections.at(-1)!;
    pilot.respawn(city.checkpoints[last.checkpoints[0]]);
    guide.update(pilot);
    expect(guide.lastRoom).toBe(true);
    expect(guide.nearExit).toBe(false);
    pilot.place(at(last,0,0,last.length-1),last.yaw);
    guide.update(pilot);
    expect(guide.nearExit).toBe(true);
    expect(guide.metres).toBeCloseTo(city.plan.length-1,3);
  });
});
