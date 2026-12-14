import type {GraphicsTier} from './quality';
import type {RendererHost} from 'kiln-engine/render';

/** Budget classes, not a promise about installed hardware. Chrome often
 * redacts the entire model string. A driver or architecture name alone,
 * system RAM, maxBufferSize, a fast benchmark, or an enabled extension
 * cannot identify dedicated local graphics memory. In particular,
 * "NVIDIA / Ampere" is not evidence that an 8 GiB buffer fits.
 *
 * No new adapter or device is requested. The selected model is only
 * shown in the local settings panel. Do not log, send, cache or persist
 * that string, PCI identifiers, driver versions or unmasked GL labels.
 */
export type AdapterClass='software'|'integrated'|'four'|'six'|'eightPlus'|'unknown';
export type AdapterBudget=Readonly<Record<AdapterClass,GraphicsTier>>;
export interface AdapterStatus {
  readonly model:string;
  readonly bucket:AdapterClass;
  readonly source:'none'|'webgpu'|'webgl2'|'probe';
}
type Hardware=Pick<RendererHost,'renderer'|'backend'>;
interface AdapterInfo {
  description?:string;
  vendor?:string;
  architecture?:string;
  device?:string;
  isFallbackAdapter?:boolean;
}
export interface DriverInfo {
  device?:{adapterInfo?:AdapterInfo};
  gl?:Pick<WebGL2RenderingContext,'getExtension'|'getParameter'>;
}
const unknown:AdapterStatus=Object.freeze({model:'',bucket:'unknown',source:'none'});
const detected=new WeakMap<object,AdapterStatus>();
let current:AdapterStatus=unknown;
export function readAdapter():AdapterStatus { return current; }
const grades:Readonly<Record<GraphicsTier,number>>={low:0,medium:1,high:2,ultra:3};
export function atMost(candidate:GraphicsTier,cap:GraphicsTier):GraphicsTier {
  return grades[candidate]>grades[cap]?cap:candidate;
}

/** Positive list only. System memory, core count and driver versions
 * must never select Ultra. Assign each name its minimum budget; for
 * model families with less-capable mobile variants, handle those first.
 * New, unrecognized names do not inherit a bracket by number ordering.
 *
 * Desktop reference rows:
 * https://www.nvidia.com/en-us/geforce/graphics-cards/30-series.md
 * https://www.amd.com/en/products/graphics/desktops/radeon/6000-series/amd-radeon-rx-6600.html
 * https://www.intel.com/content/www/us/en/products/details/discrete-gpus/arc/desktop/a-series.html
 */
export function classifyAdapter(raw:unknown,fallback=false):AdapterClass {
  if(fallback)return 'software';
  if(typeof raw!=='string'||raw.length>1024)return 'unknown';
  const text=raw.toLowerCase().replace(/\((?:r|tm)\)|[®™]/g,'').replace(/[ \t_\-]+/g,' ').trim();
  if(!text)return 'unknown';
  if(/\b(?:swiftshader|llvmpipe|lavapipe|softpipe|software|microsoft basic render driver)\b/.test(text))
    return 'software';
  if(/\b(?:integrated|igpu|intel(?: u?hd| iris| graphics| arc(?: \d{3}v)? graphics)|amd radeon(?: \d{3}m)? graphics|radeon vega \d+|apple (?:m|a)\d+)\b/.test(text))
    return 'integrated';
  if(/\b(?:vgpu|virtual|partition|shared|mig|remote)\b/.test(text))return 'unknown';
  const mobile=/\b(?:laptop|mobile|notebook|max q|maxq)\b/.test(text);
  // Reject any low-memory variant before matching a larger model. In
  // ambiguous labels the more restrictive ceiling always wins.
  if(/\b(?:gtx\s*1650(?:\s*(?:ti|super))?|rtx\s*3050(?:\s*ti)?)\b/.test(text))
    return 'four';
  if(/\brtx\s*(?:2060|4050|3060m)\b/.test(text)||(mobile&&/\brtx\s*3060\b/.test(text)))
    return /\b[1-4]\s*gi?b\b/.test(text)?'four':'six';
  const nvidia=/\brtx\s*(?:a4000|30[6789]0|40[6789]0|50[6789]0)(?:\s*ti)?\b/.test(text);
  const amd=!mobile&&/\bradeon\s*rx\s*6600\b/.test(text);
  const intel=/\bintel arc a(?:580|750|770|550m|570m|730m|770m)\b/.test(text);
  if(nvidia||amd||intel) {
    // A smaller explicit amount can only demote a known large model.
    if(/\b(?:[1234]\s*gi?b|(?:1024|2048|3072|4096)\s*mi?b)\b/.test(text))return 'four';
    if(/\b(?:[56]\s*gi?b|6144\s*mi?b)\b/.test(text))return 'six';
    return 'eightPlus';
  }
  return 'unknown';
}

