import type {Frustum,InstancedMesh} from 'three/webgpu';
import {InstanceWindow} from './passBounds';

/**
 * Keep a dictionary of legal sub-draws, NOT a mutable command per pass.
 * The main camera may begin recording before a reflected or shadow camera
 * collects its commands, and queue.writeBuffer is not scoped to an encoder.
 * Rewriting a shared indirect buffer per view could therefore race with the
 * pending outer camera. Here a camera picks immutable byte addresses only.
 * Vertices, firstIndex, baseVertex, instance order and coverage are unchanged.
 */
const widthLimit=16;
const words=5;
const stride=words*4;
export function entries(count:number):number {
  if (count<2) return 0;
  const width=Math.min(count,widthLimit);
  return (count-width+1)*width+width*(width-1)/2;
}
export class InstanceBands {
  private readonly width:number;
  private readonly capacity:number;
  private readonly window?:InstanceWindow;
  private readonly check:InstancedMesh['intersectsFrustum'];
  private readonly first:number;
  constructor(source:InstancedMesh,table:Uint32Array,base:number,readonly full:number) {
    this.capacity=source.instanceMatrix.count;
    this.width=Math.min(widthLimit,this.capacity);
    this.window=InstanceWindow.of(source);
    this.check=source.intersectsFrustum;
    this.first=base;
    let at=base*words;
    const p=full>>>2;
    if (this.capacity<2) return;
    for(let start=0;start<this.capacity;start++) {
      const limit=Math.min(this.capacity-start,this.width);
      for(let n=1;n<=limit;n++) {
        table[at++]=table[p];
        table[at++]=n;
        table[at++]=table[p+2];
        table[at++]=table[p+3];
        table[at++]=table[p+4]+start;
      }
    }
    if(at!==(base+entries(this.capacity))*words||at>table.length)
      throw Error('Invalid indirect subrange footprint');
  }
  private emit(offsets:number[],first:number,end:number):void {
    const width=this.width;
    while(first<end) {
      const length=Math.min(width,end-first);
      // For the last width-1 start positions the legal row is shorter.
      // Subtract the triangular number of elided cells in preceding rows.
      const tail=Math.max(0,first-(this.capacity-width));
      offsets.push((this.first+first*width-tail*(tail-1)/2+length-1)*stride);
      first+=length;
    }
  }
  append(offsets:number[],frustum:Frustum):void {
    const w=this.window;
    if (!w||w.draw.count<=1||w.draw.intersectsFrustum!==this.check||!w.draw.frustumCulled) {
      offsets.push(this.full);
      return;
    }
    const n=w.draw.count;
    let start=-1;
    const before=offsets.length;
    for (let i=0;i<n;i++) {
      if (w.admits(frustum,i)) {
        if (start<0) start=i;
      } else if (start>=0) {
        this.emit(offsets,start,i);
        start=-1;
      }
    }
    if (!start) offsets.push(this.full);
    else if (start>0) this.emit(offsets,start,n);
    // A custom, re-bound or mismatched group predicate cannot turn a
    // positive culling decision into an empty indirect record.
    if(offsets.length===before) offsets.push(this.full);
  }
}
