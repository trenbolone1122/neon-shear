import * as T from 'three/webgpu';
import * as TSL from 'three/tsl';
import type { RainState } from '../lighting/weather';

type N=any;
const n=TSL as N;
const {vec2,vec3,vec4,float,uniform,positionGeometry,positionView,positionWorld,
  length,max,min,mix,fract,floor,abs,normalize,dot,cross,smoothstep,sin}=n;
export type Region='blade'|'gauntlet'|'hilt';
type Skin=Region|'armour';

/** The viewmodel is created before the district; look the bank up by
 * world scene rather than relying on the order of scene.userData writes.
 * A dry atelier and a wet game can coexist without sharing uniforms. */
class Film {
  // Time, amount of water left on the hand, on the edge, downhill sign.
  readonly water=uniform(new T.Vector4(0,0,0,1));
  readonly variant={blade:0,hilt:0,gauntlet:0,armour:0};
  update(t:number,hand:number,edge:number,pitch:number):void {
    this.water.value.set(t,hand,edge,pitch);
  }
}
const films=new WeakMap<T.Scene,Film>();
const dressed=new WeakSet<T.MeshPhysicalNodeMaterial>();
export function filmFor(scene:T.Scene):Film {
  let f=films.get(scene);
  if (!f) {f=new Film();films.set(scene,f);}
  return f;
}

function noise(q:N):N {
  const a=fract(vec3(q.x,q.y,q.x).mul(vec3(.1031,.09737,.10171)));
  const r=a.add(dot(a,a.yzx.add(31.71)));
  return fract(r.xx.add(r.yz).mul(r.zy));
}
const oneLess=(x:N)=>float(1).sub(x);

/** Local metres, not screen or post UVs. Gloves retain a bind-space
 * field through skinning. Blade steel is 7.4 mm thick along X and 1.08
 * metres long along Y; the broad faces are therefore ZY projections.
 * In the hilt, carbon and armour sets the oblique projection also
 * exposes the flanks and the top of each panel. */
function profile(what:Skin,clock:N,unit:N):{height:N;wet:N;edge:N} {
  const local=positionGeometry;
  const steel=what==='blade',shell=what==='armour';
  const size=steel?.01386:shell?.0263:what==='gauntlet'?.01014:.00982;
  const u=steel?local.z.add(local.x.mul(.631)):
    local.x.add(local.z.mul(.716)).sub(local.y.mul(.163));
  const v=steel?local.y:local.y.add(local.x.mul(.392)).sub(local.z.mul(.283));
  const st=vec2(u,v).div(size);
  const resolution=max(length(st.dFdx()),length(st.dFdy()));
  const support=oneLess(smoothstep(.071,.35,resolution));
  const cell=floor(st);
  const seed=noise(cell);
  const roll=noise(cell.add(17.34));
  const age=fract(clock.x.mul(seed.y.mul(.342).add(.277)).add(roll.x));
  const run=smoothstep(.51,.93,age);
  const wet=unit.mul(support);
  const side=steel?clock.w:float(1);
  // Pinned pinpricks grow, merge at the downhill lip, slide, then
  // break tension. A short residual streak remains as the cap moves.
  const slides=smoothstep(.43,.813,roll.y);
  const travel=run.mul(slides).sub(slides.mul(.5)).mul(.364).mul(side);
  const lateral=sin(age.mul(6.713).add(seed.x.mul(11.8))).mul(.037).mul(slides);
  const mid=vec2(seed.x.sub(.5).mul(.58).add(lateral),seed.y.sub(.5).mul(.263).sub(travel));
  const p=fract(st).sub(.5).sub(mid);
  const radius=seed.y.mul(.091).add(.058).mul(smoothstep(.014,.527,age).mul(.49).add(.62));
  const stretch=run.mul(slides).mul(.573).add(1);
  const d=length(vec2(p.x,p.y.div(stretch))).div(radius);
  const crown=oneLess(smoothstep(.093,1.053,d));
  const rim=smoothstep(.526,.886,d).mul(oneLess(smoothstep(.871,1.219,d)));
  const settle=smoothstep(.021,.137,age).mul(oneLess(smoothstep(.842,.996,age)));
  const density=smoothstep(.051,.38,seed.x);
  const body=settle.mul(wet).mul(density);
  const tail=oneLess(smoothstep(.004,.036,abs(p.x)))
    .mul(smoothstep(.017,.133,p.y.mul(side)))
    .mul(oneLess(smoothstep(.163,.293,p.y.mul(side)))).mul(run).mul(slides);
  const micro=fract(st.mul(2.9).add(roll)).sub(.5);
  const pins=oneLess(smoothstep(.003,.16,length(micro)))
    .mul(smoothstep(.173,.747,roll.x)).mul(oneLess(smoothstep(.026,.167,resolution)));
  const h=crown.add(tail.mul(.34)).add(pins.mul(.29)).mul(body);
  return {height:h.mul(size*.052),wet:h.add(rim.mul(body).mul(.619)).saturate(),edge:rim.mul(body)};
}

