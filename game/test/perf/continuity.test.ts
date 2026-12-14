import {describe,it,expect} from 'vitest';
import {Box3,PerspectiveCamera,Vector3} from 'three/webgpu';
import {DetailBlend,blendAt,prepareAt,keepsRank,watchChanges,observeChange} from '../../src/perf/continuity';
import {Projection,blocks,oldTransmission,PopAudit} from '../../src/perf/visibility';

describe('Visibility contracts',()=>{
  it('gives every screen location exactly one owner when a tier reverses',()=>{
    const b=new DetailBlend(.175).reset(2);
    for (const target of [1,1,1,1,1,2,2,1,2,2,2,2,2,2,2,2,2]) {
      b.step(target,1/60);
      for (let i=0;i<256;i++) {
        const rank=(i+.5)/256;
        expect(Number(keepsRank(b.weight(1),rank))+Number(keepsRank(b.weight(2),rank))).toBe(1);
      }
    }
    expect(b.primary).toBe(2);
    expect(b.secondary).toBe(-1);
  });
  it('does not evict a visible slot on a third request, hitch or unready target',()=>{
    const b=new DetailBlend().reset(2);
    b.step(1,.1,false);
    expect(b.weight(2)).toBe(1);
    b.step(1,1);
    expect(Math.abs(b.weight(2))).toBeGreaterThan(.8);
    b.step(0,1/60);
    expect(b.weight(2)).not.toBe(0);
    expect(b.weight(0)).toBe(0);
    for (let i=0;i<40;i++) b.step(0,1/60);
    expect(b.weight(0)).toBe(1);
    expect(b.active).toBe(false);
    expect(prepareAt(39)-blendAt(39)).toBeCloseTo(.4*60);
    expect(blendAt(39)-39).toBeGreaterThan(.175*60);
  });
  it('logs only a change, unhooks observers and never subscribes twice',()=>{
    let n=0;
    const stop=watchChanges(()=>{n++;});
    expect(()=>watchChanges(()=>{})).toThrow();
    const record=(before:number)=>observeChange('sash','lod',before,2,{x:0,y:0,z:0},1,.14);
    record(2);record(1);stop();record(0);
    expect(n).toBe(1);
  });
  it('conservatively clips near-plane straddles; never rejects a partial silhouette',()=>{
    const cam=new PerspectiveCamera(90,1,.1,500);
    const p=new Projection(100,100).use(cam);
    const target=new Box3(new Vector3(-1,-1,-11),new Vector3(1,1,-10));
    expect(p.project(target).pixels).toBe(100);
    const wall=new Box3(new Vector3(-2,-2,-6),new Vector3(2,2,-5));
    expect(blocks(cam.position,target,wall)).toBe(true);
    wall.max.x=.05;
    expect(blocks(cam.position,target,wall)).toBe(false);
    target.max.z=1;
    expect(p.project(target).pixels).toBe(10000);
    target.min.z=.01;
    expect(p.project(target).pixels).toBe(0);
  });
  it('a visible abrupt switch fails, while a real fade or fully opaque volume passes',()=>{
    const audit=new PopAudit([],d=>d>=205?0:oldTransmission(d));
    audit.eye.use(new PerspectiveCamera(72,16/9,.06,640));
    audit.add('door','visibility',0,1,{x:0,y:1,z:-46},2,0);
    audit.add('exit','visibility',0,1,{x:0,y:1,z:-46},2,.175);
    audit.add('tower','lod',0,1,{x:0,y:1,z:-217},8,0);
    expect(audit.changes.map(x=>x.flag)).toEqual([true,false,false]);
  });
});
