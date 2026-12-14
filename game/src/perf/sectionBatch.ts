import type {Chassis,Context,Islands,Role} from '../enemies/data';
import type {CutPlane,Sections,Cutter} from '../combat/section';
import type {BufferAttribute} from 'three/webgpu';
import kernelURL from './section-kernel.wasm?url';

/**
 * Exact cut acceleration. A role's original L0 positions, indices and
 * spatial survey move into a single memory rather than retaining a second
 * mesh. All victim buffers also live here, with different offsets and the
 * same typed views used by Three. Per-hit copies: zero. Buffer growth after
 * the first attribute has been attached: forbidden (it would detach it).
 * A missing feature, another layout or an unregistered character falls
 * back to the original discrete JS algorithm, never a simplified model.
 */
type Buffers={positions:Float32Array;details:Float32Array};
type GeometryField=keyof Islands;
const fields:readonly GeometryField[]=['p','indices','pieces','boxes','blockFirst',
  'blockBoxes','finish','cross','range'];
const frameWords=12,resultWords=19;
const alignment=16,page=65536;
const padded=(n:number)=>Math.ceil(n/alignment)*alignment;
type Exports={
  memory:WebAssembly.Memory;
  __heap_base:WebAssembly.Global;
  intersect:(source:number,joint:number,projection:number,counters:number,
    positions:number,details:number,capacity:number,block:number,
    nx:number,ny:number,nz:number,w:number)=>number;
};
type Entry={kit:Chassis;address:number;offsets:number[]};
/** Offline extents only, not a second copy of the section mesh. The
 * authorization to attach a role is spent by a single successful handoff. */
export type SectionReservation={role:Role;bytes:Readonly<Record<GeometryField,number>>};
type Pending=SectionReservation&{address:number;offsets:number[];attaching:boolean};
const backings=new WeakMap<Float32Array,SectionBatch>();
let factory:SectionBatch|undefined;

/** The only active factory exists on the synchronous constructor stack;
 * no global can leak across awaited loads, resets or two live scenes. */
export function withSectionBatch<T>(pool:SectionBatch|undefined,make:()=>T):T {
  const previous=factory;
  try {factory=pool;return make();}
  finally {factory=previous;}
}
export function allocateSection(capacity:number):Buffers|undefined {
  return factory?.take(capacity);
}
/** Load and validate before creating the first actor. File access goes
 * through the normal asset path, including retries and relative hosting.
 * Sandbox policies can block WebAssembly even if the browser exposes it.
 * A rejected fetch, compile, instantiation, validation, or memory growth
 * must leave the portable JS implementation available to the director.
 * Never swallow constructor errors in the game itself. */
export async function prepareSectionBatch(assets:Context['assets'],kits:readonly Chassis[],
  victims:number,capacity:number,block:number,waiting:readonly SectionReservation[]=[]):Promise<SectionBatch|undefined> {
  if ((!kits.length&&!waiting.length)||typeof WebAssembly==='undefined') return;
  try {
    const binary=await assets.bytes(kernelURL);
    const module=await WebAssembly.compile(new Uint8Array(binary));
    return new SectionBatch(module,kits,victims,capacity,block,waiting);
  } catch {
    return;
  }
}
export function acceleratedSection(out:Sections,mesh:Islands,joint:number,plane:CutPlane,
  row:number,mirror:number,bench:Cutter,block:number):number|undefined {
  const pool=backings.get(out.positions);
  return pool?.intersect(out,mesh,joint,plane,row,mirror,bench,block);
}
function problem(s:string):never {throw new Error('Section batch: '+s);}

/**
 * Check the data before handing byte addresses to the freestanding
 * program. This is done at load, not when the first armoured actor dies.
 */
function validate(kit:Chassis,block:number,inspectIndices=true) {
  const m=kit.islands;
  const g=kit.geometry[0];
  const p=g?.getAttribute('position');
  if (!(m.p instanceof Float32Array)||!(m.indices instanceof Uint32Array)||
      !p||!('isBufferAttribute' in p)||p.array!==m.p||g.index?.array!==m.indices||m.p.length%3||m.indices.length%3)
    problem('unexpected L0 vertex representation');
  if (!(m.pieces instanceof Uint32Array)||!(m.boxes instanceof Float32Array)||
      !(m.blockFirst instanceof Uint32Array)||!(m.blockBoxes instanceof Float32Array)||
      !(m.finish instanceof Uint8Array)||!(m.cross instanceof Uint8Array)||!(m.range instanceof Uint32Array))
    problem('unexpected survey representation');
  const n=m.finish.length;
  if (m.cross.length!==n||m.blockFirst.length!==n||m.boxes.length!==6*n||
      m.pieces.length!==n+1||m.pieces[n]!==m.indices.length||m.pieces[0]!==0||
      m.range.length!==2*kit.spec.joints.length) problem('incomplete spatial survey');
  const stride=3*block;
  for(let i=0;i<n;i++) {
    const count=m.pieces[i+1]-m.pieces[i];
    if (m.cross[i]>=8||count<=0||count%3||
        (count>stride&&(m.blockFirst[i]+Math.ceil(count/stride))*6>m.blockBoxes.length))
      problem('invalid island '+i);
  }
  for (let i=0;i<m.range.length;i+=2)
    if(m.range[i+1]<m.range[i]||m.range[i+1]>n) problem('invalid joint range');
  if(inspectIndices) {
    const indices=m.indices,vertices=m.p.length/3;
    for (let i=0;i<indices.length;i++) if (indices[i]>=vertices) problem('invalid vertex address');
  }
}

