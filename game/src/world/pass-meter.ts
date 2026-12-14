/**
 * Inspection page only. Use scout.passBegin, draw ONE frame in manual mode,
 * then scout.passEnd. No method is patched during the display-clock test.
 *
 * A stack matters here: Three can open a mirror view while preparing a
 * draw of the wet ground. Measuring info before/after each render() would
 * double-count that entire nested view.
 */
import type * as T from 'three/webgpu';
import type { WorldRender } from './index';

type Record = {
  uid: string; camera: string; label: string; target: string; depth: string;
  width:number; height:number; parent:number; draws:number; triangles:number;
  instances:number; sky:number; rainfall:number; gpuMs:number|null;
  lots:{[name:string]:{draws:number,instances:number,triangles:number}};
};
type Original = {beginRender:Function;draw:Function;finishRender:Function;trackTimestamp:boolean};

export function passMeter(v:WorldRender) {
  // Three does not type all backend hooks on its public Renderer abstract class.
  const backend=v.host.renderer.backend as any;
  const seen:Record[]=[],stack:number[]=[];
  let original:Original|null=null,timestamps=false;
  const shadowViews=new Map<T.Camera,string>();
  function restore() {
    if (original) Object.assign(backend,original);
    original=null;
  }
  function begin() {
    if (original) throw new Error('A single GPU metering frame is already armed');
    if (!backend.isWebGPUBackend) throw new Error('Pass capture requires WebGPU');
    shadowViews.clear();seen.length=0;stack.length=0;
    let n=0;
    v.scene.traverse(o=>{
      const light=o as T.SpotLight;
      if (!o.castShadow || !light.isLight || !light.shadow) return;
      shadowViews.set(light.shadow.camera,light.name||'key '+(++n));
    });
    const {beginRender,draw,finishRender,trackTimestamp}=backend;
    original={beginRender,draw,finishRender,trackTimestamp};
    timestamps=backend.hasFeature('timestamp-query');
    if(timestamps) v.scene.userData.fogMeter?.begin();
    backend.trackTimestamp=timestamps;
    backend.beginRender=function(rc:any) {
      const c=rc.camera,t=rc.renderTarget,shadow=shadowViews.get(c);
      const label=shadow?'shadow: '+shadow:c===v.camera?'main':c?.name==='Wharf / tide mirror'?'mirror':'fullscreen';
      const uid=backend.getTimestampUID(rc);
      const rec:Record={uid,label,camera:c?.name||c?.type||'',target:t?.texture?.name||(t?'offscreen':'display'),
        depth:rc.depthTexture?.name||'',width:t?.width??v.host.canvas.width,height:t?.height??v.host.canvas.height,
        parent:stack.at(-1)??-1,draws:0,triangles:0,instances:0,sky:0,rainfall:0,gpuMs:null,lots:{}};
      stack.push(seen.length);
      seen.push(rec);
      return beginRender.call(backend,rc);
    };
    backend.draw=function(r:any,info:any) {
      const rec=seen[stack[stack.length-1]],stats=info.render;
      const t=stats.triangles,n=stats.drawCalls;
      const result=draw.call(backend,r,info);
      if (rec) {
        const change=stats.triangles-t;
        rec.draws+=stats.drawCalls-n;rec.triangles+=change;
        rec.instances+=r.object.isInstancedMesh?r.object.count:0;
        if (r.object.name?.includes('Horizon')) rec.sky+=change;
        if (r.object.name==='Weather / three scales of rain'&&r.geometry?.isInstancedBufferGeometry)rec.rainfall+=change;
        const raw=r.object.name||r.material?.name||'unlabelled';
        const name=raw.startsWith('Installed / ')?raw.split(' / ')[1].split('/')[0]:raw;
        const a=rec.lots[name]??={draws:0,instances:0,triangles:0};
        a.draws+=stats.drawCalls-n;
        a.instances+=r.object.isInstancedMesh?r.object.count:r.geometry?.isInstancedBufferGeometry?r.geometry.instanceCount:1;
        a.triangles+=change;
      }
      return result;
    };
    backend.finishRender=function(rc:any) {
      const result=finishRender.call(backend,rc);
      stack.pop();
      return result;
    };
    return timestamps;
  }
  async function end() {
    if (!original) throw new Error('No measured frame');
    const before=v.host.stats();
    try {
      if (timestamps) {
        await v.host.renderer.resolveTimestampsAsync('render');
        for (const r of seen) if (backend.hasTimestampQuery(r.uid)) r.gpuMs=backend.getTimestamp(r.uid);
      }
      const draws=seen.reduce((a,p)=>a+p.draws,0),triangles=seen.reduce((a,p)=>a+p.triangles,0);
      const air=await v.scene.userData.fogMeter?.end();
      for(const part of air??[]) seen.unshift({uid:part.label,label:part.label,camera:'perspective',target:'air',
        depth:String(part.depth),width:part.width,height:part.height,parent:-1,draws:0,triangles:0,instances:0,
        sky:0,rainfall:0,gpuMs:part.gpuMs,lots:{}});
      if (draws!==before.drawCalls||triangles!==before.triangles||stack.length)
        throw new Error('Meter reconciliation: '+[draws,before.drawCalls,triangles,before.triangles,stack.length].join('/'));
      return {draws,triangles,timestamps,passes:seen.slice()};
    } finally {restore();}
  }
  return {begin,end,restore};
}
