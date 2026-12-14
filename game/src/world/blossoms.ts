/**
 * Porcelain Terrace's old collection, transplanted into water sumps
 * throughout the city. No sphere clusters or camera-facing impostors.
 * A tree is one installed master plus a severable low fork. LODs are
 * built from the identical scaffold: even the petal orientation comes
 * from a named substream, independent of bark and root tessellation.
 */
import { Rng } from 'kiln-engine/core';
import { Press,Skin,type Point } from './fabricator';
import { limbs,type Knot,type Stem } from './gardens';
import { Print } from '../lighting/letterpress';
import { bolt,black,coal,iron,steel,oxide,copper,zinc,wax,quarter,turn,pi,pair } from './hardware';

const warmWood=0x6b3426,dryWood=0xb37244,innerWood=0xf0ae6c;
const roots=[0x53363a,0x684239,0x623533];
const ceramic=[0x454f55,0xc7b7a1,0x6e5146];
const blooms=[[0xff789e,0xff95ae,0xffbbc4,0xffccce,0xffdee2],
  [0xff86a5,0xffbbc5,0xffdbd2,0xffe4de,0xffefe8],
  [0xbb3d6c,0xe9628c,0xf577a4,0xff90b1,0xffc0ca]];
const flowerTint=[[0xffadc9,0xffc4cd,0xffe7ec,0xffdcec],[0xffeae5,0xfffaef,0xffe9e4,0xffe8db],
  [0xff8cb9,0xffa4d4,0xffbbcf,0xffa2c1]];
const p=(a:Knot):Point=>[a[0],a[1],a[2]];
const norm=(x:number,y:number,z:number):Point=>{
  const h=Math.max(1e-8,Math.hypot(x,y,z));
  return [x/h,y/h,z/h];
};
const spin=(a:Point,b:Point)=>norm(a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]);
const lerp=(a:number,b:number,t:number)=>a+(b-a)*t;
const mix=(a:Knot,b:Knot,t:number):Knot=>[lerp(a[0],b[0],t),lerp(a[1],b[1],t),lerp(a[2],b[2],t),lerp(a[3],b[3],t)];

/** Centripetal-looking interpolation with a monotone taper. Sharp
 * knots keep more of the turn than open spans. Geometry never scales a
 * radius in global XZ; cross sections rotate by parallel transport. */
function subdivide(path:Stem,steps:number) {
  if(steps===1)return path;
  const knots:Stem=[path[0]];
  for(let i=1;i<path.length;i++) {
    const a=path[Math.max(0,i-2)],b=path[i-1],c=path[i],d=path[Math.min(path.length-1,i+1)];
    for(let sub=1;sub<=steps;sub++) {
      const v=sub/steps,u=1-v;
      const at=(j:number)=>b[j]*(1+2*v)*u*u+c[j]*(3-2*v)*v*v+
        .419*(c[j]-a[j])*v*u*u-.419*(d[j]-b[j])*v*v*u;
      knots.push([at(0),at(1),at(2),lerp(b[3],c[3],v)]);
    }
  }
  return knots;
}

/** One continuous periderm. Longitudinal fluting, stretched lenticels,
 * narrow curls of peeling bark and lighter abrasion at the root flare
 * break up the low-angle highlights. A freshly cut branch receives a
 * different end grain from an old sealed pruning scar. */
