import {beforeAll,describe,expect,it} from 'vitest';
import {readFileSync} from 'node:fs';
import {Emitter,Rng} from 'kiln-engine';
import {Scene,PerspectiveCamera,BufferGeometry} from 'three/webgpu';
import R from '@dimforge/rapier3d-compat';
import {FirstPlaza,firstPlazaDeadline,firstPlazaStatus,EntryProgress} from '../../src/ui/entry';
import {services} from '../../src/shared/contracts';
import {CityPhysics} from '../../src/world/collision';
import {makeDistrict} from '../../src/world/district';
import {Foundry,validate,type Blueprint,type Role,type Stage} from '../../src/enemies/data';
import {MotionBank} from '../../src/enemies/capture';
import {Director} from '../../src/enemies/director';
import {awaitingMaster} from '../../src/perf/workshop';
import {Effects} from '../../src/vfx';
import {ScreenSignal} from '../../src/post/signal';
import {Controls} from '../../src/player/controls';
import {Pilot} from '../../src/player/pilot';
import {testAtlas} from './atlas';

const post=(id:number,combatReady:boolean,visibleReady=true)=>({id,combatReady,visibleReady});
const room=(a:boolean,b:boolean,ready=false)=>({id:0,ready,spawns:[post(0,a),post(1,b)]});

describe('First plaza readiness while the simulation is paused',()=>{
  it('rejects missing, other, malformed, duplicate, and empty replies before the deadline',()=>{
    const gate=new FirstPlaza();
    const bad=[null,0,undefined,{},[],{...room(true,true,true),id:1},
      {id:0,ready:true,spawns:[]},{id:0,ready:true,spawns:'bad'},
      {id:0,spawns:[post(1,true),post(1,true)]},{id:0,spawns:[null]},
      {id:0,spawns:[post(.5,true)]}];
    for (const item of bad) {
      expect(firstPlazaStatus(item)).toEqual({armed:0,total:0,resident:false});
      expect(gate.sample(item,true,5)).toEqual({reason:'waiting',enabled:false,armed:0,total:0});
    }
    expect(gate.sample({id:0,spawns:[post(1,true,false),post(2,true)]},true,6))
      .toEqual({reason:'waiting',enabled:false,armed:1,total:2});
  });
  it('tracks individual posts, accepts the last ready one and does not undo an unlock',()=>{
    const gate=new FirstPlaza();
    const same=gate.sample(room(false,false),false,15);
    expect(gate.sample(room(false,false),true,150)).toBe(same);
    const two={id:0,spawns:[post(1,true),post(2,true),post(3,false)]};
    expect(gate.sample(two,true,170)).toEqual({reason:'waiting',enabled:false,armed:2,total:3});
    two.spawns[2].combatReady=true;
    const staged=gate.sample(two,true,182);
    expect(staged).toEqual({reason:'staged',enabled:true,armed:3,total:3});
    expect(gate.sample(null,true,183)).toBe(staged);
    expect(gate.sample(room(false,false),false,0)).toBe(staged);
  });
  it('does not impose a title delay on a resident campaign, replay or manual shot',()=>{
    const gate=new FirstPlaza();
    expect(gate.sample(room(true,true,true),false,0))
      .toEqual({reason:'resident',enabled:true,armed:2,total:2});
  });
  it('starts the deadline at the interactive title, not boot, and favours readiness on a tie',()=>{
    const gate=new FirstPlaza(),tie=new FirstPlaza();
    expect(firstPlazaDeadline).toBe(45000);
    for(const latch of [gate,tie]) {
      expect(latch.sample(null,false,0).enabled).toBe(false);
      expect(latch.sample(null,false,109000).enabled).toBe(false);
      expect(latch.sample(null,true,NaN).enabled).toBe(false);
      expect(latch.sample(null,true,110000).enabled).toBe(false);
      expect(latch.sample(room(true,false),true,154999.99).enabled).toBe(false);
      expect(latch.sample(room(true,false),true,Infinity).enabled).toBe(false);
    }
    expect(tie.sample(room(true,true),true,155000).reason).toBe('staged');
    const limit=gate.sample(room(true,false),true,155000);
    expect(limit).toEqual({reason:'timeout',enabled:true,armed:1,total:2});
    expect(gate.sample(room(true,true,true),true,155001)).toBe(limit);
  });
});

