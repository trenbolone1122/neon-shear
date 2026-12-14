/**
 * A single morphological model drives both the physical terminal spurs
 * and the orthographic impressions on the neighbouring twigs. All lengths
 * in this file are metres. The print head only sees indexed triangles:
 * there is no second, painted approximation of a flower in the baker.
 *
 * Study plates 01–03: long fine white filaments on a pin-sized rose
 * disc; petals wider above the middle than at the claw; a tiny sinus
 * interrupting a rounded tip. The flower opens from an elongated red
 * cup. The supporting stalks leave one point, not five points on a stem.
 */
import type { Rng } from 'kiln-engine/core';
import type { PatchVertex,Point } from './fabricator';

export type Tissue='twig'|'stalk'|'calyx'|'corolla'|'filament'|'pollen'|'bud';
export interface FloralVertex extends PatchVertex {
  /** Position on a one-dimensional reflected colour / transmitted
   * flux curve. The atlas keeps two independent channels for normals. */
  value:number;
}
export type Emitter=(tissue:Tissue,vertices:FloralVertex[],faces:number[],both:boolean)=>void;
export type Blossom={
  root:Point; disc:Point; axis:Point; radius:number; roll:number;
  stage:'open'|'cup'|'bud';
};
type Pair=[number,number];
const turn=Math.PI*2;
const ux:Point=[1,0,0],uy:Point=[0,1,0];
// Keep the body, the inner blade and the basal attachment separate.
// This is reflected sRGB before the light through the paper-thin lip.
const bladePink=[0xf8d1e0,0xf7ccdb,0xf9cede,0xf6c9d8,0xf8cedb,0xf6c9d9];
const blush=[0xf7b8c9,0xf3b1c3,0xeeacc0,0xf7bbcb];
const rose=[0xd05c7e,0xd66987,0xc44f73,0xe27d92];
const wax=[0xffe5ce,0xffedd3,0xfff1ea];
const amber=[0xffd56e,0xffc85c,0xffdb86,0xffdb72];
const scaled=(a:Point,t:number):Point=>[a[0]*t,a[1]*t,a[2]*t];
const minus=(a:Point,b:Point):Point=>[a[0]-b[0],a[1]-b[1],a[2]-b[2]];
const mag=(a:Point)=>Math.hypot(a[0],a[1],a[2]);
export function direction(x:number,y:number,z:number):Point {
  const inv=1/Math.max(Math.hypot(x,y,z),1e-12);
  return [x*inv,y*inv,z*inv];
}
const normal=(a:Point)=>direction(...a);
const cross=(a:Point,b:Point):Point=>[a[1]*b[2]-a[2]*b[1],
  a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
export const move=(a:Point,b:Point,t=1):Point=>[a[0]+t*b[0],a[1]+t*b[1],a[2]+t*b[2]];
export const tween=(a:Point,b:Point,t:number):Point=>[a[0]+t*(b[0]-a[0]),
  a[1]+t*(b[1]-a[1]),a[2]+t*(b[2]-a[2])];
const quantize=(x:number)=>Math.round(24*Math.max(0,Math.min(1.08,x)))/24;
function vertex(p:Point,n:Point,paint:number,value:number,u=0,v=0,occlusion=1):FloralVertex {
  return {p,n,paint,value,u,v,ao:quantize(occlusion)};
}
/** Right-handed frame. X is transverse; Y points along a petal from
 * the disc; Z is out of the screen for a flower seen face on. */
function basis(axis:Point,roll:number) {
  const x=normal(cross(Math.abs(axis[1])<.93?uy:ux,axis));
  const y=cross(axis,x);
  const c=Math.cos(roll),s=Math.sin(roll);
  const X=move(scaled(x,c),y,s),Y=move(scaled(y,c),x,-s);
  return (u:number,v:number,w:number):Point=>[
    X[0]*u+Y[0]*v+axis[0]*w,X[1]*u+Y[1]*v+axis[1]*w,X[2]*u+Y[2]*v+axis[2]*w
  ];
}
type Band=[height:number,radius:number,colour:number,transmission:number];

/** Watertight, smooth-normal revolutions. The first and last rings can
 * end on the axis; avoid degenerate triangles at both of those poles.
 * Interior rings have one vertex per sector, not six per triangle. */
function profile(emit:Emitter,part:Tissue,org:Point,axis:Point,rows:Band[],sides:number,grooves=0) {
  const put=basis(axis,0),v:FloralVertex[]=[],idx:number[]=[];
  let prev=0;
  const span=rows.at(-1)![0]-rows[0][0];
  for(let j=0;j<rows.length;j++) {
    const [h,r,colour,transmission]=rows[j];
    const low=rows[Math.max(0,j-1)],high=rows[Math.min(j+1,rows.length-1)];
    const dr=high[1]-low[1],dh=high[0]-low[0];
    const first=v.length;
    if(!r) {
      v.push(vertex(move(org,axis,h),scaled(axis,j?1:-1),colour,transmission,.5,j?1:0));
    } else for(let i=0;i<sides;i++) {
      const a=i*turn/sides,c=Math.cos(a),s=Math.sin(a);
      const flute=grooves*Math.cos(5*a+4*h/span);
      const cap=h+grooves*r*.41*Math.sin(5*a);
      const p=move(org,put(r*(1+flute)*c,r*(1+flute)*s,cap));
      const n=normal(put(c*dh,s*dh,-dr));
      v.push(vertex(p,n,colour,transmission,i/sides,(h-rows[0][0])/span,1+flute));
    }
    if(j)for(let i=0;i<sides;i++) {
      const next=(i+1)%sides;
      if(!r)idx.push(prev+i,prev+next,first);
      else if(!low[1])idx.push(prev,first+next,first+i);
      else idx.push(prev+i,prev+next,first+next,prev+i,first+next,first+i);
    }
    prev=first;
  }
  emit(part,v,idx,false);
}

/** The bark of the tiny fruiting spur and the pedicels have different
 * diameters and optics. Do not let the luminous petals colour the twig. */
export function shoot(emit:Emitter,a:Point,b:Point,r0:number,r1:number,part:Tissue='twig',
  sides=5,colour=0x584039) {
  const d=minus(b,a),l=mag(d);
  if(l<1e-5)return;
  const values=part==='twig'?[.05,.087]:part==='filament'?[.76,.953]:[.104,.164];
  profile(emit,part,a,scaled(d,1/l),[[0,r0,colour,values[0]],[l,r1,colour,values[1]]],sides);
}

// Each cubic has its own sample allocation. The two notches have
// much higher curvature than the soft, nearly straight line of a claw.
function outline() {
  const path:Pair[]=[[0,.015]];
  function curve(b:Pair,c:Pair,d:Pair,n:number) {
    const a=path.at(-1)!;
    for(let i=1;i<=n;i++) {
      const v=i/n,u=1-v;
      const axis=(j:number)=>a[j]*u*u*u+3*b[j]*u*u*v+3*c[j]*u*v*v+d[j]*v*v*v;
      path.push([axis(0),axis(1)]);
    }
  }
  curve([.183,.039],[.502,.229],[.509,.588],7);
  curve([.516,.851],[.355,1.022],[.153,.997],9);
  curve([.079,.991],[.047,.952],[.002,.893],5);
  curve([-.043,.963],[-.067,.997],[-.157,1.002],5);
  curve([-.369,1.009],[-.524,.828],[-.514,.591],9);
  curve([-.495,.301],[-.22,.037],[0,.015],7);
  path.pop();
  return path;
}
export const petalRim=outline();
const hubs=[0,3,6,9,12,15,18,20,21,22,24,27,30,33,36,39];
const core=petalRim.map((_,i)=>i);
const ring=petalRim.length;
const petalFaces:number[]=[];
// Bridge the full outline to a smaller inset ring, without radial
// hairlines or a triangle crossing the sinus. The inset provides real
// camber and lets the rose centre fade before the edge of each petal.
for(let j=0;j<hubs.length;j++) {
  const a=hubs[j],b=hubs[j+1]??ring;
  const i=ring+j,k=ring+(j+1)%hubs.length,mid=Math.ceil((a+b)/2);
  for(let q=a;q<b;q++)petalFaces.push(core[q],core[(q+1)%ring],q<mid?i:k);
  petalFaces.push(i,mid%ring,k,ring+hubs.length,i,k);
}

/**
 * A very shallow spoon. The left/right ribs do not rise together.
 * Each flower also has an imbricate overlap: one lateral edge of a
 * petal tucks below its neighbour and the other sits just above it.
 * The first derivatives of the SAME surface give the shading normal,
 * including the slight reflex at the distal lip. Angles stay smooth
 * even for the petal which has only just unrolled from a bud.
 */
function petal(emit:Emitter,flower:Blossom,blade:number,rng:Rng) {
  const {axis,roll,radius,disc,stage}=flower;
  const closed=stage==='cup';
  const angle=roll+turn*blade/5+rng.range(-.047,.047);
  const put=basis(axis,angle);
  const length=radius*rng.range(.913,1.082);
  const width=length*rng.range(.979,1.094)*(closed?.721:1);
  const open=closed?rng.range(.413,.563):rng.range(.908,.981);
  const lift=closed?rng.range(.751,.881):rng.range(.123,.391);
  const reflex=closed?.17:rng.range(.124,.303);
  const rollOut=rng.range(.26,.51),twist=rng.range(-.142,.16);
  const offset=rng.range(-.073,.079),edge=rng.range(.012,.042);
  const phase=rng.next()*turn;
  const root=rng.pick(rose),middle=rng.pick(blush),tip=rng.pick(bladePink);
  const aspect=width/length;
  function surface(x:number,y:number):Point {
    // The rim is thinner than the retracted midrib. A tiny radial
    // compression and two non-commensurate waves prevent a flower
    // from reading as ten identical scallops around a regular circle.
    const wave=Math.sin(29.7*x+5.91*y+phase);
    const fold=Math.cos(18.6*x-7.44*y+phase*.793);
    const finer=Math.sin(38.1*x+19.7*y-phase);
    const bend=x*aspect*(1.117-.143*y+.016*fold)+offset*y*y;
    const rim=(.018*wave+.023*fold+.009*finer)*y*y*y;
    const span=y*open+(closed?.112*Math.sin(Math.PI*y):0)+rim*.421;
    const hook=reflex*y*y*(1.89-2.23*y);
    const ribs=rollOut*x*x+.17*x+twist*x*y;
    const scallop=edge*Math.sin(16*x+phase)*y*y*y+.013*Math.sin(24*x-5.371*y)*y*y;
    const z=.019+lift*y+hook+ribs+scallop+rim*.548+.019*Math.cos(12*x+y*2.1)*y;
    return scaled(put(bend,span,z),length);
  }
  const v:FloralVertex[]=[];
  function sample(x:number,y:number,rim:boolean) {
    const p=surface(x,y);
    const dx=minus(surface(x+.002,y),surface(x-.002,y));
    const dy=minus(surface(x,y+.002),surface(x,y-.002));
    const n=normal(cross(dx,dy));
    const light=1-Math.pow(Math.max(0,1-y*1.228),2.177);
    const value=.311+.562*light+(rim?.046:0)-(closed?.127:0);
    const ink=y<.096?root:y<.238||closed&&y<.491?middle:tip;
    const tuck=Math.min(1,Math.max(0,(-x+.042)*2.3))*Math.min(1,Math.max(0,1.51-y*1.75));
    const channel=.062*Math.cos(14*x+phase+2.44*y);
    const ao=.287+.743*light+channel+(rim?.047:0)-.291*tuck;
    v.push(vertex(move(disc,p),n,ink,value,x+.5,y,ao));
  }
  for(const [x,y] of petalRim)sample(x,y,true);
  for(const i of hubs) {
    const [x,y]=petalRim[i];
    sample(x*.564,.5+(y-.5)*.564,false);
  }
  sample(0,.5,false);
  emit('corolla',v,petalFaces,true);
}

/** Thin paired valves give the anthers a yellow glint from above,
 * below, and in profile. Never paint a large yellow disc over the
 * stamens. There is a single, longer style emerging at the centre. */
function fertile(emit:Emitter,flower:Blossom,rng:Rng) {
  const {axis,roll,radius:r,disc}=flower;
  const cup=flower.stage==='cup';
  const put=basis(axis,roll);
  profile(emit,'calyx',disc,axis,[[-.102*r,.132*r,0xb44560,.235],
    [.049*r,.147*r,0xc17581,.341],[.058*r,.073*r,0xdf9385,.402],
    [.057*r,0,0xe9af90,.466]],16);
  const count=cup?13:22;
  for(let i=0;i<=count;i++) {
    const style=i===count;
    const a=i*2.399963+rng.range(-.096,.096),c=Math.cos(a),s=Math.sin(a);
    const reach=.943+.158*Math.sin(2.181*i+roll)+.078*Math.sin(3.673*i+roll*.613);
    const spread=style?.029:(cup?.191:.326)*(.238+.762*Math.sqrt((i+.52)/count))*reach;
    const h=style?.49:rng.range(.221,.461)-(spread-.183)*.311;
    const x=style?.014:rng.range(.059,.107);
    const base=move(disc,put(x*c,x*s,.049),r),tip=move(disc,put(c*spread,s*spread,h),r);
    const thickness=(style?.015:.0077)*r;
    const filament=style?0xffedb1:rng.pick(wax);
    const belly=move(tween(base,tip,.482),put(.013*c,.013*s,.041),r);
    shoot(emit,base,belly,thickness,thickness*.847,'filament',3,filament);
    shoot(emit,belly,tip,thickness*.847,thickness*.702,'filament',3,filament);
    const size=r*(style?.023:rng.range(.015,.024));
    const n=normal(minus(tip,base));
    const tone=style?0xffe4a4:rng.pick(amber);
    profile(emit,'pollen',tip,n,[[-1.13*size,0,tone,.71],[-.521*size,.934*size,tone,.747],
      [.563*size,size,tone,.764],[1.38*size,0,tone,.86]],5);
  }
}

/** Five fused cups peel away from an unopened bud. The lobes follow
 * the rose surface at the heel, then turn slightly out on their own
 * normals. Their meeting edges are recessed to show individual seams
 * even where a bud hangs directly in front of other pale flowers. */
function sepals(emit:Emitter,flower:Blossom) {
  const {disc,axis,roll,radius:r}=flower;
  const put=basis(axis,roll);
  const columns=5;
  const v:FloralVertex[]=[],idx:number[]=[];
  for(let k=0;k<5;k++) {
    const angle=k*turn/5;
    const lift=.061*Math.sin(angle*3+roll)+.041;
    for(let j=0;j<4;j++)for(let i=0;i<columns;i++) {
      const t=j/3,u=i/(columns-1)*2-1;
      const lobe=Math.max(0,1-u*u);
      const h=j===0?-.093:j===1?.019:j===2?.13+.049*lobe:.173+(.129+lift)*Math.sqrt(lobe);
      const a=angle+u*(.642-.304*t*t)+t*.146;
      const c=Math.cos(a),s=Math.sin(a);
      const q=(j===0?.172:j===1?.224:j===2?.262:.268+.049*lobe)+.009*lobe;
      const p=move(disc,put(c*q,s*q,h),r);
      const n=normal(put(c+.114*u*s,s-.114*u*c,-.524+.467*t));
      const paint=j===0?0x796342:j===1?0x956947:j===2?0xa66251:0xbd7b69;
      v.push(vertex(p,n,paint,.143+t*.084,i/(columns-1),t,.763+lobe*.213));
      if(i&&j) {
        const d=v.length-1,a=d-columns-1;
        idx.push(a,a+1,d,a,d,d-1);
      }
    }
  }
  emit('calyx',v,idx,false);
}

/** A tubular hypanthium, not a pointed star behind the petals. Five
 * shallow fused sepal lobes are visible from the back. A closed bud is
 * still enclosed in five partial wraps, with a luminous pink nose. */
function cup(emit:Emitter,flower:Blossom) {
  const {axis,disc,radius:r,stage}=flower;
  const bud=stage==='bud';
  const row:Band[]=[[-r*.324,.053*r,0x84774c,.155],
    [-r*.207,.113*r,0x9b5e4e,.18],[-r*.094,r*.158,0xbd6066,.224],
    [r*.002,r*.216,0xb74a66,.249],[r*.021,r*.14,0xc35a72,.296]];
  profile(emit,'calyx',disc,axis,row,14,.072);
  if(bud) {
    sepals(emit,flower);
    profile(emit,'bud',disc,axis,[[-.083*r,.154*r,0xba5669,.258],
      [.067*r,.214*r,0xce6a83,.329],[.171*r,.257*r,0xd77e95,.373],
      [.281*r,.281*r,0xe4839b,.46],[.369*r,.287*r,0xe88aa6,.497],
      [.469*r,.271*r,0xef9eb3,.533],[.564*r,.234*r,0xf1a6bd,.596],
      [.622*r,.196*r,0xf4b1c6,.63],[.677*r,.143*r,0xf3bac7,.648],
      [.713*r,.083*r,0xf6c2ce,.711],[.728*r,0,0xfdd0db,.763]],24,.043);
  }
}

/** Draw one model in either an in-game mesh press or an orthographic
 * z-buffer. All five petals are separate surfaces, without a hidden
 * cross-shaped backing plane under the gaps. */
export function blossom(emit:Emitter,flower:Blossom,rng:Rng) {
  const {disc,axis,root,radius:r,stage}=flower;
  const end=move(disc,axis,-r*.296);
  const bend=move(tween(root,end,.56),uy,.0018);
  shoot(emit,root,bend,.00073,.00053,'stalk',6,0x838050);
  shoot(emit,bend,end,.00053,.00074,'stalk',6,0xa77757);
  cup(emit,flower);
  if(stage==='bud')return;
  for(let i=0;i<5;i++)petal(emit,flower,i,rng);
  fertile(emit,flower,rng);
}

/** The leading bloom faces out while the others hang at unequal
 * angles around it. The phase of the pedicels is independent of the
 * spin of any individual flower. An umbel is never a regular daisy. */
export function umbel(emit:Emitter,root:Point,outward:Point,count:number,rng:Rng,
  stages?:Blossom['stage'][],scale=1) {
  if(count<3||count>6)throw Error('Yoshino umbel outside 3–6 pedicels');
  const phase=rng.next()*turn;
  const frame=basis(outward,phase);
  const flowers:Blossom[]=[];
  for(let i=0;i<count;i++) {
    const a=i*turn/count+rng.range(-.17,.17),x=Math.cos(a),y=Math.sin(a);
    const stage=stages?.[i]??(rng.chance(.068)?'bud':rng.chance(.078)?'cup':'open');
    const lateral=scale*(stage==='bud'?rng.range(.012,.018):rng.range(.018,.024));
    const reach=scale*(stage==='bud'?rng.range(.012,.021):rng.range(.017,.029));
    const spread=stage==='cup'?.883:i===0?.201:rng.range(.419,1.38);
    const axis=normal(move(frame(x*spread+rng.range(-.13,.13),y*spread+rng.range(-.13,.13),1),
      uy,-rng.range(.02,.189)));
    const disc=move(root,frame(lateral*x,lateral*y,reach));
    const radius=scale*rng.range(.0158,.0193);
    const flower:Blossom={root,disc,axis,radius,roll:rng.next()*turn,stage};
    flowers.push(flower);
    blossom(emit,flower,rng.fork(9949+61*i));
  }
  return flowers;
}
