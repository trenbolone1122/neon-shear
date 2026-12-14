import {count,now,patch,round,undoAll,type Undo,type AnyRecord,type Pass,type Sample} from './marks';
import {glQueries} from './glQueries';

/** Query pairs are monotonic within a flight, not modulo frame count. End
 * asynchronously reads a contiguous archive of all of them after the last
 * presentation. No mapAsync, resolveQuerySet, copy, stall or readPixels is
 * allowed between the endpoints of a measured interval. */
const perSet=2048;
function drawClass(r:any,stage:string,eye:any) {
  const label=String(r.object.name||r.material?.name||'untitled');
  const group=stage==='foreground'?(/hand|arm|gauntlet/i.test(label)?'arms':'weapon'):
    stage==='post'?'post':/Warden/.test(label)?'enemies':
    r.object.userData.districtPage===true?'props':
    /Weather|rain/i.test(label)?'weather':r.object.isInstancedMesh?'props':
    label.includes(' · ')?'world':'effects';
  let band='';
  if(group==='world') {
    // Static district geometry is generated directly in world space.
    // Use point-to-AABB distance: a deck under the player is near
    // even if its centre is tens of metres away. A missing bound or
    // non-identity transform has its own explicit class.
    const box=r.geometry.boundingBox;
    const m=r.object.matrixWorld?.elements;
    const anchored=box&&m?.every((x:number,i:number)=>x===+(i%5===0));
    const metres=anchored?box.distanceToPoint(eye):-1;
    band=metres<0?'unbounded':metres<25?'0-25':metres<75?'25-75':
      metres<150?'75-150':'150+';
  }
  return {label,group,band};
}
export function observeGpu(view:AnyRecord,get:()=>Sample|null,maxFrames:number,detail=false,omit='') {
  const renderer=view.host.renderer;
  const backend=renderer.backend;
  const gpu=backend.isWebGPUBackend;
  const device=backend.device;
  const timed=gpu&&device.features.has('timestamp-query');
  const gl=!gpu?glQueries(backend.gl):undefined;
  const undo:Undo[]=[];
  const sets:any[]=[];
  const stack:Pass[]=[];
  const known=new Map<any,string>();
  const previous=new Map<number,number>();
  const highest=new Map<string,{peak:number;batch:number;pass:string}>();
  let slot=0,shadow=0,queued=0;
  known.set(view.camera,'main');
  known.set(view.vm.camera,'foreground');
  view.scene.traverse((o:AnyRecord)=>{
    if (o.isLight&&o.castShadow&&o.shadow)
      known.set(o.shadow.camera,o.isDirectionalLight?'sun':'work'+(++shadow));
  });
  function blank(stage:string,target:string,w:number,h:number):Pass {
    return {stage,target,w,h,draws:0,tris:0,ticks:-1,ms:0};
  }
  patch(backend,'beginRender',old=>function(this:any,ctx:any) {
    const cam=ctx.camera,t=ctx.renderTarget;
    const stage=known.get(cam)??(cam?.name==='Wharf / tide mirror'?'mirror':'post');
    const pass=blank(stage,t?.texture?.name||(t?'offscreen':'display'),t?.width??view.canvas.width,t?.height??view.canvas.height);
    const f=get();
    if (f) f.passes.push(pass);
    stack.push(pass);
    gl?.begin(pass);
    const start=now(),result=old.call(this,ctx);
    if (f) count(f.cpu,'backend.begin',now()-start);
    return result;
  },undo);
  patch(backend,'finishRender',old=>function(this:any,ctx:any) {
    const f=get(),start=now();
    const result=old.call(this,ctx);
    if(gl)gl.finish(stack[stack.length-1]);
    stack.pop();
    if (f) count(f.cpu,'backend.finish',now()-start);
    return result;
  },undo);
  patch(backend,'draw',old=>function(this:any,r:any,info:any){
    const f=get();
    const stats=info.render,draws=stats.drawCalls,tris=stats.triangles;
    const pass=stack[stack.length-1];
    const item=detail&&f&&pass?drawClass(r,pass.stage,view.camera.position):undefined;
    // Separate, non-presented marginal-cost trial. Omission happens after
    // visibility, sorting, shadow dependencies and material updates. It is
    // never selected on a measured route or used as a source image. Indirect
    // command counters still describe the attempted list. Timing deltas
    // include overdraw interactions: they must not be added to pass totals.
    const withheld=!!omit&&!!item&&(item.group===omit||item.band===omit);
    if(withheld&&f)count(f.amounts,'held.'+pass.stage);
    const result=withheld?undefined:old.call(this,r,info);
    if (f && pass) {
      pass.records=(pass.records??0)+1;
      let diff=stats.triangles-tris;
      let submitted=stats.drawCalls-draws;
      const spans=r.object.userData.sectionSpans===true&&r.geometry.indirect!=null;
      if (r.object.userData.districtPage===true||spans) {
        // Indirect calls are counted in Three.Info by the page AFTER the
        // backend hook. Independently reconstruct pass counts from the
        // command buffer here, then reconcile them against Info as usual.
        if (submitted||diff) throw new Error('Indirect draw reporting changed');
        const array=r.geometry.indirect.array,offsets=r.geometry.indirectOffset;
        submitted=offsets.length;
        for (let j=0;j<submitted;j++) {
          const p=offsets[j]>>>2;
          diff+=array[p]*array[p+1]/3;
        }
        if (spans) {
          count(f.amounts,'spanDraws',submitted);
          count(f.amounts,'spanRecords');
          count(f.amounts,'spanSaved.'+pass.stage,r.geometry.index.count/3*r.geometry.instanceCount-diff);
        } else {
          count(f.amounts,'districtDraws',submitted);
          count(f.amounts,'districtRecords');
        }
      }
      if (r.object.name?.startsWith('Warden / ')) {
        const cap=r.object.name.startsWith('Warden / section ');
        count(f.amounts,(cap?'cap.':'warden.')+pass.stage,diff);
      }
      pass.draws+=submitted;
      pass.tris+=diff;
      if(item) {
        const {label,group,band}=item;
        count(f.amounts,'class:'+pass.stage+':'+group,diff);
        count(f.amounts,'draw:'+pass.stage+':'+label,diff);
        if(band)count(f.amounts,'band:'+pass.stage+':'+band,diff);
      }
      if (pass.stage==='main'&&diff>0) {
        const prev=previous.get(r.object.id);
        if (prev!==f.id-1 && prev!==f.id) {
          count(f.amounts,'visibleEntries');
          if (f.events.length<24&&diff>3000)
            f.events.push('visible:'+r.object.name+' '+diff);
        }
        previous.set(r.object.id,f.id);
      }
      if (diff>15000) {
        const name=pass.stage+' / '+(r.object.name||r.material?.name||r.object.id);
        const peak=highest.get(name)?.peak||0;
        if (diff>peak) highest.set(name,{peak:diff,batch:r.object.count??1,pass:pass.stage});
      }
    }
    return result;
  },undo);
  // Hook the encoder rather than Three's pooled timer. This also catches the
  // nested texture-mip and raw compute passes omitted by renderer.info.
  if (timed) {
    const capacity=Math.ceil(maxFrames*92/perSet);
    for (let i=0;i<capacity;i++) sets.push(device.createQuerySet({type:'timestamp',count:perSet}));
    const prototype=Object.getPrototypeOf(device.createCommandEncoder());
    for (const op of ['beginRenderPass','beginComputePass']) {
      patch(prototype,op,old=>function(this:any,desc:any={}) {
        const f=get();
        if (!f) return old.call(this,desc);
        let pass=stack[stack.length-1];
        if (!pass||pass.ticks>=0||op==='beginComputePass') {
          const aux=blank(op==='beginComputePass'?'compute':'aux',desc.label||'mip/aux',0,0);
          f.passes.push(aux);
          pass=aux;
        }
        if (slot>=sets.length*perSet) throw new Error('Profiler exceeded timestamp capacity');
        pass.ticks=slot;
        const base=slot%perSet;
        const timestampWrites={querySet:sets[Math.floor(slot/perSet)],beginningOfPassWriteIndex:base,endOfPassWriteIndex:base+1};
        slot+=2;
        return old.call(this,{...desc,timestampWrites});
      },undo);
    }
  }
  for (const op of ['createProgram','createBindings','createIndexAttribute','createAttribute','createStorageAttribute',
    'createUniformBuffer','destroyTexture','createNodeBuilder','updateTexture']) {
    patch(backend,op,old=>function(this:any,...args:any[]) {
      const f=get();
      if (f) {
        count(f.cold,op);
        if (f.events.length<28) f.events.push(op+':'+(args[0]?.object?.name||args[0]?.name||''));
      }
      return old.apply(this,args);
    },undo);
  }
  if (gpu) {
    for (const op of ['createBuffer','createTexture','createShaderModule','createBindGroup','createSampler',
      'createRenderPipeline','createRenderPipelineAsync','createComputePipeline','createComputePipelineAsync']) {
      patch(device,op,old=>function(this:any,opt:any) {
        const f=get();
        if (f) {
          count(f.cold,op);
          if (op==='createBuffer') count(f.amounts,'allocatedBytes',opt.size);
          if (f.events.length<32) f.events.push(op+':'+(opt.label??''));
        }
        return old.call(this,opt);
      },undo);
    }
    const queue=device.queue;
    for (const op of ['submit','writeTexture','copyExternalImageToTexture','writeBuffer']) {
      patch(queue,op,old=>function(this:any,...args:any[]){
        const f=get();
        const start=now(),result=old.apply(this,args);
        if (f) {
          count(f.amounts,op);
          count(f.cpu,'queue.'+op,now()-start);
          if (op==='writeBuffer') {
            const bytes=args[2].BYTES_PER_ELEMENT||1;
            count(f.amounts,'writeBytes',args[4]===undefined?args[2].byteLength-(args[3]||0)*bytes:args[4]*bytes);
          }
        }
        return result;
      },undo);
    }
    // The actual pacer calls this once immediately after tick(). Observe
    // its *existing* promise, without issuing another end-of-work fence.
    patch(queue,'onSubmittedWorkDone',old=>function(this:any){
      const f=get(),p=old.call(this);
      if (f) {
        f.pending=queued++;
        f.submit=now();
        const done=()=>{f.ready=now();queued--;};
        p.then(done,done);
      }
      return p;
    },undo);
  }
  function dispose() {
    undoAll(undo);
    gl?.dispose();
    for (const s of sets) s.destroy();
    sets.length=0;
  }
  async function resolve(frames:Sample[]) {
    undoAll(undo);
    if (stack.length) throw new Error('Unclosed GPU render pass');
    if(gl)return gl.resolve(frames);
    if (!timed) return;
    const bytes=slot*8;
    const packed=device.createBuffer({size:bytes,usage:512|4});
    const read=device.createBuffer({size:bytes,usage:1|8});
    try {
      const encoder=device.createCommandEncoder();
      for (let i=0;perSet*i<slot;i++)
        encoder.resolveQuerySet(sets[i],0,Math.min(perSet,slot-perSet*i),packed,perSet*i*8);
      encoder.copyBufferToBuffer(packed,0,read,0,bytes);
      device.queue.submit([encoder.finish()]);
      await read.mapAsync(1);
      const stamps=new BigUint64Array(read.getMappedRange());
      let prior=0n;
      for (const f of frames) {
        let start=0n,end=0n,sum=0n,draws=0,tris=0;
        for (const p of f.passes) {
          draws+=p.draws;tris+=p.tris;
          const a=stamps[p.ticks],b=stamps[p.ticks+1];
          if (!a||!b||b<a) throw new Error('Missing timestamp for '+p.stage+' at '+p.ticks);
          if (!start||a<start) start=a;
          if (b>end) end=b;
          p.ms=round(Number(b-a)/1e6);
          sum+=b-a;
        }
        const ordered=f.passes.slice().sort((a,b)=>Number(stamps[a.ticks]-stamps[b.ticks]));
        let prev=prior;
        for (const p of ordered) {
          p.idleBeforeMs=prev?round(Number(stamps[p.ticks]-prev)/1e6):0;
          prev=stamps[p.ticks+1];
        }
        if (draws!==f.calls||tris!==f.tris) throw new Error('Pass reconciliation failed at frame '+f.id+': '+[draws,f.calls,tris,f.tris]);
        f.gpuMs=round(Number(sum)/1e6);
        f.gpuSpanMs=round(Number(end-start)/1e6);
        f.gpuIdleMs=prior?round(Number(start-prior)/1e6):0;
        prior=end;
      }
      read.unmap();
    } finally {packed.destroy();read.destroy();dispose();}
  }
  return {dispose,resolve,get timed(){return timed===true||gl?.valid===true;},
    timingSource:timed?'timestamp-query':gl?'EXT_disjoint_timer_query_webgl2':null,
    peaks:()=>Object.fromEntries(highest)};
}