function panel(label:string|null) {
  let at=0,reads=0,answer:unknown=room(false,false),clicks=0;
  const document={activeElement:null as unknown};
  const make=(id:string,textContent:string)=>{
    const attrs=new Map<string,string>();
    return {id,ownerDocument:document,disabled:false,textContent,
      setAttribute:(key:string,value:string)=>attrs.set(key,value),
      getAttribute:(key:string)=>attrs.get(key)??null,
      removeAttribute:(key:string)=>attrs.delete(key),
      focus(){document.activeElement=this;},
      click(){if(id==='start'&&!this.disabled)clicks++;},
    };
  };
  const start=make('start','Start'),brief=make('entry-progress','Reach the platform.');
  if(label)start.setAttribute('aria-describedby',label);
  const view=new EntryProgress({start:start as unknown as HTMLButtonElement,
    brief:brief as unknown as HTMLElement},()=>{reads++;return answer;},()=>at);
  const open=()=>{
    view.update(false,false);
    view.focusOnReveal();
    view.update(true,true);
  };
  const draw=(ms:number,value:unknown,active=true)=>{
    answer=value;at=ms;view.update(true,active);
  };
  return {start,brief,document,view,open,draw,counts:()=>({clicks,reads})};
}

describe('Title focus and controls',()=>{
  for (const label of [null,'gpu-adapter-note']) {
    it('restores the original text and '+(label?'the GPU note':'no extra description'),()=>{
      const {start,brief,document,view,open,draw,counts}=panel(label);
      open();
      expect(document.activeElement).toBe(brief);
      expect(start.disabled).toBe(true);
      expect(start.getAttribute('aria-busy')).toBe('true');
      expect(start.getAttribute('aria-describedby')).toBe([label,brief.id].filter(Boolean).join(' '));
      expect(brief.textContent).toContain('0 of 2');
      start.click();brief.click();
      draw(360,room(false,true));
      expect(brief.textContent).toContain('1 of 2');
      expect(view.canStart).toBe(false);
      start.click();
      draw(770,room(true,true));
      expect(view.canStart).toBe(true);
      expect(document.activeElement).toBe(start);
      expect(brief.textContent).toBe('Reach the platform.');
      expect(brief.getAttribute('data-preparing')).toBeNull();
      expect(start.getAttribute('aria-busy')).toBeNull();
      expect(start.getAttribute('aria-describedby')).toBe(label);
      expect(counts().clicks).toBe(0);
      const reads=counts().reads;
      draw(93000,null);
      expect(counts()).toEqual({clicks:0,reads});
      start.click();
      expect(counts().clicks).toBe(1);
    });
  }
  it('never steals focus from preferences when an upload completes behind that panel',()=>{
    const {view,open,document,draw}=panel('gpu-adapter-note');
    open();
    const quality={id:'kiln-set-quality'};
    document.activeElement=quality;
    draw(13000,room(true,true),false);
    expect(view.canStart).toBe(true);
    view.focusOnReveal();
    expect(document.activeElement).toBe(quality);
  });
  it('preserves a note and exposes the timeout instead of claiming a complete download',()=>{
    const {start,brief,view,open,draw}=panel('gpu-adapter-note');
    open();
    draw(44999,undefined);
    expect(start.disabled).toBe(true);
    draw(45000,undefined);
    expect(view.canStart).toBe(true);
    expect(brief.textContent).toContain('still loading');
    expect(start.getAttribute('aria-describedby')).toBe('gpu-adapter-note entry-progress');
    expect(start.getAttribute('aria-busy')).toBeNull();
  });
});

