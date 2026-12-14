import { Vector3 } from 'three/webgpu';
import type { Rng } from 'kiln-engine';
import type { WorldApi,Vec3 } from '../shared/contracts';
import type { District,Solid } from '../world/blueprint';
import type { RainState } from '../lighting/weather';

export type ReceiverBand='pavement'|'rail'|'ledge'|'prop';
const tile=5.6;
const key=(i:number,j:number)=>i+j*65536;
const cell=(x:number)=>Math.floor(x/tile);
const band=(s:Solid):ReceiverBand=>s.feature==='rail'||s.surface.kind==='rail'?'rail':
  s.feature==='prop'||s.surface.kind==='breakable'||s.feature==='utility'||s.shape==='drum'?'prop':'ledge';
interface Catchment {surfaces:Solid[];details:Solid[]}
const gain=(x:number)=>Math.min(1,Math.max(0,x));
const eligible=(o:Solid)=>o.feature==='rail'||o.feature==='prop'||o.feature==='utility'||
  o.feature==='beam'||o.feature==='siding'||o.feature==='awning'||o.feature==='duct'||
  o.feature==='base'||o.surface.kind==='breakable'||o.surface.kind==='rail';

/** The half-metre shelter atlas deliberately does not include destructible
 * boxes and narrow rails. A CPU-side top-face index recovers those, with
 * the live broken flag, at exactly the (x,z) where the water arrives. It
 * contains references to world solids, never copies, colliders or meshes.
 * The walk surface and ramp height always come from the city nav grid.
 * Steep bank normals are recovered at the same accepted elevation. */
