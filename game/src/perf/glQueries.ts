import {now,round,type Pass,type Sample} from './marks';

/** Diagnostic only. EXT_disjoint_timer_query_webgl2 measures elapsed
 * GPU clock time for an interval in the GL command stream, including a
 * possible starvation gap. It does not measure CPU execution or swap.
 * Do not infer ALU utilization from elapsed time. Unlike a timestamp
 * pair, two TIME_ELAPSED queries can never be open concurrently. */
interface GLTimer {
  TIME_ELAPSED_EXT:number;
  GPU_DISJOINT_EXT:number;
}
type Span={pass:Pass;query:WebGLQuery};
export interface GLClock {
  readonly valid:boolean;
  begin(pass:Pass):void;
  finish(pass:Pass):void;
  resolve(frames:Sample[]):Promise<void>;
  dispose():void;
}
export function glQueries(gl:WebGL2RenderingContext|undefined):GLClock|undefined {
  const ext=gl?.getExtension('EXT_disjoint_timer_query_webgl2') as GLTimer|null;
  if(!gl||!ext)return;
  const elapsed=ext.TIME_ELAPSED_EXT,disjoint=ext.GPU_DISJOINT_EXT;
  const frames:Pass[]=[],spans:Span[]=[];
  const started=now();
  let open=false,closed=false,valid=false;
  // Drain a prior diagnostic's disjoint indicator, before scheduling
  // any timed work. If another profiler owns this target, don't nest.
  gl.getParameter(disjoint);
  if(gl.getQuery(elapsed,gl.CURRENT_QUERY))return;

  function suspend() {
    if(!open)return;
    gl!.endQuery(elapsed);
    open=false;
  }
  function resume(pass:Pass) {
    const query=gl!.createQuery();
    if(!query)throw Error('WebGL timer allocation failed');
    spans.push({pass,query});
    gl!.beginQuery(elapsed,query);
    open=true;
  }
  const clock:GLClock={
    get valid(){return valid;},
    begin(pass) {
      if(closed)throw Error('Starting query after diagnostic teardown');
      // A shader graph may invoke a nested mirror or shadow pass.
      // Split, never overlap, then resume the interrupted parent.
      suspend();
      frames.push(pass);
      resume(pass);
    },
    finish(pass) {
      if(closed||frames.at(-1)!==pass)throw Error('WebGL query stack mismatch');
      suspend();
      frames.pop();
      const previous=frames.at(-1);
      if(previous)resume(previous);
    },
    async resolve(samples) {
      if(open||frames.length)throw Error('Unclosed WebGL timer interval');
      if(!spans.length||closed)return;
      // No gl.finish, readPixels, getError, result polling, fences,
      // callback allocations or query reuse in any measured interval.
      const deadline=now()+12000;
      const last=spans[spans.length-1].query;
      gl!.flush();
      while(!gl!.getQueryParameter(last,gl!.QUERY_RESULT_AVAILABLE)) {
        if(gl!.isContextLost()||now()>deadline)return;
        await new Promise<void>(resolve=>setTimeout(resolve,4));
      }
      if(gl!.getParameter(disjoint)||gl!.isContextLost())return;
      const totals=new Map<Pass,number>();
      for(const {pass,query} of spans) {
        if(!gl!.getQueryParameter(query,gl!.QUERY_RESULT_AVAILABLE))return;
        const ns=Number(gl!.getQueryParameter(query,gl!.QUERY_RESULT));
        if(!Number.isFinite(ns)||ns<0||ns>1e6*(now()-started))return;
        totals.set(pass,(totals.get(pass)??0)+ns);
      }
      if(gl!.getParameter(disjoint)||gl!.isContextLost())return;
      // An interrupted or incomplete tape is not partially successful.
      // All intervals must account independently for the renderer work.
      const sums=samples.map(frame=>{
        const ns=frame.passes.reduce((sum,p)=>sum+(totals.get(p)??NaN),0);
        const draws=frame.passes.reduce((sum,p)=>sum+p.draws,0);
        const tris=frame.passes.reduce((sum,p)=>sum+p.tris,0);
        if(draws!==frame.calls||tris!==frame.tris)
          throw Error('GL pass counts disagree at '+frame.id+': '+[draws,frame.calls,tris,frame.tris]);
        return ns;
      });
      if(sums.some(ns=>!Number.isFinite(ns)||ns<=0))return;
      for(const [pass,ns] of totals)pass.ms=round(ns/1e6);
      for(let i=0;i<samples.length;i++)samples[i].gpuMs=round(sums[i]/1e6);
      // There are no GL fence timestamps in this test. Do not synthesize
      // either a leading idle gap or a first-to-last span from the sum.
      valid=true;
    },
    dispose() {
      if(closed)return;
      closed=true;
      suspend();
      for(const span of spans)gl!.deleteQuery(span.query);
      frames.length=spans.length=0;
    }
  };
  return clock;
}
