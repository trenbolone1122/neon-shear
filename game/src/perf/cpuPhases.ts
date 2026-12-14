/**
 * Optional, diagnostic build only. Chromium CPU sample stacks are useful
 * for finding a leaf, but do not tell us whether a uniforms update or a
 * queue write belongs to a projector, a reflection, or the main picture.
 * Measure elapsed time at a small set of known boundaries. Never wrap the
 * recursive projector or per-joint/per-vertex operations.
 *
 * Run one frame in four under the full probe. Preserve its three neighbours
 * in the same capture for an instrumentation-cost check. Results from this
 * trial are NOT the acceptance FPS or the release performance baseline.
 * A separate ordinary trace must reproduce a claimed saving.
 */
import {DistrictMix} from '../audio/district';
import {Watch} from '../enemies/unit';
import {Joints} from '../enemies/joints';
import {Poses} from '../enemies/armour';
import {services} from '../shared/contracts';
import {patch,now,count,type Undo,type Sample,type AnyRecord} from './marks';

/** A single ordered clock avoids summing nested costs. Each `in` accounts
 * for the preceding bucket, then changes the active one. The matching
 * `out` charges only the child and restores the parent. In particular,
 * shadows often run *inside* nodes.before of a different camera. Subtract
 * their entire cost from the outer bucket. Timings include bookkeeping
 * overhead and descheduling; GPU execution uses independent queries.
 */
export class ExclusiveClock {
  private start=0;
  private top=-1;
  private readonly parents:string[]=[];
  constructor(private readonly timer:()=>number=now) {}
  get depth(){return this.top+1;}
  enter(f:Sample,label:string) {
    const t=this.timer();
    if(this.top>=0)count(f.cpu,this.parents[this.top],t-this.start);
    this.parents[++this.top]=label;
    this.start=t;
    count(f.amounts,label);
  }
  leave(f:Sample) {
    if(this.top<0)throw Error('CPU attribution underflow');
    const t=this.timer();
    count(f.cpu,this.parents[this.top--],t-this.start);
    this.start=t;
  }
}

export function observePhases(view:AnyRecord,get:()=>Sample|null,hooks:Undo[]) {
  const r=view.host.renderer,b=r.backend,d=r.drawingPipeline;
  const known=new Map<any,string>([[view.camera,'main'],[view.vm.camera,'foreground']]);
  const matrices=new WeakMap<object,Float64Array>();
  const frames=new WeakMap<object,number>();
  let slot=0;
  view.scene.traverse((o:AnyRecord)=>{
    if(o.isLight&&o.castShadow&&o.shadow)
      known.set(o.shadow.camera,o.isDirectionalLight?'sun':'work'+(++slot));
  });
  const label=(c:any)=>known.get(c)??(c?.name==='Wharf / tide mirror'?'mirror':'post');
  // Compare all coefficients, not a tolerance, rounded translations,
  // frame-id parity or light rank. An unchanged camera is NECESSARY, not
  // sufficient for static-layer reuse; deformation, alpha, blown panels
  // and active LOD transitions can require redraws with the same matrix.
  function observeShadow(f:Sample,c:any) {
    const name=known.get(c);
    if(!name||name==='main'||name==='foreground')return;
    let prior=matrices.get(c);
    let equal=!!prior&&frames.get(c)===f.id-1;
    if(!prior) {
      prior=new Float64Array(32);
      matrices.set(c,prior);
    }
    const view=c.matrixWorldInverse.elements,projection=c.projectionMatrix.elements;
    for(let i=0;i<16;i++) {
      if(prior[i]!==view[i]||prior[i+16]!==projection[i])equal=false;
      prior[i]=view[i];prior[i+16]=projection[i];
    }
    frames.set(c,f.id);
    count(f.amounts,'matrix.'+name);
    if(equal)count(f.amounts,'unchanged.'+name);
  }
  const clock=new ExclusiveClock();
  let stage='outside';
  const active=(f:Sample|null):f is Sample=>!!f&&((f.id-f.base)&3)===0;
  const installed=new WeakSet<object>();
  function wrap(subject:any,method:string,part:string,group?:string) {
    patch(subject,method,old=>function(this:any,...args:any[]){
      const f=get();
      if(!active(f))return old.apply(this,args);
      clock.enter(f,'ph.'+(group??stage)+'.'+part);
      try{return old.apply(this,args);}
      finally{clock.leave(f);}
    },hooks);
  }
  patch(r,'_renderScene',old=>function(this:any,...args:any[]) {
    const f=get();
    if(!active(f))return old.apply(this,args);
    f.amounts.phaseProbe=1;
    const parent=stage,priorDepth=clock.depth;
    stage=label(args[1]);
    clock.enter(f,'ph.'+stage+'.shell');
    try{return old.apply(this,args);}
    finally{
      stage=parent;
      clock.leave(f);
      if(priorDepth!==clock.depth)throw Error('CPU attribution unbalanced across render lists');
    }
  },hooks);
  // begin/finish bracket the recursive traversal. The inner sort on
  // merged pages and Three's final sort both use the same list instance.
  patch(d,'beginRenderList',old=>function(this:any,list:any){
    const f=get();
    if(active(f)){
      if(!installed.has(list)) {
        wrap(list,'sort','sort');
        installed.add(list);
      }
      clock.enter(f,'ph.'+stage+'.project');
    }
    return old.call(this,list);
  },hooks);
  wrap(d,'finishRenderList','combine');
  patch(d,'finishRenderList',old=>function(this:any,list:any) {
    const f=get();
    if(!active(f))return old.call(this,list);
    try{return old.call(this,list);}
    finally{clock.leave(f);}
  },hooks);
  wrap(view.scene,'updateMatrixWorld','sceneMatrices');
  wrap(view.vm.scene,'updateMatrixWorld','sceneMatrices');
  wrap(r,'_renderObjects','dispatch');
  wrap(r._objects,'get','lookup');
  for(const key of ['needsRefresh','updateBefore','updateForRender','updateAfter'])
    wrap(r._nodes,key,'nodes_'+key);
  wrap(r._geometries,'updateForRender','geometry');
  wrap(r._bindings,'updateForRender','bindings');
  wrap(r._bindings,'updateSharedForRender','shared');
  wrap(r._pipelines,'updateForRender','pipelines');
  for(const key of ['beginRender','finishRender','draw'])wrap(b,key,key);
  patch(b,'beginRender',old=>function(this:any,ctx:any) {
    const f=get();
    if(f)observeShadow(f,ctx.camera);
    return old.call(this,ctx);
  },hooks);
  if(b.device)for(const key of ['submit','writeTexture','writeBuffer'])
    wrap(b.device.queue,key,key);
  // Simulation work can also issue GPU writes. Nested children here are
  // exclusive, independent of the ordinary inclusive module counters.
  const fx=services.vfx as AnyRecord;
  for(const group of ['wash','spray','ambient','sakura','path','discharge']) {
    wrap(fx?.[group],'step',group,'effectsStep');
    wrap(fx?.[group],'render',group,'effectsDraw');
  }
  wrap(fx,'track','tracking','effectsStep');
  wrap(services.world,'sampleAmbient','ambient','simulation');
  wrap(view.scene.userData.rain,'update','rain','simulation');
  wrap(Watch.prototype,'poseAt','standby','simulation');
  wrap(Joints.prototype,'build','joints','simulation');
  wrap(Joints.prototype,'pose','palette','simulation');
  wrap(Poses.prototype,'upload','upload','simulation');
  wrap(DistrictMix.prototype,'fixed','audioFixed','simulation');
  wrap(DistrictMix.prototype,'late','audioLate','simulation');
}
