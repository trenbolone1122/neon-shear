import {beforeAll,afterEach,describe,it,expect} from 'vitest';
import {readFileSync} from 'node:fs';
import {Emitter,Rng} from 'kiln-engine';
import * as T from 'three/webgpu';
import R from '@dimforge/rapier3d-compat';
import {services,type BladeSweep,type WorldApi,type Vec3,type EnemySpawn,
  type Encounter} from '../../src/shared/contracts';
import {Director} from '../../src/enemies/director';
import {clearedEncounters,restoreEncounters} from '../../src/enemies';
import {Foundry,buildIslands,validate,type Chassis,type Blueprint,type Role,type Stage} from '../../src/enemies/data';
import {Contact,capsuleTime} from '../../src/combat/contact';
import {LOCK_ON,SIGHT,SLAM,frontRadius,pulseSpeed} from '../../src/combat/front';
import {MotionBank,released} from '../../src/enemies/capture';
import {Appearance,residentDetail,wantedDetail} from '../../src/enemies/range';
import {aperture} from '../../src/vfx/cues';
import {Effects} from '../../src/vfx';
import {ScreenSignal} from '../../src/post/signal';

const dt=1/120;
const v=(x=0,y=0,z=0)=>new T.Vector3(x,y,z);
let release=()=>{};
beforeAll(async()=>{await R.init();});
afterEach(()=>{
  release();release=()=>{};
  services.enemies=services.player=services.vfx=services.world=null;
});

/** The actual shipped joint tree, rig, openings, hurt shapes and role
 * behaviour. Only the triangle *section coupon* is reduced here so unit
 * tests don't decompress a 60 MB master per test. The offline section
 * audit and WebGPU capture tests complement this with the real solids. */
function kitFor(role:Role):Chassis {
  const spec:Blueprint=JSON.parse(readFileSync('public/assets/enemies/'+role+'.json','utf8'));
  const p:number[]=[],idx:number[]=[],attr:number[]=[],spans:number[]=[];
  const index=validate(spec,role);
  for (const [j,bone] of spec.joints.entries()) {
    const q=bone.hurt??[0,0,0,.038,.061,.069];
    const center=v(...bone.bind).add(v(q[0],q[1],q[2]));
    const geom=new T.BoxGeometry(2*q[3],2*q[4],2*q[5]).translate(center.x,center.y,center.z);
    const pos=geom.getAttribute('position');
    for (const i of geom.index!.array) idx.push(i+p.length/3);
    for (let i=0;i<pos.count;i++) {
      p.push(pos.getX(i),pos.getY(i),pos.getZ(i));attr.push(j,0,255,0);
    }
    spans.push(geom.index!.count/3);geom.dispose();
  }
  const islands=buildIslands(Float32Array.from(p),Uint32Array.from(idx),
    Uint8Array.from(attr),spans,spec.joints.length,spec.materials);
  const trial=import.meta.env['VITE_TRIAL_'+role.toUpperCase()] as string|undefined;
  if (trial&&!/^[a-z][a-z0-9-]{1,30}$/.test(trial)) throw Error('Bad trial name');
  const path=(trial?'../out/staging/rig_animator/enemy-mocap/'+trial+'/':'public/assets/enemies/')+role+'.motion.';
  const motion=trial||released.includes(role)?new MotionBank(spec,
    JSON.parse(readFileSync(path+'json','utf8')),readFileSync(path+'bin')):undefined;
  return {spec,islands,index,geometry:[],motion,dispose(){}};
}

