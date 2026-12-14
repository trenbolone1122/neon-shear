import {createAssets} from 'kiln-engine';
import {elapsedMs} from './elapsed';
import {restorePayload} from './payload';
import type {Blueprint} from '../enemies/data';
import {decodeShell,transfers,type DecodedShell,type Master,type Tier} from './chassisDecode';

export type Request={
  sequence:number;spec:Blueprint;level:Tier;master:Master;
  // First-playable L2 assets count in the boot UI; later joins, large
  // GLBs, normal packing, section hierarchy and corner validation must
  // not run on a presentation callback.
  initial?:{bytes:Uint8Array;far?:Uint8Array};base:string;
};
export type Reply={sequence:number;shell:DecodedShell;wireBytes:number;elapsed:number}|
  {sequence:number;error:string};
let bank:ReturnType<typeof createAssets>|undefined;
let activeBase='';
const thread=self as unknown as {postMessage(v:Reply,transfer?:Transferable[]):void;
  onmessage:(e:MessageEvent<Request>)=>void};

thread.onmessage=async({data})=>{
  const {sequence,level,spec,master,base,initial}=data;
  try {
    const start=elapsedMs();
    if(!bank||activeBase!==base) {
      // Use Kiln's normal part hashing, retry policy, content-length
      // checks and base resolver, including a sub-directory deployment.
      bank=createAssets({base,progressUnit:'part',concurrency:3});
      activeBase=base;
    }
    const root='assets/enemies/';
    // The initial buffers already passed the display thread's transport.
    // For later levels the worker owns both the transfer and the
    // authenticated inflate, and reports physical rather than padded bytes.
    let wireBytes=0;
    const fetchPart=async(name:string,provided?:Uint8Array):Promise<Uint8Array>=>{
      const bytes=provided??await bank!.bytes(root+name);
      wireBytes+=bytes.byteLength;
      if(provided)return provided;
      const data=bytes.buffer instanceof ArrayBuffer&&!bytes.byteOffset&&bytes.byteLength===bytes.buffer.byteLength
        ?bytes as Uint8Array<ArrayBuffer>:bytes.slice();
      return restorePayload(data);
    };
    const bytes=await fetchPart(spec.meshes[level].name,initial?.bytes);
    const far=level===2?await fetchPart(spec.role+'.far.bin',initial?.far):undefined;
    const shell=await decodeShell(bytes,spec,level,master,far);
    thread.postMessage({sequence,shell,wireBytes,
      elapsed:elapsedMs()-start},transfers(shell));
  } catch(e) {
    thread.postMessage({sequence,error:e instanceof Error?e.message:'Worker failed to prepare a Warden'});
  }
};
