import {describe,it,expect,vi} from 'vitest';
import {uniformPages,type GpuDriver} from '../../src/perf/uniformPages';

type Binding=Parameters<GpuDriver['createUniformBuffer']>[0];
type Native=ReturnType<GpuDriver['device']['createBuffer']>;
type Bind=Parameters<GpuDriver['device']['createBindGroup']>[0];

function control(alignment=256){
  const cache=new WeakMap<object,{buffer?:Native}>();
  const data=new Map<Native,Uint32Array>();
  const snapshots:number[][]=[];
  const writes:{offset:number;size:number}[]=[];
  const previous=vi.fn(),oldDispose=vi.fn();
  const driver:GpuDriver={
    isWebGPUBackend:true,
    get(object){
      let row=cache.get(object);
      if(!row){row={};cache.set(object,row);}
      return row;
    },
    delete:o=>cache.delete(o),
    createUniformBuffer:previous,destroyUniformBuffer:previous,updateBinding:previous,
    dispose:oldDispose,
    bindingUtils:{createBindGroup({bindings}){
      const desc:Bind={entries:bindings.map((u,binding)=>({binding,
        resource:{buffer:driver.get(u).buffer}}))};
      return driver.device.createBindGroup(desc);
    }},
    device:{
      limits:{maxUniformBufferBindingSize:65536,minUniformBufferOffsetAlignment:alignment,maxBufferSize:1<<24},
      createBuffer({size,usage}){
        const native={size,usage,destroy:vi.fn()};
        data.set(native,new Uint32Array(size/4));
        return native;
      },
      createBindGroup:desc=>desc.entries.map(e=>e.resource),
      queue:{
        writeBuffer(target,offset,source,start,size){
          data.get(target)!.set(source.subarray(start,start+size),offset/4);
          writes.push({offset,size});
        },
        submit(){
          const first=data.values().next().value!;
          snapshots.push([first[0],first[1],first[alignment/4]]);
        },
      },
    },
  };
  const make=(n=4)=>{
    const u:Binding={isUniformBuffer:true,buffer:new Uint32Array(n+4).subarray(4),
      byteLength:4*n,updateRanges:[]};
    driver.createUniformBuffer(u);
    return u;
  };
  return {driver,make,previous,oldDispose,writes,snapshots};
}

describe('Driver-local, aligned immutable uniform slices',()=>{
  it('aligns each offset, restricts the binding size, coalesces and compares by bit pattern',()=>{
    const {driver,make,writes,snapshots}=control();
    const installed=uniformPages(driver)!;
    expect(uniformPages(driver)).toBe(installed);
    const a=make(),b=make(9);
    const gpu=driver.get(a).buffer!;
    expect(driver.get(b).buffer).toBe(gpu);
    const bindings=driver.bindingUtils.createBindGroup({bindings:[a,b]},null);
    expect(bindings).toEqual([{buffer:gpu,offset:0,size:16},{buffer:gpu,offset:256,size:36}]);
    a.buffer.set([0x80000000,0x7fc00123]);b.buffer[0]=0x7fc03210;
    driver.updateBinding(a);driver.updateBinding(b);
    expect(writes).toEqual([]);
    driver.device.queue.submit([]);
    expect(writes.length).toBe(1);
    expect(snapshots[0]).toEqual([0x80000000,0x7fc00123,0x7fc03210]);
    driver.updateBinding(a);driver.updateBinding(b);
    driver.device.queue.submit([]);
    expect(writes.length).toBe(1);
    expect(installed.stats).toMatchObject({created:1,sets:1,input:4,writes:1,calls:2});
    driver.dispose();
  });
  it('respects source intervals, snapshots on update and flushes nested submit boundaries',()=>{
    const {driver,make,snapshots}=control(512);
    uniformPages(driver);
    const a=make(),b=make();
    a.buffer.set([7,8]);b.buffer[0]=10;
    driver.updateBinding(a);driver.updateBinding(b);
    a.buffer[0]=100;b.buffer[0]=101;
    driver.device.queue.submit([]);
    a.updateRanges.push({start:1,count:1});a.buffer[1]=11;
    driver.updateBinding(a);
    driver.device.queue.submit([]);
    a.updateRanges.length=0;
    a.buffer=new Uint32Array([12,13,14,15]);
    driver.updateBinding(a);driver.updateBinding(b);
    driver.device.queue.submit([]);
    expect(snapshots).toEqual([[7,8,10],[7,11,10],[12,13,101]]);
    driver.dispose();
  });
  it('waits for the last reference, never submits to a retired page, restores device methods',()=>{
    const {driver,make,writes,oldDispose}=control();
    const submit=driver.device.queue.submit,group=driver.device.createBindGroup;
    const installed=uniformPages(driver)!;
    const a=make(),b=make();
    const native=driver.get(a).buffer!;
    a.buffer[0]=122;
    driver.updateBinding(a);driver.destroyUniformBuffer(a);
    expect(native.destroy).not.toHaveBeenCalled();
    driver.destroyUniformBuffer(b);
    expect(native.destroy).toHaveBeenCalledTimes(1);
    driver.device.queue.submit([]);
    expect(writes).toEqual([]);
    const c=make();
    expect(driver.get(c).buffer).not.toBe(native);
    expect(installed.stats).toMatchObject({created:2,released:1});
    driver.dispose();
    expect(driver.device.queue.submit).toBe(submit);
    expect(driver.device.createBindGroup).toBe(group);
    expect(driver.dispose).toBe(oldDispose);
    expect(oldDispose).toHaveBeenCalledOnce();
    expect(native.destroy).toHaveBeenCalledOnce();
    expect(driver.get(c).buffer?.destroy).toHaveBeenCalledOnce();
  });
  it('leaves WebGL, unsupported alignment and large bindings on the stock path',()=>{
    const {driver,make,previous}=control(768);
    expect(uniformPages(driver)).toBeUndefined();
    driver.device.limits.minUniformBufferOffsetAlignment=256;
    driver.isWebGPUBackend=false;
    expect(uniformPages(driver)).toBeUndefined();
    driver.isWebGPUBackend=true;
    expect(uniformPages(driver)).toBeTruthy();
    const large=make(16385);
    driver.updateBinding(large);driver.destroyUniformBuffer(large);
    expect(previous).toHaveBeenCalledTimes(3);
    driver.dispose();
  });
});
