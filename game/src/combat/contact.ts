import { Matrix4,Vector3 } from 'three/webgpu';
import { Layer,type BladeSweep,type CutEvent,type Vec3,type WorldApi,type PlayerApi } from '../shared/contracts';
import type { Joints } from '../enemies/joints';
import type { Chassis,Socket } from '../enemies/data';

export const barriers=Layer.WorldSolid|Layer.WorldThin|Layer.Breakable;
const v=()=>new Vector3();
const epsilon=1e-10;
const unit=(x:number)=>Math.max(0,Math.min(1,x));
type Bounds=NonNullable<Socket['hurt']>;

/** A swept quadrilateral, not a forward cone. Bring each vertex into
 * the unit ball formed by a particular joint's local ellipsoid. The
 * nearest point is either the perpendicular projection into a face
 * or a point on its boundary. Explicit edge queries keep the answer
 * finite on a stationary stroke, a thrust and terrain-clipped points.
 *
 * This class belongs to the fixed-step director; at most one stroke or
 * returned bolt is tested at a time. No world-space shape allocation. */
export class Contact {
  private readonly local=new Matrix4();
  private readonly a=v();private readonly b=v();private readonly c=v();private readonly d=v();
  private readonly e0=v();private readonly e1=v();private readonly ortho=v();
  private readonly tmp=v();private readonly candidate=v();
  private readonly closest=v();private readonly center=v();private readonly axes=v();
  private readonly dir=v();private readonly other=v();
  private sq=Infinity;
  readonly point=v();
  readonly normal=v();
  readonly travel=v();
  readonly from=v();
  part='';
  behind=false;
  distance=Infinity;
  tested=0;
  blocked=0;
  private edge(a:Vector3,b:Vector3):void {
    this.tmp.subVectors(b,a);
    const n=this.tmp.lengthSq();
    const t=n>epsilon?unit(-a.dot(this.tmp)/n):0;
    this.tmp.multiplyScalar(t).add(a);
    const r=this.tmp.lengthSq();
    if (r<this.sq) {this.sq=r;this.closest.copy(this.tmp);}
  }
  private plane(a:Vector3,b:Vector3,c:Vector3):void {
    const ab=this.e0.subVectors(b,a),ac=this.e1.subVectors(c,a);
    const n=this.ortho.crossVectors(ab,ac);
    const square=n.lengthSq();
    if (square<epsilon) return;
    const gap=n.dot(a);
    const r=gap*gap/square;
    if (r>=this.sq) return;
    const foot=this.candidate.copy(n).multiplyScalar(gap/square);
    // Dot a cross product of each directed edge with the vector from
    // the edge to O. The perpendicular component vanishes in the test.
    if (this.tmp.crossVectors(a,b).dot(n)<-epsilon ||
        this.tmp.crossVectors(b,c).dot(n)<-epsilon ||
        this.tmp.crossVectors(c,a).dot(n)<-epsilon) return;
    this.sq=r;
    this.closest.copy(foot);
  }
  private prepare(model:Matrix4,box:Bounds,skin:number):void {
    this.local.copy(model).invert();
    this.center.set(box[0],box[1],box[2]);
    this.axes.set(box[3]+skin,box[4]+skin,box[5]+skin);
    this.sq=Infinity;
  }
  private vertex(dst:Vector3,p:Vec3):void {
    dst.copy(p).applyMatrix4(this.local).sub(this.center).divide(this.axes);
  }
  /** Also exported for regression tests against thin between-step hits. */
  sweep(s:BladeSweep,model:Matrix4,box:Bounds,skin=.023):number {
    this.prepare(model,box,skin);
    const {a,b,c,d}=this;
    this.vertex(a,s.prevBase);this.vertex(b,s.prevTip);
    this.vertex(c,s.tip);this.vertex(d,s.base);
    this.plane(a,b,c);this.plane(c,d,a);
    this.edge(a,b);this.edge(b,c);this.edge(c,d);this.edge(d,a);this.edge(a,c);
    return this.sq;
  }
  private ray(a:Vec3,b:Vec3,model:Matrix4,box:Bounds,skin:number):number {
    this.prepare(model,box,skin);
    this.vertex(this.a,a);this.vertex(this.b,b);
    this.edge(this.a,this.b);
    return this.sq;
  }
  line(world:WorldApi,eye:Vec3,to:Vec3,slack=.018):boolean {
    const delta=this.dir.subVectors(to,eye);
    const d=delta.length()-slack;
    return d<=epsilon || !world.raycast(eye,delta,d,barriers).hit;
  }
  /** Returns the optical contact with the visible side. A shield in
   * front takes priority over the arm beneath it, but the exposed
   * dorsal cell can only be selected by an actual rear intersection.
   * Use the unclamped plane of the edge even on a glancing contact. */
  trace(world:WorldApi,kit:Chassis,body:Joints,removed:number,origin:Vec3,
        stroke:BladeSweep|null,end?:Vec3):boolean {
    this.part='';this.behind=false;this.distance=Infinity;
    body.build(1);
    // The +Z axis of the *posed trunk* defines its back. Looking at
    // the rear from above while the actor turns is a valid core cut.
    const torso=body.get('waist').model;
    const toward=this.other.setFromMatrixColumn(torso,2).normalize();
    const eyeSide=this.dir.setFromMatrixPosition(torso).sub(origin).normalize().dot(toward);
    const behind=eyeSide>.379;
    let best=Infinity;
    for (let i=0;i<body.count;i++) {
      const socket=kit.spec.joints[i];
      if (!socket.hurt || (removed & (1<<i))) continue;
      const model=body.origins[i].model;
      this.tested++;
      const core=socket.name==='core';
      const skin=stroke?(core?.012:.028):.061;
      const hit=stroke?this.sweep(stroke,model,socket.hurt,skin):
        this.ray(origin,end!,model,socket.hurt,skin);
      if (hit>1+1e-6) continue;
      const p=this.candidate.copy(this.closest).multiply(this.axes).add(this.center).applyMatrix4(model);
      const distance=this.dir.subVectors(p,origin).length();
      if (distance<.0001) continue;
      const rank=distance+(core?(behind?-2.1:.28):socket.name==='shield'&&!behind?-.38:0);
      if (rank>=best) continue;
      if (stroke && !this.line(world,origin,p)) {this.blocked++;continue;}
      best=rank;this.distance=distance;
      this.point.copy(p);this.part=socket.name;this.behind=core&&behind;
    }
    if (!this.part) return false;
    this.from.subVectors(this.point,origin).normalize();
    if (stroke) {
      this.travel.copy(stroke.edgeDir).normalize();
      this.normal.copy(stroke.planeNormal).normalize();
    } else {
      this.travel.set(1,.376,-.071).normalize();
      this.normal.crossVectors(this.from,this.travel).normalize();
    }
    if (this.travel.lengthSq()<.2) this.travel.set(1,0,0);
    if (this.normal.lengthSq()<.2) this.normal.set(0,1,0);
    return true;
  }
  event(s:BladeSweep,dt:number):CutEvent {
    const span=this.dir.subVectors(s.tip,s.base);
    const length=span.lengthSq();
    const t=length<epsilon?1:unit(this.tmp.subVectors(this.point,s.base).dot(span)/length);
    const now=this.a.lerpVectors(s.base,s.tip,t);
    const then=this.b.lerpVectors(s.prevBase,s.prevTip,t);
    const speed=now.distanceTo(then)/Math.max(dt,1e-5);
    return this.snapshot(s.swingId,s.attack,speed);
  }
  snapshot(swingId:number,attack:string,speed:number):CutEvent {
    // The event is kept by the caller and can outlive this slot.
    return {swingId,attack,speed,point:this.point.clone(),planeNormal:this.normal.clone(),
      edgeDir:this.travel.clone(),from:this.from.clone()};
  }
}

