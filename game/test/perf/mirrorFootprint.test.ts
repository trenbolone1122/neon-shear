import {describe,it,expect} from 'vitest';
import {Matrix4,RenderTarget,Vector2,Vector4} from 'three/webgpu';
import {MirrorFootprint} from '../../src/perf/mirrorFootprint';

describe('matched planar sample footprints',()=>{
  it('leaves native projections and subpixel rays completely untouched',()=>{
    const grid=new MirrorFootprint(),size=new Vector2(1920,1080);
    const p=new Matrix4().makePerspective(-.1,.3,.4,-.7,.1,600);
    const original=p.clone();
    grid.configure(1,true);
    grid.fit(size);grid.project(p.elements);
    expect(p.equals(original)).toBe(true);
    expect(grid.fraction.value.toArray()).toEqual([1,1]);
    expect(grid.offset.value.toArray()).toEqual([0,0]);
    expect(grid.bias.value).toBe(0);
  });
  it('matches active UVs even on odd extents, off-axis frusta and edge lookups',()=>{
    const g=new MirrorFootprint();
    for(const align of [1,16,32])for(const [w,h] of [[1440,810],[1441,811],[1081,623]]) {
      const size=new Vector2(w,h);
      const p=new Matrix4().makePerspective(-.1,.3,.4,-.7,.1,600);
      const original=p.clone();
      g.configure(.75,true,align);
      g.fit(size);g.project(p.elements);
      expect(size.x%align).toBe(0);expect(size.y%align).toBe(0);
      expect(g.bias.value).toBeCloseTo(-.41503749927884);
      for(const point of [new Vector4(-.1,.4,-.1,1),new Vector4(.5,-7,-6,1),new Vector4(0,0,-5,1)]) {
        const u=point.clone().applyMatrix4(original),v=point.clone().applyMatrix4(p);
        const sx=(.5+u.x/u.w*.5)*g.fraction.value.x+g.offset.value.x;
        const sy=(.5-u.y/u.w*.5)*g.fraction.value.y+g.offset.value.y;
        expect(sx).toBeCloseTo(.5+v.x/v.w*.5,12);
        expect(sy).toBeCloseTo(.5-v.y/v.w*.5,12);
        expect(v.z).toBe(u.z);expect(v.w).toBe(u.w);
      }
    }
  });
  it('extends the x/y scissor, clamps to real texels, never shrinks valid coverage',()=>{
    const g=new MirrorFootprint(),size=new Vector2(1440,810);
    g.configure(.75,true,32);g.fit(size);
    expect(size.toArray()).toEqual([1440,832]);
    const t=new RenderTarget(size.x,size.y);
    t.scissorTest=true;t.scissor.set(80,210,1200,622);
    g.guard(t);
    expect(t.scissor.toArray()).toEqual([80,199,1200,633]);
    t.dispose();
  });
  it('uses one octave less reduction at half size and a separately controlled minimum',()=>{
    const g=new MirrorFootprint();
    g.configure(.5,true,1,.75);
    expect(g.bias.value).toBe(-1);
    expect(g.floor.value).toBe(.75);
    expect(()=>g.configure(0,true)).toThrow();
    expect(()=>g.configure(.75,true,17)).toThrow();
  });
});
