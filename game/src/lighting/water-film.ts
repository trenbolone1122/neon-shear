/**
 * A finite emitter BRDF for the production metallic-roughness materials.
 *
 * There are three deliberately separate optical paths:
 *   - Diffuse light / shadow / ambient from all the authored lamps.
 *   - A finite, clipped specular footprint from measured luminous parts.
 *   - The actual planar reflection of the city and signs in road water.
 * The last is NOT a point light and never goes through this shoulder.
 *
 * The shader below runs before emissive, fog, exposure and bloom. Applying
 * a shoulder to final colour instead would also dim a sign viewed directly,
 * its actual image in the street, and the composited volume behind it.
 */
import * as T from 'three/webgpu';
import * as tsl from 'three/tsl';
import { sourcePose } from './emitters';
import { bins,pitch,first,stride,capacity,table,mainView,type Circuit } from './circuit-grid';

type N=any;
const {Fn,If,vec3,float,normalView,normalWorld,positionWorld,cameraPosition,positionViewDirection,
  roughness,specularColor,specularColorBlended,specularF90,diffuseContribution,
  BRDF_Lambert,F_Schlick,min,max,sqrt,reflect,normalize,dot,cross,
  clamp,mix,uniform,uint,int,floor,ivec3,inverseSqrt,abs,Loop,countTrailingZeros,countOneBits}=tsl as N;
const saturate=(a:N)=>clamp(a,0,1);
const peak=(a:N)=>max(max(a.r,a.g),a.b);
const sq=(a:N)=>a.mul(a);
const PI_INV=1/Math.PI;
type Profile={wet:N;breakup:N;glass:boolean;recapture:N;sheen:N;thin?:N};

/** A back-lit petal still reflects some of the source out of the other
 * side. Keep the real source vector, spectrum, falloff, and shadowing.
 * Grazing irradiance is weakly wrapped to model the curved sheet below
 * a subpixel footprint. This term cannot generate light when the actual
 * lamp is off. It is absent from slabs, glass and the reflection film. */
function diffuseLobe(signed:N,thin?:N) {
  const front=saturate(signed);
  if(thin===undefined)return front;
  const transmitted=saturate(signed.negate()).mul(.564).add(.179);
  return front.add(transmitted.mul(thin).mul(front.oneMinus()));
}

/** Pick the point of the finite line segment nearest to the reflected
 * viewing ray. Projection onto the ray's perpendicular plane makes this
 * a two-dimensional point/segment problem with no edge-on singularity.
 *
 * The minor source radius sets a floor on the angular width. For a wet
 * film the unresolved slope distribution has a longer correlation length
 * in the viewing plane: the highlight pulls toward the eye on the same
 * sloped panel. An anisotropic GGX NDF, with one correlated Smith term
 * for the two axes, remains finite for a lens on a grazing wet surface.
 */
const filament=Fn(({p,a,world,n,v,ray,f0,across,frame,arm2}:Record<string,N>)=>{
  const d=p.xyz.sub(world),u=a.xyz;
  const t=dot(u,ray);
  const along=clamp(t.mul(dot(d,ray)).sub(dot(d,u))
    .div(max(.000005,arm2.sub(t.mul(t)))),-1,1);
  const closest=d.add(u.mul(along));
  const invLength=inverseSqrt(max(.00001,dot(closest,closest)));
  const l=closest.mul(invLength);
  const nl=saturate(dot(n,l)),nv=frame.x;
  const h=l.add(v);
  const half=h.mul(inverseSqrt(max(.000001,dot(h,h))));
  const nh=saturate(dot(n,half)),vh=saturate(dot(v,half));
  const tx=dot(half,across);
  // The near-normal limit becomes isotropic instead of acquiring a
  // preferred screen-space axis as the camera looks straight down.
  const ty2=max(0,float(1).sub(sq(nh)).sub(sq(tx)));
  const narrow2=frame.y.add(min(.47*.47,a.w.mul(sq(invLength))));
  const narrow=sqrt(narrow2);
  const long=min(.981,narrow.add(frame.z));
  const denom=sq(tx).div(narrow2).add(ty2.div(sq(long))).add(sq(nh));
  const alpha2=narrow.mul(long);
  const distribution=float(PI_INV).div(max(.00001,alpha2.mul(sq(denom))));
  const shadow=nl.mul(sqrt(alpha2.add(sq(nv).mul(float(1).sub(alpha2)))));
  const mask=nv.mul(sqrt(alpha2.add(sq(nl).mul(float(1).sub(alpha2)))));
  const visibility=float(.5).div(max(.007,shadow.add(mask)));
  // Fresnel varies across a curved or tilted fixture, not across a
  // fictitious copy of it at the centre of the diffuse fill.
  const fresnel=vh.mul(-5.55473).sub(6.98316).mul(vh).exp2();
  const F=mix(f0,vec3(1),fresnel);
  const response=p.w.mul(nl).mul(distribution).mul(visibility);
  return F.mul(response);
},{p:'vec4',a:'vec4',world:'vec3',n:'vec3',v:'vec3',ray:'vec3',
  f0:'vec3',across:'vec3',frame:'vec3',arm2:'float',return:'vec3'});

