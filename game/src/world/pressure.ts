/**
 * District II: the pressure exchange. An open, unlit horizon at the end
 * of a V drain reads as the end of the map. Here the eye follows a row
 * of pressure gauges into a wet lift house, turns through the siphons
 * and sees the open booking hall beyond the last balancing gate. The
 * later Long Sluice is the exposed return side of this same hydraulic
 * system. At Dusk the pipes carry cooling water into the antenna vault.
 *
 * +X across the bank, station positive downhill. A datum is always
 * measured from the ENTRY of one named section, never absolute altitude.
 * Everything above the lip can be reached in game: use real hulls on
 * the pressure vessels, stepped steel, catwalks, cables and fittings.
 */
import {at,bank,bankGrade,bankLow,bankOffset,type District,type Section} from './blueprint';
import {Press,Skin,type Point} from './fabricator';
import {bolt,bolts,black,coal,copper,enamel,fan,gantry,handwheel,hatch,iron,lamp,
  mustard,oxide,pair,quarter,railRun,riser,rust,seam,steel,turn,union,wax,zinc} from './hardware';
import {Print} from '../lighting/letterpress';
import {lightbox} from './signs';
import {blade,locate,overhead,panel,part,pumping,relative,ring,setPiece,stack} from './landing';
import {bundle,layConduit} from './suspension';
import {cabin,rail,tower} from './airwell';
import {fixture} from './fixtures';
import {Street} from './street-life';

const wetSteel=0x365655,ice=0x8ffdf6,fire=0xff6638;
const bore=bankGrade*bank.span;
const lip=(q:Section,t:number)=>bankLow(q,t)+bore;

/** Differential pressure receiver. A translucent-looking stripe is a
 * real set of enamel marker blocks lit by two separate filaments, not
 * a floating UI rectangle. The heavy covers overlap behind the bolts.
 * The brass plunger is eccentric to the catch vessel below it. */
