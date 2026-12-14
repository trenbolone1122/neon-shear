import {readFileSync} from 'node:fs';
import {join} from 'node:path';
import {describe,expect,it} from 'vitest';
import {Matrix4,Quaternion,Vector3,type Mesh} from 'three/webgpu';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {MeshoptDecoder} from 'three/addons/libs/meshopt_decoder.module.js';
import {Joints} from '../../src/enemies/joints';
import {MotionBank,LocalPose,Travel,released,type Capture,type CaptureManifest,type Side} from '../../src/enemies/capture';
import {roleNames,validate,type Blueprint,type Chassis,type Role} from '../../src/enemies/data';
import {attackFor} from '../../src/enemies/attack';

const hz=120;
const root='public/assets/enemies';
const v=(x=0,y=0,z=0)=>new Vector3(x,y,z);
const up=v(0,1,0);
const toDegrees=180/Math.PI;
const legs=['L','R'] as const;
const mandatory=[
  'idleA','idleB','walk','run','left','right','back','alert',
  'turnL90','turnR90','turnL180','turnR180',
  'hitFront','hitBack','hitLeft','hitRight','parry','stagger','attackA',
];
const specific:Record<Role,string[]>={
  blade:['attackB','attackC','slash','lunge'],
  leaper:['prowl','crouch','swipe','launch','air','land'],
  shield:['bash','attackB','attackC','break','unplatedWalk','unplatedRun'],
  brute:['slam','patrol','attackB','swing','charge','roar','break'],
  gunner:['aim','fire','kneel','cover','peekL','peekR','relocate','brace'],
  sniper:['aim','fire','kneel','cover','peekL','peekR','relocate','brace'],
};
const number=(value:number)=>Math.round(value*10000)/10000;
const load=(role:Role)=>{
  const spec=JSON.parse(readFileSync(join(root,role+'.json'),'utf8')) as Blueprint;
  // This suite has no private audition path. The exact hierarchy and
  // samples are required in a clean build with no Blender sources.
  const stem=join(root,role+'.motion');
  const manifest=JSON.parse(readFileSync(stem+'.json','utf8')) as CaptureManifest;
  const bank=new MotionBank(spec,manifest,readFileSync(stem+'.bin'));
  const kit={spec,index:validate(spec,role),motion:bank} as Chassis;
  const rig=new Joints();
  const pose=new LocalPose(bank.count);
  const travel=new Travel();
  const at=(clip:Capture,time:number)=>{
    clip.sample(time,pose);
    pose.apply(rig);
    clip.travel(time,travel);
    // The Warden's exported centreline is +Z at world yaw PI.
    rig.yaw=Math.PI+travel.yaw;
    rig.foot.set(travel.x*spec.scale,0,travel.z*spec.scale);
    rig.build();
  };
  const mark=(name:string)=>{
    const point=spec.joints[kit.index[name]].emit;
    if (!point) throw Error('Socket has no physical binding: '+name);
    return rig.point(name,v(),...point);
  };
  const reset=()=>rig.setup(kit,v(),Math.PI);
  reset();
  return {kit,spec,bank,rig,at,mark,reset};
};

type Stage=ReturnType<typeof load>;

/** Read the evaluated anatomical lines; a rest-axis Euler value is not
 * a measure of stance. The orientation of two differently placed links
 * can make them look straight even with a large local quaternion. */
