/** Gameplay math deliberately has no rendering import. Mutable arguments are
 * explicit: vectors received through world and enemy APIs may be scratch. */
import type { Vec3 } from '../shared/contracts';

export function point(x=0,y=0,z=0):Vec3 {return {x,y,z};}
export const PI=Math.PI;
export const DEG=PI/180;
export const zero=point();
export const down=point(0,-1,0);
export const up=point(0,1,0);
export function set(v:Vec3,x:number,y:number,z:number):Vec3 {
  v.x=x;v.y=y;v.z=z;
  return v;
}
export function copy(v:Vec3,s:Vec3):Vec3 {return set(v,s.x,s.y,s.z);}
export function plus(v:Vec3,s:Vec3,t:number):Vec3 {
  v.x+=s.x*t;v.y+=s.y*t;v.z+=s.z*t;
  return v;
}
export function scale(v:Vec3,k:number):Vec3 {
  v.x*=k;v.y*=k;v.z*=k;
  return v;
}
export function addTo(out:Vec3,v:Vec3,w:Vec3,t:number):Vec3 {
  return set(out,v.x+w.x*t,v.y+w.y*t,v.z+w.z*t);
}
export function subtract(out:Vec3,a:Vec3,b:Vec3):Vec3 {
  return set(out,a.x-b.x,a.y-b.y,a.z-b.z);
}
export function lengthSq(v:Vec3):number {return v.x*v.x+v.y*v.y+v.z*v.z;}
export function magnitude(v:Vec3):number {return Math.sqrt(lengthSq(v));}
export function range(a:Vec3,b:Vec3):number {
  const x=a.x-b.x,y=a.y-b.y,z=a.z-b.z;
  return Math.sqrt(x*x+y*y+z*z);
}
export function horizontal(v:Vec3):number {return Math.sqrt(v.x*v.x+v.z*v.z);}
export function normalize(v:Vec3):Vec3 {
  const m=lengthSq(v);
  return m<1e-14?set(v,0,0,0):scale(v,1/Math.sqrt(m));
}
export function limit(v:Vec3,max:number):Vec3 {
  const m=lengthSq(v);
  if (m>max*max) scale(v,max/Math.sqrt(m));
  return v;
}
export function dot(a:Vec3,b:Vec3):number {return a.x*b.x+a.y*b.y+a.z*b.z;}
export function dot2(a:Vec3,b:Vec3):number {return a.x*b.x+a.z*b.z;}
export function cross(out:Vec3,a:Vec3,b:Vec3):Vec3 {
  return set(out,a.y*b.z-a.z*b.y,a.z*b.x-a.x*b.z,a.x*b.y-a.y*b.x);
}
export function lerp(a:number,b:number,t:number):number {return a+(b-a)*t;}
export function clamp(v:number,a:number,b:number):number {return v<a?a:v>b?b:v;}
export function approach(v:number,goal:number,rate:number,dt:number):number {
  return goal+(v-goal)*Math.exp(-rate*dt);
}
export function smooth(t:number):number {
  const x=clamp(t,0,1);
  return x*x*(3-2*x);
}
export function inside(p:Vec3,a:Vec3,b:Vec3):boolean {
  return p.x>=a.x&&p.x<=b.x&&p.y>=a.y&&p.y<=b.y&&p.z>=a.z&&p.z<=b.z;
}
export function finite(v:Vec3):boolean {
  return Number.isFinite(v.x)&&Number.isFinite(v.y)&&Number.isFinite(v.z);
}

/** Camera basis for +Y up, -Z forward. The gameplay basis carries pitch but
 * never view kick, roll or head bob. A hit cannot redirect a later input. */
export class Aim {
  readonly forward=point(0,0,-1);
  readonly level=point(0,0,-1);
  readonly right=point(1,0,0);
  readonly up=point(0,1,0);
  yaw=0;
  pitch=0;
  set(yaw:number,pitch:number):void {
    if (!Number.isFinite(yaw)||!Number.isFinite(pitch)) return;
    this.yaw=yaw;
    this.pitch=clamp(pitch,-1.495,1.495);
    const sy=Math.sin(this.yaw),cy=Math.cos(this.yaw);
    const sp=Math.sin(this.pitch),cp=Math.cos(this.pitch);
    set(this.right,cy,0,-sy);
    set(this.level,-sy,0,-cy);
    set(this.forward,-sy*cp,sp,-cy*cp);
    set(this.up,sy*sp,cp,cy*sp);
  }
  turn(dYaw:number,dPitch:number):void {
    if (dYaw||dPitch) this.set(this.yaw+dYaw,this.pitch+dPitch);
  }
  point(out:Vec3,origin:Vec3,x:number,y:number,z:number):Vec3 {
    copy(out,origin);
    plus(out,this.right,x);
    plus(out,this.up,y);
    return plus(out,this.forward,-z);
  }
  direction(out:Vec3,x:number,y:number,z:number):Vec3 {
    return this.point(out,zero,x,y,z);
  }
}
