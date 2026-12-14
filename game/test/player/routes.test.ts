import {afterAll,beforeAll,describe,expect,it} from 'vitest';
import {readFileSync} from 'node:fs';
import R from '@dimforge/rapier3d-compat';
import {Actions,Rng} from 'kiln-engine';
import {actions} from '../../src/input';
import {Controls} from '../../src/player/controls';
import {point} from '../../src/player/math';
import {Pilot} from '../../src/player/pilot';
import {Guidance} from '../../src/ui/navigation';
import {Lens} from '../../src/viewmodel/optics';
import {CityPhysics} from '../../src/world/collision';
import {makeDistrict} from '../../src/world/district';
import {testAtlas} from './atlas';

/** Rehearse the capture cards against the actual route, not a flat floor.
 * This layer tests the deterministic input -> body -> hands -> optics
 * path. The Kiln shot list additionally loads enemy rigs, GPU and post.
 * A failed production shot cannot be waived on the basis of this test. */
type Press={at:number;action:string;value:number;hold:number};
type Call=[string,...Array<number|boolean>];
type Shot={name:string;calls:Call[];script:Press[];advance:number};
type Reel={name:string;frames:number;fps:number;calls:Call[];script:Press[]};
type List={query:string;shots:Shot[];clips:Reel[]};
function read(name:string):List {
  return JSON.parse(readFileSync('shots/player-'+name+'.json','utf8')) as List;
}
const list=read('routes');
const earlier=read('district');
const dt=1/120;
let world:CityPhysics,pilot:Pilot;
const route=list.shots[0];
const bank=list.shots[1];
const driver=new Actions(actions);
const input=new Controls();
const arrivals:number[]=[];

function rehearse(shot:Shot,cleared=false) {
  const cmd=shot.calls.find(row=>row[0]==='player.place');
  if (!cmd) throw new Error('Missing seat for '+shot.name);
  const [x,y,z,yaw,pitch,vx,vy,vz]=cmd.slice(1).map(Number);
  pilot.restart();
  world.reset();
  if (cleared) {
    // Isolated lens control only: the city really has to cycle the leaf.
    // The release test below uses an untouched, locked district and the
    // browser progression test must defeat all 69 actors for real.
    expect(world.gates.start(0)).toBe(true);
    expect(world.gates.clear(0)).toBe(true);
    for (let n=0;n<132;n++) world.step(dt);
    expect(world.gates.status(0)).toMatchObject({state:'open',colliderEnabled:false});
  }
  driver.stopScript();
  driver.update(0);
  driver.endStep();
  driver.play(shot.script);
  input.clear();
  const guide=new Guidance(world.plan);
  const lens=new Lens();
  const modes=new Set<string>();
  const clips=new Set<string>();
  arrivals.length=0;
  pilot.place(point(x,y,z),yaw,pitch,point(vx,vy,vz));
  const ticks=Math.round(shot.advance/(1000*dt));
  for (let n=0;n<ticks;n++) {
    driver.update(dt);
    input.forward=driver.value('forward');
    input.strafe=driver.value('strafe');
    input.jumpPressed=driver.stepPressed('jump');
    world.step(dt);
    pilot.step(dt,input);
    guide.update(pilot);
    lens.solve(pilot,1,69,1);
    modes.add(pilot.state);
    clips.add(pilot.deck.name);
    driver.endStep();
    driver.endFrame();
  }
  return {ticks,guide,lens,modes,clips};
}

