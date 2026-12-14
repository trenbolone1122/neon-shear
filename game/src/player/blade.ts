import {MOVE,type Vec3,type GameServices,type BladeSweep,type CutEvent,type RayHit,
  type VfxParams,type EnemyView,type SurfaceMaterial} from '../shared/contracts';
import type {MotionDeck,Clip} from '../viewmodel/motion';
import {solids} from './capsule';
import type {Traversal,Emit} from './traversal';
import {Aim,DEG,addTo,clamp,copy,cross,dot,dot2,horizontal,lengthSq,limit,
  magnitude,normalize,plus,point,range,scale,smooth,subtract,zero} from './math';

const SEEK_HALF=21*DEG;
const REACH=MOVE.attackReach;
const SEEK_DISTANCE=REACH+MOVE.attackLunge;
const MIN_TRAVEL=.00001;
const SMALL_CLEAR=.35+.3+.17;
const HEAVY_CLEAR=.35+.49+.17;
const STANDOFF=1.917;
const SOLID_DISTANCE=.008;
const HITS=12;
const fallback=point(0,1,0);

function marker(dst:Vec3,row:Float32Array,i:number,look:Aim,eye:Vec3):void {
  look.point(dst,eye,row[i],row[i+1],row[i+2]);
}

/** The virtual edge and the visual mesh share the same camera sample.
 * The collar stays in reach of the wrist. The distal point is projected
 * onto a sphere about the eye, not an arbitrary constant along the gaze.
 * Consequently an off-centre arc can miss, and a vertical strike does not
 * become a horizontal fan simply because the mouse moved. */
function project(dst:Vec3,row:Float32Array,i:number,look:Aim,eye:Vec3):void {
  look.direction(dst,row[i],row[i+1],row[i+2]);
  const distance=magnitude(dst);
  if (distance<MIN_TRAVEL) copy(dst,eye);
  else addTo(dst,eye,dst,REACH/distance);
}

/** Fixed-step bridge between the authored prop and the combat contract.
 * The deck remains the sole source of contact times, including both and
 * all three strokes of longer clips. In particular neither the animation
 * event track nor the sound playback rate is used to decide a hit. */
export class Blade {
  scenery?:(point:Vec3,weight:number,material:SurfaceMaterial)=>void;
  readonly sweep:BladeSweep={
    active:false,prevBase:point(),prevTip:point(),base:point(),tip:point(),
    planeNormal:point(0,1,0),edgeDir:point(1,0,0),attack:'',swingId:0,
  };
  readonly visualBase=point();
  readonly visualTip=point();
  readonly extra=point();
  readonly previousLook=new Aim();
  private readonly targetBase=point();
  private readonly targetCentre=point();
  private readonly sightline=point();
  private readonly stride=point();
  private readonly radial=point();
  private readonly direction=point();
  private readonly across=point();
  private readonly axis=point();
  private readonly prior=point();
  private readonly here=point();
  private readonly query=point();
  private readonly close=point();
  private readonly basis=point();
  private readonly delta=point();
  private readonly hot=point();
  private readonly normal=point();
  private readonly parcel:CutEvent={
    swingId:0,attack:'',point:this.hot,planeNormal:this.sweep.planeNormal,
    edgeDir:this.sweep.edgeDir,speed:0,from:point(),
  };
  private readonly spark:VfxParams={position:this.hot,normal:this.normal,direction:this.sweep.edgeDir};
  private readonly touched=new Int32Array(HITS);
  private contacts=0;
  private interval=-1;
  private current:Clip|null=null;
  private target=-1;
  private aimTime=0;
  private thrust=0;
  private used=0;
  private angle=0;
  private previous=0;
  private minimum=0;
  private blocked=false;
  private strokes=0;
  private approachCount=0;
  private contactsTested=0;
  private lastHit='';
  private lastOpponent=-1;
  private cuts=0;
  private pieces=0;
  private walls=0;
  private checks=0;
  private launches=0;
  private highSpeed=0;
  private furthest=0;
  private lowAim=0;
  private lastTravel=0;
  private lastDistance=0;
  private lastTarget=-1;
  private ended=0;

  constructor(private readonly runner:Traversal,private readonly services:GameServices,
    private readonly emit:Emit) {}

