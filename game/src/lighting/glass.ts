/**
 * The occupying light is behind the sash, the reflected light in front.
 * Real rooms and ray-traced ones share the same moving weather field.
 * Neither path needs a new camera or consumes another light slot.
 */
import * as T from 'three/webgpu';
import * as tsl from 'three/tsl';
import { facesAcross,numberOfRooms,tenantTypes,variants } from './tenement';
import type { bakeAlloys } from './foundry';
import { FilmMaterial } from './water-film';
import { glassTracks } from './impact-field';
import type { RainState } from './weather';

type Node=any;
const {Fn,If,uv,vec2,vec3,float,positionWorld,normalWorldGeometry,texture,
  normalMap,cameraPosition,abs,dot,length,normalize,floor,sin,mix,step,fract,min,max,clamp,
  log2,smoothstep,pow,exp2}=tsl as Node;
const inv=(a:Node)=>float(1).sub(a);
const saturate=(a:Node)=>clamp(a,0,1);
const hash=(p:Node)=>{
  const a=fract(vec3(p.x,p.y,p.x).mul(.1031));
  const b=a.add(dot(a,a.yzx.add(33.33)));
  return fract(b.x.add(b.y).mul(b.z));
};


function wallSample(atlas:T.Texture,room:Node,face:Node,coord:Node,lod:Node) {
  const rows=numberOfRooms*8/facesAcross;
  const index=room.mul(8).add(face);
  const row=floor(index.div(facesAcross)),col=index.sub(row.mul(facesAcross));
  const cell=vec2(col,float(rows-1).sub(row));
  // Linear interpolation never crosses between adjacent rooms, even
  // where a grazing ray changes from the back wall onto the ceiling.
  const st=cell.add(clamp(coord,.032,.968)).div(vec2(facesAcross,rows));
  return texture(atlas,st).level(lod);
}
function lightColor(t:Node) {
  let color=mix(vec3(1,.435,.137),vec3(.37,.761,1),step(.29,t));
  color=mix(color,vec3(.36,1,.723),step(.49,t));
  color=mix(color,vec3(1,.751,.442),step(.61,t));
  color=mix(color,vec3(.427,.433,1),step(.74,t));
  color=mix(color,vec3(1,.173,.297),step(.873,t));
  return mix(color,vec3(1,.056,.009),step(.961,t));
}

/** A pane has an aperture inset from the four side walls. Rather than
 * recomputing a room at each pixel, subtract the physical window pitch
 * from the interpolated point. This reconstructs a per-INSTANCE address.
 * x+5y advances by coprime steps through a twelve-room vocabulary, so
 * adjacent windows in either direction always have different layouts. */
