/**
 * Copper outfall. The surf plane is non-negotiable: a raised seam can
 * kick the skater off at speed. For every plate corner use the same
 * piecewise linear interpolation as the Rapier mesh, not a second
 * evaluation of the smooth bend. Recess the shell, then build the skin
 * back to the riding plane. Heavy pipes and hardware sit OUTSIDE the lip.
 */
import { Rng } from 'kiln-engine/core';
import { District,amber,at,bank,bankGrade,bankLow,bankOffset,cyan,pink,rad,white,type Section,type Solid } from './blueprint';
import { Press,Skin,type Point } from './fabricator';
import { Print } from '../lighting/letterpress';
import { aqua,black,bolt,bolts,coal,copper,display,enamel,fan,gantry,grate,handwheel,hatch,hot,iron,
  lamp,mustard,oxide,pair,pi,plaster,quarter,railRun,riser,rust,seam,sodium,steel,turn,union,
  wax,wireFence,zinc } from './hardware';
import { bundle,layConduit } from './suspension';
import { locate,part,relative,setPiece } from './landing';
import { lightbox } from './signs';

const angle=bank.angle*rad,co=Math.cos(angle),si=Math.sin(angle);
const pitch=bank.span/co,throat=bank.throat*.5;
const crown=bankGrade*bank.span,edge=throat+bank.span;
const cut=bank.cuts;
function off(q:Section,i:number) {
  const j=Math.max(0,Math.min(cut-1,Math.floor(i)));
  const u=i-j;
  return bankOffset(q,j/cut)*(1-u)+bankOffset(q,(j+1)/cut)*u;
}
function facet(q:Section,side:number,i:number,d:number,h:number):Point {
  return [off(q,i)+side*(throat+d*co-h*si),bankLow(q,i/cut)+d*si+h*co,-i*q.length/cut];
}
/** Horizontal offset to the outside of the return, not perpendicular
 * offset from a potentially tilted facet. */
function lip(q:Section,side:number,i:number,r:number,h:number):Point {
  return [off(q,i)+side*(edge+r),bankLow(q,i/cut)+crown+h,-i*q.length/cut];
}
function channel(q:Section,i:number,x:number,y:number):Point {
  return [off(q,i)+x,bankLow(q,i/cut)+y,-q.length*i/cut];
}
function face(b:Press,q:Section,side:number,i:number,j:number,low:number,high:number,depth:number,fit=false) {
  const l=side>0?low:high,r=side>0?high:low;
  b.ribbon(facet(q,side,i,l,depth),facet(q,side,i,r,depth),facet(q,side,j,r,depth),facet(q,side,j,l,depth),fit);
}

/** Flush low carbon steel sheets over recessed spacers. A narrow return
 * on all four sides catches the key. Countersunk fixings do not protrude
 * farther than 16 mm or create hundreds of tiny physics colliders. */
function sheet(b:Press,q:Section,side:number,i:number,j:number,l:number,u:number,c:number,k:number) {
  const x0=side>0?l:u,x1=side>0?u:l;
  const dul=.016*side,dv=.014*cut/q.length;
  const a=facet(q,side,i,x0,-.004),d=facet(q,side,j,x0,-.004);
  const c0=facet(q,side,j,x1,-.004),b0=facet(q,side,i,x1,-.004);
  const aa=facet(q,side,i+dv,x0+dul,.004),bb=facet(q,side,i+dv,x1-dul,.004),
    cc=facet(q,side,j-dv,x1-dul,.004),dd=facet(q,side,j-dv,x0+dul,.004);
  b.coat(c,Skin.Bank,0,k).quad(aa,bb,cc,dd);
  b.coat(steel,Skin.Rust).quad(a,b0,bb,aa);
  b.quad(b0,c0,cc,bb);b.quad(c0,d,dd,cc);b.quad(d,a,aa,dd);
  if (b.lod || u-l<.531) return;
  const screw=(p:number,w:number)=>{
    const [x,y,z]=facet(q,side,p,w,.007);
    b.local(x,y,z,0,()=>{
      b.coat(seam,Skin.Rubber).drum(0,.002,0,.035,.004,12);
      b.coat(steel).drum(0,.005,0,.021,.005,6);
    },0,side*angle);
  };
  screw(i+.068,l+.068);screw(i+.069,u-.069);
  screw(j-.068,l+.068);screw(j-.069,u-.069);
}