function posture(actor:Stage,clip:Capture,when:number) {
  actor.at(clip,when);
  const p=(name:string)=>actor.rig.point(name,v());
  const bend=(side:Side,a:string,b:string,c:string)=>{
    const start=p(a+'_'+side),joint=p(b+'_'+side),end=p(c+'_'+side);
    return joint.clone().sub(start).angleTo(end.sub(joint))*toDegrees;
  };
  const pelvis=p('root'),middle=p('shoulder_L').lerp(p('shoulder_R'),.5);
  const span=p('ankle_L').sub(p('ankle_R'));
  const chest=middle.clone().sub(pelvis);
  return {
    kneeL:bend('L','hip','knee','ankle'),kneeR:bend('R','hip','knee','ankle'),
    elbowL:bend('L','shoulder','elbow','wrist'),elbowR:bend('R','shoulder','elbow','wrist'),
    lean:Math.atan2(chest.z,chest.y)*toDegrees,
    width:span.x,stagger:span.z,height:pelvis.y,shoulderZ:middle.z,
    front:p('ankle_L'),rear:p('ankle_R'),
  };
}

class Hold {
  private readonly ankle=v();
  private readonly heel=v();
  private readonly toe=v();
  private readonly sample=v();
  private held=false;
  public span=0;
  public bouts=0;
  public max=0;
  public at=0;
  constructor(readonly side:Side) {}
  private compare(point:Vector3,time:number) {
    // Compare against the START of this plant, not the preceding tick.
    // The latter can report a small number on a continuously skating foot.
    if (!this.held) {point.copy(this.sample);return;}
    const distance=this.sample.distanceTo(point);
    if (distance>this.max) {this.max=distance;this.at=time;}
  }
  update(rig:Joints,clip:Capture,time:number) {
    if (!clip.planted(this.side,time)) {this.held=false;return;}
    if (!this.held) this.bouts++;
    const base='ankle_'+this.side;
    rig.point(base,this.sample);
    this.compare(this.ankle,time);
    rig.point(base,this.sample,0,-.121,-.055);
    this.compare(this.heel,time);
    rig.point('toe_'+this.side,this.sample,0,-.041,.079);
    this.compare(this.toe,time);
    this.span++;
    this.held=true;
  }
}

/** This deliberately does not use Plants, Tracking, the player's
 * displacement correction, or the Blender report. Their job is to make
 * changes on top of the take. They must never mask bad source samples. */
