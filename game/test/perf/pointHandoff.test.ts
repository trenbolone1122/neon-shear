import {describe,expect,it} from 'vitest';
import {PointHandoff} from '../../src/perf/pointHandoff';

describe('physical point-light handoff',()=>{
  it('cannot reassign a powered lamp and includes a zero sample',()=>{
    const slots=new PointHandoff(16);
    let power=23.343;
    for (let i=0;i<11;i++) {
      expect(slots.hold(4,power,1/60)).toBe(true);
      expect(slots.level[4]).toBeLessThan(power);
      power=slots.level[4];
      expect(slots.retiring(5)).toBe(false);
    }
    expect(power).toBe(0);
    expect(slots.hold(4,power,1/60)).toBe(false);
    expect(slots.retiring(4)).toBe(false);
  });
  it('resumes from the visible gain on reversal, not from the first departure',()=>{
    const slots=new PointHandoff(1);
    slots.hold(0,30,.03);
    slots.hold(0,slots.level[0],.03);
    const partial=slots.level[0];
    slots.cancel(0);
    slots.hold(0,partial,0);
    expect(slots.level[0]).toBe(partial);
    expect(slots.level[0]).toBeLessThan(30);
  });
  it('accepts covered cuts but never a one-frame fade on an ordinary long tick',()=>{
    const slots=new PointHandoff(2);
    expect(slots.hold(1,27,.199)).toBe(true);
    expect(slots.level[1]).toBeGreaterThan(22);
    expect(slots.hold(1,22,1)).toBe(false);
    expect(slots.retiring(1)).toBe(false);
    expect(slots.hold(1,0,.001)).toBe(false);
  });
});
