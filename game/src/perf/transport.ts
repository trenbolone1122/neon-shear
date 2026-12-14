import {AssetError,type Assets} from 'kiln-engine';
import type {Packet,Answer} from './inflateWorker';
import {isEnvelope,managedPayload,packetBytes,restorePayload} from './payload';
import InflateWorker from './inflateWorker?worker&inline';

type Input=Uint8Array<ArrayBuffer>;
type Task={
  id:number;
  input:Input;
  resolve:(buffer:Input)=>void;
  reject:(reason:Error)=>void;
};
type Lane={thread:Worker;active?:Task};
type Receiver={assets:Assets;scope:{add:(call:()=>void,label:string)=>unknown}};
const installed=new WeakSet<Assets>();
const message=(e:unknown)=>e instanceof Error?e.message:'Invalid packed resource';

/** Two bounded, single-file lanes. No worker for ordinary uncompressed
 * builds. A lane is released as soon as it has no outstanding input, so
 * an idle title cannot hold on to multiple opaque decompressor buffers.
 * Initial chassis and foreground payloads use these lanes. The worker
 * already dedicated to an arriving chassis decodes its own transport.
 */
class TransferPool {
  private next=1;
  private readonly waiting:Task[]=[];
  private readonly lanes=new Set<Lane>();
  private readonly limit=typeof navigator!=='undefined'&&navigator.hardwareConcurrency>=6?2:1;
  private stopped=false;
  private blocked=false;
  unpack(input:Input):Promise<Input> {
    if(this.stopped)return Promise.reject(Error('Asset loading was cancelled'));
    if(!isEnvelope(input))return Promise.resolve(input);
    packetBytes(input);
    return new Promise<Input>((resolve,reject)=>{
      this.waiting.push({id:this.next++,input,resolve,reject});
      this.assign();
    });
  }
  private remove(lane:Lane,reason?:Error) {
    if(!this.lanes.delete(lane))return;
    lane.thread.terminate();
    if(reason)lane.active?.reject(reason);
    lane.active=undefined;
  }
  private start():Lane {
    const thread=new InflateWorker({name:'Unpack immutable game assets'});
    const lane:Lane={thread};
    const interrupt=(error:Error)=>{
      this.remove(lane,error);
      this.assign();
    };
    thread.onerror=e=>{
      e.preventDefault();
      this.blocked=true;
      interrupt(Error('Unavailable game asset worker'));
    };
    thread.onmessageerror=()=>interrupt(Error('Damaged consumer message'));
    thread.onmessage=({data:result}:MessageEvent<Answer>)=>{
      if(!this.lanes.has(lane))return;
      const job=lane.active;
      if(!job||job.id!==result.id) {
        interrupt(Error('Unexpected decompression completion'));
        return;
      }
      lane.active=undefined;
      if('error' in result)job.reject(Error(result.error));
      else job.resolve(result.data);
      if(!this.waiting.length)this.remove(lane);
      this.assign();
    };
    this.lanes.add(lane);return lane;
  }
  private assign():void {
    while(!this.stopped&&this.waiting.length) {
      let lane:Lane|undefined;
      for(const available of this.lanes)if(!available.active){lane=available;break;}
      if(!lane&&this.lanes.size>=this.limit)return;
      const task=this.waiting.shift()!;
      if(!lane&&!this.blocked) {
        try {lane=this.start();}
        catch {this.blocked=true;}
      }
      if(!lane) {
        // Only initial boot reaches this fallback. Runtime geometry on
        // browsers with no Worker support is never admitted progressively.
        void restorePayload(task.input).then(task.resolve,task.reject);
        continue;
      }
      lane.active=task;
      try {
        lane.thread.postMessage({id:task.id,data:task.input} satisfies Packet,[task.input.buffer]);
      } catch(error) {this.remove(lane,Error(message(error)));}
    }
  }
  dispose():void {
    this.stopped=true;
    const error=Error('Asset loading was cancelled');
    for(const lane of this.lanes)this.remove(lane,error);
    for(const task of this.waiting)task.reject(error);
    this.waiting.length=0;
  }
}

/** Wrap only the immutable game payload types our packer owns. Loader
 * retry/cache/base paths, asset completion counters and the public Kiln
 * API are unchanged. Multiple requests for the same URL share both the
 * fetch and the consumer. Unrelated URLs (including hashed Vite assets,
 * compressed textures and external URLs) pass through untouched. */
export function installTransport(ctx:Receiver):void {
  const bank=ctx.assets;
  if(installed.has(bank))return;
  installed.add(bank);
  const before={bytes:bank.bytes,json:bank.json,text:bank.text,objectUrl:bank.objectUrl,expect:bank.expect};
  const active=new Map<string,Promise<Uint8Array>>();
  const pool=new TransferPool();
  bank.bytes=url=>{
    if(!managedPayload(url))return before.bytes(url);
    let promise=active.get(url);
    if(!promise) {
      promise=before.bytes(url).then(async bytes=>{
        if(!isEnvelope(bytes))return bytes;
        const input=bytes.buffer instanceof ArrayBuffer&&!bytes.byteOffset&&bytes.byteLength===bytes.buffer.byteLength
          ?bytes as Input:bytes.slice();
        try {return await pool.unpack(input);}
        catch(error) {throw new AssetError(url,0,message(error));}
      }).finally(()=>active.delete(url));
      active.set(url,promise);
    }
    return promise;
  };
  bank.expect=list=>before.expect(list.map(entry=>{
    // Do not present a pre-packing size as actual network bytes. Let
    // Kiln fill it from the immutable compressed entry in chunks.json.
    if(typeof entry==='string'||!managedPayload(entry.url))return entry;
    return entry.url;
  }));
  bank.text=async url=>managedPayload(url)?new TextDecoder().decode(await bank.bytes(url)):before.text(url);
  bank.json=async<T>(url:string):Promise<T>=>{
    if(!managedPayload(url))return before.json<T>(url);
    const text=await bank.text(url);
    try {return JSON.parse(text) as T;}
    catch {
      const hint=text.trimStart().startsWith('<')?' (received HTML instead of game data)':'';
      throw new AssetError(url,0,'not valid JSON'+hint);
    }
  };
  bank.objectUrl=async(url,mime='application/octet-stream')=>{
    if(!managedPayload(url))return before.objectUrl(url,mime);
    const bytes=await bank.bytes(url);
    const body=bytes.buffer instanceof ArrayBuffer?bytes as Input:bytes.slice();
    return URL.createObjectURL(new Blob([body],{type:mime}));
  };
  ctx.scope.add(()=>{
    Object.assign(bank,before);
    installed.delete(bank);
    active.clear();
    pool.dispose();
  },'Release game transport');
}