function replay(actor:Stage,clip:Capture) {
  const {rig,spec,at}=actor;
  actor.reset();
  const first=new LocalPose(rig.count);
  const last=new LocalPose(rig.count);
  clip.sample(0,first);
  clip.sample(clip.duration,last);
  const n=Math.round(clip.duration*hz)+1;
  const feet=legs.map(s=>new Hold(s));
  const wrist=v(),support=v();
  const chest=v(),pelvis=v(),head=v(),startHead=v();
  const step=v(),difference=v();
  const inverse=new Matrix4();
  const mark=v(),mapped=v();
  const identity=new Quaternion();
  let travel=0,invalid=0,miss=0,angular=0,largeAt='',chainError=0,bindError=0,movement=0;
  let supportWorst=0,temporalGap=0,air=0,peakArc=0;
  for (let frame=0;frame<n;frame++) {
    const t=frame/hz;
    at(clip,t);
    if (frame) travel+=step.distanceTo(rig.foot);
    step.copy(rig.foot);
    rig.point('root',pelvis);rig.point('waist',chest);rig.point('head',head);
    if (!frame) startHead.copy(head);
    movement=Math.max(movement,head.distanceTo(startHead));
    peakArc=Math.max(peakArc,head.y);
    for (let j=0;j<rig.count;j++) {
      const joint=spec.joints[j],part=rig.origins[j];
      const e=part.model.elements;
      if (!Number.isFinite(e[12]+e[13]+e[14]+e[0]+e[5]+e[10])||
          Math.abs(part.q.lengthSq()-1)>.00001) invalid++;
      if (frame) {
        const angle=part.pq.angleTo(part.q)*toDegrees;
        if (angle>angular) {
          angular=angle;largeAt=joint.name+' @ '+number(t);
        }
      }
      if (part.parent>=0) {
        const p=rig.origins[part.parent].model.elements;
        const span=difference.set(e[12]-p[12],e[13]-p[13],e[14]-p[14]).length();
        const expected=rig.size*Math.hypot(...joint.p);
        chainError=Math.max(chainError,Math.abs(span-expected));
      }
      // Model-space collision query and the renderer's bind-corrected
      // skin matrix must reconstruct the same point independently.
      if (joint.emit) {
        rig.point(joint.name,mark,...joint.emit);
        mapped.fromArray(joint.bind).add(difference.fromArray(joint.emit)).applyMatrix4(part.skin);
        bindError=Math.max(bindError,mark.distanceTo(mapped));
      }
    }
    if ('projector' in rig.index) {
      rig.point('wrist_L',wrist);
      inverse.copy(rig.get('elbow_R').model).invert();
      wrist.applyMatrix4(inverse);
      if (!frame) support.copy(wrist);
      miss=Math.max(miss,wrist.distanceTo(support)*rig.size);
      if (frame%2===0) supportWorst=Math.max(supportWorst,wrist.distanceTo(support)*rig.size);
    }
    let count=0;
    for (const next of feet) {
      next.update(rig,clip,t);
      if (clip.planted(next.side,t)) count++;
    }
    air=count?0:air+1;
    temporalGap=Math.max(temporalGap,air);
    rig.remember();
  }
  let seam=0;
  if (clip.meta.loop) {
    for (let j=0;j<rig.count;j++) {
      const a=first.q[j],b=last.q[j];
      seam=Math.max(seam,a.angleTo(b)*toDegrees);
      if (!Number.isFinite(a.angleTo(identity))) invalid++;
    }
  }
  return {
    samples:n,invalid,peakDeg:number(angular),peakAt:largeAt,seamDeg:number(seam),
    rootGapMm:number(first.root.distanceTo(last.root)*rig.size*1000),peakY:number(peakArc),
    measuredM:number(travel),nominalM:number(clip.distance*rig.size),path:number(movement),
    lengthErrorMm:number(chainError*1000),socketErrorMm:number(bindError*1000),
    supportSlipMm:number(miss*1000),supportKeysMm:number(supportWorst*1000),
    unsupportedSec:number(temporalGap/hz),
    driftMm:number(Math.max(...feet.map(f=>f.max))*1000),
    bouts:feet.reduce((n,f)=>n+f.bouts,0),stanceTicks:feet.reduce((n,f)=>n+f.span,0),
    leftMm:number(feet[0].max*1000),rightMm:number(feet[1].max*1000),
  };
}

/** Decode production vertices rather than treating a luminous socket
 * directly beyond the mesh as the bottom surface of the object. Only
 * this test needs the triangles, so the main bank suite remains fast. */
async function surfaces(spec:Blueprint,parts:readonly string[]) {
  const lod=spec.meshes[2];
  const raw=readFileSync(join(root,lod.name));
  const loader=new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
  const exact=raw.buffer.slice(raw.byteOffset,raw.byteOffset+raw.byteLength) as ArrayBuffer;
  const loaded=await loader.parseAsync(exact,'');
  const node=loaded.scene.children[0] as Mesh;
  const geometry=node.geometry;
  const positions=geometry.getAttribute('position');
  const kit=geometry.getAttribute('_kit');
  const buffers:Record<string,number[]>={};
  for (const name of parts) buffers[name]=[];
  expect(positions.count).toBe(lod.vertices);
  expect(geometry.index!.count).toBe(lod.triangles*3);
  for (let i=0;i<positions.count;i++) {
    const joint=spec.joints[kit.array[i*4]];
    const cloud=buffers[joint.name];
    if (!cloud) continue;
    cloud.push(positions.getX(i)*node.scale.x+node.position.x-joint.bind[0],
      positions.getY(i)*node.scale.y+node.position.y-joint.bind[1],
      positions.getZ(i)*node.scale.z+node.position.z-joint.bind[2]);
  }
  geometry.dispose();
  const points:Record<string,Float32Array>={};
  for (const key of Object.keys(buffers)) {
    expect(buffers[key].length).toBeGreaterThan(300);
    points[key]=Float32Array.from(buffers[key]);
  }
  return (rig:Joints,name:string)=>{
    const all=points[name],m=rig.get(name).model.elements;
    let bottom=Infinity;
    for (let i=0;i<all.length;i+=3)
      bottom=Math.min(bottom,m[1]*all[i]+m[5]*all[i+1]+m[9]*all[i+2]+m[13]);
    return bottom;
  };
}