export class Receivers {
  readonly cells=new Map<number,Catchment>();
  readonly point=new Vector3();
  readonly normal=new Vector3(0,1,0);
  readonly aim=new Vector3();
  private readonly candidates:Solid[];
  private readonly touched:Uint32Array;
  private epoch=0;
  private count=0;
  private readonly eye=new Vector3(1e6,1e6,1e6);
  private readonly size=new Vector3();
  source:Solid|null=null;
  type:ReceiverBand='pavement';
  exposure=0;
  wet=0;
  rejected=0;
  accepted=0;
  solids=0;
  details=0;
  constructor(readonly world:WorldApi,readonly weather:RainState) {
    const city=(world as WorldApi & {plan?:District}).plan;
    if (!city) {
      this.candidates=[];this.touched=new Uint32Array(0);
      return;
    }
    let high=0;
    for (const o of city.solids) {
      // The bottom world limit and invisible collision returns never
      // receive drops. Mesh ramps are handled by groundHeight below.
      if (o.shape==='mesh'||o.feature==='ward'||o.feature==='shell'||o.feature==='surface'||o.feature==='riser'||
          o.feature==='bank'||o.feature==='trough') continue;
      const p=o.origin,a=o.size.x*.5,b=o.size.z*.5;
      const u=Math.abs(o.c)*a+Math.abs(o.s)*b;
      const w=Math.abs(o.s)*a+Math.abs(o.c)*b;
      const detail=eligible(o);
      for (let i=cell(p.x-u);i<=cell(p.x+u);i++) for (let j=cell(p.z-w);j<=cell(p.z+w);j++) {
        const hash=key(i,j);
        let bucket=this.cells.get(hash);
        if (!bucket) {bucket={surfaces:[],details:[]};this.cells.set(hash,bucket);}
        bucket.surfaces.push(o);
        if (detail) bucket.details.push(o);
      }
      this.solids++;
      if (detail) {this.details++;high=Math.max(high,o.id);}
    }
    // IDs are the district's dense collider addresses. A stamp dedups
    // rods straddling cell boundaries without Set growth or a per-probe
    // clear. Candidate order stays the same as the authored traversal.
    this.touched=new Uint32Array(high+1);
    this.candidates=new Array<Solid>(this.details);
  }
  gather(eye:Vec3):void {
    if (this.eye.distanceToSquared(eye)<3.56) return;
    this.eye.copy(eye);
    const ix=cell(eye.x),iz=cell(eye.z);
    this.count=0;
    if (++this.epoch>0xffffffff) {this.touched.fill(0);this.epoch=1;}
    for (let x=ix-2;x<=ix+2;x++) for (let z=iz-2;z<=iz+2;z++) {
      const bucket=this.cells.get(key(x,z));
      if (!bucket) continue;
      for (const o of bucket.details) {
        if (o.broken||this.touched[o.id]===this.epoch) continue;
        const h=o.origin.y+o.size.y*.5-eye.y;
        if (h>6.1||h< -10.2) continue;
        this.candidates[this.count++]=o;this.touched[o.id]=this.epoch;
      }
    }
  }
  /** Explicitly bias a fraction of the collection area onto rails and
   * ledge lips, but still check for a higher overhanging surface. */
  choose(random:Rng):Solid|null {
    const n=this.count;
    if (!n) return null;
    const o=this.candidates[(n*random.next())|0];
    if (o.broken) return null;
    const q=this.size.subVectors(this.eye,o.origin);
    const a=o.size.x*.5,b=o.size.z*.5;
    const u=q.x*o.c-q.z*o.s,w=q.x*o.s+q.z*o.c;
    const x=Math.max(-a*.938,Math.min(a*.938,a>5?u+random.range(-5,5):random.range(-a,a)));
    const z=Math.max(-b*.938,Math.min(b*.938,b>5?w+random.range(-5,5):random.range(-b,b)));
    this.aim.set(o.origin.x+o.c*x+o.s*z,o.origin.y+o.size.y*.5,o.origin.z-o.s*x+o.c*z);
    return o;
  }
  top(x:number,z:number,ceiling:number):number {
    const cellData=this.cells.get(key(cell(x),cell(z)));
    let h=this.world.groundHeight(x,z,ceiling)??-Infinity;
    this.source=null;
    if (cellData) for (const s of cellData.surfaces) {
      if (s.broken) continue;
      const y=s.origin.y+s.size.y*.5;
      if (y<=h||y>ceiling) continue;
      const dx=x-s.origin.x,dz=z-s.origin.z;
      const a=s.size.x*.5,b=s.size.z*.5;
      if (s.shape==='drum'?dx*dx+dz*dz>a*a:
          Math.abs(dx*s.c-dz*s.s)>a||Math.abs(dx*s.s+dz*s.c)>b) continue;
      this.source=s;h=y;
    }
    return h;
  }
  /** A nearby roof above the observer is allowed to receive water; a
   * dry pavement beneath it is not. Runoff, in contrast, can fall off
   * the edge of a roof and land under the adjoining sheltered section. */
  sample(x:number,z:number,ceiling:number,floor:number,runoff=false):boolean {
    const h=this.top(x,z,ceiling);
    if (!Number.isFinite(h)||h<floor) {this.rejected++;return false;}
    const exposed=runoff?1:this.weather.exposureAt(x,h,z);
    if (exposed<.031) {this.rejected++;return false;}
    this.exposure=exposed;
    this.type=this.source?band(this.source):'pavement';
    if (this.source) {
      this.normal.set(0,1,0);
      this.wet=.433;
    } else {
      const dx=this.world.groundHeight(x+.029,z,h+.065)??h;
      const dz=this.world.groundHeight(x,z+.029,h+.065)??h;
      this.normal.set(Math.abs(h-dx)<.054?h-dx:0,.029,Math.abs(h-dz)<.054?h-dz:0).normalize();
      this.wet=gain(this.world.groundWetness?.(x,z)??.49);
    }
    this.point.set(x,h,z).addScaledVector(this.normal,.0031);
    this.accepted++;
    return true;
  }
  reset():void {
    this.rejected=this.accepted=0;
    this.eye.setScalar(1e6);this.count=0;
  }
}
