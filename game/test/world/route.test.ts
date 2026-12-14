import { describe, expect, it } from 'vitest';
import { planRoute } from '../../src/world/route';
import { inspect } from '../../src/world/validate';
import { at } from '../../src/world/blueprint';

describe('Sluice Twelve • route acceptance',()=>{
  it('resolves every timing, aperture, nav and manifold constraint for independently seeded runs',()=>{
    for (const seed of [70317,0,17,998845,0xffffffff]) {
      const plan=planRoute(seed), report=inspect(plan);
      expect(report.issues,JSON.stringify(report)).toEqual([]);
      expect(report.maxSpacing).toBeLessThanOrEqual(60);
      expect(report.banks).toBeGreaterThanOrEqual(12);
      expect(report.sideGaps).toEqual(plan.branches.length);
      expect(report.wallGaps).toBeGreaterThanOrEqual(6);
      expect(report.grappleGaps).toBeGreaterThanOrEqual(5);
      expect(report.mainMetres).toBeGreaterThanOrEqual(2000);
    }
  });
  it('does not let the validator pass a damaged build',()=>{
    const plan=planRoute(41);
    const wall=plan.sections.find(q=>q.type==='wall')!;
    wall.solids[0].size.y=1;
    const jump=plan.sections.find(q=>q.type==='jump')!;
    jump.length=15;
    plan.checkpoints[2].distance+=61;
    plan.enemySpawns[0].position=at(jump,0,0,2);
    plan.killVolumes.shift();
    const bank=plan.sections.find(q=>q.type==='surf')!;
    bank.solids[0].geometry!.positions[3]+=1;
    const result=inspect(plan);
    expect(result.valid).toBe(false);
    const reasons=result.issues.join(' · ');
    for (const failure of ['interval','fall recovery','jump outside','wall-run','drain seam','Spawn']) {
      expect(reasons).toContain(failure);
    }
  });
  it('is deterministic but not a static mesh baked for one seed',()=>{
    const a=planRoute(332), b=planRoute(332), c=planRoute(333);
    expect(a.enemySpawns).toEqual(b.enemySpawns);
    expect(a.enemySpawns).not.toEqual(c.enemySpawns);
    expect(a.sections.map(x=>x.curve)).not.toEqual(c.sections.map(x=>x.curve));
    expect(a.checkpoints.map(x=>x.position)).toEqual(c.checkpoints.map(x=>x.position));
  });
});
