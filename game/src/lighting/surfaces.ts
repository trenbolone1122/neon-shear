/**
 * Shared metallic-roughness graph. Radiance goes through linear scene colour,
 * then the game's AO/bloom/grade path. No custom tone mapping or screen quad.
 * The reflective slab path is a second material so the reflection camera can
 * exclude water itself without dropping the street or making a recursion.
 */
import * as T from 'three/webgpu';
import * as nodes from 'three/tsl';
import { Skin } from '../world/fabricator';
import { bakeAlloys } from './foundry';
import { bakeLettering } from './letterpress';
import { bakeTenements } from './tenement';
import { bakeFlorets } from './florets';
import { makeGlass,roomLight,softInterior } from './glass';
import { FilmMaterial } from './water-film';
import { casterStencil } from './caster-stencil';
import { printed as printInk,railWater,discharge } from './optical-layers';
import { rainImpacts } from './impact-field';
import { wetMirror } from './mirror';
import { finishNodes } from '../perf/finishAtlas';
import type { RainState } from './weather';
import type { RibbonField } from './ribbons';
import wordSheet from './cjk/neon.png?url';

// TSL's dynamically generated operators are deliberately isolated in this file.
// No app state, physics or geometry contracts use dynamically typed math.
type Node=any;
const ts=nodes as Node;
const {Fn,If,vec2,vec3,vec4,float,texture,uv,uniform,positionWorld,normalWorldGeometry,
  screenUV,normalMap,cameraPosition,floor,sin,abs,dot,fract,normalize,mix,min,max,step,
  smoothstep,clamp,pow,length,sqrt}=ts;
const saturate=(x:Node)=>clamp(x,0,1);
const oneMinus=(x:Node)=>float(1).sub(x);
const tri=(x:Node)=>abs(fract(x).sub(.5)).mul(2);

/**
 * The woody skin has an axial coordinate (arc length, metres) and a
 * transported transverse coordinate (developed distance around the
 * stem). Each discontinuous course of lenticels goes AROUND, never
 * along the stem and never along a global projection direction.
 *
 * x: diffuse gain relative to the satin periderm, y: porous area,
 * zw: tangent slopes. Two raised lips share a dark open seam, with a
 * less distinct, undercut contact below. Compute all derivatives and
 * texture accesses before the fragment-local branch. Only the few
 * pixels of mature, in-focus wood need the individual islands.
 */
function lenticels(active:Node,st:Node,seed:Node,cork:Node,fine:Node,speckle:Node,dist:Node) {
  return Fn(()=>{
    const profile=vec4(0).toVar();
    const stepSize=abs(st.y.dFdx()).add(abs(st.y.dFdy())).toVar();
    const noise=vec3(cork,fine,speckle).sub(.5).toVar();
    const visible=oneMinus(smoothstep(.0027,.0094,stepSize))
      .mul(oneMinus(smoothstep(5.81,12.43,dist))).toVar();
    If(active.and(visible.greaterThan(.001)),()=>{
      // Courses are only a guide: perturb both the row as a whole
      // and the height of each pore. The centre stays inside its own
      // cell, avoiding a visible cut where two cells meet.
      const band=st.y.mul(47.633).add(seed.mul(.328))
        .add(noise.x.mul(.146)).add(noise.y.mul(.079));
      const row=floor(band);
      const shift=sin(row.mul(57.967).add(seed.mul(.647)));
      const around=st.x.mul(shift.mul(6.44).add(20.281)).add(shift.mul(14.073));
      const col=floor(around);

      // Hash integer cell addresses only. No world-space floating
      // point phase enters this hash as the observer passes the trunk.
      const input=vec3(col,row,seed).mul(vec3(.1031,.1030,.0973));
      const key=fract(input);
      const folded=key.add(dot(key,key.yxz.add(33.33)));
      const r=fract(folded.xxy.add(folded.yzz).mul(folded.zyx));
      const aspect=fract(r.x.mul(7.197).add(r.y.mul(.882)));
      const tilt=fract(r.y.mul(5.839).add(r.z.mul(.525))).sub(.5);
      const halfLength=r.z.mul(r.z).mul(.272).add(.093);
      const jitter=fract(r.y.mul(8.346).add(r.x)).sub(.5);
      const centre=fract(around).sub(.5).add(jitter.mul(float(.58).sub(halfLength)));
      const u=centre.div(halfLength);
      const u2=min(1,u.mul(u));
      const y=fract(band).sub(.5).add(shift.mul(.074)).add(r.y.sub(.5).mul(.357))
        .add(tilt.mul(centre).mul(.261)).add(noise.z.mul(.051))
        .add(u2.mul(tilt).mul(.081));
      const radius=aspect.mul(.086).add(.069).mul(oneMinus(u2.mul(.269)));
      const v=y.div(radius);
      // Integrate the sub-millimetre split before its two sides
      // collapse onto the same sample. The course melts away rather
      // than becoming a zebra fringe or a hard LOD threshold.
      const footprint=min(.62,stepSize.mul(18.119).div(radius));
      const density=smoothstep(.127,.38,r.x).mul(visible);
      const crumb=noise.y.mul(.156).add(noise.z.mul(.271));
      const end=oneMinus(smoothstep(.657,1.027,abs(u).add(crumb)));
      const weight=density.mul(end);
      const crest=oneMinus(smoothstep(float(.618).sub(footprint),float(1.054).add(footprint),
        abs(v).add(crumb))).mul(weight);
      const lip=smoothstep(.063,.418,abs(v.add(crumb)));
      const seam=oneMinus(lip).mul(crest).mul(oneMinus(footprint));
      const under=oneMinus(smoothstep(.091,.582,abs(v.add(1.096)))).mul(weight);
      const rough=crest.mul(.821).add(under.mul(.394));
      const lift=crest.mul(r.y.mul(.745).add(.769)).mul(noise.y.mul(1.132).add(1))
        .sub(seam.mul(1.454)).sub(under.mul(.639));
      const slope=clamp(v.mul(1.529),-1,1).mul(crest).mul(lip.mul(.511).sub(.206))
        .sub(under.mul(.139)).mul(oneMinus(footprint.mul(.634)));
      profile.assign(vec4(lift,rough,u.mul(crest).mul(.105),slope));
    });
    return profile;
  })();
}

