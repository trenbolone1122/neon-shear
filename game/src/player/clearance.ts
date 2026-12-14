import type R from '@dimforge/rapier3d-compat';
import {Layer,type Vec3} from '../shared/contracts';
import type {Pilot} from './pilot';
import type {Resident} from './traffic';
import {DEG,addTo,clamp,copy,dot,lengthSq,magnitude,normalize,point,plus,
  range,scale,set,subtract,zero} from './math';

const ROTATION={x:0,y:0,z:0,w:1};
const barriers=((Layer.Player<<16)|Layer.WorldSolid|Layer.WorldThin|Layer.Breakable)>>>0;
const EPS=.00001;
const none:readonly Resident[]=[];

/** Circumscribed radius of the FULL first visible plane. Protecting
 * only the centre ray leaves the bottom corners inside a returning arm.
 * Roll and heading disappear from this bound; aspect, aperture and near
 * distance cannot. Also valid when the game's display is in portrait. */
export function nearSphere(near:number,fov:number,aspect:number):number {
  const y=near*Math.tan(fov*DEG*.5);
  return Math.hypot(near,y,y*aspect);
}

/** Clearance for the district lens, not the independent hand camera.
 *
 * The player capsule and the actor roots may both be legal while an
 * articulated shoulder or raised panel crosses the first-person lens.
 * Ask the resident actor for its *displayed* set of live L0 boxes after
 * pose interpolation. The query returns signed distance, not a trigger
 * bit. A camera correction never changes the capsule, input angles,
 * aim, contact sweep, life timer or the enemy's pose. Recheck AFTER
 * composing camera shake and even after a death disables the sensor.
 *
 * The usual case is one narrow pass near the opposing actor and no
 * camera motion. Work vectors and the Rapier probe are persistent. A
 * previous offset relaxes in world space only once the pose moves away.
 * Corrections enter immediately: lerping a required separation over two
 * frames would display one bad frame on every close pass.
 */
export class EyeClearance {
  private readonly ball:R.Ball;
  private readonly physics:R.World;
  private readonly origin=point();
  private readonly winner=point();
  private readonly work=point();
  private readonly scratch=point();
  private readonly proposal=point();
  private readonly last=point();
  private readonly normal=point();
  private readonly direction=point();
  private readonly retreat=point();
  private population:readonly Resident[]=none;
  private witness:Resident|null=null;
  private phase=-1;
  private alpha=1;
  private before=Infinity;
  private after=Infinity;
  private closest=Infinity;
  private required=0;
  private gate=0;
  private offset=0;
  private peak=0;
  private actor=-1;
  private corrected=0;
  private afterDeath=0;
  private blocked=0;
  private scans=0;
  private limited=false;
  private blockedNow=false;
  private excursion=0;
  private comfort=0;
  private bestGap=-Infinity;
  private bestPrice=Infinity;

  constructor(private readonly player:Pilot) {
    const lib=player.world.rapier as typeof R;
    this.ball=new lib.Ball(.1);
    this.physics=player.world.physicsWorld as R.World;
  }

  /** The interpolation readout belongs to each particular render. A
   * fixed preview can arrive before the first late() of a new subject. */
  reset():void {
    this.phase=this.player.phase;
    copy(this.last,zero);
    this.before=this.after=Infinity;
    this.offset=0;
    this.actor=-1;
    this.blockedNow=false;
  }

  private nearest(p:Vec3):number {
    let gap=Infinity;
    this.witness=null;
    for (let i=0;i<this.population.length;i++) {
      const u=this.population[i];
      if (!u.alive||!u.clearance) continue;
      // Never reject a nearby articulated shell just because the eye
      // or its owner is above a second level of the district. The broad
      // radius includes the longest elevated appendage of a heavy.
      const x=p.x-u.position.x,z=p.z-u.position.z;
      if (x*x+z*z>42.25||Math.abs(p.y-u.position.y)>7) continue;
      const d=u.clearance(p,this.scratch,this.alpha);
      this.scans++;
      if (!Number.isFinite(d)||d>gap||(d===gap&&this.witness&&u.id>=this.witness.id)) continue;
      this.witness=u;
      gap=d;
      copy(this.normal,this.scratch);
    }
    return gap;
  }

  /** Test the path from the physical eye to EVERY proposed offset.
   * This disallows escaping a moving hull through a static wall or into
   * an adjacent room. A search around a corner must still have a clear
   * direct path to the player. A swept ball protects the peripheral rays
   * better than a single ray and works against the same terrain shapes. */
  private constrain(p:Vec3):void {
    const move=subtract(this.direction,p,this.origin);
    const length=magnitude(move);
    if (length<EPS) {copy(p,this.origin);return;}
    scale(move,1/length);
    let limit=Math.min(length,this.excursion);
    const hit=this.physics.castShape(this.origin,ROTATION,move,this.ball,0,limit,true,undefined,barriers);
    if (hit) {
      this.limited=true;
      limit=clamp(hit.time_of_impact-.004,0,limit);
    }
    // Do not divide then multiply a legal held pose back into a
    // neighbouring floating-point bin on every zero-duration sample.
    if (limit<length) addTo(p,this.origin,move,limit);
  }

  private remember(p:Vec3,gap:number):void {
    // Never trade a geometric penetration for a cheaper movement. Only
    // compare price after both candidates have cleared the near plane.
    // Recover smoothly from the shoulder offset instead of switching
    // sides as two separate boxes become the nearest contact in turn.
    const achieved=Math.min(this.comfort,gap);
    const price=range(p,this.proposal)+.12*range(p,this.origin)+.16*Math.abs(p.y-this.origin.y);
    if (achieved>this.bestGap+EPS||(achieved>=this.bestGap-EPS&&price<this.bestPrice)) {
      copy(this.winner,p);
      this.bestGap=achieved;
      this.bestPrice=price;
    }
  }

