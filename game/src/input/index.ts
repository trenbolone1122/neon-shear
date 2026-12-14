import {axis,button,createPointerLook,defineModule,type GameContext,type PointerLook} from 'kiln-engine';
import {Controls} from '../player/controls';
import {DEG,clamp} from '../player/math';
import {qualitySetting} from '../perf/quality';
import type {View} from '../viewmodel/render';
import {FrameLook,maxMouseEvent,mouseGain} from './frameLook';

type Context=GameContext<any,any,any>;
const game='game';
function action(label:string,...codes:string[]) {
  return {...button(...codes),context:game,label};
}

/** Physical names are intentionally confined to the action map. The
 * controller, camera, prompt rail and scripted captures all ask for the
 * same semantic controls, even after rebinding. */
export const actions={
  forward:axis({neg:['KeyS'],pos:['KeyW'],padAxis:1,padInvert:true,touchAxis:'moveY',
    deadzone:.132,context:game,label:'Forward / back'}),
  strafe:axis({neg:['KeyA'],pos:['KeyD'],padAxis:0,touchAxis:'moveX',
    deadzone:.132,context:game,label:'Strafe'}),
  yaw:axis({neg:['ArrowLeft'],pos:['ArrowRight'],padAxis:2,deadzone:.14,context:game,label:'Look horizontally'}),
  pitch:axis({neg:['ArrowUp'],pos:['ArrowDown'],padAxis:3,deadzone:.14,context:game,label:'Look vertically'}),
  jump:action('Jump / kick off','Space','Pad0','Touch:jump'),
  dash:action('Hold to aim dash','ShiftLeft','Pad5','ShiftRight','Touch:dash'),
  crouch:action('Slide / crouch','KeyC','Pad1','Touch:crouch'),
  grapple:action('Hold grapple','KeyE','Pad4','Touch:grapple'),
  attack:action('Cut / hold for combo','Mouse0','Pad7','KeyJ','Touch:attack'),
  thrust:action('Thrust','KeyR','Pad2','Touch:thrust'),
  parry:action('Deflect','Mouse2','Pad6','KeyQ','Touch:parry'),
  inspect:action('Inspect katana','KeyF','Pad3','Touch:inspect'),
  retry:action('Restart from gate','Backspace','Pad8'),
  pause:button('Escape','Pad9','KeyP','Touch:pause'),
};

export const settings={
  sensitivity:{type:'number',default:1,min:.15,max:3.5,step:.05,label:'Mouse sensitivity',group:'Aim'},
  turnRate:{type:'number',default:202,min:70,max:420,step:2,unit:'°/s',label:'Stick turn speed',group:'Aim'},
  invert:{type:'bool',default:false,label:'Invert vertical look',group:'Aim'},
  fov:{type:'number',default:69,min:54,max:91,step:1,unit:'°',label:'Vertical field of view',group:'Display'},
  motion:{type:'number',default:1,min:0,max:1,step:.05,label:'Camera movement',group:'Display'},
  bloom:{type:'number',default:.38,min:0,max:1,step:.01,label:'Neon bloom',group:'Display'},
  quality:qualitySetting,
  autoScale:{type:'bool',default:true,label:'Adaptive resolution',group:'Display'},
  hints:{type:'bool',default:true,label:'Route cues',group:'Display'},
  telemetry:{type:'bool',default:false,label:'Frame counter',group:'Display'},
  volume:{type:'number',default:.75,min:0,max:1,step:.01,label:'Master volume',group:'Sound'},
  effects:{type:'number',default:.91,min:0,max:1,step:.01,label:'Motion and combat',group:'Sound'},
  atmosphere:{type:'number',default:.68,min:0,max:1,step:.01,label:'Rain and machinery',group:'Sound'},
  music:{type:'number',default:.44,min:0,max:1,step:.01,label:'Score',group:'Sound'},
} as const;

