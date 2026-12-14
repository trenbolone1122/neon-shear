import {makePose,type Rig} from 'kiln-engine/camera';
import {Vector3} from 'three/webgpu';
import type {View,Context} from '../viewmodel/render';
import {Lens,streetPoint} from '../viewmodel/optics';
import type {VfxParams} from '../shared/contracts';
import type {Pilot} from './pilot';
import {EyeClearance} from './clearance';
import {DEG,point,copy} from './math';

/** CameraDirector owns shake and the discontinuity signal. We submit a
 * point-of-view rig, never an orbit approximating one. Lens and foreground
 * optics are sampled at the same alpha before the world chooses its LODs. */
export class EyeCamera implements Rig {
  readonly pose=makePose();
  private readonly cable=new Vector3();
  private readonly trail={base:new Vector3(),tip:new Vector3(),sequence:-1,
    inspect:false,clip:'',time:0,dt:0};
  private inspectFrames=0;
  private readonly lens=new Lens();
  private readonly clearance:EyeClearance;
  private strokeSamples=0;
  private guardSamples=0;
  private strokeFrames=0;
  private residual=0;
  private maxResidual=0;
  private readonly screenNear=new Vector3();
  private readonly screenFar=new Vector3();
  private readonly beam:VfxParams;
  private readonly light=point(.16,.25,.48);
  private strength=.5;
  private probeTime=0;
  private transition=-1;
  private fov:number;
  private motion:number;
  private previous=0;
  private samples=0;
  private aiming=false;
  private releasing=false;
  private readonly iris={vignette:0};

  constructor(private readonly player:Pilot,private readonly view:View,private readonly ctx:Context) {
    const {director,camera}=view;
    this.clearance=new EyeClearance(player);
    this.fov=Number(ctx.settings.get('fov'));
    this.motion=Number(ctx.settings.get('motion'));
    camera.rotation.order='YXZ';
    director.use(this);
    director.shake.options.maxOffset=.034;
    director.shake.options.maxRoll=.024;
    director.shake.options.frequency=26.25;
    director.shake.options.decay=3.91;
    this.beam={position:this.cable,to:player.movement.rope};
    ctx.scope.add(ctx.settings.onChange((name,value)=>{
      if (name==='fov') this.fov=Number(value);
      if (name==='motion') this.motion=Number(value);
    }),'player/camera settings');
    view.restorePlayer=()=>this.late(0,1);
    ctx.scope.add(()=>{view.restorePlayer=undefined;},'player/camera binding');
    this.late(0,1);
  }

  snap():void {
    const p=this.player;
    this.clearance.reset();
    this.view.director.shake.trauma=0;
    this.probeTime=0;
    this.pose.x=p.eye.x;
    this.pose.y=p.eye.y;
    this.pose.z=p.eye.z;
    this.pose.tx=p.eye.x+p.forward.x;
    this.pose.ty=p.eye.y+p.forward.y;
    this.pose.tz=p.eye.z+p.forward.z;
    this.pose.fov=this.fov;
    this.pose.roll=0;
  }

  /** Inspection aperture is a slowly varying photographic base, not
   * a burst. Feed only that component of the post contract: damage,
   * speed lines and temporal pulses remain independently composed.
   * Use the actual focus track, not a second timer, so the handoff
   * follows the authored rack including its pass back toward infinity.
   * A pin, new subject, interruption or death returns the base to zero
   * even on a late-only camera cut. */
  private aperture():void {
    const p=this.player;
    const focused=!this.view.pinned&&p.alive&&p.inspection.active;
    const amount=focused?p.deck.row[p.deck.atlas.lens+3]:0;
    const next=Math.min(1,Math.max(0,amount))*.117;
    if (next===this.iris.vignette) return;
    this.iris.vignette=next;
    p.services.vfx?.setScreenBase(this.iris);
  }

  /** The next module consumes visualBase/Tip in fixed(), including each
   * intermediate sample when four ticks go by inside a single RAF. */
  fixed():void {
    this.aperture();
    const p=this.player;
    // A deliberate guard has no damaging sweep. Registering only during
    // an active sweep left that entire window in the unprojected space;
    // a return burst could sit below the actual guard in a wide lens.
    if (!p.alive||!p.deflecting||this.view.pinned) return;
    const vm=this.view.vm;
    this.lens.solve(p,1,this.fov,this.motion);
    this.clearance.solve(this.lens.eye,this.view.camera.near,this.lens.aperture,
      this.view.camera.aspect,1,0,this.motion,false);
    this.lens.register(p,vm.book.fov,vm.camera.aspect);
    if (p.blade.active) this.strokeSamples++;
    else this.guardSamples++;
  }

