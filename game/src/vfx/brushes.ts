import * as T from 'three/webgpu';
import * as TSL from 'three/tsl';
import { Rng } from 'kiln-engine';
import { transmit } from './transmission';

/** All colours are HDR linear. Coverage and emitted radiance remain
 * independent: a dark flake hides the background, a filament does not.
 * The two banks share a vertex format and can be pre-warmed on load. */
export const Brush={
  Needle:0, Coal:1, Glint:2, Diffraction:3, Blob:4, Plasma:5, Edge:6, Arc:7,
  Digit:8, Pulse:9, Warning:10, Fan:11,
  Cloud:12, Drop:13, Ceramic:14, Oil:15, Spill:16, Ash:17, Ripple:18, Shard:19, Vent:20,
  Petal:21,ContactShade:22,Scorch:23,Crown:24,
} as const;
export type BrushId=typeof Brush[keyof typeof Brush];
type F=any;
const n=TSL as F;
const {vec2,vec3,vec4,float,abs,smoothstep,clamp,mix,min,max,sin,cos,exp,length,step,
  dot,fract,floor,attribute,texture,Fn,If}=n;

/** Four continuous, differently scaled, toroidal noise fields. Moving
 * samples do not encounter a tile edge, premultiplication, network fetch
 * or platform-dependent random function. */
export function noiseTile(rng:Rng):T.DataTexture {
  const width=256;
  const texels=new Uint8Array(width*width*4);
  const curves=[7,19,47,109];
  const ease=(x:number)=>x*x*x*(x*(x*6-15)+10);
  const lerp=(x:number,a:number,b:number)=>a+x*(b-a);
  for (let k=0;k<4;k++) {
    const f=curves[k],a=new Float32Array(f*f);
    for (let i=0;i<a.length;i++) a[i]=rng.next();
    for (let y=0;y<width;y++) {
      const v=y*f/width,fy=Math.floor(v),p=fy*f,q=((fy+1)%f)*f;
      const ty=ease(v-fy);
      for (let x=0;x<width;x++) {
        const u=x*f/width,fx=Math.floor(u),nx=(fx+1)%f,tx=ease(u-fx);
        const value=lerp(ty,lerp(tx,a[p+fx],a[p+nx]),lerp(tx,a[q+fx],a[q+nx]));
        texels[(x+y*width)*4+k]=Math.round(value*255);
      }
    }
  }
  const map=new T.DataTexture(texels,width,width,T.RGBAFormat,T.UnsignedByteType);
  map.wrapS=map.wrapT=T.RepeatWrapping;
  map.minFilter=map.magFilter=T.LinearFilter;
  map.name='Shear / periodic turbulence';
  map.needsUpdate=true;
  return map;
}
const sat=(x:F)=>clamp(x,0,1);
const fall=(x:F,start:F,end:F)=>float(1).sub(smoothstep(start,end,x));
const gauss=(p:F,k:number)=>exp(p.mul(p).mul(-k));

/** The combat hard-particle, trail and slash GLSL families have been
 * adapted to TSL. Interpolated ribbon coordinates describe cumulative
 * age and physical width; the turbulence sticks to the slash trajectory,
 * not a rectangular image floating in front of the camera. */
