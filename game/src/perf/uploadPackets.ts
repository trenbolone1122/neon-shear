import {REVISION} from 'three/webgpu';

// WebGPU queue.writeBuffer consumes its source *immediately*, even when
// the drawing encoder will be submitted later. Preserve that contract
// inside the renderer: take an owned byte snapshot at every update, and
// issue a packet of ordered copies BEFORE the first submitted encoder.
// Never patch GPUQueue.writeBuffer. Streaming, readbacks, compute and
// third-party writes retain the browser's exact native interface.
type Native={size:number;usage:number;destroy():void};
type Staging=Native&{
  mapAsync(mode:number):Promise<void>;
  getMappedRange():ArrayBuffer;
  unmap():void;
};
type Live={buffer:Staging;words?:Uint32Array;dead:boolean};
type Move={destination:Native;offset:number;start:number;length:number};
type Encoder={
  copyBufferToBuffer(src:Native,from:number,dest:Native,to:number,bytes:number):void;
  finish():unknown;
};
type Queue={
  writeBuffer(target:Native,offset:number,source:Uint32Array,start:number,count:number):void;
  submit(list:unknown):unknown;
};
type Words={array:Float32Array|Uint32Array|Int32Array;
  updateRanges:{start:number;count:number}[];clearUpdateRanges():void};
export type PacketDriver={
  isWebGPUBackend:boolean;
  device:{
    limits:{maxBufferSize:number};
    queue:Queue;
    createBuffer(desc:{label:string;size:number;usage:number;mappedAtCreation:boolean}):Staging;
    createCommandEncoder(desc:{label:string}):Encoder;
  };
  getBufferAttribute(a:object):Words;
  get(a:object):{buffer?:Native;_paddedItemSize?:number};
  updateAttribute(a:object):void;
  destroyAttribute(a:object):void;
};
const small=128*1024,large=4*1024*1024;
const writeMap=2;
const copySource=4;
const copyDestination=8;
const stagingOptions={label:'Neon / ordered transfer',usage:writeMap|copySource,mappedAtCreation:true};
const recorder={label:'Neon / pending uploads'};

export class UploadPackets {
  private readonly slots:Live[]=[];
  private readonly cache=new WeakMap<object,Uint32Array>();
  private readonly data=new Uint32Array(large/4);
  private readonly moves:Move[]=[];
  private used=0;
  private n=0;
  private readonly reset:()=>void;
  readonly stats={captured:0,bytes:0,packets:0,moved:0,ordinary:0,missed:0,failed:0};

  static install(driver:unknown):UploadPackets|undefined {
    const b=driver as PacketDriver;
    if(REVISION!=='187'||!b?.isWebGPUBackend||!b.device?.queue||
       typeof b.getBufferAttribute!=='function'||typeof b.updateAttribute!=='function'||
       typeof b.destroyAttribute!=='function'||typeof b.device.createCommandEncoder!=='function'||
       typeof b.device.createBuffer!=='function'||!(b.device.limits.maxBufferSize>=large))return;
    return new UploadPackets(b);
  }

  private constructor(private readonly backend:PacketDriver) {
    const {device}=backend;
    // No allocation on the first sprint, cut or reflection. The renderer
    // can submit an inner shadow pass while its parent is still encoding.
    // Small and large packets have separate pools; remapping is always
    // asynchronous. A full ring means ordinary writes, never a CPU wait.
    for(let i=0;i<16;i++) {
      const size=i<12?small:large;
      const buffer=device.createBuffer({...stagingOptions,size});
      this.slots.push({buffer,words:new Uint32Array(buffer.getMappedRange()),dead:false});
    }
    const previous=backend.updateAttribute,destroy=backend.destroyAttribute;
    const updateAttribute=(a:object)=>{
      const attr=backend.getBufferAttribute(a),state=backend.get(attr);
      if(state._paddedItemSize===undefined&&state.buffer&&this.attribute(attr,state.buffer))return;
      // Preserve Three's alignment, forced stride and vec3 padding paths.
      // This fallback can legally target a previously queued attribute.
      if(state.buffer)this.interlock(state.buffer);
      previous.call(backend,a);
    };
    const destroyAttribute=(a:object)=>{
      const buffer=backend.get(backend.getBufferAttribute(a)).buffer;
      if(buffer)this.interlock(buffer);
      destroy.call(backend,a);
    };
    backend.updateAttribute=updateAttribute;
    backend.destroyAttribute=destroyAttribute;
    this.reset=()=>{
      if(backend.updateAttribute===updateAttribute)backend.updateAttribute=previous;
      if(backend.destroyAttribute===destroyAttribute)backend.destroyAttribute=destroy;
    };
  }

  private interlock(target:Native):void {
    for(let i=0;i<this.n;i++)if(this.moves[i].destination===target){
      this.ordinary();
      break;
    }
  }

