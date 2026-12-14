import type {Box3} from 'three/webgpu';

/**
 * The two renderers use the same rules for visibility and detail changes.
 * A render slot is NOT a physics object: one pose may have two pictures
 * for a fraction of a second. At no point does a transition create another
 * collider, AI, actor, lamp, damage volume or simulation clock.
 *
 * The normal game has no observer and allocates no per-frame audit events.
 * The continuity flight installs one temporarily in a separate Vite build.
 */
export interface Centre {x:number;y:number;z:number}
export type ChangeKind='actor'|'effect'|'lod'|'shadow'|'light'|'visibility'|
  'reflection'|'interior'|'material'|'mip'|'stream'|'decal'|'gate';
export type ChangeObserver=(id:string,kind:ChangeKind,from:number,to:number,
  center:Centre,radius:number,managedSeconds:number,exact?:Box3,edge?:boolean,cut?:boolean)=>void;
let listener:ChangeObserver|null=null;
export function watchChanges(next:ChangeObserver):()=>void {
  if (listener) throw new Error('A continuity flight is already recording');
  listener=next;
  return ()=>{ if (listener===next) listener=null; };
}
export function observeChange(id:string,kind:ChangeKind,from:number,to:number,
  center:Centre,radius:number,managedSeconds=0) {
  if (from!==to) listener?.(id,kind,from,to,center,radius,managedSeconds);
}

/** Emit the very bound tested by the placement loop. Converting a tall
 * sign or a whole section into a cube would bring its apparent range tens
 * of metres closer and produce false visibility and fog measurements. */
export function observeBox(id:string,kind:ChangeKind,from:number,to:number,
  box:Box3,seconds=0,edge=false,cut=false) {
  if (listener&&from!==to) listener(id,kind,from,to,box.min,0,seconds,box,edge,cut);
}

/** One way travel, including the period needed to bring an asset to the
 * GPU and the entire duration of the fade before it reaches the near plane.
 * Always reserve this lead in every direction: look rotation is unbounded.
 * A route or facing prediction may order work, never shrink this envelope. */
export const MAX_APPROACH=60;
export const BLEND_SECONDS=.175;
export const PREP_SECONDS=.4;
export const SAFETY_METRES=3;
export const prepareAt=(near:number,latency=PREP_SECONDS,blend=BLEND_SECONDS)=>
  near+MAX_APPROACH*(Math.max(0,latency)+Math.max(0,blend))+SAFETY_METRES;
export const blendAt=(near:number,seconds=BLEND_SECONDS)=>prepareAt(near,0,seconds);

/**
 * A continuous, reversible transition between immutable representations.
 *
 * .primary carries positive coverage (low threshold ranks), .secondary
 * negative coverage (the complementary high ranks). On reversal we run the
 * same clock backwards instead of reseeding the mask or swapping signs.
 * A third request while two levels are on screen is handled as soon as one
 * reaches zero. Never overwrite geometry or pose data that has live pixels.
 * First use and a confirmed camera cut may reset; a fast turn may NOT.
 */
export class DetailBlend {
  primary=-1;
  secondary=-1;
  primaryWeight=0;
  secondaryWeight=0;
  private fraction=1;
  constructor(readonly seconds=BLEND_SECONDS) {
    if (!(seconds>0&&Number.isFinite(seconds))) throw new RangeError('Invalid blend time');
  }
  get active(){return this.secondary>=0;}
  /** The level to use for hysteresis if the last transition is in flight. */
  get dominant(){return this.fraction>=.5?this.primary:this.secondary;}
  reset(level:number):this {
    this.primary=level;
    this.secondary=-1;
    this.primaryWeight=level<0?0:1;
    this.secondaryWeight=0;
    this.fraction=1;
    return this;
  }
  step(targetLevel:number,dt:number,ready=true):this {
    // No incoming geometry while it is being assembled or warmed. A level
    // already fading is pinned by the caller's residency policy until a
    // completed transition frees it. A negative target never means 'drop'.
    if (targetLevel<0||!ready) return this;
    if (this.primary<0) return this.reset(targetLevel);
    if (!this.active) {
      if (targetLevel===this.primary) return this;
      this.secondary=this.primary;
      this.primary=targetLevel;
      this.fraction=0;
    }
    const direction=targetLevel===this.secondary?-1:1;
    // A throttled tab may resume with hundreds of milliseconds of elapsed
    // time. Keep intermediate frames on screen even if the clock jumps.
    const interval=Number.isFinite(dt)?Math.max(0,dt):0;
    this.fraction+=direction*Math.min(.2,interval/this.seconds);
    if (this.fraction>=1-1e-9) return this.reset(this.primary);
    if (this.fraction<=1e-9&&direction===-1) return this.reset(this.secondary);
    const s=Math.max(0,this.fraction);
    this.primaryWeight=s*s*(3-2*s);
    this.secondaryWeight=this.primaryWeight-1;
    return this;
  }
  weight(level:number):number {
    if (level<0) return 0;
    return this.primary===level?this.primaryWeight:this.secondary===level?this.secondaryWeight:0;
  }
}

/** Shader-independent reference for CPU tests and still-image audits.
 * The threshold must be in [0,1); equality goes to the outgoing surface. */
export function keepsRank(weight:number,rank:number):boolean {
  return weight>=0?rank<weight:rank>=1+weight;
}
