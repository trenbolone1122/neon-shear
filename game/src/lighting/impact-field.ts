/**
 * The water surface, not a ripple decal. The same slope field refracts
 * the planar camera, bends the source-line solver and roughens a metal
 * highlight. A front crossing the lip of a puddle loses its long waves
 * first. Microcraters remain on damp but unpooled asphalt.
 */
import * as tsl from 'three/tsl';
import type { RainState } from './weather';
import { event,storms,waterGrid,rotate,type RainBand } from './rain-events';
type N=any;
const {Fn,If,Loop,int,vec2,vec3,vec4,float,abs,dot,fract,floor,exp2,min,max,mix,
  sqrt,smoothstep,sin,cos,clamp}=tsl as N;
const inv=(x:N)=>float(1).sub(x);
const sq=(x:N)=>x.mul(x);

/** Three realisations from one integer cell. Positions are in world
 * metres, not screen UV; a hard turn or oblique mirror sees the same
 * capillary waves. Never hash a continually changing float clock. */
function hash(cell:N) {
  let p=fract(vec3(cell.x,cell.y,cell.x).mul(vec3(.1031,.103,.0973)));
  p=p.add(dot(p,p.yxz.add(33.33)));
  return fract(p.xxy.add(p.yxx).mul(p.zyx));
}

/** xy = slope, z = roughened area, w = height interruption. Centre and
 * phase change only in the dead interval between impacts. The furthest
 * ring dies inside its own cell, avoiding a 9-neighbour gather. */
function wake(xz:N,t:N,depth:N,band:RainBand) {
  const st=waterGrid(xz,band);
  const cell=floor(st);
  const {offset,age,strength}=event(cell,t,band,false);
  const q=fract(st).sub(.5).sub(offset);
  const d=sqrt(max(.000003,dot(q,q)));
  const dir=q.div(d);
  // The capillary front initially runs faster, then loses energy.
  const run=age.mul(float(1.536).sub(age.mul(.611)));
  // Every front has a fixed launch energy. Heavy landings are the tail
  // of the distribution, not its centre. A shallow film absorbs the back
  // wave almost immediately. Never let a per-texel height sample change
  // the period; a chipped margin must not dissolve it into static.
  const mass=sq(strength);
  const radius=run.mul(mass.mul(.147).add(.154)).add(.007);
  const slant=dot(dir,offset.mul(2.011));
  const drift=slant.mul(.093).add(sq(slant).mul(.18));
  const wave=radius.mul(drift.add(1)).sub(d);
  const duty=inv(smoothstep(.317,mass.mul(.249).add(.621),age)).mul(smoothstep(.0,.033,age));
  // A glancing impact puts the steep face on only one side. Resolve
  // the crest in normals all the way round, but allow concentration in
  // the reflected image only over the part facing the light.
  const facing=smoothstep(-.12,.431,slant.add(dir.x.mul(.191)));
  const response=strength.mul(.742).add(.646).mul(duty).mul(band.strength);
  const cone=exp2(sq(wave).mul(-1097));
  const spacing=mass.mul(.029).add(.054);
  const echo=exp2(sq(wave.sub(spacing)).mul(-1791));
  const phase=wave.mul(6.283185).div(spacing);
  const train=cone.add(echo.mul(depth.mul(.436).mul(mass).add(.049)));
  const groove=sin(phase).mul(train);
  const pit=exp2(d.mul(d).mul(-817)).mul(inv(smoothstep(.033,.173,age)));
  const corrugation=groove.mul(depth.mul(.93).add(.29))
    .mul(facing.mul(.557).add(.823)).sub(pit.mul(1.427));
  const grit=train.mul(.316).add(pit);
  // The two signs of curvature alternately concentrate and spread the
  // reflected radiance. Carry that signed response to the water resolve,
  // not as a white emissive ring. Limit the high-curvature pin in the
  // centre; a wet dark floor must never make its own light.
  // A compact glint on the forward crest, only on the sector facing
  // the incident light. This is a gain on captured radiance, so the
  // same wave that fractures a neon reflection is dark inside a shadow.
  const gleam=exp2(sq(wave.add(.009)).mul(-3891)).mul(facing).mul(depth).mul(strength);
  const bend=cos(phase).mul(train).mul(.49).add(groove.mul(.781))
    .mul(facing.mul(.791).add(.179)).add(gleam.mul(.544));
  return vec4(rotate(dir, -band.chord).mul(corrugation),grit,pit.mul(.571).sub(bend)).mul(response);
}