describe('Deterministic camera handoffs',()=>{
  beforeAll(async()=>{
    await R.init();
    const seed=new URLSearchParams(list.query).get('seed');
    const rng=new Rng(seed??'');
    world=new CityPhysics(makeDistrict(rng.fork('world').seed),R,dt);
    const services={world,player:null,vfx:null,enemies:null};
    pilot=new Pilot(world,services,testAtlas(),(name,payload)=>{
      if (name==='player:state'&&'to' in payload&&payload.to==='surf')
        arrivals.push(pilot.movement.bankSide);
    },()=>rng.next());
  },45_000);
  afterAll(()=>{pilot?.dispose();world?.dispose();});

  it('retains both the original wall timing and the frame indexing convention',()=>{
    expect(list.query).toBe(earlier.query);
    const film=earlier.clips.find(r=>r.name==='wall-left')!;
    expect(list.clips[0]).toEqual(film);
    expect(route.calls).toEqual(film.calls);
    expect(route.script).toEqual(film.script);
    // Preserve the original animation and landing frame after trimming
    // 20 frames of approach that now begin behind a locked interlock.
    expect(film.frames+20).toBe(87);
    expect(route.advance).toBe((77+1-20)*1000/film.fps);
    const roll=list.clips.find(r=>r.name==='bank-046')!;
    expect(bank.script).toEqual(roll.script);
    expect(bank.calls.slice(-2)).toEqual(roll.calls);
    expect(bank.advance).toBe((71+1)*1000/roll.fps);
  });

  it('blocks the original approach until the leaf lifts and retains its approved tick-312 pose',()=>{
    const old:Shot={...route,advance:2600,
      calls:[['player.place',-1.455,0,-65,0,-.089,0,0,-15]],
      script:[{at:0,action:'forward',value:1,hold:2.65},
        {at:.75,action:'jump',value:1,hold:.09},{at:1.58,action:'jump',value:1,hold:.09}]};
    const locked=rehearse(old);
    expect(locked.modes.has('wallrun')).toBe(false);
    expect(pilot.position.z).toBeGreaterThan(world.gates.status(0)!.centre.z);
    const {ticks,lens,modes}=rehearse(old,true);
    expect(ticks).toBe(312);
    expect(modes.has('wallrun')).toBe(true);
    expect(pilot.position.x).toBeCloseTo(5.36266,3);
    expect(pilot.position.z).toBeCloseTo(-103.94184,3);
    expect(pilot.deck.name).toBe('landHard');
    expect(pilot.deck.time).toBeCloseTo(23/120,7);
    expect(lens.pitch).toBeCloseTo(-.08247,4);
    expect(lens.roll).toBeCloseTo(-.024966,4);
    expect(lens.aperture).toBeCloseTo(72.51924,4);
  });

  it('hits the same body and finger-clock sample with only the shorter camera spring lead-in',()=>{
    const {ticks,lens,guide,modes,clips}=rehearse(route);
    expect(ticks+80).toBe(312);
    expect(world.gates.status(0)).toMatchObject({state:'locked',colliderEnabled:true});
    expect([...modes]).toContain('wallrun');
    expect([...clips]).toContain('wallL');
    expect(pilot.movement.report().kicks).toBe(1);
    expect(pilot.position.x).toBeCloseTo(5.36266,3);
    expect(pilot.position.y).toBeCloseTo(.90291,3);
    expect(pilot.position.z).toBeCloseTo(-103.94184,3);
    expect(pilot.deaths).toBe(0);
    expect(pilot.deck.name).toBe('landHard');
    expect(pilot.deck.time).toBeCloseTo(23/120,7);
    expect(lens.yaw).toBeCloseTo(0,7);
    expect(lens.pitch).toBeCloseTo(-.08260251635,7);
    expect(lens.roll).toBeCloseTo(-.02523690057,7);
    expect(lens.aperture).toBeCloseTo(72.51922421,6);
    expect(guide.section.id).toBe(4);
  });

  it('crosses both banks and pans the very first contact before its synchronous cue',()=>{
    const {ticks,guide,clips}=rehearse(bank);
    expect(ticks).toBe(288);
    expect(guide.section.id).toBe(46);
    expect(pilot.state).toBe('surf');
    expect(pilot.deck.name).toBe('surfR');
    expect(pilot.speed).toBeGreaterThan(18);
    expect(pilot.movement.report().surf.time).toBeGreaterThan(.35);
    expect([...clips]).toContain('surfL');
    expect(arrivals).toEqual([1,-1,1]);
    expect(pilot.deaths).toBe(0);
  });
});