function tile(tex:T.Texture,id:Node,st:Node,x:number,y:number,enabled:Node) {
  // Canvas textures carry a bottom left origin in the graph. Flip the page
  // selector, rather than the print or its words.
  const index=vec2(fract(id.div(x)).mul(x),float(y-1).sub(floor(id.div(x))));
  return printInk(enabled,tex,index.add(clamp(st,.009,.991)).div(vec2(x,y)));
}
/** The display is metre-registered across physical screen modules. Draw a
 * scrolling double fold, the rhombus of the inspection lifts and electrical
 * noise from real texture fields. LED gaps dissolve beyond resolving range. */
function railDisplay(st:Node,W:Node,id:Node,noise:Node,metro:Node,drops:Node,liquid:Node,clock:Node,dist:Node) {
  const heading=id.greaterThan(127).select(float(1),float(-1));
  const u=W.z.mul(heading).mul(.553).sub(clock.mul(.319)).sub(.332);
  const v=W.y.mul(.537).add(.413);
  const y=tri(v);
  const border=tri(u.add(y.mul(.327)));
  const mark=oneMinus(smoothstep(.116,.171,border)).mul(oneMinus(smoothstep(.643,.674,y)));
  const diamonds=tri(u.add(.361)).add(y.mul(.543));
  const badge=oneMinus(smoothstep(.018,.052,abs(diamonds.sub(.282))));
  const lines=oneMinus(smoothstep(.028,.067,abs(tri(v).sub(.783))));
  const rakes=step(.592,fract(u.mul(29.73).add(v.mul(16.32)))).mul(lines);
  const broken=smoothstep(.314,.61,noise.b.mul(.39).add(metro.r.mul(.63)).add(.165));
  const strip=step(.912,fract(W.y.mul(5.771).add(id.mul(.067))));
  const raster=mix(.839,1,strip).mul(mix(.397,1,broken));
  const retina=vec2(tri(st.x.mul(194)),tri(st.y.mul(177)));
  const spot=oneMinus(smoothstep(.649,.997,length(retina)));
  const pixels=mix(float(.836),spot,oneMinus(smoothstep(.266,1.72,dist)));
  const sweep=oneMinus(smoothstep(0,.147,tri(clock.mul(.362).add(v.mul(.31)))));
  const frame=oneMinus(smoothstep(.023,.062,abs(diamonds.sub(.398))));
  const body=mark.mul(1.13).add(badge.mul(1.077)).add(rakes.mul(.766)).add(frame.mul(.613)).add(.021);
  const runoff=smoothstep(.454,.697,liquid.x.mul(.58).add(liquid.y.mul(.273)).add(metro.b.mul(.261)));
  const sick=oneMinus(smoothstep(.29,.45,metro.r.mul(.469).add(noise.b.mul(.471))));
  const covered=saturate(runoff.mul(.586).add(sick.mul(.369)));
  const pepper=smoothstep(.469,.965,drops.b).mul(oneMinus(smoothstep(.82,6,dist)));
  const lens=pepper.mul(smoothstep(.566,.816,drops.g)).mul(body.mul(.233).add(.071));
  const emitter=body.mul(pixels).mul(raster).add(sweep.mul(.109)).add(strip.mul(.012));
  return emitter.mul(oneMinus(covered)).mul(oneMinus(pepper.mul(.441))).add(lens);
}


