/**
 * A target light and an emitter are different things. A fill sample in
 * mid-air paints broad indirect light, but does NOT show up as a star on
 * every shiny surface. A practical has both a light and a pressed luminous
 * part. Its reflection is taken at the latter, never the former.
 *
 * The nearest centreline is measured once from the actual machined parts.
 * This is also used on WebGL, where the volumetric atlas is not present.
 * Only two vec4s per live light survive the measurement.
 */
import * as T from 'three/webgpu';
import type { Vec3 } from '../shared/contracts';
import { tint,type District,type Placement } from '../world/blueprint';
import { Skin,type Phosphor } from '../world/fabricator';
import { RibbonField } from './ribbons';

export interface Projector {
  position:Vec3;target:Vec3;rgb:number;power:number;angle:number;range:number;mist:number;
  aperture?:number;
}
type Tube={
  x:number;y:number;z:number;u:number;v:number;w:number;radius:number;gain:number;
  printed:boolean;section:number;owner:number;kind:string;
};
type Candidate={
  position:Vec3;colour:Vec3;score:number;radius:number;section:number;
  signal:number;emitter:Tube|null;
};
const stride=7;
const clamp=(x:number,a:number,b:number)=>Math.min(b,Math.max(a,x));
function normalized(rgb:number) {
  const c=tint(rgb),s=1/(Math.hypot(c.x,c.y,c.z)||1);
  return {x:c.x*s,y:c.y*s,z:c.z*s};
}

/** This is the only record shared with the TSL graph. W channels are the
 * source response and the minor radius, respectively. A missing filament
 * has exactly zero gain; it cannot survive a slot change. */
export class SourcePose {
  readonly centre=new T.Vector4(0,0,0,0);
  readonly arm=new T.Vector4(0,0,0,1);
  write(t:Tube|null,plan:District) {
    if(!t||t.owner&&plan.unpowered(t.owner)) {
      this.centre.set(0,0,0,0);this.arm.set(0,0,0,1);
    } else {
      this.centre.set(t.x,t.y,t.z,t.gain);this.arm.set(t.u,t.v,t.w,t.radius);
    }
  }
}
const bindings=new WeakMap<T.Light,SourcePose>();
export function sourcePose(light:T.Light) {return bindings.get(light);}
export function registerLamp(light:T.Light) {
  const pose=new SourcePose();
  bindings.set(light,pose);
  return pose;
}