export function equalizer(b:Press,k:number) {
  const c=k?0xff722e:0x51ffda,paint=k?0x814f36:wetSteel;
  const radial=b.lod?21:54;
  b.coat(iron,Skin.Rust).box(0,-.389,-.13,4.412,.777,3.842,.097);
  b.coat(steel).box(0,-.037,-.151,4.46,.187,3.858,.041);
  b.coat(seam,Skin.Rubber).drum(0,.284,-.239,1.682,.456,radial,.077);
  b.coat(iron,Skin.Rust).lathe(0,0,-.239,[[1.638,.392],[1.747,.531],[1.747,.72],
    [1.591,.781],[1.422,1.014],[1.381,1.418],[1.381,7.662],[1.372,7.793],
    [1.617,7.974],[1.631,8.213],[1.631,8.517],[1.438,8.719]],radial);
  for(let i=0;i<3;i++) {
    const y=1.093+i*2.237;
    b.coat(paint,Skin.Panel).drum(0,y+1.163,-.239,1.398,2.207,radial,.049);
    b.coat(oxide,Skin.Serrated).ring(0,y+.177,-.239,1.382,1.44,.112,radial);
    b.coat(steel,Skin.Rust).ring(0,y+2.036,-.239,1.369,1.506,.224,radial);
    b.coat(black,Skin.Rubber).ring(0,y+2.059,-.239,1.495,1.513,.028,radial);
    b.light(c,2.281).ring(0,y+2.219,-.239,1.373,1.473,.059,radial);
  }
  // The quadrant facing the walkway is accessible and labelled. The
  // rear carries a pair of insulated drain legs on bronze slide shoes.
  for(let i=0;i<8;i++) b.local(0,0,-.239,i*turn/8,()=>{
    b.coat(iron,Skin.Rust).box(0,4.432,1.425,.221,7.018,.183,.037);
    b.coat(steel).box(.016,4.334,1.527,.117,7.008,.042,.009);
    for(let row=0;row<4;row++) {
      const y=.719+row*2.281;
      b.coat(oxide,Skin.Rust).box(0,y,1.443,.433,.309,.441,.043);
      if(!b.lod)bolts(b,.007,y,1.671,.13,.081,.032);
    }
    if(!i||i===4)return;
    b.local(.447,0,1.343,.334,()=>{
      b.coat(i%3?0xf4ddbc:mustard,Skin.Decal,.067,i%3?Print.Serial:Print.Danger)
        .panel(.049,4.199,.06,.576,.346);
    });
  });
  b.coat(steel,Skin.Rust).drum(0,8.611,-.239,1.494,.331,radial,.062);
  b.coat(iron,Skin.Serrated).drum(0,8.872,-.239,1.007,.263,radial,.046);
  b.coat(zinc).drum(.029,9.816,-.312,.61,1.771,radial);
  b.coat(copper,Skin.Rust).drum(.029,10.448,-.312,.823,.429,radial,.031);
  b.coat(steel).drum(.029,10.743,-.312,.539,.301,radial,.059);
  b.light(c,2.626).drum(.029,10.881,-.312,.472,.066,radial);
  for(const s of pair) {
    const x=s*1.872;
    riser(b,x,.082,-.964,10.18,.207,oxide,2.24);
    b.coat(iron,Skin.Rust).conduit([[x,9.481,-.964],[x,10.164,-.964],
      [s*1.408,10.461,-.849],[s*.688,10.461,-.364]],.213,.328,b.lod?9:21,6);
    b.coat(iron,Skin.Rust).box(x,.199,-.94,.551,.451,.726,.058);
    b.coat(oxide,Skin.Rust).box(x,7.712,-.13,.387,.489,2.225,.041);
    b.coat(mustard,Skin.Caution).panel(x,7.704,1.002,.294,.327);
    for(let j=0;j<4;j++) {
      const y=.883+2.189*j;
      b.coat(steel).link([x,y,-.964],[x*.642,y,-.692],.217,.283,0,.03);
    }
    b.coat(black,Skin.Rubber).box(s*.557,4.447,1.487,.163,5.393,.154,.027);
    b.light(c,3.183).box(s*.553,4.446,1.576,.061,5.198,.043,.011);
    b.coat(oxide,Skin.Rust).box(s*2.021,.044,1.576,.294,.189,.239,.037);
    bolt(b,s*2.021,.146,1.576,.069,true);
  }
  b.coat(iron,Skin.Panel).box(0,4.438,1.389,1.147,5.842,.322,.081);
  b.coat(black,Skin.Glass).box(0,4.447,1.562,.846,5.176,.081,.031);
  for(let i=0;i<31;i++) {
    const y=2.073+i*.158;
    const wide=i%5===0;
    b.coat(wide?wax:steel,Skin.Panel).box(-.343+(wide?.041:0),y,1.602,
      wide?.223:.104,wide?.043:.016,.021);
    const head=k?14:23;
    if(i<=head)b.light(i===head?0xffcca2:c,i===head?4.318:1.121+.719*i/head);
    else b.coat(steel,Skin.Panel);
    b.box(.14,y,1.611,.433,.103,.033,.009);
    if(wide&&!b.lod)b.coat(0xccad78,Skin.Decal,.041,Print.Grid).panel(-.316,y+.068,1.619,.141,.061);
  }
  // The cage is broken up by an asymmetric bridge on the seaward
  // side. Front rail, flush drain, bolted box, and insulated lever.
  b.coat(iron,Skin.Rust).box(0,7.729,1.123,4.418,.317,2.167,.037);
  gantry(b,0,7.471,1.493,4.286,.482,1.316,oxide,.899);
  railRun(b,0,7.898,2.132,4.318,mustard);
  b.coat(black).box(-.479,8.363,1.657,1.677,.837,.489,.071);
  hatch(b,-.492,8.371,1.898,1.511,.706,enamel,Print.Grid);
  lightbox(b,k?30:64,-.323,7.559,2.209,2.273,.569,c,2.918,true);
  lamp(b,.161,7.179,1.763,3.129,0xffcb85,3.755,true);
  b.coat(iron,Skin.Rust).link([1.237,2.319,.374],[1.237,2.319,1.711],.413,.414,radial);
  handwheel(b,1.237,2.319,1.761,.456,k?0xff3714:mustard);
  if(b.lod)return;
  for(let i=0;i<19;i++) {
    const a=turn*i/19;
    bolt(b,1.592*Math.sin(a),.713,-.239+1.592*Math.cos(a),.059,true);
    bolt(b,1.303*Math.sin(a),8.793,-.239+1.303*Math.cos(a),.047,true);
  }
  for(let j=0;j<4;j++) {
    const x=-1.02+j*.119;
    b.coat(j===0?copper:coal,Skin.Rubber).conduit([[x,.099,1.303],[x,.831,1.309],
      [-1.042-j*.129,1.528,1.223],[-1.322-j*.126,3.961,.817],
      [-1.522-j*.104,4.429,.27],[-1.463,5.371,-.368]],.039,.142,10,6);
  }
}