export function brushMaterial(tile:T.DataTexture,volume:boolean,scene:T.Scene):T.MeshBasicNodeMaterial {
  const mat=new T.MeshBasicNodeMaterial({
    transparent:true,depthTest:true,depthWrite:false,side:T.DoubleSide,
    blending:T.CustomBlending,blendEquation:T.AddEquation,
    blendSrc:T.OneFactor,blendDst:T.OneMinusSrcAlphaFactor,
    blendSrcAlpha:T.OneFactor,blendDstAlpha:T.OneMinusSrcAlphaFactor,
    fog:false,
  });
  mat.forceSinglePass=true;
  mat.name=volume?'Shear / vapour and fragments':'Shear / arc light';
  const field=(uv:F)=>texture(tile,uv).level(0);
  mat.fragmentNode=Fn(()=>{
    const uv=attribute('uv','vec2');
    const ink=attribute('flux','vec4'),data=attribute('shape','vec4');
    const age=data.y,seed=data.z;
    const style=data.x;
    const power=data.w;
    const tag=(q:number)=>abs(style.sub(q)).lessThan(.5);
    const radiance=vec3(0).toVar();
    const cover=float(0).toVar();
    const p=uv.mul(2).sub(1);
    const k=length(p),u=uv.x,v=uv.y;
    const col=ink.rgb;
    const heat=mix(col,vec3(1,.974,.902),.514);
    if (!volume) {
      If(tag(Brush.Needle),()=>{
        // A tapered wake ending in a tiny, much hotter moving tip.
        const width=smoothstep(0,.49,u).mul(.694).add(.184);
        const y=abs(p.y).div(width);
        const env=u.pow(1.34).mul(fall(u,.935,1));
        const core=gauss(y,32);
        const tail=gauss(y,4.93).mul(.43);
        const head=gauss(u.sub(.81),128).mul(gauss(y,12));
        const warm=mix(col.mul(.53),heat,core.mul(fall(age,.11,.88)));
        radiance.assign(warm.mul(core.mul(2.41).add(tail)).mul(env).add(heat.mul(head).mul(1.366)));
      });
      If(tag(Brush.Coal),()=>{
        const burn=sin(age.mul(24).add(seed.mul(94))).mul(.243).add(.823);
        const point=gauss(k,31),halo=gauss(k,5);
        radiance.assign(col.mul(halo.mul(.556).add(point.mul(1.543))).add(heat.mul(point)).mul(burn));
      });
      If(tag(Brush.Glint),()=>{
        const f=gauss(p.y,163).mul(gauss(p.x,4.1)).add(gauss(p.x,369).mul(gauss(p.y,7.9)));
        radiance.assign(heat.mul(f.mul(.681)).add(col.mul(gauss(k,11.1))));
      });
      If(tag(Brush.Diffraction),()=>{
        // The bright flash forms a short slit across one axis, with a
        // second ghost streak offset above it and two asymmetric half-rays.
        const slit=gauss(p.y,1178).mul(gauss(p.x,2.731));
        const secondary=gauss(p.y.add(.081),3741).mul(gauss(p.x.sub(.183),8.782));
        const ball=gauss(length(p.mul(vec2(6.42,1))),7.83);
        const corona=gauss(length(p.mul(vec2(3.52,1))),4.5);
        const prong=gauss(p.x.add(p.y.mul(.071)),6424).mul(gauss(p.y,4.762));
        radiance.assign(heat.mul(slit.add(prong.mul(.41)).add(ball.mul(2.62)))
          .add(col.mul(corona.mul(.486).add(secondary.mul(.255)))));
      });
      If(tag(Brush.Blob),()=>{
        const d=k.add(sin(p.y.mul(16).add(seed.mul(69))).mul(.05));
        const core=fall(d,.19,.47);
        radiance.assign(col.mul(fall(d,.32,.937)).add(heat.mul(core.mul(fall(age,.1,.8)))));
      });
      If(tag(Brush.Plasma),()=>{
        const a=abs(p.y);
        const modulation=sin(u.mul(37).add(seed.mul(41)).sub(age.mul(29))).mul(.51).add(.49);
        const line=gauss(a,101).add(gauss(a,14).mul(.52));
        const corona=gauss(a,3.77).mul(.111);
        radiance.assign(heat.mul(line.mul(.692)).add(col.mul(corona.add(line.mul(modulation.mul(.589).add(.748))))));
      });
      If(tag(Brush.Edge),()=>{
        const flicker=field(vec2(u.mul(.68).add(seed),v.mul(.32).sub(age.mul(.04))));
        const warp=flicker.xy.sub(.5).mul(.071);
        const streak=field(vec2(u.mul(.237),v.mul(.493)).add(warp).add(seed)).y;
        const hair=field(vec2(u.mul(.154).add(seed),v.mul(.591))).w;
        const along=u.pow(1.692);
        const keep=v.mul(.56).add(along.mul(.87)).add(flicker.z.mul(.46)).sub(age.mul(.67));
        const body=smoothstep(.34,.757,keep).mul(smoothstep(.02,.38,v));
        const edge=float(1).sub(v);
        const leader=gauss(edge,5376);
        const ghost=gauss(v.sub(.61).sub(sin(u.mul(3.43).add(seed)).mul(.061)),1283);
        const filaments=streak.mul(.537).add(hair.mul(hair).mul(.471)).add(.131);
        const hot=mix(col,vec3(1),.78);
        const brush=col.mul(v.pow(1.481)).mul(filaments).mul(.322);
        const back=exp(edge.mul(-21)).mul(.834).add(exp(edge.mul(-4.46)).mul(.174));
        radiance.assign(brush.add(col.mul(back)).add(hot.mul(leader.mul(3.81).add(ghost.mul(.449))))
          .mul(body).mul(along).mul(fall(age,.37,1)));
      });
      If(tag(Brush.Arc),()=>{
        const f=field(vec2(u.mul(.781).add(seed),p.y.mul(.267).add(age.mul(.014))));
        const r=abs(p.y).add(f.g.sub(.5).mul(power));
        const dash=step(.442,f.b);
        const core=gauss(r,116);
        const glow=gauss(r,6.73);
        radiance.assign(col.mul(glow.mul(.464).add(core.mul(1.227))).add(heat.mul(core).mul(dash.add(.976))));
      });
      If(tag(Brush.Digit),()=>{
        const seg=fract(u.mul(4.1).add(seed));
        const width=fall(abs(p.y),.47,.923);
        const mark=step(.28,seg).mul(step(.236,v));
        radiance.assign(col.mul(mark.mul(.513).add(.521)).mul(width));
      });
      If(tag(Brush.Pulse),()=>{
        const d=abs(p.y);
        const wave=sin(u.mul(55).add(age.mul(19))).mul(.5).add(.5);
        const tick=step(.84,fract(u.mul(84)));
        const a=gauss(d,92).mul(1.52).add(gauss(d,7.5).mul(.384));
        const b=gauss(d.sub(.65),145).mul(tick.mul(.76));
        radiance.assign(col.mul(a.add(b)).mul(wave.mul(.23).add(.812)));
      });
      If(tag(Brush.Warning),()=>{
        const side=abs(p.y);
        const dash=step(.25,fract(u.mul(18).sub(age.mul(2.13))));
        const ticks=step(.85,fract(u.mul(66)));
        const main=gauss(side,156).mul(.828);
        const broken=gauss(side.sub(.471),212).mul(dash).mul(.781);
        radiance.assign(col.mul(main.add(broken).add(gauss(side,4.2).mul(ticks.mul(.44).add(.16)))));
      });
      If(tag(Brush.Fan),()=>{
        const d=abs(p.y);
        const tu=smoothstep(0,.08,u).mul(fall(u,.64,1));
        radiance.assign(col.mul(fall(d,.1,1).mul(.173).add(gauss(d.sub(.916),394).mul(.692))).mul(tu));
      });
    } else {
      If(tag(Brush.Cloud).or(tag(Brush.Vent)),()=>{
        const q=p.mul(.219).add(seed).sub(vec2(age.mul(.063),age.mul(.293)));
        const w=field(q);
        const a=field(q.add(w.xy.sub(.5).mul(.218)).add(vec2(.161,.581)));
        const f=dot(a,vec4(.417,.302,.201,.08));
        const scalar=smoothstep(.074,.816,f.sub(k.mul(k).mul(.538)).add(.201));
        const wisps=fall(k,.337,1).mul(scalar).mul(a.a.mul(.281).add(.755));
        const opacity=wisps.mul(.686);
        radiance.assign(col.mul(opacity).mul(f.add(.619)));
        cover.assign(opacity);
      });
      If(tag(Brush.Drop).or(tag(Brush.Oil)),()=>{
        // Specular meniscus, coloured body and an offset pinpoint.
        const r=length(p.mul(vec2(1,1.123)).add(vec2(0,p.x.mul(.112))));
        const bead=fall(r,.741,.916);
        const crescent=gauss(r.sub(.711),76).mul(sat(p.y.negate().add(p.x.mul(.43)).add(.483)));
        const pin=gauss(length(p.sub(vec2(.273,-.283))),68.713);
        const wet=tag(Brush.Drop).select(float(.757),float(.146));
        radiance.assign(col.mul(wet).mul(bead).add(heat.mul(crescent).mul(.937)).add(vec3(2.213).mul(pin)));
        cover.assign(bead.mul(.811));
      });
      If(tag(Brush.Ceramic).or(tag(Brush.Shard)).or(tag(Brush.Ash)),()=>{
        const bevel=max(max(p.x.mul(.614).add(p.y.mul(.877)),p.x.mul(.758).sub(p.y.mul(.766))),
          max(p.x.mul(-.961).add(p.y.mul(.155)),p.y.mul(-.88).sub(p.x.mul(.761))));
        const inside=fall(bevel,.64,.72);
        const rim=smoothstep(.471,.711,bevel);
        const facet=step(0,p.x.add(p.y.mul(.53)));
        const shine=sin(seed.mul(117).add(age.mul(31))).mul(.5).add(.5).pow(14);
        const glass=tag(Brush.Shard).select(float(.417),float(.932));
        const sheen=tag(Brush.Ash).select(float(.023),float(1));
        const body=col.mul(inside).mul(facet.mul(.46).add(.198));
        radiance.assign(body.add(heat.mul(inside).mul(rim.mul(.877).add(shine.mul(1.769))).mul(sheen)));
        cover.assign(inside.mul(glass));
      });
      If(tag(Brush.Spill),()=>{
        const q=field(uv.mul(.547).add(seed));
        const d=k.add(q.y.mul(.251)).sub(q.b.mul(.061));
        const inside=fall(d,.739,.858);
        const film=mix(vec3(.022,.006,.011),col,q.x.mul(.29));
        radiance.assign(film.mul(inside).add(gauss(d.sub(.799),1311).mul(.101).mul(q.g)));
        cover.assign(inside.mul(.84));
      });
      If(tag(Brush.Ripple),()=>{
        const d=abs(k.sub(.77));
        const wave=gauss(d,1081).add(gauss(d.sub(.11),1788).mul(.353));
        radiance.assign(col.mul(wave));
        cover.assign(wave.mul(.301));
      });
      If(tag(Brush.Petal),()=>{
        // A real petal narrows to its attachment, with two gently unequal
        // lobes about a notched tip. Coordinates are continuous across
        // both physical folds of the moving mesh. No rotating disk sprite.
        const hand=seed.sub(.5);
        const mid=p.x.add(hand.mul(.153).mul(sin(v.mul(3.14159))));
        const x=abs(mid);
        const cleft=fall(x,.009,.216).mul(.179).mul(smoothstep(.66,.873,v));
        const t=p.y.add(cleft).add(mid.mul(hand).mul(.047));
        const swell=smoothstep(.021,.721,v).mul(.439).add(.589);
        const outline=length(vec2(x.div(swell),t.mul(1.029)));
        const inside=fall(outline,.918,.991);
        const rim=smoothstep(.794,.998,outline);
        // Filaments branch from the basal cleft and diverge with the
        // blade of the petal. The minor veins deliberately disappear
        // before the outer fringe; veins are not alpha cutouts.
        const veinX=mid.div(v.mul(.852).add(.257)).add(sin(v.mul(7.13).add(seed)).mul(.059));
        const vein=gauss(sin(veinX.mul(11.381)),28).mul(fall(outline,.521,.893));
        const axis=gauss(mid,162).mul(fall(v,.157,.876));
        const fold=gauss(x.sub(.428),7.745).mul(smoothstep(.08,.582,v));
        const paper=field(uv.mul(.138).add(seed));
        const blush=mix(vec3(1.037,.586,.714),vec3(1,.988,.984),smoothstep(.062,.52,v));
        const wax=mix(vec3(.941,.916,.935),vec3(1.063,1.057,1.046),paper.y);
        const reflected=col.mul(blush).mul(wax).mul(fold.mul(.122).add(.986))
          .mul(float(1).sub(vein.mul(.153).add(axis.mul(.184))));
        const transmitted=col.mul(rim.mul(.34).add(axis.mul(.131)));
        const glint=gauss(mid.sub(.214),26).mul(gauss(v.sub(.62),32)).mul(power);
        const opacity=inside.mul(float(.808).add(rim.mul(.139)).add(age.mul(.038)));
        radiance.assign(reflected.add(transmitted).add(vec3(.959,1.057,1.137).mul(glint)).mul(opacity));
        cover.assign(opacity);
      });
      If(tag(Brush.ContactShade),()=>{
        cover.assign(gauss(k,3.966).mul(fall(k,.706,1)));
      });
      If(tag(Brush.Scorch),()=>{
        const char=field(uv.mul(.343).add(seed));
        const chip=field(uv.mul(1.731).sub(seed));
        const r=k.mul(.747).add(char.z.mul(.268)).add(chip.y.mul(.132));
        const stain=fall(r,.573,.884).mul(.483);
        const crater=fall(r,.402,.544);
        const lip=gauss(r.sub(.476),389).mul(char.x).mul(chip.z);
        const shell=fall(r,.559,.793).mul(chip.x);
        const orange=vec3(2.81,.317,.019).mul(fall(age,.019,.189));
        const exposed=mix(col,vec3(.176,.132,.109),.518).add(orange);
        radiance.assign(vec3(.018,.014,.019).mul(crater).add(lip.mul(exposed)).add(shell.mul(col).mul(.237)));
        cover.assign(sat(stain.add(crater.mul(.663)).add(lip.mul(.41))));
      });
      If(tag(Brush.Crown),()=>{
        const lip=gauss(v.sub(.872),72);
        const foot=gauss(v.sub(.134),38);
        const flare=sin(u.mul(31.4159).add(seed.mul(8.79)).sub(age.mul(3.91))).mul(.5).add(.5);
        const lace=gauss(flare.sub(.917),14).mul(smoothstep(.313,.877,v));
        const sheet=sin(v.mul(3.14159)).mul(flare.mul(.623).add(.271));
        const amount=sat(lip.mul(.573).add(foot.mul(.431)).add(sheet.mul(.373)).add(lace.mul(.661)));
        radiance.assign(col.mul(amount).add(vec3(.942,1.118,1.247).mul(lace).mul(lip)));
        cover.assign(amount.mul(.642));
      });
    }
    return transmit(scene,radiance.mul(ink.a),sat(cover.mul(ink.a)),!volume);
  })();
  return mat;
}