function bark(b:Press,stem:Stem,seed:number,paint:number,kind=0,cut=false) {
  const leader=kind===0,large=kind<=1;
  const n=b.lod===2?(leader?9:5):b.lod?(leader?16:large?9:6):(leader?46:large?19:8);
  const path=subdivide(stem,b.lod?1:leader?4:large?3:2);
  const last=path.length-1;
  const f:Point[]=[],g:Point[]=[],len=[0];
  let a:Point=[1,0,0];
  for(let j=0;j<=last;j++) {
    const prev=path[Math.max(0,j-1)],next=path[Math.min(last,j+1)],here=path[j];
    const t=norm(next[0]-prev[0],next[1]-prev[1],next[2]-prev[2]);
    if(!j&&Math.abs(t[0])>.84)a=[0,0,1];
    const v=spin(t,a);a=spin(v,t);
    f.push(a);g.push(v);
    if(j)len.push(len[j-1]+Math.hypot(here[0]-prev[0],here[1]-prev[1],here[2]-prev[2]));
  }
  function contour(i:number,j:number,lift=0):Point {
    const [x,y,z,r]=path[j],distance=len[j],theta=turn*(i/n)+distance*.26;
    const growth=distance*1.17+.41*Math.sin(distance*1.731+seed);
    const fold=Math.sin(theta*5+growth+seed)*.059+Math.sin(theta*3-growth*.68)*.037;
    const under=Math.sin(theta*11-3*growth)*.027+Math.sin(theta*19+growth*5)*.014;
    const radius=r*(1+fold+under)+lift;
    const u=Math.cos(theta)*radius,v=Math.sin(theta)*radius;
    return [x+u*f[j][0]+v*g[j][0],y+u*f[j][1]+v*g[j][1],z+u*f[j][2]+v*g[j][2]];
  }
  b.coat(paint,Skin.Bark,.006,seed*.11);
  b.cloth(n,last,contour,turn*path[0][3],len[last]);
  const cap=p(path[last]);
  b.coat(cut?innerWood:oxide,Skin.Bark,.013);
  for(let i=0;i<n;i++)b.tri(cap,contour(i,last),contour(i+1,last));
  if(b.lod||!large)return;
  const rng=new Rng(seed+413);
  // A section of a ridge on the ACTUAL circumferential mesh. Computing
  // a straight chord between two fresh samples of a circle can hide
  // most of a lenticel inside the bark, especially across a fork.
  const mark=(u:number,v:number,lift:number):Point=>{
    const i=Math.floor(u),j=Math.max(0,Math.min(last-1,Math.floor(v)));
    const x=u-i,y=Math.min(1,Math.max(0,v-j));
    const outer=x>=y;
    const A=contour(i,j,lift),B=contour(i+1,j+1,lift);
    const C=contour(i+Number(outer),j+Number(!outer),lift);
    const s=1-Math.max(x,y),t=Math.min(x,y),w=Math.abs(x-y);
    return [A[0]*s+B[0]*t+C[0]*w,A[1]*s+B[1]*t+C[1]*w,A[2]*s+B[2]*t+C[2]*w];
  };
  for(let j=1;j<last-1;j++) {
    const major=path[j][3]>.139;
    if(!major&&!rng.chance(.141))continue;
    for(let k=0;k<(leader?10:3);k++) {
      const i=rng.range(0,n),s=leader?rng.range(.439,2.786):rng.range(.465,1.454);
      const w=rng.range(.048,.174),y=j+rng.range(.119,.803);
      const length=Math.max(2,Math.ceil(s*1.573)),shear=rng.range(-.09,.123);
      const curl=rng.range(.0027,.0091);
      const gold=rng.pick([0x936651,0xac7c5b,0x845341,0x80605b,dryWood]);
      const shade=rng.pick([0x361b21,0x1b0d11,0x3b2228]);
      const strip=(t:number):[Point,Point,Point]=>{
        const arc=.139+.861*4*t*(1-t);
        const a=i+t*s,v=y+shear*t+arc*.024;
        return [mark(a,v-w*arc*.449,.0021),mark(a,v,curl*arc+.0017),mark(a,v+w*arc*.701,.0023)];
      };
      let left=strip(0);
      for(let h=1;h<=length;h++) {
        const right=strip(h/length);
        b.coat(gold,Skin.Bark,.011).quad(left[0],right[0],right[1],left[1]);
        b.coat(shade,Skin.Bark,.001).quad(left[1],right[1],right[2],left[2]);
        left=right;
      }
    }
  }
  if(!leader)return;
  for(let i=0;i<n;i+=2) {
    const end=rng.int(8,28),thick=rng.range(.271,.949);
    const edge=rng.pick([0x68463b,0x6e4035,0x8c6453,0x81574c]);
    const strip=(v:number):[Point,Point,Point]=>{
      const x=i+.419*Math.sin(v*.61+i*2.43);
      const q=thick*(1-v/(end+.91));
      return [mark(x,v,.0027),mark(x+q*.593,v,.006+.016*q),mark(x+q,v,.0021)];
    };
    let prev=strip(0);
    for(let j=1;j<=end;j++) {
      const cur=strip(j);
      b.coat(edge,Skin.Bark,.004).quad(prev[0],prev[1],cur[1],cur[0]);
      b.coat(0x23171b,Skin.Bark,.003).quad(prev[1],prev[2],cur[2],cur[1]);
      prev=cur;
    }
  }
}