/** Vessel collision keeps both open corners of the service turn. It is
 * NOT a rectangular volume from the skirt to the plunger. */
export function vessel(w:District,q:Section,x:number,y:number,s:number,hand:number,k:number) {
  const a=setPiece(w,q,locate(q,x,y,s,-hand*quarter),'equalizer',k,wetSteel,[0,-.359,-.122,4.49,.836,3.892]);
  part(w,a,[0,4.423,-.239,3.016,8.858,3.016],'pipe').shape='drum';
  part(w,a,[0,.532,-.239,3.413,1.036,3.413],'pipe').shape='drum';
  part(w,a,[.029,9.788,-.312,1.49,2.363,1.49],'pipe').shape='drum';
  part(w,a,[0,4.414,1.429,1.249,5.997,.369],'sign');
  part(w,a,[0,7.586,1.12,4.416,.618,2.164]);
  part(w,a,[0,8.397,2.132,4.361,1.114,.116],'rail');
  part(w,a,[-.483,8.374,1.687,1.701,.858,.602]);
  part(w,a,[-.323,7.55,2.204,2.398,.68,.332],'sign');
  part(w,a,[1.237,2.319,1.312,.903,.929,1.201],'pipe');
  for(const k of pair) {
    part(w,a,[k*1.872,5.162,-.964,.486,10.251,.486],'pipe').shape='drum';
    part(w,a,[k*1.384,10.377,-.721,1.363,.581,.831],'pipe');
  }
  w.spill(q,x-hand*2.04,y+3.398,s,k?fire:ice,72,12.679);
  w.emitter(q,'steam',x-hand*.176,y+10.997,s,k?0xffbb90:0x99eeff,1.751);
  return a;
}

interface Gorge {
  id:number;                 // one specific civil excavation
  reach:number;              // transverse sign on the near shoulder
  nearSide:number;           // side on which the receiver gantry starts
  feed:number;               // illuminated bridge across the throat
  bridge:number;             // yaw of that bridge
  exit:number;               // final power-loom gallery position
  flags:[number,number,number];
  beam:number;
  tint:number;
}
const openCuts:Gorge[]=[
  {id:13,reach:.241,nearSide:-1,feed:.318,bridge:.067,exit:.932,flags:[8,6,7],beam:0x67d9ff,tint:0xff7f39},
  {id:15,reach:.192,nearSide:1,feed:.49,bridge:-.138,exit:.862,flags:[6,3,8],beam:0x8cfff2,tint:0xff4b19},
  {id:48,reach:.197,nearSide:-1,feed:.643,bridge:.189,exit:.941,flags:[3,8,6],beam:0x5fcfff,tint:0xff5631},
  {id:50,reach:.271,nearSide:1,feed:.339,bridge:-.079,exit:.917,flags:[7,6,8],beam:0x8cddff,tint:0xfb420e},
  {id:52,reach:.146,nearSide:-1,feed:.491,bridge:-.147,exit:.807,flags:[8,7,3],beam:0x4bdcff,tint:0xff712f},
  {id:89,reach:.218,nearSide:1,feed:.288,bridge:.114,exit:.931,flags:[6,3,8],beam:0xa493ff,tint:0xff1376},
  {id:91,reach:.252,nearSide:-1,feed:.49,bridge:-.178,exit:.879,flags:[8,6,7],beam:0x76efff,tint:0xff336e},
];

