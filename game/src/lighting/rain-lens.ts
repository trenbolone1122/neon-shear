/**
 * Wet-air optics. A single world-space pass covers the garden, roofs,
 * shafts and runoff. Nothing is parented to the view, not even the near
 * bank of drops. The camera affects the shutter and depth of field, not
 * the flight. A reflected drop has the same centre as its real image.
 */
import * as T from 'three/webgpu';
import * as tsl from 'three/tsl';
import { releaseAfterUpload } from 'kiln-engine/render';
import { at,type District } from '../world/blueprint';
import type { RainState } from './weather';
import { trajectories,linkedDrops } from './rain-events';
import { picture,type Picture } from '../perf/picture';

type Node=any;
const {
  Fn,If,Loop,int,float,vec2,vec3,vec4,uniform,attribute,positionGeometry,positionWorld,varying,instanceIndex,
  cameraPosition,cameraViewMatrix,cameraProjectionMatrix,screenUV,screenSize,texture,viewportTexture,
  abs,clamp,cross,dot,exp2,fract,length,max,min,mix,normalize,pow,refract,sin,cos,smoothstep,sqrt,
}=tsl as Node;
const inv=(x:Node)=>float(1).sub(x);
const sq=(x:Node)=>x.mul(x);
const sat=(x:Node)=>clamp(x,0,1);
const safe=(x:Node)=>x.div(sqrt(max(1e-8,dot(x,x))));
const peak=(x:Node)=>max(x.r,max(x.g,x.b));

// Lengths in metres. The smallest dimensions are the underlying airborne
// bead; the aperture model below separately accounts for pixel coverage.
export const curtains=[
  {name:'near',count:4992,range:8.2,height:6.4,radius:.00311,alpha:.323,speed:8.16},
  {name:'field',count:38912,range:18.64,height:11.71,radius:.00681,alpha:.316,speed:8.51},
  {name:'veil',count:36864,range:42.91,height:30.86,radius:.01134,alpha:.201,speed:8.83},
] as const;
export const count=curtains.reduce((n,v)=>n+v.count,0);
export const shutterSeconds=1/50;
export const opacityLimit=.291;

/** Reproducible stratification. Equal-sized screen-space marks would form
 * a snow field. Keeping radius, optical density, fall speed and turbulence
 * coupled through droplet mass avoids fat but infinitely fast streaks. */
export function seedRain(city:District) {
  const rng=city.rng.fork('rain-curtains');
  const seed=new Float32Array(count*4),lens=new Float32Array(count*4);
  let k=0;
  for (const tier of curtains) for(let i=0;i<tier.count;i++) {
    const s=rng.next(),mass=s*(.37+.63*s);
    const size=.699+.857*mass;
    seed[k]=rng.next();
    seed[k+1]=rng.next();
    seed[k+2]=rng.next();
    seed[k+3]=tier.speed*(.932+mass*.151+rng.range(-.054,.063));
    lens[k]=tier.range;lens[k+1]=tier.height;
    lens[k+2]=tier.radius*size;
    // Keep even the densest near-bank sample transmissive when the
    // temperature of an overhead sign is high. Allow for float32 storage.
    lens[k+3]=Math.min(.368,tier.alpha*(.413+.643*mass)*rng.range(.823,1.119));
    k+=4;
  }
  return {seed,lens};
}

/** Keep all energetic near drops, in order. The first linkedDrops entries
 * drive real splashes and use the instance ID in the vertex shader. Each
 * farther stratum is independently sampled from the seeded full array:
 * truncating one bank cannot move a drop in the next. Never resample at
 * runtime as the camera moves or a governor level changes. */
