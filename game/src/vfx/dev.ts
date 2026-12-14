import { button,createGame,defineModule } from 'kiln-engine';
import { createWorldModule } from '../world';
import { createPostModule } from '../post';
import { services } from '../shared/contracts';
import { bindStudio,type StudioView } from '../enemies/studio';
import type { Context } from '../enemies/data';
import { createVfxModule,type Effects } from './index';
import { Stand } from './stand';
import { Score,takes } from './score';
import { names } from './cues';

const actions={
  next:button('ArrowRight'),back:button('ArrowLeft'),restart:button('KeyR'),
  repeat:button('Space'),motion:button('KeyM'),hud:button('KeyH'),
};
const reel=defineModule<Context>({
  name:'reel',requires:['world','vfx'],
  async init(ctx) {
    const view=ctx.render as StudioView;
    const fx=services.vfx as Effects;
    const subject=new Stand(services.world!,view);
    ctx.scope.add(()=>subject.dispose(),'optical review / subject');
    await subject.prepare(ctx);
    const score=new Score(fx,subject,view);
    const slate=document.getElementById('slate')!;
    slate.hidden=!!ctx.flags.nohud;
    let previous='';
    function print() {
      if (slate.hidden) return;
      const current=score.take;
      const text=String(takes.indexOf(current)+1).padStart(2,'0')+' / '+takes.length+'    '+current.title+
        '    •    '+score.observed.size+' / '+names.length+' CUES\n'+
        '← →   VIEW     R   REPLAY     SPACE   '+(score.cycle?'REPEAT':'CYCLE')+
        '     M   MOTION '+(fx.signal.motion?'ON':'OFF')+'     H   HIDE';
      if (previous!==text) {slate.textContent=text;previous=text;}
    }
    function open(id:string,cycle=false) {
      const ok=score.begin(id,cycle);
      if (ok) print();
      return ok;
    }
    open(takes[0].id,!ctx.flags.manual);
    subject.prime();
    this.fixed=dt=>{
      const actions=ctx.actions;
      const change=+actions.stepPressed('next')-+actions.stepPressed('back');
      if (change) score.skip(change);
      if (actions.stepPressed('restart')) score.begin(score.take.id,score.cycle);
      if (actions.stepPressed('repeat')) score.cycle=!score.cycle;
      if (actions.stepPressed('motion')) fx.signal.setMotion(fx.signal.motion>0?0:1);
      if (actions.stepPressed('hud')) slate.hidden=!slate.hidden;
      if (!score.cycle&&!ctx.flags.manual&&score.frame>=score.take.frames) score.begin(score.take.id);
      score.step(dt);
    };
    this.render=alpha=>{score.draw(ctx.loop.manual?1:alpha);print();};
    this.state=()=>score.state();
    this.reset=()=>score.reset();
    this.text=()=>score.take.title+' at step '+score.frame+'. '+score.observed.size+' effects reviewed.';
    this.commands={
      open,
      reset:()=>{score.reset();return true;},
      takes:()=>takes.map(t=>({title:t.title,id:t.id,frames:t.frames})),
      motion:(gain:number)=>{fx.signal.setMotion(gain);return fx.signal.motion;},
    };
  },
});
await createGame({name:'NEON SHEAR',seed:'sluice',fixedDt:1/120,maxSteps:12,actions,
  modules:[createWorldModule(),createVfxModule(),reel,createPostModule()],render:bindStudio});
