import {afterEach,describe,expect,it,vi} from 'vitest';
import {Actions,Emitter,RawInput,Scope,ScreenStack,Settings,createStore} from 'kiln-engine';
import {FrameLook,edgeBand,edgeIdleLimit,edgeForecast,mouseGain,pressure} from '../../src/input/frameLook';
import {actions,controlPorts,createInputModule,settings} from '../../src/input';
import type {Context} from '../../src/viewmodel/render';

const frame=1/120;
const toDegrees=mouseGain*180/Math.PI;
function integrate(look:FrameLook,seconds:number,hz=120) {
  let x=0,y=0;
  for (let i=0;i<Math.round(seconds*hz);i++) {
    look.step(1/hz);
    x+=look.dx;
    y+=look.dy;
  }
  return {x,y,yaw:x*toDegrees,pitch:y*toDegrees};
}

describe('Frame look / displacement plus boundary rate',()=>{
  it('keeps the inner surface completely relative, even if events arrive in a burst',()=>{
    const f=new FrameLook();
    f.move(610,292,1330,688,21,7);
    f.move(621,289,1330,688,11,-3);
    f.move(617,297,1330,688,-4,8,1);
    f.move(613,308,1330,688,-4,11,2);
    f.move(614,311,1330,688,1,3,4);
    f.step(frame);
    expect([f.dx,f.dy]).toEqual([25,26]);
    expect(f.state()).toMatchObject({direct:5,free:2,left:1,right:1,middle:1,edgeTicks:0});
    expect(integrate(f,1)).toMatchObject({x:0,y:0});
  });

  for (const width of [315,711,1408,1920,3840]) {
    it('leaves a broad neutral field and a continuous symmetric edge at '+width+' CSS px',()=>{
      const band=edgeBand(width);
      expect(band).toBeLessThan(width*.151);
      expect(pressure(width*.15,width)).toBe(0);
      expect(pressure(width*.85,width)).toBe(0);
      expect(pressure(width-1,width)).toBe(1);
      expect(pressure(1,width)).toBe(-1);
      let previous=0;
      for(let i=0;i<=100;i++) {
        const depth=band*(1-i/100);
        const speed=pressure(width-depth,width);
        expect(speed).toBeCloseTo(-pressure(depth,width),10);
        expect(speed+1e-10).toBeGreaterThanOrEqual(previous);
        expect(speed-previous).toBeLessThan(.022);
        previous=speed;
      }
    });
  }

  it('permits a deliberate 180 without a held button and no dead end at either border',()=>{
    for(const direction of [-1,1]) {
      const f=new FrameLook();
      f.move(direction>0?1599:1,455,1600,900,direction*320,0);
      f.step(frame);
      const onset=(direction*f.dx-320)*toDegrees;
      expect(onset).toBeGreaterThan(0);
      expect(onset).toBeLessThan(.45);
      expect(integrate(f,.7).yaw*direction).toBeGreaterThan(186);
      expect(f.state().free).toBe(1);
      expect(f.state().middle).toBe(0);
    }
  });

  it('integrates the same response independently of sampling cadence, including corners',()=>{
    function result(hz:number) {
      const f=new FrameLook();
      f.move(1272,9,1280,720,200,-43);
      return integrate(f,.8,hz);
    }
    const native=result(120);
    expect(native.yaw).toBeGreaterThan(200);
    expect(native.pitch).toBeLessThan(-80);
    for(const hz of [30,60,90,240]) {
      expect(result(hz).yaw).toBeCloseTo(native.yaw,9);
      expect(result(hz).pitch).toBeCloseTo(native.pitch,9);
    }
  });

  it('brakes on an inward correction and does not silently restart from orthogonal motion',()=>{
    const f=new FrameLook();
    f.move(1919,514,1920,1080,204,0);
    integrate(f,.16);
    f.move(1917,514,1920,1080,-2,0);
    f.step(frame);
    expect(f.dx).toBe(-2);
    f.move(1917,571,1920,1080,0,57);
    expect(integrate(f,.45)).toMatchObject({x:0,y:57});
    f.move(1918,571,1920,1080,1,0);
    expect(integrate(f,.15).yaw).toBeGreaterThan(25);
    f.step(frame,1,0);
    expect(integrate(f,.25).x).toBe(0);
  });

  it('gives a confirmed out the same hard cap, and suppresses the first event on return',()=>{
    const f=new FrameLook();
    f.move(1204,325,1408,792,305,0);
    f.step(frame);
    f.leave(1435,326,1408,792);
    expect(integrate(f,.55).yaw).toBeGreaterThan(145);
    const ending=integrate(f,1.95);
    expect(ending.yaw).toBeCloseTo(1.95*287,4);
    expect(f.state()).toMatchObject({outside:true,capped:true,caps:1,quiet:2.5,
      rateX:0,targetX:0,outsideTicks:300,edgeTicks:300});
    expect(integrate(f,1)).toMatchObject({x:0,y:0});
    f.enter();
    f.move(1178,395,1408,792,-257,69);
    f.step(frame);
    expect([f.dx,f.dy]).toEqual([0,0]);
    expect(f.state()).toMatchObject({reentries:1,leaves:1,outside:false});
    f.move(1172,392,1408,792,-6,-3);
    expect(integrate(f,.04)).toMatchObject({x:-6,y:-3});
  });

  for(const hz of [30,60,120,240]) {
    it('cuts off a stationary border at precisely 2.5 seconds, without leave or out, at '+hz+' Hz',()=>{
      const f=new FrameLook();
      f.move(1279,380,1280,720,101,0);
      const accumulated=integrate(f,edgeIdleLimit,hz);
      expect(edgeIdleLimit).toBe(2.5);
      expect(accumulated.yaw).toBeCloseTo(101*toDegrees+287*(2.5-.029),7);
      expect(f.state()).toMatchObject({outside:false,capped:true,caps:1,quiet:2.5,
        rateX:0,targetX:0,leaves:0,edgeTicks:hz*2.5,outsideTicks:0});
      expect(integrate(f,4,hz)).toMatchObject({x:0,y:0});
      f.move(1279,380,1280,720,0,0);
      expect(f.state()).toMatchObject({capped:false,quiet:0,direct:1});
      expect(integrate(f,.25,hz).yaw).toBeGreaterThan(50);
    });
  }

  it('cuts an interval short at the hard cap instead of giving away a partial extra frame',()=>{
    const f=new FrameLook();
    f.move(1,600,1920,1080,-185,0);
    integrate(f,2.45);
    f.step(.122);
    expect(f.dx*toDegrees).toBeCloseTo(-.05*287,7);
    expect(integrate(f,.5)).toEqual({x:0,y:0,yaw:0,pitch:0});
    f.activity();
    expect(integrate(f,.25).yaw).toBeLessThan(-50);
    f.move(4,600,1920,1080,3,0);
    f.step(frame);
    f.activity();
    expect(integrate(f,.25).x).toBe(0);
  });

  it('ends a hold on the wall clock even through time dilation and a zero-tick hit-stop',()=>{
    let wall=47;
    const f=new FrameLook(()=>wall);
    f.move(1279,380,1280,720,18,0);
    expect(integrate(f,.05).yaw).toBeGreaterThan(5);
    wall+=2.49;
    f.watch();
    expect(f.state().capped).toBe(false);
    wall+=.011;
    f.watch();
    expect(f.state()).toMatchObject({quiet:2.5,capped:true,caps:1,rateX:0,targetX:0});
    expect(integrate(f,.3)).toMatchObject({x:0,y:0});
    f.activity();
    expect(integrate(f,.17).yaw).toBeGreaterThan(35);
    wall+=1;
    f.activity();
    wall+=2;
    f.watch();
    expect(f.state().capped).toBe(false);
    wall+=.5;
    f.watch();
    expect(f.state()).toMatchObject({caps:2,rateX:0});
  });

  for(const [edge,dx,dy] of [
    ['right',290,0],['left',-290,0],['top',0,-197],['bottom',0,197],
  ] as const) {
    it('projects the last two packets into the skipped '+edge+' band, never into direct look',()=>{
      const f=new FrameLook();
      const x=640,y=360;
      const u=x+dx,v=y+dy;
      f.move(x,y,1280,720,Math.sign(dx)*18,Math.sign(dy)*18,0,10);
      f.step(frame);
      // In ten milliseconds we reach (u,v) from the exact centre.
      // Another 16.67 ms extrapolates beyond the canvas, yet (u,v)
      // itself is still completely outside both edge bands.
      expect([pressure(u,1280),pressure(v,720,true)]).toEqual([0,0]);
      f.move(u,v,1280,720,dx,dy,0,20);
      expect(f.state()).toMatchObject({wait:edgeForecast,forecastX:Math.sign(dx),
        forecastY:Math.sign(dy),leaves:0,edgeTicks:0});
      expect(integrate(f,edgeForecast)).toMatchObject({x:dx,y:dy});
      expect(f.state()).toMatchObject({forecasts:1,projectedTicks:0});
      const turned=integrate(f,.31);
      if (dx) {
        expect(turned.yaw*Math.sign(dx)).toBeGreaterThan(70);
        expect(turned.y).toBe(0);
      } else {
        expect(turned.pitch*Math.sign(dy)).toBeGreaterThan(38);
        expect(turned.x).toBe(0);
      }
      expect(f.state().projectedTicks).toBeGreaterThan(30);
      integrate(f,3);
      expect(f.state()).toMatchObject({capped:true,caps:1,direct:2,leaves:0});
      expect(integrate(f,.2)).toMatchObject({x:0,y:0});
    });
  }

  it('projects a real diagonal into the first crossed edge only; measured coordinates win immediately',()=>{
    const f=new FrameLook();
    f.move(650,350,1280,720,32,-11,0,1);
    f.move(935,115,1280,720,285,-235,0,9);
    expect(f.state()).toMatchObject({forecastX:0,forecastY:-1});
    const projected=integrate(f,.23);
    expect(projected.x).toBe(317);
    expect(projected.y).toBeLessThan(-380);
    f.move(938,120,1280,720,3,5,0,260);
    expect(integrate(f,.35)).toMatchObject({x:3,y:5});
    expect(f.state()).toMatchObject({virtualX:false,virtualY:false,rateX:0,rateY:0});
  });

  it('does not fire a pending flick if corrected before the next presentation',()=>{
    const f=new FrameLook();
    f.move(650,350,1280,720,32,0,0,1);
    f.move(941,350,1280,720,291,0,0,10);
    f.step(frame);
    expect(f.state().forecastX).toBe(1);
    f.move(926,350,1280,720,-15,0,0,18);
    expect(integrate(f,2)).toMatchObject({x:-15,y:0});
    expect(f.state()).toMatchObject({forecasts:0,projectedTicks:0,edgeTicks:0});
  });

  it('does not invent velocity from a single packet, stale timing, late warp or an opposite delta',()=>{
    for(const [first,last,dx] of [[10,10,280],[10,8,280],[10,30,280],
      [10,200,280],[10,20,-280],[10,20,0]]) {
      const f=new FrameLook();
      f.move(640,360,1280,720,12,0,0,first);
      f.move(920,360,1280,720,dx,0,0,last);
      const result=integrate(f,.36);
      expect(result.x).toBe(12+dx);
      expect(f.state()).toMatchObject({forecasts:0,edgeTicks:0});
    }
    const f=new FrameLook();
    f.move(950,360,1280,720,297,0,0,1);
    expect(integrate(f,.2).x).toBe(297);
    f.move(1279,360,1280,720,329,0,0,201);
    f.step(frame);
    f.move(640,360,1280,720,-639,0,0,212);
    expect(integrate(f,.26)).toMatchObject({x:0,y:0});
    expect(f.state()).toMatchObject({forecasts:0,rejected:1});
  });

  it('does not apply an oversize direct delta even when two physical positions forecast an exit',()=>{
    const f=new FrameLook();
    f.move(702,493,1920,1080,52,0,0,31);
    f.step(frame);
    f.move(1487,493,1920,1080,785,0,0,42);
    expect(integrate(f,edgeForecast)).toMatchObject({x:0,y:0});
    expect(integrate(f,.3).yaw).toBeGreaterThan(66);
    expect(f.state()).toMatchObject({direct:1,rejected:1,forecasts:1});
  });

  it('does not revive a forecast or held axis after keyboard takeover, even on a new button',()=>{
    const f=new FrameLook();
    f.move(610,300,1280,720,27,0,0,5);
    f.move(910,300,1280,720,300,0,0,14);
    expect(f.state().forecastX).toBe(1);
    f.step(frame,-1,0);
    f.activity();
    expect(integrate(f,.4)).toMatchObject({x:0,y:0});
    f.move(1279,1,1280,720,312,-150);
    f.step(frame,0,-1);
    expect(f.state()).toMatchObject({rateY:0,targetY:0});
    expect(integrate(f,.25).yaw).toBeGreaterThan(60);
    f.step(frame,1,0);
    expect(integrate(f,.47)).toMatchObject({x:0,y:0});
  });

  it('suppresses direct deltas after re-entry even with no mouseenter, and cannot reverse on a spurious (0,0)',()=>{
    const f=new FrameLook();
    f.move(999,277,1000,600,120,0);
    f.step(frame);
    f.leave(0,0,1000,600);
    const edge=integrate(f,.15);
    expect(edge.yaw).toBeGreaterThan(30);
    expect(edge.pitch).toBe(0);
    f.move(800,275,1000,600,-201,-2);
    expect(integrate(f,.07)).toMatchObject({x:0,y:0});
    expect(f.state().reentries).toBe(1);
  });

  it('drops bad geometry, familiar outlier deltas, and all motion on loss of focus',()=>{
    const f=new FrameLook();
    f.move(810,205,910,590,510,48);
    f.step(frame);
    expect([f.dx,f.dy]).toEqual([0,0]);
    f.move(900,103,910,590,22,0);
    f.move(901,101,0,590,1,-2);
    expect(integrate(f,.6)).toMatchObject({x:0,y:0});
    expect(f.state().rejected).toBe(2);
    f.move(875,105,910,590,-24,2);
    f.move(898,106,910,590,23,1);
    f.clear(true);
    f.move(540,105,910,590,-250,0);
    expect(integrate(f,.6)).toMatchObject({x:0,y:0});
    f.move(539,100,910,590,-1,-5);
    expect(integrate(f,.01)).toMatchObject({x:-1,y:-5});
  });
});

