import {
  BufferGeometry,BufferAttribute,Sphere,Vector3,
} from 'three/webgpu';
import type {Blueprint,Chassis,Context,Islands} from '../enemies/data';
import type {MotionBank} from '../enemies/capture';
import type {DecodedShell,Master,Tier} from './chassisDecode';
import type {Request,Reply} from './chassisWorker';
import survey from './chassis-survey.json';
import WorkshopWorker from './chassisWorker?worker&inline';
import {elapsedMs} from './elapsed';

const root='assets/enemies/';
type KitIndex=Record<string,number>;
export type InitialShell={bytes:Uint8Array;far?:Uint8Array};
type Job={resolve:(result:DecodedShell)=>void;reject:(error:Error)=>void};
export function dimensions(spec:Blueprint) {
  const entry=survey[spec.role];
  if(!entry||entry.seed!==spec.seed||entry.wire.length!==spec.meshes.length||
      entry.hulls.length!==spec.joints.length*6||
      spec.meshes.some((m,i)=>m.bytes!==entry.wire[i]||m.name!==spec.role+'.'+i+'.glb'))
    throw Error('Warden survey does not match '+spec.role);
  return entry;
}
export async function firstShell(ctx:Context,spec:Blueprint):Promise<InitialShell> {
  const item=spec.meshes[2],entry=dimensions(spec);
  const far=root+spec.role+'.far.bin';
  ctx.assets.expect([{url:root+item.name,bytes:item.bytes},{url:far,bytes:entry.far}]);
  const [bytes,indices]=await Promise.all([ctx.assets.bytes(root+item.name),ctx.assets.bytes(far)]);
  return {bytes,far:indices};
}

/** Single-flight, bounded memory. Every submitted GLB has one consumer,
 * so transferring a bootstrap buffer cannot detach a shared loader view.
 * Late GLBs, including concatenating tagged chunks, stay in the worker. */
export class Workshop {
  private sequence=0;
  private dead=false;
  private readonly active=new Map<number,Job>();
  private worker?:Worker;
  private readonly base:string;
  bytes=0;
  milliseconds=0;
  constructor(ctx:Context,private readonly master:Master,private readonly bootOnly=false) {
    this.base=new URL(ctx.assets.resolve('./'),document.baseURI).href;
    if(!bootOnly)this.start();
  }
  private start():Worker {
    if(this.dead||this.bootOnly)throw Error('No live fabrication worker');
    const worker=this.worker=new WorkshopWorker({name:'Warden fabrication'});
    worker.onmessage=(event:MessageEvent<Reply>)=>{
      if(this.dead||worker!==this.worker)return;
      const result=event.data,job=this.active.get(result.sequence);
      if(!job)return;
      this.active.delete(result.sequence);
      if('error' in result)job.reject(Error(result.error));
      else {
        this.bytes+=result.wireBytes;
        this.milliseconds+=result.elapsed;
        job.resolve(result.shell);
      }
    };
    worker.onerror=e=>{
      e.preventDefault();
      if(worker===this.worker)this.interrupt('Warden worker unavailable');
    };
    worker.onmessageerror=()=>{
      if(worker===this.worker)this.interrupt('Corrupt shell transfer');
    };
    return worker;
  }
  async decode(spec:Blueprint,level:Tier,initial?:InitialShell):Promise<DecodedShell> {
    if(this.dead)throw Error('Fabrication already stopped');
    if(this.active.size)throw Error('Decoding another shell would exceed the working set');
    if(this.bootOnly) {
      // A restricted browser may disallow blob workers. This path can
      // decode L1 as the top combat tier without ever requesting an L0
      // file. The caller cannot enter it from a real-time upload job.
      if(!initial)throw Error('Synchronous shell decoding is boot-only');
      const begin=elapsedMs();
      const {decodeShell}=await import('./chassisDecode');
      const shell=await decodeShell(initial.bytes,spec,level,this.master,initial.far);
      this.bytes+=initial.bytes.byteLength+(initial.far?.byteLength??0);
      this.milliseconds+=elapsedMs()-begin;
      return shell;
    }
    const worker=this.worker??this.start();
    const sequence=++this.sequence;
    const request:Request={sequence,level,initial,spec,base:this.base,master:this.master};
    return new Promise<DecodedShell>((resolve,reject)=>{
      this.active.set(sequence,{resolve,reject});
      try {
        const transfer:Transferable[]=[];
        if(initial)for(const view of [initial.bytes,initial.far]) {
          if(!view)continue;
          if(!(view.buffer instanceof ArrayBuffer)||view.byteOffset||view.byteLength!==view.buffer.byteLength)
            throw Error('Initial shell requires independent byte arrays');
          transfer.push(view.buffer);
        }
        worker.postMessage(request,transfer);
      } catch(e) {
        this.active.delete(sequence);
        reject(e);
      }
    });
  }
  private interrupt(reason:string):void {
    this.worker?.terminate();
    this.worker=undefined;
    for(const job of this.active.values())job.reject(Error(reason));
    this.active.clear();
  }
  dispose():void {
    if(this.dead)return;
    this.dead=true;
    this.interrupt('Fabrication cancelled');
  }
}

/** All expensive transforms have already completed. These are wrappers
 * over transferred buffers, never copies or an extra quantization step. */
export function geometry(shell:DecodedShell):BufferGeometry {
  const geo=new BufferGeometry();
  geo.setIndex(new BufferAttribute(shell.indices,1));
  geo.setAttribute('position',new BufferAttribute(shell.position,3));
  const normal=new BufferAttribute(shell.normal,4,true);
  geo.setAttribute('_nrm',normal);
  geo.setAttribute('normal',normal);
  geo.setAttribute('_kit',new BufferAttribute(shell.kit,4,true));
  geo.setAttribute('_rim',new BufferAttribute(shell.rim,4,true));
  geo.setAttribute('_st',new BufferAttribute(shell.st,2,true));
  geo.boundingSphere=new Sphere(new Vector3(0,1,0),2.2);
  return geo;
}
export function distantGeometry(source:BufferGeometry,shell:DecodedShell):BufferGeometry {
  if(!shell.far||shell.level!==2)throw Error('Missing distant tier');
  const geo=new BufferGeometry();
  geo.setIndex(new BufferAttribute(shell.far,1));
  for(const [name,a] of Object.entries(source.attributes))geo.setAttribute(name,a);
  geo.boundingSphere=source.boundingSphere;
  return geo;
}

/** Four stable array slots and one stable identity from first sighting
 * until scene teardown. Accessing the survey before the readiness bit is
 * a programmer error; do not silently slice a fake or simplified mesh. */
export function awaitingMaster(spec:Blueprint,index:KitIndex,motion:MotionBank|undefined,
  low:BufferGeometry,far:BufferGeometry):Chassis {
  let survey:Islands|undefined;
  const geometry=[low,low,low,far];
  const masterHulls=new Float32Array(dimensions(spec).hulls);
  return {spec,index,motion,masterHulls,geometry,combatReady:false,readyMask:0b1100,
    get islands():Islands {
      if(!survey)throw Error('Premature section access '+spec.role);
      return survey;
    },
    set islands(v:Islands){survey=v;},
    dispose(){
      for(const g of new Set(geometry))g.dispose();
    },
  };
}
