import * as T from 'three/webgpu';
import { services,type BladeSweep,type CutEvent,type CutResult,type EnemyApi,type EnemyView,
  type EnemySpawn,type Encounter,type PlayerApi,type Vec3,type WorldApi } from '../shared/contracts';
import { Contact } from '../combat/contact';
import { Fracture,MASSES } from '../combat/fracture';
import { pullPlane,Sections } from '../combat/section';
import { Impact } from '../combat/impact';
import { Flights,type Returns } from '../combat/flights';
import type { Effects } from '../vfx';
import { roleFor,roleNames,MAX_ACTIVE,type Context,type Foundry,type Stage,type Role,type Chassis } from './data';
import { cutSurface,Poses,Battalion,hasStorage } from './armour';
import { Fields } from './field';
import { Unit,Watch,type Company } from './unit';
import { Joints } from './joints';
import { DetailBlend,observeChange,MAX_APPROACH } from '../perf/continuity';
import { Appearance,residentDetail,wantedDetail } from './range';

const v=()=>new T.Vector3();
const nearby=36;
const outset=42;
const nudge=1.25;
const off=(low:number,high:number,x:number)=>x<low?low-x:x>high?x-high:0;
function distanceSq(p:Vec3,e:Encounter):number {
  const a=e.triggerMin,b=e.triggerMax;
  return off(a.x,b.x,p.x)**2+off(a.y,b.y,p.y)**2+off(a.z,b.z,p.z)**2;
}

/** The district can contain many more spawns than physical rigs. A
 * post, unlike an actor slot, keeps its identity, death and armour
 * state if an unfinished arena is left and revisited without dying. */
class Post {
  unit:Unit|null=null;
  dead=false;
  broken=false;
  allocations=0;
  entries=0;
  turns=0;
  strikes=0;
  losses=0;
  readonly role:Role;
  stance:Watch|null=null;
  readonly entry=new Appearance();
  readonly blend=new DetailBlend();
  readonly label:string;
  readonly center=v();
  lastTarget=-1;
  constructor(readonly seed:EnemySpawn,readonly arena:Plaza,readonly order:number,
      readonly address:number,foundry:Foundry,world:WorldApi) {
    this.role=roleFor(seed);
    this.label='warden/'+seed.id;
    const available=foundry.roster.get(this.role);
    if (available) this.mount(available,world,0,false);
  }
  mount(kit:Chassis,world:WorldApi,elapsed:number,fade:boolean):void {
    if (this.stance) throw Error('Post mounted twice: '+this.label);
    const watch=this.stance=new Watch(this.seed,this.arena.area,kit,world);
    // A remote post would have accrued exactly this much motion time
    // already. Sharing its deterministic phase also means streaming
    // order can never synchronise a whole street's idle cycles.
    if (elapsed>0) watch.remote(elapsed);
    if (fade) this.entry.arrive();
  }
  get armed():boolean {
    const kit=this.stance?.kit;
    return !!kit&&kit.combatReady!==false&&!!((kit.readyMask??15)&7)&&!this.entry.mixing;
  }
}
class Plaza {
  readonly posts:Post[]=[];
  done=false;
  started=false;
  near=Infinity;
  count=0;
  starts=0;
  ready=false;
  constructor(readonly area:Encounter) {}
  get id():number {return this.area.id;}
  refresh():void {
    // Streaming is append-only for the lifetime of this district.
    if (this.ready) return;
    for (const post of this.posts) if (!post.armed) return;
    this.ready=true;
  }
}

type Slice=(bytes:number)=>void|Promise<void>;

/** One non-presentable section workbench, created inside the same
 * immutable memory reservation as the other victims. This is NOT a
 * Unit. There is no body, collider, renderer, contact record, pose row,
 * event dispatcher, animation head, particle system or random stream.
 * No call can change the result of a concurrently running encounter.
 *
 * Enter the real cut path using a pulled waist plane and role-specific
 * bind transforms. Do not submit a slice through the middle of a Cutter
 * operation: the projected span sorter and WASM registers are shared by
 * all victims for synchronous spans. Between joints only this private
 * Sections instance carries partial results. */
