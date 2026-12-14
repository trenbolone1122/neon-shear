import { button, createGame, defineModule } from 'kiln-engine';
import { createPostModule } from '../post';
import { createShearView, type Context, type View } from './render';
import { MotionDeck, Inspection, type InspectRequest, type InspectStop } from './motion';
import { Foley } from '../audio/foley';

const stage=defineModule<Context>({
  name:'viewmodel',
  init(ctx) {
    const view=ctx.render as View;
    const {vm,camera}=view;
    let raised=true;
    let moving=false;
    let parked=false;
    let time=0;
    const sound=new Foley(ctx);
    const rng=ctx.rng.fork('vm-inspect');
    const deck=new MotionDeck(vm.atlas,'idle',(e,name)=>{
      sound.cue(e);
      ctx.events.emit('viewmodel:cue',{clip:name,event:e});
    });
    const inspection=new Inspection(deck,()=>rng.next());
    const label=document.getElementById('label')!;
    label.hidden=!!ctx.flags.nohud;
    const show=(key:string)=>{
      if (!vm.setCalibration(key)) return false;
      inspection.cancel('reset','idle',0);
      moving=parked=false;
      camera.fov=vm.book.fov;
      camera.quaternion.identity();
      camera.updateProjectionMatrix();
      raised=key==='inspect';
      label.textContent=(raised?'ATELIER 17':'TRAVERSAL')+'   /   TAB   POSE   /   '+ctx.actions.prompt('inspect')+'   INSPECT';
      return true;
    };
    const begin=(variant:InspectRequest='auto')=>{
      if (!inspection.request(time,'skate',false,variant)) return false;
      moving=true;
      parked=false;
      label.textContent='NIGHTGLASS   /   '+inspection.variant?.slice(7).toUpperCase();
      return true;
    };
    const cancel=(cause:InspectStop='reset')=>{
      parked=false;
      return inspection.cancel(cause,'idle',.079);
    };
    const seek=(clip:string,seconds:number)=>{
      if (!(clip in vm.atlas.manifest.clips)||!Number.isFinite(seconds)) return false;
      cancel('reset');
      if (vm.atlas.clip(clip).kind==='inspection') begin(clip as InspectRequest);
      else deck.play(clip,0);
      deck.seek(seconds);
      moving=parked=true;
      return true;
    };
    show('inspect');
    this.fixed=(dt)=>{
      time+=dt;
      if (ctx.actions.stepPressed('pose')) show(raised?'ready':'inspect');
      if (ctx.actions.stepPressed('inspect')) begin();
      if (ctx.actions.stepPressed('attack')) cancel('attack');
      if (ctx.actions.stepPressed('dash')) cancel('dash');
      if (ctx.actions.stepPressed('jump')) cancel('jump');
      if (!moving||parked) return;
      deck.advance(dt);
      if (inspection.active&&deck.done) {
        inspection.cancel('complete','idle',.08);
        label.textContent='READY   /   '+ctx.actions.prompt('inspect')+'   INSPECT';
      }
    };
    this.render=(alpha)=>{
      if (!moving) return;
      vm.animate(deck,ctx.loop.manual||parked?1:alpha);
      if (!view.pinned) {
        camera.fov=vm.book.fov+vm.optics.fov*.68;
        camera.rotation.set(vm.optics.pitch*Math.PI/180,0,vm.optics.roll*Math.PI/180,'YXZ');
        camera.updateProjectionMatrix();
      }
    };
    this.commands={
      pose:show,
      inspect:begin,
      cancel,
      seek,
      play:(clip:string,offset=0)=>{
        if (!seek(clip,offset)) return false;
        parked=false;
        return true;
      },
      bindInspect:(code:string)=>{
        if (!/^(Key[A-Z]|Pad\d{1,2}|Mouse\d|Digit\d)$/.test(code)) return false;
        const conflicts=ctx.actions.rebind('inspect','bindings',code.startsWith('Pad')?1:0,code);
        ctx.store.set('bindings',ctx.actions.bindings());
        return conflicts;
      },
      energy:(v:number)=>{vm.setEnergy(Number(v));return vm.state().hdrEdge;},
      visible:(v:boolean)=>{vm.root.visible=v;return v;},
    };
    this.state=()=>({...vm.state(),motion:deck.state(),inspect:inspection.state(),
      audio:sound.state(),parked,bindings:ctx.actions.bindings().inspect.bindings});
    this.text=()=>{
      const s=vm.state();
      return 'Atelier 17. '+s.pose+', '+s.bones+' joints, '+(s.arms+s.prop)+' first-person triangles. '+
        'Socket deviation '+(s.bindError*1000).toFixed(5)+' mm. Emission '+s.hdrEdge.toFixed(2)+'.';
    };
  },
});

await createGame({
  name:'NEON SHEAR | Atelier 17',
  settings:{
    bloom:{type:'number',default:.38,min:0,max:1,step:.01},
    volume:{type:'number',default:.82,min:0,max:1,step:.01},
    autoScale:{type:'bool',default:false},
  },
  actions:{pose:button('Tab','Pad2'),inspect:button('KeyF','Pad3'),
    attack:button('Mouse0','Pad7'),jump:button('Space','Pad0'),dash:button('ShiftLeft','Pad5')},
  fixedDt:1/120,
  modules:[stage,createPostModule()],
  render:c=>createShearView(c,true),
});