// This is a wiring unit, not a browser acceptance run. It exercises
// Kiln's real pointer handler, ScreenStack, Settings, action latch and
// the actual fixed() method against a small in-process event surface.
const lives:Scope[]=[];
afterEach(()=>{
  while(lives.length)lives.pop()!.dispose();
  vi.unstubAllGlobals();
});
function desk(access:'denied'|'locked'|'missing') {
  const win=new EventTarget();
  const doc=Object.assign(new EventTarget(),{defaultView:win,hidden:false,
    hasFocus:()=>true,pointerLockElement:null as EventTarget|null,exitPointerLock(){
      this.pointerLockElement=null;
      doc.dispatchEvent(new Event('pointerlockchange'));
    }});
  vi.stubGlobal('document',doc);
  vi.stubGlobal('window',win);
  const scope=new Scope('controls');
  lives.push(scope);
  let requests=0;
  const flags=new Set<string>();
  const canvas=Object.assign(new EventTarget(),{ownerDocument:doc,focus(){},
    getBoundingClientRect:()=>({left:12,top:17,width:1280,height:720}),
    toggleAttribute:(name:string,on:boolean)=>on?flags.add(name):flags.delete(name),
    requestPointerLock:access==='missing'?undefined:()=>{
      requests++;
      if(access==='locked')doc.pointerLockElement=canvas;
      doc.dispatchEvent(new Event(access==='locked'?'pointerlockchange':'pointerlockerror'));
    }});
  const raw=new RawInput();
  const bus=new Emitter<Record<string,unknown>>();
  const store=createStore('frame-look');
  const prefs=new Settings(settings,store);
  const input=new Actions(actions,raw);
  const screens=new ScreenStack();
  const loop={manual:true,paused:false,clock:{wall:0}};
  const ports=controlPorts();
  const client=createInputModule(ports);
  client.init!({scope,raw,events:bus,flags:{},env:{mobile:false},screens,store,loop,
    actions:input,settings:prefs,render:{host:{canvas}}} as unknown as Context);
  const tick=()=>{
    input.update(frame);
    client.begin!(frame);
    client.fixed!(frame,1);
    input.endStep();
    loop.clock.wall+=frame;
    return {...ports.controls};
  };
  const gesture=()=>{
    bus.emit('input:look',{});
    return requests;
  };
  const mouse=(x:number,y:number,dx:number,dy:number,buttons=0,stamp?:number)=>{
    const event=Object.assign(new Event('mousemove'),{movementX:dx,movementY:dy,
      clientX:x+12,clientY:y+17,buttons});
    if (stamp!==undefined) Object.defineProperty(event,'timeStamp',{value:stamp});
    canvas.dispatchEvent(event);
    doc.dispatchEvent(event);
  };
  const boundary=(type:string,x:number,y:number,pointerType='mouse')=>{
    canvas.dispatchEvent(Object.assign(new Event(type),{clientX:x+12,clientY:y+17,pointerType}));
  };
  const button=(n:number,down=true)=>{
    if(down)raw.mouse.add(n);else raw.mouse.delete(n);
    (down?canvas:doc).dispatchEvent(Object.assign(new Event(down?'mousedown':'mouseup'),{button:n}));
  };
  tick();
  gesture();
  return {ports,raw,mouse,tick,gesture,button,boundary,screens,scope,prefs,win,doc,loop,
    hidden:()=>flags.has('data-free-look'),state:()=>client.state!()};
}