export class PracticalSurvey {
  private readonly bins=new Map<number,Candidate[]>();
  readonly returns:RibbonField;
  readonly points:Candidate[];
  readonly spots:Candidate[];
  private pressed=0;
  private registry={parts:0,points:0,spots:0,signals:0,fill:0,panels:0,lenses:0,strips:0};
  constructor(private readonly plan:District,readonly floods:Projector[]) {
    this.returns=new RibbonField(plan);
    this.points=plan.lamps.map(b=>this.reserve(b.position,b.tint,b.ownerId||0,b.section,
      b.diffuseOnly?0:b.ownerId?2.98:2.476));
    this.spots=floods.map(p=>this.reserve(p.position,p.rgb,0,-1,p.aperture ? .027 : 2.824));
  }
  private reserve(p:Vec3,rgb:number,signal:number,section:number,radius:number) {
    const target:Candidate={position:p,colour:normalized(rgb),score:Infinity,radius,section,signal,emitter:null};
    if(radius<=0) return target;
    for(let x=Math.floor((p.x-radius)/stride);x<=Math.floor((p.x+radius)/stride);x++) {
      for(let z=Math.floor((p.z-radius)/stride);z<=Math.floor((p.z+radius)/stride);z++) {
        const k=x*16384+z;
        let row=this.bins.get(k);
        if(!row) {row=[];this.bins.set(k,row);}
        row.push(target);
      }
    }
    return target;
  }
  /** A file of long rails will touch multiple tiles. Use the section frame
   * directly for instanced beacons, and metre-accurate world coordinates
   * for monolithic districts and drainage panels. No screen-space fitting. */
  capture(sources:readonly Phosphor[],section:number,placements?:readonly Placement[]) {
    if(placements) {
      for(const p of placements) {
        if(p.type==='turbine'||p.axial||p.motion) continue;
        for(const t of sources) {
          const x=p.origin.x+p.c*t.x+p.s*t.z,y=p.origin.y+t.y,z=p.origin.z+p.c*t.z-p.s*t.x;
          this.measure(t,x,y,z,p.c*t.u+p.s*t.w,t.v,p.c*t.w-p.s*t.u,p.section,p.ownerId,p.type);
        }
      }
    } else for(const t of sources) this.measure(t,t.x,t.y,t.z,t.u,t.v,t.w,section,0,'structural');
  }
  private measure(t:Phosphor,x:number,y:number,z:number,u:number,v:number,w:number,
    section:number,owner:number,kind:string) {
    const lit=t.colour,level=lit.x*lit.x+lit.y*lit.y+lit.z*lit.z;
    if(level<.00031) return;
    this.pressed++;
    this.returns.measure(t,x,y,z,u,v,w,section,owner,kind);
    const norm=1/Math.sqrt(level),arm=u*u+v*v+w*w;
    const meter=this.plan.signals.has(owner);
    const printed=t.skin!==Skin.Tube;
    // Sweeping a diagonal by a sample per cell can skip a whole
    // quadrant: the two ends of a slanted bar straddling an X/Z corner
    // are in different bins from its centre. This matters for worklights
    // where the optical image must be within 27 mm of its projector.
    // Bin the entire projected extent, then project onto the actual line
    // below. No enlarged radii, no snapped positions, no second choice
    // at the opposite side of a signal box. Only run at build time.
    const xi=Math.floor((x-Math.abs(u))/stride),xf=Math.floor((x+Math.abs(u))/stride);
    const zi=Math.floor((z-Math.abs(w))/stride),zf=Math.floor((z+Math.abs(w))/stride);
    for(let i=xi;i<=xf;i++)for(let kBin=zi;kBin<=zf;kBin++) {
      const row=this.bins.get(i*16384+kBin);
      if(!row) continue;
      for(let j=0;j<row.length;j++) {
        const q=row[j];
        // A green or broken fitting cannot lend its filament to a red
        // circuit next door. Nor can a facade across the channel.
        if((meter||q.signal)&&owner!==q.signal) continue;
        if(q.section!==-1&&Math.abs(q.section-section)>1) continue;
        const b=q.position,dx=b.x-x,dy=b.y-y,dz=b.z-z;
        const k=clamp((dx*u+dy*v+dz*w)/(arm+.000001),-1,1);
        const distance=(dx-k*u)**2+(dy-k*v)**2+(dz-k*w)**2;
        if(distance>q.radius*q.radius) continue;
        const c=q.colour;
        const similarity=norm*(c.x*lit.x+c.y*lit.y+c.z*lit.z);
        if(similarity<.821) continue;
        const half=Math.sqrt(arm),r=Math.max(.017,t.radius);
        const weight=Math.min(12,t.flux)*Math.max(r,.049)*Math.max(.11,half);
        const score=(distance+.07+3.86*(1-similarity))/(.537+Math.sqrt(Math.min(2,weight)));
        if(score>=q.score) continue;
        // A long fluorescent handrail is one continuous radiating strip,
        // not a row of point sources. Keep the part that this circuit feeds.
        const size=Math.min(1,(printed?3.941:2.648)/(half+.00001));
        const shift=clamp(k,size-1,1-size);
        const reflector=q.section===-1;
        const gain=reflector&&q.radius<.05?.889:
          (printed?.861:reflector?.638:.511)*clamp(.343+Math.sqrt(weight),.413,1);
        q.emitter={x:x+shift*u,y:y+shift*v,z:z+shift*w,u:size*u,v:size*v,w:size*w,
          radius:clamp(r,.017,printed?.87:.431),gain,printed,section,owner,kind};
        q.score=score;
      }
    }
  }
  finish() {
    this.bins.clear();
    const stats=this.registry;
    stats.parts=this.pressed;
    for(const q of this.points.concat(this.spots)) {
      const t=q.emitter;
      if(!t) {stats.fill++;continue;}
      if(q.section===-1)stats.spots++;else stats.points++;
      if(q.signal) stats.signals++;
      if(t.printed) stats.panels++;
      else if(t.u*t.u+t.v*t.v+t.w*t.w<4*t.radius*t.radius) stats.lenses++;
      else stats.strips++;
    }
    return this;
  }
  state() {return this.registry;}
}
