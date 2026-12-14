import {REVISION} from 'three/webgpu';
import {services} from '../shared/contracts';
import {Fracture} from '../combat/fracture';
import {Sections} from '../combat/section';
import {Articulation} from '../enemies/motion';
import {observeLoad} from './load';
import {residency} from './residency';
import {diagnosticScene} from './heldScene';
import {installTransport} from './transport';
import {observeGpu} from './gpu';
import {observePhases} from './cpuPhases';
import {watchChanges} from './continuity';
import {itinerary,drive} from './route';
import {patch,now,count,round,fresh,undoAll,type Sample,type Undo,type AnyRecord} from './marks';

const signals=['player:state','player:jump','player:dash','player:land','player:death',
  'player:respawn','player:attack','player:deflect','player:checkpoint',
  'enemy:alert','enemy:cut','enemy:killed','enemy:fire','enemy:windup','enemy:nearMiss',
  'enemy:hit','enemy:strike','enemy:impact','enemy:land','encounter:start','encounter:clear','world:break','world:gate'];

type Spec={trace:boolean;phases?:boolean;legs?:string[];zones?:boolean;repeat?:number};

/** This is the same game/index.html and src/main.ts the player receives:
 * only the separate profiling Vite configuration wraps its createGame.
 * No extra scenes, no camera substitution, no second RAF producer. */