describe('No-lock look / real input module',()=>{
  for(const route of ['silent','mouseout','mouseleave','pointerout','pointerleave','combined'] as const) {
    it('keeps and caps the same edge when the boundary notifications are '+route,()=>{
      const d=desk('missing');
      d.mouse(1279,355,171,0);
      d.tick();
      if (route==='combined') {
        for (const type of ['pointerout','pointerleave','mouseout','mouseleave'])
          d.boundary(type,1311,355);
      } else if (route!=='silent') d.boundary(route,1311,355);
      let yaw=0;
      for (let tick=0;tick<280;tick++) yaw+=d.tick().yaw;
      expect(-yaw*180/Math.PI).toBeGreaterThan(657);
      for (let tick=0;tick<24;tick++) d.tick();
      const leaves=route==='silent'?0:1;
      expect(d.state()).toMatchObject({mode:'free',free:{capped:true,caps:1,
        leaves,rateX:0,targetX:0,direct:1,outside:!!leaves}});
      expect(Math.abs(d.tick().yaw)).toBe(0);
      if (leaves) d.boundary('pointerenter',640,360);
      d.mouse(640,360,-639,5);
      const fresh=d.tick();
      expect([Math.abs(fresh.yaw),Math.abs(fresh.pitch)]).toEqual([0,0]);
      d.mouse(636,362,-4,2);
      expect(d.tick().yaw).toBeCloseTo(4*mouseGain,12);
    });
  }

  it('treats a fresh pointer packet as activity without counting paired API deltas twice',()=>{
    const d=desk('denied');
    d.mouse(1279,355,171,0);
    d.tick();
    for(const event of ['pointermove','pointerup','pointerdown','mousedown','mouseup']) {
      d.loop.clock.wall+=2.501;
      expect(Math.abs(d.tick().yaw)).toBe(0);
      d.boundary(event,1279,355,'touch');
      expect(Math.abs(d.tick().yaw)).toBe(0);
      d.boundary(event,1279,355);
      expect(d.tick().yaw).toBeLessThan(0);
      expect(d.state()).toMatchObject({free:{capped:false,direct:1}});
    }
    d.mouse(1273,355,-6,0);
    expect(d.tick().yaw).toBeCloseTo(6*mouseGain,12);
    d.boundary('pointermove',1273,355);
    expect(Math.abs(d.tick().yaw)).toBe(0);
  });

  it('uses actual consecutive event stamps to rescue a fast motion that never enters the band',()=>{
    vi.stubGlobal('self',{origin:'null'});
    vi.stubGlobal('location',{protocol:'https:'});
    const d=desk('denied');
    d.mouse(640,350,5,-3,0,111);
    d.tick();
    d.mouse(929,350,289,0,0,120);
    expect(d.tick().yaw).toBeCloseTo(-289*mouseGain,12);
    expect(Math.abs(d.tick().yaw)).toBe(0);
    expect(d.tick().yaw).toBeLessThan(0);
    expect(d.state()).toMatchObject({mode:'free',free:{direct:2,leaves:0,forecasts:1,
      virtualX:true,virtualY:false,projectedTicks:1}});
    d.raw.keys.add('ArrowLeft');
    expect(d.tick().yaw).toBeGreaterThan(.02);
    d.raw.keys.clear();
    expect(Math.abs(d.tick().yaw)).toBe(0);
    expect(d.state()).toMatchObject({free:{virtualX:false,targetX:0,rateX:0}});
  });

  for(const stop of ['blur','visibility','visible only','pause','preferences','overlay','engine pause','cancel']) {
    it('drops the whole hold immediately and on return after '+stop,()=>{
      const d=desk('denied');
      d.mouse(1279,1,183,-49);
      d.tick();
      const initial=d.tick();
      expect(initial.yaw).toBeLessThan(0);
      expect(initial.pitch).toBeGreaterThan(0);
      d.mouse(1279,1,17,-5);
      if (stop==='blur') {
        d.win.dispatchEvent(new Event('blur'));
        d.win.dispatchEvent(new Event('focus'));
      } else if (stop==='visibility'||stop==='visible only') {
        if (stop==='visibility') {
          d.doc.hidden=true;
          d.doc.dispatchEvent(new Event('visibilitychange'));
          expect(d.hidden()).toBe(false);
        }
        d.doc.hidden=false;
        d.doc.dispatchEvent(new Event('visibilitychange'));
      } else if (stop==='engine pause') {
        d.loop.paused=true;
        d.tick();
        expect(d.hidden()).toBe(false);
        d.loop.paused=false;
      } else if (stop==='cancel') {
        d.boundary('pointercancel',1279,1);
      } else {
        d.screens.push({name:stop,pausesGame:stop!=='overlay'});
        d.mouse(1190,51,-89,50);
        expect(d.hidden()).toBe(false);
        d.screens.pop();
      }
      for(let tick=0;tick<5;tick++) {
        const post=d.tick();
        expect(Math.abs(post.yaw)+Math.abs(post.pitch)).toBe(0);
      }
      expect(d.state()).toMatchObject({free:{armed:false,rateX:0,rateY:0,
        targetX:0,targetY:0,virtualX:false,virtualY:false,wait:0}});
    });
  }

  it('reserves arrow axes during an edge turn without stealing Q, E or the other axis',()=>{
    const d=desk('denied');
    d.mouse(1279,1,165,-101);
    d.tick();
    d.raw.keys.add('ArrowLeft');
    d.raw.keys.add('KeyQ');
    const first=d.tick();
    expect(first.yaw).toBeCloseTo(202*frame*Math.PI/180,10);
    expect(first.pitch).toBeGreaterThan(0);
    expect(first.parryPressed).toBe(true);
    d.raw.keys.clear();
    d.raw.keys.add('ArrowDown');
    d.raw.keys.add('KeyE');
    const next=d.tick();
    expect(Math.abs(next.yaw)).toBe(0);
    expect(next.pitch).toBeCloseTo(-.788*202*frame*Math.PI/180,10);
    expect(next.grapplePressed).toBe(true);
    d.raw.keys.clear();
    d.raw.keys.add('ArrowRight');
    d.raw.keys.add('ArrowUp');
    const reversed=d.tick();
    expect(reversed.yaw).toBeCloseTo(-202*frame*Math.PI/180,10);
    expect(reversed.pitch).toBeCloseTo(.788*202*frame*Math.PI/180,10);
    d.raw.keys.clear();
    const free=d.tick();
    expect(Math.abs(free.yaw)+Math.abs(free.pitch)).toBe(0);
    expect(d.state()).toMatchObject({free:{targetX:0,targetY:0}});
  });

  it('recognises the opaque preview before making even one disallowed request',()=>{
    vi.stubGlobal('self',{origin:'null'});
    vi.stubGlobal('location',{protocol:'https:'});
    const d=desk('denied');
    expect(d.gesture()).toBe(0);
    expect(d.state()).toMatchObject({mode:'free',refused:true,opaque:true,reason:'opaque preview'});
    expect(d.ports.denied).toBe(true);
    expect(d.hidden()).toBe(true);
    d.mouse(710,390,70,30);
    expect(d.tick().yaw).toBeCloseTo(-70*mouseGain,10);
    d.button(0);
    expect(d.tick().attackPressed).toBe(true);
    d.button(0,false);
    d.screens.push({name:'pause'});
    d.screens.pop();
    expect(d.gesture()).toBe(0);
    expect(d.hidden()).toBe(true);
  });

  for (const policy of ['denied','missing'] as const) {
    it('automatically accepts motion on '+policy+' with no button or permission retries',()=>{
      const d=desk(policy);
      expect(d.gesture()).toBe(policy==='denied'?1:0);
      expect(d.hidden()).toBe(true);
      expect(d.state()).toMatchObject({mode:'free',refused:true,free:{active:true,cursorHidden:true}});
      d.mouse(664,376,41,-23);
      const first=d.tick();
      expect(first.yaw).toBeCloseTo(-41*mouseGain,12);
      expect(first.pitch).toBeCloseTo(23*mouseGain,12);
      expect(Math.abs(d.tick().yaw)).toBe(0);
      d.prefs.set('sensitivity',1.65);
      d.prefs.set('invert',true);
      d.mouse(705,353,41,-23);
      const changed=d.tick();
      expect(changed.yaw).toBeCloseTo(first.yaw*1.65,12);
      expect(changed.pitch).toBeCloseTo(-first.pitch*1.65,12);
      d.prefs.save();
      d.button(0);
      expect(d.tick()).toMatchObject({attacking:true,attackPressed:true});
      d.button(0,false);
      d.button(2);
      expect(d.tick()).toMatchObject({attacking:false,parryPressed:true});
      d.button(2,false);
      d.raw.keys.add('KeyF');
      expect(d.tick().inspectPressed).toBe(true);
      d.raw.keys.delete('KeyF');
      d.raw.keys.add('ShiftLeft');
      expect(d.tick()).toMatchObject({dashPressed:true,dash:true,inspectPressed:false});
      d.raw.keys.delete('ShiftLeft');
      expect(d.tick()).toMatchObject({dashReleased:true,dash:false});
    });
  }

  it('never counts a middle drag twice and never turns in a settings panel',()=>{
    const d=desk('denied');
    d.button(1);
    d.mouse(654,399,18,9,4);
    expect(d.tick().yaw).toBeCloseTo(-18*mouseGain,12);
    expect(d.state()).toMatchObject({mode:'drag',free:{middle:1}});
    d.button(1,false);
    d.mouse(1279,351,48,-2);
    expect(d.tick().yaw).toBeLessThan(-48*mouseGain);
    d.screens.push({name:'options'});
    expect(d.hidden()).toBe(false);
    d.mouse(1182,394,-107,43);
    expect(Math.abs(d.tick().yaw)).toBe(0);
    d.screens.clear();
    d.gesture();
    expect(d.hidden()).toBe(true);
    expect(Math.abs(d.tick().yaw)).toBe(0);
    d.mouse(1279,351,48,-2);
    d.win.dispatchEvent(new Event('blur'));
    expect(d.hidden()).toBe(false);
    d.win.dispatchEvent(new Event('focus'));
    d.mouse(1076,339,-203,-12);
    expect(Math.abs(d.tick().yaw)).toBe(0);
    d.raw.keys.add('ArrowLeft');
    expect(d.tick().yaw).toBeGreaterThan(.02);
    d.scope.dispose();
    expect(d.hidden()).toBe(false);
    expect(d.ports.pointer).toBeNull();
  });

  it('preserves ordinary locked look without adding a virtual border in captured mode',()=>{
    const d=desk('locked');
    expect(d.hidden()).toBe(false);
    d.mouse(1279,11,220,5);
    const p=d.tick();
    expect(p.yaw).toBeCloseTo(-220*mouseGain,12);
    expect(p.pitch).toBeCloseTo(-5*mouseGain,12);
    expect(d.state()).toMatchObject({mode:'locked',free:{direct:0,edgeTicks:0,active:false}});
    expect(Math.abs(d.tick().yaw)).toBe(0);
  });
});