/** A modelled, folded five-petal corolla. The bough-level sprays carry
 * the hundreds of smaller flowers behind these ones; these projecting
 * edges sit in front of them, with their own depth and hard shadows. */
function rosette(b:Press,at:Point,scale:number,k:number,rng:Rng,hero=false) {
  const pink=blooms[k],edge=rng.pick(pink);
  b.local(at[0],at[1],at[2],rng.range(-pi,pi),()=>{
    for(let j=0;j<5;j++) {
      const w=scale*rng.range(.439,.587),l=scale*rng.range(.832,1.097);
      b.local(0,0,0,0,()=>{
        const base:Point=[0,.019*l,0],left:Point=[-.914*w,.463*l,.158*l];
        const chest:Point=[0,.667*l,.069*l],right:Point=[w,.591*l,.179*l];
        const lobe:Point=[-.521*w,l,.331*l],neck:Point=[w*.071,l*.864,.207*l];
        const upper:Point=[w*.747,l*.957,.311*l];
        for(const dir of pair) {
          const face=(a:Point,c:Point,d:Point)=>dir<0?b.tri(a,d,c):b.tri(a,c,d);
          b.coat(pink[1],Skin.Petal,.133);
          face(base,right,chest);face(base,chest,left);
          b.coat(edge,Skin.Petal,.169);
          face(left,chest,lobe);face(chest,neck,lobe);
          face(chest,upper,neck);face(chest,right,upper);
        }
      },rng.range(-.17,.19),j*turn/5);
    }
    b.coat(0x881d3b,Skin.Petal,.127);
    b.local(0,0,.001,0,()=>b.drum(0,0,0,.179*scale,.099*scale,8),quarter);
    if(hero)for(let j=0;j<6;j++) {
      const angle=turn*j/6,arm=scale*rng.range(.237,.332);
      const tip:Point=[arm*Math.sin(angle),arm*Math.cos(angle),scale*.356];
      b.coat(0xffd9b4,Skin.Petal,.224).tri([-.019*scale,0,0],[.019*scale,0,0],tip);
      b.coat(0xffcf67,Skin.Petal,.374).panel(...tip,scale*.069,scale*.071);
    }
  },rng.range(-.29,1.22),rng.range(-pi,pi));
}

/** The new wood carries bronze leaves and unopened buds. A darker,
 * folded underside breaks up the even value of a blossom ball, including
 * from below the bough and in the mirror. A second stream keeps either
 * of these sprigs from perturbing the crown's main LOD correspondence. */
function newWood(b:Press,pin:Point,yaw:number,k:number,rng:Rng) {
  const n=rng.chance(.31)?3:2;
  b.local(...pin,yaw,()=>{
    for(let j=0;j<n;j++) {
      const h=rng.range(.09,.165),w=h*rng.range(.184,.253),rise=rng.range(.021,.08);
      b.local(0,0,0,turn*j/n+rng.range(-.27,.239),()=>{
        const a:Point=[0,0,0],v:Point=[0,rise*.527+.017,h*.55],c:Point=[0,rise,h];
        for(const s of pair) {
          const edge:Point=[s*w,rise*.392,h*.401],end:Point=[s*w*.617,rise*.754,h*.741];
          for(const f of pair) {
            const face=(x:Point,y:Point,z:Point)=>s*f>0?b.tri(x,y,z):b.tri(x,z,y);
            b.coat(f>0?(s<0?0x744f28:0x858344):0x502732,Skin.Petal,.021);
            face(a,v,edge);face(edge,v,end);face(end,v,c);
          }
        }
      });
    }
    const y=rng.range(.046,.103),tone=k===1?0xffbaa6:0xcc3157;
    b.coat(warmWood,Skin.Bark).link([0,0,0],[.021,y,.016],.0067,.0067,0);
    b.coat(0x742640,Skin.Petal,.06).drum(.021,y,.016,.013,.02,6,.003);
    b.coat(tone,Skin.Petal,.123).drum(.021,y+.015,.016,.012,.016,7,.005);
  },rng.range(-.28,.37),rng.range(-.23,.23));
}

