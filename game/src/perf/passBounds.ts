import {Box3,Vector4,StreamDrawUsage,type Frustum,type Matrix4,type InstancedMesh,type RenderTarget,
  type Camera} from 'three/webgpu';

/** Reduce the submission frustum, never the viewport, texture, view or
 * oblique clipping plane. The target already includes the maximum water
 * refraction offset, helper quads and the complete mip-level guard. Expand
 * that exact GPU rectangle by another two physical pixels before changing
 * any culling plane. If a renderer or capture has a nonstandard viewport,
 * deliberately fall back to the unmodified six-plane rejection.
 *
 * WebGPU scissor Y increases downward. Do not reuse this equation on a
 * lower-left driver. Z and W rows must survive bit for bit: they encode
 * the mirror plane, reverse depth and the original far boundary. */
export function scissorFrustum(projection:Matrix4,working:Matrix4,frustum:Frustum,
  camera:Camera,target:RenderTarget|undefined|null):boolean {
  if(!target?.scissorTest||!target.width||!target.height)return false;
  const {width:w,height:h,viewport:v,scissor:s}=target;
  if(v.x!==0||v.y!==0||v.z!==w||v.w!==h||s.z<=0||s.w<=0)return false;
  const x0=Math.max(0,s.x-2),x1=Math.min(w,s.x+s.z+2);
  const y0=Math.max(0,s.y-2),y1=Math.min(h,s.y+s.w+2);
  const width=x1-x0,height=y1-y0;
  if(!(width>0&&height>0)||(width===w&&height===h))return false;
  const sx=w/width,sy=h/height,tx=(w-x0-x1)/width,ty=(y0+y1-h)/height;
  const elements=working.copy(projection).elements;
  for(let start=0;start<16;start+=4) {
    elements[start]=elements[start]*sx+elements[start+3]*tx;
    elements[start+1]=elements[start+1]*sy+elements[start+3]*ty;
  }
  frustum.setFromProjectionMatrix(working,camera.coordinateSystem,camera.reversedDepth);
  return true;
}

/** Reflected vertical envelope before the water-plane clip. Applying
 * the inverse reflection to each side plane is equivalent to reflecting
 * every instance bound, and costs six scalar edits for the entire city.
 * The oblique near plane may only tighten this conservative envelope. */
export function mirrorFrustum(src:Frustum,dst:Frustum,y:number):Frustum|undefined {
  if (y< -4000) return;
  dst.copy(src);
  for (let i=0;i<6;i++) {
    const plane=dst.planes[i];
    plane.constant+=2*plane.normal.y*y;
    plane.normal.y=-plane.normal.y;
  }
  return dst;
}

/**
 * Submission-order bounds, not a single sphere stretching over every district.
 * Three calls intersectsFrustum separately for each actual camera, including
 * the two spot cameras, sun and oblique reflection. An empty warm-up table
 * must not suppress shader compilation or the initial upload.
 *
 * Never rewrite the draw's instance order inside a nested render: the outer
 * camera's commands may still be recording against the very same GPU buffer.
 */