function fixture(role:Role='blade',start=3.9,delay=false,plazas=1) {
  const physics=new R.World(v(0,-26,0));
  physics.timestep=dt;
  const foundry=new Foundry();
  const kit=kitFor(role);
  if(!delay) foundry.roster.set(role,kit);
  const stage={scene:new T.Scene(),camera:new T.PerspectiveCamera(70,16/9,.04,120)} as Stage;
  const npc:EnemySpawn={id:23,encounter:0,position:v(0,0,-start),yaw:Math.PI,
    size:kit.spec.size,archetype:role,patrol:[]};
  const area:Encounter={id:0,triggerMin:v(-14,-2,-25),triggerMax:v(14,5,9),
    arenaMin:v(-13,-.1,-24),arenaMax:v(13,5,8),checkpoint:0};
  const encounters=[area],enemySpawns=[npc];
  for(let i=1;i<plazas;i++){
    const at=(p:Vec3)=>v(p.x+i*100,p.y,p.z);
    encounters.push({id:i,checkpoint:2+i*4,triggerMin:at(area.triggerMin),triggerMax:at(area.triggerMax),
      arenaMin:at(area.arenaMin),arenaMax:at(area.arenaMax)});
    enemySpawns.push({...npc,id:npc.id+i,encounter:i,position:at(npc.position)});
  }
  const cover={enabled:false};
  const world={
    seed:173,physicsWorld:physics,rapier:R,enemySpawns,encounters,ambientSpots:[],
    groundHeight:()=>0,walkable:()=>true,findPath:()=>[],
    raycast:(origin:Vec3,direction:Vec3,distance:number)=>{
      const point=v().copy(origin).addScaledVector(v().copy(direction).normalize(),distance*(cover.enabled?.4:1));
      return {hit:cover.enabled,point,normal:v(0,0,1)};
    },
  } as unknown as WorldApi;
  const fx=new Effects(world,new ScreenSignal(),stage,new Rng('sentry-regression'));
  const events=new Emitter<Record<string,any>>();
  const logs:string[]=[];
  for (const name of ['enemy:alert','enemy:windup','enemy:cut','enemy:fire','enemy:killed',
    'encounter:start','encounter:clear','player:deflect']) events.on(name,()=>logs.push(name));
  const impulses:{kind:string;strength:number}[]=[];
  const runner={
    position:v(0,.9,0),eye:v(0,1.62,0),velocity:v(),forward:v(0,0,-1),yaw:0,pitch:0,speed:0,
    state:'skate' as const,slowMo:1,blade:{active:false} as BladeSweep,bladeBase:v(),bladeTip:v(),
    alive:true,deflecting:false,reason:'',impulse(kind:string,strength:number){impulses.push({kind,strength});},
    respawn(){this.alive=true;},
    kill(reason:string){this.reason=reason;this.alive=false;logs.push('player:death');},
  };
  services.world=world;services.player=runner;services.vfx=fx;
  const d=services.enemies=new Director({events},world,fx,foundry,stage,'high',false,1);
  let frame=0;
  const step=(count=1)=>{
    for (let i=0;i<count;i++) {
      frame++;
      physics.step();fx.step(dt,runner);d.tick(dt,runner);fx.signal.advance(dt);
    }
  };
  const until=(check:()=>boolean,limit=600)=>{
    for (let f=0;f<limit&&!check();f++) step();
    expect(check(),'timed out at step '+frame).toBe(true);
  };
  const u=d.allies[0];
  function gate(name:string,swingId:number,rear=false) {
    const n=kit.index[name],socket=kit.spec.joints[n],box=socket.hurt!;
    u.joints.build();
    const p=u.joints.point(name,v(),box[0],box[1],box[2]);
    const front=v().setFromMatrixColumn(u.joints.get('waist').model,2).normalize();
    const eye=p.clone().addScaledVector(front,rear?-1.86:1.86);
    const s:BladeSweep={active:true,swingId,attack:'slashL',
      prevBase:p.clone().add(v(-.21,0,.082)),prevTip:p.clone().add(v(-.21,0,-.084)),
      base:p.clone().add(v(.21,0,.082)),tip:p.clone().add(v(.21,0,-.084)),
      edgeDir:v(1,0,0),planeNormal:v(0,1,0)};
    return d.resolveBlade(s,eye);
  }
  release=()=>{d.dispose();fx.dispose();foundry.dispose();physics.free();};
  return {d,runner,logs,step,until,u,gate,cover,fx,events,world,impulses,kit,foundry};
}

describe('graphics recovery restores occupancy, not rewards',()=>{
  it('supplies a detached exact ID set and wakes only uncleared areas',()=>{
    expect(clearedEncounters()).toEqual([]);
    expect(restoreEncounters([])).toBe(false);
    const {d,runner,step,logs,u,fx}=fixture('shield',4.2,false,4);
    expect(restoreEncounters([0,2])).toBe(true);
    expect(d.state()).toMatchObject({cleared:2,lastCleared:2,finished:false,kills:0,
      contacts:0,armourBroken:0,active:0,resident:0,starts:0,windups:0});
    const copy=clearedEncounters();
    expect(copy).toEqual([0,2]);
    copy.splice(0,2,3);
    d.respawn();step(18);
    expect(clearedEncounters()).toEqual([0,2]);
    expect(d.describe(0)).toMatchObject({remaining:0,cleared:true,started:false,
      spawns:[{dead:true,armourBroken:false,slot:-1}]});
    expect(d.describe(2)?.spawns[0].dead).toBe(true);
    expect(u.body.isEnabled()).toBe(false);
    expect(d.list()).toHaveLength(0);
    expect(d.nearestInCone(runner.eye,runner.forward,8.4,.67)).toBeNull();
    expect(logs).toEqual([]);
    expect(fx.active).toBe(0);
    runner.eye.x=runner.position.x=100;
    step();
    expect(d.state()).toMatchObject({encounter:1,cleared:2,resident:1,active:1,
      remaining:1,kills:0,starts:1,finished:false});
    expect(u.id).toBe(24);
    expect(u.shielded).toBe(true);
    const before=logs.slice();
    expect(restoreEncounters([0,1,2,3])).toBe(true);
    step(3);
    expect(logs).toEqual(before);
    expect(d.state()).toMatchObject({cleared:4,finished:true,kills:0,contacts:0,starts:0,active:0});
    expect(restoreEncounters([])).toBe(true);
    step();
    expect(d.state()).toMatchObject({cleared:0,finished:false,encounter:1,active:1});
  });
  it('rejects malformed, duplicated and unknown IDs before touching the active game',()=>{
    const {d,step,logs,u}=fixture('blade',4.2,false,4);
    step(36);
    const prior=d.state(),events=logs.slice(),slot=u.body.handle;
    for(const invalid of [[0,0],[0,9],[-1],[1.5],[0,Number.NaN],[0,Infinity],
        [0,1,2,3,4],null as unknown as number[],['1'] as unknown as number[]]){
      expect(restoreEncounters(invalid)).toBe(false);
      expect(d.state()).toEqual(prior);
      expect(u.body.handle).toBe(slot);
      expect(logs).toEqual(events);
    }
  });
  it('keeps late kits vacant across a recovered clear and usable on a real restart',()=>{
    const {d,step,kit,foundry,logs,u}=fixture('blade',4.2,true,2);
    expect(restoreEncounters([0])).toBe(true);
    step(20);
    kit.readyMask=12;kit.combatReady=false;
    foundry.roster.set('blade',kit);
    step(14);
    expect(d.describe(0)?.spawns[0]).toMatchObject({visibleReady:true,combatReady:false,
      slot:-1,dead:true,mask:12});
    kit.readyMask=15;kit.combatReady=true;
    step(54);
    expect(d.state()).toMatchObject({cleared:1,active:0,resident:0,streaming:{armed:2,held:-1}});
    expect(logs).toEqual([]);
    expect(u.body.isEnabled()).toBe(false);
    d.resetAll();step();
    expect(d.state()).toMatchObject({cleared:0,active:1,resident:1,encounter:0,remaining:1,starts:1});
    expect(u.body.isEnabled()).toBe(true);
    expect(clearedEncounters()).toEqual([]);
  });
});

