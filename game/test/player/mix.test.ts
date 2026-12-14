import {afterAll,beforeAll,beforeEach,describe,expect,it,vi} from 'vitest';
import R from '@dimforge/rapier3d-compat';
import {Emitter,Rng,Scope} from 'kiln-engine';
import {DistrictMix} from '../../src/audio/district';
import {lockHigh,lockRoot,sightHz} from '../../src/audio/impulses';
import {LOCK_ON} from '../../src/combat/front';
import {settings} from '../../src/input';
import {Controls} from '../../src/player/controls';
import {point} from '../../src/player/math';
import {Pilot} from '../../src/player/pilot';
import {listenForFront} from '../../src/player/warning';
import type {GameEvents,GameServices} from '../../src/shared/contracts';
import type {Context} from '../../src/viewmodel/render';
import {CityPhysics} from '../../src/world/collision';
import {makeDistrict} from '../../src/world/district';
import {testAtlas} from './atlas';

/** Listener-boundary tests, not audio playback claims. The event inputs
 * are deliberately chosen here. The separate arena rehearsal proves
 * the director's timing; the native browser records the audio graph.
 * Keep the real bank, event emitter, pilot clock and collision world.
 * The only DOM surfaces needed by a locked graph are event targets. */
describe('District mix / attack, contact and exit event boundaries',()=>{
  const dt=1/120;
  const scope=new Scope('district mix');
  const events=new Emitter<GameEvents>();
  const input=new Controls();
  const at=point(.8,0,-2.21);
  const far=point(0,0,-88);
  const dir=point(0,0,1);
  let city:CityPhysics;
  let pilot:Pilot;
  let mix:DistrictMix;
  let initial:Record<string,number>;
  const tick=(n:number)=>{
    for(let i=0;i<n;i++) {
      city.step(dt);
      pilot.step(dt,input);
      mix.fixed(dt);
      input.clearEdges();
    }
  };
  const count=(cue:string)=>mix.state().counts[cue]-initial[cue];
  beforeAll(async()=>{
    await R.init();
    const rng=new Rng('sluice');
    city=new CityPhysics(makeDistrict(rng.fork('world').seed),R,dt);
    const services:GameServices={world:city,player:null,enemies:null,vfx:null};
    const context={
      scope,events,rng,flags:{mute:true},
      settings:{get:(k:keyof typeof settings)=>settings[k].default,onChange:()=>()=>{}},
      screens:{onChange:()=>()=>{}},
    } as unknown as Context;
    pilot=new Pilot(city,services,testAtlas(),(name,payload)=>events.emit(name,payload),()=>rng.next());
    services.player=pilot;
    listenForFront(context,pilot.floorWarning,()=>pilot.seconds);
    // Scope the unlock targets to installation. Rapier must continue
    // using the native Node clock, not a synthetic browser environment.
    vi.stubGlobal('window',new EventTarget());
    vi.stubGlobal('document',new EventTarget());
    try {mix=new DistrictMix(context,pilot);}
    finally {vi.unstubAllGlobals();}
  },45_000);
  afterAll(()=>{
    scope.dispose();
    pilot?.dispose();
    city?.dispose();
    vi.unstubAllGlobals();
  });
  beforeEach(()=>{
    input.clear();
    city.reset();
    pilot.restart();
    pilot.floorWarning.cancel();
    mix.reset();
    initial=mix.state().counts;
  });

  it('does not predict a heel from a leap release and resolves wet and dry soles separately',()=>{
    events.emit('enemy:strike',{enemyId:9,kind:'leap',at,dir});
    expect(count('actor/release')).toBe(1);
    tick(15);
    expect(count('impact')).toBe(0);
    expect(mix.state().mix.landings).toBe(0);
    events.emit('enemy:land',{enemyId:9,at,speed:8.4,wet:.96});
    expect(count('impact')).toBe(1);
    expect(count('sole/wet')).toBe(1);
    expect(count('sole/metal')).toBe(1);
    events.emit('enemy:land',{enemyId:10,at,speed:2.8,wet:0});
    expect(count('impact')).toBe(2);
    expect(count('sole/wet')).toBe(1);
    expect(count('sole/metal')).toBe(2);
    events.emit('enemy:land',{enemyId:11,at:far,speed:13,wet:1});
    expect(mix.state().mix.landings).toBe(2);
    expect(mix.state().mix.footfalls).toBe(0);
    expect(mix.state().voiced).toBe(0);
  });

  it('aligns one downward pass to arm interception, with separate wave and ground signals',()=>{
    events.emit('enemy:windup',{enemyId:24,kind:'slam',duration:.912,at});
    expect(count('warning/wave')).toBe(1);
    expect(count('warning/guard')).toBe(0);
    expect(count('load')).toBe(1);
    tick(108);
    expect(count('whoosh')).toBe(0);
    tick(1);
    expect(count('warning/guard')).toBe(1);
    expect(count('whoosh')).toBe(1);
    expect((pilot.floorWarning.direct-pilot.seconds)*120).toBeCloseTo(20,7);
    tick(33);
    expect(mix.state().mix.armPasses).toBe(1);
    expect(count('impact')).toBe(0);
    events.emit('enemy:strike',{enemyId:24,kind:'slam',at,dir});
    expect(count('actor/release')).toBe(1);
    expect(count('impact')).toBe(1);
    expect(count('warning/guard')).toBe(1);
    expect(count('whoosh')).toBe(1);
  });

  it('cancels the late arm pass when interrupted and keeps ordinary guards distinct',()=>{
    events.emit('enemy:windup',{enemyId:24,kind:'slam',duration:.912,at});
    tick(44);
    pilot.floorWarning.cancel(24);
    tick(121);
    expect(mix.state().mix.armPasses).toBe(0);
    for (const kind of ['bullet','laser','slash','leap','rush'] as const) {
      events.emit('enemy:windup',{enemyId:8,kind,duration:.437,at});
    }
    expect(count('warning/guard')).toBe(5);
    expect(count('warning/wave')).toBe(1);
    expect(count('scan')).toBe(2);
    expect(count('load')).toBe(4);
  });

  function shed(enemyId:number):void {
    events.emit('enemy:cut',{enemyId,armourBroken:true,part:'armour',killed:false,
      event:{swingId:33,attack:'slashL',point:at,planeNormal:point(1,0,0),edgeDir:dir,speed:26,from:dir}});
  }
  it('drops both the floor mark and pending audio on an interrupted wind before any crest',()=>{
    events.emit('enemy:windup',{enemyId:24,kind:'slam',duration:.912,at});
    events.emit('enemy:windup',{enemyId:45,kind:'laser',duration:LOCK_ON.warn,at});
    tick(48);
    shed(13);
    expect(pilot.floorWarning.visible(pilot.seconds)).toBe(true);
    expect(mix.state().mix.falls).toEqual({pending:1,interrupted:0});
    shed(24);
    expect(pilot.floorWarning.visible(pilot.seconds)).toBe(false);
    expect(mix.state().mix.falls).toEqual({pending:0,interrupted:1});
    expect(mix.state().mix.sight.live).toBe(1);
    tick(132);
    expect(count('warning/wave')).toBe(1);
    expect(count('warning/guard')).toBe(1); // The laser, not an approaching arm.
    expect(count('panel')).toBe(2);
    expect(count('whoosh')).toBe(0);
    expect(count('impact')).toBe(0);
  });
  it('retires a late warning once, without claiming a release or cancelling another actor',()=>{
    events.emit('enemy:windup',{enemyId:24,kind:'slam',duration:.912,at});
    tick(109);
    expect(count('whoosh')).toBe(1);
    expect(pilot.floorWarning.intercept(pilot.seconds)).toBe(true);
    events.emit('player:deflect',{enemyId:16,point:at});
    expect(mix.state().mix.falls.pending).toBe(1);
    shed(24);
    expect(pilot.floorWarning.intercept(pilot.seconds)).toBe(false);
    expect(mix.state().mix.falls).toEqual({pending:0,interrupted:1});
    tick(86);
    expect(mix.state().mix.strikes).toBe(0);
    expect(count('warning/guard')).toBe(1);
  });
  it('ends approach ownership on actual touchdown while the visible wave remains evasion-only',()=>{
    events.emit('enemy:windup',{enemyId:24,kind:'slam',duration:.912,at});
    tick(142);
    events.emit('enemy:strike',{enemyId:24,kind:'slam',at,dir});
    expect(mix.state().mix.falls).toEqual({pending:0,interrupted:0});
    expect(count('impact')).toBe(1);
    tick(7);
    const phase=pilot.floorWarning.state(pilot.seconds);
    expect(phase).toMatchObject({visible:true,intercept:false,actor:24});
    expect(pilot.floorWarning.ring(pilot.seconds)).toBe(false);
    expect(count('warning/guard')).toBe(1);
  });

  it('suppresses a duplicate seat notice without suppressing the next gate or retry',()=>{
    const phase=(encounter:number,state:GameEvents['world:gate']['state'])=>
      events.emit('world:gate',{encounter,state,at});
    phase(1,'locked');
    phase(1,'locked');
    tick(1);
    phase(1,'locked');
    expect(count('exit/stop')).toBe(1);
    tick(35);
    phase(1,'locked');
    phase(1,'opening');
    phase(1,'open');
    phase(2,'locked');
    expect(count('exit/raise')).toBe(1);
    expect(count('exit/stop')).toBe(4);
    expect(mix.state().mix).toMatchObject({locks:3,lifts:1,exits:1});
    mix.reset();
    phase(2,'locked');
    expect(count('exit/stop')).toBe(5);
    expect(mix.state().mix).toMatchObject({locks:1,lifts:0,exits:0});
  });

  it('routes a pass, a surface strike and a direct hit to three distinct cues',()=>{
    events.emit('enemy:nearMiss',{enemyId:6,kind:'bullet',at,dir,distance:.132});
    expect(count('warning/pass')).toBe(1);
    expect(mix.state().mix.pan).toBeGreaterThan(0);
    events.emit('enemy:impact',{enemyId:6,kind:'bullet',at,normal:dir,material:'concrete',wet:.64});
    expect(count('surface/contact')).toBe(1);
    expect(count('sole/stone')).toBe(1);
    expect(count('sole/wet')).toBe(1);
    expect(count('visor/strike')).toBe(0);
    events.emit('enemy:hit',{enemyId:6,kind:'laser',intent:'laser',at,dir,damage:1});
    expect(count('visor/strike')).toBe(1);
    expect(mix.state().mix).toMatchObject({nearMisses:1,impacts:1,incoming:1});
    // The real AudioEngine defers buffer upload until an unlock gesture.
    // A test-only EventTarget is not an AudioContext. Native browser
    // acceptance checks that this exact bank then becomes 56/0.
    expect(mix.state()).toMatchObject({state:'locked',sounds:0,pendingDecode:56});
  });
  it('follows the actual arm and ground markers, not the fallback duration on a new clip',()=>{
    events.emit('enemy:windup',{enemyId:24,kind:'slam',duration:.903,descending:1.105,touch:1.374,at});
    expect(pilot.floorWarning.direct*120).toBeCloseTo(133);
    expect(pilot.floorWarning.ground*120).toBeCloseTo(165);
    tick(112);
    expect(count('warning/guard')).toBe(0);
    tick(1);
    expect(count('warning/guard')).toBe(1);
    expect(count('whoosh')).toBe(1);
  });
  it('limits a crowd by size independently, preserving the heavy rear plant and water layer',()=>{
    const rear=point(pilot.eye.x-pilot.forward.x*5,0,pilot.eye.z-pilot.forward.z*5);
    const plant=(id:number,size:'small'|'big',wet:number,position=rear)=>
      events.emit('enemy:step',{at:position,enemyId:id,side:id%2?'L':'R',size,speed:4,wet});
    for (const id of [0,1,2,3]) plant(id,'small',0);
    plant(4,'big',.697);
    plant(5,'big',1,far);
    expect(mix.state().mix.plants).toEqual({light:1,heavy:1,rear:1,sprays:1,skipped:4});
    expect(count('plant/light')).toBe(1);
    expect(count('plant/heavy')).toBe(1);
    expect(count('plant/spray')).toBe(1);
    expect(count('sole/wet')).toBe(0);
    tick(20);
    plant(4,'big',0);
    expect(count('plant/heavy')).toBe(2);
    expect(count('plant/spray')).toBe(1);
    tick(20);
    events.emit('enemy:land',{enemyId:4,at,speed:6,wet:.49});
    plant(4,'big',.77);
    expect(count('plant/heavy')).toBe(2);
    expect(count('plant/spray')).toBe(1);
  });
  it('tracks each K-58 sight to the exact aim commit, holds its upper note and stops on veto',()=>{
    events.emit('enemy:windup',{enemyId:41,kind:'laser',duration:LOCK_ON.warn,at});
    expect(count('warning/lock')).toBe(1);
    let previous=lockRoot;
    const commit=Math.ceil((LOCK_ON.warn-LOCK_ON.lock)*120);
    const fire=Math.ceil(LOCK_ON.warn*120);
    expect([commit,fire]).toEqual([97,148]);
    for (let n=1;n<fire;n++) {
      tick(1);
      const voice=mix.state().mix.sight;
      expect(voice.live).toBe(1);
      expect(voice.hz[0]).toBeCloseTo(sightHz(n/120),8);
      if (n<commit) expect(voice.hz[0]).toBeGreaterThan(previous);
      else expect(voice.hz[0]).toBe(lockHigh);
      previous=voice.hz[0];
    }
    tick(1);
    expect(mix.state().mix.sight).toMatchObject({live:0,starts:1,commits:1,stops:1,peak:lockHigh});
    expect(count('flux')).toBe(0);
  });
  it('releases only the actor that fired or fell, and silences the rest on retry',()=>{
    for (const enemyId of [41,42,43]) {
      events.emit('enemy:windup',{enemyId,kind:'laser',duration:LOCK_ON.warn,at});
      tick(8);
    }
    expect(mix.state().mix.sight.live).toBe(3);
    events.emit('enemy:killed',{enemyId:42,at,size:'small'});
    expect(mix.state().mix.sight.live).toBe(2);
    events.emit('enemy:fire',{enemyId:41,kind:'laser',from:at,dir});
    expect(count('flux')).toBe(1);
    expect(mix.state().mix.sight.live).toBe(1);
    events.emit('player:respawn',{checkpoint:0});
    expect(mix.state().mix.sight).toMatchObject({live:0,starts:3,stops:3});
  });
  it('cannot retain a warning after a disappearing actor, arena clear, runner death or full reset',()=>{
    const start=()=>events.emit('enemy:windup',{enemyId:41,kind:'laser',duration:LOCK_ON.warn,at});
    const actor={alive:true,alert:true,id:41,size:'small' as const,position:at,archetype:'sniper'};
    const peers=[actor];
    pilot.services.enemies={list:()=>peers} as unknown as GameServices['enemies'];
    try {
      start();
      tick(4);
      expect(mix.state().mix.sight.live).toBe(1);
      peers.length=0;
      tick(1);
      expect(mix.state().mix.sight.live).toBe(0);
      peers.push({...actor,id:42});
      start();
      tick(1);
      expect(mix.state().mix.sight.live).toBe(0);
      peers[0]=actor;
      start();
      events.emit('encounter:clear',{encounter:9});
      expect(mix.state().mix.sight.live).toBe(0);
      start();
      events.emit('player:death',{at,cause:'melee'});
      expect(mix.state().mix.sight).toMatchObject({starts:4,stops:4,live:0});
      start();
      mix.reset();
      expect(mix.state().mix.sight).toMatchObject({starts:0,stops:0,live:0,commits:0,peak:0});
    } finally {pilot.services.enemies=null;}
  });
});
