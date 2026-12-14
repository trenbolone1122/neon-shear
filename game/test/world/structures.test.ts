import { describe,expect,it } from 'vitest';
import { V } from '../../src/world/blueprint';
import { makeDistrict } from '../../src/world/district';
import { Press } from '../../src/world/fabricator';
import { cables,tubeShell } from '../../src/world/suspension';
import { rainShadow } from '../../src/lighting/rain-shadow';
import { at,bankLow,bankOffset } from '../../src/world/blueprint';

describe('District manufacturing',()=>{
  it('gives suspended skins a continuous weave and opposite lining normals',()=>{
    const b=new Press();
    const bend=(i:number,j:number):[number,number,number]=>[i*.5,j*.5,.18*Math.cos(i*.7)*Math.sin(j*.4)];
    b.cloth(8,3,bend,4,1.5).cloth(8,3,bend,4,1.5,true);
    const g=b.finish();
    try {
      const st=g.getAttribute('uv'),n=g.getAttribute('normal');
      expect(st.count).toBe(72);
      expect(g.index?.count).toBe(2*8*3*6);
      for (let i=0;i<36;i++) {
        if (i%9) expect(st.getX(i)).toBeGreaterThan(st.getX(i-1));
        if (i>=9) expect(st.getY(i)).toBeGreaterThan(st.getY(i-9));
        expect(n.getX(i)).toBeCloseTo(-n.getX(i+36),6);
        expect(n.getY(i)).toBeCloseTo(-n.getY(i+36),6);
        expect(n.getZ(i)).toBeCloseTo(-n.getZ(i+36),6);
      }
    } finally { g.dispose(); }
  });
  // Keep a failure local to one route region. The three independent
  // inspections cover every installed section, including any extension
  // of the final district. No change to the default five-second guard.
  for(const [start,end] of [[0,35],[35,70],[70,Infinity]]) it('presses installed cable spans including 2-point lift links from section '+start,()=>{
    const city=makeDistrict(489935321);
    expect(city.wiring.some(run=>run.path.length===2 && run.clamps>=2)).toBe(true);
    expect(city.wiring.some(run=>run.path.length>20 && run.clamps>=4)).toBe(true);
    for (const section of city.sections.slice(start,end)) {
      if (!city.wiring.some(run=>run.section===section.id)) continue;
      const b=new Press();
      cables(city,section,b);
      const g=b.finish();
      expect(g.index?.count).toBeGreaterThan(0);
      expect(Number.isFinite(g.boundingSphere!.radius)).toBe(true);
      expect(g.getAttribute('normal').array.every(Number.isFinite)).toBe(true);
      g.dispose();
    }
  });
  it('rejects degenerate conduit hulls at placement time',()=>{
    expect(()=>tubeShell([V()],.1)).toThrow();
    expect(()=>tubeShell([V(),V(1,1,0),V(1,1,0)],.1)).toThrow();
    expect(()=>tubeShell([V(),V(1,1,0)],0)).toThrow();
  });
  it('shelters enclosed halls but leaves open street and curved drains exposed',()=>{
    const city=makeDistrict(70317);
    const sky=rainShadow(city);
    try {
      for (const q of city.sections) {
        const roof=q.solids.find(s=>s.feature==='roof');
        if (!roof) continue;
        const c=roof.origin;
        expect(sky.heightAt(c.x,c.z)).toBeGreaterThan(c.y+roof.size.y*.5-.055);
      }
      expect(sky.heightAt(0,0)).toBeCloseTo(0,1);
      const bank=city.sections[46],t=.49;
      const p=at(bank,bankOffset(bank,t),0,t*bank.length);
      expect(Math.abs(sky.heightAt(p.x,p.z)-bank.origin.y-bankLow(bank,t))).toBeLessThan(.123);
      expect(sky.faces).toBeGreaterThan(1400);
    } finally {sky.texture.dispose();}
  });
});