  late(dt:number,alpha:number):void {
    this.aperture();
    const {camera,director}=this.view;
    if (this.view.pinned) return;
    const p=this.player,m=p.movement,r=p.response;
    const pose=this.pose;
    const cut=this.transition!==p.phase;
    if (cut) {
      this.transition=p.phase;
      director.cut();
      alpha=1;
    }
    const lens=this.lens;
    const gain=this.motion;
    const aims=this.aiming=m.aiming;
    this.previous=alpha;
    lens.solve(p,alpha,this.fov,gain);
    const cos=Math.cos(lens.pitch);
    pose.x=lens.eye.x;
    pose.y=lens.eye.y;
    pose.z=lens.eye.z;
    pose.tx=pose.x-Math.sin(lens.yaw)*cos;
    pose.ty=pose.y+Math.sin(lens.pitch);
    pose.tz=pose.z-Math.cos(lens.yaw)*cos;
    pose.roll=lens.roll;
    pose.fov=lens.aperture;
    director.shake.scale=gain*(aims?.427:1);
    if (r.trauma>0) {
      director.shake.add(r.trauma);
      r.trauma=0;
    }
    director.apply(camera,dt);
    // The damage response and its sub-centimetre shake both precede
    // clearance. Do not move the gameplay eye or turn the view again.
    this.clearance.solve(camera.position,camera.near,camera.fov,camera.aspect,alpha,dt,gain);
    camera.updateMatrixWorld(true);
    this.probeTime-=dt;
    if (this.probeTime<=0) {
      const sample=p.world.sampleAmbient(p.eye);
      copy(this.light,sample.color);
      this.strength=sample.intensity;
      this.probeTime=.059;
      this.samples++;
    }
    if (cut) this.view.vm.ambient(this.light.x,this.light.y,this.light.z,this.strength,1);
  }

  /** Evaluate the skeleton only for displayed frames. In manual mode the
   * preceding fixed steps already sampled their exact gameplay markers;
   * advancing a second of simulation never draws 120 invisible poses. */
  foreground(alpha:number,dt:number):void {
    const {vm,camera,pinned}=this.view;
    const p=this.player,r=p.response;
    if (pinned) return;
    vm.root.position.copy(this.lens.root);
    vm.root.quaternion.copy(this.lens.inertia);
    vm.animate(p.deck,alpha,1+r.energy);
    vm.ambient(this.light.x,this.light.y,this.light.z,this.strength,dt);
    const inUse=p.alive&&p.movement.hooked;
    const leading=p.alive&&p.blade.active;
    const displayed=p.alive&&vm.root.visible;
    const zoom=displayed||inUse||this.releasing?
      Math.tan(camera.fov*DEG*.5)/Math.tan(vm.camera.fov*DEG*.5):1;
    if (displayed) {
      const front=this.trail;
      streetPoint(front.base,vm.bladeBase,zoom,camera.quaternion,camera.position);
      streetPoint(front.tip,vm.bladeTip,zoom,camera.quaternion,camera.position);
      // A spray sampler needs the displayed sockets even while the prop
      // is in free flight. A negative sequence has no active stroke and
      // must never extend the previous ribbon or produce contact tests.
      front.sequence=leading?p.blade.swingId:-1;
      front.inspect=p.inspection.active;
      front.clip=p.deck.name;
      front.time=p.deck.time;
      front.dt=dt;
      if (front.inspect&&dt>0) this.inspectFrames++;
      this.ctx.events.emit('player:trailTip',front);
    }
    if (displayed&&leading) {
      const front=this.trail;
      this.strokeFrames++;
      // Reproject after dispatch. The near and world depth ranges differ;
      // only the transverse coordinates should be numerically identical.
      this.screenNear.copy(vm.bladeTip).project(vm.camera);
      this.screenFar.copy(front.tip).project(camera);
      this.residual=Math.hypot(this.screenNear.x-this.screenFar.x,this.screenNear.y-this.screenFar.y);
      this.maxResidual=Math.max(this.residual,this.maxResidual);
    }
    if (inUse||this.releasing) {
      // The forearms and the street have independent projection matrices.
      // Match their angular projection at the cuff before changing basis.
      streetPoint(this.cable,vm.cable,zoom,camera.quaternion,camera.position);
      p.services.vfx?.drive('grappleBeam',this.beam,inUse);
    }
    this.releasing=inUse;
  }

  state() {
    const {director,camera}=this.view;
    const {yaw,pitch,roll,aperture,lean}=this.lens;
    return {origin:camera.position.toArray(),fov:camera.fov,near:camera.near,
      clearance:this.clearance.state(),yaw,pitch,roll,
      baseFov:this.fov,movementGain:this.motion,goalFov:aperture,iris:this.iris.vignette,
      lean,cut:director.cutId,shake:director.shake.trauma,
      trail:{samples:this.strokeSamples,guards:this.guardSamples,frames:this.strokeFrames,sequence:this.trail.sequence,
        inspect:this.trail.inspect,inspectFrames:this.inspectFrames,
        residualNdc:this.residual,peakNdc:this.maxResidual,tip:this.trail.tip.toArray(),base:this.trail.base.toArray()},
      aiming:this.aiming,alpha:this.previous,probe:{...this.light},level:this.strength,samples:this.samples,
      beam:this.releasing,cable:this.cable.toArray(),pinned:this.view.pinned,motion:this.motion};
  }
}
