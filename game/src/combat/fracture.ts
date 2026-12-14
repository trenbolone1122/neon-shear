import * as T from 'three/webgpu';
import type R from '@dimforge/rapier3d-compat';
import { Layer,services,type CutEvent,type Vec3,type WorldApi } from '../shared/contracts';
import { MAX_BONES,type Chassis } from '../enemies/data';
import type { Poses } from '../enemies/armour';
import type { Joints } from '../enemies/joints';
import { pullPlane,Sections,type CutPlane } from './section';
import { includePose,perView,rigidHulls } from '../enemies/bounds';

// One pair of principal masses, four independent detachable branches,
// four lower legs (one per side and sign of the plane), and two additional
// slots for first-strike armour or spare breakaways on a small unit. They are
// born disabled, then reused between encounters, without changing the
// renderer light list or the number of collision objects in the world.
export const MASSES=12;
const debrisMask=Layer.WorldSolid|Layer.WorldThin|Layer.Breakable;
const debrisGroups=(Layer.Debris<<16)|debrisMask;
const unitQ=new T.Quaternion();
const unitV=new T.Vector3(1,1,1);
const clamp=(x:number,l:number,h:number)=>x<l?l:x>h?h:x;
const beat=(seed:number)=> {
  let x=Math.imul(seed^(seed>>>16),0x7feb352d);
  x=Math.imul(x^(x>>>15),0x846ca68b);
  return ((x^(x>>>16))>>>0)/4294967296;
};

/** Physical bounding hull for a cluster. Clip each solid's projected
 * world bounds against a signed halfspace before union. The small loss
 * at the edges is intentional: a narrow outer cable should not make
 * the detached reactor stand a cable's length above a wet floor. */
class Volume {
  readonly low=new T.Vector3();
  readonly high=new T.Vector3();
  readonly center=new T.Vector3();
  readonly radii=new T.Vector3();
  readonly n=new T.Vector3();
  mass=0;
  clear():void {
    this.mass=0;
    this.low.setScalar(Infinity);
    this.high.setScalar(-Infinity);
  }
  grow(m:T.Matrix4,a:Float32Array,i:number,event:CutEvent,side:number):void {
    const center=this.center.set(a[i],a[i+1],a[i+2]).applyMatrix4(m);
    const r=this.radii;
    const x=a[i+3],y=a[i+4],z=a[i+5],e=m.elements;
    r.x=Math.abs(e[0])*x+Math.abs(e[4])*y+Math.abs(e[8])*z;
    r.y=Math.abs(e[1])*x+Math.abs(e[5])*y+Math.abs(e[9])*z;
    r.z=Math.abs(e[2])*x+Math.abs(e[6])*y+Math.abs(e[10])*z;
    const n=this.n.copy(event.planeNormal).multiplyScalar(side);
    const d=(center.x-event.point.x)*n.x+(center.y-event.point.y)*n.y+(center.z-event.point.z)*n.z;
    const span=Math.abs(n.x)*r.x+Math.abs(n.y)*r.y+Math.abs(n.z)*r.z;
    if (d+span<-.0001) return;
    for (let j=0;j<3;j++) {
      const c=center.getComponent(j),h=r.getComponent(j),v=n.getComponent(j);
      let lo=c-h,hi=c+h;
      if (d<span && Math.abs(v)>.0001) {
        const crossing=c-(d+span-Math.abs(v)*h)/v;
        if (v>0) lo=clamp(crossing,lo,hi);else hi=clamp(crossing,lo,hi);
      }
      if (lo<this.low.getComponent(j)) this.low.setComponent(j,lo);
      if (hi>this.high.getComponent(j)) this.high.setComponent(j,hi);
    }
  }
}

/** A cluster transform remains identity at the instant of release, then
 * becomes the actual centre-of-mass motion measured from the initial frame.
 * The skin is not resampled from a moving character after the break. */
