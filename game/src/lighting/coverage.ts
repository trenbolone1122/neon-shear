/**
 * Screen coverage of horizontal surfaces. Project the four top corners,
 * then clip the polygon in homogeneous coordinates BEFORE dividing by W.
 * A frustum-box test alone accepts a street completely behind the eye when
 * one long diagonal of its AABB happens to straddle an outer plane.
 *
 * Full-meter XYZ bounds are a conservative upper limit: grilles, puddles
 * and holes can only remove real pixels. The area is a fraction of the
 * full drawing buffer and is independent of the pixel ratio.
 */
import { Vector4,type Matrix4,type Box3 } from 'three/webgpu';

function distance(v:Vector4,edge:number) {
  switch (edge) {
    case 0:return v.w-.001;
    case 1:return v.w+v.x;
    case 2:return v.w-v.x;
    case 3:return v.w+v.y;
    default:return v.w-v.y;
  }
}

export class Coverage {
  private readonly a=Array.from({length:12},()=>new Vector4());
  private readonly b=Array.from({length:12},()=>new Vector4());
  fraction(box:Box3,y:number,clip:Matrix4) {
    let input=this.a,output=this.b,count=4;
    for (let i=0;i<4;i++) {
      const x=i===0||i===3?box.min.x:box.max.x;
      const z=i<2?box.min.z:box.max.z;
      input[i].set(x,y,z,1).applyMatrix4(clip);
    }
    for (let edge=0;edge<5;edge++) {
      let last=input[count-1],a=distance(last,edge),n=0;
      for (let j=0;j<count;j++) {
        const next=input[j],b=distance(next,edge);
        if ((a>=0)!==(b>=0)) output[n++].lerpVectors(last,next,a/(a-b));
        if (b>=0) output[n++].copy(next);
        a=b;last=next;
      }
      if (n<3) return 0;
      count=n;
      const swap=input;input=output;output=swap;
    }
    let area=0,prev=input[count-1];
    for (let i=0;i<count;i++) {
      const next=input[i];
      area+=(prev.x*next.y-next.x*prev.y)/(prev.w*next.w);
      prev=next;
    }
    // Half the shoelace sum, divided by the four-unit NDC rectangle.
    return Math.min(1,Math.abs(area)*.125);
  }
}