class Rehearsal {
  private readonly cap=new Sections();
  private readonly rig=new Joints();
  private readonly origin=v();
  private readonly point=v();
  private readonly normal=v().set(.347,.868,.19).normalize();
  private readonly plane={x:0,y:0,z:0,w:0};
  private queue=Promise.resolve();
  private closed=false;
  private async run(kit:Chassis,slice?:Slice):Promise<void> {
    if(this.closed) return;
    const {rig,cap,point,normal,plane}=this;
    const {islands}=kit;
    rig.setup(kit,this.origin,Math.PI);
    rig.build();
    rig.point('waist',point,0,.177,.077);
    cap.clear();
    try {
      for(let j=0;j<rig.count;j++) {
        pullPlane(rig.origins[j].skin,point,normal,plane);
        const {pieces,range}=islands;
        const first=range[2*j],end=range[2*j+1];
        if(first===end) continue;
        if(slice) {
          // Charge the spatial survey plus one conservative index page
          // for the candidate strips. No second copy or GPU readback.
          const indices=pieces[end]-pieces[first];
          const wait=slice(Math.min(256*1024,4*indices+24*(end-first)));
          if(wait) await wait;
        }
        if(this.closed) return;
        if(kit.islands!==islands) throw Error('Replaced section stream while warming '+kit.spec.role);
        cap.add(islands,j,plane,j,j+32);
      }
      if(cap.overflow||cap.openBands) throw Error('Invalid section preflight for '+kit.spec.role);
    } finally {
      // Do not touch any front buffer or force a 16 MiB zero pass.
      // Subsequent cuts append from index zero and use draw count zero.
      cap.clear();
    }
  }
  prepare(kit:Chassis,slice?:Slice):Promise<void> {
    // Role streams may complete out of order. Serialize work, not
    // transfer, without letting one cancellation poison later roles.
    const job=this.queue.then(()=>this.run(kit,slice));
    this.queue=job.catch(()=>{});
    return job;
  }
  dispose():void {
    this.closed=true;
    this.cap.dispose();
  }
}

/** Renderer separated from residency and rules so a headless simulation
 * and the real game exercise exactly the same damage and AI paths. */