export class Fragment {
  readonly hull=new Volume();
  readonly body:R.RigidBody;
  readonly shape:R.Collider;
  readonly delta=new T.Matrix4();
  readonly origin=new T.Vector3();
  readonly p=new T.Vector3(); readonly previous=new T.Vector3();
  readonly q=new T.Quaternion(); readonly previousQ=new T.Quaternion();
  private readonly v=new T.Vector3(); private readonly w=new T.Vector3();
  private readonly scale=new T.Vector3();
  private readonly tmpQ=new T.Quaternion();
  private readonly inversePivot=new T.Matrix4();
  active=false;age=0;life=0;sign=0;integrity=1;
  supportsKnee=false;
  constructor(readonly id:number,readonly world:R.World,lib:typeof R) {
    this.body=world.createRigidBody(lib.RigidBodyDesc.dynamic()
      .setCanSleep(true).setLinearDamping(.29).setAngularDamping(.76).setCcdEnabled(true));
    this.shape=world.createCollider(lib.ColliderDesc.cuboid(.06,.06,.06)
      .setMass(.5).setCollisionGroups(debrisGroups)
      .setFriction(.73).setRestitution(.161),this.body);
    this.body.setEnabled(false);
    this.hull.clear();
  }
  attach(kit:Chassis,joint:number,pose:T.Matrix4,sign:number,hit:CutEvent,weight:number):void {
    this.hull.mass+=kit.spec.joints[joint].brk_mass*weight;
    this.sign=sign;
    const {range,boxes}=kit.islands;
    for (let i=range[joint*2]*6;i<range[joint*2+1]*6;i+=6) this.hull.grow(pose,boxes,i,hit,sign);
  }
  launch(hit:CutEvent,seed:number):void {
    if (this.active || !this.hull.mass) return;
    const h=this.hull;
    if (!Number.isFinite(h.low.x)) return;
    this.age=0;
    this.life=3.694+.487*beat(seed+9);
    this.integrity=1;
    this.active=true;
    const major=this.id<2;
    const heel=this.id>=6 && this.id<10;
    const armour=this.id>=10;
    this.p.lerpVectors(h.low,h.high,.5);
    this.previous.copy(this.p);
    this.origin.copy(this.p);
    this.inversePivot.makeTranslation(-this.p.x,-this.p.y,-this.p.z);
    this.previousQ.identity();this.q.identity();this.delta.identity();
    const dimensions=this.scale.subVectors(h.high,h.low).multiplyScalar(.5);
    dimensions.x=Math.max(.022,dimensions.x*(major?.726:heel?.676:.807));
    dimensions.y=Math.max(.02,dimensions.y*(heel?.977:.882));
    dimensions.z=Math.max(.022,dimensions.z*(major?.624:heel?.562:.811));
    const body=this.body;
    body.setEnabled(true);
    this.shape.setHalfExtents(dimensions);
    this.shape.setMass(Math.max(.071,h.mass));
    body.recomputeMassPropertiesFromColliders();
    body.setTranslation(this.p,true);
    body.setRotation(unitQ,true);
    const energy=clamp(.722+hit.speed*.0127,.836,1.44);
    const factor=major?1:armour?1.32:1.151;
    const side=this.sign || (this.id%2?-1:1);
    this.v.copy(hit.planeNormal).multiplyScalar(side*factor*energy*(1.638+beat(seed+14)*.753))
      .addScaledVector(hit.edgeDir,(.56+.744*beat(seed+4))*energy)
      .addScaledVector(hit.from,.73+beat(seed+7)*.397);
    this.w.subVectors(this.p,hit.point).normalize();
    this.v.addScaledVector(this.w,major?.26:armour?.91:1.387);
    this.v.y+=major?.75:heel?.67:1.457+beat(seed+18)*.953;
    this.w.crossVectors(hit.planeNormal,hit.edgeDir).multiplyScalar(side*factor*(1.58+beat(seed+2)));
    const spin=major?2:5.64;
    this.w.x+=(2*beat(seed)-1)*spin;
    this.w.y+=(2*beat(seed+1)-1)*spin;
    this.w.z+=(2*beat(seed+3)-1)*spin;
    if (major) {
      // A leading shoulder rolls away from its severed cross section.
      // The sign is opposite on the lower assembly, opening a readable V.
      this.w.x-=hit.from.z*side*2.047;
      this.w.z+=hit.from.x*side*2.047;
    }
    // The severed pressure feed takes the extension load off both knees.
    // Pull their contact patches backwards while the hip block rolls the
    // other way. Ball-joint constraint anchors exchange angular momentum.
    if (this.supportsKnee) {
      this.v.addScaledVector(hit.from,-.578);
      this.v.y=Math.min(this.v.y,-1.23);
      this.w.x+=hit.from.z*4.76;
      this.w.z-=hit.from.x*4.76;
    } else if (heel) {
      this.v.addScaledVector(hit.from,2.743);
      this.v.y=.437;
      this.w.x-=hit.from.z*6.858;
      this.w.z+=hit.from.x*6.858;
      this.w.y*=.347;
    }
    body.setLinvel(this.v,true);
    body.setAngvel(this.w,true);
    body.wakeUp();
  }
  step(dt:number):void {
    if (!this.active) return;
    this.age+=dt;
    if (this.age>=this.life) {this.release();return;}
    this.previous.copy(this.p);this.previousQ.copy(this.q);
    if (!this.body.isSleeping()) {
      this.body.translation(this.p);this.body.rotation(this.q);
    }
  }
  present(alpha:number):void {
    if (!this.active) return;
    const end=clamp((this.life-this.age)/.411,0,1);
    this.integrity=end*end*(3-2*end);
    this.delta.compose(this.v.lerpVectors(this.previous,this.p,alpha),
      this.tmpQ.slerpQuaternions(this.previousQ,this.q,alpha),unitV);
    this.delta.multiply(this.inversePivot);
  }
  release():void {
    if (this.active) this.body.setEnabled(false);
    this.age=0;this.active=false;this.supportsKnee=false;this.hull.clear();
  }
  dispose():void { this.world.removeRigidBody(this.body); }
}

