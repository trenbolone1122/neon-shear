import type {BufferGeometry,WebGPURenderer} from 'three/webgpu';
import {rootPath,validate,type Blueprint,type Chassis,type Context,type Foundry,type Role} from '../enemies/data';
import {loadMotion,released} from '../enemies/capture';
import {UploadWindow,canStage,stageGeometry,discardStaged} from './uploads';
import type {SectionBatch,SectionReservation} from './sectionBatch';
import type {Master,Tier} from './chassisDecode';
import {Workshop,firstShell,geometry,distantGeometry,awaitingMaster} from './workshop';
import {elapsedMs} from './elapsed';
import survey from './chassis-survey.json';

/** Start the entrance set while the world is still loading. The complete
 * ordered list is re-derived from actual spawns before GPU warm-up. */
const preview:readonly Role[]=['blade','gunner','shield'];
const loading=new WeakMap<Context,Promise<ChassisStream|undefined>>();
export function preferredMaster(_quality:unknown):Master {
  // A smaller texture budget is not permission to change the hero mesh.
  // Always reserve L0, including its contour projection, severing and
  // collision data. L1 and L2 are solely distance representations. The
  // offline L1 comparison remains reproducible through schedule(...,1).
  return 0;
}
export function schedule(roles:readonly Role[],front:readonly Role[],master:Master) {
  const entries:{role:Role;level:Tier}[]=[];
  // First silhouettes already exist at L2. Submit both close-combat
  // roles' L1 before spending bandwidth on either master. No late role
  // can delay the first trigger, even over a slow connection.
  const live=front.filter(r=>roles.includes(r));
  for(const role of live.slice(0,2))entries.push({role,level:1});
  if(!master)for(const role of live.slice(0,2))entries.push({role,level:0});
  for(const role of live.slice(2)){
    entries.push({role,level:1});
    if(!master)entries.push({role,level:0});
  }
  for(const role of roles)if(!live.includes(role))entries.push({role,level:2});
  for(const role of roles)if(!live.includes(role)){
    entries.push({role,level:1});
    if(!master)entries.push({role,level:0});
  }
  return entries;
}
function createStream(ctx:Context,renderer:WebGPURenderer):Promise<ChassisStream|undefined> {
  const master=preferredMaster(ctx.flags.quality);
  const forced=new URLSearchParams(location.search).get('streaming');
  // Inspection and capture require complete residency when the manual
  // clock starts. The ordinary UI always uses the background scheduler
  // where a bounded GPU upload path is available. A browser lacking it
  // waits at boot instead of stuttering on its first visible actor.
  const realtime=(!ctx.flags.manual||forced==='live')&&forced!=='resident';
  const progressive=realtime&&canStage(renderer);
  if(!progressive&&!master)return Promise.resolve(undefined);
  const start=async(realtime:boolean,bootOnly=false)=>{
    const stream=new ChassisStream(ctx,renderer,master,realtime,bootOnly);
    try {
      ctx.scope.add(()=>stream.dispose(),'sentry / transfer queue');
      await stream.preview(preview);
      return stream;
    } catch(error) {
      stream.dispose();
      throw error;
    }
  };
  return start(progressive).catch(error=>{
    // Blocked blob workers or changed manifests must not prevent boot.
    // The opt-in reduced master in the diagnostic harness still needs
    // its own restricted fallback. Production tiers use original L0.
    ctx.log.warn('sentry','Using resident '+(master?'L1':'L0')+' loader: '+String(error));
    return master?start(false,true):undefined;
  });
}

/** Start while the first-person set is in flight, not after the entire
 * district, physics, post and sound graph are complete. */
export function beginChassis(ctx:Context,renderer:WebGPURenderer) {
  let job=loading.get(ctx);
  if(!job) {
    job=createStream(ctx,renderer);
    // Prefetch runs before world init. Defer reporting a terminal boot
    // error to the normal awaited module init rather than surfacing an
    // unhandled rejection in the middle of first-person setup.
    void job.catch(()=>{});
    loading.set(ctx,job);
    ctx.scope.add(()=>loading.delete(ctx),'sentry / bootstrap handles');
  }
  return job;
}

