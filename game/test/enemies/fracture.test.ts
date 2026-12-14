import { beforeAll,afterEach,describe,it,expect } from 'vitest';
import R from '@dimforge/rapier3d-compat';
import * as T from 'three/webgpu';
import { Fracture,MASSES } from '../../src/combat/fracture';
import { Poses,cutSurface } from '../../src/enemies/armour';
import { Joints } from '../../src/enemies/joints';
import { buildIslands,type Chassis,type Blueprint,type Socket } from '../../src/enemies/data';
import { Layer,type WorldApi,type CutEvent } from '../../src/shared/contracts';

/** Small indexed test coupon. One main band and two distinct removable
 * covers. The full master and thousands of islands are exercised by
 * shots/enemies-break.json, not decoded in every Node test process. */
function sample():Chassis {
  const positions:number[]=[],attrs:number[]=[],idx:number[]=[],counts:number[]=[];
  const sockets:Socket[]=[];
  const index:Record<string,number>={};
  for (const [i,name] of ['frame','armour','shield'].entries()) {
    const g=new T.BoxGeometry(.294,.36,i===0?.237:.048).translate(.04,1.1,i*.227);
    const base=positions.length/3;
    positions.push(...g.getAttribute('position').array);
    for (let n=0;n<g.getAttribute('position').count;n++) attrs.push(i,0,255,0);
    for (const k of g.index!.array) idx.push(base+k);
    counts.push(g.index!.count/3);g.dispose();
    sockets.push({name,brk:name,brk_hp:1,brk_mass:4,brk_order:i,hurt:null,core:false,weak:false,
      p:[0,0,0],bind:[0,0,0],parent:i?0:-1});
    index[name]=i;
  }
  const spec={joints:sockets,scale:1} as Blueprint;
  return {spec,index,islands:buildIslands(Float32Array.from(positions),Uint32Array.from(idx),
    Uint8Array.from(attrs),counts,3),geometry:[],dispose(){}};
}

const hit:CutEvent={attack:'edge',point:new T.Vector3(.028,1.093,.07),swingId:1,speed:30,
  planeNormal:new T.Vector3(.511,.921,.019).normalize(),from:new T.Vector3(0,0,-1),
  edgeDir:new T.Vector3(.88,-.477,0).normalize()};
let dispose=()=>{};
function fixture() {
  const world=new R.World({x:0,y:-26,z:0});
  world.timestep=1/60;
  world.createCollider(R.ColliderDesc.cuboid(33,.2,33).setTranslation(0,-.2,0)
    .setCollisionGroups((Layer.WorldSolid<<16)|Layer.Debris));
  const kit=sample();
  const skeleton=new Joints();
  skeleton.setup(kit,new T.Vector3(),Math.PI);skeleton.build();
  const poses=new Poses(1),scene=new T.Scene();
  const caps=cutSurface(poses);
  const fx=new Fracture(0,{physicsWorld:world,rapier:R} as unknown as WorldApi,poses,scene,caps);
  const step=()=>{world.step();fx.step(world.timestep);fx.present(skeleton.count,1,null,0);};
  dispose=()=>{fx.dispose();poses.dispose();caps.dispose();world.free();};
  return {world,kit,skeleton,poses,fx,step};
}
beforeAll(async()=>{await R.init();});
afterEach(()=>dispose());
describe('Reversible mechanical release on shared Rapier step',()=>{
  it('reuses the same colliders through two cuts with independent transforms',()=>{
    const {world,kit,skeleton,poses,fx,step}=fixture();
    expect(world.bodies.len()).toBe(MASSES);
    const ids=fx.fragments.map(f=>f.body.handle);
    const path:number[]=[];
    for (let pass=0;pass<2;pass++) {
      fx.sever(kit,skeleton,hit,'frame',41);fx.present(3,0,null,0);
      // A whole shield is supported by its own arm cluster. Both signs
      // release independently of the two primary masses at the same cut.
      expect(fx.active).toBe(4);
      expect(fx.fragments.filter(f=>f.active).map(f=>[f.id,f.sign])).toEqual(
        [[0,1],[1,-1],[2,1],[3,-1]]);
      expect(fx.sections.islands).toBe(3);
      expect(fx.sections.overflow+fx.sections.openBands).toBe(0);
      expect(fx.caps.visible).toBe(true);
      const a=poses.row(0,0)*24,b=poses.row(0,0,1)*24;
      expect(poses.buffer[a+15]).toBe(1);expect(poses.buffer[b+15]).toBe(-1);
      expect(poses.buffer[a+13]).toBeCloseTo(0);expect(poses.buffer[b+13]).toBeCloseTo(0);
      for (let k=0;k<9;k++) step();
      expect(fx.displacement).toBeGreaterThan(.18);
      expect(Math.abs(poses.buffer[a+13]-poses.buffer[b+13])).toBeGreaterThan(.05);
      path.push(fx.displacement);
      for (let k=0;k<66;k++) step();
      for (const f of fx.fragments) if (f.active) {
        // A cover lying flat is only 22 mm from its own centre to the
        // floor; use its actual support size, not the chassis' thickness.
        const half=f.shape.halfExtents()!;
        expect(f.p.y).toBeGreaterThan(Math.min(half.x,half.y,half.z)-.004);
        expect(f.p.y).toBeLessThan(.53);
      }
      expect(fx.active).toBe(4);
      for (let k=0;k<180;k++) step();
      expect(fx.active).toBe(0);expect(fx.caps.visible).toBe(false);
      fx.reset();
      expect(fx.broken).toBe(0);
      expect(fx.fragments.map(f=>f.body.handle)).toEqual(ids);
    }
    expect(path[0]).toBeCloseTo(path[1],5);
  });
  it('first releases two armour groups, then cuts only the remaining body',()=>{
    const {kit,skeleton,fx,step}=fixture();
    fx.unplate(kit,skeleton,hit,93);
    expect(fx.killed).toBe(false);
    expect(fx.broken).toBe(6);
    expect(fx.active).toBe(2);
    for (let i=0;i<12;i++) step();
    const old=fx.fragments[10].p.clone();
    fx.sever(kit,skeleton,hit,'frame',11);
    expect(fx.killed).toBe(true);expect(fx.active).toBe(4);
    expect(fx.sections.islands).toBe(1);
    expect(fx.fragments[10].p.distanceTo(old)).toBe(0);
    step();
    expect(fx.fragments[10].p.distanceTo(old)).toBeGreaterThan(.001);
  });
  it('does not regenerate a missing plate when a streaming slot is reused',()=>{
    const {kit,skeleton,fx,step}=fixture();
    fx.unplate(kit,skeleton,hit,93);
    step();
    fx.reset();
    fx.resumeUnplated(kit);
    expect(fx.broken).toBe(6);
    expect(fx.active).toBe(0);
    fx.sever(kit,skeleton,hit,'frame',11);
    expect(fx.sections.islands).toBe(1);
    expect(fx.active).toBe(2);
    expect(fx.fragments[10].active||fx.fragments[11].active).toBe(false);
    expect(fx.sections.overflow+fx.sections.openBands).toBe(0);
  });
});
