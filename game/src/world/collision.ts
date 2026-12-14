import type Rapier from '@dimforge/rapier3d-compat';
import { createRigidWorld } from '../perf/rigidWorld';
import { Layer, MOVE, type CutEvent, type RayHit, type SurfaceInfo, type Vec3, type WorldApi } from '../shared/contracts';
import { District, V, groups, movingMask, solidMask, tint, type Solid } from './blueprint';
import { Concourse } from './nav';
import { certify,grappleSight,type Inspection } from './validate';
import { EncounterLocks,type GateEvent } from './locks';
import { Irradiance } from '../vfx/irradiance';

type RapierLib = typeof Rapier;
type BreakCallback = (ownerId: number, hit: CutEvent | null) => void;
interface Origin { x: number; y: number; z: number }
function copy(out: Origin, from: Origin) { out.x=from.x; out.y=from.y; out.z=from.z; }
export const movementMask = groups(Layer.Player,solidMask);

/** All colliders are resident through the full run, independent of chunk visibility.
 * Unparented Rapier colliders are fixed. Only the player, foes and debris own bodies.
 * Public ray results and probe samples are short-lived scratch views; hold a copy to
 * retain a result across a new series of queries. */
export class CityPhysics implements WorldApi {
  readonly physicsWorld: Rapier.World;
  readonly surfaces = new Map<number,SurfaceInfo>();
  readonly colliders: Rapier.Collider[] = [];
  private readonly breakables = new Map<number,Solid[]>();
  private readonly ray: Rapier.Ray;
  private readonly results: RayHit[] = Array.from({length:128}, () => ({
    hit:false, distance:0, point:V(), normal:V(), surface:null, colliderHandle:-1,
  }));
  private readonly probes = Array.from({length:32}, () => ({color:V(),intensity:0}));
  private readonly irradiance:Irradiance;
  private rayIndex = 0;
  private probeIndex = 0;
  readonly nav: Concourse;
  readonly report: Inspection;
  readonly sight:ReturnType<typeof grappleSight>;
  readonly seed: number;
  readonly boundsMin; readonly boundsMax;
  readonly playerStart; readonly checkpoints; readonly grappleNodes; readonly killVolumes;
  readonly enemySpawns; readonly encounters; readonly ambientSpots;
  onBreak: BreakCallback | null = null;
  readonly gates:EncounterLocks;
  onGate:((event:GateEvent)=>void)|null=null;
  /** Bound to the baked material channels when the view is ready. */
  groundWetness?: (x:number,z:number)=>number;
  rays = 0;
  broken = 0;
  steps = 0;
  sensors = 0;
  constructor(readonly plan: District, readonly rapier: RapierLib, step = 1/60) {
    this.irradiance=new Irradiance(plan);
    this.nav = new Concourse(plan);
    this.report = certify(plan,this.nav);
    this.seed = plan.seed;
    this.boundsMin = plan.boundsMin; this.boundsMax = plan.boundsMax;
    this.checkpoints = plan.checkpoints; this.playerStart = plan.checkpoints[0];
    this.grappleNodes = plan.grappleNodes; this.killVolumes = plan.killVolumes;
    this.enemySpawns = plan.enemySpawns; this.encounters = plan.encounters;
    this.ambientSpots = plan.ambientSpots;
    this.physicsWorld = createRigidWorld(rapier,V(0,-MOVE.gravity,0));
    this.physicsWorld.timestep = step;
    this.physicsWorld.integrationParameters.maxCcdSubsteps = 4;
    this.ray = new rapier.Ray(V(),V());
    for (const o of plan.solids) this.register(o);
    this.gates=new EncounterLocks(plan,this.colliders,event=>this.onGate?.(event));
    for (const v of plan.killVolumes) this.sensor(v.min,v.max,true);
    for (const e of plan.encounters) this.sensor(e.triggerMin,e.triggerMax,false);
    for (const cp of plan.checkpoints) {
      const p = cp.position;
      this.sensor(V(p.x-cp.radius,p.y-1,p.z-cp.radius),V(p.x+cp.radius,p.y+5,p.z+cp.radius),false);
    }
    // Populate the broad phase now. This also makes the initial spawn queryable by modules
    // whose initialisation takes place before the first display frame.
    this.physicsWorld.step();
    this.sight=grappleSight(plan,this);
    if (this.sight.issues.length) {
      this.dispose();
      throw new Error('Blocked grapple sightline: '+this.sight.issues.join('; '));
    }
  }
  private register(o: Solid) {
    const R = this.rapier, C = R.ColliderDesc;
    let desc: Rapier.ColliderDesc;
    if (o.geometry) {
      const flags = R.TriMeshFlags.FIX_INTERNAL_EDGES | R.TriMeshFlags.ORIENTED;
      desc = C.trimesh(o.geometry.positions,o.geometry.indices,flags);
    } else if(o.limb) {
      // +Y to the upward-facing half-axis. Non-negative Y eliminates
      // the antipodal singularity even on an almost horizontal branch.
      const {x,y,z,r}=o.limb,h=Math.hypot(x,y,z);
      const inv=1/Math.sqrt(2*h*(h+y));
      desc=C.capsule(h,r).setTranslation(o.origin.x,o.origin.y,o.origin.z);
      desc.setRotation({x:z*inv,y:0,z:-x*inv,w:(h+y)*inv});
    } else {
      desc = o.shape === 'drum' ? C.cylinder(o.size.y/2,o.size.x/2) :
        C.cuboid(o.size.x/2,o.size.y/2,o.size.z/2);
      desc.setTranslation(o.origin.x,o.origin.y,o.origin.z);
      if (o.yaw) desc.setRotation({x:0,y:Math.sin(o.yaw/2),z:0,w:Math.cos(o.yaw/2)});
    }
    desc.setCollisionGroups(groups(o.layer,movingMask));
    desc.setFriction(o.surface.kind === 'surfRamp' ? 0 : 0.55).setRestitution(0.025);
    const collider = this.physicsWorld.createCollider(desc);
    this.surfaces.set(collider.handle,o.surface);
    this.colliders[o.id-1] = collider;
    if (o.layer === Layer.Breakable) {
      const id = o.surface.ownerId;
      let list = this.breakables.get(id);
      if (!list) { list = []; this.breakables.set(id,list); }
      list.push(o);
    }
  }
  private sensor(min: Vec3,max: Vec3,kill: boolean) {
    const desc = this.rapier.ColliderDesc.cuboid((max.x-min.x)/2,(max.y-min.y)/2,(max.z-min.z)/2);
    desc.setTranslation((min.x+max.x)/2,(min.y+max.y)/2,(min.z+max.z)/2);
    desc.setCollisionGroups(groups(Layer.Trigger,Layer.Player)).setSensor(true);
    const c = this.physicsWorld.createCollider(desc);
    this.surfaces.set(c.handle,{ kind:kill?'kill':'floor', material:'energy', wallRunnable:false,
      tint:tint(0x37ceff), ownerId:-(++this.sensors) });
  }
  step(dt: number) {
    this.gates.step(dt);
    this.physicsWorld.timestep = dt;
    this.physicsWorld.step(); this.steps++;
  }
  surfaceOf(handle: number) { return this.surfaces.get(handle) ?? null; }
  raycast(origin: Vec3, dir: Vec3, maxDist: number, layers: number,exclude?:Rapier.Collider): RayHit {
    const r = this.ray, result = this.results[this.rayIndex++ & 127];
    copy(r.origin,origin);
    const len = Math.hypot(dir.x,dir.y,dir.z);
    const inv = len>1e-7 ? 1/len : 0;
    r.dir.x=dir.x*inv; r.dir.y=dir.y*inv; r.dir.z=dir.z*inv;
    this.rays++;
    const hit = inv && maxDist>0 ? this.physicsWorld.castRayAndGetNormal(
      r,maxDist,true,undefined,groups(0xffff,layers),exclude) : null;
    result.hit=!!hit;
    const t=result.distance=hit?.timeOfImpact ?? maxDist;
    result.colliderHandle=hit?.collider.handle ?? -1;
    result.surface=hit ? this.surfaceOf(hit.collider.handle) : null;
    result.point.x=origin.x+t*r.dir.x; result.point.y=origin.y+t*r.dir.y; result.point.z=origin.z+t*r.dir.z;
    if (hit) copy(result.normal,hit.normal); else result.normal.x=result.normal.y=result.normal.z=0;
    return result;
  }
  groundHeight(x: number,z: number,fromY: number) { return this.nav.ground(x,z,fromY); }
  findPath(from: Vec3,to: Vec3,agentRadius: number) { return this.nav.findPath(from,to,agentRadius); }
  walkable(from: Vec3,to: Vec3,agentRadius: number) { return this.nav.walkable(from,to,agentRadius); }
  breakProp(id: number,hit: CutEvent) {
    const group=this.breakables.get(id);
    if (!group || group[0].broken) return false;
    for (const o of group) { o.broken=true; this.colliders[o.id-1].setEnabled(false); }
    this.broken++;
    this.onBreak?.(id,hit);
    return true;
  }
  reset() {
    this.gates.reset();
    for (const [id,group] of this.breakables) {
      if (!group[0].broken) continue;
      for (const o of group) { o.broken=false; this.colliders[o.id-1].setEnabled(true); }
      this.onBreak?.(id,null);
    }
    this.broken=0;
  }
  sampleAmbient(p: Vec3) {
    return this.irradiance.sample(p,this.probes[this.probeIndex++ & 31]);
  }
  dispose() {
    this.onBreak=null;
    this.onGate=null;
    this.groundWetness=undefined;
    this.physicsWorld.free();
    this.surfaces.clear(); this.colliders.length=0; this.breakables.clear();
  }
}