/** The hierarchy is structural branch → lateral spray → terminal
 * petioles. Each node is keyed before tessellation, so LOD1 and LOD2
 * retain the full outline, opening and direction of EVERY umbel. */
function cloud(b:Press,path:Stem,k:number,seed:number,low:boolean) {
  const end=path.length-1,n=low?10:16;
  const size=low?.67:1;
  for(let j=0;j<n;j++) {
    const rng=new Rng(seed+101*j);
    const t=(end-1)*(1-.728*(j/(n-1))**1.27)+1;
    const start=mix(path[Math.min(end-1,Math.floor(t))],path[Math.min(end,Math.floor(t)+1)],t%1);
    if(!j)Object.assign(start,path[end]);
    const root=p(start);
    const phi=j*2.399963+rng.range(-.279,.279);
    const dx=Math.sin(phi),dz=Math.cos(phi),arm=size*rng.range(.418,1.011);
    const rise=low?rng.range(-.192,.411):rng.range(-.086,.914);
    const droop=j%5===0||low&&j%2===1;
    const tip:Point=[root[0]+dx*arm,root[1]+rise-(droop?.311:0),root[2]+dz*arm];
    const node:Point=[root[0]+dx*arm*.553+dz*.123,root[1]+rise*.761+.04,root[2]+dz*arm*.553-dx*.123];
    const bend:Point=[lerp(node[0],tip[0],.62),lerp(node[1],tip[1],.62)+.093,lerp(node[2],tip[2],.62)];
    if(!b.lod) {
      bark(b,[[...root,.021*size],[...node,.013*size],[...bend,.009*size],[...tip,.004]],seed+j,roots[k],2);
    } else if(b.lod===1) {
      b.coat(roots[k],Skin.Bark).link(root,node,.026,.026,0);
      b.link(node,tip,.014,.014,0);
    }
    const count=low?7:9;
    for(let i=0;i<count;i++) {
      const f=i/(count-1),angle=phi+2.4*i;
      const spread=size*rng.range(.146,.394);
      const pin:Point=[lerp(node[0],tip[0],1-f),lerp(node[1],tip[1],1-f),
        lerp(node[2],tip[2],1-f)];
      const twig:Point=[pin[0]+Math.sin(angle)*spread,pin[1]+rng.range(-.177,.377)*size,
        pin[2]+Math.cos(angle)*spread];
      if(!b.lod)b.coat(warmWood,Skin.Bark).link(pin,twig,.008,.008,0);
      const yaw=angle+rng.range(-.37,.37),pitch=rng.range(-.741,1.426),roll=rng.range(-pi,pi);
      // The outer tips spread freely. Where one branch comes through
      // another, leave dark wedges for the forks instead of filling them
      // with uniformly-sized bouquets. A sparse shoot retains buds.
      const run=1-j/(n-1);
      const density=low?.854:.53+.33*run+.109*(1-f);
      const width=rng.range(.413,.88)*size*density,h=width*rng.range(.724,1.064);
      const index=rng.int(0,3),tier=rng.int(0,3);
      const camber=width*rng.range(-.153,.21),curl=width*rng.range(-.154,.147);
      const outTint=flowerTint[k][tier];
      // Normalized amount of open sky above this individual spray.
      // Record it on both sides, independent of the current shadow LOD.
      // Top sprays receive pale light; the interior is wine and amber.
      const sky=Math.min(1,Math.max(0,(twig[1]-2.341)/3.58));
      const rim=Math.max(0,Math.min(1,(Math.hypot(twig[0],twig[2])-.819)/2.473));
      const exposure=Math.min(1,.054+sky*.671+rim*.312+(1-f)*.174+Math.max(0,twig[1]-pin[1])*.389);
      const separation=(j%4===1?.813:1)*(.338+.682*exposure);
      const scatter=rng.range(.161,.348)*(.104+.933*exposure*exposure)*(droop?.696:1);
      // Each spray has two distinct faces with the SAME photographic
      // coverage. The far tier can share the inner pair of petals; do
      // not collapse the edge of the canopy or replace it with a disc.
      if(b.lod===2&&(i===3||i===5||i===7))continue;
      const scale=b.lod===2?1.063:1;
      b.local(...twig,yaw,()=>{
        b.coat(outTint,Skin.Floret,scatter,index,separation)
          .spray(width*scale,h*scale,camber,curl);
      },pitch,roll);
      if(!b.lod&&(i===3||(low&&i===1)))newWood(b,twig,yaw,k,new Rng(seed+j*5051+i*233));
      if(!b.lod&&(i===0||low&&i%3===1)) {
        const close=new Rng(seed+4217*j+719*i);
        const head:Point=[twig[0]+.031*dx,twig[1]-.043,twig[2]+.033*dz];
        rosette(b,head,close.range(.029,.046),k,close,low);
      }
    }
  }
}

