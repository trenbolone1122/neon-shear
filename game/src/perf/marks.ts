/**
 * The flight recorder is compiled only by pipeline/perf/vite.config.mjs.
 * Both clean and loaded flights use the exact production order of modules.
 * Counters that overlap (e.g. dispatch time inside a fixed tick) are marked
 * independently rather than subtracted to infer an unmeasured CPU component.
 */
export type AnyRecord=Record<string,any>;
export type Counters=Record<string,number>;
export type Undo=()=>void;
export const now=()=>performance.now(); // kiln-allow: wall-clock profiling only
export const round=(v:number)=>Math.round(v*1000)/1000;
export function patch(instance:any,method:string,wrap:(prior:Function)=>Function,restore:Undo[]) {
  const prior=instance?.[method];
  if (typeof prior!=='function') return;
  const own=Object.hasOwn(instance,method);
  instance[method]=wrap(prior);
  restore.push(()=>{if (own) instance[method]=prior;else delete instance[method];});
}
export function undoAll(restore:Undo[]) {
  while (restore.length) restore.pop()!();
}
export function count(record:Counters,key:string,n=1) {
  record[key]=(record[key]||0)+n;
}
export interface Pass {
  stage:string; target:string; w:number; h:number;
  draws:number; records?:number; tris:number; ticks:number; ms:number; idleBeforeMs?:number;
}
export interface Sample {
  base:number; id:number; tick:number; section:string; ticks:number;
  stamp:number; start:number; end:number; cpuMs:number; renderMs:number;
  calls:number; tris:number; passes:Pass[]; cold:Counters;
  amounts:Counters; events:string[]; cpu:Counters; heap:number; memory:number;
  submit:number; pending:number; ready:number; active:number;
  gpuMs:number; gpuSpanMs:number; gpuIdleMs:number;
  mode:string; x:number; y:number; z:number; speed:number; clip:string;
}
export function fresh(base:number,id:number,tick:number,section:string,stamp:number,start:number):Sample {
  return {
    base,id,tick,section,ticks:0,stamp,start,end:0,cpuMs:0,renderMs:0,
    calls:0,tris:0,passes:[],cold:{},amounts:{},events:[],cpu:{},heap:0,memory:0,
    submit:0,pending:0,ready:0,active:0,gpuMs:0,gpuSpanMs:0,gpuIdleMs:0,
    mode:'',x:0,y:0,z:0,speed:0,clip:''
  };
}
