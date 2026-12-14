import type {RendererHost} from 'kiln-engine/render';
import type {GraphicsRequest,GraphicsTier,QualityStatus} from '../perf/quality';
import {sourceFor} from '../perf/textureSource';
import type {AdapterClass,AdapterStatus} from '../perf/adapter';

export const displayTitle=(value:string)=>value.charAt(0).toUpperCase()+value.slice(1);

const classes:Record<AdapterClass,string>={
  four:'4 GB class',six:'6 GB class',eightPlus:'8 GB+ class',
  software:'Software rendering',integrated:'Integrated graphics',unknown:'Memory class unknown',
};

/** This is a hardware family estimate. It is never a live reading of
 * free VRAM, and the graphics API selected for rendering may differ
 * from the API that supplied the model. Keep the name in local DOM
 * text only; no analytics, console output, harness state or URL. */
export function adapterCopy(adapter:AdapterStatus,q:QualityStatus) {
  const card=adapter.model||'Graphics model unavailable';
  const description=card+' · '+classes[adapter.bucket];
  const low=q.tier==='low';
  const automatic=low&&q.requested==='auto';
  // A class is a conservative estimate, not a measurement. In particular
  // a laptop and desktop card can share a name but not a memory budget.
  // Never use a browser's system RAM figure in this notice.
  const caution=adapter.bucket==='four'?
    'Your graphics card appears to have less than the 6 GB this game needs.':
    adapter.bucket==='integrated'?
      'Integrated graphics detected. Dedicated graphics memory could not be verified.':
    adapter.bucket==='unknown'?
      'The browser could not verify your graphics memory.':'';
  // A known undersized class gets a warning even on a manual launch.
  // Do not tell someone their launch is on Low if another tier is
  // already installed. A highlighted but unapplied setting is not live.
  const selected=automatic?'Starting on Low.':low?'Low is active.':
    displayTitle(q.tier)+' is active. Try Low in Settings.';
  const tip=automatic&&adapter.bucket==='unknown'?' Change quality in Settings.':'';
  const title=caution&&(automatic||adapter.bucket==='four')?
    caution+' '+selected+' Gameplay may stutter.'+tip:'';
  // In settings the caveat stays visible even when the player overrides
  // Auto. Software already has an explicit preflight confirmation.
  const warning=caution?caution+' Gameplay may stutter even on Low.':'';
  return {description,title,warning};
}

/** The descriptor is resolved by the same release marker as the loader.
 * For instance, on a kit shipping only 4K compressed data, choosing Low
 * retains a 4K map; a request for fewer pixels isn't evidence that such
 * a map arrived. The container never implies a particular GPU format. */
export function textureLabel(tier:GraphicsTier,release:string|null,preview=false,bc7=false):string {
  const edge=tier==='low'?1024:tier==='medium'?2048:4096;
  const source=sourceFor(tier,edge,release);
  const packed=source.container==='ktx2'||release===null&&preview;
  const size=String(source.edge/1024)+'K';
  // A smaller, filtered PNG can be lossless as a file but isn't a
  // lossless copy of the 4K original. Avoid implying the latter.
  const coding=packed?' compressed':source.edge===4096?' lossless':'';
  return size+coding+' ('+source.edge+' px'+(packed&&bc7?', BC7':'')+')';
}

function texturePlan(tier:GraphicsRequest,release:string|null,preview:boolean,bc7:boolean):string {
  if (tier==='auto') return 'Auto chooses a preset at startup.';
  const art=textureLabel(tier,release,preview,bc7);
  const memory=tier==='ultra'?' Highest memory use.':'';
  return displayTitle(tier)+': '+art+' enemy textures.'+memory;
}

export function graphicsCopy(q:QualityStatus,backend:RendererHost['backend'],
    release:string|null,persistent:boolean,preview=false,bc7=false) {
  // Use the installed backend, not navigator.gpu. Chrome can expose the
  // API without supplying a usable adapter, or a launch may request GL.
  const renderer=backend==='webgpu'?'WebGPU':'WebGL2';
  const active=displayTitle(q.tier)+' active · '+renderer;
  const lifetime=persistent?'':'For this visit only. ';
  const reason=lifetime+(q.pending?displayTitle(q.selected)+' on restart. Restarting ends your current run.':
    !persistent&&q.requested!=='auto'?'Your preference.':q.reason);
  // A manual override may request another texture format. BC7 is
  // reported only for an already-confirmed active GPU material.
  const art=texturePlan(q.pending?q.selected:q.tier,release,preview,!q.pending&&bc7);
  return {active,reason,art};
}