export function rainBanks(city:District,layout:Pick<Picture,'field'|'veil'>) {
  const {seed,lens}=seedRain(city);
  const near=curtains[0].count,mid=layout.field,far=layout.veil;
  if(!Number.isInteger(mid)||mid<1||mid>curtains[1].count||
     !Number.isInteger(far)||far<1||far>curtains[2].count||linkedDrops>near)
    throw Error('Invalid seeded weather layout');
  const length=near+mid+far;
  if(length===count)return {seed,lens,length};
  const prefix=(a:Float32Array)=>{
    const out=new Float32Array(length*4);
    out.set(a.subarray(0,(near+mid)*4));
    const first=(near+curtains[1].count)*4;
    out.set(a.subarray(first,first+far*4),(near+mid)*4);
    return out;
  };
  return {seed:prefix(seed),lens:prefix(lens),length};
}

function geometry(city:District,layout:Picture) {
  const {seed,lens,length}=rainBanks(city,layout);
  const g=new T.InstancedBufferGeometry();
  g.setAttribute('position',new T.Float32BufferAttribute([
    -1,-1,0, 1,-1,0, 1,1,0, -1,1,0,
  ],3));
  g.setIndex([0,1,2,0,2,3]);
  g.setAttribute('spawn',new T.InstancedBufferAttribute(seed,4));
  g.setAttribute('optic',new T.InstancedBufferAttribute(lens,4));
  g.instanceCount=length;g.boundingSphere=new T.Sphere(new T.Vector3(),2000);
  releaseAfterUpload(g);
  return g;
}

/** Displace a real drop when it crosses an impulse. This is not a
 * screen-space hole; the displacement expands along a damped wave and
 * only affects the neighbourhood of the authored impact, even in a mirror. */
export function frontDisplacement(pos:Node,rain:RainState) {
  return Fn(()=>{
    const displacement=vec3(0).toVar();
    Loop({start:int(0),end:rain.pressureSlots,type:'int',condition:'<'},({i}:{i:Node})=>{
      const zone=rain.fronts.element(i),phase=rain.waves.element(i);
      const delta=pos.sub(zone.xyz),d2=dot(delta,delta);
      If(d2.lessThan(sq(zone.w)).and(phase.w.greaterThan(.0001)),()=>{
        const d=sqrt(max(.000017,d2));
        const t=d.div(max(.001,zone.w));
        const wave=phase.z.mul(1.231).add(.083);
        const reach=smoothstep(0,.128,phase.z).mul(inv(smoothstep(.486,1,phase.z)));
        const rim=exp2(sq(wave.sub(t)).mul(-18.27));
        const wake=smoothstep(t.sub(.146),t.add(.124),wave).mul(.314);
        const scale=phase.w.mul(min(2.5,zone.w)).mul(.186).mul(reach)
          .mul(inv(smoothstep(.733,1,t))).mul(rim.add(wake));
        const incline=delta.div(d).add(vec3(0,.187,0));
        displacement.addAssign(incline.mul(scale));
      });
    });
    return displacement;
  })();
}

/** Distinct transmittance, tint and distortion for every sample. The
 * dominant colour is the real opaque framebuffer behind a glass bead,
 * not an additive white line. Shader radiance from neon is bounded before
 * the composite, so an illuminated drop cannot become a spurious lamp. */
