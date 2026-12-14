import {
  IndirectStorageBufferAttribute,REVISION,StreamDrawUsage,
  type InstancedBufferAttribute,type InstancedBufferGeometry,type Mesh,
} from 'three/webgpu';
import {MAX_BONES,ROWS_PER_ACTOR} from '../enemies/data';
import type {Poses} from '../enemies/armour';

const commandWords=5;
const bytesPerCommand=commandWords*4;
const rowFloats=24;
const maxRuns=384;
type Draw=Mesh<InstancedBufferGeometry>;
type Rows=Pick<Poses,'capacity'|'buffer'|'storage'>;
type DeviceHost={backend?:{isWebGPUBackend?:boolean;device?:{features:{has(name:string):boolean}}}};
type Ring={joint:number;first:number;end:number};

/**
 * A Warden vertex is rigid: one normalized byte in _kit.x names its
 * joint. That does not imply that every triangle, or that every tier,
 * is sorted in joint order. Survey each actual index stream once. A
 * mixed triangle, invalid index, unsupported layout, or heavily reordered
 * mesh is an unconditional request for the original full draw.
 */
export function jointRuns(g:InstancedBufferGeometry,count:number):Ring[]|undefined {
  const kit=g.getAttribute('_kit'),index=g.index;
  if (!index||!index.count||index.count%3||
      !(index.array instanceof Uint32Array||index.array instanceof Uint16Array)||
      !kit||!('isBufferAttribute' in kit)||!(kit.array instanceof Uint8Array)||
      kit.itemSize!==4||!kit.normalized||!Number.isInteger(count)||count<1||count>MAX_BONES||
      g.indirect||g.groups.length||g.drawRange.start!==0||g.drawRange.count<index.count) return;
  const x=index.array,k=kit.array,limit=kit.count,runs:Ring[]=[];
  let last=-1;
  for(let p=0;p<x.length;p+=3) {
    const a=x[p],b=x[p+1],c=x[p+2];
    if (a>=limit||b>=limit||c>=limit) return;
    const joint=k[4*a];
    if(joint>=count||k[4*b]!==joint||k[4*c]!==joint) return;
    if(joint===last) continue;
    if(runs.length>=maxRuns) return;
    if(runs.length) runs[runs.length-1].end=p;
    runs.push({joint,first:p,end:x.length});
    last=joint;
  }
  return runs;
}

/**
 * There is no alternative mesh. Uncut instances are always submitted in
 * full, even next to clipped instances of the same role. A second-half
 * row with integrity EXACTLY zero sends all three vertices of every
 * owned triangle to vec3(0) in the original vertex program. Those zero-
 * area primitives alone can be omitted. A joint with any surviving
 * fragment is drawn in full, even if only a single rivet crossed the
 * plane. The actual coverage, dissolve, signed plane and cap shaders
 * still own every boundary pixel. No interval uses the first camera's
 * pose as a proxy for another pass.
 */
export class SecondarySpans {
  readonly table:IndirectStorageBufferAttribute;
  readonly offsets:number[]=[0];
  private readonly words:Uint32Array;
  private readonly range={start:0,count:0};
  private readonly elements:number;
  private size=0;
  private changed=false;
  private ready=false;
  private supported=false;
  private use=false;
  draws=1;
  triangles=0;