/** Stamped access recess with pull ring and a ceramic ratchet. */
function finger(b:Press,q:Section,side:number,i:number,d:number) {
  const [x,y,z]=facet(q,side,i,d,.014);
  b.local(x,y,z,0,()=>{
    b.coat(seam).box(0,-.005,0,.264,.014,.139,.005);
    b.coat(black).box(0,.004,0,.19,.008,.103,.003);
    b.coat(steel).box(0,.01,0,.162,.013,.032,.005);
    for (const sign of pair) bolt(b,sign*.112,.007,0,.009,true);
  },0,side*angle);
}

function bladeSkin(b:Press,q:Section,o:Solid) {
  const rng=new Rng(28371+q.id*12+o.variant),s=o.variant;
  const locks=q.district===2,dusk=q.district===10;
  const tone=locks?(s>0?0x58ffe8:0xff993d):dusk?(s>0?0xff1681:0x7f84ff):(s>0?0x44dfff:0xff3d3a);
  const base=locks?[0x476362,0x4a655f,0x666e73,0x453630,0x72514b,0x4d635e,0x33444a]:
    dusk?[0x524258,0x58546e,0x484767,0x4e525b,0x544f68,0x5e5061,0x534659]:
    [0x465266,0x505661,0x434c58,0x475665,0x57626b,0x53585f,0x3e4955];
  const day=locks?[0x99a295,0x897c5b,0x7b887b,0xa0926d,0x799993]:
    dusk?[0x858696,0x768595,0x897583,0x717589,0x82747d]:
    [0x797a73,0x706f6a,0x6b6d6c,0x746f6a,0x736d66];
  const rails=[.098,.437,1.677,4.113,6.696,9.512,10.905,pitch-.092];
  const offset=.012;
  for (let i=0;i<cut;i++) {
    const j=i+1;
    for (let k=0;k<rails.length-1;k++) {
      const l=rails[k],u=rails[k+1];
      const jump=i%4===0?.021:offset;
      const gap=k===1||k===4?.061:offset;
      const bright=k===1&&i%6<4 || k===5&&i%9<5;
      const c=bright?rng.pick(day):k===0||k===6?iron:rng.pick(base);
      sheet(b,q,s,i+jump,j-offset,l+gap,u-gap,c,rng.int(0,33));
      if (k===3&&i%4===2) {
        const page=[Print.Triad,Print.Grid,Print.Danger,Print.Twelve,Print.Barcode,Print.Serial];
        const num=(Math.floor(i/4)+q.id+(s>0?2:1))%page.length;
        b.coat(num===2?0xe6ae63:0xafa795,Skin.Decal,.057,page[num]);
        face(b,q,s,i+.132,j-.132,l+.776,u-.736,.017,true);
      }
      if (k===2&&i%3===1) finger(b,q,s,i+.736,l+.467);
      if (k===4&&i%2===0) finger(b,q,s,i+.255,u-.356);
      // A downhill dark rain streak with an irregular upper edge. The
      // cut-out is done in the material using metre-scale noise.
      if (k===2||k===3||k===4) {
        const pos=rng.range(.061,.728),h=rng.range(.057,.21);
        b.coat(k===4?0x211b19:0x121d21,Skin.Streak,0,rng.int(0,96));
        face(b,q,s,i+pos,i+pos+h,l+.052,u-.042,.013,true);
      }
    }
    for (const l of [1.689,6.692,9.496]) {
      b.coat(iron,Skin.Rust);
      face(b,q,s,i,j,l-.035,l+.035,.007);
      b.coat(l>9?0x908873:steel,Skin.Rust);
      face(b,q,s,i,j,l-.009,l+.023,.013);
    }
    for (const h of [.344,10.982]) {
      b.coat(black,Skin.Rubber);
      face(b,q,s,i,j,h-.102,h+.102,.012);
      b.coat(iron,Skin.Rust);
      face(b,q,s,i+.027,j-.027,h-.086,h+.086,.016);
      if ((i+(s<0?1:0))%4!==0) {
        b.light(h>1?tone:0xe8873a,h>1?2.38:1.34);
        face(b,q,s,i+.126,j-.107,h-.024,h+.023,.021);
      }
      if (!b.lod) {
        for (let r=0;r<7;r++) {
          const u=i+.121+.134*r;
          b.coat(coal,Skin.Carbon);
          face(b,q,s,u,u+.018,h-.089,h+.089,.022);
        }
      }
    }
    if (i%5===3 || i%5===4) {
      b.coat(0xdd9136,Skin.Caution);
      face(b,q,s,i+.076,j-.076,10.406,10.786,.023);
      if (i%5===3) {
        b.coat(0xd8cfc0,Skin.Decal,.023,Print.Vent);
        face(b,q,s,i+.291,i+.831,9.63,10.268,.024,true);
      }
    } else {
      // Oxidised compression strip. No repeated full-height slashes.
      b.coat(0x884b27,Skin.Rust);
      face(b,q,s,i+.014,j-.097,10.673,10.711,.013);
    }
    if (i%8===4 || i%8===5) {
      const d=1.119;
      b.coat(wax,Skin.Decal,.083,Print.Grid);
      face(b,q,s,i+.119,j-.147,d-.346,d+.224,.018,true);
    }
    if (i%6===1) {
      b.coat(iron,Skin.Rust);
      face(b,q,s,i+.264,i+.636,1.898,3.418,.019);
      for (let f=0;f<12;f++) {
        b.coat(black,Skin.Rubber);
        face(b,q,s,i+.293,i+.609,1.943+f*.119,2.018+f*.119,.024);
      }
      b.light(0xff731e,1.174);
      face(b,q,s,i+.361,i+.411,1.921,3.391,.026);
    }
    b.coat(iron,Skin.Rust);
    const a=lip(q,s,i,.211,-.48),u=lip(q,s,j,.211,-.48),v=lip(q,s,j,.211,.073),d=lip(q,s,i,.211,.073);
    b.quad(a,u,v,d);b.quad(d,v,u,a);
    const r=facet(q,s,i,pitch-.103,.012),t=facet(q,s,j,pitch-.103,.012);
    b.coat(enamel,Skin.Rust).quad(r,d,v,t);b.quad(r,t,v,d);
    // Ramp braces and the socket for each 2 m of external handrail.
    if (i%2===0) {
      const [x,y,z]=lip(q,s,i,.53,-.092);
      b.local(x,y,z,0,()=>{
        b.coat(iron,Skin.Rust).box(s*.32,-.413,0,1.616,.843,.222,.041);
        b.coat(oxide).box(s*.438,-.93,0,1.573,.473,.151,.038);
        b.coat(steel).box(-s*.062,.422,0,.113,1.209,.103,.022);
        b.coat(mustard).box(-s*.061,.634,0,.129,.212,.117,.014);
        b.coat(iron).box(-s*.047,.039,0,.318,.228,.243,.034);
        b.coat(iron,Skin.Rust).box(-s*.077,.973,0,.229,.267,.189,.019);
        if (i%4===0) b.light(tone,2.6).box(-s*.077,1.109,0,.159,.156,.148,.022);
        for (const j of pair) bolt(b,-s*.061,.031+j*.057,.127,.018);
      });
    }
  }
}

