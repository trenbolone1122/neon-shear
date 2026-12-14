import {REVISION} from 'three/webgpu';

// A uniforms group has a complete CPU mirror. Between changed matrix
// columns it often contains alignment holes or unchanged constants.
// The WebGPU renderer cannot change that buffer from GPU code: the
// UNIFORM | COPY_DST contract has no storage-write path. Therefore the
// union's enclosing span can be written in one call from the same array,
// provided no CPU holes lie outside the actual backing typed view.
interface Range {start:number;count:number}
interface Uniform {
  isUniformsGroup?:boolean;
  isUniformBuffer?:boolean;
  updateRanges:Range[];
  buffer:Float32Array;
}
interface Native {
  usage:number;
  size:number;
}
interface Backend {
  isWebGPUBackend?:boolean;
  get(binding:Uniform):{buffer?:Native};
  device:{queue:{writeBuffer(target:Native,offset:number,source:Float32Array,first:number,count:number):void}};
  updateBinding(binding:Uniform):void;
}
// On a sparse group the CPU can otherwise upload an arbitrarily large
// constant interval to save one call. Cap both the absolute envelope
// and the marginal padding budget per skipped range.
const maxEnvelope=16384/4;
const maxPaddingPerCall=2048/4;
const UNIFORM_COPY_DST=64|8;
export function submitUniform(driver:Backend,u:Uniform):boolean {
  if(!u.isUniformsGroup||!u.isUniformBuffer) return false;
  const ranges=u.updateRanges;
  if(!ranges||ranges.length<2) return false;
  const source=u.buffer;
  if (!(source instanceof Float32Array)) return false;
  const first=ranges[0].start;
  let last=first,gaps=0,padding=0;
  if(!Number.isInteger(first)||first<0) return false;
  for(let i=0;i<ranges.length;i++) {
    const range=ranges[i];
    if(!Number.isInteger(range.start)||!Number.isInteger(range.count)||range.count<=0||range.start<last)
      return false;
    if(range.start!==last) {
      gaps++;
      padding+=range.start-last;
    }
    last=range.start+range.count;
  }
  if(!gaps||padding>maxPaddingPerCall*gaps||last>source.length||last-first>maxEnvelope)
    return false;
  const buffer=driver.get(u)?.buffer;
  // Reject storage bindings, resizable staging copies, destroyed or
  // uninitialized objects. Let Three own all backend failure reporting.
  if(!buffer||buffer.usage!==UNIFORM_COPY_DST||buffer.size<last*4) return false;
  driver.device.queue.writeBuffer(buffer,first*4,source,first,last-first);
  return true;
}

/**
 * No queue wrapper, frame queue, dirty-flag mutation, delayed updates,
 * reordering across draws or exposure to a later typed-array mutation.
 * The original renderer continues to own every range and clears it after
 * submission. The closure captures only the existing backend method.
 */
export function combineUniformRanges(driver:Backend):()=>void {
  if (REVISION!=='187'||!driver.isWebGPUBackend||!driver.device?.queue||
      typeof driver.updateBinding!=='function'||typeof driver.get!=='function') return ()=>{};
  const previous=driver.updateBinding,own=Object.hasOwn(driver,'updateBinding');
  function updateBinding(this:Backend,u:Uniform) {
    if (!submitUniform(this,u)) previous.call(this,u);
  }
  driver.updateBinding=updateBinding;
  return ()=>{
    if (driver.updateBinding!==updateBinding) return;
    if (own) driver.updateBinding=previous;
    else Reflect.deleteProperty(driver,'updateBinding');
  };
}