  private attribute(attr:Words,target:Native):boolean {
    const a=attr.array;
    if(!ArrayBuffer.isView(a)||a.BYTES_PER_ELEMENT!==4||!a.length||!(target.usage&copyDestination)||
       a.byteLength>target.size||!Array.isArray(attr.updateRanges))return false;
    const ranges=attr.updateRanges;
    let words=this.cache.get(a);
    if(!words||words.length!==a.length) {
      words=new Uint32Array(a.buffer,a.byteOffset,a.length);
      this.cache.set(a,words);
    }
    if(!ranges.length) {
      this.writeBuffer(target,0,words,0,words.length);
      return true;
    }
    for(let i=0;i<ranges.length;i++) {
      const {start,count}=ranges[i];
      if(!(Number.isInteger(start)&&Number.isInteger(count)&&start>=0&&count>0&&
           start+count<=words.length))return false;
    }
    for(let i=0;i<ranges.length;i++){
      const {start,count}=ranges[i];
      this.writeBuffer(target,start*4,words,start,count);
    }
    attr.clearUpdateRanges();
    return true;
  }

  /** The source is a word view, including for Float32 or Int32 attributes.
   * Arithmetic on its floats would corrupt NaN payloads and negative zero.
   * Do not retain an attribute array or a page's mutable CPU mirror. */
  writeBuffer(target:Native,offset:number,source:Uint32Array,start:number,length:number):void {
    if(this.used+length>this.data.length)this.ordinary();
    if(length>this.data.length) {
      this.backend.device.queue.writeBuffer(target,offset,source,start,length);
      this.stats.ordinary++;
      return;
    }
    const pos=this.used;
    if(length<32)for(let i=0;i<length;i++)this.data[pos+i]=source[start+i];
    else this.data.set(start===0&&length===source.length?source:source.subarray(start,start+length),pos);
    const previous=this.moves[this.n-1];
    if(previous&&previous.destination===target&&previous.offset+previous.length*4===offset) {
      previous.length+=length;
    } else {
      const move=this.moves[this.n]??={destination:target,offset,start:pos,length};
      move.destination=target;move.offset=offset;move.start=pos;move.length=length;
      this.n++;
    }
    this.used+=length;
    this.stats.captured++;
    this.stats.bytes+=length*4;
  }

  private ordinary() {
    const queue=this.backend.device.queue;
    for(let i=0;i<this.n;i++){
      const move=this.moves[i];
      queue.writeBuffer(move.destination,move.offset,this.data,move.start,move.length);
    }
    this.stats.ordinary+=this.n;
    this.used=this.n=0;
  }

  private retire(slot:Live):void {
    if(slot.dead)return;
    slot.dead=true;slot.words=undefined;slot.buffer.destroy();
  }

  private recycle(slot:Live) {
    // A lost device or a rejected remap only reduces this pool. Ordinary
    // writes remain available until Kiln replaces the entire device.
    const closed=()=>{
      if(!slot.dead){this.stats.failed++;this.retire(slot);}
    };
    try {
      slot.buffer.mapAsync(writeMap).then(()=>{
        if(!slot.dead)slot.words=new Uint32Array(slot.buffer.getMappedRange());
      }).catch(closed);
    }catch {closed();}
  }

  submit(list:unknown,send:Queue['submit']) {
    const {device}=this.backend,queue=device.queue;
    if(this.n<2||!Array.isArray(list)) {
      if(this.n)this.ordinary();
      return send.call(queue,list);
    }
    let slot:Live|undefined;
    const requested=this.used<=small/4?small:large;
    for(let i=0;i<this.slots.length;i++) {
      const row=this.slots[i];
      if(row.words&&row.buffer.size===requested){slot=row;break;}
    }
    if(!slot) {
      this.stats.missed++;
      this.ordinary();
      return send.call(queue,list);
    }
    const encoder=device.createCommandEncoder(recorder);
    slot.words!.set(this.data.subarray(0,this.used));
    slot.words=undefined;
    slot.buffer.unmap();
    for(let i=0;i<this.n;i++) {
      const {destination,offset,start,length}=this.moves[i];
      encoder.copyBufferToBuffer(slot.buffer,start*4,destination,offset,length*4);
    }
    const prefix=encoder.finish();
    this.stats.packets++;this.stats.moved+=this.n;
    this.used=this.n=0;
    // Do not mutate the caller's submitted list. One queue operation
    // establishes the copy-before-draw dependency, even for an empty
    // original list. The slot is unavailable until mapAsync resolves.
    try {return send.call(queue,[prefix,...list]);}
    finally {this.recycle(slot);}
  }
  dispose() {
    this.reset();
    for(const slot of this.slots)this.retire(slot);
    this.moves.length=this.slots.length=this.n=this.used=0;
  }
}