export class InstanceWindow {
  private static readonly byMesh=new WeakMap<InstancedMesh,InstanceWindow>();
  static of(draw:InstancedMesh):InstanceWindow|undefined {return this.byMesh.get(draw);}
  private readonly last:(Matrix4|undefined)[];
  private readonly active:(Box3|undefined)[];
  private changed=false;
  private ready=false;
  constructor(readonly draw:InstancedMesh) {
    const length=draw.instanceMatrix.count;
    InstanceWindow.byMesh.set(draw,this);
    this.last=new Array(length);
    this.active=new Array(length);
    draw.instanceMatrix.setUsage(StreamDrawUsage);
    draw.frustumCulled=true;
    draw.intersectsFrustum=frustum=>{
      if (!this.ready) return true;
      for (let i=0;i<draw.count;i++) {
        const box=this.active[i];
        if (!box||frustum.intersectsBox(box)) return true;
      }
      return false;
    };
  }
  /** Only trim an already admitted record. Allow a 12 mm exterior margin
   * past each normalised plane for f32 vertex and matrix uploads; this is
   * more conservative than Three's group test, never less conservative.
   * A missing or pre-warm bound is intentionally visible in every view. */
  admits(frustum:Frustum,index:number):boolean {
    if (!this.ready) return true;
    const b=this.active[index];
    if (!b) return true;
    for (let i=0;i<6;i++) {
      const q=frustum.planes[i],n=q.normal;
      const x=n.x>=0?b.max.x:b.min.x;
      const y=n.y>=0?b.max.y:b.min.y;
      const z=n.z>=0?b.max.z:b.min.z;
      if (x*n.x+y*n.y+z*n.z+q.constant<-.012) return false;
    }
    return true;
  }
  /** Bound a projected box in *native display* pixels, not mirror texels.
   * X / W - Xc / Wc = (dX - (Xc / Wc) dW) / (Wc + dW).
   * Interval bounds on dX and dW avoid projecting 8 corners, and remain
   * conservative at oblique incidence. Fail open if any box intersects
   * the eye plane or if the caller requests more than one native pixel. */
  subpixel(clip:Matrix4,width:number,height:number,limit:number):boolean {
    if(!this.ready||!(width>0&&height>0&&limit>0&&limit<=1))return false;
    const e=clip.elements;
    for(let i=0;i<this.draw.count;i++) {
      const box=this.active[i];
      if(!box)return false;
      const a=box.min,b=box.max;
      const x=(b.x+a.x)*.5,y=(b.y+a.y)*.5,z=(b.z+a.z)*.5;
      const dx=(b.x-a.x)*.5+.012,dy=(b.y-a.y)*.5+.012,dz=(b.z-a.z)*.5+.012;
      const w=e[3]*x+e[7]*y+e[11]*z+e[15];
      const dw=Math.abs(e[3])*dx+Math.abs(e[7])*dy+Math.abs(e[11])*dz;
      if(!(w>dw))return false;
      const u=Math.abs((e[0]*x+e[4]*y+e[8]*z+e[12])/w);
      const du=Math.abs(e[0])*dx+Math.abs(e[4])*dy+Math.abs(e[8])*dz;
      const v=Math.abs((e[1]*x+e[5]*y+e[9]*z+e[13])/w);
      const dv=Math.abs(e[1])*dx+Math.abs(e[5])*dy+Math.abs(e[9])*dz;
      const rx=width*(du+u*dw),ry=height*(dv+v*dw),allowed=(w-dw)*limit;
      if(!(rx*rx+ry*ry<allowed*allowed))return false;
    }
    return this.draw.count>0;
  }
  /** All matrices except the spinning equipment are immutable. A moving
   * object always gets a fresh transformed master bound and a fresh pose. */
  install(index:number,pose:Matrix4,box:Box3,moving=false):void {
    this.active[index]=box;
    if (moving||this.last[index]!==pose) {
      this.last[index]=pose;
      this.draw.setMatrixAt(index,pose);
      this.changed=true;
    }
  }
  commit(used:number):void {
    const {draw}=this;
    draw.visible=used>0;
    draw.count=used;
    this.ready=true;
    if (!this.changed) return;
    // Matrix uniforms in small batches are backed by the array itself.
    // For true vertex-buffer batches, upload a changed prefix. Never
    // shrink a pending range if a culled pass has not consumed it yet.
    const a=draw.instanceMatrix;
    if (a.count>1024) {
      const pending=a.updateRanges;
      if (pending.length) pending[0].count=Math.max(pending[0].count,used*16);
      else a.addUpdateRange(0,used*16);
    }
    a.needsUpdate=true;
    this.changed=false;
  }
}