describe('Wardens / complete capture transport and rendered shell at 120 Hz',()=>{
  it.each(roleNames)('%s resolves its contracted movement vocabulary and no crossed banks',role=>{
    const {bank}=load(role);
    expect(released,'Every production chassis must opt in, not just work in the audition tool').toContain(role);
    for (const id of [...mandatory,...specific[role]]) {
      const take=bank.get(id);
      expect(take.bank.role).toBe(role);
      expect(take.meta.frames).toBeGreaterThan(12);
      expect(take.meta.events.end).toBeCloseTo(take.duration,5);
    }
    const offsets=new Set([...bank.clips.values()].map(t=>t.meta.offset));
    expect(offsets.size).toBeGreaterThanOrEqual(18);
    for (const name of ['walk','run','left','right','back']) {
      const take=bank.get(name);
      expect(take.meta.loop).toBe(true);
      const travel=take.travel(take.duration,new Travel());
      const forward=name==='left'?travel.x:name==='right'?-travel.x:name==='back'?-travel.z:travel.z;
      expect(forward,name+' sign').toBeGreaterThan(.1);
      expect(take.meta.steps.length,name+' measured footsteps').toBeGreaterThanOrEqual(1);
      expect(take.speed).toBeGreaterThan(.22);
    }
    for (const side of legs) for (const extent of [90,180]) {
      const turn=bank.get('turn'+side+extent);
      expect(turn.meta.loop).toBe(false);
      expect(turn.turn*toDegrees).toBeCloseTo(side==='L'?extent:-extent,3);
    }
    expect(bank.get('idleA').meta.offset).not.toBe(bank.get('idleB').meta.offset);
  });

  it.each(roleNames)('%s keeps a fixed chain, marker registration and planted patches through half frames',role=>{
    const actor=load(role);
    const offset=new Set<number>();
    const failures:string[]=[];
    let count=0,largest=0,slip=0,worst=0;
    for (const take of actor.bank.clips.values()) {
      if (offset.has(take.meta.offset)) continue;
      offset.add(take.meta.offset);
      const r=replay(actor,take);
      if (process.env.WARDEN_DETAIL==='1') console.log('KINEMATICS',role,take.name,JSON.stringify(r));
      count+=r.samples;largest=Math.max(largest,r.peakDeg);
      worst=Math.max(worst,r.driftMm);slip=Math.max(slip,r.supportSlipMm);
      const check=(ok:boolean,why:string)=>{
        if (!ok) failures.push(take.name+' '+why+' '+JSON.stringify(r));
      };
      check(!r.invalid&&r.lengthErrorMm<.005&&r.socketErrorMm<.005,'transforms');
      check(r.peakDeg<16,'unphysical angular jump');
      check(Math.abs(r.nominalM-r.measuredM)<.0003,'travel accumulation');
      check(r.driftMm<10,'plant drift');
      check(r.supportSlipMm<3&&r.supportKeysMm<.25,'support registration');
      if (take.meta.loop) check(r.seamDeg<3&&r.rootGapMm<.065,'seam');
      if (['walk','run','back','left','right','idleA','idleB'].includes(take.name)) {
        check(r.bouts>=2&&r.stanceTicks>10,'no supporting legs');
        check(r.unsupportedSec<.58,'extended float');
      }
    }
    console.log('WARDEN FK',role,JSON.stringify({count,tracks:offset.size,peakDeg:largest,
      maxPlantMm:worst,maxBraceMm:slip}));
    expect(failures).toEqual([]);
  },30000);

  it.each(roleNames)('%s uses measured contact events, not a substitute timing table',role=>{
    const actor=load(role);
    for (const name of ['attackA','attackB','attackC']) {
      if (!actor.bank.clips.has(name)) continue;
      const c=actor.bank.get(name);
      const w=attackFor(actor.kit,c);
      expect(w.wind).toBe(0);
      expect(w.duration).toBeGreaterThan(.17);
      expect(w.recover-w.contact).toBeGreaterThan(.091);
      expect(w.end-w.recover).toBeGreaterThan(.095);
      actor.at(c,w.contact);
      const target=actor.mark(w.socket);
      if (role==='brute'||role==='leaper') target.lerp(actor.mark('grab'),.5);
      expect(w.footprint.distanceTo(target)).toBeLessThan(.00004);
      if (role==='gunner'||role==='sniper') {
        const a=actor.rig.point('shoulder_R',v());
        const b=actor.rig.point('shoulder_L',v());
        const h=actor.rig.point('head',v());
        const next=v();
        actor.at(c,w.contact+.1);
        expect(a.z-actor.rig.point('shoulder_R',next).z).toBeGreaterThan(.04);
        expect(b.z-actor.rig.point('shoulder_L',next).z).toBeGreaterThan(.04);
        expect(h.z-actor.rig.point('head',next).z).toBeGreaterThan(.05);
        if (role==='sniper') {
          expect(w.lock).toBeCloseTo(.804,4);
          expect(w.contact).toBeCloseTo(1.23,4);
          expect(w.contact-w.lock).toBeCloseTo(.426,4);
        }
      } else if (role==='brute') {
        expect(w.descending).toBeLessThan(w.contact);
        expect(w.close).toBeGreaterThan(w.contact);
        expect(w.catchRadius).toBeGreaterThan(.89);
      } else {
        expect(Math.abs(target.x),name+' lateral registration').toBeLessThan(.32);
        expect(target.z).toBeGreaterThan(.8);
        expect(target.y).toBeGreaterThan(.48);
        expect(target.y).toBeLessThan(1.62);
      }
      if (role==='leaper') {
        expect(w.launch).toBeLessThan(w.land);
        expect(w.land).toBeLessThanOrEqual(w.contact);
        expect(w.airPeak).toBeGreaterThan(.43);
        expect(w.advance).toBeGreaterThan(1.2);
      }
    }
  });

  it('K-19 compresses into a stagger before the leading exchange and brings the off arm in',()=>{
    const actor=load('blade');
    const c=actor.bank.get('attackA'),event=attackFor(actor.kit,c);
    const loaded=posture(actor,c,event.lock);
    const release=posture(actor,c,event.contact);
    // A straight, arms-out preliminary take could pass footprint and
    // no-slip checks and still read as a mannequin from a fixed camera.
    expect(loaded.width).toBeGreaterThan(.23);
    expect(loaded.stagger).toBeGreaterThan(.4);
    expect(Math.min(loaded.kneeL,loaded.kneeR)).toBeGreaterThan(60);
    expect(loaded.lean).toBeGreaterThan(12);
    expect(loaded.elbowR).toBeGreaterThan(60);
    expect(Math.min(release.elbowL,release.elbowR)).toBeGreaterThan(38);
    expect(release.height-loaded.height).toBeGreaterThan(.075);
    expect(release.front.distanceTo(loaded.front)).toBeLessThan(.01);
    expect(release.rear.distanceTo(loaded.rear)).toBeLessThan(.01);
    expect(Math.abs(event.contactX)).toBeLessThan(.1);
  });

  it.each(['gunner','sniper'] as const)('%s braces through the release and gives under load',role=>{
    const actor=load(role);
    const c=actor.bank.get('attackA'),event=attackFor(actor.kit,c);
    const loaded=posture(actor,c,event.lock);
    const release=posture(actor,c,event.contact);
    const give=posture(actor,c,event.contact+.1);
    expect(loaded.lean).toBeGreaterThan(12);
    expect(loaded.stagger).toBeGreaterThan(.33);
    expect(Math.min(loaded.kneeL,loaded.kneeR)).toBeGreaterThan(36);
    expect(release.elbowL).toBeGreaterThan(50);
    expect(release.elbowR).toBeGreaterThan(31);
    expect(release.shoulderZ-give.shoulderZ).toBeGreaterThan(.092);
    expect(give.front.distanceTo(loaded.front)).toBeLessThan(.01);
    expect(give.rear.distanceTo(loaded.rear)).toBeLessThan(.01);
    if (role==='gunner') {
      expect(loaded.width).toBeGreaterThan(.3);
      expect(loaded.height).toBeGreaterThan(.78);
      expect(loaded.kneeR).toBeLessThan(70);
      expect(loaded.height-give.height).toBeGreaterThan(.032);
    } else {
      expect(loaded.kneeL).toBeGreaterThan(90);
      expect(loaded.kneeR).toBeGreaterThan(125);
      expect(loaded.height).toBeLessThan(.55);
    }
  });

  it('K-58 lowers onto the actual shin pad, stays supported, and rises before the exit blend',async()=>{
    const actor=load('sniper');
    const c=actor.bank.get('attackA'),event=attackFor(actor.kit,c);
    const start=posture(actor,c,0),down=posture(actor,c,event.lock);
    const end=posture(actor,c,c.duration);
    expect(start.height-down.height).toBeGreaterThan(.3);
    expect(end.height-down.height).toBeGreaterThan(.3);
    expect(Math.abs(start.height-end.height)).toBeLessThan(.062);
    const ground=await surfaces(actor.spec,['knee_R','toe_R']);
    let maxGap=0,minGap=Infinity;
    for (let i=Math.ceil(event.lock*hz);i<=Math.floor((event.contact+.102)*hz);i++) {
      actor.at(c,i/hz);
      for (const name of ['knee_R','toe_R']) {
        const h=ground(actor.rig,name);
        maxGap=Math.max(maxGap,h);minGap=Math.min(minGap,h);
      }
    }
    expect(minGap).toBeGreaterThan(-.005);
    expect(maxGap).toBeLessThan(.01);
  },30000);

  it('K-77 first descent crosses the floor marker with both real shell surfaces',async()=>{
    const actor=load('brute');
    const floor=await surfaces(actor.spec,['hammer','grab']);
    for (const key of ['attackA','attackB','attackC']) {
      if (!actor.bank.clips.has(key)) continue;
      const clip=actor.bank.get(key),event=attackFor(actor.kit,clip);
      const first:Record<string,number>={hammer:Infinity,grab:Infinity};
      const impact:Record<string,number>={hammer:Infinity,grab:Infinity};
      const height:Record<string,number>={hammer:0,grab:0};
      let low=Infinity;
      for (let i=0;i<=Math.round(clip.duration*hz);i++) {
        const t=i/hz;
        actor.at(clip,t);
        for (const part of ['hammer','grab']) {
          const y=floor(actor.rig,part);
          low=Math.min(low,y);
          if (t<event.descending) height[part]=Math.max(height[part],y);
          if (t>=event.descending&&y<=.005) first[part]=Math.min(first[part],t);
          if (Math.abs(t-event.contact)<.001) impact[part]=y;
        }
      }
      console.log('K77 SUPPORT',key,JSON.stringify({low,first,impact,marker:event.contact,height}));
      expect(low).toBeGreaterThan(-.005);
      for (const part of ['hammer','grab']) {
        expect(Math.abs(first[part]-event.contact)).toBeLessThan(.018);
        expect(impact[part]).toBeLessThan(.01);
        expect(height[part]).toBeGreaterThan(1.97);
      }
    }
  },30000);
});