/** Wet petals lying on the lip and in the gravel. Windswept trails on
 * the paving are separate from the VFX layer's sliding and falling
 * particles. All vertices are centimetres above the actual walk, never
 * an unshaded square printed across the raised ring of the cistern. */
function letter(b:Press,x:number,y:number,z:number,r:number,col:number,rng:Rng) {
  const l=r*rng.range(1.09,1.6);
  b.local(x,y,z,rng.next()*turn,()=>{
    const neck:Point=[0,.0002,-l*.48],left:Point=[-r*.468,.0021,.12*l],right:Point=[.459*r,.003,.19*l];
    const a:Point=[-.29*r,.002*l,.497*l],c:Point=[.293*r,.0032,.457*l],d:Point=[0,.001,.369*l];
    b.coat(col,Skin.Petal,.073);b.tri(neck,left,right);
    b.tri(left,a,d);b.tri(d,c,right);b.tri(left,d,right);
  });
}
function planter(b:Press,k:number) {
  const n=b.lod===2?34:80;
  // Raised weatherstrip, pedestal, flared fired shell, captured copper
  // scroll, reveal, bevelled top, gutter slits and a protected uplight.
  b.coat(black,Skin.Rubber).drum(0,.039,0,1.119,.078,n,.009);
  b.coat(iron,Skin.Rust).lathe(0,0,0,[[.977,.04],[1.123,.067],[1.165,.12],[1.165,.157],
    [1.104,.173],[1.11,.215],[1.044,.256]],n);
  b.coat(ceramic[k],Skin.Ceramic).lathe(0,0,0,[[1.063,.163],[1.139,.204],[1.146,.281],[1.201,.39],
    [1.211,.419],[1.189,.477],[1.169,.541],[1.086,.571],[1.021,.526],[.963,.407]],n);
  b.coat(copper,Skin.Rust).ring(0,.194,0,1.078,1.147,.037,n);
  b.coat(coal).ring(0,.422,0,1.178,1.226,.043,n);
  b.light(0xff845f,1.49).ring(0,.423,0,1.217,1.231,.021,n);
  b.coat(steel).ring(0,.478,0,1.094,1.256,.097,n);
  b.coat(ceramic[k],Skin.Ceramic).lathe(0,0,0,[[1.174,.491],[1.251,.518],[1.273,.557],
    [1.264,.578],[1.237,.597],[1.077,.597],[1.05,.573],[1.05,.497]],n);
  b.coat(copper,Skin.Panel).ring(0,.598,0,1.187,1.211,.006,n);
  b.coat(black,Skin.Rubber).ring(0,.528,0,1.012,1.069,.063,n);
  b.light(0xff8ca3,2.741).ring(0,.553,0,1.012,1.049,.023,n);
  b.coat(0x36201f,Skin.Bark).drum(0,.478,0,1.024,.119,n);
  if(b.lod===2)return;
  for(let j=0;j<18;j++)b.local(0,0,0,j*turn/18,()=>{
    b.coat(iron,Skin.Rust).box(.003,.263,1.137,.058,.363,.071,.013);
    b.coat(copper).box(.003,.419,1.221,.051,.106,.036,.009);
    b.coat(oxide,Skin.Rust).box(.003,.562,1.161,.071,.076,.217,.009);
    if(b.lod)return;
    bolt(b,0,.606,1.154,.021,true);
    b.coat(coal).box(.202,.229,1.134,.166,.069,.023,.007);
    for(let i=-2;i<=2;i++)b.coat(zinc).box(.203+i*.027,.229,1.153,.011,.074,.023);
    if(j%3===0) {
      b.coat(coal).box(-.184,.299,1.161,.258,.162,.049,.014);
      b.coat(wax,Skin.Decal,.04,j%2?Print.Grid:Print.Serial).panel(-.178,.307,1.187,.229,.116);
    }
  });
  const rng=new Rng(991+k);
  for(let j=0;j<13;j++) {
    const phi=j*turn/13+Math.sin(j)*.123,s=Math.sin(phi),c=Math.cos(phi);
    const a:Knot=[.164*s,.699,.164*c,.122],z=rng.range(.76,1.016);
    const path:Stem=[a,[.401*s,.606,.402*c,rng.range(.061,.113)],
      [.636*s+.073*c,.554,.634*c-.083*s,.069],[z*s,.531,z*c,.022]];
    bark(b,path,200+j,roots[k],2);
  }
  if(b.lod)return;
  for(let j=0;j<121;j++) {
    const a=rng.next()*turn,d=Math.sqrt(rng.next())*.699+.309;
    const x=d*Math.sin(a),z=d*Math.cos(a),r=rng.range(.021,.067);
    b.coat(rng.pick([0x312523,0x464031,0x59443b,0x413633]),Skin.Bark);
    b.lathe(x,.528,z,[[r*.88,0],[r,r*.127],[r*.681,r*.507],[0,r*.623]],7);
    if(j%4===0)letter(b,x,.544+r*.513,z,.034,rng.pick(blooms[k]),rng);
  }
  for(let j=0;j<86;j++) {
    const a=rng.next()*turn,d=rng.range(1.086,1.225);
    letter(b,d*Math.sin(a),.601+rng.range(.0001,.0013),d*Math.cos(a),rng.range(.018,.039),rng.pick(blooms[k]),rng);
  }
  // Keep the swept petals inside the street and clear of the gutter
  // drop. Cut into six individual windrows instead of a radial halo.
  for(let j=0;j<6;j++) {
    const a=rng.range(-1.91,1.97),d=rng.range(1.43,2.58);
    for(let i=0;i<42;i++) {
      const x=d*Math.sin(a)+rng.gaussian(.02,.237),z=d*Math.cos(a)+rng.gaussian(.077,.431);
      if(x*x+z*z<1.676||z< -1.271)continue;
      letter(b,x,rng.range(.006,.0099),z,rng.range(.019,.043),rng.pick(blooms[k]),rng);
    }
  }
}