/** The raw string often also contains the API version, device ID and
 * full driver build. Keep none of these. Reject control text, bidi
 * overrides and unexpected markup before handing a name to the UI. */
export function displayModel(raw:unknown):string {
  if(typeof raw!=='string'||raw.length>1024||/[<>\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/.test(raw))
    return '';
  const name=raw.replace(/^ANGLE\s*\([^,]+,\s*/i,'')
    .replace(/^Vulkan\s+\d+(?:\.\d+)*\s*\(/i,'')
    .replace(/\s*(?:\(0x[\da-f]+\)|\bDirect3D\d+|\/PCIe|,\s*(?:D3D|Vulkan|OpenGL|Metal)|\bvs_\d+_|\bOpenGL\b).*$/i,'')
    .replace(/\s*\),.*$/,'').replace(/\s+/g,' ').trim();
  if(!name||/^(?:WebKit WebGL|WebGL(?: 2)?|ANGLE|generic|unknown|unavailable)$/i.test(name))return '';
  return name.slice(0,80);
}
function status(raw:unknown,source:AdapterStatus['source'],fallback=false):AdapterStatus {
  const model=displayModel(raw);
  const bucket=classifyAdapter(model?raw:'',fallback);
  return Object.freeze({model,bucket,source});
}
function inspectGL(gl:NonNullable<DriverInfo['gl']>,source:'webgl2'|'probe'):AdapterStatus {
  try {
    const ext=gl.getExtension('WEBGL_debug_renderer_info');
    if(ext) {
      const direct=status(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL),source);
      if(direct.model||direct.bucket==='software')return direct;
    }
  } catch { /* blocked extension is not permission to force it */ }
  try {return status(gl.getParameter(0x1f01),source);}
  catch {return unknown;}
}
function inspect(driver:DriverInfo,backend:string):AdapterStatus {
  try {
    if(backend==='webgpu') {
      const info=driver.device?.adapterInfo;
      // Older implementations put the software label in architecture
      // rather than description. Never use vendor alone to upgrade.
      const fallback=info?.isFallbackAdapter===true||
        [info?.architecture,info?.vendor,info?.device].some(v=>classifyAdapter(v)==='software');
      return status(info?.description,'webgpu',fallback);
    }
    if(backend==='webgl2'&&driver.gl)return inspectGL(driver.gl,'webgl2');
  } catch { /* redaction is a valid result */ }
  return unknown;
}
export function selectedAdapter(driver:DriverInfo,backend:string):AdapterClass {
  return inspect(driver,backend).bucket;
}
/** Called only after renderer.init has completed, including the
 * adapter retry, renderer-owned adapter request and device creation.
 * Never run this during the transient ANGLE startup race. A forced GL
 * session always reads its existing context, never a second one. */
function afterDevice():AdapterStatus {
  if(typeof document==='undefined')return unknown;
  let gl:WebGL2RenderingContext|null=null;
  try {
    const canvas=document.createElement('canvas');
    canvas.width=canvas.height=1;
    gl=canvas.getContext('webgl2',{powerPreference:'high-performance',
      alpha:false,antialias:false,depth:false,stencil:false,preserveDrawingBuffer:false});
    if(!gl||gl.isContextLost())return unknown;
    return inspectGL(gl,'probe');
  } catch {return unknown;}
  finally {
    try {gl?.getExtension('WEBGL_lose_context')?.loseContext();}
    catch { /* denied extension: release the last reference normally */ }
    gl=null;
  }
}
/** Single boot read shared by the software notice, tier choice and
 * Settings. Only the coarse class goes to the performance report. */
export function identifyAdapter(host:Hardware):AdapterStatus {
  const prior=detected.get(host.renderer);
  if(prior)return current=prior;
  const driver=host.renderer.backend as unknown as DriverInfo;
  let value=inspect(driver,host.backend);
  if(host.backend==='webgpu'&&driver.device&&value.bucket==='unknown') {
    const label=afterDevice();
    if(label.model||label.bucket!=='unknown')value=label;
  }
  detected.set(host.renderer,value);
  return current=value;
}
export function softwareRenderer(host:Pick<RendererHost,'renderer'|'backend'>):boolean {
  return identifyAdapter(host).bucket==='software';
}

/** Provisional ceilings until each smaller board has a verified physical
 * budget. Never change the installed render
 * graph under an active session. Lower tiers keep L0 and all gameplay. */
const conservative:AdapterBudget=Object.freeze({
  software:'low',integrated:'low',four:'low',six:'medium',eightPlus:'ultra',unknown:'low'
});
export function adapterLimit(adapter:AdapterClass,_backend:string):GraphicsTier {
  return conservative[adapter]??'low';
}
export function withBudget(request:GraphicsTier,adapter:AdapterClass,backend:string):GraphicsTier {
  // A fast sample or ample system RAM cannot upgrade an unknown card.
  const eligible=request==='low'&&(adapter==='six'||adapter==='eightPlus')?'medium':request;
  return atMost(eligible,adapterLimit(adapter,backend));
}