/** The left and right pairs on each half have disjoint calf bodies.
 * Only the signed side containing the knee centre uses the constraint;
 * a severed shin or sliced-off toe on the other side falls freely.
 *
 * The bodies, shapes and joint descriptors never change. Bind only a
 * selected pair: this Rapier build re-enables any existing joint when
 * just ONE of its bodies is re-enabled, even if the other stays disabled.
 * Leaving a joint attached to a spare shin would pin the next cut to the
 * origin. No solver work or per-tick rebinding for idle actors. */
class Knee {
  private joint:R.ImpulseJoint|null=null;
  private readonly desc:R.JointData;
  readonly anchor=new T.Vector3();
  readonly offset=new T.Vector3();
  private readonly other=new T.Vector3();
  selected=false;
  constructor(readonly side:number,readonly parent:Fragment,readonly shin:Fragment,lib:typeof R) {
    this.desc=lib.JointData.spherical(this.offset,this.other);
  }
  place(joints:Joints,name:string,e:CutEvent):void {
    this.selected=false;
    if (!(name in joints.index)) return;
    joints.point(name,this.anchor);
    const d=this.offset.subVectors(this.anchor,e.point).dot(e.planeNormal);
    this.selected=this.side*d>.0001;
    if (this.selected) this.parent.supportsKnee=true;
  }
  connect():void {
    if (!this.selected || !this.shin.active || !this.parent.active) return;
    this.offset.subVectors(this.anchor,this.parent.origin);
    this.other.subVectors(this.anchor,this.shin.origin);
    this.joint=this.parent.world.createImpulseJoint(this.desc,this.parent.body,this.shin.body,false);
    this.joint.setContactsEnabled(false);
    this.shin.life=this.parent.life;
  }
  disconnect():void {
    if (this.joint) this.parent.world.removeImpulseJoint(this.joint,false);
    this.joint=null;
    this.selected=false;
  }
  get error():number {
    if (!this.joint || !this.shin.active || !this.parent.active) return 0;
    const first=this.joint.anchor1(),second=this.joint.anchor2();
    const a=this.offset.copy(first).applyQuaternion(this.parent.q).add(this.parent.p);
    return a.distanceTo(this.other.copy(second).applyQuaternion(this.shin.q).add(this.shin.p));
  }
}

class BrokenJoint {
  readonly cut:CutPlane={x:0,y:0,z:0,w:1};
  readonly initial=new T.Matrix4();
  plus:Fragment|null=null;
  minus:Fragment|null=null;
  both=false;
  released=false;
  reset():void {this.plus=this.minus=null;this.both=this.released=false;}
}

/** An actor's shell stays instanced after death. Each joint on either side
 * carries its original bone transform plus its cluster delta; the two
 * independent masks exactly match the signed contour used by Sections. */