function drain(b:Press,q:Section) {
  const water=(i:number,j:number,l:number,r:number,y:number,fit=false)=>{
    b.ribbon(channel(q,i,l,y),channel(q,i,r,y),channel(q,j,r,y),channel(q,j,l,y),fit);
  };
  for (let i=0;i<cut;i++) {
    const j=i+1;
    // Slots occupy the edges of the sump, not the player's clearance band.
    // Water is a continuously shaded layer on top of the closed drain.
    b.coat(0x17232c,Skin.Runoff,0,q.id);
    water(i,j,-.443,.443,.017);
    for (const s of pair) {
      b.coat(iron,Skin.Rust);
      water(i,j,s*.521-.104,s*.521+.104,.009);
      b.coat(steel);
      water(i,j,s*.438-.041,s*.438+.041,.022);
      b.coat(black,Skin.Rubber);
      water(i,j,s*.544-.051,s*.544+.051,.023);
      for (let r=0;r<10;r++) {
        const u=i+.1*r;
        b.coat(r%2?zinc:steel);
        water(u+.02,u+.044,s*.561-.082,s*.561+.082,.031);
      }
      if (i%3===0) {
        b.light(s>0?cyan:0xff7239,1.336);
        water(i+.121,j-.277,s*.487-.022,s*.487+.022,.036);
      }
    }
    if (i%6===0) for (let r=0;r<9;r++) {
      b.coat(r%2?enamel:iron,Skin.Rust);
      water(i+.042+.105*r,i+.073+.105*r,-.462,.462,.034);
    }
  }
}

