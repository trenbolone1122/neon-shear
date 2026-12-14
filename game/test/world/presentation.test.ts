import {expect,it} from 'vitest';
import {boundFrames} from '../../src/world/presentation';

it('accumulates time, not obsolete WebGPU frames, while both slots are busy',async()=>{
  let next=0;
  const scheduled=new Map<number,(time:number)=>void>();
  const display=(time:number)=>{
    const previous=Array.from(scheduled.values());
    scheduled.clear();
    for(const cb of previous) cb(time);
  };
  const host={
    requestFrame(cb:(t:number)=>void){scheduled.set(++next,cb);return next;},
    cancelFrame(i:number){scheduled.delete(i);},
  };
  const callbacks:(()=>void)[]=[];
  const queue={onSubmittedWorkDone(){return new Promise<void>(resolve=>callbacks.push(resolve));}};
  const loop={host,clock:{frame:0},manual:false},times:number[]=[];
  const request=host.requestFrame,cancel=host.cancelFrame;
  const relay=boundFrames(loop,queue,2);
  let id=0;
  function tick(time:number){
    id=host.requestFrame(tick);
    if(loop.manual) return;
    loop.clock.frame++;
    times.push(time);
  }
  id=host.requestFrame(tick);
  for(const t of [0,16,32,48]) display(t);
  expect(times).toEqual([0,16]);
  expect(relay.stats()).toEqual({pending:2,peak:2,waiting:2,limit:2});
  callbacks.shift()!();await Promise.resolve();
  display(64);display(80);
  expect(times).toEqual([0,16,64]);
  loop.manual=true;display(96);display(112);
  expect(callbacks.length).toEqual(2);
  loop.manual=false;
  host.cancelFrame(id);
  callbacks.shift()!();await Promise.resolve();
  display(128);
  expect(times).toEqual([0,16,64]);
  expect(scheduled.size).toBe(0);
  relay.dispose();
  expect(host.requestFrame).toBe(request);expect(host.cancelFrame).toBe(cancel);
});
