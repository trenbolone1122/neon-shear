import {Cache,REVISION} from 'three/webgpu';

type Library={js:{key:string;wrapper:string};wasm:{key:string;binary:ArrayBuffer}};
type Startup={promise:Promise<void>;local:boolean};
type Client={init():Promise<void>};
const handoffs=new WeakMap<object,Library>();
const library=/^file:https?:\/\/[^/]+\/(?:[^?#]*\/)?basis_transcoder(?:-[a-zA-Z0-9_-]+)?\.(js|wasm)$/;

/**
 * The Kiln GLB reader and the actor reader deliberately own independent
 * KTX2 worker pools and LoadingManagers. Their DOFs, worker counts and
 * lifetimes are unrelated. Only the *immutable decoder program* is shared.
 *
 * In r187 FileLoader calls Cache.add on HTTP success, even with the cache
 * switched off. Listen only while the GLBs are loading; never enable the
 * global texture cache, retain a blob URL or intercept a model payload.
 * Publish both parts only after the foreground actually decoded. A failed
 * or incomplete first load cannot poison another renderer's attempts.
 */
export async function rememberBasis<T>(owner:object,load:()=>Promise<T>):Promise<T> {
  if(REVISION!=='187')return load();
  const add=Cache.add;
  let js:Library['js']|undefined,wasm:Library['wasm']|undefined;
  function remember(this:typeof Cache,key:string,value:unknown) {
    add.call(this,key,value);
    if(typeof key!=='string'||key.length>4096)return;
    const type=library.exec(key)?.[1];
    if(type==='js'&&typeof value==='string'&&value.length>1024)js={key,wrapper:value};
    if(type==='wasm'&&value instanceof ArrayBuffer&&value.byteLength>8) {
      const header=new DataView(value,0,8);
      if(header.getUint32(0,true)===0x6d736100&&header.getUint32(4,true)===1)
        wasm={key,binary:value.slice(0)};
    }
  }
  Cache.add=remember;
  try {
    const result=await load();
    if(js&&wasm)handoffs.set(owner,{js,wasm});
    return result;
  } finally {
    if(Cache.add===remember)Cache.add=add;
  }
}

/**
 * r187 performs both cache lookups synchronously inside init(), then
 * fulfils them through the normal asynchronous FileLoader callbacks.
 * Restore the getter BEFORE yielding. Match the full key, including
 * origin, base path and the compiled digest. Different versions, custom
 * URLs and every other consumer follow the ordinary network path.
 *
 * No network watchdog is armed when BOTH keys were resolved locally.
 * Only one attempt may use the handoff; all retries use a fresh loader.
 */
export function beginBasis(owner:object,client:Client):Startup {
  const item=handoffs.get(owner);
  if(!item)return {promise:client.init(),local:false};
  handoffs.delete(owner);
  const get=Cache.get;
  let js=false,wasm=false;
  function recall(this:typeof Cache,key:string) {
    if(key===item!.js.key){js=true;return item!.js.wrapper;}
    if(key===item!.wasm.key){wasm=true;return item!.wasm.binary.slice(0);}
    return get.call(this,key);
  }
  Cache.get=recall;
  try {
    const promise=client.init();
    return {promise,local:js&&wasm};
  } finally {
    if(Cache.get===recall)Cache.get=get;
  }
}