/** The cap is a true normal perturbation on the sharp wet clearcoat,
 * not a bright dot stamped into the base colour. Recover dH/dP in view
 * space from the projected surface, also on mirrored and skinned UVs. */
function meniscus(height:N,normal:N):N {
  const dx=positionView.dFdx(),dy=positionView.dFdy();
  const r=cross(dy,normal),s=cross(normal,dx);
  const det=dot(dx,r);
  const slope=r.mul(height.dFdx()).add(s.mul(height.dFdy()))
    .mul(det.sign().div(max(1e-11,abs(det))));
  return normalize(normal.sub(slope.div(max(1,length(slope).mul(.956)))));
}

function coat(m:T.MeshPhysicalNodeMaterial,scene:T.Scene,skin:Skin):void {
  if (dressed.has(m)) return;
  const bank=filmFor(scene);
  const clock=bank.water;
  const rain=scene.userData.rain as RainState|undefined;
  const body=skin==='armour';
  // The gunmetal bodies are already in scene space. The projected arms
  // are not: their exposure is integrated from world-space sockets.
  if (body&&!rain) return;
  const source=body?rain!.rateNode.mul(rain!.exposure(positionWorld)):
    skin==='blade'?clock.z:clock.y;
  const b=profile(skin,clock,source);
  const dryNormal=m.clearcoatNormalNode??m.normalNode??n.materialNormal;
  const clear=m.clearcoatNode??float(m.clearcoat);
  const blur=m.clearcoatRoughnessNode??float(m.clearcoatRoughness);
  const rough=m.roughnessNode??n.materialRoughness;
  const film=source.mul(body?.244:skin==='blade'?.137:skin==='hilt'?.082:.159);
  const beads=b.wet.mul(.927).add(film).saturate();
  m.clearcoatNode=mix(clear,1,beads);
  m.clearcoatRoughnessNode=mix(blur,.037,beads);
  m.clearcoatNormalNode=meniscus(b.height,dryNormal);
  m.roughnessNode=mix(rough,max(.057,rough.mul(.47)),b.wet.mul(.618).add(film));
  // Only surfaces with an existing defined colour node are tinted;
  // unmodified glTF materialColor, vertex colours and opacity stay put.
  if (m.colorNode) {
    const original=m.colorNode as N;
    const tint=oneLess(min(.069,film.mul(.133).add(b.edge.mul(.037))));
    m.colorNode=body?original.mul(tint):vec4(original.rgb.mul(tint),original.a);
  }
  bank.variant[skin]++;dressed.add(m);
}

export function dressViewmodel(material:T.MeshPhysicalNodeMaterial,scene:T.Scene,region:Region):void {
  coat(material,scene,region);
}
export function dressArmour(material:T.MeshPhysicalNodeMaterial,scene:T.Scene):void {
  coat(material,scene,'armour');
}