export function linedSluice(b:Press,q:Section,o:Solid) {
  b.coat(coal,Skin.Rubber).shell(o.geometry!,q);
  b.resetFrame(q);
  if (o.feature==='bank') bladeSkin(b,q,o);
  else drain(b,q);
}

/** Pressure stack in the service band beyond either cliff edge. The
 * cylinders are not baked into a flat impostor. Bypass branches, receiver
 * sizes, ladder heights and colour temperatures change with the feed. */
export function pumpLine(b:Press,k:number) {
  const tint=[0xff3415,0x7deaff,0xff4931][k];
  const w=7.483;
  b.coat(0x273440,Skin.Panel).box(0,1.283,-1.057,w,22.561,1.918,.139);
  b.coat(coal,Skin.Rust).box(0,1.024,-.042,w-.218,22.018,.416,.074);
  for (let j=0;j<6;j++) {
    const y=-8.621+j*3.824;
    b.coat(iron,Skin.Rust).box(0,y,.112,w,.457,.622,.041);
    b.coat(steel).box(0,y-.197,.346,w+.064,.149,.329,.017);
    if (j===5) continue;
    hatch(b,-1.274,y+1.883,.214,3.781,3.081,k===2?0x795139:enamel,j%2?-1:Print.Grid,true);
    b.coat(seam,Skin.Rubber).box(1.718,y+1.909,.202,2.049,3.156,.244,.023);
    for (let z=0;z<9;z++) {
      b.coat(iron).box(1.778,y+.499+z*.354,.377,1.771,.329,.171,.028);
      if ((z+j+k)%5===1) b.light(tint,2.134).box(1.778,y+.432+z*.354,.471,1.466,.063,.039,.009);
      else b.coat(black).box(1.778,y+.429+z*.354,.47,1.598,.059,.041,.009);
    }
  }
  for (const sign of pair) {
    const x=sign*3.347;
    b.coat(iron,Skin.Rust).box(x,1.3,.228,.496,22.998,.653,.054);
    b.coat(steel).box(x,1.443,.674,.357,22.666,.237,.034);
    for (let j=0;j<9;j++) {
      const y=-9.08+2.611*j;
      b.coat(iron).box(x,y,.711,.682,.568,.406,.049);
      b.coat(mustard,Skin.Caution).box(x,y,.923,.577,.332,.061,.018);
      bolts(b,x,y,.96,.239,.118,.027);
    }
  }
  const body=k===1?0x425466:0x674536;
  riser(b,-2.263,-10.031,.936,22.58,.586,body,3.82);
  riser(b,-1.122,-10.111,.824,22.62,.334,steel,2.866);
  riser(b,-.333,-9.996,.72,22.61,.211,k?copper:enamel,2.843);
  for (let i=0;i<4;i++) {
    const x=2.452+i*.161;
    b.coat(i%3?iron:copper,Skin.Rust).drum(x,1.376,.778,.068,22.652,18);
  }
  // A diaphragm and linked drive. The lit slits show which side is under
  // pressure while fast-changing shadows still resolve the physical fins.
  const h=[-.14,3.816,5.927][k];
  b.coat(oxide,Skin.Rust).conduit([[-2.292,h-2.611,.957],[-2.292,h-1.84,1.463],
    [.761,h-1.84,1.477],[.761,h+.945,1.477],[1.996,h+1.481,.736]],.286,.573,26,10);
  b.coat(iron).box(1.067,h-.067,1.12,2.911,2.81,.867,.136);
  b.local(1.107,h,1.56,0,()=>{
    b.coat(steel).drum(0,0,0,1.278,.426,64,.09);
    b.coat(0x283544,Skin.Carbon).drum(0,.229,0,1.136,.261,64,.049);
    b.light(tint,3.619).ring(0,.378,0,1.071,1.103,.046,66);
    b.coat(enamel).drum(0,.408,0,.86,.136,53,.026);
    b.coat(iron).drum(0,.532,0,.462,.316,48,.036);
    for (let j=0;j<16;j++) {
      b.local(0,0,0,j*pi/8,()=>{
        b.coat(iron,Skin.Rust).box(.818,.424,0,.614,.189,.157,.023);
        bolt(b,.977,.524,0,.043,true);
      });
    }
  },quarter);
  handwheel(b,1.108,h,2.338,.374,hot);
  if (k%2!==0) {
    fan(b,.993,-3.157,1.052,1.255);
    lightbox(b,30,1.391,-1.168,.777,2.389,.791,0xff962f,2.847,true);
  } else {
    b.coat(steel).box(1.734,7.019,.743,2.539,3.295,.334,.163);
    b.coat(0x2a3436,Skin.Decal).panel(1.681,7.067,.914,2.217,2.915, true);
    lamp(b,1.657,8.629,1.021,2.26,0xffb179,4.46,true);
  }
  // Maintenance ledge along the top of the wet face.
  const base=8.843;
  b.coat(iron,Skin.Rust).box(0,base,1.532,w,.361,2.783,.061);
  gantry(b,0,base-.434,1.876,w,.652,1.481,oxide,1.181);
  railRun(b,0,base+.181,2.751,w-.119,k?rust:mustard);
  lamp(b,-1.618,base-.389,2.438,1.897,tint,6.329,true);
  if (b.lod) return;
  for (let j=0;j<5;j++) {
    const y=-6.85+j*4.067;
    b.coat(steel,Skin.Rust).link([-3.176,y,1.646],[-.129,y,1.646],.13,.11,0,.018);
    b.coat(iron).box(-1.39,y,1.715,.793,.361,.178,.023);
    bolts(b,-1.376,y,1.806,.289,.12,.026);
    if (j%3) {
      b.light(tint,4.879).box(-1.39,y,1.827,.387,.061,.057,.013);
      b.coat(coal,Skin.Rubber).cable([-1.417,y-.147,1.723],[-.214,y-.206,.923],.641,.031,21,10);
    }
  }
}