function gorge(w:District,g:Gorge) {
  const q=w.sections[g.id],n=q.length,h=g.nearSide;
  const atT=(t:number,x:number)=>bankOffset(q,t)+x;
  // Punctuate the silhouette with unequal service apartments. Installation
  // depths include room backs on the OUTSIDE of the pipe gallery. The
  // floor of the oldest building starts directly on the upper catwalk.
  const count=Math.floor(n/7.79);
  for(const side of pair) {
    const colour=side===h?g.tint:g.beam;
    for(let i=0;i<count;i++) {
      const st=n*.5+(i-(count-1)/2)*7.797;
      const t=st/n;
      const base=lip(q,t)+2.253;
      const phase=q.id*2+i*3+side;
      const out=14.411+Math.max(0,q.curve*side)+((i+q.id*2)%3)*.841;
      stack(w,q,side,st,out,-1,3+phase%4,phase,true,base);
      const x=atT(t,side*8.849);
      w.spill(q,x,lip(q,t)-1.713,st,i%3===1?0xb3d3ff:colour,62,13);
      if(i%2===0)w.emitter(q,'rainSheet',x,lip(q,t)+1.51,st,colour,1.32);
    }
    const station=side===h?.32:.752;
    vessel(w,q,atT(station,side*11.89),lip(q,station)+8.316,station*n,side,side===h?1:0);
    const pts=[];
    for(let j=0;j<7;j++) {
      const t=.047+j*.148;
      pts.push(at(q,atT(t,side*10.041),lip(q,t)+5.05,t*n));
    }
    layConduit(w,q,pts,.243,side===h?oxide:steel,12);
  }
  for(let i=0;i<3;i++) {
    const u=[g.reach,.513,.791][i],side=i===1?-h:h;
    blade(w,q,atT(u,side*(i===1?9.078:9.377)),lip(q,u)+(.413+1.273*i),u*n,side,g.flags[i]);
  }
  const mid=g.feed;
  overhead(w,q,atT(mid,h*.692),lip(q,mid)+8.79,n*mid,g.bridge,2);
  rail(w,q,atT(g.exit,-h*.73),lip(q,g.exit)+7.547,n*g.exit,1,-g.bridge*.733);
  panel(w,q,atT(.698,-h*7.309),lip(q,.698)+4.309,n*.698,q.district===10?2:q.id===13?1:3,h*.221);
  bundle(w,q,[atT(.106,-h*10.67),lip(q,.106)+5.86,n*.106],
    [atT(.697,h*12.84),lip(q,.697)+8.323,n*.697],2.976,6,.083);
  bundle(w,q,[atT(.448,h*11.991),lip(q,.448)+6.671,n*.448],
    [atT(.891,-h*12.011),lip(q,.891)+4.796,n*.891],2.539,5,.069);
  bundle(w,q,[atT(.616,-h*11.91),lip(q,.616)+4.653,n*.616],
    [atT(.694,h*12.463),lip(q,.694)+3.435,n*.694],1.578,3,.047);
  w.spot(q,atT(.924,-h*5.518),lip(q,.924)+4.377,n*.924,
    atT(.695,h*1.218),bankLow(q,.695)+1.113,n*.695,g.tint,1644,.432,31,.097);
}

/** The pressure break has a loaded deck at the halfway lip, not a
 * continuation of the slide. The following exchange is 13 m lower. */
function filterDeck(w:District) {
  const q=w.sections[14],x=new Street(w,q);
  vessel(w,q,-9.923,0,4.688,-1,0);vessel(w,q,10.218,0,7.33,1,1);
  rail(w,q,-.461,13.084,5.89,0,.096);
  bundle(w,q,[-9.16,8.713,7.468],[10.311,9.144,3.74],1.684,5,.058);
  x.service(5.641,3.969,0,-1.383);x.sacks(5.376,2.514,3);
  x.border(4.881,9.83,1,-1.514);
  x.pole(-5.671,1.318,1);x.pole(-5.502,2.477,1);
  x.barrel(-5.147,10.729,1,.433);x.trunk(-4.011,11.416,0,-.18);
  x.post(-6.473,11.391,0,quarter-.611);
  w.spot(q,-6.518,8.734,4.117,1.31,.01,9.39,0x61ffe9,1712,.436,23,.131);
  const e=w.sections[16],a=new Street(w,e);
  for(const side of pair) {
    const h=side>0?10.511:10.629;
    for(let j=0;j<3;j++)stack(w,e,side,3.726+7.82*j,h,j===0?4:j===1?1:3,
      side===1?3+j:5-j,j+(side>0?4:1));
    vessel(w,e,side*9.111,0,side===1?4.393:16.222,side,side===1?1:0);
    blade(w,e,side*7.511,6.614,side===1?13.743:10.549,side,side===1?12:8);
  }
  overhead(w,e,.117,10.277,15.521,.143,1);
  bundle(w,e,[-9.451,8.421,4.209],[9.914,10.823,14.491],2.081,5,.041);
  a.cart(-5.849,5.121,1,.209);a.covered(-6.037,8.757,0,-quarter+.119);
  a.post(-6.006,15.722,0,quarter);a.machine(-6.02,18.485,1,quarter);
  a.sacks(-5.378,20.151,4);a.bench(6.631,11.799,0,-quarter);
  a.bin(6.027,15.353,0,-quarter);a.trunk(5.894,17.219,3,.157);
  a.service(6.133,19.383,0,-.733);a.pole(6.121,21.732,0);
  fixture(w,e.id,'junction',-5.737,1.838,1,.438);
  fixture(w,e.id,'steamRiser',6.436,8.202,0,-1.059);
  w.spot(e,5.697,9.14,14.515,-3.794,.246,7.4,0xffbb78,2198,.349,26,.151);
  const gap=w.sections[17];
  rail(w,gap,-.142,-6.442,2.919,0,-.171);
  rail(w,gap,.724,14.096,2.231,1,.08);
  tower(w,gap,-18.988,-5.811,3.518,1,quarter);
  tower(w,gap,19.138,1.938,5.113,2,-quarter);
  bundle(w,gap,[-11.827,-3.189,2.41],[13.364,-5.034,4.871],3.177,5,.063);
}

