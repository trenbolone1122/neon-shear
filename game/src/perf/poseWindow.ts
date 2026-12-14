import {
  Box3,IndirectStorageBufferAttribute,
  type Frustum,type InstancedBufferGeometry,type Object3D,type Mesh,type InstancedBufferAttribute,
} from 'three/webgpu';
import {includePose} from '../enemies/bounds';

type OpaqueGroup={
  start:0;count:number;materialIndex:0;
  bank:1|2;kept:number;
};
type Commands={
  stream:IndirectStorageBufferAttribute;
  offsets:number[][];
  nested:(number|number[])[];
};
const group=(bank:1|2):OpaqueGroup=>({start:0,count:Infinity,materialIndex:0,bank,kept:0});
const stride=5; // drawIndexedIndirect: indexCount, instances, firstIndex, baseVertex, firstInstance
const margin=.024;

/**
 * A pose address is just a float32 atlas row and a signed coverage value.
 * All bones, cut rows, collision, audio and decisions stay on their original
 * clock. Compact those two words, not the actor, in original order. A
 * command can see exactly one of the following disjoint banks:
 *
 *   0: canonical rows, including both halves of every fractured pose;
 *   1: projected rows for this frame's primary camera;
 *   2: projected rows for the nested, obliquely clipped water camera.
 *
 * Projection may submit before a preceding camera's encoder has closed.
 * No projection touches a different bank. Shadow maps and unknown cameras
 * always use bank 0, regardless of the most recently selected colour list.
 */
export class PoseWindow {
  private static readonly byMesh=new WeakMap<Object3D,PoseWindow>();
  static of(mesh:Object3D):PoseWindow|undefined {return this.byMesh.get(mesh);}
  readonly boxes:Box3[];
  readonly capacity:number;
  private readonly ranges=[group(1),group(2)];
  private readonly commands=new WeakMap<InstancedBufferGeometry,Commands>();
  constructor(readonly addr:InstancedBufferAttribute,readonly mesh:Mesh<InstancedBufferGeometry>){
    const capacity=this.capacity=addr.count/3;
    if(!Number.isInteger(capacity)||capacity<1||addr.itemSize!==2||addr.normalized||
       !(addr.array instanceof Float32Array)||addr.meshPerAttribute!==1||
       mesh.geometry.getAttribute('_address')!==addr)throw Error('Invalid Warden address banks');
    this.boxes=Array.from({length:capacity},()=>new Box3());
    PoseWindow.byMesh.set(mesh,this);
    const before=mesh.onBeforeRender,after=mesh.onAfterRender;
    mesh.onBeforeRender=(r,s,c,g,m,command)=>{
      before.call(mesh,r,s,c,g,m,command);
      const geometry=mesh.geometry,record=this.commands.get(geometry);
      if(!record||g!==geometry||geometry.indirect!==record.stream)return;
      const p=command as unknown as OpaqueGroup;
      const compact=p===this.ranges[0]||p===this.ranges[1];
      const count=compact?p.kept:geometry.instanceCount;
      if(!Number.isInteger(count)||count<1||count>capacity)throw Error('Invalid live pose count');
      const row=(compact?p.bank*capacity:0)+count-1;
      record.nested.push(geometry.indirectOffset);
      geometry.indirectOffset=record.offsets[row];
    };
    mesh.onAfterRender=(r,s,c,g,m,command)=>{
      const geometry=mesh.geometry,record=this.commands.get(geometry);
      if(record&&g===geometry&&geometry.indirect===record.stream&&record.nested.length) {
        const at=(geometry.indirectOffset as number[])[0]>>>2;
        const words=record.stream.array;
        geometry.indirectOffset=record.nested.pop()!;
        // r187 skips its own Info bookkeeping on indirect objects.
        const info=r.info as unknown as {update:(o:Mesh,count:number,n:number)=>void};
        info.update(mesh,words[at],words[at+1]);
      }
      after.call(mesh,r,s,c,g,m,command);
    };
  }

  append(bounds:Box3,at:number,hulls:Float32Array,atlas:Float32Array,row:number):void {
    const box=this.boxes[at].makeEmpty();
    includePose(box,hulls,atlas,row);
    bounds.union(box);
  }

  /** A streamed level can replace its immutable geometry wrapper. Give
   * the new index count its own table. Do not reuse or retire a binding
   * belonging to an earlier command still queued on the device. */
  private bind(g:InstancedBufferGeometry):boolean {
    if(!g.index||!g.index.count||g.groups.length||g.drawRange.start!==0||
       g.drawRange.count<g.index.count||g.getAttribute('_address')!==this.addr)return false;
    const previous=this.commands.get(g);
    if(previous)return g.indirect===previous.stream;
    if(g.indirect)return false;
    const capacity=this.capacity,length=capacity*3,words=new Uint32Array(length*stride);
    const offsets:number[][]=[];
    for(let i=0;i<length;i++) {
      const k=i*stride;
      words[k]=g.index.count;
      words[k+1]=i%capacity+1;
      words[k+4]=i-i%capacity;
      offsets.push([k*Uint32Array.BYTES_PER_ELEMENT]);
    }
    const stream=new IndirectStorageBufferAttribute(words,stride);
    this.commands.set(g,{stream,offsets,nested:[]});
    g.setIndirect(stream,offsets[0]);
    this.mesh.userData.sectionSpans=true;
    g.addEventListener('dispose',()=>{this.commands.delete(g);stream.dispose();});
    return true;
  }

  private admits(box:Box3,f:Frustum):boolean {
    if(box.isEmpty())return true;
    for(let j=0;j<6;j++){
      const p=f.planes[j],d=p.normal;
      const x=d.x<0?box.min.x:box.max.x;
      const y=d.y<0?box.min.y:box.max.y;
      const z=d.z<0?box.min.z:box.max.z;
      if(d.x*x+d.y*y+d.z*z+p.constant< -margin)return false;
    }
    return true;
  }

  /** No group means unchanged. False requires a separate, strict
   * half-space exclusion for every live pose in the batch. */
  select(f:Frustum,view:1|2):OpaqueGroup|false|undefined {
    const mesh=this.mesh,g=mesh.geometry,n=g.instanceCount;
    if(!Number.isInteger(n)||n<1||n>this.capacity||!this.bind(g))return;
    if(!mesh.frustumCulled||!mesh.userData.visibilityBounds)return;
    const a=this.addr.array,base=view*this.capacity*2;
    let count=0,dirty=false;
    for(let i=0;i<n;i++){
      if(!this.admits(this.boxes[i],f))continue;
      const dst=base+count*2,src=i*2;
      if(a[dst]!==a[src]||a[dst+1]!==a[src+1]){
        a[dst]=a[src];
        a[dst+1]=a[src+1];
        dirty=true;
      }
      count++;
    }
    if(!count)return false;
    if(dirty){
      // Poses are small. A full change also covers a still-pending edit
      // to the canonical rows and to the other camera's compact bank.
      this.addr.clearUpdateRanges();
      this.addr.needsUpdate=true;
    }
    if(count===n)return;
    const range=this.ranges[view-1];
    range.kept=count;
    return range;
  }
}
