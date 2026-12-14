/**
 * Inspector-only, nonblocking per-frame trace. Reserve timestamp indices
 * before starting. Resolve the whole run AFTER recording instead of
 * awaiting a fence after every sampled frame: waiting in the callback
 * would artificially throttle the producer and empty a congested queue.
 */
import type { WorldRender } from './index';

type Counters=Record<string,number>;
type Frame={
  index:number;
  start:number;end:number;cpu:number;
  draws:number;triangles:number;
  cold:Counters;events:string[];
  submissions:number;submitMs:number;maxSubmit:number;stall:string;
  acquireMs:number;beginMs:number;endMs:number;drawMs:number;
  writes:number;writeMs:number;writeBytes:number;
  fenceMs:number;pending:number;heap:number;
  gpu:Counters;gpuMs:number;spanMs:number;gpuIdleMs:number;
  from:number;to:number;
};
const stamp=()=>performance.now();
const tidy=(x:number)=>Math.round(x*1e3)/1e3;
const groupSize=2048;
const reserved=64;
export function frameMeter(v:WorldRender) {
  const renderer=v.host.renderer,backend=renderer.backend as any;
  const active:Frame[]=[],undo:Function[]=[],sets:any[]=[],labels:string[]=[];
  const stacks:string[]=[];
  let enabled=false,frame:Frame|null=null,serial=0,capacity=0,queued=0;
  function watch(o:any,key:string,change:(before:Function)=>Function) {
    const old=o[key];
    if (typeof old!=='function') return;
    const instance=Object.hasOwn(o,key);
    o[key]=change(old);
    undo.push(()=>{if(instance)o[key]=old;else delete o[key];});
  }
  function uninstall() {
    enabled=false;frame=null;
    while (undo.length) undo.pop()!();
  }
  function dispose() {
    uninstall();
    while (sets.length) sets.pop().destroy();
    active.length=0;labels.length=0;stacks.length=0;
  }
  function begin(n:number) {
    if (enabled || sets.length) throw new Error('Trace already in progress');
    if (!backend.hasFeature('timestamp-query')) throw new Error('Missing timestamp-query support');
    serial=queued=0;
    const device=backend.device;
    capacity=Math.min(1024,Math.max(32,Math.ceil(n)+8));
    for (let j=0;j<Math.ceil(capacity*reserved/groupSize);j++)
      sets.push(device.createQuerySet({type:'timestamp',count:groupSize}));
    const stages=new Map<unknown,string>();
    let light=0;
    v.scene.traverse((o:any)=>{
      if (o.isLight && o.castShadow && o.shadow) stages.set(o.shadow.camera,'shadow'+(++light));
    });
    stages.set(v.camera,'main');
    watch(backend,'beginRender',old=>function(this:any,rc:any) {
      const cam=rc.camera;
      stacks.push(stages.get(cam)??(cam?.name==='Wharf / tide mirror'?'mirror':'post'));
      const t=stamp(),result=old.call(this,rc);
      if (frame) frame.beginMs+=stamp()-t;
      return result;
    });
    watch(backend.context,'getCurrentTexture',old=>function(this:any) {
      const t=stamp(),result=old.call(this);
      if(frame) frame.acquireMs+=stamp()-t;
      return result;
    });
    watch(backend,'draw',old=>function(this:any,r:any,i:any) {
      const t=stamp(),result=old.call(this,r,i);
      if(frame) frame.drawMs+=stamp()-t;
      return result;
    });
    watch(backend,'finishRender',old=>function(this:any,rc:any) {
      const t=stamp(),val=old.call(this,rc);
      if(frame) frame.endMs+=stamp()-t;
      stacks.pop();
      return val;
    });
    watch(backend,'initTimestampQuery',old=>function(this:any,kind:string,id:number,d:any) {
      if (!frame || kind!=='render') return old.call(this,kind,id,d);
      const first=serial%groupSize;
      labels[serial/2]=stacks.at(-1)??'other';
      d.timestampWrites={querySet:sets[Math.floor(serial/groupSize)],beginningOfPassWriteIndex:first,endOfPassWriteIndex:first+1};
      serial+=2;
      if (serial-frame.from>reserved) throw new Error('Too many passes in this frame');
    });
    for(const kind of ['createProgram','createRenderPipeline','createTexture','updateTexture','createAttribute',
      'createStorageAttribute','createIndexAttribute','createNodeBuilder','createBindings','createUniformBuffer',
      'destroyAttribute','destroyTexture']) watch(backend,kind,old=>function(this:any,...args:any[]) {
        if (frame) {
          frame.cold[kind]=(frame.cold[kind]||0)+1;
          if (frame.events.length<16) frame.events.push(kind+':'+(args[0]?.object?.name||args[0]?.name||''));
        }
        return old.apply(this,args);
      });
    for(const kind of ['createBuffer','createShaderModule','createRenderPipelineAsync','createBindGroup',
      'createSampler']) watch(device,kind,old=>function(this:any,options:any) {
        if (frame) frame.cold[kind]=(frame.cold[kind]||0)+1;
        return old.call(this,options);
      });
    watch(device.queue,'submit',old=>function(this:any,buffers:any) {
      const t=stamp(),result=old.call(this,buffers);
      if (frame) {
        const dt=stamp()-t;
        frame.submitMs+=dt;
        frame.submissions++;
        if (dt>frame.maxSubmit) {frame.maxSubmit=dt;frame.stall=stacks.at(-1)??'misc';}
      }
      return result;
    });
    watch(device.queue,'writeBuffer',old=>function(this:any,b:any,i:any,src:any,from:any,bytes:any) {
      const t=stamp(),result=old.call(this,b,i,src,from,bytes);
      if(frame) {
        frame.writeMs+=stamp()-t;frame.writes++;
        frame.writeBytes+=bytes===undefined?src.byteLength:bytes*(src.BYTES_PER_ELEMENT||1);
      }
      return result;
    });
    enabled=true;
    return true;
  }
  function before() {
    if(!enabled || active.length>=capacity) return;
    const start=stamp(),index=active.length;
    frame={index,start,end:0,cpu:0,draws:0,triangles:0,cold:{},events:[],
      submissions:0,submitMs:0,maxSubmit:0,stall:'',writes:0,writeMs:0,writeBytes:0,
      acquireMs:0,beginMs:0,endMs:0,drawMs:0,
      fenceMs:0,pending:queued,heap:Math.round(((performance as any).memory?.usedJSHeapSize??0)/1048576),
      from:serial,to:0,gpu:{},gpuMs:0,spanMs:0,gpuIdleMs:0};
    active.push(frame);
  }
  function after() {
    if (!frame) return;
    const f=frame;
    frame=null;f.end=stamp();f.cpu=tidy(f.end-f.start);
    f.draws=renderer.info.render.drawCalls;f.triangles=renderer.info.render.triangles;
    f.to=serial;f.submitMs=tidy(f.submitMs);f.writeMs=tidy(f.writeMs);f.maxSubmit=tidy(f.maxSubmit);
    f.acquireMs=tidy(f.acquireMs);f.beginMs=tidy(f.beginMs);f.endMs=tidy(f.endMs);f.drawMs=tidy(f.drawMs);
    queued++;
    backend.device.queue.onSubmittedWorkDone().then(()=>{queued--;f.fenceMs=tidy(stamp()-f.end);});
  }
  async function end() {
    if (!enabled) throw new Error('No trace');
    uninstall();
    // Constants here are GPUBufferUsage.QUERY_RESOLVE, COPY_SRC, MAP_READ,
    // COPY_DST. No requirement for WebGPU declarations in the game build.
    const device=backend.device,size=groupSize*sets.length*8;
    const resolved=device.createBuffer({size,usage:512|4});
    const readback=device.createBuffer({size,usage:1|8});
    try {
      const enc=device.createCommandEncoder();
      for (let j=0;j<sets.length && serial>j*groupSize;j++)
        enc.resolveQuerySet(sets[j],0,Math.min(groupSize,serial-j*groupSize),resolved,j*groupSize*8);
      enc.copyBufferToBuffer(resolved,0,readback,0,serial*8);
      device.queue.submit([enc.finish()]);
      await readback.mapAsync(1);
      const values=new BigUint64Array(readback.getMappedRange());
      let last=0n;
      for (const f of active) {
        let early=0n,late=0n;
        for (let j=f.from;j<f.to;j+=2) {
          const name=labels[j/2],a=values[j],b=values[j+1];
          if (!a||a>b) throw new Error('Invalid GPU stamp: '+j);
          const ms=Number(b-a)*1e-6;
          f.gpu[name]=tidy((f.gpu[name]||0)+ms);f.gpuMs+=ms;
          if(!early || a<early) early=a;
          if(b>late) late=b;
        }
        f.gpuMs=tidy(f.gpuMs);f.spanMs=tidy(Number(late-early)*1e-6);
        f.gpuIdleMs=last?tidy(Number(early-last)*1e-6):0;
        last=late;
      }
      readback.unmap();
      return active.slice();
    } finally {
      resolved.destroy();readback.destroy();dispose();
    }
  }
  return {before,after,begin,end,dispose};
}