// Indices of the six quads of a box, in winding order. A lone top face
// would exclude sloping shoulder pixels or a slab just above the water.
const faces=[0,1,3,2,4,5,7,6,0,1,5,4,2,3,7,6,0,2,6,4,1,3,7,5];
const vertices=(n:number)=>Array.from({length:n},()=>new Vector4());
function distance(p:Vector4,k:number):number {
  switch (k) {
    case 0:return p.w-.00001;
    case 1:return p.w+p.x;
    case 2:return p.w-p.x;
    case 3:return p.w+p.y;
    default:return p.w-p.y;
  }
}
/** Keep the full projected image, resolution, derivatives and mip chain.
 * Rasterize only the rectangle that could feed an actual surface lookup.
 * This works for both reversed WebGPU and standard WebGL depth: clipping
 * to the positive W half-space and four side planes is conservative for
 * both conventions. No stored frustum or previous-frame reprojection. */
export class ReflectionWindow {
  private readonly corners=vertices(8);
  private readonly a=vertices(12);
  private readonly b=vertices(12);
  private left=1;
  private top=1;
  private right=0;
  private bottom=0;
  fraction=1;
  reset():void {
    this.left=this.top=1;
    this.right=this.bottom=0;
  }
  include(box:Box3,y:number,clip:Matrix4):void {
    // The road material has zero reflection past a .31 m vertical
    // offset. Add tolerance for the uploaded positions and transformations.
    const lo=Math.max(y-.32,box.min.y-.007);
    const hi=Math.min(y+.32,box.max.y+.007);
    if (lo>hi) return;
    const p=this.corners;
    for (let i=0;i<8;i++) p[i].set(
      i&1?box.max.x+.007:box.min.x-.007,i&2?hi:lo,
      i&4?box.max.z+.007:box.min.z-.007,1
    ).applyMatrix4(clip);
    for (let i=0;i<faces.length;i+=4) {
      let src=this.a,dst=this.b,n=4;
      for (let j=0;j<4;j++) src[j].copy(p[faces[i+j]]);
      for (let k=0;k<5&&n>=3;k++) {
        let prev=src[n-1],a=distance(prev,k),m=0;
        for (let j=0;j<n;j++) {
          const next=src[j],b=distance(next,k);
          if ((a>=0)!==(b>=0)) dst[m++].lerpVectors(prev,next,a/(a-b));
          if (b>=0) dst[m++].copy(next);
          a=b;prev=next;
        }
        const swap=src;src=dst;dst=swap;n=m;
      }
      for (let j=0;j<n;j++) {
        const q=src[j];
        // screenUV.flipX(); render-target scissor origin is upper left.
        const u=.5-.5*q.x/q.w,v=.5-.5*q.y/q.w;
        this.left=Math.min(this.left,u);this.right=Math.max(this.right,u);
        this.top=Math.min(this.top,v);this.bottom=Math.max(this.bottom,v);
      }
    }
  }
  apply(target:RenderTarget):void {
    const {width:w,height:h}=target;
    this.fraction=1;
    target.scissorTest=false;
    // No valid footprint includes warm-up and detached screenshot paths.
    if (!(this.left<this.right&&this.top<this.bottom)) return;
    // Maximum authored displacement .041 U / .049 V. Two level-five
    // texels cover bilinear taps, iterative odd-sized mip reductions,
    // neighbouring helper invocations and the subpixel rounding guard.
    const dx=Math.max(.075*w,.041*w+66),dy=Math.max(.095*h,.049*h+66);
    const x=Math.max(0,Math.floor((this.left*w-dx)/8)*8);
    const y=Math.max(0,Math.floor((this.top*h-dy)/8)*8);
    const r=Math.min(w,Math.ceil((this.right*w+dx)/8)*8);
    const b=Math.min(h,Math.ceil((this.bottom*h+dy)/8)*8);
    if (r<=x||b<=y) return;
    this.fraction=(r-x)*(b-y)/(w*h);
    target.scissor.set(x,y,r-x,b-y);
    target.scissorTest=this.fraction<1;
  }
}
