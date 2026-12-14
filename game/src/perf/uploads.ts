import {REVISION,type BufferAttribute,type BufferGeometry,type WebGPURenderer} from 'three/webgpu';
import {elapsedMs} from './elapsed';

const MiB=1024*1024;
/** Small portions of work resumed by the game's own accepted frame, not
 * a second RAF. A hidden document naturally pauses GPU uploads too. A
 * delayed network completion is not a licence to consume missed frames'
 * time all at once. One FIFO handles simultaneous geometry producers. */
export class UploadWindow {
  private stopped=false;
  private started=-Infinity;
  private used=0;
  private ms=1.15;
  private allowance=2*MiB;
  private readonly queue:{n:number;grant:()=>void;reject:(e:Error)=>void}[]=[];
  total=0;
  waits=0;
  grants=0;
  private fits(n:number):boolean {
    return this.used+n<=this.allowance&&elapsedMs()-this.started<this.ms;
  }
  private spend(n:number):void {
    this.used+=n;
    this.total+=n;
    this.grants++;
  }
  readonly slice=(n:number):void|Promise<void>=>{
    if(!Number.isInteger(n)||n<0||n>MiB)throw Error('A streaming slice exceeds the page budget');
    if(this.stopped)throw Error('Stream cancelled');
    if(!this.queue.length&&this.fits(n)) {
      this.spend(n);
      return;
    }
    this.waits++;
    return new Promise<void>((grant,reject)=>this.queue.push({n,grant,reject}));
  };
  /** Resume after game submission. Promise continuations run after the
   * synchronous engine stack, not inside module iteration or a render
   * pass. Never consume outstanding debt if there is no queued work. */
  end(paused:boolean):void {
    if(this.stopped)return;
    this.started=elapsedMs();
    this.allowance=paused?6*MiB:2*MiB;
    this.ms=paused?2.25:1.15;
    this.used=0;
    while(this.queue.length&&this.fits(this.queue[0].n)) {
      const {n,grant}=this.queue.shift()!;
      this.spend(n);grant();
    }
  }
  dispose():void {
    this.stopped=true;
    for(const {reject} of this.queue.splice(0))reject(Error('Stream cancelled'));
  }
}

// Three r187's WebGPU attribute constructor copies the entire source into
// one mapped range. For a 2.8M triangle chassis that synchronous copy can
// exceed one frame. Prepare the same COPY_SRC|COPY_DST|VERTEX/INDEX native
// buffer asynchronously. Its final handoff still uses Attributes.update,
// so generation, usage, dispose listeners and Info are managed by Three.
// This small adapter is version-guarded and never patches a prototype.
type AttributeOwner={buffer?:NativeBuffer};
type NativeBuffer={destroy():void};
type Device={
  createBuffer(options:{label:string;usage:number;size:number}):NativeBuffer;
  limits:{maxBufferSize:number};
  queue:{
    writeBuffer(target:NativeBuffer,offset:number,source:Uint8Array):void;
    onSubmittedWorkDone():Promise<void>;
  };
};
interface Internals {
  _attributes:{update(attr:BufferAttribute,type:1|2):void};
  backend:{isWebGPUBackend?:boolean;device:Device;get(attr:BufferAttribute):AttributeOwner};
}
const COPY_SRC=4,COPY_DST=8,INDEX=16,VERTEX=32;
/** A pre-uploaded geometry has never been through the renderer's
 * Geometries.update(), so its geometry.dispose() has no ownership of
 * these attributes yet. Only use for an unpublished independent shell,
 * not for a renderable or L3's shared vertex set in isolation. */