function trace(atlas:T.Texture,st:Node,view:Node,N:Node,world:Node,id:Node,mass:Node,
  pitch:Node,drops:Node,dirt:Node,clock:Node,weather:T.Texture) {
  const right=vec3(N.z,0,N.x.negate()),up=vec3(0,1,0);
  const incidence=max(.026,dot(view,N));
  const origin=world.sub(right.mul(st.x.mul(pitch.x))).sub(up.mul(st.y.mul(pitch.y)));
  const postal=floor(vec2(origin.x.add(origin.z.mul(.833)),origin.y.add(origin.z.mul(.219))).mul(2.25).add(.517));
  const idx=floor(st),p=fract(st);
  const base=postal.add(vec2(id.mul(.531),id.mul(13.827)));
  const addr=idx.mul(vec2(2.743,3.571)).add(base);
  const seed=hash(addr),warm=hash(addr.add(.8763)),layout=hash(base);
  const sub=hash(addr.add(26.213)),state=hash(addr.add(17.159));
  const size=tenantTypes.length;
  const order=floor(layout.mul(size)).add(idx.x.mul(5)).add(idx.y.mul(7));
  const room=order.sub(floor(order.div(size)).mul(size)).add(floor(sub.mul(variants)).mul(size));
  const band=pitch.z;
  const opening=mix(vec2(.788,.497),vec2(.902,.661),step(1.5,band));
  const sash=mass.select(opening,vec2(1));
  const v=p.sub(.5).div(sash).add(.5);
  const centered=abs(v.sub(.5));
  const covered=max(centered.x,centered.y);
  const transmission=inv(smoothstep(.474,.499,covered));
  const stain=texture(weather,vec2(world.x.add(world.z).mul(1.792),
    world.y.mul(.118).add(clock.mul(.024))).add(vec2(seed,layout))).level(1.15);
  const wet=smoothstep(.374,.826,stain.g.mul(.76).add(stain.r.mul(.36)));
  const smear=drops.xy.sub(.5).mul(.009).add(stain.rg.sub(.5).mul(.012));
  const pane=clamp(v,.001,.999);
  const entry=pane.sub(.5).mul(vec2(.773,.679)).add(vec2(.5,.536)).add(smear);
  const turn=vec2(dot(view,right),view.y).negate();
  const depth=float(1.681).add(seed.mul(1.52));
  const ray=turn.div(incidence).mul(depth).div(max(pitch.xy.mul(vec2(1.229,1.237)),vec2(2.37,2.751)));
  // Forward slab intersections. A ray leaving through a side has positive
  // travel even if its direction is negative; no division by signed zero.
  const spans=abs(step(vec2(0),ray).sub(entry)).div(max(abs(ray),vec2(.00001)));
  const z=min(float(1),min(spans.x,spans.y));
  const hit=entry.add(ray.mul(z));
  const xwall=spans.x.lessThan(spans.y);
  const side=xwall.select(step(0,ray.x).add(1),step(0,ray.y).add(3));
  const back=z.greaterThanEqual(.99999);
  const xz=vec2(mix(inv(z),z,step(0,ray.x)),hit.y);
  const yz=vec2(hit.x,mix(z,inv(z),step(0,ray.y)));
  const coord=back.select(hit,xwall.select(xz,yz));
  const level=clamp(log2(max(1,length(cameraPosition.sub(world)).mul(.087))).sub(.81),0,2.1);
  const wall=wallSample(atlas,room,back.select(float(0),side),coord,level);
  const far=wallSample(atlas,room,float(5),entry.add(ray.mul(.64)),level);
  const near=wallSample(atlas,room,float(6),entry.add(ray.mul(.29)),level);
  const drape=wallSample(atlas,room,float(7),pane,level);
  const corner=min(min(coord.x,inv(coord.x)),min(coord.y,inv(coord.y)));
  const shade=mix(.532,1,smoothstep(.003,.142,corner));
  const volume=wall.rgb.mul(shade).mul(mix(.72,1,z));
  const mid=mix(volume,far.rgb,far.a.mul(step(.64,z)));
  const furniture=mix(mid,near.rgb,near.a.mul(step(.29,z)));
  const interior=mix(furniture,drape.rgb.mul(.586),drape.a);
  const brightByDay=smoothstep(.312,.926,state);
  const levelOn=brightByDay.mul(brightByDay).mul(.773).add(.014).add(step(.848,state).mul(1.693));
  const tv=step(.692,warm).mul(inv(step(.89,warm)));
  const flicker=sin(clock.mul(7.262).add(sub.mul(53.73))).mul(sin(clock.mul(11.719).add(warm)));
  const watts=levelOn.mul(flicker.mul(tv).mul(.252).add(1));
  const mist=saturate(wet.mul(.613).add(dirt.mul(.47)).add(seed.mul(.139)));
  const roomColor=interior.mul(lightColor(warm)).mul(watts).mul(inv(mist.mul(.349)));
  const glow=roomColor.add(vec3(.007,.018,.029).mul(mist));
  const mullion=inv(smoothstep(.008,.016,abs(pane.x.sub(mix(.328,.521,step(.417,seed))))));
  const transom=inv(smoothstep(.013,.027,abs(pane.y.sub(.761))));
  const bars=max(mullion,transom.mul(step(.43,sub)));
  const frame=mass.select(transmission.mul(inv(bars.mul(.921))),float(1));
  const water=vec3(.016,.024,.031).mul(wet.mul(.77).add(.17));
  return mix(water,glow,frame);
}
export function roomLight(atlas:T.Texture,st:Node,view:Node,N:Node,world:Node,id:Node,mass:Node,
  room:Node,pitch:Node,drops:Node,dirt:Node,clock:Node,weather:T.Texture) {
  // The early branch matters: non-window fragments also use this alloy
  // material. Explicit mips keep derivatives outside divergent control flow.
  return Fn(()=>{
    const result=vec3(0).toVar();
    If(room,()=>{
      result.assign(trace(atlas,st,view,N,world,id,mass,pitch,drops,dirt,clock,weather));
    });
    return result;
  })();
}

/** Bounced room light. The relative location encoded on each solid
 * evaluates a broad ceiling wash, a directed pool on shelves, the second
 * pendant in a shop, and a pulsing screen reflected off the nearby wall.
 * The falloff is continuous even across separate pieces of furniture. */