describe('late stream admission and continuous presentation',()=>{
  for(const parry of [true,false]) it('keeps the heavy root outside the runner during '+
      (parry?'a registered return':'a fatal follow-through'),()=>{
    const {step,u,until,runner}=fixture('shield',4.21);
    runner.deflecting=parry;
    step();
    expect(u.view.height).toBeCloseTo(1.69*1.481,5);
    expect(u.view.radius).toBe(.553);
    const norm=v();
    const separation=()=>Math.hypot(u.position.x-runner.position.x,u.position.z-runner.position.z);
    until(()=>parry?u.mode==='stagger':!runner.alive);
    const original=separation();
    const last=u.joints.get('shield').skin.clone();
    for (const alpha of [0,.335,.667,1]) {
      expect(Number.isFinite(u.view.clearance(runner.eye,norm,alpha))).toBe(true);
      expect(norm.length()).toBeCloseTo(1,6);
      expect(u.joints.get('shield').skin.equals(last)).toBe(true);
    }
    for(let i=0;i<69;i++) {
      step();
      expect(separation()).toBeGreaterThanOrEqual(.553+.35+.02299);
    }
    if(parry) {
      expect(u.motion.captured.play.name).toBe('parry');
      expect(u.deflected).toBe(1);
      expect(separation()-original).toBeGreaterThan(.42);
    }
    expect(runner.alive).toBe(parry);
  });
  it('warms two unpublished kits without touching deterministic state or breaking later admission',async()=>{
    const {d,logs,kit,foundry,step,u}=fixture('blade',3.97,true);
    const second=kitFor('shield');
    step(4);
    const initial=d.state();
    const order:number[]=[];
    const queue=(value:number)=>async(bytes:number)=>{
      expect(bytes).toBeGreaterThan(0);
      expect(bytes).toBeLessThanOrEqual(256*1024);
      order.push(value);await Promise.resolve();
    };
    await Promise.all([d.warmRole(kit,queue(1)),d.warmRole(second,queue(2))]);
    expect(order).toEqual([...Array(kit.spec.joints.length).fill(1),
      ...Array(second.spec.joints.length).fill(2)]);
    expect(d.state()).toEqual(initial);
    expect(logs).toEqual([]);
    expect(u.wreck.active).toBe(0);
    expect(u.wreck.sections.triangles).toBe(0);
    await expect(d.warmRole(kit,()=>{throw Error('cancelled');})).rejects.toThrow('cancelled');
    await d.warmRole(kit,queue(3));
    expect(d.state()).toEqual(initial);
    foundry.roster.set('blade',kit);
    step();
    expect(u.active).toBe(true);
    expect(d.state().streaming.admissions).toBe(1);
    second.dispose();
  });
  it('withholds the encounter, aim targets and drive-by contacts until the attackable kit arrives',()=>{
    const {d,runner,step,u,foundry,kit,logs}=fixture('shield',3.38,true);
    step(161);
    const pending=()=>{
      expect(d.state()).toMatchObject({resident:0,active:0,starts:0,
        streaming:{armed:0,unready:1,held:0,admissions:0}});
      expect(u.body.isEnabled()).toBe(false);
      expect(d.nearestInCone(runner.eye,runner.forward,8.4,.694)).toBeNull();
      const line:BladeSweep={active:true,attack:'slashL',swingId:311,
        prevBase:v(-1,1,-2),prevTip:v(-1,1,-4),base:v(1,1,-2),tip:v(1,1,-4),
        edgeDir:v(1,0,0),planeNormal:v(0,1,0)};
      expect(d.resolveBlade(line,runner.eye)).toEqual([]);
      expect(logs).toEqual([]);
    };
    pending();
    kit.readyMask=12;kit.combatReady=false;
    foundry.roster.set('shield',kit);
    step(217);pending();
    kit.readyMask=14;kit.combatReady=true;
    step();
    expect(d.state()).toMatchObject({resident:1,active:1,alive:1,starts:1,
      streaming:{staged:1,waiting:0,armed:1,unready:0,held:-1,admissions:1,totalWait:378}});
    expect(u.shielded).toBe(true);
    expect(u.body.isEnabled()).toBe(true);
    const initial=u.body.handle;
    const cursor=u.motion.captured;
    kit.readyMask=15;step(42);
    expect(d.state().starts).toBe(1);
    expect(u.body.handle).toBe(initial);
    expect(u.motion.captured).toBe(cursor);
    expect(u.mode).not.toBe('attack');
  });
  it('reserves L3 for the approved range and keeps a resident fallback while streaming',()=>{
    for(let mask=0;mask<16;mask++) for(let desired=0;desired<4;desired++) {
      const lod=residentDetail(desired,mask);
      const valid=desired===3?mask:mask&7;
      if(!valid) {expect(lod).toBe(-1);continue;}
      expect((1<<lod)&valid).toBeTruthy();
      if(desired<3) expect(lod).toBeLessThan(3);
      if(valid&(1<<desired)) expect(lod).toBe(desired);
    }
    expect(residentDetail(0,14)).toBe(1);
    expect(residentDetail(0,12)).toBe(2);
    expect(residentDetail(2,8)).toBe(-1);
    for(const scale of [.81,1,1.387,1.982]) {
      expect(wantedDetail(56*scale,scale,0,3,'high',4)).toBeLessThan(3);
      expect(wantedDetail(66*Math.max(1,scale),scale,0,2,'high',4)).toBe(3);
    }
  });
  it('uses the full shell up close on every quality, including the scaled K-67',()=>{
    for(const quality of ['low','medium','high']) for(const scale of [.87,1,1.481,1.677]) {
      const near=6.67*scale;
      expect(wantedDetail(near-.001,scale,0,1,quality,4)).toBe(0);
      expect(wantedDetail(near+.001,scale,0,1,quality,4)).toBe(1);
      expect(wantedDetail(near*1.18,scale,0,0,quality,4)).toBe(0);
      expect(wantedDetail(near*1.182,scale,0,0,quality,4)).toBe(1);
      // At 30 m/s the L0 transition must already have started long
      // before the camera reaches the static distance threshold.
      expect(wantedDetail(near+6,scale,30,2,quality,4)).toBe(0);
    }
  });
  it('never condenses a long download or a suspended tab into the first visible exposure',()=>{
    const entry=new Appearance();
    entry.arrive();
    expect(entry.render(0)).toBe(0);
    expect(entry.render(NaN)).toBe(0);
    expect(entry.render(-8)).toBe(0);
    expect(entry.render(82)).toBeLessThan(.052);
    for(let i=0;i<7;i++) {
      const start=entry.weight;
      const k=entry.render(50);
      expect(k).toBeGreaterThan(start);
      expect(k-start).toBeLessThan(.193);
    }
    expect(entry.mixing).toBe(false);
    expect(entry.weight).toBe(1);
    entry.arrive();
    for(let i=0;i<45;i++) {
      const w=entry.render(1/120);
      expect(w).toBeGreaterThan(0);expect(w).toBeLessThan(1);
    }
    expect(entry.render(1/120)).toBe(1);
  });
});

