import * as T from 'three/webgpu';
import { SECTION_BLOCK,type Islands } from '../enemies/data';
import type { Vec3 } from '../shared/contracts';
import {allocateSection,acceleratedSection} from '../perf/sectionBatch';

export interface CutPlane { x:number; y:number; z:number; w:number }

/** Pull a world-space plane into the same bind coordinates as the shell
 * vertex program by multiplying by the transpose of the affine skin.
 * Actor scale is deliberately retained: signed distances stay in metres. */
export function pullPlane(matrix:T.Matrix4,at:Vec3,normal:Vec3,out:CutPlane):void {
  const m=matrix.elements;
  const x=normal.x,y=normal.y,z=normal.z;
  out.x=m[0]*x+m[1]*y+m[2]*z;
  out.y=m[4]*x+m[5]*y+m[6]*z;
  out.z=m[8]*x+m[9]*y+m[10]*z;
  out.w=(m[12]-at.x)*x+(m[13]-at.y)*y+(m[14]-at.z)*z;
}

const epsilon=1.6e-8;
// A projection column coalesces nearby abscissae for raster stability.
// That grouping tolerance must not discard an edge linking two columns.
// In particular, an almost tangent slice can place two vertices on
// opposite sides of a column boundary only 14 nanometres apart. Even
// though no triangle from the sliver survives, its two endpoint events
// still keep the following contour closed. Retain all finite topology
// above sub-picometre numerical noise, not merely all visible segments.
const collapsed=1e-13;
const U=new T.Vector3(.7032,.2951,-.6467).normalize();
const V=new T.Vector3(-.3811,.9171,-.1058).normalize();
const axisCount=8;
// Offset by fractions of a millimetre so a coplanar wire, strand and metal
// tube show in the correct order. A rubber collar never paints over its lumen.
const relief=[.000027,.000056,.000119,.000153,.000192,.000072,.000209,.000096];

/** Sweep each physical solid separately, not the union of an entire limb.
 * Every projected crossing is an event. Between adjacent events, edges of
 * a manifold solid cannot swap order; pairing crossings by parity fills the
 * material but not the hole in a pipe, a loop, or the arch of a bent plate.
 * This also handles disconnected contours and contours inside holes without
 * a triangulation library, a cap disc texture, or geometry creation on hit.
 *
 * There is one mutable workspace for a synchronous cut. No calls escape to
 * event handlers or physics while its projected spans are being traversed.
 */
