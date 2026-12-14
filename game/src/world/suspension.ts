/**
 * Cable rack and ordinary wiring looms. The drawing and collision spine
 * share all samples. Long wires need a swept hull rather than one enormous
 * bounding box: a skater must travel below a bellied line without snagging.
 */
import { District,V,at,distance,type Section,type TriangleShell } from './blueprint';
import type { Vec3 } from '../shared/contracts';
import { Press,Skin,type Point } from './fabricator';
import { black,coal,iron,steel,rust } from './hardware';

const unit=(x:number,y:number,z:number)=>{
  const l=Math.hypot(x,y,z)||1;
  return V(x/l,y/l,z/l);
};
const cross=(x:Vec3,y:Vec3)=>V(x.y*y.z-x.z*y.y,x.z*y.x-x.x*y.z,x.x*y.y-x.y*y.x);
const tau=Math.PI*2;

/** A closed swept tube with stable miter normals for the Rapier query world. */
export function tubeShell(points:Vec3[],radius:number,n=8):TriangleShell {
  const count=points.length;
  if (count<2 || radius<=0 || n<3) throw new Error('A conduit needs two endpoints and a nonzero closed cross-section');
  for (let i=1;i<count;i++) {
    if (!(distance(points[i-1],points[i])>1e-5)) throw new Error('Degenerate span in conduit at '+i);
  }
  const positions=new Float32Array(count*n*3);
  const indices=new Uint32Array(((count-1)*n*2+2*(n-2))*3);
  let idx=0,v=0,prev=V(0,1,0);
  for (let i=0;i<count;i++) {
    const a=points[Math.max(i-1,0)],b=points[Math.min(count-1,i+1)],p=points[i];
    const t=unit(b.x-a.x,b.y-a.y,b.z-a.z);
    if (!i && Math.abs(t.y)>.95) prev=V(1,0,0);
    const axis=cross(t,prev),u=unit(axis.x,axis.y,axis.z);
    const w=cross(t,u);
    prev=V(-w.x,-w.y,-w.z);
    for (let j=0;j<n;j++) {
      const aa=tau*j/n,c=radius*Math.cos(aa),s=radius*Math.sin(aa);
      positions[v++]=p.x+u.x*c+w.x*s;
      positions[v++]=p.y+u.y*c+w.y*s;
      positions[v++]=p.z+u.z*c+w.z*s;
      if (i) {
        const a=(i-1)*n+j,b=(i-1)*n+(j+1)%n;
        indices[idx++]=a;indices[idx++]=b;indices[idx++]=b+n;
        indices[idx++]=a;indices[idx++]=b+n;indices[idx++]=a+n;
      }
    }
  }
  const base=(count-1)*n;
  for (let i=1;i<n-1;i++) {
    indices[idx++]=0;indices[idx++]=i+1;indices[idx++]=i;
    indices[idx++]=base;indices[idx++]=base+i;indices[idx++]=base+i+1;
  }
  return {positions,indices,topCount:0};
}
export interface Run { section:number; radius:number; path:Vec3[]; color:number; clamps:number; }
export function layConduit(world:District,q:Section,path:Vec3[],r:number,color:number,clamps=3) {
  const mid=path[Math.floor(path.length/2)];
  const piece=world.add(q,'prop',mid,V(r*2,r*2,r*2),'pipe','carbon',color);
  piece.shape='mesh';piece.geometry=tubeShell(path,r,8);
  piece.obstacle=false;
  world.wiring.push({section:q.id,radius:r,path,color,clamps});
}
export function bundle(world:District,q:Section,a:Point,b:Point,sag:number,quantity:number,r=.047,gather=.127) {
  const rng=world.rng.fork('conduit:'+q.id+':'+world.wiring.length);
  const n=32;
  for (let i=0;i<quantity;i++) {
    const path:Vec3[]=[];
    const off=i*gather;
    const belly=sag*(i===0?1:rng.range(.76,1.29));
    const phase=rng.range(-.21,.43),bias=(i===0?0:rng.range(-.342,.316));
    for (let j=0;j<=n;j++) {
      const t=j/n,m=1-t,w=t*m*4;
      const x=m*a[0]+t*b[0]+(i?Math.sin(t*5.65+phase)*w*.121:0);
      const y=m*a[1]+t*b[1]-w*belly-off*.39;
      const s=m*a[2]+t*b[2]+off+w*bias;
      path.push(at(q,x,y,s));
    }
    const radius=i===0?r:r*rng.range(.24,.76);
    layConduit(world,q,path,radius,i===3?0x513931:i%2?black:coal,i===0?4:i===1?2:0);
  }
}
export function cables(world:District,q:Section,press:Press) {
  press.resetFrame();
  for (const run of world.wiring) {
    if (run.section!==q.id) continue;
    const points=run.path.map(p=>[p.x,p.y,p.z] as Point);
    const r=run.radius;
    press.coat(run.color,r>.162?Skin.Rust:Skin.Carbon).tube(points,r,r>.18?24:r>.047?14:9);
    if (press.lod || !run.clamps) continue;
    // Locate ferrules in metres. Both the straight 2-point lift links and
    // articulated service looms must keep regular spacing, independent of
    // the number and distribution of samples in their collision spine.
    const arc=new Float64Array(points.length);
    for (let j=1;j<arc.length;j++) arc[j]=arc[j-1]+distance(run.path[j-1],run.path[j]);
    let edge=1;
    for (let i=1;i<=run.clamps;i++) {
      const d=arc[arc.length-1]*(i-.5)/run.clamps;
      while (edge<arc.length-1 && arc[edge]<d) edge++;
      const a=points[edge-1],b=points[edge],s=d-arc[edge-1];
      const t=unit(b[0]-a[0],b[1]-a[1],b[2]-a[2]);
      const along=(l:number):Point=>[a[0]+t.x*(s+l),a[1]+t.y*(s+l),a[2]+t.z*(s+l)];
      if (r<.078) {
        press.coat(i%3===0?rust:iron).link(along(-r*1.4),along(r*1.4),r*2.76,r*2.76,12);
        press.coat(steel).link(along(-.28*r),along(.28*r),r*2.91,r*2.91,14);
      } else {
        press.coat(iron,Skin.Rust).link(along(-r*.82),along(r*.82),r*2.22,r*2.22,22);
        for (const side of [-1,1]) {
          press.coat(steel).link(along(.34*side*r),along(.51*side*r),r*2.711,r*2.711,24);
        }
      }
    }
  }
}
