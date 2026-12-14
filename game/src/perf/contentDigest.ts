/**
 * SHA-256 for immutable *assets*. A sandboxed document can be a secure
 * context even though its inline, opaque-origin workers are not. Their
 * Web Crypto digest front end can be missing. Use equivalent, bounded
 * verification in that worker, rather than disabling verification or
 * returning a large decoded view to the compositor to hash again.
 *
 * No dependency on URL resolution, importScripts, external libraries,
 * network access, extra contexts, or WebAssembly. This function does
 * not allocate a padded second copy of the file. Per job: a 64-word
 * schedule, a single 128-byte tail, the state and the final 32 bytes.
 */
const roundConstants=new Int32Array([
  0x428a2f98,0x71374491,0xb5c0fbcf,0xe9b5dba5,0x3956c25b,0x59f111f1,0x923f82a4,0xab1c5ed5,
  0xd807aa98,0x12835b01,0x243185be,0x550c7dc3,0x72be5d74,0x80deb1fe,0x9bdc06a7,0xc19bf174,
  0xe49b69c1,0xefbe4786,0x0fc19dc6,0x240ca1cc,0x2de92c6f,0x4a7484aa,0x5cb0a9dc,0x76f988da,
  0x983e5152,0xa831c66d,0xb00327c8,0xbf597fc7,0xc6e00bf3,0xd5a79147,0x06ca6351,0x14292967,
  0x27b70a85,0x2e1b2138,0x4d2c6dfc,0x53380d13,0x650a7354,0x766a0abb,0x81c2c92e,0x92722c85,
  0xa2bfe8a1,0xa81a664b,0xc24b8b70,0xc76c51a3,0xd192e819,0xd6990624,0xf40e3585,0x106aa070,
  0x19a4c116,0x1e376c08,0x2748774c,0x34b0bcb5,0x391c0cb3,0x4ed8aa4a,0x5b9cca4f,0x682e6ff3,
  0x748f82ee,0x78a5636f,0x84c87814,0x8cc70208,0x90befffa,0xa4506ceb,0xbef9a3f7,0xc67178f2,
]);
const rotate=(x:number,n:number)=>(x>>>n)|(x<<(32-n));

function compressBlock(src:DataView,offset:number,w:Int32Array,state:Int32Array):void {
  for(let k=0;k<16;k++)w[k]=src.getInt32(offset+k*4,false);
  for(let k=16;k<64;k++) {
    const x=w[k-15],y=w[k-2];
    const s0=rotate(x,7)^rotate(x,18)^(x>>>3);
    const s1=rotate(y,17)^rotate(y,19)^(y>>>10);
    w[k]=(w[k-16]+s0+w[k-7]+s1)|0;
  }
  let a=state[0],b=state[1],c=state[2],d=state[3];
  let e=state[4],f=state[5],g=state[6],h=state[7];
  for(let k=0;k<64;k++) {
    const s0=rotate(a,2)^rotate(a,13)^rotate(a,22);
    const s1=rotate(e,6)^rotate(e,11)^rotate(e,25);
    const ch=g^(e&(f^g));
    const maj=(a&b)|(c&(a^b));
    const t1=(h+s1+ch+roundConstants[k]+w[k])|0;
    const t2=(s0+maj)|0;
    h=g;g=f;f=e;e=(d+t1)|0;
    d=c;c=b;b=a;a=(t1+t2)|0;
  }
  state[0]+=a;state[1]+=b;state[2]+=c;state[3]+=d;
  state[4]+=e;state[5]+=f;state[6]+=g;state[7]+=h;
}

export function portableDigest(input:Uint8Array):Uint8Array<ArrayBuffer> {
  const state=new Int32Array([
    0x6a09e667,0xbb67ae85,0x3c6ef372,0xa54ff53a,
    0x510e527f,0x9b05688c,0x1f83d9ab,0x5be0cd19
  ]);
  const bytes=input.byteLength,remain=bytes%64,stop=bytes-remain;
  const view=new DataView(input.buffer,input.byteOffset,bytes);
  const schedule=new Int32Array(64);
  for(let i=0;i<stop;i+=64)compressBlock(view,i,schedule,state);
  const last=new Uint8Array(remain<56?64:128);
  last.set(input.subarray(stop));
  last[remain]=0x80;
  const tail=new DataView(last.buffer);
  tail.setUint32(last.length-8,Math.floor(bytes/0x20000000),false);
  tail.setUint32(last.length-4,(bytes*8)>>>0,false);
  compressBlock(tail,0,schedule,state);
  if(last.length===128)compressBlock(tail,64,schedule,state);
  const output=new Uint8Array(32),words=new DataView(output.buffer);
  for(let k=0;k<8;k++)words.setInt32(k*4,state[k],false);
  return output;
}
export async function contentDigest(input:Uint8Array<ArrayBuffer>):Promise<Uint8Array<ArrayBuffer>> {
  const subtle=globalThis.crypto?.subtle;
  if(typeof subtle?.digest==='function')return new Uint8Array(await subtle.digest('SHA-256',input));
  return portableDigest(input);
}