  static create(draw:Draw,address:InstancedBufferAttribute,poses:Rows,joints:number) {
    if (REVISION!=='187'||!poses.storage||address.itemSize!==2||
        !(address.array instanceof Float32Array)||address.count<1||
        poses.buffer.length<poses.capacity*ROWS_PER_ACTOR*rowFloats||
        draw.geometry.getAttribute('_address')!==address) return;
    const runs=jointRuns(draw.geometry,joints);
    if (!runs) return;
    return new SecondarySpans(draw,address,poses,runs);
  }
  private constructor(private readonly draw:Draw,private readonly address:InstancedBufferAttribute,
    private readonly poses:Rows,private readonly runs:Ring[]) {
    const g=draw.geometry;
    this.elements=g.index!.count;
    // No more than ceil(runs/2) separated surviving intervals per
    // instance. Even the alternating-joint, all-victim case fits.
    const capacity=address.count*Math.ceil(runs.length/2);
    this.words=new Uint32Array(capacity*commandWords);
    this.words[0]=this.elements;this.words[1]=1;
    this.table=new IndirectStorageBufferAttribute(this.words,commandWords);
    this.table.setUsage(StreamDrawUsage);
    this.triangles=this.elements/3;
    const before=draw.onBeforeRender,after=draw.onAfterRender;
    draw.onBeforeRender=(renderer,scene,camera,geometry,material,group)=>{
      before.call(draw,renderer,scene,camera,geometry,material,group);
      if (this.ready) return;
      const driver=(renderer as unknown as DeviceHost).backend;
      this.ready=true;
      this.supported=!!driver?.isWebGPUBackend&&!!driver.device?.features.has('indirect-first-instance');
      if(!this.supported) return;
      // Prime the device buffer on the existing warm-up draw. The first
      // normal commit then selects the stock path for intact groups.
      draw.userData.sectionSpans=true;
      if (!this.use) {
        this.words[0]=this.elements;
        this.words[1]=g.instanceCount;
        this.words[2]=this.words[3]=this.words[4]=0;
        this.offsets.length=1;
        this.offsets[0]=0;
      }
      g.setIndirect(this.table,this.offsets);
    };
    draw.onAfterRender=(renderer,scene,camera,geometry,material,group)=>{
      if(g.indirect===this.table) {
        // As with the district pages, Three r187 skips Info.update for
        // indirect calls. Restore exact native call and primitive totals.
        const info=renderer.info as unknown as {update:(object:Draw,count:number,instances:number)=>void};
        for(let i=0;i<this.offsets.length;i++) {
          const k=i*commandWords;
          info.update(draw,this.words[k],this.words[k+1]);
        }
      }
      after.call(draw,renderer,scene,camera,geometry,material,group);
    };
    g.addEventListener('dispose',()=>{this.table.dispose();});
  }
  private emit(first:number,count:number,instance:number,instances:number):void {
    if(!count||!instances) return;
    const a=this.words,k=this.size*commandWords;
    if(k+commandWords>a.length) throw Error('Exhausted section span budget');
    if (a[k]!==count||a[k+1]!==instances||a[k+2]!==first||a[k+4]!==instance) {
      this.changed=true;
      a[k]=count;a[k+1]=instances;a[k+2]=first;a[k+3]=0;a[k+4]=instance;
    }
    this.offsets[this.size]=this.size*bytesPerCommand;
    this.size++;
    this.triangles+=count/3*instances;
  }
  /**
   * Commit once after Fracture.present and before any pass can record
   * against the pose atlas. No per-view mutable data. Adjacent complete
   * instances stay instanced and contiguous kept joints stay one draw.
   */
  commit(used:number) {
    if(this.ready&&!this.supported) {
      this.draws=used?1:0;
      this.triangles=used*this.elements/3;
      return;
    }
    const g=this.draw.geometry;
    const rows=this.address.array,atlas=this.poses.buffer;
    let full=0;
    this.size=this.triangles=0;
    this.changed=false;
    for(let i=0;i<used;i++) {
      const row=rows[2*i];
      // The parked rows follow the pool. They are all primary rows,
      // including when their address happens to have the secondary bit.
      if (!(row>=0&&row<this.poses.capacity*ROWS_PER_ACTOR&&row%ROWS_PER_ACTOR===MAX_BONES)) continue;
      let start=-1,partial=false;
      for(let r=0;r<this.runs.length;r++) {
        const span=this.runs[r];
        if(atlas[(row+span.joint)*rowFloats+3]!==0) {
          if(start<0) start=span.first;
          continue;
        }
        if(!partial) {
          this.emit(0,this.elements,full,i-full);
          full=i+1;
          partial=true;
        }
        if(start<0) continue;
        this.emit(start,span.first-start,i,1);
        start=-1;
      }
      if(partial&&start>=0) this.emit(start,this.elements-start,i,1);
    }
    this.use=full!==0;
    if (this.use) this.emit(0,this.elements,full,used-full);
    // A secondary row without its corresponding primary is not valid
    // for this renderer; retain the stock draw on inconsistent input.
    if(!this.use||!this.size) {
      this.use=false;
      this.triangles=this.elements/3*used;
      this.draws=used?1:0;
      if(g.indirect===this.table) g.setIndirect(null);
      return;
    }
    this.draws=this.size;
    this.offsets.length=this.size;
    if(this.changed) {
      // If no pass consumed a previous update, keep the pending prefix.
      // A stale range must not conceal a newly resurfacing joint.
      const pending=this.table.updateRanges;
      this.range.count=Math.max(this.size*commandWords,pending.length?pending[0].count:0);
      pending[0]=this.range;
      this.table.needsUpdate=true;
    }
    if(this.supported&&g.indirect!==this.table) g.setIndirect(this.table,this.offsets);
  }
}
