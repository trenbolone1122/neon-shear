import {describe,it,expect} from 'vitest';
import {ExclusiveClock} from '../../src/perf/cpuPhases';
import {fresh} from '../../src/perf/marks';

describe('CPU camera attribution',()=>{
  it('subtracts a nested light from the outer camera without losing a nested queue write',()=>{
    const f=fresh(45,45,901,'fight',0,0);
    let t=0;
    const mark=new ExclusiveClock(()=>t);
    mark.enter(f,'post');
    t=1;mark.enter(f,'main');
    t=3;mark.enter(f,'shadow');
    t=4;mark.enter(f,'write');
    t=6;mark.leave(f);
    t=7;mark.leave(f);
    t=10;mark.leave(f);
    t=12;mark.leave(f);
    expect(mark.depth).toBe(0);
    expect(f.cpu).toEqual({post:3,main:5,shadow:2,write:2});
    expect(Object.values(f.cpu).reduce((a,b)=>a+b,0)).toBe(12);
  });
  it('counts both sorts, rejects unbalanced hooks and ignores gaps outside probes',()=>{
    const f=fresh(4,8,46,'surf',0,0);
    let t=0;
    const mark=new ExclusiveClock(()=>t);
    expect(()=>mark.leave(f)).toThrow(/underflow/);
    t=12;mark.enter(f,'sort');t=14;mark.leave(f);
    t=61;mark.enter(f,'sort');t=64;mark.leave(f);
    expect(f.cpu.sort).toBe(5);
    expect(f.amounts.sort).toBe(2);
    expect(mark.depth).toBe(0);
  });
});