export class Parade {
  private readonly primed:T.Mesh[]=[];
  readonly armies=new Map<Role,Battalion>();
  // A render reads the last *fixed* snapshot, not a mask another
  // asynchronous task may have published since that fixed step.
  private readonly masks=new Map<Role,number>();
  readonly frustum=new T.Frustum();
  readonly projection=new T.Matrix4();
  readonly hull=new T.Sphere();
  private readonly echo=new T.Sphere();
  private readonly casters:(T.DirectionalLight|T.SpotLight)[]=[];
  private readonly prior=v();
  private readonly velocity=v();
  private readonly offset=v();
  private lastTime=-1;
  readonly fields:Fields;
  readonly tiers=new Uint16Array(4);
  readonly camera:T.PerspectiveCamera;
  visible=0;shapes=0;triangles=0;draws=0;physical=0;
  sleeping=0;casting=0;reflected=0;mixing=0;changes=0;rehearsed=0;arriving=0;
  constructor(readonly scene:T.Scene,camera:T.PerspectiveCamera,readonly poses:Poses,
    readonly foundry:Foundry,readonly world:WorldApi,readonly quality:string) {
    this.camera=camera;
    this.sync();
    this.fields=new Fields(scene,poses.capacity+poses.parked);
    scene.traverse(o=>{
      if (o.castShadow && (o instanceof T.DirectionalLight || o instanceof T.SpotLight)) this.casters.push(o);
    });
  }
  /** Construct the real four render objects, palette and shadow and
   * mirror wrappers before the loader's hidden render. Neither the
   * role mask nor a visible Watch exists yet for a deferred role. */
  prewarm(kit:Chassis):void {
    const name=kit.spec.role,batch=this.armies.get(name);
    if (batch) {
      if (batch.kit!==kit) throw Error('Primed chassis identity changed: '+name);
      return;
    }
    if (kit.combatReady===false&&!kit.masterHulls) return;
    this.armies.set(name,new Battalion(kit,this.poses,this.foundry.surfaces,this.scene));
  }
  /** A role publishes its motion, bind table, bounds and at least one
   * near-safe tier as a single unit. Changing a streamed tier keeps the
   * same material, transform atlas, instance rows and culling hulls. */
  sync():void {
    for (const [name,kit] of this.foundry.roster) {
      const mask=kit.readyMask??((1<<kit.geometry.length)-1);
      if (this.masks.get(name)===mask) continue;
      if (!(mask&7)) continue;
      this.prewarm(kit);
      const batch=this.armies.get(name);
      if (!batch) continue;
      batch.sync();
      this.masks.set(name,mask);
    }
  }
  private prepareFrusta():void {
    const camera=this.camera;
    camera.updateMatrixWorld();
    this.frustum.setFromProjectionMatrix(
      this.projection.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse),
      camera.coordinateSystem,camera.reversedDepth);
    // Do not use last frame's shadow cameras. In particular, an abrupt
    // turn can move the clipped sun volume even if the eye is still.
    for (const sun of this.casters) {
      sun.updateWorldMatrix(true,false);
      sun.target.updateWorldMatrix(true,false);
      sun.shadow.updateMatrices(sun);
    }
  }
  private inPicture(hull:T.Sphere):boolean {
    if (this.frustum.intersectsSphere(hull)) {this.visible++;return true;}
    const height=this.scene.userData.mirrorElevation as number|undefined;
    if (height!==undefined&&height>-4000) {
      this.echo.copy(hull);
      this.echo.center.y=2*height-hull.center.y;
      if (this.frustum.intersectsSphere(this.echo)) {this.reflected++;return true;}
    }
    for (const sun of this.casters) {
      if (sun.shadow.getFrustum().intersectsSphere(hull)) {this.casting++;return true;}
    }
    return false;
  }
  /** All pipelines and buffers are presented once at load, including
   * currently hidden tiers and unused fracture faces. Blank skin rows
   * remain clipped until the first timed fixed/render pair. */
  prime(actors:readonly Unit[],posts:readonly Post[]):void {
    // A GPU warm draw is insufficient: on the first real contact the
    // optimiser otherwise sees a cold contour sorter and the OS must
    // commit pages for a multi-megabyte zero-filled cap. Exercise real
    // chassis, at least one of every role, without producing any event,
    // advancing the shared physics clock or touching an actor's state.
    const point=v(),normal=v(),tangent=v(),from=v().set(0,0,-1);
    const strike:CutEvent={attack:'priming',point,planeNormal:normal,edgeDir:tangent,from,swingId:0,speed:33};
    const roles=Array.from(this.armies.keys()).filter(role=>this.armies.get(role)!.kit.combatReady!==false);
    const seeds=roles.map(role=>posts.find(p=>p.role===role));
    for (const u of actors) {
      const {wreck}=u;
      const stand=seeds.length?seeds[u.slot%seeds.length]?.stance:null;
      if (stand&&stand.kit.combatReady!==false) {
        const {kit,joints}=stand;
        joints.build();
        joints.point('waist',point,0,.168+u.slot*.005,.077);
        normal.set(u.slot%2===0?.347:-.592,.868,.19).normalize();
        tangent.set(normal.y,-normal.x,0).normalize();
        if (kit.spec.size==='big' && u.slot>=seeds.length) wreck.unplate(kit,joints,strike,773);
        wreck.sever(kit,joints,strike,'waist',873+u.slot,false);
        wreck.present(joints.count,1,null,0);
        this.rehearsed++;
        wreck.reset();
        // Rehearsal data belongs neither to RAM nor to a screen grab.
        // Commit the full arrays once; the warm draw below creates the
        // corresponding device buffers through Three's real render path.
        wreck.sections.positions.fill(0);wreck.sections.details.fill(0);
        wreck.sections.point.clearUpdateRanges();wreck.sections.slice.clearUpdateRanges();
      }
      wreck.caps.visible=true;
      this.primed.push(wreck.caps);
      wreck.sections.geometry.setDrawRange(0,3);
    }
    this.fields.mesh.visible=true;
    this.fields.mesh.count=1;
    for (const army of this.armies.values()) {
      for (const g of army.groups) {g.mesh.visible=true;g.geometry.instanceCount=1;}
    }
  }
  draw(time:number,posts:readonly Post[],alpha:number):void {
    if (this.primed.length) {
      for (const cap of this.primed) cap.visible=false;
      this.primed.length=0;
    }
    this.fields.begin(time);
    for (const a of this.armies.values()) a.begin();
    this.visible=this.shapes=this.triangles=this.draws=this.physical=0;
    this.sleeping=this.casting=this.reflected=this.mixing=this.arriving=0;this.tiers.fill(0);
    this.prepareFrusta();
    const hull=this.hull,eye=this.camera.position;
    const dt=this.lastTime<0?0:Math.max(0,time-this.lastTime);
    const delta=this.offset.subVectors(eye,this.prior);
    const cut=this.lastTime<0||time<this.lastTime||delta.length()>Math.max(7,dt*MAX_APPROACH+3);
    if (cut) this.velocity.setScalar(0);
    else if (dt>0) this.velocity.lerp(delta.multiplyScalar(1/dt),1-Math.exp(-dt*57));
    this.prior.copy(eye);this.lastTime=time;
    for (const post of posts) {
      const {stance,unit:u,blend,entry}=post;
      if (!stance) continue;
      const {joints,height}=stance;
      const wreck=u?.wreck;
      if (wreck) wreck.caps.visible=false;
      const remains=wreck?.active??0;
      if (post.dead&&!remains) {
        // Recovery may mark an arena as cleared before its role is
        // delivered. Advance that hidden arrival clock too. Otherwise
        // the retained kit would never become usable on a later restart.
        if(entry.mixing)entry.render(dt);
        continue;
      }
      this.physical+=remains;
      hull.center.copy(joints.foot);hull.center.y+=height*.5;
      hull.radius=height*1.313+(wreck?.displacement??0);
      const displacement=this.offset.subVectors(hull.center,eye);
      const dist=displacement.length();
      const approach=(displacement.dot(this.velocity)-(u?displacement.dot(u.velocity):0))/Math.max(.01,dist);
      const batch=this.armies.get(post.role);
      if (!batch) continue;
      const allowed=remains || u?.mode==='stagger' || this.camera.fov<53?3:batch.groups.length;
      const target=wantedDetail(dist,joints.size,approach,post.lastTarget,this.quality,allowed);
      let desired=residentDetail(target,this.masks.get(post.role)!);
      if (desired<0) continue;
      if (entry.mixing) {
        if (post.lastTarget<0) {
          observeChange(post.label,'stream',0,1,hull.center,hull.radius,Appearance.seconds);
          // L3 is reserved for distance. Start at the always-safe L2
          // for the initial fade so a high-speed approach cannot carry
          // a low silhouette right through the near threshold.
          desired=residentDetail(Math.min(2,target),this.masks.get(post.role)!);
        } else desired=post.lastTarget;
        entry.render(dt);
        this.arriving++;
      }
      if (cut || post.lastTarget<0) blend.reset(desired);
      else {
        if (desired!==post.lastTarget) {
          observeChange(post.label,'lod',post.lastTarget,desired,hull.center,hull.radius,blend.seconds);
          this.changes++;
        }
        // Even outside all view volumes, keep advancing. On turning
        // around we see the right representation, not one stale frame
        // followed by a conspicuous second transition.
        blend.step(desired,dt,true);
      }
      post.lastTarget=desired;
      if (u) u.level=blend.dominant;
      if (!entry.weight||!this.inPicture(hull)) continue;
      if (!u) this.sleeping++;
      if (blend.active) this.mixing++;
      const light=this.world.sampleAmbient(hull.center);
      const weight=Math.min(.38,light.intensity*.214);
      const slot=u?.slot??post.address;
      if (!u) stance.poseAt(alpha,1/120);
      // sampleIdle already evaluated the exact fractional phase at
      // presentation time and set both snapshots to that same pose.
      // Do not round-trip every off-duty joint through an identity
      // quaternion slerp. A retiring watch is still in a real blend.
      joints.build(!u&&!stance.settle?1:alpha);
      joints.pose(slot,this.poses,u?.flash??stance.flash,light.color,weight,wreck?.broken??stance.removed);
      wreck?.present(joints.count,alpha,light.color,weight);
      batch.instance(slot,blend.primary,false,blend.primaryWeight*entry.weight);
      batch.instance(slot,blend.secondary,false,blend.secondaryWeight);
      if (wreck?.both) {
        batch.instance(slot,blend.primary,true,blend.primaryWeight);
        batch.instance(slot,blend.secondary,true,blend.secondaryWeight);
      }
      if (wreck?.caps.visible) {
        this.triangles+=wreck.sections.triangles*2;
        this.draws++;
      }
      if (!post.dead && !post.broken && post.role==='shield') this.fields.add(joints,entry.weight);
      this.tiers[blend.dominant]++;
      this.shapes+=joints.count;
    }
    for (const a of this.armies.values()) {
      a.commit();this.draws+=a.draws;this.triangles+=a.triangles;
    }
    this.fields.commit();
    if (this.fields.count) {
      this.draws++;
      this.triangles+=this.fields.model.index!.count/3*this.fields.count;
    }
    if (this.draws) this.poses.upload();
  }
  dispose():void {
    for (const a of this.armies.values()) a.dispose();
    this.armies.clear();
    this.fields.dispose();
  }
}