/** Two enclosed turbine courtyards. A sluice/exchange motif appears
 * in each but the masses, perspective, signage and spill are opposed.
 * The lifting leaf must stay free under the high inlet sill. */
function terminal(w:District,q:Section) {
  const main=q.id===18,side=main?-1:1;
  const half=q.width*.5,l=q.length,datum=main?1:0;
  const a=new Street(w,q);
  for(const dir of pair) {
    const st=dir===side?14.117:24.01;
    const count=Math.floor(l/7.798);
    for(let i=0;i<count;i++) {
      const at=l*.5+(i-(count-1)/2)*7.798;
      const plant=Math.abs(at-st)<4.61;
      const phase=i*2+(main?7:0)+(dir===1?4:0);
      stack(w,q,dir,at,half+(plant?5.117:1.238),plant?-1:(i+datum+3)%5,
        3+phase%4,phase);
    }
    vessel(w,q,dir*(half+1.892),0,st,dir,dir===side?1:0);
    const u=dir===side?23.113:11.343;
    blade(w,q,dir*(half-1.321),6.678,u,dir,dir===side?(main?13:7):(main?12:8));
    a.post(dir*(half-.962),u-3.037,dir===side?1:0,-dir*quarter+.19);
    a.covered(dir*(half-1.673),u+2.617,dir===side?1:0,-dir*quarter+.063);
    a.trunk(dir*(half-1.649),u+4.619,1,.317);
    const ink=dir===side?fire:ice;
    bundle(w,q,[dir*(half+.72),10.921,3.411],[dir*(half+.936),8.731,l-5.419],2.103,5,.059);
    layConduit(w,q,[at(q,dir*(half+.634),9.763,2.74),at(q,dir*(half+.634),9.763,l-3.29)],
      .197,dir===side?copper:steel,10);
    w.spot(q,dir*(half-.837),10.417,u,dir*1.748,1.311,u-8.633,ink,2241,.44,29,.147);
  }
  a.machine(side*(half-1.113),6.019,1,-side*quarter);
  a.sacks(side*(half-1.583),7.743,4);
  a.barrel(side*(half-1.616),9.136,1,.431);
  a.bench(-side*(half-1.307),5.121,0,side*quarter);
  a.pole(-side*(half-1.327),3.485,1);
  a.bin(-side*(half-1.131),28.811,0,side*quarter);
  a.sacks(-side*(half-1.529),30.873,5);
  fixture(w,q.id,'powerLead',side*(half-1.738),11.112,0,-side*quarter);
  fixture(w,q.id,'junction',side*(half-1.743),13.177,1,-side*quarter);
  fixture(w,q.id,'neonStand',-side*(half-1.417),6.935,0,side*quarter-.343);
  overhead(w,q,-side*.771,11.071,8.163,side*.117,main?3:2);
  rail(w,q,side*.238,15.614,25.663,1,-side*.154);
  bundle(w,q,[-half-.31,11.573,8.612],[half+.227,9.914,19.673],2.433,6,.059);
  bundle(w,q,[-half-.744,8.537,l-10.718],[half+.773,11.521,l-21.13],1.84,4,.076);
  if(main) {
    // Pressurized water still turns the fan behind the horizontal bridge.
    // Leave the full 10.5 m bearing height for the next rail platform.
    pumping(w,q,.197,18.917,l-5.106,1);
    panel(w,q,-6.594,8.881,26.873,1,.284);
    ring(w,q,7.798,5.845,18.579,1,-.327);
  } else {
    tower(w,q,23.418,9.228,22.606,1,-quarter);
    tower(w,q,-24.107,-6.722,13.063,0,quarter);
    panel(w,q,8.042,8.047,29.824,3,-.281);
    ring(w,q,-9.864,6.53,19.719,0,.31);
    overhead(w,q,.108,13.686,l-7.387,-.079,2);
  }
  w.spot(q,2.811,13.117,l-7.161,-3.794,0,l-16.422,main?0xffcca8:0x62befb,2851,.376,31,.247);
}

