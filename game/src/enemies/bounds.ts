import type { Box3,Mesh } from 'three/webgpu';
import type { Chassis } from './data';
import type { Joints } from './joints';
import type { Vec3 } from '../shared/contracts';

const cache=new WeakMap<Chassis,Float32Array>();

/** Use the frustum supplied to this draw, not the player's view volume.
 * Missing/empty means prewarm, so it is deliberately fail-open. */
export function perView(mesh:Mesh):void {
  mesh.frustumCulled=true;
  mesh.intersectsFrustum=frustum=>{
    const bounds=mesh.userData.visibilityBounds as Box3|undefined;
    return !bounds||bounds.isEmpty()||frustum.intersectsBox(bounds);
  };
}

/** The exact union of the master solids for each original joint.
 * All derived tiers reuse master positions (no simplifier updates).
 * Sections are closed with interpolants of these same endpoints. */
export function rigidHulls(kit:Chassis):Float32Array {
  const saved=cache.get(kit);
  if (saved) return saved;
  const {range,boxes}=kit.islands;
  const spans=new Float32Array(range.length*3);
  for (let bone=0;bone*2<range.length;bone++) {
    let ax=Infinity,ay=Infinity,az=Infinity,bx=-Infinity,by=-Infinity,bz=-Infinity;
    for (let i=range[bone*2];i<range[bone*2+1];i++) {
      const q=i*6;
      ax=Math.min(ax,boxes[q]-boxes[q+3]);bx=Math.max(bx,boxes[q]+boxes[q+3]);
      ay=Math.min(ay,boxes[q+1]-boxes[q+4]);by=Math.max(by,boxes[q+1]+boxes[q+4]);
      az=Math.min(az,boxes[q+2]-boxes[q+5]);bz=Math.max(bz,boxes[q+2]+boxes[q+5]);
    }
    const at=bone*6;
    spans[at]=(bx+ax)*.5;spans[at+1]=(by+ay)*.5;spans[at+2]=(bz+az)*.5;
    // 2.5 mm covers the contour stitch tolerance, position packing
    // and the transform precision at the ends of the district.
    spans[at+3]=(bx-ax)*.5+.0025;
    spans[at+4]=(by-ay)*.5+.0025;
    spans[at+5]=(bz-az)*.5+.0025;
  }
  cache.set(kit,spans);
  return spans;
}

/** Distance in world metres to the union of the posed master's rigid
 * boxes. These are the material bounds, not the smaller strike ellipsoids.
 * Their local corners enclose every surviving vertex of every tier.
 * Negative means inside. On overlap, use the deepest part; the caller
 * can project again against the next part without retaining an array.
 *
 * The skin matrix contains exactly one uniform scale, one rotation and a
 * translation. Its transposed basis divided by scale² undoes both basis
 * and scale without a per-query inverse or a per-joint scratch object.
 * The caller supplies the pose appropriate to its clock. */
export function skinClearance(joints:Joints,removed:number,point:Vec3,normal:Vec3):number {
  const hulls=joints.chassis.masterHulls??rigidHulls(joints.chassis);
  const s=joints.size,inverse=1/(s*s);
  let best=Infinity;
  normal.x=normal.y=normal.z=0;
  for(let i=0,at=0;i<joints.count;i++,at+=6) {
    if ((removed&(1<<i)) || !(hulls[at+3]>0)) continue;
    const a=joints.origins[i].skin.elements;
    const px=point.x-a[12],py=point.y-a[13],pz=point.z-a[14];
    const x=(a[0]*px+a[1]*py+a[2]*pz)*inverse-hulls[at];
    const y=(a[4]*px+a[5]*py+a[6]*pz)*inverse-hulls[at+1];
    const z=(a[8]*px+a[9]*py+a[10]*pz)*inverse-hulls[at+2];
    const u=Math.abs(x)-hulls[at+3],v=Math.abs(y)-hulls[at+4],w=Math.abs(z)-hulls[at+5];
    const largest=Math.max(u,v,w);
    if (largest>=best) continue;
    let nx=0,ny=0,nz=0;
    if (largest>0) {
      nx=u<=0?0:x>=0?u:-u;
      ny=v<=0?0:y>=0?v:-v;
      nz=w<=0?0:z>=0?w:-w;
      const len=Math.sqrt(nx*nx+ny*ny+nz*nz);
      if (len>=best) continue;
      best=len;
      nx/=len;ny/=len;nz/=len;
    } else {
      best=largest;
      if(u===largest) nx=x>=0?1:-1;
      else if(v===largest) ny=y>=0?1:-1;
      else nz=z>=0?1:-1;
    }
    normal.x=(a[0]*nx+a[4]*ny+a[8]*nz)/s;
    normal.y=(a[1]*nx+a[5]*ny+a[9]*nz)/s;
    normal.z=(a[2]*nx+a[6]*ny+a[10]*nz)/s;
  }
  return best*s;
}

/** Union a *single* render instance, including all live joints in its
 * side of the atlas. Read the last float32 pose actually consumed by the
 * shader, not the next fixed-step physics transform. A displaced or
 * detached part can legitimately be metres from the AI's root. */
export function includePose(bounds:Box3,hulls:Float32Array,atlas:Float32Array,row:number):void {
  const low=bounds.min,high=bounds.max;
  for (let j=0,r=row*24;j<hulls.length;j+=6,r+=24) {
    if (atlas[r+3]<=.00001) continue;
    const x=hulls[j],y=hulls[j+1],z=hulls[j+2];
    const w=hulls[j+3],h=hulls[j+4],d=hulls[j+5];
    const a=atlas[r]*x+atlas[r+4]*y+atlas[r+8]*z+atlas[r+12];
    const b=atlas[r+1]*x+atlas[r+5]*y+atlas[r+9]*z+atlas[r+13];
    const c=atlas[r+2]*x+atlas[r+6]*y+atlas[r+10]*z+atlas[r+14];
    const da=Math.abs(atlas[r])*w+Math.abs(atlas[r+4])*h+Math.abs(atlas[r+8])*d;
    const db=Math.abs(atlas[r+1])*w+Math.abs(atlas[r+5])*h+Math.abs(atlas[r+9])*d;
    const dc=Math.abs(atlas[r+2])*w+Math.abs(atlas[r+6])*h+Math.abs(atlas[r+10])*d;
    low.x=Math.min(low.x,a-da);high.x=Math.max(high.x,a+da);
    low.y=Math.min(low.y,b-db);high.y=Math.max(high.y,b+db);
    low.z=Math.min(low.z,c-dc);high.z=Math.max(high.z,c+dc);
  }
}
