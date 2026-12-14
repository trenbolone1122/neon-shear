import * as T from 'three/webgpu';
import { Foundry,type Context,type Role,type Triple } from '../enemies/data';
import { Joints } from '../enemies/joints';
import { Articulation } from '../enemies/motion';
import { Travel } from '../enemies/capture';
import { Poses,Battalion,cutSurface,hasStorage } from '../enemies/armour';
import { Fields } from '../enemies/field';
import { Fracture } from '../combat/fracture';
import type { StudioView } from '../enemies/studio';
import type { WorldApi,CutEvent,Vec3 } from '../shared/contracts';

const up=new T.Vector3(0,1,0);
const roles=['blade','gunner','shield','brute'] as const;
export type Performer=typeof roles[number];

/** A single physical rig shared by all the optical calibration shots.
 * Only vfx.html creates this class. The timed cues direct the performance
 * instead of the combat AI, but the shell, skin data, contacts, cut planes,
 * sections, ragdoll and light sample all come from the production modules.
 * There is no invisible second scene and no display-space particle video.
 */
export class Stand {
  private readonly foundry=new Foundry();
  private readonly poses:Poses;
  private readonly section:T.MeshBasicNodeMaterial;
  private readonly armies=new Map<Role,Battalion>();
  private readonly fields:Fields;
  private readonly probe=new T.Vector3();
  private readonly normal=new T.Vector3();
  private readonly tangent=new T.Vector3();
  private readonly ray=new T.Vector3();
  private readonly position=new T.Vector3();
  private readonly offset=new T.Vector3();
  private readonly atWind=new Travel();
  private readonly atContact=new Travel();
  private readonly between=new Travel();
  readonly footprint=new T.Vector3();
  private actual=0;
  private fixed=0;
  private readonly hit:CutEvent={
    swingId:1,point:this.position,planeNormal:this.normal,edgeDir:this.tangent,
    from:this.ray,attack:'inspection',speed:37,
  };
  readonly wreck:Fracture;
  readonly body=new Joints();
  readonly motion=new Articulation(this.body);
  private army:Battalion|null=null;
  private heading=0;
  private clock=0;
  private index=0;
  private readonly target=new T.Vector3();
  constructor(readonly world:WorldApi,readonly view:StudioView) {
    this.poses=new Poses(1,0,hasStorage(view.host.renderer));
    this.section=cutSurface(this.poses);
    this.fields=new Fields(view.scene,1);
    this.wreck=new Fracture(0,world,this.poses,view.scene,this.section);
  }
  async prepare(ctx:Context) {
    await this.foundry.load(ctx,this.view,roles);
    for (const role of roles) {
      this.armies.set(role,new Battalion(this.foundry.get(role),this.poses,
        this.foundry.surfaces,this.view.scene));
    }
  }
  prime():void {
    this.wreck.caps.visible=true;
    this.wreck.sections.geometry.setDrawRange(0,3);
    this.fields.mesh.visible=true;
    this.fields.mesh.count=1;
    for (const army of this.armies.values()) {
      for (const batch of army.groups) {
        batch.mesh.visible=true;
        batch.geometry.instanceCount=1;
      }
    }
  }
  set(role:Performer|null,feet:Vec3,turn:number):void {
    this.wreck.reset();
    this.clock=this.index=this.actual=this.fixed=0;
    this.footprint.copy(feet);
    this.heading=turn;
    this.army=role?this.armies.get(role)!:null;
    if (!role||!this.army) return;
    this.body.setup(this.army.kit,feet,Math.PI+turn);
    this.motion.setup(role);
    this.motion.gesture.aim.set(0,-.07,1).normalize().applyAxisAngle(up,turn);
    for (let i=0;i<45;i++) this.motion.animate(1/120,this.world);
    this.body.remember();
  }
  /** Pre-roll only the part of the captured attack preceding the
   * shutter. The first frame of the event is still the real contact
   * marker on the real 120 Hz player; there is no slowed imitation of
   * the attack. A take can start half-way through the anticipation. */
  preroll(frame:number,target?:Vec3):void {
    if (!this.army) throw new Error('No optical subject mounted');
    const graph=this.motion.captured,gesture=this.motion.gesture;
    const w=graph.choose(false,0);
    const start=w.contact-frame/120;
    if (start<w.wind-1e-6) throw new Error('Optical cue predates captured wind');
    // A stage mark is the root at contact, not the root before the
    // step. Dolly the setup backwards ONCE before starting the camera.
    // During the take the clip alone owns the body and all sockets.
    w.clip.travel(w.wind,this.atWind);
    w.clip.travel(w.contact,this.atContact);
    this.between.set();this.between.append(this.atWind,this.atContact);
    const delta=this.offset.set(this.between.x,0,this.between.z)
      .multiplyScalar(this.body.size*w.warp(w.gap)).applyAxisAngle(up,this.heading);
    this.body.foot.sub(delta);
    this.body.remember();
    this.footprint.copy(w.footprint).setY(0).applyAxisAngle(up,this.heading).add(this.body.foot);
    this.footprint.y=(this.world.groundHeight(this.footprint.x,this.footprint.z,this.body.foot.y+.409)??this.body.foot.y)+.024;
    if (target) {
      this.target.copy(target);
      gesture.aimAt.copy(this.target);gesture.tracking=true;
    }
    graph.begin(w,w.gap);
    // Finish the exact number of fixed blend samples that precede the
    // opening, including the first, zero-duration warning sample.
    const whole=Math.floor(Math.max(0,start-w.wind)*120);
    graph.perform(0,this.body.yaw,0);
    this.commit(0);
    for (let k=0;k<whole;k++) {
      this.body.remember();
      graph.perform(1/120,this.body.yaw,0);
      this.commit(1/120);
    }
    const rest=start-graph.age;
    if(rest>1e-8) {
      this.body.remember();
      graph.perform(rest,this.body.yaw,0);
      this.commit(rest);
    }
    this.body.remember();
  }
  private commit(dt:number):void {
    const graph=this.motion.captured,body=this.body,g=this.motion.gesture;
    if(graph.inAction||graph.act==='recoil') {
      body.foot.add(graph.delta);
      const floor=this.world.groundHeight(body.foot.x,body.foot.z,g.floor+.39);
      if(floor!==null&&Math.abs(floor-g.floor)<.408) g.floor=floor;
      body.foot.y=g.floor+g.vault;
      if(dt>0) g.velocity.subVectors(body.foot,body.previousFoot).multiplyScalar(1/dt);
      else g.velocity.setScalar(0);
      graph.record();
    } else g.velocity.setScalar(0);
    this.motion.animate(dt,this.world);
  }
  get contact():boolean {return this.fixed>0&&this.actual===this.fixed;}
  advance(dt:number):void {
    if (!this.army) return;
    this.clock+=dt;
    this.fixed++;
    this.wreck.step(dt);
    if (this.wreck.killed) return;
    const graph=this.motion.captured;
    this.body.remember();
    this.motion.gesture.t=this.clock;
    if (graph.inAction) graph.perform(dt,this.body.yaw,0);
    else if (graph.act==='recoil') graph.recoil(dt);
    this.commit(dt);
    if(graph.inAction&&graph.play.fired('contact')) this.actual=this.fixed;
    if ((graph.inAction||graph.act==='recoil')&&graph.play.finished) graph.finish();
  }
  socket(part:string,out:T.Vector3,point?:Triple):T.Vector3 {
    if (!this.army) throw new Error('No optical subject mounted');
    const kit=this.army.kit;
    const p=point??kit.spec.joints[kit.index[part]].emit;
    return p?this.body.point(part,out,...p):this.body.point(part,out);
  }
  /** The test track supplies the events separately to let the camera
   * inspect one layer of the hit at a time. No scoring, kills or changes
   * to a live arena are reported from an inspection command. */
  release(part:string,point:Vec3,axis:Triple,plate=false):CutEvent {
    if (!this.army) throw new Error('No shell for optical contact');
    this.position.copy(point);
    this.normal.fromArray(axis).normalize().applyAxisAngle(up,this.heading);
    this.ray.subVectors(point,this.view.camera.position).normalize();
    this.tangent.crossVectors(this.ray,this.normal).normalize();
    this.hit.swingId=++this.index;
    if (plate) {
      this.wreck.unplate(this.army.kit,this.body,this.hit,417);
      this.motion.gesture.broken=true;
      this.motion.captured.react('fracture',this.ray);
    } else this.wreck.sever(this.army.kit,this.body,this.hit,part,417,false);
    return this.hit;
  }
  present(alpha:number):void {
    this.fields.begin(this.clock);
    for (const army of this.armies.values()) army.begin();
    const army=this.army;
    this.wreck.caps.visible=false;
    if (army && (!this.wreck.killed || this.wreck.active)) {
      const body=this.body;
      body.build(alpha);
      body.point('waist',this.probe,0,.217,.044);
      const bounce=this.world.sampleAmbient(this.probe);
      const strength=Math.min(.38,bounce.intensity*.214);
      body.pose(0,this.poses,0,bounce.color,strength,this.wreck.broken);
      this.wreck.present(body.count,alpha,bounce.color,strength);
      this.poses.upload();
      army.instance(0,0);
      if (this.wreck.both) army.instance(0,0,true);
      if (!this.wreck.broken&&army.kit.spec.role==='shield') this.fields.add(body);
    }
    for (const group of this.armies.values()) group.commit();
    this.fields.commit();
  }
  state() {
    return {role:this.army?.kit.spec.role??null,master:this.army?.kit.spec.meshes[0].triangles??0,
      fields:this.fields.count,fracture:this.wreck.state(),
      player:this.army?this.motion.captured.play.state():null,contact:this.actual,
      predicted:this.footprint.toArray(),base:this.army?this.body.foot.toArray():null};
  }
  dispose():void {
    this.wreck.dispose();
    this.section.dispose();
    this.fields.dispose();
    for (const army of this.armies.values()) army.dispose();
    this.poses.dispose();
    this.foundry.dispose();
  }
}
