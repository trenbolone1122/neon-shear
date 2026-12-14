import {REVISION} from 'three/webgpu';
import {UploadPackets} from './uploadPackets';

// r187 WebGPU upload pages. One immutable byte range per uniform
// binding, one CPU mirror of each backing page. The normal WebGPU binding
// layout and the shader address space are unchanged. Each uniform has a
// separate aligned size/offset; shader indexing cannot see the next slice.
type Uniform={
  byteLength:number;
  buffer:Float32Array|Uint32Array|Int32Array;
  updateRanges:{start:number;count:number}[];
  isUniformBuffer:boolean;
};
type UniformNative={size:number;usage:number;destroy():void};
type BufferQueue={
  writeBuffer(target:UniformNative,offset:number,source:Uint32Array,start:number,length:number):void;
  submit(list:unknown):unknown;
};
type EntryView={binding:number;resource:{buffer?:UniformNative;offset?:number;size?:number}};
type BindingSet={bindings:Uniform[]};
export type GpuDriver={
  isWebGPUBackend:boolean;
  get:(obj:object)=>{buffer?:UniformNative};
  delete:(obj:object)=>unknown;
  createUniformBuffer:(binding:Uniform)=>void;
  destroyUniformBuffer:(binding:Uniform)=>void;
  updateBinding:(binding:Uniform)=>void;
  dispose:()=>void;
  bindingUtils:{createBindGroup:(group:BindingSet,layout:unknown)=>unknown};
  device:{
    createBindGroup:(desc:{entries:EntryView[]})=>unknown;
    createBuffer:(options:{size:number;usage:number;label:string})=>UniformNative;
    limits:{maxBufferSize:number;minUniformBufferOffsetAlignment:number;maxUniformBufferBindingSize:number};
    queue:BufferQueue;
  };
};
const uniformBytes=65536;
const blockSize=1024;
const copyDstUniform=8|64;
class UniformPage {
  readonly memory=new Uint32Array(uniformBytes/4);
  readonly changed=new Uint8Array(uniformBytes/blockSize);
  readonly gpu:UniformNative;
  cursor=0;
  dirty=false;
  references=0;
  released=false;
  constructor(driver:GpuDriver) {
    this.gpu=driver.device.createBuffer({size:uniformBytes,usage:copyDstUniform,label:'Neon / aligned uniforms'});
  }
  tag(first:number,last:number) {
    for(let i=(first*4)>>10,end=((last-1)*4)>>10;i<=end;i++)this.changed[i]=1;
    this.dirty=true;
  }
  commit(queue:Pick<BufferQueue,'writeBuffer'>,stats:{writes:number;bytes:number}) {
    let start=-1,last=0;
    for(let i=0;i<=this.changed.length;i++) {
      if(i<this.changed.length&&this.changed[i]) {
        this.changed[i]=0;
        if(start<0)start=i;
        last=i+1;
      } else if(start>=0&&(i-last>=3||i===this.changed.length)) {
        const bytes=(last-start)*blockSize,offset=start*blockSize;
        queue.writeBuffer(this.gpu,offset,this.memory,offset/4,bytes/4);
        stats.writes++;
        stats.bytes+=bytes;
        start=-1;
      }
    }
    this.dirty=false;
  }
}
class UniformSlice {
  private last?:Uniform['buffer'];
  private words!:Uint32Array;
  constructor(readonly page:UniformPage,readonly offset:number,readonly size:number) {page.references++;}
  store(binding:Uniform,stats:{input:number;bytesChanged:number}) {
    const data=binding.buffer;
    if(this.last!==data) {
      if(!ArrayBuffer.isView(data)||data.BYTES_PER_ELEMENT!==4||
         data.byteLength>this.size||data.byteOffset%4)throw Error('Uniform layout changed');
      this.words=new Uint32Array(data.buffer,data.byteOffset,data.length);
      this.last=data;
    }
    const src=this.words,dst=this.page.memory,base=this.offset>>>2;
    const intervals=binding.updateRanges,n=intervals.length;
    for(let k=0;k<(n||1);k++){
      const first=n?intervals[k].start:0,end=n?first+intervals[k].count:src.length;
      if(first<0||end>src.length)throw Error('Uniform range overflow');
      let i=first,j=end;
      while(i<j&&dst[base+i]===src[i])i++;
      if(i===j)continue;
      while(j>i&&dst[base+j-1]===src[j-1])j--;
      if(j-i>=48)dst.set(src.subarray(i,j),base+i);
      else for(let p=i;p<j;p++)dst[base+p]=src[p];
      this.page.tag(base+i,base+j);
      stats.bytesChanged+=(j-i)*4;
    }
    stats.input+=Math.max(n,1);
  }
}
// Bindings outlive any particular district. Installation/disposal follow
// the driver, just like Three's ordinary ownership of uniform buffers.
type PageStats={calls:number;input:number;writes:number;bytes:number;bytesChanged:number;created:number;released:number;sets:number};
const installedPages=new WeakMap<GpuDriver,{stats:PageStats;packets?:UploadPackets['stats']}>();
export function uniformPages(driver:GpuDriver) {
  const current=installedPages.get(driver);
  if(current)return current;
  const {device,bindingUtils}=driver,queue=device?.queue;
  if(REVISION!=='187'||!driver.isWebGPUBackend||!queue||
     typeof bindingUtils?.createBindGroup!=='function'||!device.limits||
     device.limits.maxBufferSize<uniformBytes||
     typeof driver.createUniformBuffer!=='function'||typeof driver.destroyUniformBuffer!=='function'||
     typeof driver.updateBinding!=='function'||typeof driver.dispose!=='function'||
     typeof device.createBindGroup!=='function'||typeof queue.submit!=='function')return;
  const alignment=Math.max(256,device.limits.minUniformBufferOffsetAlignment);
  if(!Number.isInteger(alignment)||alignment>uniformBytes||uniformBytes%alignment)return;
  const previous={
    allocate:driver.createUniformBuffer,release:driver.destroyUniformBuffer,write:driver.updateBinding,
    group:bindingUtils.createBindGroup,bind:device.createBindGroup,submit:queue.submit,dispose:driver.dispose
  };
  const records=new WeakMap<Uniform,UniformSlice>();
  const all=new Set<UniformPage>(),live:UniformPage[]=[];
  const small:UniformPage[]=[];
  const stats={calls:0,input:0,writes:0,bytes:0,bytesChanged:0,created:0,released:0,sets:0};
  const packets=UploadPackets.install(driver);
  let bindingSet:BindingSet|undefined;
  function createUniformBuffer(this:GpuDriver,u:Uniform){
    const size=u.byteLength;
    if(this.get(u).buffer!==undefined||!u.isUniformBuffer||!Number.isInteger(size)||size<=0||
       size%4||size>Math.min(16384,device.limits.maxUniformBufferBindingSize)||
       !ArrayBuffer.isView(u.buffer)||u.buffer.BYTES_PER_ELEMENT!==4)
      return previous.allocate.call(this,u);
    const span=Math.ceil(size/alignment)*alignment;
    const cluster=span<=512?0:span<=2048?1:2;
    let page=small[cluster];
    if(!page||page.released||page.cursor+span>uniformBytes) {
      page=new UniformPage(driver);
      small[cluster]=page;
      all.add(page);
      stats.created++;
    }
    const slice=new UniformSlice(page,page.cursor,size);
    page.cursor+=span;
    records.set(u,slice);
    this.get(u).buffer=page.gpu;
  }
  function destroyUniformBuffer(this:GpuDriver,u:Uniform) {
    const slice=records.get(u);
    if(!slice)return previous.release.call(this,u);
    records.delete(u);
    this.delete(u);
    if(--slice.page.references===0){
      all.delete(slice.page);
      slice.page.gpu.destroy();
      slice.page.released=true;
      stats.released++;
    }
  }
  function createGroup(this:GpuDriver['bindingUtils'],group:BindingSet,layout:unknown){
    const parent=bindingSet;
    bindingSet=group;
    try{return previous.group.call(this,group,layout);}
    finally{bindingSet=parent;}
  }
  function nativeBind(this:GpuDriver['device'],desc:{entries:EntryView[]}) {
    const group=bindingSet;
    if(group) {
      for(const entry of desc.entries) {
        const u=group.bindings[entry.binding];
        if(!u?.isUniformBuffer)continue;
        const slice=records.get(u);
        if(!slice)continue;
        if(entry.resource.buffer!==slice.page.gpu||entry.resource.offset||entry.resource.size!==undefined)
          throw Error('Changed uniform binding ABI');
        // The r187 descriptor entries are new dictionaries on every call.
        // A reused descriptor container is reset immediately afterwards.
        entry.resource.offset=slice.offset;
        entry.resource.size=slice.size;
      }
      stats.sets++;
    }
    return previous.bind.call(this,desc);
  }
  function write(this:GpuDriver,u:Uniform){
    const slice=records.get(u);
    if(!slice)return previous.write.call(this,u);
    const wasDirty=slice.page.dirty;
    slice.store(u,stats);
    if(!wasDirty&&slice.page.dirty)live.push(slice.page);
  }
  function submit(this:BufferQueue,list:unknown) {
    for(let i=0;i<live.length;i++)if(!live[i].released)live[i].commit(packets??this,stats);
    live.length=0;
    stats.calls++;
    return packets?packets.submit(list,previous.submit):previous.submit.call(this,list);
  }
  function dispose(this:GpuDriver) {
    try {previous.dispose.call(this);}
    finally {
      packets?.dispose();
      for(const page of all)page.gpu.destroy();
      all.clear();live.length=0;installedPages.delete(this);
      if(device.createBindGroup===nativeBind)device.createBindGroup=previous.bind;
      if(queue.submit===submit)queue.submit=previous.submit;
      if(bindingUtils.createBindGroup===createGroup)bindingUtils.createBindGroup=previous.group;
      if(driver.createUniformBuffer===createUniformBuffer)driver.createUniformBuffer=previous.allocate;
      if(driver.destroyUniformBuffer===destroyUniformBuffer)driver.destroyUniformBuffer=previous.release;
      if(driver.updateBinding===write)driver.updateBinding=previous.write;
      if(driver.dispose===dispose)driver.dispose=previous.dispose;
    }
  }
  // Driver-local only. Nothing on a WebGPU prototype or a second
  // renderer is patched. A nested submit is an ordered visibility cut:
  // snapshot precisely the bytes present at that instant, not later.
  driver.createUniformBuffer=createUniformBuffer;
  driver.destroyUniformBuffer=destroyUniformBuffer;
  bindingUtils.createBindGroup=createGroup;
  device.createBindGroup=nativeBind;
  driver.updateBinding=write;
  queue.submit=submit;
  driver.dispose=dispose;
  const result={stats,packets:packets?.stats};
  installedPages.set(driver,result);
  return result;
}
