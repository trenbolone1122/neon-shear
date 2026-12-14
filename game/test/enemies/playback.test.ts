import {describe,it,expect} from 'vitest';
import {readFileSync} from 'node:fs';
import {Quaternion,Vector3} from 'three/webgpu';
import {validate,type Blueprint,type Chassis} from '../../src/enemies/data';
import {Joints} from '../../src/enemies/joints';
import {MotionBank,type CaptureManifest,type CaptureTrack,type Beat} from '../../src/enemies/capture';
import {Playback} from '../../src/enemies/playback';
import {Articulation} from '../../src/enemies/motion';
import type {WorldApi} from '../../src/shared/contracts';

const v=(x=0,y=0,z=0)=>new Vector3(x,y,z);
const up=v(0,1,0);
/** Synthetic motions ONLY exercise decoding, blending, wrap and marker
 * precision. Never use these fixtures as evidence for retarget quality.
 * Use the production hierarchy to catch parent-order or scale errors. */
function build() {
  const spec:Blueprint=JSON.parse(readFileSync('public/assets/enemies/brute.json','utf8'));
  const joints=spec.joints.map(j=>j.name);
  const stride=joints.length*4+6;
  const count=61,slot=count*stride;
  const data=new Float32Array(slot*4);
  const manifest:CaptureManifest={version:1,role:spec.role,joints,stride,fps:60,clips:{}};
  const add=(id:string,index:number,x:number,z:number,yaw:number,loop:boolean)=>{
    const offset=index*slot;
    const track:CaptureTrack=manifest.clips[id]={
      frames:count,duration:1,loop,offset,distance:Math.hypot(x,z),
      plants:{L:[[0,.299],[.886,1]],R:[[.46,.754]]},steps:[[.46,'R'],[.886,'L']],
      events:loop?{}:{wind:0,lock:.401,active:.524,contact:.615,close:.741,recover:.833,end:1},
    };
    for (let i=0;i<count;i++) {
      const f=i/60,k=offset+stride*i;
      data.set([.03*f,1.008-.079*f,.097*index,x*f,z*f,yaw*f],k);
      for (let j=0;j<joints.length;j++) {
        const q=new Quaternion().setFromAxisAngle(up,index*.114+j*.001+f*.192);
        // A sign discontinuity is a valid export. Taking the long arc
        // here would swing a forearm backwards through its own shoulder.
        data.set(q.toArray().map(n=>i%2?-n:n),k+6+j*4);
      }
    }
    return track;
  };
  add('walk',0,0,1,0,true);
  add('left',1,1,0,0,true);
  add('turnL90',2,0,1,Math.PI/2,true);
  const a=add('attackA',3,0,.51,0,false);
  manifest.clips.slam={...a};
  const bytes=new Uint8Array(data.buffer);
  const rig=new Joints();
  const kit={spec,index:validate(spec,'brute')} as Chassis;
  rig.setup(kit,v(7,.418,3.4),Math.PI);
  return {spec,rig,manifest,bytes,data,make:()=>new MotionBank(spec,manifest,bytes)};
}

