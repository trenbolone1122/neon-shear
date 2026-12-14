/** Private inspector only. Take every native timestamp without touching
 * queue completion until the entire sample has been submitted. Reuse the
 * runtime profiler so packed indirect pages, the planar mirror, render-
 * pass restarts and the raw fog dispatches are all accounted for. */
import { observeGpu } from '../perf/gpu';
import { fresh,type Sample } from '../perf/marks';
import type { WorldRender } from './index';

export function auditClock(view:WorldRender) {
  let gpu:ReturnType<typeof observeGpu>|null=null;
  let step:Sample|null=null;
  let frames:Sample[]=[];
  let expected=0;
  function begin(count:number) {
    if(gpu||count<1||count>512||!Number.isInteger(count)) throw new Error('Invalid GPU audit window');
    expected=count;
    frames=[];
    const stub={host:view.host,canvas:view.host.canvas,camera:view.camera,scene:view.scene,vm:{camera:null}};
    gpu=observeGpu(stub,()=>step,count);
    if(!gpu.timed) {gpu.dispose();gpu=null;throw new Error('No WebGPU timestamp queries');}
    step=fresh(1,0,0,'world',0,0);
    return true;
  }
  function submitted() {
    if(!step) return;
    const {drawCalls,triangles}=view.host.stats();
    step.calls=drawCalls;
    step.tris=triangles;
    frames.push(step);
    step=frames.length<expected?fresh(1,frames.length,frames.length,'world',0,0):null;
  }
  async function end() {
    if(!gpu||step||frames.length!==expected) throw new Error('Incomplete audit '+frames.length+'/'+expected);
    const current=gpu;
    gpu=null;
    await current.resolve(frames);
    return frames.map(({calls,tris,gpuMs,gpuSpanMs,passes,cold})=>({calls,tris,gpuMs,gpuSpanMs,passes,cold}));
  }
  return {begin,end,submitted,restore(){gpu?.dispose();gpu=null;step=null;}};
}
