import {MeshoptDecoder} from 'three/addons/libs/meshopt_decoder.module.js';
import {buildIslands} from './islands';
import type {Blueprint,Islands} from '../enemies/data';

/** Browser worker and offline validator share one WARDEN28 decoder. The
 * inspector deliberately retains the full reference GLTFLoader path;
 * this is a format-specific fast path, not a second general GLTF loader.
 * Everything returned here is data, suitable for transfer without copies. */
export type Tier=0|1|2;
export type Master=0|1;
export interface DecodedShell {
  readonly level:Tier;
  readonly position:Float32Array;
  readonly normal:Int16Array;
  readonly kit:Uint8Array;
  readonly rim:Uint8Array;
  readonly st:Int16Array;
  readonly indices:Uint32Array;
  readonly islands?:Islands;
  readonly far?:Uint32Array;
}
type Primitive={attributes:Record<string,number>;indices:number};
type CompressedView={mode:string;buffer:number;byteOffset:number;byteLength:number;
  byteStride:number;count:number;filter?:string};
interface Assembly {
  meshes:{primitives:Primitive[];extras:{level:number;spans:number[]}}[];
  accessors:{bufferView:number;componentType:number;count:number;type:string;normalized?:boolean;byteOffset?:number}[];
  bufferViews:{byteLength:number;extensions:{EXT_meshopt_compression:CompressedView}}[];
}
const semantics=['POSITION','NORMAL','_KIT','_RIM','_ST','index'];
const components=[5122,5122,5121,5121,5122,5125];
const strides=[8,8,4,4,4,4];
const types=['VEC3','VEC3','VEC4','VEC4','VEC2','SCALAR'];
const positive=(v:number)=>Number.isSafeInteger(v)&&v>0;
const validCount=(count:number,vertices:number)=>positive(count)&&count<=vertices;

function distant(bytes:Uint8Array,spec:Blueprint,vertices:number,source:number):Uint32Array {
  if(bytes.byteLength<16) throw Error('Truncated distant tier');
  const header=new DataView(bytes.buffer,bytes.byteOffset,16);
  const count=header.getUint32(8,true);
  if(header.getUint32(0)!==0x57334944||header.getUint32(4,true)!==vertices||
     header.getUint32(12,true)!==spec.seed||!count||count%3||count>=source)
    throw Error('Mismatched distant header '+spec.role);
  const result=new Uint32Array(count);
  MeshoptDecoder.decodeIndexBuffer(new Uint8Array(result.buffer),count,4,bytes.subarray(16));
  for(let i=0;i<count;i++) if(result[i]>=vertices)throw Error('Distant index exceeds vertex count');
  return result;
}