export class SectionBatch {
  private readonly arena:ArrayBuffer;
  private readonly frame:Float64Array;
  private readonly out:Float64Array;
  private readonly slots:Buffers[]=[];
  private readonly sources=new WeakMap<Islands,number>();
  private readonly deferred=new Map<Role,Pending>();
  private used=0;
  readonly bytes:number;
  readonly dataBytes:number;
  private readonly native:Exports;
  constructor(module:WebAssembly.Module,kits:readonly Chassis[],victims:number,
    readonly capacity:number,readonly block:number,waiting:readonly SectionReservation[]=[]) {
    if (!Number.isInteger(block)||block<1||!Number.isInteger(capacity)||capacity<1||
        !Number.isInteger(victims)||victims<1||(!kits.length&&!waiting.length)) problem('bad capacity');
    if (WebAssembly.Module.imports(module).length) problem('external dependency');
    const native=this.native=new WebAssembly.Instance(module).exports as unknown as Exports;
    if (!native.memory||typeof native.intersect!=='function'||!native.__heap_base)
      problem('wrong ABI');
    let end=padded(Number(native.__heap_base.value));
    const reserve=(n:number)=>{
      const start=end;
      end+=padded(n);
      if (!Number.isSafeInteger(end)||end>=0x80000000) problem('arena too large');
      return start;
    };
    const frameAddress=reserve(frameWords*8),outputAddress=reserve(resultWords*8);
    const dataStart=end;
    const layout:Entry[]=kits.map(kit=>{
      validate(kit,block);
      const address=reserve(fields.length*4);
      const offsets=fields.map(field=>reserve(kit.islands[field].byteLength));
      return {kit,address,offsets};
    });
    for(const entry of waiting) {
      const {role,bytes}=entry;
      if (this.deferred.has(role)||kits.some(k=>k.spec.role===role))problem('duplicate reservation');
      const address=reserve(fields.length*4);
      const offsets=fields.map(key=>{
        if(!Number.isSafeInteger(bytes[key])||bytes[key]<0)problem('bad stream extent '+key);
        return reserve(bytes[key]);
      });
      this.deferred.set(role,{role,bytes,address,offsets,attaching:false});
    }
    const surfaces=Array.from({length:victims},()=>({
      positions:reserve(capacity*18*4),details:reserve(capacity*24*4)
    }));
    this.dataBytes=end-dataStart;
    const extra=Math.ceil((end-native.memory.buffer.byteLength)/page);
    if (extra>0) native.memory.grow(extra);
    const buffer=this.arena=native.memory.buffer;
    this.bytes=buffer.byteLength;
    this.frame=new Float64Array(buffer,frameAddress,frameWords);
    this.out=new Float64Array(buffer,outputAddress,resultWords);
    for (const s of surfaces) this.slots.push({
      positions:new Float32Array(buffer,s.positions,capacity*18),
      details:new Float32Array(buffer,s.details,capacity*24)
    });
    // All validation, all reservations and the single fallible grow are
    // complete before the first source changes ownership.
    for (const entry of layout) {
      const {kit,address,offsets}=entry;
      new Uint32Array(buffer,address,fields.length).set(offsets);
      const arrays={} as Record<GeometryField,Uint32Array|Float32Array|Uint8Array>;
      for(let i=0;i<fields.length;i++) {
        const key=fields[i],prior=kit.islands[key];
        const next=prior instanceof Float32Array?new Float32Array(buffer,offsets[i],prior.length):
          prior instanceof Uint32Array?new Uint32Array(buffer,offsets[i],prior.length):
            new Uint8Array(buffer,offsets[i],prior.length);
        next.set(prior);
        arrays[key]=next;
      }
      const mesh=arrays as Islands;
      kit.islands=mesh;
      (kit.geometry[0].getAttribute('position') as BufferAttribute).array=mesh.p;
      kit.geometry[0].index!.array=mesh.indices;
      this.sources.set(mesh,address);
    }
  }
  /** Called on a NOT-YET-PUBLISHED shell. Validation and memory copies
   * participate in the same frame budget as device uploads. The arena was
   * sized before the very first victim was constructed; even a late role
   * can never detach buffers actively used for a different encounter.
   * A failed/cancelled copy leaves the JS geometry entirely intact. */
  async attach(kit:Chassis,slice:(bytes:number)=>Promise<void>|void,
    preflight?:(kit:Chassis)=>Promise<void>):Promise<void> {
    const role=kit.spec.role;
    const slot=this.deferred.get(role);
    if(!slot||slot.attaching)problem('no free reservation '+role);
    const {address,offsets,bytes}=slot;
    const original=kit.islands;
    validate(kit,this.block,false);
    for(const key of fields)if(bytes[key]!==original[key].byteLength)
      problem('unexpected stream extent '+role+'/'+key);
    slot.attaching=true;
    try {
      const buffer=this.arena;
      const arrays={} as Record<GeometryField,Uint32Array|Float32Array|Uint8Array>;
      const vertices=original.p.length/3;
      for(let i=0;i<fields.length;i++) {
        const key=fields[i],prior=original[key],offset=offsets[i];
        const next=prior instanceof Float32Array?new Float32Array(buffer,offset,prior.length):
          prior instanceof Uint32Array?new Uint32Array(buffer,offset,prior.length):
            new Uint8Array(buffer,offset,prior.length);
        const source=new Uint8Array(prior.buffer,prior.byteOffset,prior.byteLength);
        const target=new Uint8Array(buffer,offset,source.byteLength);
        // One 256KiB page of index validation (65,536 vertex addresses)
        // fits a sub-millisecond slice even on the slow path. Check that
        // validation before publishing a pointer to the native kernel.
        const quantum=key==='indices'?256*1024:1024*1024;
        for(let a=0;a<source.length;a+=quantum) {
          const b=Math.min(a+quantum,source.length);
          const pause=slice(b-a);
          if(pause)await pause;
          if(key==='indices') {
            const indices=original.indices;
            for(let n=a>>>2;n<(b>>>2);n++)
              if(indices[n]>=vertices)problem('invalid deferred vertex address');
          }
          target.set(source.subarray(a,b),a);
        }
        arrays[key]=next;
      }
      if(this.native.memory.buffer!==buffer||kit.islands!==original)
        problem('deferred source changed underneath preparation');
      const mesh=arrays as Islands;
      new Uint32Array(buffer,address,fields.length).set(offsets);
      (kit.geometry[0].getAttribute('position') as BufferAttribute).array=mesh.p;
      kit.geometry[0].index!.array=mesh.indices;
      kit.islands=mesh;
      this.sources.set(mesh,address);
      if(preflight) {
        // Only the unobservable rehearsal bench can see this provisional
        // entry. Until it succeeds a cancelled or failed warm-up must not
        // consume the role's one-shot reservation or leave new address
        // aliases behind for an eventual retry.
        try {await preflight(kit);}
        catch(error) {
          this.sources.delete(mesh);
          (kit.geometry[0].getAttribute('position') as BufferAttribute).array=original.p;
          kit.geometry[0].index!.array=original.indices;
          kit.islands=original;
          throw error;
        }
      }
      this.deferred.delete(role);
    } finally {
      slot.attaching=false;
    }
  }
  take(capacity:number) {
    if (capacity!==this.capacity||this.used>=this.slots.length) return;
    const slot=this.slots[this.used++];
    backings.set(slot.positions,this);
    return slot;
  }
  intersect(out:Sections,mesh:Islands,joint:number,plane:CutPlane,
    row:number,mirror:number,bench:Cutter,block:number):number|undefined {
    const address=this.sources.get(mesh);
    if (!address||block!==this.block||out.capacity!==this.capacity||out.details.buffer!==this.arena||
        out.positions.buffer!==this.arena||!Number.isInteger(joint)||joint<0||joint*2+1>=mesh.range.length)
      return;
    bench.frame(plane,row,mirror);
    const a=this.frame,b=this.out,n=bench.n,u=bench.u,v=bench.v;
    a[0]=n.x;a[1]=n.y;a[2]=n.z;
    a[3]=u.x;a[4]=u.y;a[5]=u.z;
    a[6]=v.x;a[7]=v.y;a[8]=v.z;
    const nx=plane.x,ny=plane.y,nz=plane.z;
    a[9]=-plane.w*(1/Math.sqrt(nx*nx+ny*ny+nz*nz));
    a[10]=row;a[11]=mirror;
    // Preserve the counters across joints, arbitrary resets, fallback
    // calls and even interleaved cuts on independent victim surfaces.
    b[0]=out.segments;b[1]=out.triangles;b[2]=out.islands;
    b[3]=out.clipped;b[4]=out.tested;b[5]=out.overflow;b[6]=out.openBands;
    b[7]=out.area;b[8]=out.stitches;b[9]=out.largestStitch;
    for (let i=0;i<8;i++) b[11+i]=out.groups[i];
    const added=this.native.intersect(address,joint,a.byteOffset,b.byteOffset,
      out.positions.byteOffset,out.details.byteOffset,this.capacity,3*block,nx,ny,nz,plane.w);
    out.segments=b[0];out.triangles=b[1];out.islands=b[2];
    out.clipped=b[3];out.tested=b[4];out.overflow=b[5];out.openBands=b[6];
    out.area=b[7];out.stitches=b[8];out.largestStitch=b[9];out.sides=b[10];
    for (let i=0;i<8;i++) out.groups[i]=b[11+i];
    return added;
  }
}
