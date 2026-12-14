/**
 * Back pressure on the producer of frames, not the simulation. On a
 * headless presentation surface the browser can return the next swap
 * texture even while several seconds of GPU commands are outstanding.
 * Eventually a Chrome IPC buffer fills up. Whichever WebGPU call happens
 * to be next then waits, even a tiny uniform write.
 *
 * Reserve one slot for the GPU and one for the ready frame. When both
 * are in flight the game receives the next available native RAF stamp.
 * Nothing is ticked, recorded as a frame, or interpolated twice. The
 * pacer still consumes the full elapsed time. No fence is awaited by JS,
 * no changes to window, renderer, scene or the Kiln package are needed,
 * and manual steps/snapshots are not paced.
 */
import type { WorldContext, WorldRender } from './index';

type Display=(stamp:number)=>void;
type PresentHost={
  requestFrame:(tick:Display)=>number;
  cancelFrame:(id:number)=>void;
};
interface Clock {
  readonly host:PresentHost;
  readonly clock:{frame:number};
  manual:boolean;
}
interface WorkQueue {onSubmittedWorkDone:()=>Promise<void>}

export function boundFrames(loop:Clock,queue:WorkQueue,limit=2) {
  const host=loop.host,request=host.requestFrame,cancel=host.cancelFrame;
  let pending=0,waiting=0,peak=0,serial=0,native=0,disposed=false;
  let callback:Display|undefined;
  const retire=()=>{pending--;};
  const pump=(ms:number)=>{
    if (disposed || !callback) return;
    if (!loop.manual&&pending>=limit) {
      waiting++;
      native=request.call(host,pump);
      return;
    }
    const before=loop.clock.frame,tick=callback;
    callback=undefined;
    tick(ms); // Loop schedules its next request here, before tick().
    if (disposed || loop.manual || loop.clock.frame===before) return;
    pending++;
    if (pending>peak) peak=pending;
    // A rejected fence just releases its slot. Device-loss policy belongs
    // to RendererHost and the game, never to the pacing code.
    queue.onSubmittedWorkDone().then(retire,retire);
  };
  host.requestFrame=(cb:Display)=>{
    callback=cb;
    native=request.call(host,pump);
    return ++serial;
  };
  host.cancelFrame=(id:number)=>{
    if (id!==serial) return;
    callback=undefined;
    cancel.call(host,native);
  };
  return {
    stats:()=>({pending,peak,limit,waiting}),
    dispose(){
      if (disposed) return;
      disposed=true;
      if(callback) cancel.call(host,native);
      callback=undefined;
      host.requestFrame=request;host.cancelFrame=cancel;
    },
  };
}

export function pacePresentation(ctx:WorldContext,v:WorldRender,depth:number) {
  const backend=v.host.renderer.backend as any;
  if (!depth || !backend.isWebGPUBackend || !backend.device?.queue?.onSubmittedWorkDone) return null;
  const relay=boundFrames(ctx.loop,backend.device.queue,depth);
  ctx.scope.add(relay.dispose,'bounded frame queue');
  return relay.stats;
}