function transmission(q:Node,opt:Node,axis:Node,light:Node,scene:T.Scene) {
  const aspect=opt.x,discPx=opt.y,defocus=opt.z,range=opt.w;
  // At zero relative velocity the longitudinal support is exactly one
  // radius on either side. At speed it slides from the trailing end of
  // a finite shutter interval to a round front at +Y. Integrate a soft
  // footprint over that interval instead of painting a triangular line.
  const trail=max(0,aspect.sub(1));
  const up=q.y.mul(aspect);
  const passed=up.sub(clamp(up,trail.negate(),trail));
  const radial=sq(q.x).add(sq(passed));
  const core=exp2(radial.mul(-1.824)).mul(inv(smoothstep(.391,1.024,radial)));
  const y=up.sub(trail.mul(.714));
  const head2=sq(q.x).add(sq(y.mul(.88)));
  const body=inv(smoothstep(.012,1.04,head2));
  // During the open interval a drop covers *every* point of its
  // projected path. A circular hot head, no matter how soft its rim,
  // reads as a bouncing particle. Leave the capillary glint for the
  // drop's optical boundary and taper both ends of the integrated trace.
  const motion=inv(smoothstep(.652,1,q.y)).mul(smoothstep(-1,-.272,q.y));
  const feather=inv(smoothstep(.031,1,abs(q.y)));
  const aperture=core.mul(motion.mul(.831).add(feather.mul(.189))).add(body.mul(.071));
  const brightness=light.a.mul(aperture);
  const wind=axis.xy;
  const side=vec2(wind.y.negate(),wind.x);
  const lens=side.mul(q.x).add(wind.mul(clamp(y,-1,1)));
  const edge=dot(lens,lens);
  const cosA=sqrt(max(.006,inv(min(1,edge))));
  const direction=normalize(vec3(lens,cosA));
  // Water has a refractive index of roughly 4/3. In the geometrical
  // near field project the bent ray back to the opaque frame. When the
  // bead goes subpixel, integrate a smaller shift near its mean.
  const bend=refract(vec3(0,0,-1),direction,.75019);
  const back=clamp(discPx.mul(2.326),.197,14.13).mul(body.mul(.868).add(.132));
  const uv=screenUV.add(bend.xy.mul(back).div(screenSize));
  const frame=new T.FramebufferTexture(2,2);
  frame.name='Downpour / incident colour';
  frame.magFilter=T.LinearFilter;frame.minFilter=T.LinearFilter;
  frame.generateMipmaps=false;
  const under=viewportTexture(clamp(uv,.00016,.99984),float(0),frame);
  const transmitted=under.rgb.mul(vec3(.943,.971,.99));
  // A dimmer trailing rim, bright crescent on the side facing the sign,
  // and a small internal caustic. The capillary rim vanishes as depth of
  // field broadens it. Keep the centre transparent in front of neon.
  const fresnel=pow(inv(cosA),3.16).mul(.804).add(.042);
  const ring=smoothstep(.171,.81,head2).mul(inv(smoothstep(.584,1.076,head2)));
  const bias=sat(q.x.mul(.377).sub(y.mul(.283)).add(.611));
  const fleck=vec2(q.x.sub(.247),y.add(.229));
  const caustic=exp2(dot(fleck,fleck).mul(-16.77));
  const near=inv(smoothstep(5.136,17.9,range));
  const focus=inv(defocus.mul(.797)).mul(near);
  const pin=caustic.mul(.157).add(ring.mul(bias).mul(.528)).mul(focus);
  // A defocused shutter integrates rays arriving off the image of the
  // source. Near a sign the bead borrows its colour, not its intensity.
  // A dark enclosure with no local lamp stays dark. On the overcast and
  // on backlit screens the forward beam goes toward neutral silver.
  const colourPeak=peak(under.rgb);
  const against=sqrt(colourPeak.div(colourPeak.add(.214)));
  const source=under.rgb.div(max(.043,colourPeak));
  const tint=source.mul(source.mul(.467).add(.533));
  const ambient=smoothstep(.037,.418,colourPeak);
  const beam=smoothstep(.005,.239,colourPeak);
  const illumination=light.rgb.mul(beam.mul(.589).add(.183))
    .add(tint.mul(against).mul(.797));
  const cast=illumination.mul(fresnel.mul(.212).add(pin).add(motion.mul(.313)).add(.721));
  const glint=cast.div(sqrt(sq(peak(cast).mul(1.23)).add(1)));
  const dim=ring.mul(.246).add(body.mul(.079)).mul(focus).add(motion.mul(.067))
    .add(ambient.mul(.196).mul(smoothstep(-.502,.813,q.x)));
  const colour=transmitted.mul(inv(dim)).add(glint);
  const sample=scene.userData.fogSample;
  const trans=sample?sample(positionWorld).a:float(1);
  // Only the additional water layer attenuates with depth. The already
  // fogged scene behind it is not integrated a second time.
  const exposure=against.mul(.561).add(.438);
  return {colour,opacity:clamp(brightness.mul(trans).mul(exposure),0,opacityLimit),
    dispose(){if(under.value!==frame)under.value.dispose();under.dispose();frame.dispose();}};
}