type Alloys=ReturnType<typeof bakeAlloys>;
type Ink={ letters:T.CanvasTexture; interiors:T.CanvasTexture; type:T.Texture; flowers:T.Texture };
function graph(pack:Alloys,ink:Ink,time:Node,plane:Node|null,rain?:RainState,ribbons?:RibbonField,
  footprint?:ReturnType<typeof wetMirror>['footprint']) {
  const mat=new FilmMaterial();
  mat.name=plane?'Slab / fresh rain':'Alloy / Galvanic';
  const {a,pigment}=finishNodes();
  const st=uv(),layer=floor(a.x.add(.49)),id=floor(a.z.add(.49));
  const W=positionWorld,N=normalWorldGeometry;
  const eye=cameraPosition.sub(W),view=normalize(eye);
  const test=(v:Skin)=>layer.equal(v);
  const asphalt=test(Skin.Asphalt).or(test(Skin.Road));
  const alloy=test(Skin.Alloy).or(test(Skin.Rust)).or(test(Skin.Serrated)).or(test(Skin.Grate)).or(test(Skin.Slats));
  const rubber=test(Skin.Rubber).or(test(Skin.Tar)).or(test(Skin.Carbon));
  const room=test(Skin.Room).or(test(Skin.Window));
  const track=test(Skin.Track);
  const glass=test(Skin.Glass).or(room).or(track);
  const tv=test(Skin.Television);
  const screen=test(Skin.Display).or(test(Skin.Blade)).or(tv);
  const matrix=test(Skin.Matrix),printedFace=test(Skin.Typeface).or(matrix);
  const decal=test(Skin.Decal);
  const cluster=test(Skin.Floret),petal=test(Skin.Petal).or(cluster),bark=test(Skin.Bark);
  const bank=test(Skin.Bank),runoff=test(Skin.Runoff),oil=test(Skin.Streak);
  const pigmentFamily=asphalt.or(bark).select(2,alloy.select(1,rubber.select(3,0)));
  const edge=step(1.5,a.w);
  const occ=a.w.sub(edge.mul(2));
  const wallUv=vec2(W.x.add(W.z),W.y);
  const ground=W.xz;
  const coord=mix(wallUv,ground,smoothstep(.59,.92,abs(N.y)));
  const macro=texture(pack.fields,coord.mul(.061).add(vec2(.74,.43)));
  // The bark is untwisted and measured on the curved stem. Register
  // two levels of the existing isotropic noise on that surface. Span
  // the longer axis around the stem to keep the fibres horizontal.
  // There is no projection along the viewing ray, added map or sample.
  const metroSite=coord.mul(vec2(.29,.32));
  const plateSite=coord.mul(vec2(.815,.813)).add(vec2(.4,.3));
  const corkSite=st.mul(vec2(1.542,3.628)).add(a.z.mul(.139)).add(vec2(.149,.833));
  const grainSite=st.mul(vec2(4.237,7.128)).add(a.z.mul(.295)).add(vec2(.439,.327));
  const metro=texture(pack.fields,plane?metroSite:
    bark.select(corkSite,metroSite));
  const structure=texture(pack.fields,plane?plateSite:
    bark.select(grainSite,plateSite));
  const textureKey=plane?id:a.z;
  const stBase=asphalt.select(ground.mul(.345),bark.select(st.mul(vec2(1.331,1.159)),
    st.add(textureKey.mul(.0983))));
  const color=texture(pack.colors,stBase).depth(pigmentFamily);
  const finish=texture(pack.surface,stBase).depth(pigmentFamily);
  const detail=texture(pack.surface,stBase.mul(5.822).add(vec2(.11,.23))).depth(pigmentFamily);
  const drops=texture(pack.drops,coord.mul(1.36));
  const fade=oneMinus(smoothstep(4,27,length(eye)));
  const streak=smoothstep(.55,.96,metro.g.mul(.63).add(macro.g.mul(.41)).add(structure.b.mul(.13)));
  const dirt=smoothstep(.47,.91,macro.b.mul(.48).add(metro.r.mul(.39)).add(structure.b.mul(.26)));
  const scuff=oneMinus(smoothstep(.11,.47,drops.a.add(structure.b.mul(.29))));
  const scratch=clamp(edge.mul(.21).add(scuff).add(edge.mul(metro.b).mul(.33)),0,.87);
  const oxidized=mix(vec3(1),vec3(.47,.295,.14),streak.mul(.65).add(dirt.mul(.27)));
  const variation=metro.r.mul(.21).add(macro.a.mul(.26)).add(.74);
  const raw=mix(color.rgb.mul(pigment).mul(variation).mul(oxidized),vec3(.36,.385,.39),scratch);
  // Interleaved spray sheets and folded geometric outer petals share a
  // dielectric finish. The stems and pollen retain their own pigmentation.
  // Backlighting is a soft, directionally wrapped scatter on the petals,
  // not additive blending, a glass pane or another point lamp.
  const spray=plane?vec4(1):tile(ink.flowers,id,st,2,2,cluster);
  // The mip filter integrates *covered area*, not transparent black.
  // Restore tangent normal and tissue profile only after filtering.
  // B traces the same reflectance ramp as the physical petal mesh:
  // spur -> calyx -> rose disc -> half-open pink -> open pale lip.
  const relief=spray.rgb.div(max(.309,spray.a));
  const tissue=relief.b;
  const petaloid=smoothstep(.164,.318,tissue);
  const opening=smoothstep(.271,.717,tissue);
  const warm=mix(vec3(.741,.306,.369),vec3(1),opening);
  const tint=mix(warm,vec3(1.052,.842,.349),smoothstep(.954,.993,tissue));
  const fibre=mix(vec3(.167,.127,.086),tint,petaloid).mul(tissue.mul(.868).add(.291));
  // Fine, branching veins on the *real* petal. The u coordinate follows
  // the petal's transverse direction, not world-up or the building UVs.
  const sheet=test(Skin.Petal).and(id.equal(1));
  const petalV=st.y.mul(.793).add(.249);
  const rib=st.x.sub(.5).div(max(.19,petalV)).mul(7.37).add(sin(st.y.mul(7.41)).mul(.119));
  const leaning=rib.mul(2.4).add(sin(st.y.mul(16.17).add(rib.mul(1.323))).mul(.128));
  const close=oneMinus(smoothstep(.274,1.846,length(eye)));
  const fine=oneMinus(smoothstep(.013,.198,tri(leaning)));
  const veins=oneMinus(smoothstep(.019,.223,tri(rib))).add(fine.mul(.518))
    .mul(oneMinus(smoothstep(.31,.967,st.y))).mul(close);
  const rippled=sin(rib.mul(5.61).add(sin(leaning.mul(3.024)).mul(.218)));
  const silk=rippled.mul(.024).mul(close).add(1).mul(finish.b.mul(.108).add(.958));
  const capillary=vec3(1).sub(vec3(.046,.204,.141).mul(veins));
  const pearl=pigment.mul(silk).mul(capillary);
  const flowerInk=plane?pigment:cluster.select(fibre.mul(pigment),sheet.select(pearl,pigment));
  const thin=plane?undefined:petal.select(cluster.select(petaloid.mul(opening.mul(.659).add(.325)),
    sheet.select(.988,id.equal(2).select(.35,.456))),0);

  // Broad waves, eroded margins, pore-level breakup. A puddle can continue
  // over several separately manufactured slabs with unrelated UV scales.
  const noise=macro.r.mul(.416).add(metro.a.mul(.315)).add(metro.b.mul(.113)).add(structure.r.mul(.119))
    .add(structure.b.mul(.091)).add(drops.a.mul(.048)).sub(dirt.mul(.097));
  const pool=smoothstep(.455,.57,noise);
  const flooded=runoff.select(float(.99),asphalt.select(smoothstep(.471,.607,noise),test(Skin.Pavement).select(pool,bank.select(pool.mul(.78).add(.142),pool.mul(.46)))));
  // Inner bark is porous. Water beads collect on the ridges rather
  // than coating the tree like polished metal or an asphalt puddle.
  const rainFilm=bark.select(pool.mul(.069).add(.024),flooded);
  const wet=plane?rainFilm:petal.select(pool.mul(.048).add(.05),rainFilm);
  const glossy=glass.or(screen).or(printedFace).or(test(Skin.Tube));
  const alloyRough=glossy.select(float(.093).add(dirt.mul(.19)),max(.119,finish.b.add(dirt.mul(.09)).sub(scuff.mul(.17))));
  const islands=plane?vec4(0):lenticels(bark.and(id.greaterThan(8)),st,id,
    metro.b,structure.b,detail.b,length(eye));
  const satin=structure.b.mul(.099).add(metro.b.mul(.047)).add(.493)
    .add(islands.y.mul(.218));
  const rough=plane?alloyRough:petal.select(metro.b.mul(.14).add(.633),
    bark.select(satin,alloyRough));
  const metal=glass.select(.37,screen.select(.27,mix(finish.a,.96,scratch)));
  const grip=test(Skin.Caution);
  const hazard=step(.485,fract(st.x.mul(3).add(st.y.mul(2))));
  // Texturing the columns and beams separately from the housing allows
  // streaks below a ledge to continue uninterrupted across its panel joint.
  const scour=smoothstep(.318,.794,metro.g.mul(.712).add(structure.g.mul(.361)));
  const wash=mix(vec3(.447,.283,.203),vec3(.12,.173,.194),step(.461,macro.r));
  const facade=raw.mul(mix(vec3(1),wash,scour.mul(.674)));
  const wall=room.select(vec3(.017,.035,.056).mul(variation),
    test(Skin.Facade).select(facade,grip.select(raw.mul(mix(.034,1,hazard)),raw)));
  // Muted ash-grey islands in the outer skin. A slightly warmer cork
  // lip and its tiny occluded seam carry far more contrast than the
  // fine grain. No red or pink glaze to imitate the garden lanterns.
  const lichen=smoothstep(.591,.742,metro.r.mul(.621).add(structure.b.mul(.329))
    .add(finish.b.mul(.159)));
  const grain=structure.b.mul(.316).add(color.r.mul(.389)).add(detail.b.mul(.498)).add(.442);
  const cork=pigment.mul(mix(vec3(.907,.897,.887),vec3(1.548,1.612,1.471),lichen))
    .mul(grain).mul(max(.21,islands.x.add(1)))
    .mul(mix(vec3(1),vec3(1.157,1.027,.879),islands.y));
  const paint=plane?wall:bark.select(cork,wall);
  const printedInk=screen.or(decal).or(test(Skin.Poster));
  const emissions=tile(ink.letters,test(Skin.Blade).select(float(13),id),st,4,8,printedInk);
  const glyph=printInk(printedFace,ink.type,st).a;
  const cell=fract(st.mul(vec2(1296,972))).sub(.5);
  const bucket=oneMinus(smoothstep(.285,.458,length(cell)));
  const dots=matrix.select(mix(.57,bucket,fade),float(1));
  const lettering=pigment.mul(glyph).mul(dots);
  const lacquer=petal.select(flowerInk,printedFace.select(lettering.mul(.17).add(.006),
    screen.select(emissions.rgb.mul(.097),decal.or(test(Skin.Poster)).select(emissions.rgb.mul(pigment),track.select(paint.mul(.07),paint)))));
  const grooves=test(Skin.Slats).select(step(.37,fract(st.y.mul(18))),
    test(Skin.Grate).select(max(step(.41,fract(st.y.mul(14))),step(.75,fract(st.x.mul(9)))),float(1)));
  const polished=alloy.select(.74,.92);
  mat.colorNode=lacquer.mul(occ).mul(mix(.28,1,grooves)).mul(mix(1,.44,wet)).mul(polished);
  const impact=rain?rainImpacts(rain,W,N,wet,time,length(eye)):vec4(0);
  const scatter=impact.z.mul(wet.mul(.653).add(.347));
  mat.roughnessNode=clamp(mix(rough,float(.067).add(structure.b.mul(.074)),wet).add(scatter),.068,.91);
  mat.metalnessNode=petal.or(bark).select(0,mix(metal,0,wet.mul(.67)));
  mat.aoNode=occ.mul(color.a).mul(oneMinus(dirt.mul(.22))).mul(mix(.59,1,grooves));
  // The oil wash cuts away to an irregular outline rather than a flat
  // opaque card. UV-X descends along the swept bank; capillary edges,
  // pits and drips use the global field and local gradient together.
  const fringe=tri(st.x).mul(.26).add(tri(st.y).mul(.371));
  const oilMask=structure.r.mul(.21).add(metro.g.mul(.39)).add(macro.b.mul(.32)).sub(fringe);
  // At an oblique angle the near petals of an umbel obscure the back
  // row. Reduce the area continuously from the outside in. A vanishing
  // projected area can no longer produce a needle hundreds of texels
  // long. No ordered blending, moving vertices or extra sampling.
  const patchUV=id.equal(3).select(fract(st.mul(2)),st);
  const span=patchUV.sub(.5).mul(2);
  const aperture=plane?float(1):smoothstep(.184,.369,abs(dot(N,view)).sub(dot(span,span).mul(.278)));
  const area=plane?spray.a:spray.a.mul(aperture);
  mat.maskNode=decal.not().or(emissions.a.mul(color.a).sub(scuff.mul(.65)).sub(dirt.mul(.68)).greaterThan(.36))
    .and(oil.not().or(oilMask.greaterThan(.103)))
    .and(cluster.not().or(area.greaterThan(.309)));
  mat.maskShadowNode=casterStencil(pack,ink.letters,a,st,coord,plane?undefined:ink.flowers);

  const beads=drops.rg.sub(.5).mul(fade).mul(bark.select(.071,rubber.select(.19,.39)));
  const base=finish.xy.sub(.5).add(detail.xy.sub(.5).mul(.43).mul(fade));
  const stone=base.mul(glossy.select(.24,asphalt.select(.84,.73)));
  const ridges=vec2(metro.b,structure.b).sub(.5).mul(vec2(.056,.119)).add(islands.zw);
  const coarse=plane?stone:bark.select(base.mul(.538).add(ridges),stone);
  const ripples=impact.xy;
  // Gravity supplies a steady material coordinate on every bend,
  // including those that reverse the world's X/Z axes. A sliding phase
  // in +Y means highlights travel down the slope as time increases.
  const shifted=bank.or(oil).or(runoff);
  let bed=shifted.select(vec2(W.x.add(W.z.mul(.641)),W.y.negate()),ground);
  let lane=float(0);
  if(plane&&rain) {
    // Negative coordinates and turns use the actual gradient stamped
    // into the slab, not the camera or the texture's UV handedness.
    // Speed between channels: .1394 / (.21 * .882) = .75 metres/s.
    // Use a decimetre-scale field for reflection displacement. Minute
    // variation belongs on the specular normal, NOT on the mirror ray.
    const course=floor(a.z.sub(id).mul(16).add(.49));
    const axial=course.lessThan(2.5);
    const sense=course.equal(1).or(course.equal(3)).select(1,-1);
    const along=axial.select(W.x,W.z).mul(sense);
    const cross=axial.select(W.z,W.x);
    const flow=vec2(cross.mul(.158).add(macro.g.mul(.073)),along.mul(.882));
    const graded=course.greaterThan(.5);
    bed=graded.select(flow,bed);
    const catchment=rain.exposure(W).mul(rain.rateNode);
    const thread=macro.g.mul(.371).add(macro.r.mul(.414)).add(macro.b.mul(.349));
    const ribbons=smoothstep(.437,.821,thread);
    lane=graded.select(ribbons.mul(.692).add(.106).mul(catchment),0);
  }
  const flowTime=plane?time.mul(.2):time;
  const frontWater=texture(pack.fields,vec2(bed.x.mul(1.279),bed.y.mul(.21).sub(flowTime.mul(.697)))
    .add(macro.rg.mul(plane?.029:.157)));
  const stream=(plane?frontWater.level(5.23):frontWater).rg.sub(.5);
  const backWater=texture(pack.fields,vec2(bed.x.mul(3.706),bed.y.mul(.47).sub(flowTime.mul(1.638)))
    .add(stream.mul(plane?.091:.243)));
  const skimmer=(plane?backWater.level(5.84):backWater).gb.sub(.5);
  const current=stream.mul(plane?.174:.198).add(skimmer.mul(plane?.069:.137));
  const rill=plane?current.mul(lane):runoff.select(current,bank.select(current.mul(.123),vec2(0)));
  const water=vec2(structure.r,metro.b).sub(.5).mul(.028).add(ripples).add(rill);
  const specimen=plane?coarse.mul(.12).add(beads.mul(.314)):
    cluster.select(relief.rg.sub(.5).mul(.984).add(beads.mul(.043)),
      coarse.mul(.044).add(beads.mul(.155)).add(sheet.select(
        vec2(rippled.mul(.041),fine.mul(.027)).mul(close),vec2(0))));
  const slopes=petal.select(specimen,
    mix(coarse.add(beads).add(ripples.mul(.497)),water,wet.mul(.947)));
  mat.normalNode=normalMap(vec3(slopes.add(.5),1),vec2(1));
  const continuity=smoothstep(.336,.714,structure.g.mul(.42).add(metro.b.mul(.197))
    .add(drops.a.mul(.227)).add(skimmer.y.mul(.162)).add(.129));
  const broken=continuity.mul(.758).add(.167).mul(oneMinus(dirt.mul(.281))).mul(clamp(oneMinus(impact.w),.647,1.171));
  // A wet coating recaptures some of the diffuse flux scattered out of
  // the underlying porous surface. The two facing banks form a light
  // well; light reflected upwards by one bank falls onto the other.
  // This is not a mirror image of any fill lamp and cannot follow the eye.
  const well=bank.or(runoff).or(oil);
  const paved=asphalt.or(test(Skin.Pavement));
  const soak=well.select(wet.mul(2.603).add(1.589),paved
    .select(wet.mul(.842).add(.728),glossy.select(.565,wet.mul(.501).add(.973))));
  const sheen=track.select(.00396,glass.select(.00338,paved.select(.00063,
    alloy.select(.00139,test(Skin.Panel).or(test(Skin.Facade)).select(.00084,0)))));
  mat.weathering(wet,broken,false,soak,sheen.mul(wet.mul(.656).add(.672)),thin);

  const pulse=sin(time.mul(15.7).add(W.x)).mul(sin(time.mul(24.17).add(a.z))).mul(.024).add(.963);
  const scan=oneMinus(smoothstep(.959,.999,fract(st.y.add(time.mul(.19)).add(a.z.mul(.27)))).mul(.143));
  const flash=sin(time.mul(8.431).add(W.z.mul(.11))).mul(sin(time.mul(13.871).add(a.z)));
  const printed=emissions.rgb.mul(scan).mul(tv.select(flash.mul(.236).add(.874),float(1)));
  const radiance=printedFace.select(lettering.mul(scan),screen.select(printed.mul(pigment),decal.select(emissions.rgb.mul(pigment),pigment)));
  const inside=plane?vec3(0):roomLight(ink.interiors,st,view,N,W,id,test(Skin.Window),room,
    pigment,drops,dirt,time,pack.fields);
  const trace=(liquid:Node)=>railDisplay(st,W,id,structure,metro,drops,liquid,time,length(eye));
  const interior=plane?vec3(1):softInterior(st,a.z,test(Skin.Indoor),time);
  const front=abs(dot(N,view));
  const skylight=clamp(N.y.mul(.25).add(.759),.511,1.018);
  const scatterLight=flowerInk.mul(oneMinus(front).mul(.237).add(.884)).mul(macro.g.mul(.218).add(.854))
    .mul(petal.select(skylight.mul(occ),1));
  // Hot stock uses the same two advected runoff samples as the wet
  // normal. Its front-facing core is hotter than the angular edges.
  // Detail 53 is reserved for flowing metal; other liquid fragments,
  // street lamps and the painted bars keep their former exact value.
  // No new sample, texture unit, pass, shadow or per-source light.
  const pouring=runoff.and(id.equal(53));
  const wave=stream.x.mul(.629).add(skimmer.y.mul(.472)).add(skimmer.x.mul(.236));
  const hotCore=smoothstep(.351,1.049,front.add(wave));
  const anneal=mix(vec3(1.271,.403,.183),vec3(1.771,1.517,1.143),hotCore);
  const thermal=pouring.select(radiance.mul(anneal),radiance);
  const ordinary=room.select(inside,petal.select(scatterLight,thermal.mul(interior)));
  const liquid=railWater(track,pack.fields,W,time);
  const grade=(luminous:Node)=>{
  // Boost the emitting gas and phosphors upstream of the HDR blur. Pure
  // white practicals do not get the coloured-tube lift; this keeps the
  // fan and service fluorescents from stealing contrast from a sign.
  // Restore the hue of the sub-dominant channels before ACES rolls off
  // the dominant one. Unlike a saturation grade on the final framebuffer,
  // this leaves weather, traffic barriers, windows and dark base paint alone.
  const peak=max(luminous.r,max(luminous.g,luminous.b));
  const low=min(luminous.r,min(luminous.g,luminous.b));
  const dyed=smoothstep(.046,.777,peak.sub(low).div(max(.027,peak)));
  const gas=test(Skin.Tube);
  const display=test(Skin.Display).or(test(Skin.Blade));
  const gain=track.select(float(1.536),printedFace.select(float(1.797),
    display.select(float(1.528),gas.select(dyed.mul(.956).add(1.027),float(1)))));
  const strength=track.select(.123,printedFace.select(.162,display.select(.155,gas.select(.177,0))));
  // Red gas is easily pushed to pale amber by even a small amount of
  // green once ACES compresses the heated core. Give rose phosphors a
  // separate spectral response, not a global grade. Preserve primary
  // channel flux and all near-white lettering. Red + blue still mix to
  // fuchsia, while the secondary green tail falls away much faster.
  const ratio=luminous.div(max(.001,peak));
  const rose=smoothstep(.59,.956,ratio.r).mul(oneMinus(smoothstep(.066,.337,ratio.g))).mul(dyed);
  const bias=track.select(float(.971),display.select(float(.943),gas.select(float(.853),float(0))));
  const absorption=vec3(0,oneMinus(ratio.g),oneMinus(ratio.b).mul(track.select(.43,.326)));
  const phosphor=vec3(1).sub(absorption.mul(rose).mul(bias));
  const compressed=max(vec3(0),luminous.sub(low.mul(dyed).mul(strength))).mul(phosphor);
    return compressed.mul(a.y).mul(gain).mul(pulse);
  };
  const glow=discharge(a.y.notEqual(0),track,liquid,trace,ordinary,pigment,grade);
  let output=glow.add(lacquer.mul(.018).mul(occ));
  if(ribbons&&!plane) {
    const upward=N.y.greaterThan(.578);
    const plate=test(Skin.Panel).or(test(Skin.Grate)).or(test(Skin.Ceramic)).or(asphalt);
    const accepts=well.or(track).or(plate.and(upward));
    const film=track.select(wet.mul(.83).add(.392),plate.select(wet.mul(1.32).add(.083),wet));
    const veins=structure.rg.sub(.5).mul(.039).add(skimmer.mul(.064));
    const distortion=veins.add(slopes.mul(.109)).add(ripples.mul(.873));
    const cut=smoothstep(.219,.83,drops.a.mul(.446).add(structure.r.mul(.329)).add(skimmer.y.mul(.311)));
    const interruption=broken.mul(cut.mul(.893).add(.607));
    output=output.add(ribbons.streaks(accepts,film,interruption,distortion));
  }
  if (plane) {
    // All planar lookups use the inverted horizontal coordinate of the real
    // reflection camera. Water, asphalt and rough aggregate scatter differently.
    const facing=saturate(dot(N,view));
    const fresnel=pow(oneMinus(facing),3.6).mul(.55).add(.073);
    // Surface grain and microfacet beads scatter the specular lobe;
    // they must not jitter the projected sign lettering. Distort using
    // the continuous velocity field and the analytic capillary crests
    // only, then approach a six-pixel radius without hard clipping.
    const longWave=macro.bg.sub(.5).mul(.023).add(rill);
    const ray=longWave.add(ripples.mul(.587)).mul(vec2(.087,.102));
    const reach=ray.mul(vec2(314.75,176.99));
    const distortion=ray.div(sqrt(dot(reach,reach).add(1)));
    plane.uvNode=clamp(screenUV.flipX().add(distortion),.001,.999);
    if(footprint)plane.uvNode=plane.uvNode.mul(footprint.fraction).add(footprint.offset);
    plane.levelNode=mix(float(3.55).add(rough.mul(1.4)),float(.32).add(metro.b.mul(.71)),wet).add(scatter.mul(5.381));
    // At half size the equivalent real-world lobe spans one fewer mip.
    // Preserve the half-level floor on polished rain film. Native mirrors
    // take the original expression with no extra shader node or sampler.
    if(footprint)plane.levelNode=max(footprint.floor,plane.levelNode.add(footprint.bias));
    const falloff=oneMinus(smoothstep(.012,.31,abs(plane.targetLevel.sub(W.y))));
    // A capillary crest changes the solid angle subtended by the reflected
    // filament. Keep it a multiplicative, signed response to the captured
    // illumination. No fake ring, billboard or lamp is drawn on the floor.
    const convergence=clamp(oneMinus(impact.w.mul(1.548)),.281,1.926);
    const reflection=plane.rgb.mul(fresnel.add(wet.mul(.241))).mul(mix(.164,.958,wet)).mul(falloff)
      .mul(convergence);
    output=output.add(reflection);
  }
  mat.emissiveNode=output;
  return mat;
}

export async function loadWordSheet() {
  const atlas=await new T.TextureLoader().loadAsync(wordSheet);
  atlas.name='Approved shop lettering / Noto CJK';
  atlas.anisotropy=8;atlas.colorSpace=T.NoColorSpace;
  return atlas;
}
export function createSurfaces(seed:number,type:T.Texture,rain?:RainState,ribbons?:RibbonField,prepared?:Alloys) {
  const maps=prepared??bakeAlloys(seed);
  const ink={ letters:bakeLettering(seed), interiors:bakeTenements(seed),flowers:bakeFlorets(seed),type };
  const time=uniform(0),reflect=wetMirror();
  const glass=makeGlass(maps,time,rain);
  const material=graph(maps,ink,time,null,rain,ribbons);
  const road=graph(maps,ink,time,reflect.node,rain,undefined,reflect.footprint);
  return { material,road,glass,time,maps,reflect,
    elevation(y:number) {reflect.level.value=y;},
    dispose() {
      material.dispose();road.dispose();glass.dispose();maps.dispose();ink.letters.dispose();ink.interiors.dispose();
      ink.flowers.dispose();type.dispose();reflect.dispose();
    },
  };
}