  /** Resolve a union, not a single opposing plane: leaving one panel
   * can get closer to a second wrist, shoulder or bystander. Iterate
   * only while the signed distance is materially improving. */
  private project(gap:number):void {
    for (let i=0;i<7&&gap<this.comfort-EPS;i++) {
      if (!this.witness||lengthSq(this.normal)<.0001) return;
      const distance=this.comfort-gap+.001;
      normalize(this.normal);
      plus(this.work,this.normal,distance);
      this.constrain(this.work);
      const next=this.nearest(this.work);
      this.remember(this.work,next);
      if (next<=gap+EPS) return;
      gap=next;
    }
  }

  /** A concave pair of housings or a wall can cancel successive surface
   * normals. Escape along the subject-to-eye line before considering a
   * sideways shoulder. Examine both sides symmetrically; +Y/-Y rescue
   * angles cover downward strikes, low slides and overhanging ledges.
   * This fan is never evaluated in open space. */
  private around(gap:number):void {
    const x=this.retreat.x,z=this.retreat.z;
    const reach=clamp(this.comfort-gap+.063,.18,this.excursion);
    for (let i=0;i<13;i++) {
      const side=i===0?0:i%2?1:-1;
      const s=i<3?.537:i<5?1:i<9?.78:i<11?.183:0;
      const back=i===0?1:i<3?.844:i<5?0:i<9?.421:i<11?.522:0;
      const vertical=i<5?0:i<7?.61:i<9?-.61:i<11?.85:side;
      set(this.work,x*back+z*side*s,vertical,z*back-x*side*s);
      normalize(this.work);
      addTo(this.work,this.origin,this.work,reach);
      this.constrain(this.work);
      let d=this.nearest(this.work);
      this.remember(this.work,d);
      if (d<this.comfort&&d>gap+EPS) this.project(d);
      if (this.bestGap>=this.comfort-EPS&&i>=2) break;
    }
  }

  /** A fixed preview corrects only the optical origin used to register
   * an observed socket. It cannot consume recovery time or advance the
   * presented camera. The late pass commits exactly once per update. */
  solve(eye:Vec3,near:number,fov:number,aspect:number,alpha:number,dt:number,gain:number,
      commit=true):void {
    const p=this.player;
    if (this.phase!==p.phase) this.reset();
    this.population=p.services.enemies?.list()??none;
    this.alpha=alpha;
    const gate=nearSphere(near,fov,aspect);
    this.ball.radius=gate+.004;
    const mandatory=gate+.018;
    this.comfort=mandatory+.009+(p.alive?.062:.173)*gain;
    this.excursion=p.alive?1.24:1.65;
    copy(this.origin,eye);
    const before=this.nearest(this.origin),owner=this.witness;
    const release=Math.exp(-Math.max(0,dt)*(p.alive?16.85:7.19));
    // An already-cleared cut, retry or completely new spawn does not
    // inherit a displaced lens. A held picture never damps twice.
    const carry=this.offset*release>.00018;
    this.limited=false;
    let after=before;
    if (owner&&before<this.comfort||carry) {
      this.bestGap=-Infinity;
      this.bestPrice=Infinity;
      if (owner) {
        const foot=owner.position;
        set(this.retreat,eye.x-foot.x,0,eye.z-foot.z);
        if (lengthSq(this.retreat)<.0001) scale(copy(this.retreat,p.movement.aim.level),-1);
        else normalize(this.retreat);
      } else scale(copy(this.retreat,p.movement.aim.level),-1);
      addTo(this.proposal,eye,this.last,carry?release:0);
      copy(this.work,this.proposal);
      if (carry) this.constrain(this.work);
      const gap=carry?this.nearest(this.work):before;
      this.remember(this.work,gap);
      this.project(gap);
      // A merely legal central push can still leave a small moving
      // panel just beyond a corner. Try our lateral alternatives if
      // less than 24 mm of spare room remains. Retain the original
      // comfort point, wall sweep and mandatory optical threshold.
      if (this.bestGap<Math.min(this.comfort,mandatory+.024)-EPS) {
        this.remember(this.origin,before);
        this.around(before);
      }
      copy(eye,this.winner);
      after=this.nearest(eye);
    }
    if (!commit) return;
    this.gate=gate;
    this.required=mandatory;
    this.actor=owner?.id??-1;
    this.before=before;
    this.after=after;
    this.offset=magnitude(subtract(this.last,eye,this.origin));
    if (this.offset>EPS) {
      this.peak=Math.max(this.peak,this.offset);
      this.corrected++;
      if (!p.alive) this.afterDeath++;
    }
    this.blockedNow=after<mandatory-EPS;
    if (this.blockedNow) this.blocked++;
    this.closest=Math.min(this.closest,after-mandatory);
  }

  state() {
    return {gate:this.gate,required:this.required,actor:this.actor,
      before:Number.isFinite(this.before)?this.before:null,after:Number.isFinite(this.after)?this.after:null,
      margin:Number.isFinite(this.closest)?this.closest:null,offset:this.offset,delta:{...this.last},
      peak:this.peak,corrected:this.corrected,afterDeath:this.afterDeath,scans:this.scans,
      wall:this.limited,blocked:this.blocked,blockedNow:this.blockedNow};
  }
}