export async function decodeShell(bytes:Uint8Array,spec:Blueprint,level:Tier,
  master:Master,farBytes?:Uint8Array):Promise<DecodedShell> {
  const item=spec.meshes[level];
  if(spec.layout!=='WARDEN28'||!item||bytes.length!==item.bytes||bytes.length<28||
      !validCount(item.vertices,8_000_000)||!validCount(item.triangles,8_000_000))
    throw Error('Unexpected Warden shell '+spec.role+' / '+level);
  const data=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength);
  const u32=(i:number)=>data.getUint32(i,true);
  const jsonLength=u32(12),binary=28+jsonLength;
  if(u32(0)!==0x46546c67||u32(4)!==2||u32(8)!==bytes.length||u32(16)!==0x4e4f534a||
      !jsonLength||jsonLength>2_000_000||binary>bytes.length||u32(binary-4)!==0x004e4942||
      u32(binary-8)+binary!==bytes.length) throw Error('Invalid GLB header '+item.name);
  const file=JSON.parse(new TextDecoder().decode(bytes.subarray(20,20+jsonLength))) as Assembly;
  const mesh=file.meshes[0];
  if(file.meshes.length!==1||mesh.primitives.length!==1||mesh.extras.level!==level||
      file.accessors.length!==semantics.length||file.bufferViews.length!==semantics.length)
    throw Error('Expected one WARDEN28 primitive in '+item.name);
  const primitive=mesh.primitives[0];
  const spans=mesh.extras.spans;
  if(!Array.isArray(spans)||spans.length!==item.islands||
      spans.some(n=>!positive(n))||spans.reduce((a,b)=>a+b,0)!==item.triangles)
    throw Error('Invalid solid ranges in '+item.name);
  await MeshoptDecoder.ready;
  function channel(i:number):Uint8Array<ArrayBuffer> {
    const name=semantics[i],isIndex=i===5;
    const index=isIndex?primitive.indices:primitive.attributes[name];
    const accessor=file.accessors[index];
    const buffer=file.bufferViews[accessor.bufferView];
    const view=buffer.extensions.EXT_meshopt_compression;
    const count=isIndex?item.triangles*3:item.vertices;
    const stride=strides[i],size=count*stride;
    if(accessor.type!==types[i]||accessor.count!==count||accessor.componentType!==components[i]||
        !!accessor.normalized===isIndex||(accessor.byteOffset??0)!==0||!view||
        buffer.byteLength!==size||view.buffer!==0||view.mode!==(isIndex?'TRIANGLES':'ATTRIBUTES')||
        view.byteStride!==stride||view.count!==count||!Number.isSafeInteger(view.byteOffset)||
        view.byteOffset<0||!positive(view.byteLength)||binary+view.byteOffset+view.byteLength>bytes.length)
      throw Error('Mismatched WARDEN28 stream '+name+' in '+item.name);
    const begin=binary+view.byteOffset;
    const output=new Uint8Array(size);
    MeshoptDecoder.decodeGltfBuffer(output,count,stride,bytes.subarray(begin,begin+view.byteLength),
      view.mode,view.filter);
    return output;
  }
  // GLTF's normalized signed 16-bit position and normal. Preserve the
  // division before the scale and the rounding to Float32 on assignment;
  // precombining multipliers can change a cut endpoint by one ulp.
  const source=new Int16Array(channel(0).buffer),normal=new Int16Array(channel(1).buffer);
  const position=new Float32Array(item.vertices*3);
  for(let i=0,p=0;i<source.length;i+=4,p+=3) {
    position[p]=Math.max(-1,source[i]/32767)*1.25;
    position[p+1]=Math.max(-1,source[i+1]/32767)*1.25+1;
    position[p+2]=Math.max(-1,source[i+2]/32767)*1.25;
    normal[i]=Math.max(-32767,normal[i]);
    normal[i+1]=Math.max(-32767,normal[i+1]);
    normal[i+2]=Math.max(-32767,normal[i+2]);
    normal[i+3]=0;
  }
  const kit=channel(2),rim=channel(3),st=new Int16Array(channel(4).buffer);
  const indices=new Uint32Array(channel(5).buffer);
  for(let i=0;i<indices.length;i++)
    if(indices[i]>=item.vertices)throw Error('Invalid shell index '+item.name);
  for(let i=0;i<kit.length;i+=4)
    if(kit[i]>=spec.joints.length||kit[i+1]>=spec.materials.length)
      throw Error('Invalid palette or skeleton index '+item.name);
  const islands=level===master
    ?buildIslands(position,indices,kit,spans,spec.joints.length,spec.materials):undefined;
  const far=level===2&&farBytes?distant(farBytes,spec,item.vertices,indices.length):undefined;
  return {position,normal,kit,rim,st,indices,level,islands,far};
}

export function transfers(shell:DecodedShell):ArrayBuffer[] {
  const set=new Set<ArrayBuffer>();
  // The survey's position and index fields are exactly the geometry's
  // arrays. Transferring either twice is a DataCloneError.
  for(const value of [...Object.values(shell),...Object.values(shell.islands??{})])
    if(ArrayBuffer.isView(value)&&value.buffer instanceof ArrayBuffer)set.add(value.buffer);
  return [...set];
}
