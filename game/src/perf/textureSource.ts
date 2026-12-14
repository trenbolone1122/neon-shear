import {DataArrayTexture,LinearFilter,LinearMipmapLinearFilter,NoColorSpace,
  RepeatWrapping,SRGBColorSpace} from 'three/webgpu';
import type {Context,Laminates,Pass} from '../enemies/data';
import {recordBitmaps,type SurfaceSize} from './laminates';
import {BitmapSheet,type BitmapKind,type BatchReply,type BitmapInput,type DecodeBatch} from './bitmap';
import MaterialWorker from './materialWorker?worker&inline';

export type MaterialSource={container:'png'|'webp'|'ktx2';edge:SurfaceSize};
const channels:readonly Pass[]=['base','normal','orm','wear'];
const order=['alloy','carbon','ceramic'] as const;
const base='assets/enemies/hero/';

/** A development build intentionally has no marker. Unapproved files in
 * the staging folder never opt a player into an experimental material.
 * All choices are made once at boot, before any layer request is queued.
 * Example: "webp;4096" means Ultra uses exact VP8L inputs and every
 * approved compressed tier reuses the same 4K quality until lower mip
 * variants pass the release review. Never infer the set via a 404. */
export function sourceFor(tier:unknown,requested:SurfaceSize,marker:string|null):MaterialSource {
  if(marker===null)return {container:'png',edge:requested};
  if(!/^webp(?:;4096(?:;2048(?:;1024)?)?)?$/.test(marker))
    throw Error('Unrecognised surface release');
  if(tier!=='low'&&tier!=='medium'&&tier!=='high')return {container:'webp',edge:4096};
  const offered=marker.split(';').slice(1);
  for(const size of [1024,2048,4096] as const) {
    if(size>=requested&&offered.includes(String(size)))return {container:'ktx2',edge:size};
  }
  return {container:'webp',edge:4096};
}
export function surfaceRelease():string|null {
  if(typeof document==='undefined')return null;
  return document.querySelector<HTMLMetaElement>('meta[name="shear-surfaces"]')?.content??null;
}

function channelTexture(raw:BitmapInput,edge:SurfaceSize,pass:Pass) {
  if(raw.byteLength!==edge*edge*4*order.length)throw Error('Unexpected surface array length '+pass);
  const map=new DataArrayTexture(raw,edge,edge,order.length);
  map.name='warden.'+pass;
  map.wrapS=map.wrapT=RepeatWrapping;
  map.magFilter=LinearFilter;
  map.minFilter=LinearMipmapLinearFilter;
  map.generateMipmaps=true;
  map.anisotropy=4;
  map.colorSpace=pass==='base'?SRGBColorSpace:NoColorSpace;
  map.needsUpdate=true;
  return map;
}

async function createLane():Promise<Worker|undefined> {
  if(typeof Worker==='undefined')return;
  let worker:Worker;
  try {worker=new MaterialWorker({name:'Warden / material arrays'});}
  catch {return;}
  return new Promise(resolve=>{
    const finish=(success:boolean)=>{
      worker.onmessage=null;worker.onmessageerror=null;worker.onerror=null;
      if(!success)worker.terminate();
      resolve(success?worker:undefined);
    };
    worker.onerror=e=>{e.preventDefault();finish(false);};
    worker.onmessageerror=()=>finish(false);
    worker.onmessage=({data})=>finish(data?.ready===true);
  });
}
function submit(worker:Worker,batch:DecodeBatch):Promise<BitmapInput> {
  return new Promise((resolve,reject)=>{
    worker.onerror=e=>{e.preventDefault();reject(Error('Material worker stopped'));};
    worker.onmessageerror=()=>reject(Error('Material worker transfer failed'));
    worker.onmessage=({data}:MessageEvent<BatchReply>)=>{
      if(data.id!==batch.id)reject(Error('Unexpected material worker order'));
      else if('error' in data)reject(Error(data.error));
      else resolve(data.pixels);
    };
    worker.postMessage(batch,batch.layers.map(view=>view.buffer));
  });
}

/** One material per lane. Three array layers are transferred together,
 * always in the same order, decoded sequentially in the worker. No
 * per-frame upload, canvas, worker or streaming allocation survives the
 * boot transaction. A failed lane cannot publish a half-built surface. */
export async function exactLaminates(ctx:Context,edge:SurfaceSize,kind:BitmapKind):Promise<Laminates> {
  const url=(layer:string,pass:Pass)=>base+layer+'.'+pass+'.'+kind;
  const maps={} as Laminates;
  ctx.assets.expect(channels.flatMap(pass=>order.map(layer=>url(layer,pass))));
  const hardware=typeof navigator!=='undefined'?navigator as Navigator&{deviceMemory?:number}:undefined;
  const limit=(hardware?.hardwareConcurrency??1)>=6&&(hardware?.deviceMemory??6)>4?2:1;
  let next=0,failed=false,wire=0,decodedBytes=0,workerArrays=0;
  const lane=async(n:number)=>{
    const worker=await createLane();
    // Only one synchronous decoder if a platform cannot launch workers.
    if(!worker&&n>0)return;
    const sheet=worker?undefined:new BitmapSheet();
    try {
      while(!failed&&next<channels.length) {
        const id=next++,pass=channels[id];
        const layers=await Promise.all(order.map(async layer=>{
          const bytes=await ctx.assets.bytes(url(layer,pass));
          return bytes.buffer instanceof ArrayBuffer&&!bytes.byteOffset&&bytes.byteLength===bytes.buffer.byteLength
            ?bytes as BitmapInput:bytes.slice();
        }));
        if(failed)return;
        wire+=layers.reduce((total,data)=>total+data.byteLength,0);
        const work={id,kind,edge,layers};
        const raw=worker?await submit(worker,work):await sheet!.decode(work);
        maps[pass]=channelTexture(raw,edge,pass);
        decodedBytes+=raw.byteLength;
        if(worker)workerArrays++;
      }
    } catch(error) {failed=true;throw error;}
    finally {worker?.terminate();sheet?.dispose();}
  };
  const results=await Promise.allSettled(Array.from({length:limit},(_,n)=>lane(n)));
  for(const result of results)if(result.status==='rejected') {
    for(const t of Object.values(maps))t.dispose();
    throw result.reason;
  }
  recordBitmaps(ctx,kind,edge,wire,decodedBytes,workerArrays);
  return maps;
}
