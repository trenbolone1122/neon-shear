import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import * as T from 'three/webgpu';
import {residency} from './residency';
import {count,now,patch,round,undoAll,type Undo,type AnyRecord,type Counters} from './marks';

interface LoadSpan {
  file:string; start:number; received:number; bytes:number;
  parse:number; parseMs:number; uploadMs:number; uploadBytes:number;
}

/** Diagnostic-only. Distinguish transfer + chunk reassembly from GLTF
 * parsing (including Meshopt/decode), texture setup, buffer setup, async
 * compile and the overlying boot stages; never sum overlapping spans. */
export function observeLoad(ctx:AnyRecord) {
  const inventory=residency();
  const uninstall:Undo[]=[];
  const files:LoadSpan[]=[];
  const scopes:Record<string,{start:number;ms:number}>={};
  const countMs:Counters={},counts:Counters={};
  const compiles:{name:string;start:number;ms:number}[]=[];
  const waiting=new Map<number,LoadSpan[]>();
  const owner=new WeakMap<object,LoadSpan>();
  const shaders:AnyRecord[]=[];
  const uploads:AnyRecord[]=[];
  const time=(key:string,duration:number)=>{
    count(countMs,key,duration);
    count(counts,key);
  };
  function begin(slot:string) {
    const s=scopes[slot]={start:now(),ms:0};
    return ()=>{s.ms=round(now()-s.start);};
  }
  patch(ctx.assets,'bytes',original=>async function(this:unknown,file:string){
    const f:LoadSpan={file,start:now(),received:0,bytes:0,parse:0,parseMs:0,uploadMs:0,uploadBytes:0};
    files.push(f);
    const bytes=await original.call(this,file);
    f.bytes=bytes.byteLength;
    f.received=now();
    if (file.endsWith('.glb')) {
      if (!waiting.has(f.bytes)) waiting.set(f.bytes,[]);
      waiting.get(f.bytes)!.push(f);
    }
    return bytes;
  },uninstall);
  patch(GLTFLoader.prototype,'parseAsync',original=>async function(this:unknown,bytes:ArrayBuffer,...args:unknown[]){
    const f=waiting.get(bytes.byteLength)?.shift();
    const start=now();
    const gltf=await original.call(this,bytes,...args);
    if (f) {
      f.parse=start;
      f.parseMs=round(now()-start);
      gltf.scene.traverse((node:AnyRecord)=>{
        const geo=node.geometry;
        if (!geo) return;
        for (const a of Object.values(geo.attributes) as any[]) owner.set(a.data??a,f);
        if (geo.index) owner.set(geo.index,f);
        const mats=Array.isArray(node.material)?node.material:[node.material];
        for (const mat of mats) for (const t of Object.values(mat??{}) as any[]) if (t?.isTexture) owner.set(t,f);
      });
    }
    return gltf;
  },uninstall);
  // Capture from the first host init. The engine may initialize the renderer
  // repeatedly; never wrap the same backend twice.
  const installed=new WeakSet<object>();
  patch(T.WebGPURenderer.prototype,'init',original=>async function(this:AnyRecord,...args:unknown[]){
    const result=await original.apply(this,args);
    if (installed.has(this)) return result;
    installed.add(this);
    const backend=this.backend;
    if (backend.isWebGPUBackend) {
      patch(backend,'createTexture',old=>function(this:any,resource:any,...rest:any[]) {
        const result=old.call(this,resource,...rest);
        inventory.named(resource,backend.get(resource).texture);
        return result;
      },uninstall);
      patch(backend,'destroyTexture',old=>function(this:any,resource:any,...rest:any[]) {
        inventory.removed(backend.get(resource).texture);
        return old.call(this,resource,...rest);
      },uninstall);
    }
    patch(this,'compileAsync',old=>async function(this:any,root:AnyRecord,...a:unknown[]){
      const start=now();
      const result=await old.call(this,root,...a);
      compiles.push({start,name:root.name||root.type,ms:round(now()-start)});
      return result;
    },uninstall);
    for (const op of ['createAttribute','createIndexAttribute','updateTexture','createNodeBuilder','createProgram','createBindings']) {
      patch(backend,op,old=>function(this:unknown,res:any,...args:unknown[]){
        const start=now(),result=old.call(this,res,...args),dt=now()-start;
        time(op,dt);
        if (op==='updateTexture'||op.endsWith('Attribute')) {
          const f=owner.get(res);
          const size=res?.array?.byteLength??res?.image?.data?.byteLength??0;
          if (f) {
            f.uploadMs+=dt;
            f.uploadBytes+=size;
          }
          if (size>256*1024||dt>2||op==='updateTexture') uploads.push({
            start,op,file:f?.file??'',name:res?.name||'',bytes:size,
            w:res?.image?.width,h:res?.image?.height,ms:round(dt)
          });
        }
        return result;
      },uninstall);
    }
    for (const op of ['createBuffer','createTexture','createShaderModule','createRenderPipeline','createRenderPipelineAsync']) {
      patch(backend.device,op,old=>function(this:unknown,d:AnyRecord){
        const start=now(),result=old.call(this,d),duration=now()-start;
        if (op==='createTexture') inventory.created(result,d);
        time(op,duration);
        if (op.includes('Pipeline')) {
          const item={op,start,label:d.label||'',submitMs:round(duration),doneMs:0};
          shaders.push(item);
          if (op.endsWith('Async')) result.then(()=>{item.doneMs=round(now()-start);},()=>{item.doneMs=-1;});
        }
        return result;
      },uninstall);
    }
    return result;
  },uninstall);
  performance.setResourceTimingBufferSize(2048);
  return {begin,dispose:()=>undoAll(uninstall),finish(view:AnyRecord) {
    const ready=now();
    undoAll(uninstall);
    const requests=(performance.getEntriesByType('resource') as PerformanceResourceTiming[])
      .filter(r=>r.name.startsWith(location.origin+'/'))
      .map(r=>({file:new URL(r.name).pathname.slice(1),start:r.startTime,ms:round(r.duration),
        wireBytes:r.transferSize,bodyBytes:r.decodedBodySize}));
    return {ready,scopes,files,countMs,counts,shaders,compiles,uploads,requests,inventory:inventory.finish(view)};
  }};
}