export function discardStaged(...geometries:BufferGeometry[]):void {
  const attrs=new Set<BufferAttribute>();
  for(const g of geometries) {
    if(g.index)attrs.add(g.index);
    for(const attr of Object.values(g.attributes))if('isBufferAttribute' in attr)attrs.add(attr);
  }
  for(const attr of attrs)attr.dispose();
}
export function canStage(renderer:WebGPURenderer):boolean {
  const driver=renderer as unknown as Internals;
  const backend=driver?.backend;
  return REVISION==='187'&&backend?.isWebGPUBackend===true&&
    typeof backend.get==='function'&&typeof driver._attributes?.update==='function'&&
    typeof backend.device?.createBuffer==='function'&&
    typeof backend.device?.queue?.onSubmittedWorkDone==='function';
}

/** Only the decoded WARDEN28 typed arrays qualify. Three would modify
 * unnormalised narrow integers, padded storage and interleaved inputs.
 * Fall back at boot if the external API is different; never publish an
 * attribute whose layout would change at first bind. */
function accepts(a:BufferAttribute,index:boolean):boolean {
  if(!a.isBufferAttribute||!a.array.byteLength||a.array.byteLength%4!==0||
      a.array.byteOffset%4!==0||a.count*a.itemSize!==a.array.length)return false;
  if(index)return a.itemSize===1&&!a.normalized&&a.array instanceof Uint32Array;
  if(!a.normalized)return a.itemSize===3&&a.array instanceof Float32Array;
  return a.itemSize===4&&(a.array instanceof Uint8Array||a.array instanceof Int16Array)||
    a.itemSize===2&&a.array instanceof Int16Array;
}
export async function stageGeometry(renderer:WebGPURenderer,g:BufferGeometry,
  budget:UploadWindow,label:string):Promise<number> {
  if(!canStage(renderer))throw Error('WebGPU streaming path was not selected at startup');
  const {_attributes,backend}=renderer as unknown as Internals;
  const {device}=backend;
  type Pending={attr:BufferAttribute;owner:AttributeOwner;buffer:NativeBuffer;index:boolean};
  const pending:Pending[]=[];
  const unique=new Set<BufferAttribute>();
  if(!g.index)throw Error('Missing chassis index');
  unique.add(g.index);
  for(const attr of Object.values(g.attributes)) {
    if(!('isBufferAttribute' in attr))throw Error('Unexpected interleaved shell');
    unique.add(attr);
  }
  let bytes=0;
  try {
    for(const attr of unique) {
      const index=attr===g.index;
      const size=attr.array.byteLength;
      if(!accepts(attr,index)||size>device.limits.maxBufferSize)
        throw Error('Unexpected streamed vertex format '+label);
      const owner=backend.get(attr);
      if(owner.buffer)continue; // L3 aliases the complete L2 vertex set.
      const reserve=budget.slice(0);
      if(reserve)await reserve;
      const buffer=device.createBuffer({
        label:label+' / '+(index?'index':attr.name||'vertex'),
        size,usage:(index?INDEX:VERTEX)|COPY_DST|COPY_SRC,
      });
      pending.push({attr,owner,buffer,index});
      const source=new Uint8Array(attr.array.buffer,attr.array.byteOffset,size);
      const step=512*1024;
      for(let offset=0;offset<size;offset+=step) {
        const end=Math.min(offset+step,size);
        const pause=budget.slice(end-offset);
        if(pause)await pause;
        device.queue.writeBuffer(buffer,offset,source.subarray(offset,end));
        bytes+=end-offset;
      }
    }
    if(pending.length) {
      await device.queue.onSubmittedWorkDone();
      const pause=budget.slice(0);
      if(pause)await pause;
    }
    // There are no awaits in the atomic publication. A render object
    // can only see the original complete set or the new complete set.
    for(const {owner} of pending)if(owner.buffer)throw Error('Duplicate buffer handoff');
    for(const {attr,owner,buffer,index} of pending) {
      owner.buffer=buffer;
      _attributes.update(attr,index?2:1);
      if(owner.buffer!==buffer)throw Error('Unexpected attribute reallocation');
    }
    return bytes;
  } catch(e) {
    for(const {attr,owner,buffer} of pending) {
      if(owner.buffer===buffer)attr.dispose();
      else buffer.destroy();
    }
    throw e;
  }
}