/** Rib arch supported on the outboard pump houses. There is no flat
 * ceiling under the throat; the machinery in the apex is backlit. */
export function pressureBow(b:Press,k:number) {
  const tint=k?0x77e6ff:0xff3d23;
  const arc=(t:number,inset:number,z:number):Point=>[(12.62-inset)*Math.sin(t),(8.221-inset)*Math.cos(t),z];
  const n=b.lod?16:42;
  for (const side of pair) {
    const z=side*.921;
    for (let i=0;i<n;i++) {
      const a=pi*(i/n-.5),c=pi*((i+1)/n-.5);
      const p=arc(a,.088,z),q=arc(c,.088,z),r=arc(a,.683,z),s=arc(c,.683,z);
      b.coat(iron,Skin.Rust).link(p,q,.324,.391,0,.041).link(r,s,.227,.256,0,.028);
      b.coat(steel).link(p,r,.137,.121,0,.017);
      b.coat(i%3===0?oxide:iron,Skin.Rust).link(p,s,.086,.074,0,.009);
      if (!b.lod || i%2===0) b.coat(iron).link(arc(a,.498,-.921),arc(a,.498,.921),.083,.076);
      if (i%6===2||i%6===3) {
        b.light(tint,3.814).link(arc(a,.896,z),arc(c,.896,z),.079,.083,10);
        if (i%6===3) b.coat(steel).link(arc(a,.926,z),arc(a,.321,z),.156,.226,0,.026);
      }
    }
    for (const inset of [.138,.48]) {
      const trace:Point[]=[];
      for (let i=0;i<=n;i++) trace.push(arc(pi*(i/n-.5),inset,z*.584));
      b.coat(inset<.24?steel:oxide,Skin.Rust).tube(trace,inset<.24?.149:.097,18);
    }
    const x=side*12.117;
    b.coat(iron,Skin.Rust).box(x,-5.711,0,1.325,11.51,2.562,.113);
    for (let i=0;i<5;i++) {
      b.coat(i%2?iron:oxide,Skin.Rust).box(x,-.331-2.622*i,0,1.514,.571,2.82,.054);
      b.coat(mustard,Skin.Caution).box(x,-.341-2.622*i,1.421,1.466,.324,.049,.012);
    }
    b.coat(coal,Skin.Rubber).cable([side*10.73,3.59,.731],[side*3.131,7.34,.772],1.428,.094,24,14);
  }
  b.coat(enamel,Skin.Panel).box(0,7.672,0,3.63,2.248,2.881,.191);
  hatch(b,0,7.703,1.448,3.123,1.578,iron,Print.Vent,true);
  lamp(b,0,6.509,.861,3.291,k?0xaefbff:0xffb358,6.891,true);
}