export class Director implements EnemyApi,Company,Returns {
  readonly allies:Unit[]=[];
  readonly arenas:Plaza[]=[];
  private readonly posts:Post[]=[];
  private readonly postMap=new Map<number,Post>();
  private readonly views:EnemyView[]=[];
  private readonly contact=new Contact();
  private readonly poses:Poses;
  private readonly cap:T.MeshBasicNodeMaterial;
  private readonly glass=v();
  private readonly heading=v();
  private readonly looking=v();
  private readonly impact:Impact;
  private readonly blank:CutResult[]=[];
  private active:Plaza|null=null;
  private nextScan=0;
  private nextAttack=0;
  private lastPosition=v().setScalar(Infinity);
  private awake=0;
  private completed=0;
  private turns=0;
  private armour=0;
  private kills=0;
  private weak=0;
  private starts=0;
  private cuts=0;
  private checks=0;
  private resets=0;
  private highWater=0;
  private returned=0;
  private lastCut:CutResult|null=null;
  private lastCleared=-1;
  private finished=false;
  private fixedDt=1/120;
  private remainingPosts=0;
  private unready=0;
  private holding=-1;
  private heldTicks=0;
  private latestHold=0;
  private admissions=0;
  private mounted=0;
  private readonly waiting:Post[]=[];
  private readonly rehearsal:Rehearsal|null;
  private static readonly mountsPerStep=3;
  readonly flights:Flights;
  readonly display:Parade|null;
  time=0;
  /** No player is needed at boot. This also lets the roster inspection
   * modules share origin, scene and contacts without a dummy client. */
  constructor(readonly bus:Pick<Context,'events'>,readonly world:WorldApi,readonly fx:Effects,
    readonly foundry:Foundry,readonly stage:Pick<Stage,'scene'|'camera'>&Partial<Pick<Stage,'host'>>,quality='high',
    render=true,capacity=MAX_ACTIVE) {
    this.impact=new Impact(bus);
    this.poses=new Poses(capacity,world.enemySpawns.length,hasStorage(stage.host?.renderer));
    this.cap=cutSurface(this.poses);
    this.flights=new Flights({world,fx,bus,targets:this});
    this.display=render?new Parade(stage.scene,stage.camera,this.poses,foundry,world,quality):null;
    for (const e of world.encounters) this.arenas.push(new Plaza(e));
    for (const s of world.enemySpawns) {
      const arena=this.arenas.find(a=>a.id===s.encounter);
      if (!arena || this.postMap.has(s.id) || arena.posts.length>=capacity) {
        throw new Error('Invalid encounter or duplicate spawn: '+s.id);
      }
      const post=new Post(s,arena,arena.posts.length,capacity+this.posts.length,foundry,world);
      if (!post.stance) this.waiting.push(post);
      this.posts.push(post);
      arena.posts.push(post);arena.count++;
      this.postMap.set(s.id,post);
    }
    this.remainingPosts=this.waiting.length;
    for (const arena of this.arenas) {
      arena.refresh();
      if (!arena.ready) this.unready++;
    }
    for (let i=0;i<capacity;i++) {
      const wreck=new Fracture(i,world,this.poses,stage.scene,this.cap);
      this.allies.push(new Unit(i,this,wreck));
    }
    this.rehearsal=this.unready?new Rehearsal():null;
    this.display?.prime(this.allies,this.posts);
  }
  /** At startup the fully resident path already primed every role.
   * Deferred roles arrive here after section attachment but before the
   * owner publishes combatReady. Warming never grants admission. */
  warmRole(kit:Chassis,slice?:Slice):Promise<void> {
    return this.rehearsal?.prepare(kit,slice)??Promise.resolve();
  }
  /** No download, decompression, texture upload or promise is allowed
   * on the simulation path. Drain immutable role publications at fixed
   * boundaries; spread the arriving Watch allocations over several
   * ticks instead of constructing dozens in one visible frame.
   *
   * The route's authored physical exit stays locked by default. An
   * incomplete plaza is never started, not even its already resident
   * half. Survey will activate on the ordinary trigger once all live
   * bodies can be struck. This also protects a cut the tick before
   * arrival, as there is no targetable slot or collider to touch. */
  private admit():void {
    this.display?.sync();
    if (!this.unready) return;
    let budget=Director.mountsPerStep;
    for (let i=0;i<this.remainingPosts&&budget>0;) {
      const post=this.waiting[i];
      const kit=this.foundry.roster.get(post.role);
      if (!kit||this.display&&!this.display.armies.has(post.role)) {i++;continue;}
      post.mount(kit,this.world,this.time,!!this.display);
      this.mounted++;budget--;
      this.waiting[i]=this.waiting[--this.remainingPosts];
    }
    for (const area of this.arenas) {
      if (area.ready) continue;
      area.refresh();
      if (area.ready) {
        this.unready--;
        this.admissions++;
        this.nextScan=0;
      }
    }
  }
  get alive():number {
    let n=0;
    for (const u of this.allies) if (u.alive) n++;
    return n;
  }
  list():readonly EnemyView[] {return this.views;}
  private retire(u:Unit):void {
    if (!u.resident) return;
    const post=this.postMap.get(u.id);
    if (post?.unit===u) {
      if (u.alive) post.stance!.park(u.wreck.broken,u.flash);
      post.unit=null;
    }
    const at=this.views.indexOf(u.view);
    if (at!==-1) this.views.splice(at,1);
    u.release();
  }
  private allocate(post:Post,required:boolean):Unit|null {
    if (post.unit) return post.unit;
    if (post.dead||!post.arena.ready||!post.stance||!post.armed) return null;
    let spare:Unit|null=null;
    let oldest=-Infinity;
    for (const u of this.allies) {
      if (!u.resident) {spare=u;break;}
      if (!required || (u.active&&u.alive)) continue;
      const rank=u.alive?this.postMap.get(u.id)!.arena.near:2000+u.wreck.age;
      if (rank>oldest) {spare=u;oldest=rank;}
    }
    if (!spare) return null;
    if (spare.resident) this.retire(spare);
    spare.bind(post.stance,post.broken);
    post.allocations++;
    this.views.push(spare.view);
    this.highWater=Math.max(this.highWater,this.views.length);
    return post.unit=spare;
  }
  private leave():void {
    const current=this.active;
    if (!current) return;
    for (const post of current.posts) if (post.unit?.alive) this.retire(post.unit);
    this.active=null;
    this.flights.clear();
    this.nextAttack=0;
  }
  private activate(area:Plaza):void {
    if (!area.ready || area.done || area===this.active) return;
    this.leave();
    this.active=area;
    area.started=true;area.starts++;this.starts++;
    this.nextAttack=.178;
    this.bus.events.emit('encounter:start',{encounter:area.id});
    // Keep every existing patrol, especially an intercepted target, in
    // its current slot during allocation. Otherwise an old casualty and
    // a live actor both ranked as evictable can allow a later post to
    // replace the actor in the middle of resolving its strike.
    for (const post of area.posts) if (post.unit?.alive) post.unit.wake(post.order);
    for (const post of area.posts) {
      if (post.dead) continue;
      const existing=post.unit!==null;
      const u=this.allocate(post,true);
      if (!u) throw new Error('Insufficient resident rigs for '+area.id);
      if (!existing) this.fx.emit('enemySpawnWarp',{position:u.position,scale:u.joints.size,strength:.527});
      u.wake(post.order);
      post.entries++;
    }
  }
  /** No invisible gates. Survey the trigger boxes each tick, but only
   * refresh out-of-combat patrols when a player moves into a new cell.
   * Security units can be seen and intercepted before a formal alert. */
  private survey(p:PlayerApi,dt:number):void {
    const point=p.position;
    let inside:Plaza|null=null;
    let closest:Plaza|null=null;
    for (const area of this.arenas) {
      if (area.done) continue;
      area.near=distanceSq(point,area.area);
      if (area.near===0) inside=area;
      if (!closest || area.near<closest.near) closest=area;
    }
    if (inside&&!inside.ready) {
      this.holding=inside.id;
      this.heldTicks++;this.latestHold++;
    } else {
      this.holding=-1;
      this.latestHold=0;
    }
    if (inside?.ready && inside!==this.active) this.activate(inside);
    else if (this.active && this.active.near>12*12) this.leave();
    this.nextScan-=dt;
    if (this.nextScan>0 && this.lastPosition.distanceToSquared(point)<13.8) return;
    this.nextScan=.137;
    this.lastPosition.copy(point);
    for (const u of this.allies) {
      if (!u.resident) continue;
      const post=this.postMap.get(u.id)!;
      if (!u.alive) {
        if (!u.wreck.active) this.retire(u);
      } else if (post.arena!==this.active && post.arena.near>outset*outset) this.retire(u);
    }
    if (closest?.ready && closest!==this.active && closest.near<nearby*nearby) {
      for (const post of closest.posts) this.allocate(post,false);
    }
  }
  /** A token separates attacks, not enemies. Other units continue
   * moving, flanking or looking for an unobstructed shot. Limiting
   * overlap is important because every accepted player hit is lethal. */
  reserve(u:Unit):boolean {
    if (this.nextAttack>0 || !this.active || this.active.id!==u.field.id) return false;
    let busy=0;
    for (const a of this.allies) {
      if (a===u || !a.alive || !a.occupied) continue;
      busy++;
      if (u.ranged===a.ranged||u.competesWithFront(a)) return false;
    }
    if (busy>=(this.active.id<2?1:2)) return false;
    this.nextAttack=this.active.id<2?.748:u.ranged?.506:.464;
    this.postMap.get(u.id)!.turns++;
    this.turns++;
    return true;
  }
  tick(dt:number,p:PlayerApi|null):void {
    this.fixedDt=dt;
    this.admit();
    this.time+=dt;
    this.nextAttack=Math.max(0,this.nextAttack-dt);
    if (p?.alive) this.survey(p,dt);
    this.awake=0;
    for (const post of this.posts) {
      if (!post.dead&&!post.unit) post.stance?.remote(dt);
    }
    for (const u of this.allies) {
      if (!u.resident) continue;
      if (u.active&&u.alive) this.awake++;
      if (p) u.tick(dt,p);
      else u.wreck.step(dt);
    }
    if (p) this.flights.update(dt,p);
  }
  draw(alpha:number):void {this.display?.draw(this.time-(1-alpha)*this.fixedDt,this.posts,alpha);}
  nearestInCone(eye:Vec3,forward:Vec3,maxDist:number,halfAngle:number):EnemyView|null {
    if (maxDist<=0 || halfAngle<0 || this.looking.copy(forward).lengthSq()<1e-9) return null;
    this.looking.normalize();
    const cosine=Math.cos(Math.min(Math.PI,halfAngle));
    let nearest:EnemyView|null=null;
    let best=maxDist*maxDist;
    for (const u of this.allies) {
      if (!u.alive) continue;
      const point=this.glass.copy(u.position);point.y+=nudge;
      const dir=this.heading.subVectors(point,eye);
      const sq=dir.lengthSq();
      if (sq>best || sq<.01 || dir.dot(this.looking)<cosine*Math.sqrt(sq)) continue;
      if (!this.contact.line(this.world,eye,point,.079)) continue;
      if (sq===best && nearest && nearest.id<u.id) continue;
      best=sq;nearest=u.view;
    }
    return nearest;
  }
  private accept(u:Unit,event:CutEvent,part:string,behind:boolean):CutResult {
    const post=this.postMap.get(u.id)!;
    if (this.active!==post.arena) this.activate(post.arena);
    const size=u.view.size;
    const field=u.shielded;
    const weak=behind && part==='core';
    const armourBroken=size==='big' && !post.broken && !weak;
    const result:CutResult={enemyId:u.id,part,event,killed:!armourBroken,armourBroken};
    const key=this.world.seed^Math.imul(event.swingId+37,4919)^Math.imul(u.id+71,8017);
    if (armourBroken) {
      u.wreck.unplate(u.kit,u.joints,event,key);
      post.broken=true;
      this.armour++;
      u.breakArmour(event.from);
    } else {
      if (weak && size==='big' && !post.broken) this.weak++;
      u.wreck.sever(u.kit,u.joints,event,part,key);
      u.kill();
      post.dead=true;
      post.arena.count--;
      post.losses++;
      this.kills++;
    }
    post.strikes++;
    this.cuts++;
    this.lastCut=result;
    this.impact.accept(result,size,field);
    if (!post.arena.count && !post.arena.done) {
      post.arena.done=true;
      this.completed++;
      this.lastCleared=post.arena.id;
      this.finished=post.arena===this.arenas.at(-1) || this.finished;
      // Do not free a projectile that is still dispatching a reflected
      // contact. It returns its own slot at the end of this fixed step.
      if (this.active===post.arena) this.active=null;
      this.bus.events.emit('encounter:clear',{encounter:post.arena.id});
    }
    return result;
  }
  resolveBlade(sweep:BladeSweep,attackerEye:Vec3):CutResult[] {
    if (!sweep.active) return this.blank;
    let hits:CutResult[]|null=null;
    this.checks++;
    const c=this.contact;
    for (const u of this.allies) {
      if (!u.alive || u.swungAt===sweep.swingId) continue;
      // Broad phase covers the full blade including the preceding
      // fixed step. No cone test here: reverse cuts must still work.
      if (u.position.distanceToSquared(attackerEye)>7.94**2) continue;
      if (!c.trace(this.world,u.kit,u.joints,u.wreck.broken,attackerEye,sweep)) continue;
      u.swungAt=sweep.swingId;
      const event=c.event(sweep,this.fixedDt);
      const hit=this.accept(u,event,c.part,c.behind);
      (hits??=[]).push(hit);
    }
    return hits??this.blank;
  }
  centre(id:number,out:T.Vector3):boolean {
    const u=this.postMap.get(id)?.unit;
    if (!u?.alive) return false;
    u.joints.build(1);
    u.joints.point('waist',out,0,.232,.023);
    return true;
  }
  reflected(a:T.Vector3,b:T.Vector3,serial:number,power:number):boolean {
    const c=this.contact;
    let guard:Unit|null=null,nearest=Infinity;
    for (const u of this.allies) {
      if (!u.alive || u.position.distanceToSquared(a)>24.75) continue;
      if (c.trace(this.world,u.kit,u.joints,u.wreck.broken,a,null,b) && c.distance<nearest) {
        nearest=c.distance;guard=u;
      }
    }
    if (!guard || !c.trace(this.world,guard.kit,guard.joints,guard.wreck.broken,a,null,b)) return false;
    this.returned++;
    this.accept(guard,c.snapshot(-serial,'return',power),c.part,c.behind);
    return true;
  }
  resetEncounter(id:number):void {
    const plaza=this.arenas.find(a=>a.id===id);
    if (!plaza) return;
    if (this.active===plaza) this.leave();
    if (plaza.done) this.completed--;
    if (plaza===this.arenas.at(-1)) this.finished=false;
    plaza.count=plaza.posts.length;
    plaza.done=plaza.started=false;
    for (const post of plaza.posts) {
      if (post.unit) this.retire(post.unit);
      post.dead=post.broken=false;
      post.stance?.reset();
      post.lastTarget=-1;post.blend.reset(-1);
    }
    this.nextScan=0;this.resets++;
  }
  respawn():void {
    const area=this.active;
    this.flights.clear();
    if (area && !area.done) this.resetEncounter(area.id);
    this.nextScan=0;
  }
  /** A checkpoint can be reached before its own counter is zero, and
   * the last arena has no exit gate. Neither the checkpoint index nor a
   * count unambiguously describes which enemies are gone. This copy is
   * small, ordered, and completely independent of object pool indices. */
  clearedEncounters():number[] {
    return this.arenas.filter(p=>p.done).map(p=>p.id);
  }
  /** A fresh graphics context has a fresh physics world and pool. Do
   * not replay a cut, dispatch encounter events, or spend a rewind on
   * reconstruction. Pending arenas are reset in full; those already
   * won remain vacant, including posts whose assets are not here yet.
   *
   * Validate the whole snapshot before changing a single live object.
   * This path is intentionally not exposed as a game console command. */
  restoreEncounters(cleared:readonly number[]):boolean {
    if (!Array.isArray(cleared)||cleared.length>this.arenas.length) return false;
    const valid=new Set<Plaza>();
    for (const id of cleared) {
      if (!Number.isSafeInteger(id)) return false;
      const plaza=this.arenas.find(p=>p.id===id);
      if (!plaza||valid.has(plaza)) return false;
      valid.add(plaza);
    }
    this.resetAll();
    for (const plaza of valid) {
      plaza.count=0;
      plaza.done=true;
      for (const post of plaza.posts) post.dead=true;
      this.lastCleared=plaza.id;
      this.completed++;
      if (plaza===this.arenas.at(-1)) this.finished=true;
    }
    return true;
  }
  resetAll():void {
    this.flights.clear(true);
    for (const plaza of this.arenas) {this.resetEncounter(plaza.id);plaza.starts=0;}
    for (const p of this.postMap.values()) p.allocations=p.entries=p.turns=p.strikes=p.losses=0;
    this.active=null;
    this.awake=this.completed=this.turns=this.armour=this.kills=this.weak=this.starts=this.checks=0;
    this.nextAttack=this.time=this.cuts=this.resets=this.highWater=this.returned=0;
    this.lastCut=null;this.lastCleared=-1;this.finished=false;
    this.holding=-1;this.heldTicks=this.latestHold=0;
    this.contact.blocked=this.contact.tested=0;
    this.lastPosition.setScalar(Infinity);
    this.views.length=0;
  }
  describe(id:number) {
    const p=this.arenas.find(a=>a.id===id);
    if (!p) return null;
    return {id:p.id,checkpoint:p.area.checkpoint,box:p.area,remaining:p.count,started:p.started,cleared:p.done,
      ready:p.ready,held:p.id===this.holding,
      // Only the read-only inspection command asks for this row. Keep
      // admission evidence out of the frame loop and avoid deriving
      // coverage from an asset-completion timestamp: it is the actual
      // weight most recently presented by Parade, including zero before
      // the first bind.
      starts:p.starts,spawns:p.posts.map(s=>({id:s.seed.id,role:s.role,position:s.seed.position,
        visibleReady:!!s.stance,combatReady:s.armed,armourBroken:s.broken,dead:s.dead,slot:s.unit?.slot??-1,
        coverage:s.stance?s.entry.weight:0,arriving:!!s.stance&&s.entry.mixing,
        tier:s.stance?s.lastTarget:-1,mask:s.stance?(s.stance.kit.readyMask??15):0}))};
  }
  /** Count unique authored posts, not pool slots or retries. A passing
   * glimpse of a dormant patrol is not evidence of a live encounter. */
  private census() {
    const roles=Object.fromEntries(roleNames.map(role=>[role,
      {placed:0,resident:0,woke:0,attacks:0,hits:0,defeated:0}])) as
      Record<Role,{placed:number;resident:number;woke:number;attacks:number;hits:number;defeated:number}>;
    for (const p of this.postMap.values()) {
      const role=roles[p.role];
      role.placed++;role.resident+=+(p.allocations>0);role.woke+=+(p.entries>0);
      role.attacks+=p.turns;role.hits+=p.strikes;role.defeated+=+(p.losses>0);
    }
    return {roles,engaged:this.arenas.filter(p=>p.starts>0).map(p=>p.id)};
  }
  state() {
    const d=this.display;
    return {alive:this.alive,active:this.awake,resident:this.views.length,capacity:this.allies.length,
      peak:this.highWater,encounter:this.active?.id??-1,remaining:this.active?.count??0,cleared:this.completed,
      lastCleared:this.lastCleared,finished:this.finished,total:this.arenas.length,spawns:this.postMap.size,
      starts:this.starts,retries:this.resets,windups:this.turns,contacts:this.cuts,kills:this.kills,
      coreHits:this.weak,armourBroken:this.armour,returns:this.returned,swings:this.checks,
      shapeTests:this.contact.tested,obstructions:this.contact.blocked,lastCut:this.lastCut,
      capsules:this.allies.length,debrisCapacity:MASSES*this.allies.length,
      visible:d?.visible??0,triangles:d?.triangles??0,drawCalls:d?.draws??0,physical:d?.physical??0,
      levels:d?Array.from(d.tiers):[],fields:d?.fields.count??0,
      streaming:{waiting:this.remainingPosts,staged:this.mounted,unready:this.unready,
        armed:this.arenas.length-this.unready,admissions:this.admissions,held:this.holding,
        currentWait:this.latestHold,totalWait:this.heldTicks,arriving:d?.arriving??0,
        profiles:Array.from(this.foundry.roster,([role,kit])=>({role,mask:kit.readyMask??15,
          combat:kit.combatReady!==false}))},
      continuity:{slots:this.posts.length,primed:d?.rehearsed??0,sleeping:d?.sleeping??0,castersOnly:d?.casting??0,
        mirrorOnly:d?.reflected??0,changes:d?.changes??0,blending:d?.mixing??0,
        storage:this.poses.storage?'storage':'texture',writes:this.poses.writes,bytes:this.poses.uploadedBytes},
      census:this.census(),
      projectiles:this.flights.state(),units:this.allies.filter(u=>u.resident).map(u=>u.state())};
  }
  text():string {
    return 'Sector '+(this.active?this.active.id+1:'–')+' · '+this.alive+' present, '+this.kills+
      ' disabled, '+this.armour+' plates broken, '+this.completed+'/'+this.arenas.length+' cleared.';
  }
  dispose():void {
    this.flights.clear();
    this.rehearsal?.dispose();
    for (const u of this.allies) u.dispose();
    this.display?.dispose();
    this.cap.dispose();this.poses.dispose();
  }
}
