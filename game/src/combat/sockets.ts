import { Vector3 } from 'three/webgpu';
import { MOVE,type PlayerApi,type Vec3,type WorldApi } from '../shared/contracts';
import type { Joints } from '../enemies/joints';
import { barriers,capsuleTime } from './contact';
import type { Intent } from '../enemies/unit';

const v=()=>new Vector3();
type Limb='edge'|'shield'|'hammer'|'grab';
class Tooth {
  readonly before=v();
  readonly now=v();
  radius=0;
}

/** Retain the two true FK samples of a succession of closely spaced
 * rounded sections. The sections undergo independent continuous sweeps
 * against the *moving* player capsule. Each diameter exceeds the step
 * between sections, including at K-77 scale. No angular cone, root-space
 * forward-distance guess or camera ray is part of the melee hit test.
 * Both surface normals and the follow-through come from posed joints. */
export class ContactBand {
  readonly teeth=Array.from({length:54},()=>new Tooth());
  readonly base=v();
  readonly tip=v();
  readonly other=v();
  readonly start=v();
  readonly point=v();
  readonly travel=v();
  readonly guard=v();
  private readonly to=v();
  private readonly player=v();
  private readonly source=v();
  private readonly delta=v();
  private valid=false;
  count=0;
  sampled=0;
  tested=0;
  blocked=0;
  deflected=false;
  hits=0;
  closest=Infinity;
  channel:Limb='edge';
  reset():void {
    this.count=this.sampled=this.tested=this.blocked=this.hits=0;
    this.neutral();
  }
  neutral():void {
    this.valid=this.deflected=false;this.closest=Infinity;
    this.player.setScalar(1e6);
  }
  private sample(a:Vec3,b:Vec3,portion:number,radius:number):void {
    const tooth=this.teeth[this.count++];
    tooth.before.copy(tooth.now);
    tooth.now.lerpVectors(a,b,portion);
    tooth.radius=radius;
    if (!this.valid) tooth.before.copy(tooth.now);
  }
  private tool(s:Joints,side:'hammer'|'grab',a:Vector3,b:Vector3):void {
    const hand=side==='grab'?1:-1;
    s.point(side,a,hand*.044,.047,0);
    s.point(side,b,hand*.032,-.373,0);
    for (let j=0;j<6;j++) this.sample(a,b,j/5,(j===5?.082:.151)*s.size);
  }
  edgeTip(s:Joints,point:Vector3):void {
    s.point('edge',point,-.097,-.791,.11);
  }
  take(s:Joints,p:PlayerApi,kind:Intent,guard:boolean):void {
    this.count=0;
    this.sampled++;
    this.deflected=false;
    const b=this.base,t=this.tip;
    if (kind==='slash') {
      this.channel='edge';
      s.point('edge',b,-.011,.008,0);
      this.edgeTip(s,t);
      for (let j=0;j<=11;j++) this.sample(b,t,j/11,(j===11?.046:.066)*s.size);
    } else if (kind==='leap') {
      this.channel='edge';
      s.point('edge',b,-.017,.006,.009);s.point('edge',t,-.103,-.451,.179);
      s.point('grab',this.start,.017,.006,.009);s.point('grab',this.other,.103,-.451,.179);
      for (let j=0;j<=7;j++) {
        this.sample(b,t,j/7,.074*s.size);
        this.sample(this.start,this.other,j/7,.074*s.size);
      }
    } else if (kind==='rush' && guard) {
      this.channel='shield';
      // Swept convex face. At the four corners cut away the missing
      // rows of the bevel instead of pretending it is a full rectangle.
      for (let j=-2;j<=2;j++) {
        const x=j*.14,z=.222-.011*j*j;
        const edge=Math.abs(j)===2?.336:.478;
        s.point('shield',this.start,x,-edge-.033,z);
        s.point('shield',this.other,x,edge-.033,z);
        for (let k=0;k<=8;k++) this.sample(this.start,this.other,k/8,.106*s.size);
      }
      s.point('shield',b,0,-.45,.231);
      s.point('shield',t,0,.45,.231);
    } else {
      this.channel='hammer';
      this.tool(s,'hammer',b,t);
      if (kind==='slam') this.tool(s,'grab',this.start,this.other);
    }
    if (!this.valid || this.player.distanceToSquared(p.position)>9) {
      this.player.copy(p.position);
    }
    this.valid=true;
  }
  /** Call once after each sample even during the load and recovery,
   * so the runner's old centre is on the same clock as the two poses. */
  end(p:PlayerApi):void {this.player.copy(p.position);}
  sweep(world:WorldApi,root:Vec3,heading:Vec3,p:PlayerApi,parryable:boolean):boolean {
    if (!this.valid||!this.count) return false;
    const crouched=p.state==='slide'||p.eye.y-p.position.y<.56;
    const half=.5*(crouched?MOVE.crouchHeight:MOVE.capsuleHeight)-MOVE.capsuleRadius;
    const guard=parryable && p.deflecting &&
      p.forward.x*heading.x+p.forward.z*heading.z<-.086;
    const margin=MOVE.capsuleRadius+(guard?.308:.014);
    let best=Infinity;
    this.source.copy(root);this.source.y+=.898;
    for (let j=0;j<this.count;j++) {
      const q=this.teeth[j];
      this.tested++;
      const t=capsuleTime(q.before,q.now,this.player,p.position,half,q.radius+margin);
      if (t>=best) continue;
      const at=this.to.lerpVectors(q.before,q.now,t);
      // Reject contacts if either the tool would pass through a column,
      // or a thin panel separates the runner from the tool. Test both:
      // sensor diameters alone are large enough to span a thin rail.
      const ray=this.delta.subVectors(at,this.source);
      const span=ray.length();
      if (span>.046 && world.raycast(this.source,ray,span-.027,barriers).hit) {this.blocked++;continue;}
      ray.subVectors(p.position,at);
      const second=ray.length();
      if (second>.052 && world.raycast(at,ray,second-.037,barriers).hit) {this.blocked++;continue;}
      best=t;
      this.point.copy(at);
      this.travel.subVectors(q.now,q.before);
      if (this.travel.lengthSq()<.000001) this.travel.copy(heading);
      this.travel.normalize();
    }
    if (!Number.isFinite(best)) return false;
    this.hits++;
    this.closest=best;
    this.deflected=guard;
    return true;
  }
  state() {
    return {socket:this.channel,sections:this.count,sampled:this.sampled,traces:this.tested,
      occluded:this.blocked,contacts:this.hits,subtick:Number.isFinite(this.closest)?this.closest:null,
      point:this.point.toArray(),root:this.base.toArray(),tip:this.tip.toArray(),other:this.other.toArray()};
  }
}