export async function observeGame(create:Function,config:AnyRecord) {
  const held=diagnosticScene();
  const render=config.render,ready=config.onReady;
  const modules:AnyRecord[]=config.modules;
  let loader:ReturnType<typeof observeLoad>,report:any,view:AnyRecord,ctx:AnyRecord;
  let flight:ReturnType<typeof drive>|null=null;
  let f:Sample|null=null;
  let lens:ReturnType<typeof observeGpu>|null=null;
  const active:Sample[]=[];
  let startFrame=0,stamp=0,raw=0,trace=false;
  let onFinish:(()=>void)|null=null;
  let onFailure:((failure:Error)=>void)|null=null;
  const hooks:Undo[]=[];
  const gameEvents:AnyRecord[]=[];
  function mark(object:any,method:string,name:string) {
    patch(object,method,old=>function(this:any,...args:any[]) {
      const t=now(),val=old.apply(this,args);
      if (f) count(f.cpu,name,now()-t);
      return val;
    },hooks);
  }
  config.render=async (c:AnyRecord)=>{
    ctx=c;
    // Observe the logical, not compressed, bytes. The scope unwinder may
    // tear down the observer at title; it must never tear down transport.
    installTransport(c as Parameters<typeof installTransport>[0]);
    loader=observeLoad(ctx);
    ctx.scope.add(loader.dispose,'profiler boot hooks');
    // Capture the native timestamp outside the producer's two-in-flight
    // relay. Skipped callbacks do not count as frames; their elapsed time
    // remains part of the *next* displayed game's interval.
    const undo:Undo[]=[];
    patch(ctx.loop.host,'requestFrame',old=>function(this:any,cb:Function) {
      return old.call(this,(ms:number)=>{
        stamp=ms;
        if (flight) raw++;
        if (onFailure&&ctx.loop.failed) {
          const {phase,error}=ctx.loop.failed;
          const reject=onFailure;
          onFailure=onFinish=null;
          ctx.loop.manual=true;
          reject(new Error('Frame failed during '+phase+': '+String(error?.stack??error)));
        }
        if (onFinish&&flight?.done) {
          // A terminal frame was submitted, including its normal queue
          // fence. Only the following browser callback releases the clock.
          ctx.loop.manual=true;
          const send=onFinish;
          onFinish=null;
          f=null;
          send();
        }
        cb(ms);
      });
    },undo);
    ctx.scope.add(()=>undoAll(undo),'profiler clock');
    ctx.scope.add(()=>undoAll(hooks),'profiler frame hooks');
    const leave=loader.begin('view');
    view=await render(ctx);
    leave();
    const warm=view.warmUp;
    view.warmUp=async function(...args:any[]) {
      const end=loader.begin('warmup');
      const warmed=await warm.apply(view,args);
      end();
      report={warmed};
      return warmed;
    };
    return view;
  };
  for (const mod of modules) {
    const init=mod.init;
    mod.init=async function(c:AnyRecord) {
      const done=loader.begin('init/'+mod.name);
      if (init) await init.call(mod,c);
      done();
    };
  }
  config.onReady=async(c:AnyRecord)=>{
    await ready?.(c);
    report={...report,...loader.finish(view),revision:REVISION,
      memory:{...view.host.renderer.info.memory},userAgent:navigator.userAgent,
      exposure:view.host.renderer.toneMappingExposure};
    for (const name of signals) ctx.scope.add(
      ctx.events.on(name,(payload:any)=>{
        if (!f||!flight) return;
        f.events.push(name+(payload?.to&&typeof payload.to==='string'?':'+payload.to:''));
        const {enemyId,cause,killed,armourBroken,swingId,attack,part,checkpoint,size,propType,encounter,kind}=payload??{};
        gameEvents.push({name,frame:f.id,step:ctx.loop.clock.step,leg:flight.name,at:flight.absolute,
          state:typeof payload?.to==='string'?payload.to:name==='world:gate'?payload.state:undefined,
          enemyId,cause,killed,armourBroken,swingId,attack,part,checkpoint,size,propType,encounter,kind});
      }), 'profile signal '+name);
  };
  async function run(spec:Spec) {
    if (flight||!ctx.loop.manual) throw new Error('Start the measurement from a manual page');
    const plan=(services.world as any).plan;
    let route=itinerary(plan,spec.zones!==false);
    if (spec.legs?.length) {
      const all=route;
      route=spec.legs.map(label=>{
        const leg=all.find(l=>l.title===label);
        if (!leg) throw new Error('Missing leg '+label);
        return leg;
      });
    }
    if (spec.repeat) route=Array.from({length:spec.repeat},()=>route).flat();
    const path=drive(ctx,route);
    active.length=gameEvents.length=raw=0;
    startFrame=ctx.loop.clock.frame;
    const startStep=ctx.loop.clock.step;
    const before=ctx.modules.get('world').state().presentation;
    const initial={...view.host.renderer.info.memory};
    trace=spec.trace;
    const gpu=trace?observeGpu(view,()=>f,Math.max(path.length+120,240)):null;
    const tierSamples=[0,0,0,0],tierFrames=[0,0,0,0];
    const transitions:Record<string,number>={};
    const enemyDisplay=(services.enemies as any).display;
    if (trace) hooks.push(watchChanges((_,kind,from,to,_c,_r,_s,box)=>{
      // Actor hulls report a joint-space sphere. District changes supply
      // an exact Box3, so two unrelated level-2 transitions do not mix.
      if (kind==='lod'&&!box) count(transitions,from+'>'+to);
    }));
    if (trace&&enemyDisplay?.tiers) {
      patch(enemyDisplay,'draw',old=>function(this:any,...args:any[]){
        const result=old.apply(this,args);
        if (f) for (let i=0;i<4;i++) {
          const n=this.tiers[i]||0;
          tierSamples[i]+=n;
          if (n) tierFrames[i]++;
        }
        return result;
      },hooks);
    }
    if (trace) {
      for (const mod of modules)
        for (const method of ['begin','fixed','update','late','render','end']) mark(mod,method,mod.name+'.'+method);
      mark(services.enemies,'resolveBlade','nested.contact');
      mark(Articulation.prototype,'animate','nested.actors');
      mark(Fracture.prototype,'sever','nested.sever');
      mark(Fracture.prototype,'unplate','nested.shield');
      mark(Sections.prototype,'add','nested.cut');
      mark((services.player as any).deck,'advance','nested.playerAnimation');
      mark((services.world as any).physicsWorld,'step','nested.rapier');
      mark(view.vm,'animate','nested.foreground');
      if(spec.phases)observePhases(view,()=>f,hooks);
    }
    const release=new Promise<void>((r,j)=>{onFinish=r;onFailure=j;});
    flight=path;
    try {
      ctx.loop.resetStats();
      ctx.loop.release();
      await release;
      const elapsedFrames=ctx.loop.clock.frame-startFrame;
      if (elapsedFrames!==active.length) throw new Error('Missing render: '+elapsedFrames+' vs '+active.length);
      if (gpu) await gpu.resolve(active);
      const after=ctx.modules.get('world').state().presentation;
      if (after&&after.peak>2) throw new Error('Unbounded queue');
      return {
        plan:route,frames:active.slice(),elapsedFrames,raw,startStep,steps:ctx.loop.clock.step-startStep,
        before,after,trace,timed:gpu?.timed??false,timingSource:gpu?.timingSource,peaks:gpu?.peaks(),
        initial,final:{...view.host.renderer.info.memory},
        actorDetail:trace?{samples:tierSamples,frames:tierFrames,transitions}:undefined,
        events:gameEvents.slice(),commands:path.events,failures:path.failures,
        loop:ctx.loop.stats(),render:view.stats(),state:ctx.harness.api?.state?.()?.phase
      };
    } finally {
      ctx.actions.clearInjected();
      onFinish=onFailure=null;
      flight=f=null;
      gpu?.dispose();
      undoAll(hooks);
    }
  }
  config.modules=[{
    name:'profile',
    begin(){
      if (!flight||ctx.loop.manual) return;
      f=fresh(startFrame,ctx.loop.clock.frame,ctx.loop.clock.step,flight.name,stamp,now());
      active.push(f);
    },
    fixed(){
      if (!flight||!f) return;
      flight.step();
      f.ticks++;
      f.section=flight.name;
    },
    commands:{
      load:()=>report,
      geometry:()=>{
        if(flight||!ctx.loop.manual)throw Error('Collect geometry outside the measured flight');
        // The boot texture interceptor is gone by now. This is a fresh
        // traversal of live attribute buffers only, not a texture inventory.
        const later=residency().finish(view);
        return later.supported?{bytes:later.geometryBytes,all:later.all}:null;
      },
      configure:(name:string)=>{
        if(flight||lens||!ctx.loop.manual)throw Error('Cannot change a running measurement');
        return held.configure(name);
      },
      replay:(image=false)=>{
        if(flight||!ctx.loop.manual||image&&lens)throw Error('Replay cannot mix capture and GPU timing');
        return held.replay(view,image);
      },
      meter:(on:boolean,omit='')=>{
        if(flight||!ctx.loop.manual)throw Error('Meter must run outside the live route');
        if(on) {
          if(lens)throw Error('Diagnostic sample was not collected');
          lens=observeGpu(view,()=>f,2,true,omit);
          f=fresh(0,ctx.loop.clock.frame,ctx.loop.clock.step,'fixed',now(),now());
          return true;
        }
        if(!lens||!f)throw Error('Missing diagnostic frame');
        const capture=lens,frame=f;
        lens=null;f=null;
        // Kiln snap() calls draw directly, without the simulation frame's
        // end() hook. Read Three's counts here, independent of the backend
        // recorder. Never substitute the sums of the measured passes.
        const info=view.host.renderer.info;
        frame.calls=info.render.drawCalls;
        frame.tris=info.render.triangles;
        frame.memory=info.memory.total;
        const eye=view.camera.position;
        frame.x=eye.x;frame.y=eye.y;frame.z=eye.z;
        frame.active=(services.enemies as any).awake;
        return capture.resolve([frame]).then(()=>({frame,timed:capture.timed,
          timingSource:capture.timingSource,peaks:capture.peaks()})).finally(()=>capture.dispose());
      },
      cut:()=>{
        if (flight||!ctx.loop.manual) throw new Error('Camera tape cannot cut a live flight');
        view.director.cut();
        return view.director.cutId;
      },
      run,
      itinerary:()=>itinerary((services.world as any).plan)
    }
  },...modules,{
    name:'sample',
    render(){
      if (!f) return;
      f.renderMs=now();
    },
    end(){
      if (!f) return;
      f.end=now();
      f.cpuMs=round(f.end-f.start);
      f.renderMs=round(f.end-f.renderMs);
      const info=view.host.renderer.info;
      f.calls=info.render.drawCalls;
      f.tris=info.render.triangles;
      f.memory=info.memory.total;
      f.heap=(performance as any).memory?.usedJSHeapSize??0;
      const p=services.player as any;
      f.mode=p.state;f.clip=p.deck.name;f.speed=round(p.speed);
      f.x=round(p.position.x);f.y=round(p.position.y);f.z=round(p.position.z);
      f.active=(services.enemies as any).awake;
      for (const name in f.cpu) f.cpu[name]=round(f.cpu[name]);
    }
  }];
  return await create(config);
}