const actionNames=Object.keys(actions);
const allowed=/^(?:Key[A-Z]|Digit[0-9]|Pad(?:[0-9]|1[0-6])|Mouse[0-4]|Arrow(?:Up|Down|Left|Right)|Space|Backspace|ShiftLeft|ShiftRight|Tab|AltLeft|AltRight|Enter|CapsLock|BracketLeft|BracketRight|Backslash|Minus|Equal|Semicolon|Quote|Comma|Period|Slash)$/;
export function bindable(code:unknown):code is string {
  return typeof code==='string'&&code!=='Pad9'&&code!=='KeyP'&&allowed.test(code);
}
export function rebind(ctx:Pick<Context,'actions'|'events'|'store'>,name:string,slot:'bindings'|'neg'|'pos',code:string) {
  if (!actionNames.includes(name)||name==='pause'||!bindable(code)) return false;
  const before=ctx.actions.bindings()[name];
  if (!before||!before[slot]||slot!=='bindings'&&code.startsWith('Pad')) return false;
  const index=code.startsWith('Pad')?1:0;
  const conflicts=ctx.actions.rebind(name,slot,index,code);
  ctx.store.set('bindings',ctx.actions.bindings());
  ctx.events.emit('input:bindings',{name,code,conflicts});
  return conflicts;
}

export interface Ports {
  controls:Controls;
  pointer:PointerLook|null;
  denied:boolean;
  clear:()=>void;
}

export function controlPorts():Ports {
  const controls=new Controls();
  return {controls,pointer:null,denied:false,clear:()=>controls.clear()};
}

/** Key/button edges stay latched until an actual fixed step consumes them.
 * The mouse accumulator belongs to the same step; a slow-raster frame with
 * four physics ticks must not turn the camera four times. */
