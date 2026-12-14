import {Vector3,type PerspectiveCamera} from 'three/webgpu';
import type {MotionBank,Beat} from './capture';
import {markerNames} from './capture';
import {attackFor} from './attack';
import {Articulation} from './motion';
import {Joints} from './joints';
import type {Chassis} from './data';

const v=()=>new Vector3();
const all:readonly Beat[]=[...markerNames,'L','R'];
const smooth=(a:number)=>a*a*(3-2*a);
export const exercises=['strike','turn','parry','fracture','notice'] as const;
export type Exercise=typeof exercises[number];

/** One continuous, full-rate, profile review. No resets, editor scrubs,
 * screen-space tracking of the wrists or in-place approximation. The
 * actual controller extracts a moving cycle, crosses to an attack at
 * the requested warning marker, then takes the authored recovery back
 * to idle. A stationary metric floor exposes unconvincing planting. */
export class Procession {
  readonly joints=new Joints();
  readonly rig=new Articulation(this.joints);
  readonly direction=v();
  readonly home=v();
  readonly target=v();
  readonly look=v();
  readonly cameraPoint=v();
  readonly axis=v();
  readonly emitter=v();
  readonly drive=v();
  readonly follow=v();
  readonly interruptedAt:number;
  readonly kit:Chassis;
  readonly markers:{tick:number;time:number;name:Beat;clip:string}[]=[];
  readonly heading:number;
  readonly height:number;
  readonly distance:number;
  readonly lead:number;
  readonly travel:number;
  readonly windTick:number;
  readonly finishTick:number;
  readonly ticks:number;
  readonly entry:string;
  readonly id:string;
  readonly span:number;
  tick=0;
  age=0;
  constructor(kit:Chassis,readonly bank:MotionBank,readonly camera:PerspectiveCamera,
      id:string,entry:string,angle:number,cycles:number,readonly exercise:Exercise='strike') {
    this.kit=kit;
    this.kit.motion=bank;
    this.id=id;this.entry=entry;
    const approach=bank.get(entry);
    const action=attackFor(kit,bank.get(id));
    this.heading=Math.PI+angle;
    this.direction.set(Math.sin(angle),0,Math.cos(angle));
    this.windTick=exercise==='notice'?105:Math.round(approach.duration*120*cycles);
    this.interruptedAt=this.windTick+Math.round((action.descending-action.wind+.056)*120);
    this.finishTick=exercise==='turn'?this.windTick+Math.ceil((bank.get('turnL180').duration+.883)*120):
      exercise==='parry'?this.windTick+Math.ceil(bank.get('parry').duration*120):
      exercise==='notice'?this.windTick+Math.ceil((bank.get('alert').duration+.857)*120):
      exercise==='fracture'?this.interruptedAt+Math.ceil(bank.get('break').duration*120):
      this.windTick+Math.ceil((action.end-action.wind)*120-1e-6);
    this.ticks=this.finishTick+107;
    this.travel=approach.distance*cycles*kit.spec.scale;
    this.home.copy(this.direction).multiplyScalar(-this.travel*.58);
    this.lead=action.advance;
    // Include the tallest trailing claw during the airborne back arch,
    // not just the leading claw on the landing contact. Use a single
    // horizontal dolly, leaving the floor fixed through takeoff.
    this.height=kit.spec.scale*(kit.spec.role==='brute'?2.273:kit.spec.role==='leaper'?3.094:1.967);
    // Constant framing and lens throughout the take, even during a
    // leap, recoil and crouch. The dolly moves along the approach line.
    this.span=this.height*1.258;
    this.distance=this.span*3.887;
    camera.fov=2*Math.atan(.5*this.span/this.distance)*180/Math.PI;
    camera.updateProjectionMatrix();
    this.reset();
  }
  get graph(){return this.rig.captured!;}
  reset():void {
    this.joints.setup(this.kit,this.home,this.heading);
    this.rig.setup(this.kit.spec.role,.01326);
    this.tick=this.age=this.markers.length=0;
    this.rig.gesture.aim.copy(this.direction);
    if (this.exercise!=='notice') this.graph.lane(this.entry,0);
    this.follow.copy(this.home);
    this.rig.animate(0);
    this.joints.remember();
    this.cameraAt(0);
  }
  private cameraAt(t:number):void {
    const w=this.windTick/120;
    const dt=.327;
    const v=this.travel/w;
    const u=Math.max(0,Math.min(1,(t-w+dt)/(dt*2)));
    // Integral of eased deceleration, preserving continuous velocity.
    const dolly=t<=w-dt?t*v:v*(w-dt+dt*2*(u-u*u*u+.5*u*u*u*u));
    const progress=Math.max(0,Math.min(1,(t-w)/Math.max(.003,this.graph.contact?.contact??1)));
    const extra=this.lead*smooth(progress);
    if (this.exercise==='strike') {
      this.look.copy(this.home).addScaledVector(this.direction,dolly+extra+.339*this.kit.spec.scale);
    } else {
      // Same lens and floor throughout each interruption. A short
      // translation-only dolly keeps the heavy's rear foot visible as
      // the actual turn clip takes the actor back across the lane.
      this.follow.lerp(this.joints.foot,1-Math.exp(-1/10));
      this.look.copy(this.follow).addScaledVector(this.direction,this.kit.spec.scale*.128);
    }
    this.look.y=this.height*.478;
    this.cameraPoint.copy(this.look);
    this.cameraPoint.y+=this.kit.spec.scale*.588;
    this.cameraPoint.z+=this.distance;
    this.camera.position.copy(this.cameraPoint);
    this.camera.lookAt(this.look);
    this.camera.updateMatrixWorld();
  }
  private drill(dt:number):void {
    const a=this.graph,r=this.joints,g=this.rig.gesture,t=this.tick;
    const speed=this.bank.get('walk').speed*r.size;
    this.drive.copy(this.direction).multiplyScalar(speed);
    switch(this.exercise) {
      case 'notice':
        if (t===this.windTick) a.alert();
        if (t<this.windTick) this.drive.setScalar(0);
        a.navigate(dt,this.drive,this.heading,4.2,false);
        break;
      case 'turn':
        if (t<this.windTick) a.lane(this.entry,dt);
        else {
          this.drive.negate();
          a.navigate(dt,this.drive,this.heading+Math.PI-.00001,4.2,false);
        }
        break;
      case 'parry':
      case 'fracture': {
        const breakPlate=this.exercise==='fracture';
        const impact=breakPlate?this.interruptedAt:this.windTick;
        if (t<this.windTick) a.lane(this.entry,dt);
        else if (t<impact) {
          if (t===this.windTick) {
            const action=attackFor(this.kit,this.bank.get(this.id));
            a.begin(action,action.gap);
          }
          a.perform(dt,this.heading,0);
        } else if (t===impact) {
          g.broken=breakPlate;
          a.react(breakPlate?'fracture':'parry');
          a.recoil(dt);
        } else if (a.act==='recoil'&&!a.play.finished) a.recoil(dt);
        else {
          if (a.act==='recoil') a.finish();
          a.navigate(dt,this.drive.setScalar(0),this.heading,4.2,g.broken);
        }
      }
    }
    g.tracking=false;
  }
  step(dt:number):void {
    if (this.tick>=this.ticks) return;
    const g=this.rig.gesture,p=this.graph.play,a=this.graph;
    const r=this.joints;
    this.tick++;this.age+=dt;
    g.t=this.age;
    r.remember();
    if (this.exercise!=='strike') this.drill(dt);
    else if (this.tick<this.windTick) {
      a.lane(this.entry,dt);
    } else if (this.tick<=this.finishTick) {
      if (this.tick===this.windTick) {
        const action=attackFor(this.kit,this.bank.get(this.id));
        a.begin(action,action.gap);
        this.target.copy(r.foot).addScaledVector(this.direction,10.74);
        this.target.y=1.136;
      }
      a.perform(dt,this.heading,0);
    } else if (this.tick===this.finishTick+1) a.finish();
    if (this.tick<=this.finishTick||this.exercise!=='strike') {
      r.foot.add(a.delta);r.foot.y=g.vault;
      g.velocity.subVectors(r.foot,r.previousFoot).multiplyScalar(1/dt);
      a.record();
      for (const name of all) if (p.fired(name)) {
        this.markers.push({tick:this.tick,time:p.seconds,clip:p.name,name});
      }
    } else g.velocity.setScalar(0);
    g.aimAt.copy(this.target);
    g.tracking=a.optical&&a.inAction;
    if (g.tracking) g.aim.copy(this.target).sub(r.foot).setY(this.target.y-this.height*.73).normalize();
    this.rig.animate(dt);
    this.cameraAt(this.age);
  }
  state() {
    const r=this.joints;
    const w=attackFor(this.kit,this.bank.get(this.id));
    r.point(w.socket,this.emitter,...this.kit.spec.joints[r.index[w.socket]].emit!);
    this.axis.setFromMatrixColumn(r.get(w.socket).model,1).normalize().negate();
    return {ticks:this.ticks,tick:this.tick,age:this.age,wind:this.windTick,finish:this.finishTick,
      attack:this.id,approach:this.entry,exercise:this.exercise,interruptedAt:this.interruptedAt,
      markers:this.markers,player:this.graph.state(),heading:r.yaw,broken:this.rig.gesture.broken,
      root:r.foot.toArray(),pelvis:r.get('root').p.toArray(),arm:this.emitter.toArray(),
      axis:this.axis.toArray(),camera:this.camera.position.toArray()};
  }
}