describe('physical contacts',()=>{
  it('contracts the K58 iris continuously through the tone climb and holds until release',()=>{
    const frozen=(LOCK_ON.warn-LOCK_ON.lock)/LOCK_ON.warn;
    let previous=aperture(0);
    expect(previous).toBe(1);
    for (let j=1;j<97;j++) {
      const open=aperture(j/120/LOCK_ON.warn);
      expect(open).toBeLessThan(previous);
      expect(open).toBeGreaterThan(0);
      previous=open;
    }
    expect(aperture(frozen)).toBe(0);
    expect(aperture(.925)).toBe(0);
    for (let m=SIGHT.minimum;m<=14;m+=.007) {
      const rate=pulseSpeed(m);
      expect(rate).toBeGreaterThan(0);
      expect((m-.412)/rate).toBeGreaterThan(.19);
      expect(rate).toBeLessThanOrEqual(pulseSpeed(m+.001));
    }
    expect(pulseSpeed(24.691)).toBe(SIGHT.top);
  });
  it('catches a thin joint between samples independent of sweep direction and transform',()=>{
    const c=new Contact(),matrix=new T.Matrix4().compose(v(2.4,-6.8,14),
      new T.Quaternion().setFromEuler(new T.Euler(.04,1.94,-.47)),v(1.48,1.48,1.48));
    const point=(x:number,z:number)=>v(x,.004,z).applyMatrix4(matrix);
    const stroke:BladeSweep={prevBase:point(-.31,.2),prevTip:point(-.31,-.7),
      base:point(.48,.21),tip:point(.48,-.69),active:true,swingId:4,
      edgeDir:v(1,0,0),planeNormal:v(0,1,0),attack:'slashL'};
    const volume:[number,number,number,number,number,number]=[0,0,0,.012,.017,.041];
    const forward=c.sweep(stroke,matrix,volume,0);
    const reverse=c.sweep({...stroke,prevBase:stroke.base,prevTip:stroke.tip,
      base:stroke.prevBase,tip:stroke.prevTip},matrix,volume,0);
    expect(forward).toBeCloseTo((.004/.017)**2,6);
    expect(reverse).toBeCloseTo(forward,6);
    expect(c.sweep({...stroke,base:stroke.prevBase,tip:stroke.prevTip},matrix,volume,0)).toBeGreaterThan(1);
  });
  it('resolves a moving runner crossing the path as well as the end caps',()=>{
    const a=v(-2,0,0),b=v(2,0,0),h=.55,r=.4;
    expect(capsuleTime(a,b,v(),v(),h,r)).toBeCloseTo(.4,6);
    expect(capsuleTime(a,b,v(0,0,-2),v(0,0,2),h,r)).toBeCloseTo(.5-r/Math.sqrt(32),6);
    expect(capsuleTime(v(0,3,0),v(0,-3,0),v(),v(),h,r)).toBeCloseTo((3-h-r)/6,6);
    expect(capsuleTime(v(),v(),v(),v(),h,r)).toBe(0);
    expect(capsuleTime(a,a,v(),v(),h,r)).toBe(Infinity);
    expect(capsuleTime(v(-2,1,0),v(2,1,0),v(),v(),h,r)).toBe(Infinity);
  });
});

