/** The Kiln manifest remains an ordinary list of content-hashed physical
 * parts. After the normal join and network-length checks, the optional
 * game-owned envelope restores the logical payload. HTTP Content-Encoding
 * is unrelated: the browser handles that before the application receives
 * any bytes. Do not depend on the preview host compressing a .pN file.
 *
 * Layout, little endian:
 *  0..3   'NSP1'
 *  4..7   compressed payload bytes, excluding this header
 *  8..11  exact restored length
 * 12..15  codec 1 = RFC 1952 gzip
 * 16..47  SHA-256 of the restored file
 * 48..    complete independent gzip member
 */
import {contentDigest} from './contentDigest';
const header=48;
const maxBytes=192*1024*1024;
export function managedPayload(url:string):boolean {
  return /^(?:\.\/)?assets\/(?:enemies|viewmodel)\/[a-z0-9_.-]+\.(?:bin|json|glb|hdr)(?:[?#].*)?$/i.test(url);
}
export function isEnvelope(bytes:Uint8Array):boolean {
  return bytes.length>=4&&bytes[0]===78&&bytes[1]===83&&bytes[2]===80&&bytes[3]===49;
}
export function packetBytes(bytes:Uint8Array):number {
  if(!isEnvelope(bytes)||bytes.length<header+18)throw Error('Invalid packed resource');
  const file=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength);
  const length=file.getUint32(8,true);
  if(file.getUint32(4,true)!==bytes.byteLength-header||file.getUint32(12,true)!==1||
    !length||length>maxBytes||bytes.byteLength>=length||
    bytes[header]!==31||bytes[header+1]!==139||bytes[header+2]!==8||
    file.getUint32(bytes.byteLength-4,true)!==length)
    throw Error('Packed resource length or codec mismatch');
  return length;
}
export async function restorePayload(input:Uint8Array<ArrayBuffer>):Promise<Uint8Array<ArrayBuffer>> {
  if(!isEnvelope(input))return input;
  const length=packetBytes(input);
  if(typeof DecompressionStream==='undefined')
    throw Error('Packed game data requires browser decompression');
  // Do not trust a gzip member's declared length. Stream into the one
  // bounded allocation, reject extra data and verify all bits before any
  // GLB parser, motion sampler or collision solver receives the result.
  const result=new Uint8Array(length);
  const parts=new Blob([input.subarray(header)]).stream()
    .pipeThrough(new DecompressionStream('gzip')).getReader();
  let cursor=0;
  try {
    for(;;) {
      const {value,done}=await parts.read();
      if(done)break;
      if(!value||cursor+value.length>length)throw Error('Packed game data exceeds its declared size');
      result.set(value,cursor);
      cursor+=value.length;
    }
  } catch(error) {
    await parts.cancel().catch(()=>{});
    throw error;
  } finally {parts.releaseLock();}
  if(cursor!==length)throw Error('Packed game data ended early');
  const digest=await contentDigest(result);
  for(let i=0;i<digest.length;i++)if(digest[i]!==input[16+i])
    throw Error('Packed game data failed SHA-256 verification');
  return result;
}