export function fallingWater(city:District,scene:T.Scene,camera:T.PerspectiveCamera,time:Node,rain:RainState) {
  const layout=picture(),g=geometry(city,layout),m=new T.MeshBasicNodeMaterial();
  m.name='Weather / refracting airborne water';
  m.transparent=true;m.depthWrite=false;m.depthTest=true;m.fog=false;
  m.side=T.DoubleSide;m.forceSinglePass=true;m.blending=T.NormalBlending;
  const anchor=uniform(camera.position);
  const seal=at(city.sections[3],3.961,4.713,13.211);
  const well=uniform(new T.Vector2(seal.x,seal.z));
  const seed=attribute('spawn','vec4'),optics=attribute('optic','vec4');
  const extents=vec3(optics.x,optics.y,optics.x);
  const near=inv(smoothstep(8.5,20,optics.x)),far=smoothstep(21,46,optics.x);
  const exposure=seed.x.mul(.393).add(.819);
  const lean=seed.z.mul(.372).add(.819);
  // Gust travel is the analytic integral of instantaneous wind. The
  // two eddy frequencies have matching derivatives in the shutter model.
  const a=seed.y.mul(26.3).add(time.mul(1.37));
  const b=seed.z.mul(21.9).add(time.mul(.937));
  const eddy=vec3(sin(a).mul(.123),sin(b).mul(.082),cos(b).mul(.148));
  const sway=vec3(cos(a).mul(.123*1.37),cos(b).mul(.082*.937),sin(b).mul(-.148*.937));
  const wind=vec3(rain.windNode.x.mul(lean),seed.w.negate(),rain.windNode.y.mul(lean)).add(sway);
  const flight=vec3(rain.travelNode.x.mul(lean),seed.w.mul(time).negate(),rain.travelNode.y.mul(lean)).add(eddy);
  const cell=fract(seed.xyz.add(flight.sub(anchor).div(extents.mul(2))).add(.5)).mul(2).sub(1);
  const freeFade=inv(smoothstep(.789,.999,max(max(abs(cell.x),abs(cell.y)),abs(cell.z))));
  const path=trajectories(instanceIndex,anchor,time,rain,cell.mul(extents).add(anchor),freeFade,wind,seed.w);
  const calm=path.xyz;
  const wave=frontDisplacement(calm,rain);
  const centre=calm.add(wave),view=cameraPosition.sub(centre),d=length(view),eye=safe(view);
  const sheet=inv(smoothstep(5.386,26.9,length(centre.xz.sub(well))));
  const reflected=cameraPosition.y.lessThan(anchor.y.sub(.08)).select(-1,1);
  const motion=rain.velocity.mul(vec3(1,reflected,1));
  const speed=wind.add(wave.mul(7.912)).sub(motion.mul(near.mul(.333).add(.566).sub(far.mul(.257))));
  const lateral=speed.sub(eye.mul(dot(eye,speed)));
  // A view exactly along the fall direction still sees a round drop. A
  // small camera-up basis handles the limit without a zero cross-product.
  const up=cameraViewMatrix.transpose().mul(vec4(0,1,0,0)).xyz;
  const side=safe(cross(lateral.add(up.mul(.0011)),eye));
  const major=safe(cross(eye,side));
  const viewAxis=cameraViewMatrix.mul(vec4(major,0)).xy;
  const axis=safe(vec2(viewAxis.x,viewAxis.y.negate()));
  const z=abs(cameraViewMatrix.mul(vec4(view,0)).z);
  const proj=abs(cameraProjectionMatrix.element(1).element(1));
  const pixel=max(.00001,z.mul(2).div(max(1,proj.mul(screenSize.y))));
  const focus=inv(smoothstep(.654,3.693,d));
  // The specular footprint and the image of a bead are distinct. Even
  // in the middle field the shutter sweeps a finite patch through the
  // pixel. Integrate this patch rather than hoping a subpixel line hits.
  const geometric=optics.z.mul(.81).div(pixel);
  const scatter=near.mul(.133).add(1.074).sub(far.mul(.129));
  const blur=sq(geometric).add(sq(focus.mul(5.537))).add(sq(scatter));
  const radiusPx=clamp(sqrt(blur),.948,8.717);
  const radius=radiusPx.mul(pixel);
  // An 8.5 m/s drop sweeps 17 cm during the exposure. The two endpoints
  // lie on either side of our central-time trajectory. Near the lens,
  // saturate its projected length before defocus becomes a white wipe.
  const travel=length(lateral).mul(shutterSeconds*.5).mul(exposure).mul(sheet.mul(.074).add(1));
  const support=min(travel,min(radius.mul(11.984),pixel.mul(focus.mul(11.9).add(17.31))));
  const long=radius.add(support);
  const reach=path.w;
  const viewer=smoothstep(.562,1.943,d);
  const cover=smoothstep(-.022,.069,centre.y.sub(rain.height(centre)).sub(long.mul(.733)));
  const open=reach.mul(viewer).mul(cover);
  const q=positionGeometry.xy;
  const beam=side.mul(q.x.mul(radius)).add(major.mul(q.y.mul(long)));
  m.positionNode=centre.add(beam.mul(smoothstep(0,.011,open)));
  // The shelter datum is nearest-neighbour, its colour wash is bilinear.
  // Never interpolate a roof into the vertical rain shaft beside it.
  const terrain=uniform(rain.shelter.worldToUv);
  const uv=centre.xz.sub(terrain.xy).mul(terrain.zw);
  const incident=texture(rain.shelter.texture,uv).level(0).gba;
  const lamps=incident.div(peak(incident).add(.971));
  const hue=lamps.mul(lamps.mul(.431).add(.569)).mul(vec3(1.186,1.237,1.378));
  const haze=vec3(.069,.119,.196).add(hue);
  const sparkle=sin(time.mul(4.012).add(seed.x.mul(93)).add(a)).mul(.154).add(.917);
  const band=sin(centre.x.mul(.358).add(centre.z.mul(.037)).add(time.mul(.871))).mul(.23).add(.867);
  const tone=haze.mul(sparkle).mul(band);
  const tiny=clamp(geometric.div(radiusPx).mul(.243).add(.871),.79,1);
  const spread=inv(focus.mul(.734));
  const gather=float(1.493).sub(near.mul(.251)).sub(far.mul(.337));
  const curtain=sin(centre.x.mul(.461).add(centre.z.mul(.231)).add(centre.y.mul(.073))
    .add(time.mul(.74))).mul(.331).mul(far).add(1);
  const alpha=optics.w.mul(open).mul(tiny).mul(spread).mul(sheet.mul(.171).add(1))
    .mul(rain.rateNode).mul(gather).mul(curtain);
  const ink=varying(vec4(tone,alpha),'airborneLight');
  const lens=varying(vec4(long.div(radius),radiusPx,focus,d),'airborneOptics');
  const bearing=varying(axis,'airborneAxis');
  const shape=varying(q,'airborneAperture');
  const film=transmission(shape,lens,bearing,ink,scene);
  m.colorNode=film.colour;
  m.opacityNode=film.opacity;
  const mesh=new T.Mesh(g,m);
  mesh.frustumCulled=false;mesh.matrixAutoUpdate=false;mesh.matrixWorldAutoUpdate=false;
  mesh.name='Weather / three scales of rain';mesh.renderOrder=14;
  scene.add(mesh);
  return {state:()=>({drops:g.instanceCount,roofs:rain.shelter.roofs,facets:rain.shelter.faces,
    draws:1,triangles:g.instanceCount*2,near:curtains[0].count,mid:layout.field,far:layout.veil,
    windX:rain.wind.x,windZ:rain.wind.z,pressure:rain.pressureSlots.value,
    refraction:true,linkedDrops,shutterSeconds,opacityLimit}),
    dispose() {scene.remove(mesh);g.dispose();m.dispose();film.dispose();}};
}