export function createInputModule(ports:Ports) {
  return defineModule<Context>({
    name:'input',
    init(ctx) {
      const canvas=(ctx.render as View).host.canvas;
      const a=ctx.actions,c=ports.controls;
      let mouseX=0,mouseY=0;
      let claiming=false;
      let lastMode='';
      let lastReason='';
      let ready=false;
      let sensitivity=Number(ctx.settings.get('sensitivity'));
      let turn=Number(ctx.settings.get('turnRate'))*DEG;
      let inverted=ctx.settings.get('invert')?-1:1;
      ctx.scope.add(ctx.settings.onChange((name,value)=>{
        if (name==='sensitivity') sensitivity=Number(value);
        if (name==='turnRate') turn=Number(value)*DEG;
        if (name==='invert') inverted=value?-1:1;
      }),'input/aim settings');
      const turnBy=(x:number,y:number)=>{
        if (ctx.screens.depth||!Number.isFinite(x)||!Number.isFinite(y)) return;
        mouseX+=x;
        mouseY+=y;
      };
      // A dash may slow the simulation clock to a fraction of real
      // time. A stale physical pointer must still stop in 2.5 real
      // seconds. Manual recording advances its own unscaled wall time.
      const frame=new FrameLook(()=>ctx.loop.manual?ctx.loop.clock.wall:performance.now()*.001);
      let freeCursor=false;
      let focused=true;
      // An opaque network document cannot access its embedding frame.
      // In the hosted sandbox the pointer-lock capability is omitted;
      // skip the futile DOM request (and Chrome's console fault).
      // Ordinary origins still request a real native lock exactly as
      // before. A later independent denial is sticky for this visit.
      const opaque=typeof self!=='undefined'&&self.origin==='null'&&
        typeof location!=='undefined'&&/^https?:$/.test(location.protocol);
      ports.denied=opaque;
      if (opaque) lastReason='opaque preview';
      const look:PointerLook=createPointerLook(canvas,{
        dragButton:1,maxDelta:maxMouseEvent,
        // Captured deltas are delivered by Kiln. Uncaptured mouse moves,
        // including a middle drag, are handled once on the canvas below.
        // Counting both would double the gain only while holding MMB.
        onMove:(dx,dy)=>{if (look.mode==='locked') turnBy(dx,dy);},
        onModeChange(mode,reason) {
          lastMode=mode;
          lastReason=reason;
          if (mode==='idle'&&reason!=='drag ended') mouseX=mouseY=0;
          if (mode==='locked') frame.clear();
          if (ready&&!ctx.screens.depth&&reason==='lock released') ctx.events.emit('input:unlock',{});
        },
      });
      const denied=()=>opaque||look.lockRefused;
      const freeLook=()=>ready&&focused&&denied()&&look.mode!=='locked'&&
        !ctx.loop.paused&&!ctx.screens.depth&&!ctx.flags.manual&&!ctx.env.mobile&&!document.hidden;
      const cursor=()=>{
        ports.denied=denied();
        const hidden=freeLook();
        if (hidden===freeCursor) return;
        canvas.toggleAttribute('data-free-look',hidden);
        freeCursor=hidden;
      };
      const mode=()=>look.mode==='idle'&&freeLook()?'free':look.mode;
      ports.pointer=look;
      ports.clear=()=>{
        a.endStep();
        mouseX=mouseY=0;
        claiming=false;
        frame.clear();
        c.clear();
      };
      const focus=()=>{
        if (ctx.screens.depth||ctx.flags.manual||ctx.raw.lastDevice==='gamepad'||ctx.env.mobile) return;
        canvas.focus({preventScroll:true});
        if (!denied()&&look.mode!=='locked') look.request();
        cursor();
      };
      ctx.scope.add(ctx.events.on('input:look',focus),'input/look gesture');
      ctx.scope.add(ctx.events.on('input:touch-look',(change:{x:number;y:number})=>turnBy(change.x,change.y)),'input/look touch');
      // An opaque sandbox is a normal hosting environment, not a fatal
      // condition. Never retry a known refusal on every primary click.
      // Some browsers reject the request promise but emit no DOM event;
      // begin() below synchronizes those on the next engine frame.
      ctx.scope.listen(document,'pointerlockchange',cursor);
      ctx.scope.listen(document,'pointerlockerror',cursor);
      const physical=(ev:MouseEvent)=>{
        if (!freeLook()) return false;
        const caps=(ev as MouseEvent&{sourceCapabilities?:{firesTouchEvents:boolean}}).sourceCapabilities;
        return !caps?.firesTouchEvents&&(!('pointerType' in ev)||ev.pointerType==='mouse');
      };
      const enter=(ev:MouseEvent)=>{
        if (physical(ev)) frame.enter();
      };
      const leave=(ev:MouseEvent)=>{
        if (!physical(ev)) return;
        const area=canvas.getBoundingClientRect();
        frame.leave(ev.clientX-area.left,ev.clientY-area.top,area.width,area.height);
      };
      // The browser may deliver a pair of out/leave events, a single
      // event, or no event at all across a process boundary. All three
      // use the same rate limit and watchdog; none is needed to turn.
      for (const event of ['pointerenter','mouseenter'])
        ctx.scope.listen(canvas,event,enter,{passive:true});
      for (const event of ['pointerout','pointerleave','mouseout','mouseleave'])
        ctx.scope.listen(canvas,event,leave,{passive:true});
      // Keep compatibility mouse events as the sole displacement path,
      // including during a middle drag. Pointer events only refresh the
      // timeout. Never add movement from both APIs.
      const heartbeat=(ev:MouseEvent)=>{
        if (physical(ev)) frame.activity();
      };
      for (const event of ['pointerdown','pointerup','pointermove','mousedown','mouseup'])
        ctx.scope.listen(canvas,event,heartbeat,{passive:true});
      ctx.scope.listen(canvas,'pointercancel',(ev:PointerEvent)=>{
        if (physical(ev)) frame.clear(true);
      },{passive:true});
      ctx.scope.listen(canvas,'mousemove',(ev:MouseEvent)=>{
        if (!physical(ev)) return;
        const area=canvas.getBoundingClientRect();
        frame.move(ev.clientX-area.left,ev.clientY-area.top,area.width,area.height,
          ev.movementX,ev.movementY,ev.buttons,ev.timeStamp);
        if (ev.movementX||ev.movementY) ctx.raw.lastDevice='keyboard';
      },{passive:true});
      ctx.scope.listen(canvas,'mousedown',(ev:MouseEvent)=>{
        if (ev.button===1&&freeLook()) ev.preventDefault();
        if (ev.button!==0||look.mode==='locked'||denied()||!ready||ctx.screens.depth) return;
        // The focus click grabs the pointer, it does not spend an attack.
        claiming=true;
        focus();
      });
      const away=()=>{
        focused=false;
        ports.clear();
        frame.clear(true);
        cursor();
      };
      ctx.scope.listen(window,'blur',away);
      ctx.scope.listen(window,'focus',()=>{focused=true;cursor();});
      ctx.scope.listen(document,'visibilitychange',()=>{
        // Clear both on departure and on return. A thawed page can get
        // only the visible transition after the browser discards a frame.
        away();
        if (!document.hidden) {focused=document.hasFocus();cursor();}
      });
      ctx.scope.listen(window,'resize',()=>frame.clear(true));
      ctx.scope.add(ctx.screens.onChange(({paused})=>{
        ports.clear();
        ctx.raw.releaseAll();
        if (paused) look.release();
        cursor();
      }),'input/screen');
      ctx.scope.add(()=>{
        ready=false;
        cursor();
        frame.clear();
        ports.pointer=null;
        ports.denied=false;
        look.dispose();
      },'input/pointer');
      this.begin=()=>{
        ready=true;
        cursor();
        if (ctx.screens.depth||ctx.loop.paused) ports.clear();
        else if (freeLook()) frame.watch();
      };
      this.fixed=dt=>{
        if (ctx.screens.depth||ctx.loop.paused) {ports.clear();return;}
        if (claiming&&!a.down('attack')) claiming=false;
        const horizontal=a.value('yaw'),vertical=a.value('pitch');
        if (freeLook()) {
          if (ctx.raw.lastDevice==='keyboard') {
            frame.step(dt,horizontal,vertical);
            mouseX+=frame.dx;
            mouseY+=frame.dy;
          } else frame.clear();
        }
        const pitchScale=dt*turn*.788;
        const rawGain=sensitivity*mouseGain;
        c.yaw=-clamp(mouseX*rawGain,-1.114,1.114)
          -horizontal*(.42+.58*Math.abs(horizontal))*dt*turn;
        c.pitch=(-clamp(mouseY*rawGain,-.813,.813)
          -vertical*(.423+.577*Math.abs(vertical))*pitchScale)*inverted;
        mouseX=mouseY=0;
        c.forward=a.value('forward');
        c.strafe=a.value('strafe');
        c.crouch=a.down('crouch');
        c.grapple=a.down('grapple');
        c.dash=a.down('dash');
        c.attacking=!claiming&&a.down('attack');
        c.jumpPressed=a.stepPressed('jump');
        c.dashPressed=a.stepPressed('dash');
        c.dashReleased=a.stepReleased('dash');
        c.grapplePressed=a.stepPressed('grapple');
        c.grappleReleased=a.stepReleased('grapple');
        c.attackPressed=!claiming&&a.stepPressed('attack');
        c.thrustPressed=a.stepPressed('thrust');
        c.parryPressed=a.stepPressed('parry');
        c.inspectPressed=a.stepPressed('inspect');
        c.retry=a.stepPressed('retry');
      };
      // Report the values actually used in fixed(), not another read
      // of the options store. A disconnected change listener must not
      // look like a working sensitivity or inversion control.
      this.state=()=>({mode:mode(),refused:denied(),opaque,reason:lastReason,lastMode,device:ctx.raw.lastDevice,
        free:{...frame.state(),active:freeLook(),cursorHidden:freeCursor},
        aim:{sensitivity,turnRate:turn/DEG,invert:inverted<0},
        scripted:a.scripted,bindings:a.bindings(),last:{...c}});
      this.text=()=>denied()?'Move the mouse to look. Hold at an edge to keep turning.':look.mode==='locked'?
        'Mouse captured. Escape to pause.':'Click to take control. Right stick or arrows to look.';
      this.commands={
        bind:(name:string,code:string,slot:'bindings'|'neg'|'pos'='bindings')=>rebind(ctx,name,slot,code),
        resetBindings:()=>{
          a.resetBindings();
          ctx.store.set('bindings',a.bindings());
          ctx.events.emit('input:bindings',{});
          return a.bindings();
        },
        clear:()=>{
          a.stopScript();
          ctx.raw.releaseAll();
          ports.clear();
          return true;
        },
      };
      this.reset=ports.clear;
    },
  });
}
