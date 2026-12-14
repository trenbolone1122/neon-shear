/**
 * Conservative angular buckets for the long-axis image of a luminous
 * segment. No world voxelization: a tiny slit, even at the extreme end of
 * a large bank, can have an image which crosses dozens of metres.
 *
 * E eye, P receiving point, A strip centre, U half strip, X transverse
 * unit vector, M reflection vector. Since X is perpendicular to E-P:
 *
 *       (A-P)·X = (A-E)·X
 *   and (A-P)·M ≤ |A-E| + |E-P| (2 (V·N)² - 1)
 *
 * The first property means one direction table covers every point along
 * a primary ray. The second gives a conservative upper bound on the width
 * and distortion of the image. The GPU uses a wider bucket or the full
 * list if the surface is close to normal incidence or violently disturbed.
 * No baked camera assumption, projected texture, history or screen-edge
 * test. A change in buckets is always OUTSIDE the optical envelope.
 */
import * as T from 'three/webgpu';
import * as tsl from 'three/tsl';
type N=any;
const {uniformArray,vec2,max,min,clamp,abs,int,uint,ivec2,floor,countOneBits,
  countTrailingZeros,Loop}=tsl as N;
const side=14,area=side*side,rays=area*3;
const split=20;
const extra=9;
const warp=.079;
const guard=Math.SQRT2/side+.0002;
const axes=Array.from({length:rays},(_,k)=>{
  const face=Math.floor(k/area),u=((k%side)+.5)*2/side-1,v=(Math.floor(k/side)%side+.5)*2/side-1;
  return new T.Vector3(face===0?1:u,face===1?1:face===0?u:v,face===2?1:v).normalize();
});
// Use the quarter-code-level part of the original lobe for a smooth
// shoulder. A bucket cannot truncate any non-zero part of that shoulder.
// The limit is in scene-linear source energy, BEFORE exposure and grade.
export function radiusInWidths(peak:number) {
  return Math.sqrt(Math.max(0,Math.sqrt(peak*8192)-1)/.523)+1.35;
}
export function coneAddress(X:T.Vector3) {
  const a=Math.abs(X.x),b=Math.abs(X.y),c=Math.abs(X.z);
  const face=a>=b&&a>=c?0:b>=c?1:2;
  const q=face===0?X.x:face===1?X.y:X.z;
  const bin=(x:number)=>Math.min(side-1,Math.max(0,Math.floor((x/q+1)*(side/2))));
  return area*face+side*bin(face===2?X.y:X.z)+bin(face===0?X.y:X.x);
}
export class ReflectionCones {
  readonly masks=Array.from({length:rays+1},()=>new T.Vector4(0,0,0,0));
  readonly data=uniformArray(this.masks);
  private readonly a=new Float64Array(40);
  private readonly b=new Float64Array(40);
  private readonly c=new Float64Array(40);
  private readonly margin=new Float64Array(40);
  private readonly expanded=new Float64Array(40);
  private mean=0;
  get average(){return this.mean;}
  build(eye:T.Vector3,positions:T.Vector4[],arms:T.Vector4[],radiance:T.Vector4[],n:number) {
    // Each mask is a positive integer, exact in the 24-bit significand of
    // a float uniform. Two twenty-bit words per footprint fit one vec4.
    const a=this.a,b=this.b,c=this.c,r=this.margin,s=this.expanded;
    for(let i=0;i<n;i++) {
      const p=positions[i],u=arms[i],k=radiance[i].w;
      a[i]=p.x-eye.x;b[i]=p.y-eye.y;c[i]=p.z-eye.z;
      const length=Math.sqrt(a[i]*a[i]+b[i]*b[i]+c[i]*c[i]);
      const half=Math.sqrt(u.x*u.x+u.y*u.y+u.z*u.z);
      // Normalizing a point on a unit cube face has derivative norm at
      // most 1. Both projections can move by at most guard times length.
      const tolerance=(length+half)*guard+.008;
      const tail=k*(.963*p.w+u.w*.0183+.0152);
      const spread=warp+k*.00931;
      r[i]=tolerance+tail+Math.max(.1,length)*spread;
      s[i]=r[i]+extra*spread;
    }
    let total=0;
    for(let j=0;j<rays;j++) {
      const axis=axes[j],x=axis.x,y=axis.y,z=axis.z;
      let m0=0,m1=0,m2=0,m3=0;
      for(let i=0;i<n;i++) {
        const u=arms[i];
        const d=Math.abs(x*a[i]+y*b[i]+z*c[i])-Math.abs(x*u.x+y*u.y+z*u.z);
        if(d>s[i])continue;
        if(i<split) {
          const bit=1<<i;
          m2|=bit;
          if(d<=r[i]){m0|=bit;total++;}
        } else {
          const bit=1<<(i-split);
          m3|=bit;
          if(d<=r[i]){m1|=bit;total++;}
        }
      }
      this.masks[j].set(m0,m1,m2,m3);
    }
    const lo=(1<<Math.min(n,split))-1,hi=(1<<Math.max(0,n-split))-1;
    this.masks[rays].set(lo,hi,lo,hi);
    this.mean=total/rays;
  }
  /** All matching slots in increasing index order. This preserves the
   * sequence of floating point additions even while the masks are changing. */
  visit(X:N,normalCosine:N,range:N,shift:N,visit:(slot:N)=>void) {
    const q=abs(X),x=q.x.greaterThanEqual(max(q.y,q.z)),y=q.y.greaterThanEqual(q.z);
    const face=x.select(int(0),y.select(int(area),int(2*area)));
    const major=x.select(X.x,y.select(X.y,X.z));
    const minor=x.select(X.yz,y.select(X.xz,X.xy));
    const scale=major.lessThan(0).select(-1,1).div(max(.000001,abs(major)));
    const bin=ivec2(clamp(floor(minor.mul(scale).add(1).mul(side/2)),0,side-1));
    const index=face.add(bin.x).add(bin.y.mul(side));
    const spread=normalCosine.mul(normalCosine).mul(2).sub(1).mul(range);
    const full=spread.greaterThan(extra).or(abs(shift).greaterThan(warp)).or(q.x.mul(q.x)
      .add(q.y.mul(q.y)).add(q.z.mul(q.z)).lessThan(.99998));
    const mask=this.data.element(full.select(int(rays),index));
    const pair=spread.greaterThan(0).select(mask.zw,mask.xy);
    const lo=uint(pair.x).toVar(),hi=uint(pair.y).toVar();
    const count=int(countOneBits(lo).add(countOneBits(hi))).toVar();
    Loop({start:int(0),end:count,type:'int',condition:'<'},()=>{
      const low=lo.notEqual(uint(0)).toVar();
      const word=low.select(lo,hi).toVar();
      const slot=int(countTrailingZeros(word)).add(low.select(int(0),int(split))).toVar();
      const next=word.bitAnd(word.sub(uint(1))).toVar();
      lo.assign(low.select(next,lo));
      hi.assign(low.select(hi,next));
      visit(slot);
    });
  }
}