  get attacking():boolean {return this.current!==null;}
  get lunging():boolean {return this.target!==-1&&this.used<this.thrust-1e-5&&!this.blocked;}
  get speed():number {return this.parcel.speed;}

  /** A target is chosen once, on the accepted input step. Do not snap the
   * optical axes to it, reacquire through a turn or chase a moving enemy
   * across the district. The translation is a single bounded contribution
   * to the capsule solver. Ordinary ground, jump and surf velocity survive. */
  private acquire(clip:Clip):void {
    const player=this.runner;
    this.target=-1;
    this.thrust=this.used=this.angle=this.aimTime=0;
    this.blocked=false;
    this.previous=this.lastDistance=0;
    copy(this.extra,zero);
    if (player.hooked||player.onWall||player.dashing||player.aiming||!this.services.enemies) return;
    const e=this.services.enemies.nearestInCone(player.eye,player.aim.forward,SEEK_DISTANCE,SEEK_HALF);
    if (!e||!e.alive) return;
    this.aimAt(e,clip);
  }

  private aimAt(enemy:EnemyView,clip:Clip):void {
    const p=this.runner;
    copy(this.targetBase,enemy.position);
    copy(this.targetCentre,enemy.position);
    this.targetCentre.y+=1.25;
    subtract(this.sightline,this.targetCentre,p.eye);
    const dist=magnitude(this.sightline);
    if (dist>SEEK_DISTANCE+.001||dist<.11) return;
    scale(this.sightline,1/dist);
    const cosine=dot(this.sightline,p.aim.forward);
    if (cosine<Math.cos(SEEK_HALF)) return;
    const sight=p.world.raycast(p.eye,this.sightline,dist-.12,solids);
    if (sight.hit) return;
    this.minimum=enemy.size==='big'?HEAVY_CLEAR:SMALL_CLEAR;
    subtract(this.radial,this.targetBase,p.body);
    this.radial.y=0;
    const gap=horizontal(this.radial);
    if (gap<=this.minimum+.17) return;
    scale(this.radial,1/gap);
    const window=clip.contact[0];
    this.aimTime=Math.max(.098,window[0]+(window[1]-window[0])*.367);
    const carried=Math.max(0,dot2(p.velocity,this.radial))*this.aimTime;
    const spend=clamp(gap-STANDOFF-carried,0,MOVE.attackLunge);
    if (spend<.005) return;
    // Side-step just far enough to keep the original reticle meaningful.
    // The cap is on the resultant vector, not on each coordinate.
    const side=dot2(this.radial,p.aim.right);
    scale(copy(this.stride,this.radial),spend);
    plus(this.stride,p.aim.right,side*Math.min(STANDOFF,spend*.38));
    limit(this.stride,Math.min(MOVE.attackLunge,gap-this.minimum));
    this.thrust=magnitude(this.stride);
    scale(this.stride,1/this.thrust);
    this.angle=Math.acos(clamp(cosine,-1,1));
    this.lastDistance=dist;
    this.target=this.lastTarget=enemy.id;
    this.approachCount++;
  }

  private startStroke(index:number):void {
    this.interval=index;
    this.contacts=0;
    this.strokes++;
    const sweep=this.sweep;
    sweep.swingId++;
    this.emit('player:attack',{attack:sweep.attack,swingId:sweep.swingId});
  }

  begin(name:string,clip:Clip):void {
    if (clip.kind!=='attack'||!clip.contact.length) throw new Error('No contact course in '+name);
    this.end();
    this.current=clip;
    this.launches++;
    this.sweep.attack=name;
    this.acquire(clip);
    this.startStroke(0);
  }

  end():void {
    if (this.current) {
      this.ended++;
      this.lastTravel=this.used;
    }
    this.sweep.active=false;
    this.current=null;
    this.interval=this.target=-1;
    this.aimTime=this.thrust=this.used=0;
    this.blocked=false;
    copy(this.extra,zero);
  }

