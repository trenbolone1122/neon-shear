import {describe,it,expect} from 'vitest';
import {drive,type Leg} from '../../src/perf/route';
import {patch,undoAll,type Undo} from '../../src/perf/marks';

describe('Performance capture controls',()=>{
  it('dispatches every cue on its fixed tick regardless of frames per time step',()=>{
    const legs:Leg[]=[
      {title:'a',ticks:13,cues:[
        {tick:0,input:{forward:1}},
        {tick:5,call:['player.attack','slashR']},
        {tick:5,input:{jump:1}},
        {tick:11,input:{jump:0}}]},
      {title:'b',ticks:9,cues:[{tick:0,call:['world.teleport',6]},{tick:1,input:{forward:1}}]}
    ];
    function run(schedule:number[]) {
      const clock={step:0};
      const events:string[]=[];
      const log=(s:string)=>{events.push(clock.step+':'+s);return true;};
      const ctx={loop:{clock},modules:{commands:()=>({
        'player.attack':(v:string)=>log(v),
        'world.teleport':(v:number)=>log('cp'+v),
        'ui.restart':()=>log('restart')
      })},actions:{inject:(name:string,v:number)=>log(name+'='+v),update:()=>{},clearInjected:()=>log('clear')}};
      const route=drive(ctx,legs);
      let i=0;
      while (!route.done&&clock.step<40) {
        const ticks=schedule[i++%schedule.length];
        for (let tick=0;tick<ticks;tick++) {clock.step++;route.step();}
      }
      expect(route.length).toBe(22);
      expect(route.failures).toEqual([]);
      return events;
    }
    expect(run([1])).toEqual(['1:clear','1:forward=1','6:slashR','6:jump=1','12:jump=0',
      '14:clear','14:restart','14:cp6','15:forward=1']);
    expect(run([1])).toEqual(run([1,0,7,12,4]));
  });
  it('returns borrowed hooks to their prototype, including nested replacements',()=>{
    const object=Object.create({answer(){return 19;}});
    const hooks:Undo[]=[];
    patch(object,'answer',prior=>()=>prior()+1,hooks);
    patch(object,'answer',prior=>()=>prior()*2,hooks);
    expect(object.answer()).toBe(40);
    undoAll(hooks);
    expect(Object.hasOwn(object,'answer')).toBe(false);
    expect(object.answer()).toBe(19);
  });
});