/** No renderer, pictures, damage or timings inferred here. The two
 * preview roles use the production shell object with no render buffers.
 * The test publishes only the same readiness bits as the loader. Run
 * the real actors, collision scene, input, Pilot and admission order all
 * the way to the first trigger. A read of an unbound fracture table
 * during that trip throws from the production awaitingMaster getter. */
describe('Start to fixed-tick handoff',()=>{
  beforeAll(async()=>{await R.init();});
  it('admits on the first tick, before physical arrival, with no held tick at the trigger',()=>{
    const dt=1/120;
    const entropy=new Rng('sluice');
    const city=new CityPhysics(makeDistrict(entropy.fork('world').seed),R,dt);
    const foundry=new Foundry();
    const load=(role:Role)=>{
      const root='public/assets/enemies/'+role;
      const spec=JSON.parse(readFileSync(root+'.json','utf8')) as Blueprint;
      const motion=new MotionBank(spec,JSON.parse(readFileSync(root+'.motion.json','utf8')),
        readFileSync(root+'.motion.bin'));
      const kit=awaitingMaster(spec,validate(spec,role),motion,new BufferGeometry(),new BufferGeometry());
      foundry.roster.set(role,kit);
      return kit;
    };
    const blade=load('blade'),gunner=load('gunner');
    const stage={scene:new Scene(),camera:new PerspectiveCamera(69,16/9,.04,140)} as Stage;
    const events=new Emitter<Record<string,any>>();
    const fx=new Effects(city,new ScreenSignal(),stage,entropy.fork('vfx'));
    const rng=entropy.fork('player/inspection');
    services.world=city;
    services.vfx=fx;
    const pilot=services.player=new Pilot(city,services,testAtlas(),(name,data)=>events.emit(name,data),()=>rng.next());
    const d=services.enemies=new Director({events},city,fx,foundry,stage,'ultra',false);
    const controls=new Controls();
    const title=new FirstPlaza();
    const sample=(time:number)=>title.sample(d.describe(0),true,time);
    try {
      expect(sample(0)).toEqual({enabled:false,reason:'waiting',armed:0,total:2});
      blade.readyMask=15;blade.combatReady=true;
      expect(sample(9)).toEqual({enabled:false,reason:'waiting',armed:1,total:2});
      gunner.readyMask=15;gunner.combatReady=true;
      expect(sample(23)).toEqual({enabled:true,reason:'staged',armed:2,total:2});
      expect(d.describe(0)).toMatchObject({ready:false,held:false,started:false});
      expect(d.time).toBe(0);
      pilot.restart();
      const {triggerMin,triggerMax}=city.encounters.find(e=>e.id===0)!;
      const inside=()=>(['x','y','z'] as const).every(k=>
        pilot.position[k]>=triggerMin[k]&&pilot.position[k]<=triggerMax[k]);
      expect(inside()).toBe(false);
      const tick=()=>{
        city.step(dt);pilot.step(dt,controls);fx.step(dt,pilot);d.tick(dt,pilot);
        fx.signal.advance(dt);controls.clearEdges();
      };
      controls.forward=1;
      tick();
      expect(inside()).toBe(false);
      expect(d.describe(0)).toMatchObject({ready:true,held:false,started:false});
      expect(d.state().streaming).toMatchObject({admissions:1,held:-1,currentWait:0,totalWait:0});
      let jumped=false;
      while(!inside()&&d.time<9) {
        if (!jumped&&pilot.position.z<=-32.03) {
          controls.jumpPressed=true;jumped=true;
        }
        tick();
      }
      expect(inside()).toBe(true);
      expect(pilot.deaths).toBe(0);
      expect(d.state()).toMatchObject({encounter:0,starts:1,active:2,
        streaming:{held:-1,totalWait:0,currentWait:0}});
    } finally {
      d.dispose();pilot.dispose();fx.dispose();foundry.dispose();city.dispose();
      services.enemies=services.player=services.world=services.vfx=null;
    }
  },45000);
});