  /** Integrate the difference of the displacement curve, not samples of
   * its derivative. The result has an exact endpoint for non-integer tick
   * durations and cannot outrun the cap when frame cadence changes. */
  displacement(dt:number,elapsed:number,interrupt:boolean):Vec3 {
    copy(this.extra,zero);
    if (!this.lunging) return this.extra;
    const p=this.runner;
    if (interrupt||p.hooked||p.dashing||p.onWall||p.aiming) {
      this.blocked=true;
      return this.extra;
    }
    const progress=smooth((elapsed+dt)/this.aimTime);
    const requested=Math.min(this.thrust-this.used,Math.max(0,progress*this.thrust-this.previous));
    this.previous=progress*this.thrust;
    subtract(this.delta,this.targetBase,p.body);
    const remain=dot2(this.delta,this.stride)-this.minimum-Math.max(0,dot2(p.velocity,this.stride))*dt;
    const amount=Math.max(0,Math.min(requested,remain));
    if (amount<requested-1e-6) this.blocked=true;
    this.used+=amount;
    scale(copy(this.extra,this.stride),amount/dt);
    return this.extra;
  }

  private contact(sec:number):boolean {
    const clip=this.current;
    if (!clip) return false;
    const list=clip.contact;
    let i=this.interval;
    while (i+1<list.length&&sec>=list[i+1][0]-1e-7) {
      this.startStroke(++i);
    }
    return sec>=list[i][0]-1e-7&&sec<=list[i][1]+1e-7;
  }

  private plane(dt:number):void {
    const s=this.sweep;
    subtract(this.direction,s.tip,s.prevTip);
    subtract(this.across,s.base,s.prevBase);
    scale(this.direction,.779);
    plus(this.direction,this.across,.221);
    this.parcel.speed=magnitude(this.direction)/dt;
    this.highSpeed=Math.max(this.highSpeed,this.parcel.speed);
    normalize(subtract(this.axis,s.tip,s.base));
    if (lengthSq(this.direction)>1e-10) normalize(copy(s.edgeDir,this.direction));
    else copy(s.edgeDir,this.runner.aim.right);
    cross(s.planeNormal,this.axis,s.edgeDir);
    // A point travelling almost along its own axis admits many cut
    // normals. Use the local left-right reference, not near-zero noise.
    if (lengthSq(s.planeNormal)<.0016) cross(s.planeNormal,this.axis,this.runner.aim.right);
    if (lengthSq(s.planeNormal)<1e-9) copy(s.planeNormal,fallback);
    normalize(s.planeNormal);
    this.parcel.attack=s.attack;
    this.parcel.swingId=s.swingId;
  }

  private material(hit:RayHit):void {
    const surface=hit.surface;
    if (!surface||!this.sweep.active) return;
    const id=surface.ownerId;
    for (let k=0;k<this.contacts;k++) if (this.touched[k]===id) return;
    if (this.contacts===HITS) return;
    this.touched[this.contacts++]=id;
    copy(this.hot,hit.point);
    copy(this.normal,hit.normal);
    normalize(subtract(this.parcel.from,this.hot,this.runner.eye));
    if (surface.kind==='breakable'||surface.kind==='glass'||surface.kind==='sign') {
      if (this.runner.world.breakProp(id,this.parcel)) {
        this.pieces++;
        return;
      }
    }
    if (this.parcel.speed<1.1) return;
    this.walls++;
    this.spark.scale=clamp(this.parcel.speed*.023,.24,1.14);
    this.spark.tint=surface.tint;
    this.scenery?.(this.hot,this.spark.scale,surface.material);
    this.services.vfx?.emit('bladeSparks',this.spark);
  }

  /** Clip the leading segment to terrain before passing it to hurt
   * volumes. This additionally lets the visible edge open brittle props.
   * The base ray covers contact with a surface closer than the glove. */
  private terrain(eye:Vec3,base:Vec3,tip:Vec3,leading:boolean):void {
    const w=this.runner.world;
    subtract(this.query,base,eye);
    const handle=magnitude(this.query);
    this.checks++;
    const near=w.raycast(eye,this.query,handle,solids);
    if (near.hit) {
      normalize(this.query);
      addTo(base,near.point,this.query,-SOLID_DISTANCE);
      copy(tip,base);
      if (leading) this.material(near);
      return;
    }
    subtract(this.query,tip,base);
    this.checks++;
    const hit=w.raycast(base,this.query,magnitude(this.query),solids);
    if (!hit.hit) return;
    normalize(this.query);
    addTo(tip,hit.point,this.query,-SOLID_DISTANCE);
    if (leading) this.material(hit);
  }