describe('Warden captured tracks',()=>{
  it('validates actor order, complete ranges, aliases, plant intervals and quaternion normalization',()=>{
    const {manifest,make,data}=build();
    expect(make().clips.size).toBe(5);
    const first=manifest.joints[0];
    manifest.joints[0]='waist';
    expect(make).toThrow(/rig order/);manifest.joints[0]=first;
    manifest.clips.slam.offset-=4;
    expect(make).toThrow(/overlapping/);manifest.clips.slam.offset+=4;
    manifest.clips.left.plants.L[1][0]=-.13;
    expect(make).toThrow(/support/);manifest.clips.left.plants.L[1][0]=.886;
    manifest.clips.walk.events.lock=1.1;
    expect(make).toThrow(/outside/);delete manifest.clips.walk.events.lock;
    data[6]=Infinity;
    expect(make).toThrow(/rotation/);
  });
  it('reads absolute bind-space pelvis and the shortest local rotation before composing the skin once',()=>{
    const {rig,make,spec}=build();
    const p=new Playback(make(),'walk');
    p.advance(1/120);p.apply(rig);rig.build();
    expect(rig.get('root').p.y).toBeCloseTo(1.008-.079/120,6);
    const j=rig.index.elbow_R;
    expect(rig.get('elbow_R').q.angleTo(new Quaternion().setFromAxisAngle(up,j*.001+.192/120))).toBeLessThan(1e-6);
    const point=rig.point('root',v());
    expect(point.y).toBeCloseTo(.418+spec.scale*(1.008-.079/120),6);
    const hammer=rig.point('hammer',v());
    const viaSkin=v(...spec.joints[rig.index.hammer].bind).applyMatrix4(rig.get('hammer').skin);
    expect(hammer.distanceTo(viaSkin)).toBeLessThan(1e-8);
  });
  it('fires each event at the first actual fixed sample, including a zero-time warning and a paused end',()=>{
    const p=new Playback(build().make(),'attackA');
    const entries:[Beat,number][]=[];
    for (let i=0;i<=151;i++) p.advance(i?1/120:0,1,name=>entries.push([name,i]));
    expect(entries).toEqual([['wind',0],['lock',49],['R',56],['active',63],['contact',74],
      ['close',89],['recover',100],['L',107],['end',120]]);
    expect(p.finished).toBe(true);expect(p.mask).toBe(0);
    p.seek(.615);p.advance(0);p.advance(1/120);
    expect(p.mask).toBe(0);expect(p.seconds).toBeCloseTo(.615+1/120,8);
  });
  it('tracks across a turning seam and supports a constant-starting-direction root delta',()=>{
    const p=new Playback(build().make(),'turnL90');
    const marks:Beat[]=[];
    p.advance(1.5,1,name=>marks.push(name));
    expect(p.total.z).toBeCloseTo(1,6);
    expect(p.total.x).toBeCloseTo(.5,6);
    expect(p.cycles).toBe(1);
    expect(marks).toEqual(['R','L','R']);
    p.advance(.5);
    expect(p.total.yaw).toBeCloseTo(Math.PI,6);
    expect(p.total.x).toBeCloseTo(1,6);expect(p.total.z).toBeCloseTo(1,6);
    expect(p.supports('L')).toBe(true);
    p.restart('walk');p.advance(.75);
    const d=p.displacement(v(),-Math.PI*.5,1.52);
    expect(d.x).toBeCloseTo(.75*1.52,6);
    expect(d.z).toBeCloseTo(0,6);
  });
  it('continues both heads without firing the outgoing hit and is continuous through a blend interrupt',()=>{
    const p=new Playback(build().make(),'attackA');
    p.seek(.592);
    expect(p.cross('walk',.22)).toBe(true);
    const prior=p.pose.root.clone();
    const seen:Beat[]=[];
    p.advance(.06,1,name=>seen.push(name));
    expect(seen).not.toContain('contact');
    expect(p.pose.root.y).toBeLessThan(prior.y+.019);
    expect(p.blend).toBeGreaterThan(0);expect(p.blend).toBeLessThan(1);
    const at=p.pose.root.clone(),q=p.pose.q[15].clone();
    p.cross('left',.088,true);
    p.advance(0);
    expect(at.distanceTo(p.pose.root)).toBeLessThan(1e-6);
    expect(q.angleTo(p.pose.q[15])).toBeLessThan(1e-6);
    p.advance(.091);
    expect(p.blend).toBe(1);expect(p.name).toBe('left');
    expect(p.changes).toBe(2);
  });
});

describe('grade transfer on the public run',()=>{
  it('retains the sloped deck as the recovering K-41 sole rolls through vertical',()=>{
    const dir='public/assets/enemies/gunner';
    const spec:Blueprint=JSON.parse(readFileSync(dir+'.json','utf8'));
    const motion=new MotionBank(spec,JSON.parse(readFileSync(dir+'.motion.json','utf8')),
      readFileSync(dir+'.motion.bin'));
    const kit={spec,index:validate(spec,'gunner'),motion} as Chassis;
    // Same gradient as the exposed riser, localised to a single plane
    // so unrelated world changes cannot conceal a one-sample IK snap.
    const gradient=Math.tan(15.422*Math.PI/180);
    const slope:Pick<WorldApi,'groundHeight'>={groundHeight:(_x,z)=>z*gradient};
    const world=slope as WorldApi;
    const rig=new Joints();
    rig.setup(kit,v(),Math.PI-motion.get('run').bearing);
    const body=new Articulation(rig);
    body.setup('gunner',.012);
    const graph=body.captured;
    graph.lane('run',0);
    const knee=rig.get('knee_L');
    let worst=0,climb=0,peak=0;
    for(let tick=0;tick<=86;tick++) {
      const dt=tick?1/120:0;
      rig.remember();
      graph.lane('run',dt);
      rig.foot.add(graph.delta);
      rig.foot.y=world.groundHeight(rig.foot.x,rig.foot.z,rig.foot.y+.427)!;
      graph.record();
      body.animate(dt,world);
      if(tick>=74) {
        const delta=knee.pq.angleTo(knee.q)*180/Math.PI;
        if(delta>worst) {worst=delta;peak=tick;}
        climb+=graph.delta.z*gradient;
      }
    }
    expect(climb).toBeGreaterThan(.05);
    expect(worst,'K-41 left knee moved '+worst.toFixed(2)+'° at tick '+peak).toBeLessThan(14);
  });
});
