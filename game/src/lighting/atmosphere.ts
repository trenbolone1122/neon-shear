/**
 * Analytic soft volumes. Integrate along a finite ray ending on the visible
 * surface, not on the far plane, so a passer-by splits the light. Broad
 * forward scatter is separate from the narrow core of a work lamp. The
 * density fields advect in metres and never follow the camera.
 */
import * as T from 'three/webgpu';
import * as tsl from 'three/tsl';
type Node=any;
const {vec2,vec3,vec4,uniform,Fn,positionWorld,cameraPosition,dot,clamp,texture,
  exp,output,smoothstep,float,length,max,min,mix,normalize,pow,sin}=tsl as Node;
const inv=(x:Node)=>float(1).sub(x);
const sq=(a:Node)=>a.mul(a);
/** A conservative upper envelope over the clearest rooftop, edge of
 * the density volume, and weakest octave of noise. All coordinates are
 * RADIAL metres. Insensitive to FOV and the camera's zoom/aspect. */
export function transmissionBound(metres:number) {
  const x=Math.min(1,Math.max(0,(metres-132)/73));
  return Math.exp(-.00741*Math.max(0,.88*metres-14))*(1-x*x*(3-2*x));
}
export function volume() {
  const color=uniform(new T.Vector3()),origin=uniform(new T.Vector4()),axis=uniform(new T.Vector4());
  const v=new T.Vector3();
  return {color,origin,axis,
    drive(lamp:T.SpotLight,density:number) {
      const {x,y,z}=lamp.position;
      v.subVectors(lamp.target.position,lamp.position).normalize();
      origin.value.set(x,y,z,lamp.distance);
      axis.value.set(v.x,v.y,v.z,Math.tan(lamp.angle));
      color.value.set(lamp.color.r*density,lamp.color.g*density,lamp.color.b*density);
    }};
}
type Volume=ReturnType<typeof volume>;
function shaft(lamp:Volume,ray:Node,depth:Node,weather:T.Texture,clock:Node) {
  const v=lamp.axis.xyz,delta=lamp.origin.xyz.sub(cameraPosition);
  const slope=dot(ray,v), den=max(.027,inv(slope.mul(slope)));
  const start=dot(delta,ray),h=dot(delta,v);
  const t0=start.sub(slope.mul(h)).div(den);
  const t=clamp(t0,0,depth);
  const p=ray.mul(t).sub(delta);
  const along=dot(p,v);
  const radial=p.sub(v.mul(along));
  const width=max(.162,along.mul(lamp.axis.w));
  const distance=dot(radial,radial).div(sq(width));
  const end=inv(smoothstep(.39,1,along.div(lamp.origin.w)));
  const cone=exp(distance.mul(-2.57)).mul(smoothstep(0,1.17,along)).mul(end);
  // The end caps suppress the halo behind a solid and stop it from
  // abruptly popping into existence when the eye crosses the lamp plane.
  const feather=max(.3,width.mul(.853));
  const overlap=smoothstep(-1,1,depth.sub(t0).div(feather)).mul(smoothstep(-1,1,t0.div(feather)));
  const head=ray.mul(clamp(start,0,depth)).sub(delta);
  const source=exp(dot(head,head).mul(-.143)).mul(smoothstep(-2,.82,depth.sub(start))).mul(smoothstep(0,1,start));
  const P=cameraPosition.add(ray.mul(t));
  const uv=vec2(P.x.add(P.z.mul(.62)),P.y.sub(P.z.mul(.184)));
  const curl=texture(weather,uv.mul(.074).add(vec2(clock.mul(-.021),clock.mul(.012))));
  const detail=texture(weather,uv.mul(.19).add(vec2(clock.mul(-.052),clock.mul(.031))).add(curl.ba.mul(.19)));
  const wisp=clamp(curl.r.mul(.74).add(detail.r.mul(.64)).add(detail.a.mul(.699)).sub(.24),.14,1.49);
  const glimmer=pow(max(0,slope.negate()),8).mul(.51).add(.69);
  const integrated=cone.mul(overlap).mul(glimmer).add(source.mul(.42));
  return lamp.color.mul(integrated).mul(wisp);
}

export function haze(lamps:Volume[],weather:T.Texture,clock:Node,well:T.Vector3) {
  const basin=uniform(well);
  const node=Fn(()=>{
    const eye=cameraPosition, delta=positionWorld.sub(eye);
    const radial=max(.0001,length(delta)),depth=min(205,radial),ray=normalize(delta);
    const sample=eye.add(ray.mul(min(depth.mul(.62),42)));
    const curl=texture(weather,vec2(sample.x.add(sample.z.mul(.47)),sample.y)
      .mul(.029).add(vec2(clock.mul(.012),clock.mul(-.015))));
    const density=curl.r.mul(.179).add(curl.b.mul(.133)).add(.822);
    const below=smoothstep(0,28,ray.y.negate().mul(depth));
    const above=smoothstep(0,43,ray.y.mul(depth));
    const attenuation=density.mul(depth.mul(.0204)).mul(below.mul(.57).add(above.mul(.38)).add(.87));
    const ext=inv(exp(sq(attenuation).add(attenuation.mul(.029)).negate())).mul(.964);
    const base=mix(vec3(.043,.073,.119),vec3(.021,.041,.064),below);
    const high=mix(base,vec3(.061,.119,.169),above);
    // Reflected light from the deep oxidised water under the hoists.
    // The field belongs to the basin, not to a scripted camera: it can
    // be seen from the market and also from the far side of the well.
    const sink=sample.sub(basin);
    const weight=inv(smoothstep(7.7,27.8,length(sink.xz.mul(vec2(1.072,.824)))));
    const cool=weight.mul(smoothstep(-21,8,basin.y.sub(sample.y)));
    const aqua=mix(vec3(.023,.119,.158),vec3(.018,.218,.239),below);
    const tint=mix(high,aqua,cool).mul(density.mul(1.32).sub(.32));
    let volume=vec3(0);
    for (const lamp of lamps) volume=volume.add(shaft(lamp,ray,depth,weather,clock));
    // The atmosphere hides the far side of a tower before it hides its
    // mast lights. The slower, bounded emissive lobe preserves those points
    // of orientation across the well but dies before the city edge.
    const bank=smoothstep(26,61,depth).mul(inv(smoothstep(104,194,depth)));
    const excess=max(vec3(0),output.rgb.sub(vec3(.101,.127,.159)));
    const scatter=excess.div(excess.add(.617)).mul(bank.mul(.526)).mul(ext);
    const hidden=mix(ext,float(1),smoothstep(132,205,radial));
    const color=mix(output.rgb,tint,hidden).add(volume).add(scatter);
    return vec4(color,output.a);
  })();
  return node;
}
