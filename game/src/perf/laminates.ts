import {CompressedArrayTexture,LinearFilter,LinearMipmapLinearFilter,LoadingManager,NoColorSpace,
  RepeatWrapping,SRGBColorSpace,type WebGPURenderer} from 'three/webgpu';
import {KTX2Loader} from 'three/addons/loaders/KTX2Loader.js';
import type {Context,Laminates,Pass} from '../enemies/data';
import {basisBoot} from './basisBoot';
import {beginBasis} from './basisHandoff';

export type SurfaceSize=1024|2048|4096;
type Channel={pass:Pass;size:SurfaceSize;format:number;wire:number;bytes:number;layers:number;mips:number};
const audit=new WeakMap<Context,Channel[]>();
const bitmaps=new WeakMap<Context,{container:'PNG'|'WebP';width:SurfaceSize;layers:3;
  wire:number;decodedBytes:number;workerArrays:number}>();
const channels:readonly Pass[]=['base','normal','orm','wear'];
const root='assets/enemies/hero/';
export function recordBitmaps(ctx:Context,kind:'png'|'webp',width:SurfaceSize,
  wire:number,decodedBytes:number,workerArrays:number):void {
  bitmaps.set(ctx,{container:kind==='webp'?'WebP':'PNG',width,layers:3,wire,decodedBytes,workerArrays});
}
export function laminateStats(ctx:Context) {
  const data=audit.get(ctx);
  return data?{
    container:'KTX2',width:data[0]?.size,layers:data[0]?.layers,
    wire:data.reduce((n,r)=>n+r.wire,0),gpuBytes:data.reduce((n,r)=>n+r.bytes,0),
    channels:data.map(r=>({...r})),
  }:{...(bitmaps.get(ctx)??{container:'PNG'})};
}

/** The .ktx2 must be one pre-oriented, 3-layer, 2D, UASTC array with
 * every mip already present. Reject a substituted transfer function or
 * wrong channel before allocating any new decoder or GPU storage. */
export function validateArray(data:Uint8Array,size:SurfaceSize,pass:Pass):void {
  const view=new DataView(data.buffer,data.byteOffset,data.byteLength);
  if(data.byteLength<96)throw Error('Truncated surface header '+pass);
  const u32=(i:number)=>view.getUint32(i,true);
  const levels=Math.log2(size)+1;
  const offset=u32(48),length=u32(52);
  if(u32(0)!==0x58544bab||u32(4)!==0xbb303220||u32(8)!==0x0a1a0a0d||
      u32(12)!==0||u32(16)!==1||u32(20)!==size||u32(24)!==size||u32(28)!==0||
      u32(32)!==3||u32(36)!==1||u32(40)!==levels||u32(44)!==2||
      offset<80+levels*24||length<16||offset+length>data.byteLength||
      data[offset+12]!==166||data[offset+14]!== (pass==='base'?2:1))
    throw Error('Mismatched Warden surface '+pass);
  let stop=data.byteLength;
  for(let i=0;i<levels;i++) {
    const directory=80+i*24;
    const start=Number(view.getBigUint64(directory,true));
    const bytes=Number(view.getBigUint64(directory+8,true));
    const decompressed=Number(view.getBigUint64(directory+16,true));
    const dimension=size>>i;
    if(start<offset+length||bytes<1||start+bytes>stop||
        decompressed!==Math.ceil(dimension/4)**2*16*3)
      throw Error('Mismatched Warden mip '+pass+'/'+i);
    stop=start;
  }
}

function bind(map:CompressedArrayTexture,pass:Pass,size:SurfaceSize):number {
  const image=map.image;
  if(!map.isCompressedArrayTexture||image.width!==size||image.height!==size||
      image.depth!==3||map.flipY||map.generateMipmaps||map.premultiplyAlpha||
      map.mipmaps.length!==Math.log2(size)+1)throw Error('Invalid decoded surface '+pass);
  let bytes=0;
  for(let i=0;i<map.mipmaps.length;i++) {
    const mip=map.mipmaps[i],dim=size>>i;
    if(!mip.data.byteLength||mip.width!==dim||mip.height!==dim)
      throw Error('Invalid decoded mip '+pass+'/'+i);
    bytes+=mip.data.byteLength;
  }
  map.name='warden.'+pass;
  map.wrapS=map.wrapT=RepeatWrapping;
  map.magFilter=LinearFilter;
  map.minFilter=LinearMipmapLinearFilter;
  map.anisotropy=4;
  map.colorSpace=pass==='base'?SRGBColorSpace:NoColorSpace;
  map.needsUpdate=true;
  return bytes;
}

/** Kiln owns asset resolution and retries. Only the last step transfers
 * the private, assembled buffer to Three's built-in Basis worker. Reuse
 * the bundled hashed transcoder used by the first-person meshes. Keep
 * two channels in flight, not four independent 4k × 3 × mip allocations.
 * Failure does not leak a late texture or keep a transcoder worker alive. */
export async function compressedLaminates(ctx:Context,renderer:WebGPURenderer,
  size:SurfaceSize):Promise<Laminates> {
  const decoder=basisBoot(()=>new KTX2Loader(new LoadingManager())
    .setTranscoderPath('').setWorkerLimit(2).detectSupport(renderer),undefined,
    client=>beginBasis(renderer,client));
  const paths=channels.map(pass=>root+pass+'.'+size+'.ktx2');
  ctx.assets.expect(paths);
  const maps={} as Laminates;
  const rows:Channel[]=[];
  const channel=async(pass:Pass,index:number)=>{
    const data=await ctx.assets.bytes(paths[index]);
    validateArray(data,size,pass);
    // Lazy, shared initialization keeps download and renderer setup in
    // the old order and finishes any retry before a transfer can detach
    // an assembled mip chain. Invalid inputs never start a decoder.
    const loader=await decoder.acquire();
    const wire=data.byteLength;
    const buffer=data.buffer instanceof ArrayBuffer&&!data.byteOffset&&wire===data.buffer.byteLength
      ?data.buffer:data.slice().buffer;
    // The Three loader declares CompressedTexture in the public type,
    // but layerCount > 1 takes its CompressedArrayTexture constructor.
    // Guard its shape in bind() rather than relying on the cast alone.
    const map=await new Promise<CompressedArrayTexture>((accept,reject)=>{
      loader.parse(buffer,texture=>accept(texture as CompressedArrayTexture),reject);
    });
    maps[pass]=map;
    const bytes=bind(map,pass,size);
    rows.push({pass,size,bytes,wire,format:map.format,layers:map.image.depth,mips:map.mipmaps.length});
  };
  try {
    for(let start=0;start<channels.length;start+=2) {
      const pair=channels.slice(start,start+2);
      const results=await Promise.allSettled(pair.map((pass,i)=>channel(pass,start+i)));
      for(const job of results)if(job.status==='rejected')throw job.reason;
    }
    rows.sort((a,b)=>channels.indexOf(a.pass)-channels.indexOf(b.pass));
    audit.set(ctx,rows);
    return maps;
  } catch(error) {
    for(const map of Object.values(maps))map.dispose();
    throw error;
  } finally {decoder.dispose();}
}