describe('one-hit encounters on the shared simulation clock',()=>{
  it('does not compress the K58 release into a single displayed frame when close',()=>{
    const {u,runner,until,step,d,logs}=fixture('sniper',2.581);
    step();until(()=>u.mode==='windup');
    let warn=0,lock=0;
    while (!d.flights.fired && warn<180) {
      step();warn++;
      if (!lock&&u.state().locked) lock=warn;
    }
    expect(logs.filter(s=>s==='enemy:fire')).toHaveLength(1);
    expect(warn).toBe(Math.ceil(LOCK_ON.warn/dt));
    expect(lock).toBe(Math.ceil((LOCK_ON.warn-LOCK_ON.lock)/dt));
    expect(d.flights.active).toBe(1);
    const shot=d.flights.state().live[0];
    expect(Math.hypot(...shot.step)).toBeLessThan(30);
    step(18);
    expect(runner.alive).toBe(true);
    until(()=>!runner.alive,14);
    expect(runner.reason).toBe('laser');
  });
  it('vetoes a frozen K58 line when the runner closes into its clearance',()=>{
    const {u,runner,until,step,d}=fixture('sniper',4.65);
    step();until(()=>u.state().locked);
    runner.position.copy(u.origin);
    runner.eye.copy(u.origin).add(v(0,.72,0));
    until(()=>u.mode==='recover');
    expect(d.flights.fired).toBe(0);
    expect(u.state().sightBlocked).toBe(true);
    expect(runner.alive).toBe(true);
  });
  it('pins a single K19 bridge from the actual edge to the same moving foreground coordinate',()=>{
    const {u,runner,step,until,events,fx}=fixture('blade',4.1);
    const point=v(0,-9,0);
    events.on('player:deflect',e=>point.copy(e.point));
    runner.bladeBase.set(-.196,1.03,-.523);
    runner.bladeTip.set(.487,1.697,-.739);
    runner.deflecting=true;
    step();until(()=>u.mode==='stagger');
    const live=()=>fx.emitters.slice(0,fx.active).filter(e=>e.name==='electricArc'&&e.guardT>=0);
    expect(live()).toHaveLength(1);
    const arc=live()[0];
    expect(arc.p.distanceTo(u.contact.tip)).toBeLessThan(1e-6);
    expect(arc.to.distanceTo(point)).toBeLessThan(1e-6);
    expect(runner.alive).toBe(true);
    step(2);
    const base=runner.bladeBase.clone().add(v(.152,.021,.029));
    const tip=runner.bladeTip.clone().add(v(.238,.089,-.042));
    fx.reprojectGuards(base,tip);
    expect(arc.to.distanceTo(v().lerpVectors(base,tip,arc.guardT))).toBeLessThan(1e-6);
    expect(arc.p.distanceTo(u.joints.point('edge',v(),-.097,-.791,.11))).toBeLessThan(1e-6);
    step(12);
    expect(live()).toHaveLength(0);
  });
  for (const [role,kind] of [['blade','melee'],['leaper','melee'],['gunner','projectile'],
    ['sniper','laser'],['shield','melee'],['brute','melee']] as const) {
    it(role+' warns, locks, commits, kills once and resets on retry',()=>{
      const {d,logs,u,runner,until,step,fx}=fixture(role,role==='sniper'?13:role==='gunner'?8:4.1);
      step();
      expect(u.alive&&u.view.alert).toBe(true);
      until(()=>u.mode==='windup');
      expect(fx.counts.attackWarning).toBe(1);
      expect(logs).toEqual(['encounter:start','enemy:alert','enemy:windup']);
      until(()=>u.state().locked);
      expect(runner.alive).toBe(true);
      until(()=>!runner.alive);
      expect(runner.reason).toBe(kind);
      if (role==='brute'&&u.motion.captured&&u.state().contactType==='direct') {
        // A descending gauntlet can make a lethal body contact before
        // the two soles of the tools reach the ground. Keep the victim
        // dead and advance to the real touch, not a premature wave.
        const graph=u.motion.captured,w=graph.contact!;
        expect(graph.age).toBeLessThan(w.contact);
        expect(fx.counts.groundSlam).toBe(0);
        until(()=>fx.counts.groundSlam===1,Math.ceil((w.close-graph.age)/dt)+1);
        expect(graph.age).toBeGreaterThanOrEqual(w.contact-1e-7);
      }
      expect(fx.counts[role==='sniper'?'laserTelegraph':role==='gunner'?'searchBeam':
        role==='brute'?'groundSlam':'slashArc']).toBeGreaterThan(0);
      step(12);
      expect(logs.filter(s=>s==='player:death')).toHaveLength(1);
      const handle=u.body.handle;
      runner.respawn();d.respawn();step();
      expect(d.state()).toMatchObject({alive:1,active:1,retries:1,remaining:1,starts:2});
      expect(u.body.handle).toBe(handle);
      expect(u.wreck.active).toBe(0);
      expect(d.flights.active).toBe(0);
    });
  }
  if (released.includes('brute')||import.meta.env.VITE_TRIAL_BRUTE) {
    const rush=()=>{
      const f=fixture('brute',19.51);
      const {runner,u,step,until,fx}=f;
      runner.velocity.z=-10.79;runner.speed=10.79;
      let elapsed=0;
      until(()=>{
        if(u.mode==='windup') return true;
        runner.position.z-=10.79*dt;runner.eye.z=runner.position.z;
        elapsed++;
        return false;
      },136);
      expect(elapsed).toBeGreaterThan(39);
      expect(Math.abs(u.position.z-runner.position.z)).toBeGreaterThan(6);
      const state=u.state();
      expect(state.surge).toBe(SLAM.overdrive);
      const cue=fx.emitters.slice(0,fx.active).find(e=>e.ticket===state.warning)!;
      expect(cue.name).toBe('attackWarning');
      expect(cue.scale).toBeCloseTo(frontRadius(SLAM.spread,state.surge),7);
      const ring=cue.p.clone();
      runner.velocity.z=runner.speed=0;
      step(1);
      return {...f,ring};
    };
    it('does not invite a distant still target or a receding runner to a boosted opener',()=>{
      const {runner,u,step}=fixture('brute',19.51);
      step(119);
      expect(u.state()).toMatchObject({sight:true,attacks:0,surge:1});
      runner.velocity.z=6.8;runner.speed=6.8;
      step(57);
      expect(u.state()).toMatchObject({attacks:0,surge:1});
    });
    it('cancels an approaching opener as soon as the plate breaks, without requiring a kill',()=>{
      const {u,step,gate,fx,logs,runner}=rush();
      const w=u.motion.captured.contact!;
      expect(gate('armour',81)[0]).toMatchObject({killed:false,armourBroken:true});
      expect(u.state()).toMatchObject({mode:'stagger',alive:true,interrupted:1,warning:0});
      step(Math.ceil((w.contact-w.wind+SLAM.spread)*120));
      expect(logs.filter(n=>n==='enemy:windup')).toHaveLength(1);
      expect(fx.discharge.slams).toBe(0);
      expect(runner.alive).toBe(true);
      expect(gate('waist',82)[0]).toMatchObject({killed:true,armourBroken:false});
    });
    for(const response of ['jump','cover','late guard','outside']) {
      it('registers a visible travelling K77 front against '+response,()=>{
        const {u,step,until,fx,runner,cover,ring,events}=rush();
        const contacts:T.Vector3[]=[];
        events.on('enemy:strike',e=>contacts.push(e.at));
        until(()=>fx.discharge.slams>0);
        expect(contacts).toHaveLength(1);
        const centre=contacts[0];
        expect(centre.clone().setY(ring.y).distanceTo(ring)).toBeLessThan(.075);
        const light=fx.emitters.slice(0,fx.active).find(e=>e.name==='groundSlam')!;
        expect(light.scale).toBe(SLAM.overdrive);
        // The light is biased above both contact stamps to clear the
        // surface. There must be no lateral offset from the actual hit.
        expect(light.p.y-centre.y).toBeCloseTo(.021,7);
        expect(light.p.clone().setY(centre.y).distanceTo(centre)).toBeLessThan(1e-7);
        const radius=frontRadius(SLAM.spread,SLAM.overdrive);
        const gap=response==='outside'?radius+.436:radius-.439;
        expect(gap).toBeGreaterThan(SLAM.reach+.3);
        runner.position.set(centre.x+gap,response==='jump'?1.38:.9,centre.z);
        runner.eye.copy(runner.position);runner.eye.y+=.72;
        runner.deflecting=response==='late guard';
        cover.enabled=response==='cover';
        step(3);
        expect(runner.alive).toBe(true);
        step(Math.ceil(SLAM.spread/dt));
        expect(runner.alive).toBe(response!=='late guard');
        expect(u.state().contactType).toBe(response==='late guard'?'front':'none');
        expect(u.deflected).toBe(0);
        expect(fx.discharge.slams).toBe(1);
      });
    }
    it('flashes both actual K77 tools at touch, couples a single front to the camera and leaves independent wet stamps',()=>{
      const {u,runner,until,events,step,fx,world,impulses}=fixture('brute',4.1);
      const strikes:T.Vector3[]=[];
      events.on('enemy:strike',e=>strikes.push(e.at));
      until(()=>u.mode==='windup');
      const graph=u.motion.captured!,w=graph.contact!;
      world.groundWetness=()=>.86;
      until(()=>u.state().locked);
      // Evade the descending hand but remain near the pulse.
      runner.position.x=3.32;runner.eye.x=3.32;
      until(()=>fx.discharge.slams>0);
      expect(graph.age).toBeGreaterThanOrEqual(w.contact-1e-7);
      expect(graph.age).toBeLessThan(w.contact+dt+.00001);
      expect(strikes).toHaveLength(1);
      const report=fx.discharge.state();
      expect(report.contacts).toHaveLength(1);
      const right=v().fromArray(report.contacts[0].right),left=v().fromArray(report.contacts[0].left);
      const centre=v().lerpVectors(left,right,.5);
      expect(centre.distanceTo(strikes[0])).toBeLessThan(.000001);
      const front=v(-Math.sin(u.joints.yaw),0,-Math.cos(u.joints.yaw));
      expect(right.distanceTo(left)).toBeGreaterThan(1);
      for (const [tag,at] of [['hammer',right],['grab',left]] as const) {
        const spec=u.joints.chassis.spec.joints[u.joints.index[tag]];
        const tip=u.joints.point(tag,v(),...spec.emit!);
        expect(Math.abs(tip.y)).toBeLessThan(.04);
        expect(tip.setY(.008).distanceTo(at)).toBeLessThan(.001);
        expect(at.clone().sub(u.position).dot(front)).toBeGreaterThan(.52);
      }
      expect(impulses.filter(p=>p.kind==='explosion'&&p.strength>0)).toHaveLength(1);
      expect(report.pits).toBe(2);expect(report.pools).toBe(2);
      expect(report.compressions).toBe(1);
      step(16);
      expect(fx.discharge.compressions).toBeGreaterThan(12);
      expect(fx.counts.groundSlam).toBe(1);
      expect(fx.discharge.state().contacts[0].left).toEqual(left.toArray());
      step(18);expect(fx.discharge.state().contacts).toHaveLength(0);
    });
    it('uses the K77 descending marker for a physical parry and never books a subsequent ground front',()=>{
      const {u,runner,until,events,step,fx,impulses}=fixture('brute',4.1);
      const heard:{duration:number;descending?:number;touch?:number}[]=[];
      const steps:{side:string;at:T.Vector3}[]=[];
      events.on('enemy:windup',e=>heard.push(e));
      events.on('enemy:step',e=>steps.push(e));
      runner.deflecting=true;
      until(()=>u.mode==='windup');
      const graph=u.motion.captured!,w=graph.contact!;
      expect(heard).toHaveLength(1);
      expect(heard[0].duration).toBeCloseTo(w.active-w.wind,6);
      expect(heard[0].descending).toBeCloseTo(w.descending-w.wind,6);
      expect(heard[0].touch).toBeCloseTo(w.contact-w.wind,6);
      until(()=>u.mode==='stagger'||!runner.alive);
      expect(runner.alive).toBe(true);
      expect(u.deflected).toBe(1);
      expect(u.state().interrupted).toBe(1);
      expect(u.state().contactType).toBe('direct');
      expect(steps.length).toBeGreaterThan(0);
      expect(steps.every(s=>s.at.y===.008)).toBe(true);
      step(Math.ceil((w.recover-w.descending)/dt));
      expect(fx.counts.groundSlam).toBe(0);
      expect(fx.discharge.slams).toBe(0);
      expect(impulses.filter(p=>p.kind==='explosion')).toHaveLength(0);
      expect(runner.alive).toBe(true);
    });
  }
  for (const parry of [false,true]) {
    it('anchors the leaper heel sound to the registered wet plant '+(parry?'across a parry':'across a strike'),()=>{
      const {u,runner,until,step,events,world,fx}=fixture('leaper',5.37);
      const stamps:{at:T.Vector3;speed:number;enemyId:number;wet:number}[]=[];
      const locate=v(0,-8,0),queried=v(0,-8,0);
      let release=false;
      world.groundWetness=(x,z)=>{locate.set(x,.008,z);return .67;};
      events.on('enemy:strike',()=>{release=true;});
      // A later footstep samples the *other* pad independently. Freeze
      // the material lookup at the landing event, not at the later cut.
      events.on('enemy:land',payload=>{queried.copy(locate);stamps.push(payload);});
      runner.deflecting=parry;
      until(()=>u.resident&&u.motion.gesture.vault>.42);
      expect(stamps).toHaveLength(0);
      const graph=u.motion.captured,w=graph?.contact;
      const landsFirst=!!w&&w.land<=w.contact;
      if (landsFirst) {
        until(()=>!!stamps.length||release,100);
        expect(stamps).toHaveLength(1);
        expect(release).toBe(false);
        expect(graph!.age).toBeGreaterThanOrEqual(w!.land-1e-7);
        expect(graph!.age).toBeLessThan(w!.contact);
      }
      until(()=>parry?u.mode==='stagger':!runner.alive);
      expect(release).toBe(true);
      if (!landsFirst) {
        expect(u.motion.gesture.vault).toBeGreaterThan(0);
        expect(stamps).toHaveLength(0);
        until(()=>!!stamps.length,61);
      }
      const contact=stamps[0];
      expect(contact.enemyId).toBe(u.id);
      expect(contact.speed).toBeGreaterThan(3);
      expect(contact.speed).toBeLessThan(12);
      expect(contact.at.distanceTo(queried)).toBeLessThan(1e-6);
      expect(contact.wet).toBe(.67);
      expect(u.motion.gesture.vault).toBe(0);
      expect(u.state().groundContact.every(d=>Math.abs(d)<.135)).toBe(true);
      expect(fx.discharge.landings).toBe(1);
      expect(fx.counts.landingDust).toBe(1);
      expect(fx.counts.rainSplash).toBe(1);
      step(42);
      expect(stamps).toHaveLength(1);
      expect(contact.at.distanceTo(queried)).toBeLessThan(1e-6);
    });
  }
  it('never plays the paired heel accent onto an unrelated deck below a gap',()=>{
    const {u,until,step,events,world,fx}=fixture('leaper',5.37);
    let calls=0;
    events.on('enemy:land',()=>calls++);
    until(()=>u.resident&&u.motion.gesture.vault>.42);
    const x=u.position.x;
    world.groundHeight=(sampleX)=>Math.abs(sampleX-x)>.084?-4:0;
    step(72);
    expect(calls).toBe(0);
    expect(fx.discharge.landings).toBe(0);
  });
  it('uses physical line of sight for both the lunge and the blade sweep',()=>{
    const {d,step,runner,gate,cover}=fixture('blade',3);
    step();
    const target=()=>d.nearestInCone(runner.eye,runner.forward,8.4,.56);
    expect(target()?.id).toBe(23);
    expect(d.nearestInCone(runner.eye,v(0,0,1),8.4,.56)).toBeNull();
    expect(d.nearestInCone(runner.eye,runner.forward,2,.56)).toBeNull();
    cover.enabled=true;
    expect(target()).toBeNull();
    expect(gate('head',2)).toEqual([]);
    expect(d.state().obstructions).toBeGreaterThan(0);
    cover.enabled=false;
    expect(gate('head',2)[0]).toMatchObject({enemyId:23,killed:true,armourBroken:false});
    expect(gate('head',2)).toEqual([]);
    expect(target()).toBeNull();
  });
  for (const role of ['shield','brute'] as const) {
    it(role+' takes one strike per swing and stays open across an arena unload',()=>{
      const {d,u,gate,runner,step,logs}=fixture(role,2.1);
      step(4);
      expect(gate(role==='shield'?'shield':'armour',9)[0]).toMatchObject({armourBroken:true,killed:false});
      expect(gate('waist',9)).toEqual([]);
      expect(u.wreck.active).toBe(role==='shield'?2:1);
      runner.position.x=runner.eye.x=92;step();
      expect(d.state().resident).toBe(0);
      runner.position.x=runner.eye.x=0;step();
      expect(u.wreck.broken).not.toBe(0);
      expect(u.wreck.active).toBe(0);
      expect(gate('waist',10)[0]).toMatchObject({armourBroken:false,killed:true});
      expect(d.state()).toMatchObject({armourBroken:1,contacts:2,kills:1,coreHits:0,
        alive:0,cleared:1,lastCleared:0,finished:true});
      expect(logs.slice(-3)).toEqual(['enemy:cut','enemy:killed','encounter:clear']);
      expect(gate('head',11)).toEqual([]);
      d.respawn();step();
      expect(d.state().cleared).toBe(1);
      d.resetAll();step();
      expect(d.state()).toMatchObject({alive:1,contacts:0,armourBroken:0,cleared:0,finished:false});
    });
    it(role+' only allows a direct rear core intersection to skip the armour stage',()=>{
      const {d,gate,step}=fixture(role,2.1);step(3);
      expect(gate('core',8,true)[0]).toMatchObject({part:'core',killed:true,armourBroken:false});
      expect(d.state().coreHits).toBe(1);
      d.resetAll();step(3);
      expect(gate('core',9,false)[0]).toMatchObject({killed:false,armourBroken:true});
      expect(d.state().coreHits).toBe(0);
    });
  }
  it('a live guard redirects a pulse into the firing rig and clears the last encounter once',()=>{
    const {runner,d,step,logs,until}=fixture('gunner',8);
    step();until(()=>d.flights.active>0);
    runner.deflecting=true;
    until(()=>d.state().cleared>0);
    expect(d.state().projectiles).toMatchObject({parries:1,returned:1,active:0,fired:1,fatal:0});
    expect(logs.filter(s=>s==='player:deflect')).toHaveLength(1);
    expect(logs.filter(s=>s==='encounter:clear')).toHaveLength(1);
    expect(d.state().lastCut?.event.attack).toBe('return');
    expect(runner.alive).toBe(true);
  });
});