export function cherry(b:Press,k:number) {
  planter(b,k);
  const {root,arms}=limbs(k);
  bark(b,root,177+k,roots[k]);
  cloud(b,root.slice(11),k,236281+k,false);
  for(let i=0;i<arms.length;i++) {
    const stem=arms[i];
    bark(b,stem,123+i*39,roots[k],1);
    cloud(b,stem,k,819711+i*4210+16742*k,false);
  }
}
export function cherryBough(b:Press,k:number) {
  const {low}=limbs(k);
  bark(b,low,127+k,roots[k],1);
  cloud(b,low,k,3251+119*k,true);
  if(!b.lod) {
    const rng=new Rng(5416+k);
    for(let j=2;j<low.length;j++) {
      const tip=low[j];
      for(const side of pair) {
        const end:Point=[tip[0]+side*rng.range(.121,.36),tip[1]+rng.range(-.354,.228),tip[2]+.103];
        b.coat(dryWood,Skin.Bark).link(p(tip),end,.009,.009,7);
        rosette(b,end,.044,k,rng,true);
      }
    }
  }
}
export function sawnBough(b:Press,k:number) {
  const {low}=limbs(k);
  const stub=mix(low[0],low[1],.706);stub[3]=.102;
  bark(b,[[...p(low[0]),.139],stub],997,roots[k],1,true);
  const rng=new Rng(8907+k);
  for(let i=0;i<8;i++) {
    const a=i*turn/8;
    const x=stub[0]+Math.sin(a)*.081,y=stub[1]+Math.cos(a)*.074,z=stub[2]-.021*Math.cos(a);
    b.coat(i%2?innerWood:dryWood,Skin.Bark,.039);
    b.tri([x-.009,y,z],[x+.012,y+.008,z],[x-.011,y+.021,z+rng.range(.033,.079)]);
  }
}