function wornRail(w:District,q:Section,s:number) {
  // Physical swept pipes: the outside edge cannot be escaped by walking
  // through a pipe, and the inside edges do not puncture a ride line.
  for (const [x,y,r,c] of [[.462,.879,.063,oxide],[.462,.425,.043,steel],
    [.979,-.209,.382,s>0?0x43586a:0x643c30],[1.858,-.029,.249,iron],[1.68,.457,.139,copper]]) {
    const path=[];
    for (let j=0;j<=cut;j++) {
      const p=lip(q,s,j,x,y);
      path.push(at(q,p[0],p[1],-p[2]));
    }
    layConduit(w,q,path,r,c,r>.098?14:5);
  }
  for (let i=0;i<cut;i+=2) {
    const [x,y,z]=lip(q,s,i,.477,.337);
    w.block(q,'prop',x,y,-z,.136,1.238,.131,'pipe','metal',iron);
    w.block(q,'prop',x+s*.327,y-.947,-z,1.607,.879,.208,'wall','metal',0x35424d);
  }
}
function rack(w:District,q:Section,s:number,i:number) {
  // 33 m between the two sill plates at Pressure Locks: four 7.48 m
  // bays, with a separate apron at each end. Do not project half a
  // fifth rack across a downstream landing or its checkpoint.
  const st=q.id===13?5.14+i*7.57:q.id===15?2.777+i*7.57:3.69+i*7.57,ratio=st/q.length;
  const deep=bankLow(q,ratio)+crown;
  const k=(i+q.id+(s>0?1:0))%3;
  const x=bankOffset(q,ratio)+s*(11.496+[.302,.71,.197][k]);
  const yaw=-s*quarter;
  const obj=setPiece(w,q,locate(q,x,deep-.813,st,yaw),'pumpLine',k,0x374450,[0,1.307,-.661,7.471,22.639,2.689]);
  part(w,obj,[-2.264,1.301,.931,1.37,22.633,1.36],'pipe').shape='drum';
  part(w,obj,[-1.071,1.307,.857,.773,22.642,.773],'pipe').shape='drum';
  part(w,obj,[1.107,[-.14,3.816,5.927][k],1.627,2.81,2.808,1.537]);
  part(w,obj,[0,8.608,1.507,7.48,.951,2.799]);
  part(w,obj,[0,9.574,2.743,7.42,1.109,.085],'rail');
  const tone=k===1?0x38d7ff:0xff3d19;
  w.light(q,x-s*2.614,deep+1.117,st,tone,67,13);
  w.emitter(q,'steam',x-s*2.721,deep+.046,st,s>0?0x66bdf9:0xd1a08a,1.374);
}
function arch(w:District,q:Section,ratio:number,k:number) {
  const s=q.length*ratio,y=bankLow(q,ratio)+crown+.735,x=bankOffset(q,ratio);
  const a=setPiece(w,q,locate(q,x,y,s,.014),'pressureBow',k,0x273540,[0,7.482,0,8.69,1.347,2.017]);
  part(w,a,[0,7.614,0,3.645,2.284,2.891]);
  for (const side of pair) {
    part(w,a,[side*12.113,-5.731,0,1.37,11.431,2.687]);
    const n=11;
    for (let i=0;i<n;i++) {
      const u=i/n*1.219,v=(i+1)/n*1.219;
      const x=side*12.166*Math.cos((u+v)/2),z=7.854*Math.sin((u+v)/2);
      part(w,a,[x,z,0,Math.abs((Math.cos(u)-Math.cos(v))*12.166)+.578,
        Math.abs((Math.sin(v)-Math.sin(u))*7.854)+.591,2.121]);
    }
  }
  w.light(q,x,y+5.644,s,k?0x86e8ff:0xff4532,143,17);
}
export function outfallSystems(w:District) {
  for (const q of w.sections) {
    if(q.type!=='surf')continue;
    const index=q.id;
    for (const s of pair) {
      wornRail(w,q,s);
      for (let i=0;i<(index===13?4:5);i++) rack(w,q,s,i);
    }
    if (index===46) {
      arch(w,q,.323,0);arch(w,q,.623,1);arch(w,q,.847,0);
    } else if(index===13) {
      arch(w,q,.171,1);arch(w,q,.417,1);arch(w,q,.659,0);arch(w,q,.891,0);
    } else if(index===15) {
      arch(w,q,.217,0);arch(w,q,.787,1);
    } else if(index===50) {
      arch(w,q,.091,0);arch(w,q,.619,1);arch(w,q,.838,1);
    } else if(index===52) {
      arch(w,q,.219,1);arch(w,q,.57,0);
    } else if(q.district===10) {
      arch(w,q,.227,1);arch(w,q,.753,0);
    } else {
      arch(w,q,.13,1);arch(w,q,.398,0);arch(w,q,.786,1);
    }
    const crest=bankLow(q,1)+crown;
    for (const s of pair) {
      bundle(w,q,[s*8.746,crown-bank.entry+5.908,2.116],[s*9.428,crest+5.259,q.length-.812],2.229,5,.077);
    }
    if (index===48||index===52||index===15) {
      bundle(w,q,[-13.11,9.624,2.164],[12.411,11.778,15.974],2.737,7,.069);
      bundle(w,q,[-12.741,7.023,19.136],[11.92,8.733,21.914],2.492,5,.06);
    }
  }
}