/** An asymptotic ceiling on peak channel energy, preserving hue. A white
 * glint of energy .4 cannot enter the HDR sign pass (Y 1.073) by itself. */
function shoulder(rgb:N,cap:N) {
  const x=peak(rgb).div(cap);
  return rgb.div(sqrt(sq(x).add(1)));
}

class FilmLighting extends T.PhysicalLightingModel {
  private fixtures:N;
  private floods:N;
  private sky:N;
  private wash:N;
  private eye:N;
  private ray:N;
  private across:N;
  private frame:N;
  private readonly lamps:Circuit[]=[];
  constructor(private readonly film:Profile) {super();}
  override start(builder:N) {
    this.fixtures=vec3(0).toVar();
    this.floods=vec3(0).toVar();
    this.sky=vec3(0).toVar();
    this.wash=vec3(0).toVar();
    this.lamps.length=0;
    this.eye=normalize(cameraPosition.sub(positionWorld)).toVar();
    this.ray=reflect(this.eye.negate(),normalWorld).toVar();
    const side=cross(normalWorld,this.eye);
    this.across=side.mul(inverseSqrt(max(.000015,dot(side,side)))).toVar();
    const nv=saturate(dot(normalWorld,this.eye));
    this.frame=vec3(nv,sq(max(.037,sq(roughness))).add(.000238),
      this.film.wet.mul(saturate(float(1).sub(nv).mul(5.193))).mul(.148)).toVar();
    super.start(builder);
    if(this.lamps.length) this.solvePoints(builder.context.reflectedLight);
    const {wet,breakup,glass,recapture,sheen}=this.film;
    const finish=clamp(breakup,.113,1);
    const mask=mix(float(.951),finish,wet);
    const cap=float(glass?.617:.48).mul(mix(float(.956),finish,wet));
    const spec=builder.context.reflectedLight.directSpecular;
    // Redistribution of diffuse interreflection through the film. Do not
    // multiply the high-energy lens peaks, atmospheric field, or signs.
    const scattering=builder.context.reflectedLight.directDiffuse;
    scattering.addAssign(shoulder(scattering.mul(recapture),float(.363)));
    // Wide-angle scattering in the clear coat. Unlike the specular pass
    // this light is shared by many beads and has lost its image. A lamp
    // needs to illuminate the receiving side of the panel; the integral
    // stays finite even where the panel meets the edge of its support.
    // Keep it out of black rubber seals, liquid runoff and the bare gas.
    const veil=mask.mul(.381).add(.619).mul(sheen);
    scattering.addAssign(shoulder(this.wash.mul(veil),float(glass?.041:.024)));
    // The coated housing recaptures diffuse flux nearly twice. The
    // petals do not: much of that energy escaped through the tissue.
    // Keep the directional and chromatic ratios of a back-lit spray
    // without allowing a paper-white scatterer to bloom like a tube.
    if(this.film.thin!==undefined) {
      const scattered=scattering.div(peak(scattering).mul(1.31).add(1.893));
      scattering.assign(this.film.thin.greaterThan(.001).select(scattered,scattering));
    }
    const gain=mask.mul(this.multiScatteringCompensation);
    const mounted=shoulder(this.fixtures.mul(gain).mul(1.76),cap);
    const skyBar=shoulder(this.floods.mul(gain),mask.mul(.688));
    spec.addAssign(shoulder(mounted.add(skyBar),float(.978)));
    spec.addAssign(shoulder(this.sky,mix(float(1.081),float(.377),wet)));
  }
  /** One loop over the compact point-pool candidates at this fragment.
   * Gates, guide fills and dimming lamps occupy their original slots.
   * No per-light light-vector normalization, power, half vector, lens,
   * Fresnel or texture evaluation is issued outside its sphere. */
  private solvePoints(reflectedLight:N) {
    const rows=table(this.lamps).data,W=positionWorld,n=normalWorld,V=this.eye;
    const coord=ivec3(clamp(floor(W.sub(rows.element(0).xyz).mul(1/pitch)),0,bins-1)).add(1);
    const candidates=uint(rows.element(coord.x).x).bitAnd(uint(rows.element(coord.y).y))
      .bitAnd(uint(rows.element(coord.z).z)).toVar();
    const count=int(countOneBits(candidates)).toVar();
    const irradiance=vec3(0).toVar();
    Loop({start:int(0),end:count,type:'int',condition:'<'},()=>{
      const base=int(countTrailingZeros(candidates)).mul(stride).add(first).toVar();
      candidates.assign(candidates.bitAnd(candidates.sub(uint(1))));
      const light=rows.element(base),D=light.xyz.sub(W),d2=dot(D,D);
      If(d2.lessThan(light.w),()=>{
        const flux=rows.element(base.add(1)),meta=rows.element(base.add(4));
        const window=sq(saturate(float(1).sub(sq(d2.mul(meta.y)))));
        const incoming=flux.xyz.mul(window.mul(min(1,d2.mul(100))).div(d2.add(flux.w)));
        const L=D.mul(inverseSqrt(max(.00000001,d2)));
        const diffuse=incoming.mul(diffuseLobe(dot(n,L),this.film.thin));
        // dot(V,normalize(L+V)) = sqrt((1+dot(L,V))/2).
        // MeshStandard has F90 exactly one. Factor the remaining
        // Lambert and (1-F0) once, outside the point-light integral.
        const vh=sqrt(saturate(dot(L,V).mul(.5).add(.5)));
        const fresnel=vh.mul(-5.55473).sub(6.98316).mul(vh).exp2();
        irradiance.addAssign(diffuse.mul(fresnel.oneMinus()));
        this.wash.addAssign(diffuse.mul(d2.div(d2.add(6.427))));
        const p=rows.element(base.add(2)),a=rows.element(base.add(3));
        // Max signed height over the whole segment. Rejecting its
        // centre alone would drop half a tilted tube at the horizon.
        const support=dot(p.xyz.sub(W),n).add(abs(dot(a.xyz,n)));
        If(mainView.greaterThan(.5).and(p.w.greaterThan(.00001))
          .and(peak(incoming).greaterThan(.000007)).and(support.greaterThan(0)),()=>{
          const spec=filament({p,a,world:W,n,v:V,ray:this.ray,f0:specularColorBlended,
            across:this.across,frame:this.frame,arm2:meta.x});
          this.fixtures.addAssign(incoming.mul(spec));
        });
      });
    });
    reflectedLight.directDiffuse.addAssign(irradiance.mul(diffuseContribution)
      .mul(specularColor.oneMinus()).mul(PI_INV));
  }
  override direct(data:N,builder:N) {
    const {lightNode,lightDirection,lightColor,reflectedLight}=data,light=lightNode?.light;
    if(!light?.isPointLight&&!light?.isSpotLight) {
      // Preserve the engine's shadowed lunar response and environment.
      super.direct({...data,reflectedLight:{...reflectedLight,directSpecular:this.sky}},builder);
      return;
    }
    const source=sourcePose(light);
    if(source&&light.isPointLight&&!light.castShadow&&light.decay===2&&this.lamps.length<capacity) {
      this.lamps.push({light,pose:source});
      return;
    }
    const centre=source?uniform(source.centre):null;
    const arm=source?uniform(source.arm):null;
    // The old inverse-square singularity in a coloured bounce sample
    // could paint a second embedded dot even without a specular lobe.
    // This is a source-size correction, not an exposure adjustment.
    const v=lightNode.getLightVector(builder),d2=dot(v,v);
    const r2=centre?centre.w.greaterThan(.00001).select(
      max(.047,sq(arm.w).mul(.61)),float(light.isSpotLight?.346:.223)):float(.116);
    const attenuation=d2.div(d2.add(r2));
    const incoming=lightColor.mul(attenuation);
    const irradiance=incoming.mul(diffuseLobe(dot(normalView,lightDirection),this.film.thin));
    const half=normalize(lightDirection.add(positionViewDirection));
    const F=F_Schlick({f0:specularColor,f90:specularF90,dotVH:saturate(dot(half,positionViewDirection))});
    const diffuse=BRDF_Lambert({diffuseColor:diffuseContribution});
    reflectedLight.directDiffuse.addAssign(irradiance.mul(diffuse).mul(F.oneMinus()));
    if(!source) return; // Non-world event lighting has no static filament.
    // Integral of a circular scatter kernel. At d=0 the kernel is a
    // viewport-independent area, never a second inverse-square peak.
    this.wash.addAssign(irradiance.mul(d2.div(d2.add(6.427))));
    // All inputs to this branch are derivative-free. A recently unbound
    // fixture leaves neither a specular remnant nor any reflected work.
    const active=mainView.greaterThan(.5).and(centre.w.greaterThan(.00001))
      .and(peak(incoming).greaterThan(.000007));
    If(active,()=>{
      const projected=tsl.vec4(arm.xyz,sq(arm.w).mul(.561*.561));
      const result=filament({p:centre,a:projected,world:positionWorld,n:normalWorld,v:this.eye,ray:this.ray,
        f0:specularColorBlended,across:this.across,frame:this.frame,arm2:dot(arm.xyz,arm.xyz)});
      const bus=light.isSpotLight?this.floods:this.fixtures;
      bus.addAssign(incoming.mul(result));
    });
  }
}

/** Coverage dithering clones the material. Carry the fitted film through
 * that copy rather than silently reverting instanced pieces to points. */
export class FilmMaterial extends T.MeshStandardNodeMaterial {
  private film:Profile={wet:float(0),breakup:float(1),glass:false,recapture:float(0),sheen:float(0)};
  weathering(wet:N,breakup:N,glass=false,recapture:N=float(0),sheen:N=float(0),thin?:N) {
    this.film={wet,breakup,glass,recapture,sheen,thin};
  }
  override setupLightingModel(){return new FilmLighting(this.film);}
  override copy(other:this) {super.copy(other);this.film=other.film;return this;}
}