export class Fracture {
  private readonly bounds=new T.Box3();
  private hulls:Float32Array|null=null;
  private readonly bind=Array.from({length:MAX_BONES},()=>new BrokenJoint());
  readonly sections=new Sections();
  readonly caps:T.Mesh<T.BufferGeometry,T.MeshBasicNodeMaterial>;
  readonly fragments:Fragment[];
  private readonly composite=new T.Matrix4();
  private readonly knees:Knee[];
  private readonly detached=new Int8Array(20);
  private count=0;
  private spare=4;
  private sparks=0;
  private nextSpark=0;
  private readonly contact=new T.Vector3();
  private readonly direction=new T.Vector3();
  private readonly normal=new T.Vector3();
  private readonly emitAt=new T.Vector3();
  private readonly discharge=new T.Vector3();
  private stump:Fragment|null=null;
  broken=0;age=0;killed=false;both=false;
  constructor(readonly slot:number,world:WorldApi,readonly poses:Poses,
              readonly scene:T.Scene,material:T.MeshBasicNodeMaterial) {
    const lib=world.rapier as typeof R,physics=world.physicsWorld as R.World;
    this.fragments=Array.from({length:MASSES},(_,i)=>new Fragment(i,physics,lib));
    this.knees=Array.from({length:4},(_,i)=>new Knee(i%2?-1:1,this.fragments[i%2],this.fragments[i+6],lib));
    this.caps=new T.Mesh(this.sections.geometry,material);
    perView(this.caps);this.caps.matrixAutoUpdate=false;
    this.caps.name='Warden / section '+slot;
    scene.add(this.caps);
  }
  get active():number {
    let n=0;
    for (const mass of this.fragments) if (mass.active) n++;
    return n;
  }
  get displacement():number {
    let h=0;
    for (const mass of this.fragments) if (mass.active) h=Math.max(h,mass.origin.distanceTo(mass.p));
    return h;
  }
  private cluster(name:string,hit:string,seed:number,sign:number):Fragment {
    const side=sign>0?0:1;
    let code=0;
    if (name==='head'||name==='aerial'||name==='crown') code=1;
    else if (name==='elbow_L'||name==='wrist_L'||name==='grab'||name==='shield') code=2;
    else if (name==='elbow_R'||name==='wrist_R'||name==='edge'||name==='projector'||name==='hammer') code=3;
    else if (name.startsWith('knee')||name.startsWith('ankle')||name.startsWith('toe')) {
      const leg=name.endsWith('_R')?1:0;
      const link=this.knees[2*leg+side];
      if (link.selected) return link.shin;
      code=4+leg;
    } else if (name==='core' && hit==='core') code=6;
    else if (name===((seed&1)?'pauldron_R':'pauldron_L')) code=7;
    if (!code) return this.fragments[side];
    const at=code*2+side;
    let slot=this.detached[at];
    if (slot<0) {
      if (this.count>=this.spare) return this.fragments[side];
      slot=this.count<4?this.count+2:this.count+6;
      this.count++;
      this.detached[at]=slot;
    }
    return this.fragments[slot];
  }
  /** An opened chassis can be streamed back in without its two detached
   * parts. A visibility bit alone would let sever() bring both back into
   * existence on the second contact. Keep the section source in step
   * with the display, without respawning any long-expired debris. */
  resumeUnplated(kit:Chassis):void {
    for (let i=0;i<kit.spec.joints.length;i++) {
      const name=kit.spec.joints[i].name;
      if (name!=='armour' && name!=='shield' && name!=='field') continue;
      this.broken|=1<<i;
      this.bind[i].released=true;
    }
  }
  /** First heavy strike: the ventral cover and the field generator leave
   * the animated rig, but the exposed machine still tracks the player. */
  unplate(kit:Chassis,joints:Joints,hit:CutEvent,seed:number):void {
    for (let i=0;i<joints.count;i++) {
      const name=kit.spec.joints[i].name;
      if (name!=='armour' && name!=='shield' && name!=='field') continue;
      const piece=this.bind[i];
      if (piece.released) continue;
      this.broken|=1<<i;
      piece.released=true;
      piece.initial.copy(joints.origins[i].skin);
      const mass=this.fragments[name==='armour'?10:11];
      piece.plus=mass;
      mass.attach(kit,i,piece.initial,0,hit,1);
    }
    this.fragments[10].launch(hit,seed+31);
    this.fragments[11].launch(hit,seed+17);
  }
  sever(kit:Chassis,joints:Joints,hit:CutEvent,part:string,seed:number,respond=true):void {
    if (this.killed) return;
    this.hulls=rigidHulls(kit);
    this.killed=true;this.age=0;
    this.count=0;this.detached.fill(-1);
    this.spare=this.broken?4:6;
    for (let i=0;i<4;i++) this.knees[i].place(joints,i<2?'knee_L':'knee_R',hit);
    this.sections.clear();
    for (let i=0;i<joints.count;i++) {
      const j=this.bind[i];
      if (j.released) continue;
      const b=joints.origins[i];
      this.broken|=1<<i;
      j.released=true;
      j.initial.copy(b.skin);
      pullPlane(b.skin,hit.point,hit.planeNormal,j.cut);
      const row=this.poses.row(this.slot,i),other=this.poses.row(this.slot,i,1);
      this.sections.add(kit.islands,i,j.cut,row,other);
      const sides=this.sections.sides;
      j.both=sides===3;
      const name=kit.spec.joints[i].name;
      if (sides&1) {
        j.plus=this.cluster(name,part,seed,1);
        j.plus.attach(kit,i,j.initial,1,hit,j.both?.5:1);
      }
      if (sides&2) {
        j.minus=this.cluster(name,part,seed,-1);
        j.minus.attach(kit,i,j.initial,-1,hit,j.both?.5:1);
        this.both=true;
      }
    }
    for (let i=0;i<(this.spare===4?10:12);i++) this.fragments[i].launch(hit,seed+i*79+501);
    for (const knee of this.knees) knee.connect();
    this.stump=respond?this.fragments[hit.planeNormal.y>=0?1:0]:null;
    if (this.stump?.active) {
      this.contact.subVectors(hit.point,this.stump.origin);
      this.normal.copy(hit.planeNormal).multiplyScalar(-this.stump.sign);
      this.direction.copy(hit.edgeDir);
      this.nextSpark=.115;this.sparks=0;
    }
    this.sections.upload();
  }
  step(dt:number):void {
    if (this.killed) this.age+=dt;
    if (!this.broken) return;
    for (const f of this.fragments) f.step(dt);
    const stem=this.stump;
    if (stem?.active && this.sparks<4 && this.age>=this.nextSpark && services.vfx) {
      this.emitAt.copy(this.contact).applyQuaternion(stem.q).add(stem.p);
      this.discharge.copy(this.normal).applyQuaternion(stem.q);
      this.emitAt.addScaledVector(this.discharge,.007);
      services.vfx.emit('cutSeam',{position:this.emitAt,normal:this.discharge,direction:this.direction,
        scale:.43-this.sparks*.049,strength:.771-this.sparks*.129,duration:.136});
      if (this.sparks===1) services.vfx.emit('electricArc',{position:this.emitAt,
        direction:this.discharge,scale:.473,strength:.681,duration:.098});
      this.sparks++;
      this.nextSpark+=.111+this.sparks*.051;
    }
  }
  private half(j:BrokenJoint,part:Fragment|null,row:number,sign:number,bounce:Vec3|null,strength:number):void {
    if (!part?.active) {this.poses.hide(row);return;}
    this.composite.multiplyMatrices(part.delta,j.initial);
    const heat=Math.exp(-part.age*4.931);
    this.poses.set(row,this.composite,j.both?j.cut:null,sign,heat,
      Math.max(0,1-part.age*37)*.172,bounce,strength,part.integrity);
  }
  present(count:number,alpha:number,bounce:Vec3|null,strength:number):void {
    this.caps.visible=this.killed && this.sections.triangles>0 && this.active>0;
    if (!this.broken) return;
    for (const f of this.fragments) f.present(alpha);
    for (let i=0;i<count;i++) {
      const j=this.bind[i];if (!j.released) continue;
      this.half(j,j.plus,this.poses.row(this.slot,i),1,bounce,strength);
      this.half(j,j.minus,this.poses.row(this.slot,i,1),-1,bounce,strength);
    }
    if (this.caps.visible&&this.hulls) {
      this.bounds.makeEmpty();
      includePose(this.bounds,this.hulls,this.poses.buffer,this.poses.row(this.slot,0));
      if (this.both) includePose(this.bounds,this.hulls,this.poses.buffer,this.poses.row(this.slot,0,1));
      this.caps.userData.visibilityBounds=this.bounds;
    }
  }
  state() {
    const s=this.sections;
    return {
      killed:this.killed,age:this.age,displaced:this.displacement,physical:this.active,
      clipped:s.clipped,contours:s.islands,edges:s.segments,capTriangles:s.triangles*2,
      tested:s.tested,sectionArea:s.area,openBands:s.openBands,overflow:s.overflow,
      joins:s.stitches,largestJoin:s.largestStitch,stumpBursts:this.sparks,
      knees:this.knees.filter(k=>k.shin.active).length,kneeError:Math.max(...this.knees.map(k=>k.error)),
      lowerHeight:this.stump?.active?this.stump.p.y:null,
      alloy:s.groups[0],sleeves:s.groups[1],fibres:s.groups[2],conductors:s.groups[3],
      coolant:s.groups[4],ceramic:s.groups[5],lamps:s.groups[6],lenses:s.groups[7],
    };
  }
  reset():void {
    for (const j of this.bind) j.reset();
    for (const knee of this.knees) knee.disconnect();
    for (const f of this.fragments) f.release();
    this.stump=null;this.sparks=0;this.broken=this.age=0;this.killed=this.both=false;
    this.sections.clear();this.poses.clear(this.slot);
    this.hulls=null;
    this.caps.userData.visibilityBounds=undefined;
    this.caps.visible=false;
  }
  dispose():void {
    this.scene.remove(this.caps);this.sections.dispose();
    for (const knee of this.knees) knee.disconnect();
    for (const f of this.fragments) f.dispose();
  }
}