/** Disturbances are analytic in world radius and the simulation age of
 * each event. The same input also pushes falling beads away from an
 * impact. An event high on the next storey cannot ring the street. */
function pressure(w:N,rain:RainState) {
  return Fn(()=>{
    const output=vec4(0).toVar();
    Loop({start:int(0),end:rain.pressureSlots,type:'int',condition:'<'},({i}:{i:N})=>{
      const front=rain.fronts.element(i),phase=rain.waves.element(i);
      const delta=w.sub(front.xyz),d2=dot(delta,delta);
      If(d2.lessThan(sq(front.w)).and(phase.w.greaterThan(.001)),()=>{
        const radius=max(.001,front.w),d=sqrt(max(.000003,d2));
        const a=d.div(radius),age=phase.z;
        const wet=inv(smoothstep(.026,.673,abs(delta.y).div(radius)));
        const r=age.mul(float(1.487).sub(age.mul(.46))).sub(a);
        const line=exp2(sq(r).mul(-113));
        const edge=sin(r.mul(47)).mul(line);
        const pull=inv(smoothstep(.784,1,a)).mul(inv(age)).mul(wet).mul(phase.w);
        output.addAssign(vec4(delta.xz.div(d).mul(edge),line,edge.mul(-.56)).mul(pull));
      });
    });
    return output;
  })();
}

export function rainImpacts(rain:RainState,w:N,n:N,depth:N,t:N,range:N) {
  return Fn(()=>{
    const output=vec4(0).toVar();
    const catchment=smoothstep(.17,.668,n.y);
    If(catchment.greaterThan(0).and(range.lessThan(24.51)),()=>{
      const exposed=rain.exposure(w);
      const wet=smoothstep(.013,.89,depth);
      const st=w.xz;
      // Two slightly turned grids and a smaller, faster layer of spray.
      // Each layer gets a separate cadence, not a global sawtooth.
      const first=wake(st,t,wet,storms[0]);
      const second=wake(st,t,wet,storms[1]);
      const fine=wake(st,t,wet,storms[2]);
      const resolved=inv(smoothstep(5.361,14.772,range));
      const sum=first.add(second.mul(1.532)).add(fine.mul(resolved).mul(1.893));
      const waves=sum.mul(exposed).mul(rain.rateNode).add(pressure(w,rain).mul(1.331));
      const damp=wet.mul(.739).add(.261);
      const fade=inv(smoothstep(7.97,24.51,range)).mul(catchment);
      const slope=damp.mul(.164);
      output.assign(waves.mul(fade).mul(vec4(slope,slope,.191,damp.mul(.948))));
    });
    return output;
  })();
}

/** One slipping drop per capillary track with a separate discontinuous
 * recharge. Walkers see a convex meniscus, a darker centre, a narrowing
 * wet tail and occasional dry gaps where the drop has already passed.
 * A glass pane's direction comes from its world-space axis, not UVs of
 * the repeating sash. This also works on turned shopfronts. */
export function glassTracks(plane:N,t:N) {
  const lane=floor(plane.x.mul(16.97));
  const r=hash(vec2(lane,17.59));
  const travel=t.mul(r.x.mul(.641).add(.143)).add(r.z.mul(3.19));
  const u=plane.x.mul(16.97);
  const v=plane.y.mul(1.489).add(travel).add(r.y);
  const cell=floor(v),k=hash(vec2(lane,cell));
  const y=fract(v).sub(.199);
  const turn=sin(plane.y.mul(8.931).add(lane.mul(.761))).mul(.049)
    .add(sin(plane.y.mul(23.69).add(lane)).mul(.029));
  const x=fract(u).sub(.5).add(k.x.sub(.5).mul(.347)).add(turn);
  const head=vec2(x.mul(8.949),y.mul(69.177));
  const normal=head.mul(inv(smoothstep(.058,1.717,dot(head,head))));
  const presence=smoothstep(.137,.611,k.z);
  const shrink=inv(smoothstep(.03,.726,y));
  const stem=exp2(sq(x).mul(-378)).mul(shrink).mul(smoothstep(.004,.067,y));
  const cap=inv(smoothstep(.163,1.41,dot(head,head)));
  const rim=cap.mul(.719).add(stem.mul(.517));
  return vec4(normal.add(vec2(x.mul(stem).mul(5.23),stem.mul(.123))),rim,stem).mul(presence);
}
