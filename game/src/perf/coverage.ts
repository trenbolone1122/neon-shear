import * as nodes from 'three/tsl';
import {InstancedBufferAttribute,StreamDrawUsage,type BufferGeometry,type Material} from 'three/webgpu';

/**
 * Eight-bit-equivalent, tile-free screen-door dissolve.
 *
 * A deterministic interleaved gradient rank puts samples far apart inside
 * each neighbourhood. No sampler, random texture, temporal seed, derivative
 * or dynamic pipeline variant. Screen coordinates are those of the active
 * framebuffer, including reflection and shadow targets: a complementary
 * pair always evaluates the same rank at a covered texel regardless of its
 * depth, vertex index, normal, UVs, slot, object ID or detail level.
 *
 * Compose the result into any existing mask and its caster counterpart,
 * rather than replacing authored cut planes, broken glass or punched signs.
 * Opaque fragments retain early depth testing, depth writes and the normal
 * lighting model. There is no additive glow or double-alpha accumulation.
 */
const {screenCoordinate,vec2,dot,fract,floor,float}=nodes as any;
export function coverageGate(signedWeight:any):any {
  const pixel=floor(screenCoordinate.xy);
  const grain=fract(dot(pixel,vec2(.06711056,.00583715)).mul(1));
  // Sample bin centres. An exact endpoint cannot accidentally retain or
  // reject a pixel due to floating-point cancellation in 1+(p-1).
  const rank=floor(fract(grain.mul(52.9829189)).mul(256)).add(.5).mul(1/256);
  return signedWeight.greaterThanEqual(0).select(rank.lessThan(signedWeight),
    rank.greaterThanEqual(float(1).add(signedWeight)));
}

/** Clone the graph once per family (opaque and glazing). Uninstanced
 * section meshes keep their own material and never read an absent attribute. */
export function covered<T extends Material>(original:T):T {
  const masked=original.clone();
  const m=masked as any;
  const {attribute,varying}=nodes as any;
  const signed=varying(attribute('districtWeight','float'),'districtCoverage');
  const keep=coverageGate(signed);
  const base=m.maskNode,shadow=m.maskShadowNode??base;
  m.maskNode=base?base.and(keep):keep;
  m.maskShadowNode=shadow?shadow.and(keep):keep;
  return masked;
}

/** A true per-instance attribute. Do not encode a weight in an affine
 * matrix: changing its fourth row also changes perspective and shadows.
 * This stream is completely initialized at warm-up, including vacant
 * slots. A changed interval may be consumed by any nested camera. */
export class Weights {
  readonly values:Float32Array;
  readonly attribute:InstancedBufferAttribute;
  private first=Infinity;
  private end=0;
  private readonly range={start:0,count:0};
  constructor(geometry:BufferGeometry,count:number) {
    this.values=new Float32Array(count).fill(1);
    this.attribute=new InstancedBufferAttribute(this.values,1);
    this.attribute.setUsage(StreamDrawUsage);
    geometry.setAttribute('districtWeight',this.attribute);
  }
  set(index:number,weight:number):void {
    const value=Math.fround(weight);
    if (this.values[index]===value) return;
    this.values[index]=value;
    if (index<this.first) this.first=index;
    if (index>=this.end) this.end=index+1;
  }
  commit():void {
    if (this.end===0) return;
    const a=this.attribute;
    // Keep a pending, not-yet-uploaded edit if the renderer culled all
    // views last time. Reuse a range rather than allocate per animation.
    const pending=a.updateRanges;
    if (pending.length) {
      this.first=Math.min(this.first,pending[0].start);
      this.end=Math.max(this.end,pending[0].start+pending[0].count);
    } else pending.push(this.range);
    pending[0].start=this.first;pending[0].count=this.end-this.first;
    a.needsUpdate=true;
    this.first=Infinity;this.end=0;
  }
}