  /** Between samples a narrow breakable can be wholly inside the swept
   * quadrilateral but absent on both end segments. Trace transverse
   * fibres as well, including heel and tip. Rapier returns ring-backed
   * records, so material() copies the point before sending an event. */
  private fibres():void {
    const s=this.sweep;
    subtract(this.basis,s.prevTip,s.prevBase);
    subtract(this.close,s.tip,s.base);
    const spread=Math.max(range(s.tip,s.prevTip),range(s.base,s.prevBase));
    const n=spread>.225?9:5;
    for (let i=0;i<=n;i++) {
      const fraction=i/n;
      addTo(this.prior,s.prevBase,this.basis,fraction);
      addTo(this.here,s.base,this.close,fraction);
      subtract(this.query,this.here,this.prior);
      const distance=magnitude(this.query);
      if (distance<.001) continue;
      this.checks++;
      const hit=this.runner.world.raycast(this.prior,this.query,distance,solids);
      if (hit.hit) this.material(hit);
    }
  }

  sample(dt:number,deck:MotionDeck):void {
    const p=this.runner;
    const s=this.sweep;
    const m=deck.atlas.manifest.offset;
    marker(this.visualBase,deck.row,m.base,p.aim,p.eye);
    marker(this.visualTip,deck.row,m.tip,p.aim,p.eye);
    s.active=!!this.current&&deck.clip===this.current&&this.contact(deck.time);
    if (!s.active) {
      copy(s.prevBase,s.base);
      copy(s.prevTip,s.tip);
      copy(s.base,this.visualBase);
      copy(s.tip,this.visualTip);
      return;
    }
    if (p.capsule.blocked) this.blocked=true;
    this.previousLook.set(p.yawPrevious,p.pitchPrevious);
    marker(s.prevBase,deck.previous,m.base,this.previousLook,p.eyePrevious);
    project(s.prevTip,deck.previous,m.tip,this.previousLook,p.eyePrevious);
    copy(s.base,this.visualBase);
    project(s.tip,deck.row,m.tip,p.aim,p.eye);
    this.plane(dt);
    this.terrain(p.eyePrevious,s.prevBase,s.prevTip,false);
    this.terrain(p.eye,s.base,s.tip,true);
    this.fibres();
    this.contactsTested++;
    this.furthest=Math.max(this.furthest,range(p.eye,s.tip));
    this.lowAim=Math.min(this.lowAim,s.tip.y-p.eye.y);
    if (!this.services.enemies) return;
    const cuts=this.services.enemies.resolveBlade(s,p.eye);
    for (let i=0;i<cuts.length;i++) {
      this.lastHit=cuts[i].part;
      this.lastOpponent=cuts[i].enemyId;
      this.cuts++;
    }
  }

  clearStats():void {
    this.strokes=this.approachCount=this.contactsTested=this.cuts=this.pieces=this.walls=0;
    this.checks=this.launches=this.highSpeed=this.furthest=this.lowAim=this.lastTravel=0;
    this.lastDistance=this.ended=0;
    this.lastTarget=this.lastOpponent=-1;
    this.lastHit='';
    this.sweep.attack='';
    this.sweep.swingId=0;
  }

  state() {
    const s=this.sweep;
    return {active:s.active,attack:s.attack,attacking:this.attacking,swingId:s.swingId,
      interval:this.interval,strokes:this.strokes,committed:this.launches,recovered:this.ended,
      checks:this.checks,contactTicks:this.contactsTested,contacts:this.cuts,propCuts:this.pieces,
      solidContacts:this.walls,opponent:this.lastOpponent,part:this.lastHit,speed:this.speed,
      peak:this.highSpeed,furthest:this.furthest,vertical:this.lowAim,
      reach:range(this.runner.eye,s.tip),base:{...s.base},tip:{...s.tip},
      visualBase:{...this.visualBase},visualTip:{...this.visualTip},
      previousBase:{...s.prevBase},previousTip:{...s.prevTip},
      normal:{...s.planeNormal},edge:{...s.edgeDir},
      lunge:{active:this.lunging,target:this.target,distance:this.used,requested:this.thrust,
        stopped:this.blocked,count:this.approachCount,last:this.lastTravel,lastTarget:this.lastTarget,
        range:this.lastDistance,angle:this.angle/DEG}};
  }
}