export function softInterior(st:Node,code:Node,indoor:Node,clock:Node) {
  return Fn(()=>{
    const result=vec3(1).toVar();
    If(indoor,()=>{
      const type=floor(code);
      const shop=type.equal(10).or(type.equal(9));
      const tv=type.equal(2).or(type.equal(0));
      const z=fract(code);
      const p=vec3(st.x,st.y,z);
      const falloff=(point:Node,invRadius:Node)=>{
        const q=p.sub(point).mul(invRadius);
        return exp2(dot(q,q).negate());
      };
      const roof=falloff(vec3(.482,.913,.341),vec3(2.312,1.621,1.842));
      const work=falloff(vec3(.271,.432,.288),vec3(4.87,3.453,2.61));
      const second=falloff(vec3(.813,.658,.333),vec3(5.67,2.383,2.96));
      const glass=falloff(vec3(.532,.426,.946),vec3(1.63,2.29,2.837));
      const bounce=falloff(vec3(.256,.413,.131),vec3(2.267,3.86,4.376));
      const blink=sin(clock.mul(9.76).add(1.26)).mul(sin(clock.mul(12.44))).mul(.352).add(.979);
      const fill=shop.select(vec3(1.192,.918,.774),vec3(.919,1,1.186));
      const cast=roof.mul(.719).add(work.mul(.438)).add(second.mul(shop.select(.857,.383)));
      const key=fill.mul(cast).add(.534);
      const outside=vec3(.232,.427,.481).mul(glass);
      const monitor=vec3(.156,.924,1.93).mul(bounce.mul(blink));
      const edge=min(min(st.x,inv(st.x)),min(st.y,inv(st.y)));
      const corners=smoothstep(-.012,.083,edge).mul(.38).add(.62);
      result.assign(key.add(outside).add(tv.select(monitor,vec3(0))).mul(corners));
    });
    return result;
  })();
}

/** Thin front glazing is batched independently of its opaque room. Rain
 * streaks, beads, raking reflections and dirty seals do not move when the
 * eye walks past the furniture. Both normal and Fresnel are in world space. */
export function makeGlass(maps:ReturnType<typeof bakeAlloys>,time:Node,rain?:RainState) {
  const mat=new FilmMaterial();
  mat.name='Leaded glass / exposed landings';
  mat.transparent=true;mat.depthWrite=false;mat.metalness=.716;
  const st=uv(),w=positionWorld,n=normalWorldGeometry;
  const view=normalize(cameraPosition.sub(w)),axis=vec3(n.z,0,n.x.negate());
  const projected=vec2(dot(w,axis),w.y);
  const exposed=rain?rain.exposure(w.add(n.mul(.467))).mul(rain.rateNode):float(1);
  const runs=glassTracks(projected,time).mul(exposed.mul(.817).add(.183));
  const drops=texture(maps.drops,projected.mul(1.236));
  const buildup=texture(maps.fields,projected.mul(vec2(.651,.341)));
  const streak=texture(maps.fields,projected.mul(vec2(2.647,.153)).add(vec2(buildup.r.mul(.133),time.mul(.028))));
  const clean=abs(st.sub(.5));
  const border=smoothstep(.349,.498,max(clean.x,clean.y));
  const dirt=smoothstep(.512,.838,buildup.a.mul(.362).add(buildup.r.mul(.33)).add(streak.g.mul(.461)));
  const wet=smoothstep(.34,.84,streak.g.mul(.813).add(streak.r.mul(.317)));
  const normal=drops.rg.sub(.5).mul(.211).add(streak.rg.sub(.5).mul(.058)).add(runs.xy.mul(.226));
  const grazing=pow(inv(saturate(dot(view,n))),3.19);
  // The old eight-point echo was an extra, unsourced specular image over
  // the glass BRDF. The same 18 finite fittings now drive glass and steel.
  mat.weathering(wet.mul(.58).add(.42),inv(dirt.mul(.469)).mul(streak.g.mul(.472).add(.487)),
    true,float(.415),wet.mul(.00361).add(.00319));
  const haze=dirt.mul(.114).add(wet.mul(.071)).add(border.mul(.139));
  mat.colorNode=mix(vec3(.013,.036,.057),vec3(.264,.354,.418),dirt.mul(.41).add(wet.mul(.24)));
  mat.normalNode=normalMap(vec3(normal.add(.5),1),vec2(1));
  mat.roughnessNode=clamp(wet.mul(.163).add(dirt.mul(.213)).add(.069).sub(runs.z.mul(.147)),.062,.481);
  mat.opacityNode=clamp(haze.add(grazing.mul(.478)).add(.084).add(runs.z.mul(.136)),.091,.787);
  mat.emissiveNode=vec3(.013,.024,.031).mul(haze);
  return mat;
}