/** Earliest hit of a relative line segment on an upright rounded
 * capsule. Both the runner and bolt can travel in a single tick. A
 * head-on crossing may miss both endpoints and still be a valid hit.
 * The cylinder and end spheres are tested separately. */
export function capsuleTime(a:Vec3,b:Vec3,old:Vec3,now:Vec3,half:number,radius:number):number {
  const x=a.x-old.x,y=a.y-old.y,z=a.z-old.z;
  const u=b.x-now.x-x,v=b.y-now.y-y,w=b.z-now.z-z;
  const aa=u*u+w*w,bb=x*u+z*w,cc=x*x+z*z-radius*radius;
  const excess=Math.max(0,Math.abs(y)-half);
  if (cc+excess*excess<=0) return 0;
  let best=Infinity;
  const disc=bb*bb-aa*cc;
  if (aa>epsilon && disc>=0) {
    const t=(-bb-Math.sqrt(disc))/aa;
    if (t>=0 && t<=1 && Math.abs(y+v*t)<=half) best=t;
  }
  const speed=aa+v*v;
  if (speed<epsilon) return best;
  for (let sign=-1;sign<=1;sign+=2) {
    const h=y-half*sign;
    const l=bb+h*v;
    const d=l*l-speed*(cc+h*h);
    if (d<0) continue;
    const t=(-l-Math.sqrt(d))/speed;
    if (t>=0 && t<=1 && t<best) best=t;
  }
  return best;
}

/** Take the closest point on the displayed blade. Never return the camera
 * centre when the blade has not yet been evaluated (a bare test rig,
 * first load or a disabled foreground). Both reflection paths use this. */
export function guardContact(player:PlayerApi,point:Vec3,out:Vector3):Vector3 {
  const a=player.bladeBase,b=player.bladeTip;
  const u=b.x-a.x,v=b.y-a.y,w=b.z-a.z;
  const length=u*u+v*v+w*w;
  if (length<.0001 || length>36) return out.copy(point);
  const t=unit((u*(point.x-a.x)+v*(point.y-a.y)+w*(point.z-a.z))/length);
  const x=a.x+u*t,y=a.y+v*t,z=a.z+w*t;
  // A guard can start on the same tick as a checkpoint reset. Reject
  // obsolete coordinates before they can draw a ribbon across the map.
  if ((x-point.x)**2+(y-point.y)**2+(z-point.z)**2>9) return out.copy(point);
  return out.set(x,y,z);
}

/** Minimum centreline distance from an arbitrary moving point to a
 * moving upright capsule axis. The squared-distance function is three
 * convex quadratics joined at ±half. Only an interior derivative root
 * can describe a near miss, not an approaching shot or a wall contact.
 * Returns the distance and segment contact parameter on the point. */
export class ClosestPass {
  at=0;
  distance=Infinity;
  test(a:Vec3,b:Vec3,last:Vec3,now:Vec3,half:number):void {
    const px=a.x-last.x,py=a.y-last.y,pz=a.z-last.z;
    const dx=b.x-now.x-px,dy=b.y-now.y-py,dz=b.z-now.z-pz;
    const flat=dx*dx+dz*dz,speed=flat+dy*dy;
    const dot=dx*px+dz*pz;
    let t=flat>epsilon?-dot/flat:0;
    const y=py+dy*t;
    if (speed>epsilon) {
      if (y>half) t=-(dot+dy*(py-half))/speed;
      else if (y< -half) t=-(dot+dy*(py+half))/speed;
    }
    this.at=t;
    const u=unit(t),h=Math.max(0,Math.abs(py+dy*u)-half);
    this.distance=Math.hypot(px+dx*u,h,pz+dz*u);
  }
}