type Readiness={role:Role;level:Tier;time:number;uploadBytes:number};
export class ChassisStream {
  private readonly first=new Map<Role,Chassis>();
  private readonly budget=new UploadWindow();
  private readonly worker:Workshop;
  private readonly history:Readiness[]=[];
  private pending:{role:Role;level:Tier}[]=[];
  private boot=0;
  private alive=true;
  private busy=false;
  private initialised=false;
  private error='';
  private retries=0;
  private retryAt=0;
  private foundry?:Foundry;
  private batch?:SectionBatch;
  warmRole?:(kit:Chassis,slice:(n:number)=>Promise<void>|void)=>Promise<void>;
  constructor(private readonly ctx:Context,private readonly renderer:WebGPURenderer,
    readonly master:Master,readonly progressive:boolean,bootOnly=false) {
    if(progressive&&bootOnly)throw Error('A live worker cannot use synchronous decoding');
    this.worker=new Workshop(ctx,master,bootOnly);
  }
  private async small(role:Role,initial:boolean) {
    const file=rootPath+role+'.json';
    this.ctx.assets.expect([file]);
    const spec=await this.ctx.assets.json<Blueprint>(file);
    const index=validate(spec,role);
    const [bank,payload]=await Promise.all([
      released.includes(role)?loadMotion(this.ctx,spec):undefined,
      initial?firstShell(this.ctx,spec):undefined,
    ]);
    return {spec,index,bank,payload};
  }
  private async skeleton(input:Awaited<ReturnType<ChassisStream['small']>>,initial:boolean) {
    const {spec,index,bank,payload}=input;
    const role=spec.role;
    const shell=await this.worker.decode(spec,2,payload);
    const low=geometry(shell),far=distantGeometry(low,shell);
    const kit=awaitingMaster(spec,index,bank,low,far);
    try {
      let uploadBytes=0;
      if(!initial) {
        uploadBytes=await this.upload(low,role,2);
        uploadBytes+=await this.upload(far,role,3);
      }
      this.history.push({role,level:2,time:elapsedMs(),uploadBytes});
      return kit;
    } catch(error) {
      if(!initial)discardStaged(low,far);
      kit.dispose();
      throw error;
    }
  }
  async preview(roles:readonly Role[]) {
    const incoming=await Promise.all(roles.filter(r=>!this.first.has(r)).map(r=>this.small(r,true)));
    for(const input of incoming) {
      const kit=await this.skeleton(input,true);
      if(!this.alive){kit.dispose();throw Error('Incomplete shell bootstrap');}
      this.first.set(input.spec.role,kit);
    }
  }
  plans(roles:readonly Role[]):SectionReservation[] {
    return roles.map(role=>({role,bytes:survey[role].reservations[this.master]}));
  }
  async install(foundry:Foundry,roles:readonly Role[],front:readonly Role[],batch?:SectionBatch) {
    // Give the real district warm-up one permanent four-tier renderer
    // per role. The three later L2s and far indices move earlier, but do
    // not transfer twice. Heavy L1/L0 geometry and contour surveys still
    // use the asynchronous, bounded queue in the same priority order.
    await this.preview(roles);
    this.foundry=foundry;
    this.batch=batch;
    for(const [role,kit] of this.first) {
      if(!roles.includes(role))kit.dispose();
      else if(front.includes(role))foundry.roster.set(role,kit);
      else continue;
      this.first.delete(role);
    }
    this.pending=schedule(roles,front,this.master);
    if(!this.progressive) {
      // Manual deterministic or WebGL2 on a memory-limited browser.
      // Count every file through Kiln and complete every tier before
      // hidden-geometry warm-up. No frame callbacks are required.
      while(this.pending.length) {
        const {role,level}=this.pending[0];
        await this.prepare(role,level);
        this.pending.shift();
      }
      this.worker.dispose();
    }
    this.initialised=true;
  }
  /** Render-only workbench: an L2 can create a material, address and
   * four render objects during loading without granting a spawn, live
   * animation, collision slot, field, or access through Foundry.get. */
  unadmitted():IterableIterator<Chassis> {
    return this.first.values();
  }
  private upload(g:BufferGeometry,role:Role,tier:number) {
    return stageGeometry(this.renderer,g,this.budget,'Warden / '+role+' L'+tier);
  }
  private async prepare(role:Role,level:Tier) {
    const foundry=this.foundry!;
    if(level===2) {
      // Publish the exact object already bound during hidden warm-up.
      // Do not replace palettes, materials, address or vertex buffers.
      if(!this.alive)return;
      const kit=this.first.get(role);
      if(!kit)throw Error('Missing primed shell: '+role);
      foundry.roster.set(role,kit);
      this.first.delete(role);
      return;
    }
    const kit=foundry.get(role),item=kit.spec.meshes[level];
    const payload=this.progressive?undefined:{bytes:await this.ctx.assets.bytes(rootPath+item.name)};
    const shell=await this.worker.decode(kit.spec,level,payload);
    if(!this.alive)return;
    const source=geometry(shell);
    const combat=level===this.master;
    let islands=shell.islands;
    try {
      // Fill immutable device bytes before attaching the native survey.
      // A failed device allocation therefore does not consume the role's
      // one-shot reservation. The new typed views alias the same values.
      const uploadBytes=this.progressive?await this.upload(source,role,level):0;
      if(combat) {
        if(!islands)throw Error('Incomplete section data '+role);
        const candidate:Chassis={spec:kit.spec,index:kit.index,motion:kit.motion,
          geometry:[source],islands,dispose:()=>{}};
        const warm=this.warmRole;
        const check=this.progressive&&warm?(shell:Chassis)=>warm(shell,this.budget.slice):undefined;
        if(this.batch) {
          await this.batch.attach(candidate,this.progressive?this.budget.slice:()=>{},check);
          islands=candidate.islands;
        } else if(check)await check(candidate);
      }
      if(!this.alive){
        if(this.progressive)discardStaged(source);
        source.dispose();
        return;
      }
      // Publish atomically. A pose may already exist on the L2 tier.
      // Keep the object, transform addresses, hulls and motion identity.
      kit.geometry[level]=source;
      if(combat&&islands) {
        kit.geometry[0]=source;
        kit.islands=islands;
        kit.combatReady=true;
      }
      kit.readyMask=(kit.readyMask??0)|(1<<level);
      this.history.push({role,level,time:elapsedMs(),uploadBytes});
    } catch(e) {
      if(this.progressive)discardStaged(source);
      source.dispose();
      throw e;
    }
  }
  /** Called from module.end, including a paused title or pause screen.
   * Never starts another fetch on a frame already waiting for a copy. */
  end(paused:boolean) {
    if(!this.alive||!this.initialised||!this.pending.length)return;
    this.budget.end(paused);
    if(this.busy)return;
    const t=elapsedMs();
    if(!this.boot)this.boot=t;
    if(t<this.retryAt)return;
    this.busy=true;
    const job=this.pending[0];
    void this.prepare(job.role,job.level).then(()=>{
      if(!this.alive)return;
      this.pending.shift();
      this.error='';
      this.retries=0;
      if(!this.pending.length)this.worker.dispose();
    }).catch(error=>{
      if(!this.alive)return;
      // Kiln retries individual chunks first. Keep already admitted
      // encounters playable during a longer interruption. Never make a
      // half-assembled arrival visible or targetable on the next tick.
      this.error=String(error);
      this.retryAt=elapsedMs()+Math.min(30000,1500*2**Math.min(5,this.retries++));
      this.ctx.log.warn('sentry','Postponing '+job.role+' L'+job.level+': '+this.error);
    }).finally(()=>{this.busy=false;});
  }
  status() {
    return {progressive:this.progressive,master:this.master,launched:this.boot,
      pending:this.pending.map(job=>({...job})),history:this.history.map(h=>({...h})),
      wire:this.worker.bytes,decodeAndFetchMs:this.worker.milliseconds,
      copied:this.budget.total,slices:this.budget.grants,waiting:this.budget.waits,
      retries:this.retries,error:this.error};
  }
  dispose() {
    if(!this.alive)return;
    this.alive=false;
    this.worker.dispose();
    this.budget.dispose();
    for(const kit of this.first.values())kit.dispose();
    this.first.clear();
  }
}