export class Cutter {
  readonly n=new T.Vector3();
  readonly u=new T.Vector3();
  readonly v=new T.Vector3();
  private readonly points=new Float64Array(4);
  private readonly x:Float64Array;
  private readonly y:Float64Array;
  private readonly crossing:Float64Array;
  private readonly slope:Float64Array;
  private readonly events:Uint32Array;
  private readonly sorted:Uint32Array;
  private readonly live:Uint32Array;
  private readonly loose:Uint32Array;
  private end=0;
  private cu=0; private cv=0; private cuu=0; private cvv=0; private cuv=0;
  private weight=0;
  private su=1;private sv=1;private shear=0;
  private planeOffset=0;
  private offset=0;
  private pigment=0;
  private row=0;
  private mirror=0;
  constructor(maxEdges=16384) {
    this.x=new Float64Array(maxEdges*2); this.y=new Float64Array(maxEdges*2);
    this.crossing=new Float64Array(maxEdges*2); this.slope=new Float64Array(maxEdges*2);
    this.events=new Uint32Array(maxEdges*2);this.sorted=new Uint32Array(maxEdges*2);
    this.live=new Uint32Array(maxEdges);this.loose=new Uint32Array(maxEdges*2);
  }
  frame(plane:CutPlane,row:number,mirror:number):void {
    const n=this.n.set(plane.x,plane.y,plane.z);
    const inverse=1/n.length();
    if (!Number.isFinite(inverse)) throw new Error('The section plane has no normal');
    n.multiplyScalar(inverse);
    this.planeOffset=-plane.w*inverse;
    this.u.crossVectors(n,Math.abs(n.dot(U))<.85?U:V).normalize();
    this.v.crossVectors(n,this.u);
    this.row=row;this.mirror=mirror;
  }
  begin():void {
    this.cu=this.cv=this.cuu=this.cvv=this.cuv=this.weight=0;
    this.end=0;
  }
  edge(p:Float32Array,a:number,b:number,da:number,db:number,slot:number):number {
    if ((da<0)===(db<0)) return slot;
    // Evaluate a shared edge in a stable order even when the input triangles
    // reverse its winding or the export has duplicated seam vertices.
    if (da>db) {
      const i=a; a=b; b=i;
      const d=da; da=db; db=d;
    }
    const t=da/(da-db);
    const x=p[a]+(p[b]-p[a])*t;
    const y=p[a+1]+(p[b+1]-p[a+1])*t;
    const z=p[a+2]+(p[b+2]-p[a+2])*t;
    const u=this.u,v=this.v;
    this.points[slot]=x*u.x+y*u.y+z*u.z;
    this.points[slot+1]=x*v.x+y*v.y+z*v.z;
    return slot+2;
  }
  segment(result:Sections):void {
    const points=this.points;
    const i=points[0]<points[2]?0:2;
    const a=points[i],b=points[i+1],c=points[2-i],d=points[3-i];
    const dx=c-a,dy=d-b;
    const length=Math.sqrt(dx*dx+dy*dy);
    if (length<collapsed) return;
    result.segments++;
    this.cu+=(a+c)*.5*length;
    this.cv+=(b+d)*.5*length;
    this.cuu+=(a*a+a*c+c*c)/3*length;
    this.cvv+=(b*b+b*d+d*d)/3*length;
    this.cuv+=(2*a*b+a*d+b*c+2*c*d)/6*length;
    this.weight+=length;
    if (dx<collapsed) return;
    const n=this.end;
    if (n+1>=this.x.length) {result.overflow++;return;}
    this.x[n]=a;this.y[n]=b;this.x[n+1]=c;this.y[n+1]=d;
    this.slope[n]=dy/dx;
    this.events[n]=n;this.events[n+1]=n+1;
    this.end+=2;
  }
  /** Stable abscissa sort, retaining exact insertion order when several
   * faces meet at a corner. Knots are already sorted inside each edge.
   * Insertion sort short spans, then merge the runs in a second queue.
   * Neither Array.sort nor TypedArray.sort permits reusable sort space;
   * per-section temporary arrays here used to stall the first kill. */
  private order():void {
    const n=this.end,x=this.x;
    let src=this.events,dst=this.sorted;
    const width=16;
    for (let i=0;i<n;i+=width) {
      const hi=Math.min(n,i+width);
      for (let j=i+1;j<hi;j++) {
        const a=src[j],v=x[a];let k=j;
        while (k>i&&x[src[k-1]]>v) {src[k]=src[k-1];k--;}
        src[k]=a;
      }
    }
    for (let h=width;h<n;h*=2) {
      for (let i=0;i<n;i+=2*h) {
        const mid=Math.min(i+h,n),stop=Math.min(i+2*h,n);
        let a=i,b=mid,k=i;
        while (a<mid&&b<stop) {
          const p=src[a],q=src[b];
          if (x[p]<=x[q]) {dst[k++]=p;a++;}
          else {dst[k++]=q;b++;}
        }
        while (a<mid) dst[k++]=src[a++];
        while (b<stop) dst[k++]=src[b++];
      }
      const other=src;src=dst;dst=other;
    }
    if (src!==this.events) for (let i=0;i<n;i++) this.events[i]=src[i];
  }
  private write(out:Sections,idx:number,u:number,v:number,row:number,side:number):void {
    const p=out.positions,meta=out.details;
    const k=idx*3,j=idx*4;
    const d=this.planeOffset+side*this.offset;
    p[k]=this.u.x*u+this.v.x*v+this.n.x*d;
    p[k+1]=this.u.y*u+this.v.y*v+this.n.y*d;
    p[k+2]=this.u.z*u+this.v.z*v+this.n.z*d;
    meta[j]=row;
    meta[j+1]=(u-this.cu)*this.su;
    meta[j+2]=(v-this.cv-(u-this.cu)*this.shear)*this.sv;
    meta[j+3]=this.pigment;
  }
  private triangle(out:Sections,a:number,b:number,c:number,d:number,e:number,f:number):void {
    const area=((c-a)*(f-b)-(e-a)*(d-b))*.5;
    if (Math.abs(area)<1e-14) return;
    if (out.triangles>=out.capacity) {out.overflow++;return;}
    out.area+=Math.abs(area);
    const k=out.triangles++*6;
    this.write(out,k,a,b,this.row,-1);
    this.write(out,k+1,e,f,this.row,-1);
    this.write(out,k+2,c,d,this.row,-1);
    this.write(out,k+3,a,b,this.mirror,1);
    this.write(out,k+4,c,d,this.mirror,1);
    this.write(out,k+5,e,f,this.mirror,1);
  }
  /** A Blender bevel can lose a sliver when normals are split and its
   * positions become 16-bit. Detect a single loose endpoint in an event
   * column before filling, then stitch to the closest loose endpoint of
   * the SAME solid only. Never silently bridge an open source surface:
   * record every repair and retain the odd-band diagnostic for gaps over
   * 3.2 mm or an unpaired vertex. Tubes and nested contours stay separate.
   */
  private stitch(out:Sections):void {
    const {events,x,y,loose,points}=this;
    let count=0;
    for (let i=0;i<this.end;) {
      const first=i,left=x[events[i]];
      while (i<this.end && x[events[i]]<=left+epsilon) i++;
      if (!((i-first)&1)) continue;
      for (let k=first;k<i;k++) {
        const a=events[k];
        let twins=0;
        for (let p=first;p<i;p++) if (Math.abs(y[events[p]]-y[a])<=epsilon) twins++;
        if (twins&1) {loose[count++]=a;break;}
      }
    }
    if (count<2) return;
    const previous=this.end;
    while (count>1) {
      const a=loose[--count];
      let nearest=-1,best=.0032*.0032;
      for (let k=0;k<count;k++) {
        const b=loose[k];
        const d=(x[a]-x[b])**2+(y[a]-y[b])**2;
        if (d<best) {nearest=k;best=d;}
      }
      if (nearest<0) continue;
      const b=loose[nearest];loose[nearest]=loose[--count];
      points[0]=x[a];points[1]=y[a];points[2]=x[b];points[3]=y[b];
      this.segment(out);
      out.stitches++;out.largestStitch=Math.max(out.largestStitch,Math.sqrt(best));
    }
    if (this.end>previous) this.order();
  }
  fill(out:Sections,group:number,finish:number,island:number):void {
    const {events,x,y,live,slope,crossing}=this;
    if (this.end<4 || this.weight<=epsilon) return;
    this.offset=relief[group]+(island*37%101)*.000000117;
    // Integer = the material, fractional part = a stable variation within
    // the physical swatch. It never decides whether a cable is a cable.
    this.pigment=group+.06+((finish*31+island*73)%149)*.88/149;
    this.order();
    this.stitch(out);
    const weight=1/this.weight;
    this.cu*=weight;this.cv*=weight;
    const uu=Math.max(1e-10,this.cuu*weight-this.cu*this.cu);
    const vv=Math.max(1e-10,this.cvv*weight-this.cv*this.cv);
    const uv=this.cuv*weight-this.cu*this.cv;
    this.su=1/Math.sqrt(2*uu);
    this.shear=uv/uu;
    this.sv=1/Math.sqrt(2*Math.max(1e-10,vv-this.shear*uv));
    // Mark broad load-bearing cable trunks, not every black elastomer
    // screw seat. Thin seals and hollow bearings keep the original section.
    if (group===1 && Math.min(1/this.su,1/this.sv)>.027) this.pigment+=8;
    const before=out.triangles;
    let active=0;
    for (let q=0;q<this.end;) {
      const left=x[events[q]];
      while (q<this.end && x[events[q]]<=left+epsilon) {
        const edge=events[q++];
        if (!(edge&1)) live[active++]=edge;
        else {
          for (let i=0;i<active;i++) if (live[i]===edge-1) {
            live[i]=live[--active];break;
          }
        }
      }
      if (q>=this.end || !active) continue;
      const right=x[events[q]],mid=(left+right)*.5;
      if (active&1) out.openBands++;
      // The preceding column already sorted almost every live edge.
      // Advance and reinsert in the same pass. Most runs have just
      // two active edges; neither sort callbacks nor copies are needed.
      for (let k=0;k<active;k++) {
        const e=live[k];
        const value=crossing[e]=y[e]+(mid-x[e])*slope[e];
        let j=k;
        while (j&&crossing[live[j-1]]>value) {live[j]=live[j-1];j--;}
        live[j]=e;
      }
      for (let k=0;k+1<active;k+=2) {
        const low=live[k],high=live[k+1];
        const a=y[low]+(Math.max(x[low],left)-x[low])*slope[low];
        const b=y[low]+(Math.min(x[low+1],right)-x[low])*slope[low];
        const c=y[high]+(Math.max(x[high],left)-x[high])*slope[high];
        const d=y[high]+(Math.min(x[high+1],right)-x[high])*slope[high];
        this.triangle(out,left,a,right,b,right,d);
        this.triangle(out,left,a,right,d,left,c);
      }
    }
    if (out.triangles!==before) {
      out.islands++;
      out.groups[group]++;
    }
  }
}

