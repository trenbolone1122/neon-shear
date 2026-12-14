/**
 * A separable 3D cluster table for the sixteen continuously fading practicals.
 * For a cell (i,j,k), intersect one bit set from each axis. This is the
 * exact candidate set of a regular 48³ grid of axis-aligned lamp bounds,
 * but with 144 sixteen-bit masks, not 110,592 entries or a compute pass.
 * Only an exact squared distance test is allowed to discard the corners.
 *
 * The two outermost buckets on each axis cover the rest of the world.
 * Clamping BOTH ends, including out-of-grid lamps, avoids the missing
 * illumination that would otherwise appear as the eye crossed a grid edge.
 */
import * as T from 'three/webgpu';
import * as tsl from 'three/tsl';
import type { SourcePose } from './emitters';
const {uniform,uniformArray,renderGroup}=tsl as any;
export type Circuit={light:T.PointLight;pose:SourcePose};
export const bins=48;
export const pitch=1.5;
export const first=bins+1;
export const stride=5;
export const capacity=16;
export const mainView=uniform(1).setGroup(renderGroup).onRenderUpdate(
  ({camera}:{camera:T.Camera})=>camera?.name==='Wharf / tide mirror'?0:1);
const bucket=(v:number)=>Math.min(bins-1,Math.max(0,Math.floor(v/pitch)));
const corner=(v:number)=>pitch*(Math.floor(v/pitch)-(bins>>1));
const pad=.008;

export class CircuitGrid {
  readonly rows=Array.from({length:first+stride*capacity},()=>new T.Vector4(0,0,0,0));
  readonly data:any;
  constructor(readonly sources:readonly Circuit[]) {
    if(sources.length>capacity)throw Error('Lamp grid overflow');
    // This callback is executed at actual render time, not during the
    // simulation tick. Inspector isolation, a doused lamp and a late
    // electric event all change the VERY NEXT sample. Mirror cameras
    // receive the same radiance, with their own conservative bounds.
    this.data=uniformArray(this.rows).onRenderUpdate(({camera}:{camera:T.Camera})=>{
      this.update(camera.position);
    });
  }
  update(eye:T.Vector3) {
    const r=this.rows;
    const x=corner(eye.x),y=corner(eye.y),z=corner(eye.z);
    r[0].set(x,y,z,0);
    for(let i=1;i<=bins;i++)r[i].set(0,0,0,0);
    for(let j=0;j<this.sources.length;j++) {
      const {light,pose}=this.sources[j];
      const l=light.position,c=light.color,power=light.intensity;
      if(!(power>0)||!light.visible)continue;
      const range=light.distance>0?light.distance:1e12;
      const t=first+j*stride,bit=1<<j;
      const p=pose.centre,a=pose.arm;
      const radius2=a.w*a.w;
      const r2=p.w>.00001?Math.max(.047,radius2*.61):.223;
      const extent=range+pad;
      const sx=l.x-x,sy=l.y-y,sz=l.z-z;
      const endX=bucket(sx+extent),endY=bucket(sy+extent),endZ=bucket(sz+extent);
      for(let i=bucket(sx-extent);i<=endX;i++)r[1+i].x|=bit;
      for(let i=bucket(sy-extent);i<=endY;i++)r[1+i].y|=bit;
      for(let i=bucket(sz-extent);i<=endZ;i++)r[1+i].z|=bit;
      // Lights are rigid children of the identity-space city scene, in
      // linear scene colour. Move all source-only invariants out of the
      // material, including the range reciprocal, arm norm and lens area.
      r[t].set(l.x,l.y,l.z,range*range);
      r[t+1].set(c.r*power,c.g*power,c.b*power,r2);
      r[t+2].copy(p);
      r[t+3].set(a.x,a.y,a.z,.561*.561*radius2);
      r[t+4].set(a.x*a.x+a.y*a.y+a.z*a.z,1/(range*range),0,0);
    }
  }
  /** Exact CPU counterpart, also used for tests at grid and range edges. */
  candidates(p:T.Vector3) {
    const r=this.rows,o=r[0];
    return r[1+bucket(p.x-o.x)].x&r[1+bucket(p.y-o.y)].y&r[1+bucket(p.z-o.z)].z;
  }
}

// Materials, cloned coverage variants and glazing all share one data
// buffer per light pool. Its lifetime follows the scene, not a global
// render loop. No shader variant is created when a point changes owner.
const pools=new WeakMap<T.PointLight,CircuitGrid>();
export function table(sources:Circuit[]) {
  const id=sources[0].light,known=pools.get(id);
  if(known&&known.sources.length===sources.length&&
      sources.every((s,i)=>s.light===known.sources[i].light&&s.pose===known.sources[i].pose)) return known;
  const grid=new CircuitGrid(sources.slice());
  pools.set(id,grid);
  return grid;
}