function intervals(w:District) {
  for(const n of [49,51]) {
    const q=w.sections[n],a=new Street(w,q),s=n===49?1:-1;
    rail(w,q,0,12.967,6.337,0,s*.127);
    a.pole(-s*5.846,1.19,1);
    a.pole(-s*5.847,2.528,1);a.sacks(-s*5.911,4.166,3);
    a.service(s*6.157,4.829,n%2,-s*quarter);
    fixture(w,n,'steamRiser',s*6.398,7.681,0,-s*quarter);
    blade(w,q,-s*8.122,5.821,6.629,-s,n===49?7:6);
    bundle(w,q,[-11.222,9.497,6.711],[11.694,7.871,2.672],1.979,5,.054);
    w.spot(q,-s*6.428,7.516,6.118,s*2.194,.139,2.884,n===49?ice:fire,1694,.497,23,.137);
  }
  const q=w.sections[53],a=new Street(w,q);
  for(const s of pair) {
    vessel(w,q,s*10.302,0,s===1?15.423:5.171,s,s===1?1:0);
    tower(w,q,s*17.194,-5.214,s>0?6.879:15.874,s>0?2:0,-s*quarter);
    a.covered(s*5.683,s>0?6.698:19.281,s>0?0:1,-s*1.497);
    a.pole(s*5.311,11.238,0);
    a.barrel(s*5.453,13.912,s>0?1:0,.072);
    blade(w,q,s*7.817,s>0?6.392:7.412,s>0?10.698:17.128,s,s>0?8:3);
  }
  overhead(w,q,.187,11.838,9.687,.136,3);
  rail(w,q,-.483,-5.47,24.716,1,-.121);
  bundle(w,q,[-12.761,6.153,11.127],[9.231,7.641,19.593],1.611,4,.065);
  w.spot(q,6.07,10.144,10.531,-3.294,.36,4.427,ice,1869,.412,26,.116);
  a.cart(-5.142,6.628,0,.481);a.trunk(-4.714,8.229,2,-.13);
  a.bench(5.949,18.617,1,-quarter);
  a.machine(5.736,21.133,0,-quarter);
  fixture(w,53,'relayDrone',-4.826,15.831,0,1.113);
  fixture(w,53,'tubeRail',4.929,3.479,0,-quarter-.167);
  fixture(w,53,'steamRiser',-4.919,21.339,1,quarter);
  for(const d of pair) {
    layConduit(w,q,[at(q,d*7.173,-.81,.11),at(q,d*7.173,-.81,25.976)],.322,oxide,9);
    bundle(w,q,[d*8.184,6.291,5.914],[d*9.782,9.132,25.622],2.319,6,.053);
  }
  const dash=w.sections[54];
  bundle(w,dash,[-10.856,-3.922,4.878],[10.743,-3.126,7.49],2.771,5,.068);
  rail(w,dash,0,15.841,7.372,1,-.091);
  cabin(w,dash,-7.636,9.539,8.001,1,-.091);
  tower(w,dash,16.863,-4.823,6.621,1,-quarter);
  tower(w,dash,-18.376,3.774,3.183,2,quarter);
  blade(w,dash,8.886,5.719,4.063,1,7);
  blade(w,dash,-10.411,4.223,6.368,-1,8);
  bundle(w,dash,[-17.284,9.718,8.212],[14.716,11.336,5.715],2.147,7,.069);
  bundle(w,dash,[-10.121,6.931,2.178],[10.219,9.156,13.871],1.376,5,.057);
  panel(w,dash,4.921,9.718,10.881,0,-.172);
  w.spot(dash,-8.012,8.237,8.636,.281,-.119,-3.162,0xffbf57,2227,.396,26,.174);
  w.spot(dash,7.311,8.211,10.318,-2.792,-1.128,4.163,0x5dc1ff,2360,.339,28,.195);
  w.emitter(dash,'steam',-6.068,-5.619,5.022,0x82ccff,3.612);
}

export function pressureExchange(w:District) {
  for(const g of openCuts)gorge(w,g);
  filterDeck(w);
  terminal(w,w.sections[18]);
  intervals(w);
  terminal(w,w.sections[55]);
}