const sharedCutter=new Cutter();
export const SECTION_CAPACITY=98304;

/** One cap buffer per victim. Both faces are uploaded together. The
 * two vertex addresses reference independent rows in the pose texture
 * so the broken assembly can move without cutting any triangles again. */
export class Sections {
  readonly geometry=new T.BufferGeometry();
  readonly point:T.BufferAttribute;
  readonly slice:T.BufferAttribute;
  readonly positions:Float32Array;
  readonly details:Float32Array;
  readonly groups=new Uint32Array(axisCount);
  segments=0; triangles=0; islands=0; clipped=0; tested=0;
  overflow=0; openBands=0; area=0;stitches=0;largestStitch=0;
  /** Mask of material present at the most recently tested bone.
   * 1 = positive, 2 = negative, 3 = both. Disjoint solid islands can
   * legitimately fall on opposing sides without generating a cap. */
  sides=0;
  constructor(readonly capacity=SECTION_CAPACITY,private readonly bench=sharedCutter) {
    const surface=allocateSection(capacity);
    this.positions=surface?.positions??new Float32Array(capacity*18);
    this.details=surface?.details??new Float32Array(capacity*24);
    // DynamicDrawUsage forces a full submission on every visible frame
    // (including every shadow and mirror pass). Sections are immutable
    // after upload until the actor is assigned a different fracture.
    this.point=new T.BufferAttribute(this.positions,3).setUsage(T.StreamDrawUsage);
    this.slice=new T.BufferAttribute(this.details,4).setUsage(T.StreamDrawUsage);
    this.geometry.setAttribute('position',this.point);
    this.geometry.setAttribute('slice',this.slice);
    this.geometry.boundingSphere=new T.Sphere(new T.Vector3(),5);
    this.geometry.setDrawRange(0,3);
  }
  clear():void {
    this.sides=this.segments=this.triangles=this.islands=this.clipped=this.tested=0;
    this.overflow=this.openBands=this.area=this.stitches=this.largestStitch=0;
    this.groups.fill(0);
    this.geometry.setDrawRange(0,0);
  }
  add(mesh:Islands,joint:number,plane:CutPlane,row:number,mirror:number):number {
    const result=acceleratedSection(this,mesh,joint,plane,row,mirror,this.bench,SECTION_BLOCK);
    if (result!==undefined) return result;
    const {p,indices,pieces,boxes,range,blockFirst,blockBoxes:b}=mesh;
    const start=this.segments;
    const nx=plane.x,ny=plane.y,nz=plane.z,w=plane.w;
    const ax=Math.abs(nx),ay=Math.abs(ny),az=Math.abs(nz);
    const clip=this.bench;
    clip.frame(plane,row,mirror);
    this.sides=0;
    const end=range[2*joint+1];
    for (let i=range[2*joint];i<end;i++) {
      const o=i*6;
      const dist=boxes[o]*nx+boxes[o+1]*ny+boxes[o+2]*nz+w;
      const radius=boxes[o+3]*ax+boxes[o+4]*ay+boxes[o+5]*az;
      if (Math.abs(dist)>radius+.000002) {
        this.sides|=dist>0?1:2;
        continue;
      }
      clip.begin();
      const stop=pieces[i+1];
      const subdivide=stop-pieces[i]>3*SECTION_BLOCK;
      let box=blockFirst[i]*6;
      for (let q=pieces[i];q<stop;q+=3*SECTION_BLOCK,box+=6) {
        if (subdivide) {
          const d=b[box]*nx+b[box+1]*ny+b[box+2]*nz+w;
          const h=b[box+3]*ax+b[box+4]*ay+b[box+5]*az;
          if (Math.abs(d)>h+.000002) {this.sides|=d>0?1:2;continue;}
        }
        const limit=Math.min(stop,q+3*SECTION_BLOCK);
        this.tested+=(limit-q)/3;
        for (let t=q;t<limit;t+=3) {
          const a=indices[t]*3,j=indices[t+1]*3,c=indices[t+2]*3;
          const da=p[a]*nx+p[a+1]*ny+p[a+2]*nz+w;
          const db=p[j]*nx+p[j+1]*ny+p[j+2]*nz+w;
          const dc=p[c]*nx+p[c+1]*ny+p[c+2]*nz+w;
          this.sides|=da<0?2:1;
          if ((da<0)===(db<0) && (db<0)===(dc<0)) continue;
          this.sides=3;
          let k=clip.edge(p,a,j,da,db,0);
          k=clip.edge(p,j,c,db,dc,k);
          k=clip.edge(p,c,a,dc,da,k);
          if (k===4) clip.segment(this);
        }
      }
      clip.fill(this,mesh.cross[i],mesh.finish[i],i);
    }
    if (this.segments>start) this.clipped++;
    return this.segments-start;
  }
  upload():void {
    this.geometry.setDrawRange(0,this.triangles*6);
    this.point.clearUpdateRanges();this.slice.clearUpdateRanges();
    if (!this.triangles) return;
    this.point.addUpdateRange(0,this.triangles*18);
    this.slice.addUpdateRange(0,this.triangles*24);
    this.point.needsUpdate=this.slice.needsUpdate=true;
  }
  dispose():void {this.geometry.dispose();}
}
