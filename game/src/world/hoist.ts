/**
 * Lift basin / receiving plant.
 *
 * The main trolley is driven along the outside of a freight tube. Its
 * guide shoes follow two vertical I rails; the smaller cage is slung
 * below a deep transfer. A circular inspection viaduct is assembled from
 * equal chord cassettes. All dimensions below are in metres.
 */
import { District,at,type Placement,type Section } from './blueprint';
import { Print } from '../lighting/letterpress';
import { Press,Skin,type Point } from './fabricator';
import { aqua,black,bolt,bolts,coal,copper,enamel,gantry,grate,hatch,iron,lamp,mustard,oxide,
  pair,pi,quarter,railRun,riser,rust,seam,sodium,steel,turn,union,wax,zinc } from './hardware';
import { locate,part,relative,setPiece } from './landing';
import { bundle,layConduit } from './suspension';

// Tangent frames are used for the chords. Thus adjacent facets share
// the same mitres, even on the innermost tow rail and the outer gutter.
const facets=44, radius=11.887, halfDepth=1.164;
const chord=(z:number)=>(radius+z)*Math.tan(pi/facets);
const orbit={x:2.112,y:11.638,s:37.984};

/** Closed, tapered stock with outer and inner faces sharing a datum. */
function sector(b:Press,y:number,z0:number,z1:number,h:number) {
  const p=(s:number,z:number,v:number):Point=>[s*chord(z),y+v*.5*h,z];
  const a=p(-1,z0,1),b0=p(-1,z1,1),c=p(1,z1,1),d=p(1,z0,1);
  const A=p(-1,z0,-1),B=p(-1,z1,-1),C=p(1,z1,-1),D=p(1,z0,-1);
  b.quad(a,b0,c,d);
  b.quad(D,C,B,A);
  b.quad(B,C,c,b0);
  b.quad(D,A,a,d);
  b.quad(A,B,b0,a);
  b.quad(C,D,d,c);
}

/** Guardrails, open lower frame, offset toe light, signal ribbon and
 * a raised service web are manufactured as one replaceable radial bay. */
export function orbitBay(b:Press,k:number) {
  const colour=k===1?0xff4a7e:k===2?sodium:0x71f8ff;
  b.coat(iron,Skin.Rust);
  sector(b,-.228,-halfDepth,halfDepth,.411);
  b.coat(steel,Skin.Panel);
  sector(b,-.021,-1.098,1.098,.059);
  b.coat(black,Skin.Rubber);
  sector(b,.012,-.713,.713,.025);
  for (const j of pair) {
    const z=j*(halfDepth-.025);
    const half=chord(z),span=half*2;
    b.coat(iron,Skin.Rust).box(0,-.672,z,span,.13,.117,.017);
    b.coat(steel).box(0,-.117,z,span,.091,.124,.012);
    b.coat(steel,Skin.Rust).box(0,.152,z,span,.291,.068,.014);
    b.coat(black).box(0,-.323,z+j*.046,span,.219,.034,.011);
    b.light(colour,k===2?.744:1.742).box(0,-.298,z+j*.071,span-.111,k===1?.172:.078,.039,.009);
    b.coat(iron,Skin.Rust).box(-half+.046,.253,z,.088,1.893,.121,.016);
    for (const v of [.527,.84,1.13]) {
      const r=v>1?.079:.042;
      b.coat(v>1?enamel:steel,Skin.Rust).link([-half,v,z],[half,v,z],r,r,12);
    }
    b.coat(steel).link([-half,-.693,z],[half,-.403,z],.109,.087,0,.013);
    b.coat(iron,Skin.Rust).link([half,-.618,z],[0,-.413,z],.086,.083,0,.013);
    if (k===2) {
      b.coat(iron).box(0,.674,z,.972,.746,.097,.024);
      b.coat(0xa17943,Skin.Caution).box(0,.911,z,.912,.149,.124,.008);
      b.light(sodium,3.7).box(0,.451,z,.779,.064,.139,.007);
      b.coat(iron).box(-half+.049,1.179,z,.169,.347,.174,.023);
      b.light(0xfe2212,5.019).drum(-half+.049,1.428,z,.071,.153,12,.014);
    }
    if (b.lod) continue;
    b.coat(0x4b4744,Skin.Rust).box(half-.178,.129,z+j*.059,.319,.26,.081,.031);
    bolts(b,half-.181,.133,z+.093,.11,.08,.022);
    b.coat(black,Skin.Rubber).cable([-half,-.399,z],[half,-.485,z],.366,.026,16,8);
    b.coat(zinc).box(half-.182,.682,z,.151,1.129,.168,.017);
    bolt(b,half-.182,.979,z+.089,.033);
  }
  b.coat(iron,Skin.Rust).box(0,-.69,0,.139,.123,2.388,.012);
  for (let i=0;i<4;i++) {
    const z=(i-1.5)*.449,half=chord(z)+.018;
    const size=i===1?.308:i===3?.221:.118;
    b.coat(i===0?oxide:i===1?iron:steel,Skin.Rust).link([-half,-.557,z],[half,-.557,z],size,size,19);
    if (k===2) b.local(.371,-.557,z,0,()=>union(b,0,0,0,size*.52,false),0,quarter);
  }
  if (k) lamp(b,.013,-.774,.038,1.238,k===2?0xff7823:0xa8fdff,k===2?4.166:1.738,true);
}

/** Compensating arm carried by a pylon at each intersection. */
export function orbitShoe(b:Press,k:number) {
  b.coat(iron,Skin.Rust).box(0,-.439,.023,2.261,.881,2.884,.073);
  b.coat(steel).box(0,-.858,.081,2.396,.193,2.799,.049);
  for (const s of pair) {
    const z=s*.972;
    b.coat(iron,Skin.Rust).link([0,-5.091,z],[-2.717,-.441,z],.391,.397,0,.038);
    b.coat(iron,Skin.Rust).link([0,-4.028,z],[2.729,-.672,z],.451,.398,0,.048);
    b.coat(black,Skin.Rubber).link([0,-4.14,z],[2.895,-.828,z],.127,.139,14);
    b.coat(0xa4532a,Skin.Caution).box(0,-.464,1.479*s,1.988,.533,.078,.014);
    b.coat(iron).box(s*.754,-3.681,z,.529,5.917,.486,.074);
  }
  for (let i=0;i<8;i++) {
    const y=-1.851-i*.581;
    b.coat(steel).box(0,y,.927,1.951,.111,.131,.023);
    b.light(k?0xfe3a27:0x4bdeff,1.785).box(.218,y,1.003,.859,.066,.033,.008);
  }
  b.coat(iron).box(0,-5.471,0,1.769,1.113,2.517,.132);
  hatch(b,0,-5.466,1.242,1.128,.941,enamel,Print.Service);
  b.coat(oxide,Skin.Rust).box(0,-6.433,0,2.518,.583,2.986,.078);
}

/** Two parallel guide beams and the bearing faces of their replaceable
 * sections. The box web and both flanges are visible edge-on. */
const guideH=37.681, guideX=1.543, guideZ=-.622;
function beam(b:Press,x:number,z:number) {
  b.coat(iron,Skin.Rust).box(x,0,z,.102,guideH,.209,.012);
  b.coat(steel,Skin.Rust).box(x,0,z+.115,.214,guideH,.067,.012);
  b.coat(steel,Skin.Rust).box(x,0,z-.119,.219,guideH,.059,.017);
  b.coat(zinc).box(x,0,z+.147,.056,guideH,.025,.007);
  for (let j=1;j<9;j++) {
    const y=(j/9-.5)*guideH;
    b.coat(0x302931,Skin.Rust).box(x,y,z,.284,.483,.39,.031);
    b.coat(j%2?oxide:enamel,Skin.Rust).box(x,y,z+.199,.267,.407,.064,.014);
    if (!b.lod) bolts(b,x,y,z+.236,.071,.142,.026);
  }
}
export function liftGuides(b:Press,k:number) {
  const color=k?0x76fdff:0xff9f4a;
  for (const s of pair) {
    const x=s*guideX;
    beam(b,x,guideZ);
    // The feeder cable and the oiler return run in the shadow of the web.
    for (let i=0;i<2;i++) {
      b.coat(i===0?black:copper,Skin.Rubber).drum(x+s*(.177+i*.102),0,guideZ-.043,.036,guideH,12,.012);
    }
    for (let j=1;j<10;j++) {
      const y=(j/10-.5)*guideH;
      b.coat(iron,Skin.Rust).box(x+s*.162,y,guideZ,.411,.117,.241,.017);
      if (j%2===1) continue;
      b.coat(iron).box(x+s*.281,y,guideZ+.037,.214,.491,.281,.038);
      b.light(color,2.496).box(x+s*.281,y+.021,guideZ+.19,.129,.301,.067,.023);
      b.coat(steel).box(x+s*.281,y+.141,guideZ+.211,.182,.029,.116,.007);
    }
  }
  for (const sign of pair) {
    const y=sign*(guideH/2-.147);
    b.coat(iron,Skin.Panel).box(0,y,guideZ,3.919,.336,.625,.047);
    b.coat(steel).box(0,y+.157,guideZ,3.947,.126,.726,.022);
    b.coat(oxide,Skin.Caution).box(.618,y,guideZ+.317,2.355,.189,.079,.011);
    b.coat(wax,Skin.Decal,.079,Print.Barcode).panel(-1.102,y,guideZ+.337,.791,.276);
    for (const s of pair) {
      b.coat(iron,Skin.Rust).box(s*1.479,y,guideZ,.687,.711,.874,.061);
      b.coat(steel).box(s*1.477,y,guideZ+.431,.48,.559,.219,.033);
      b.light(color,3.071).box(s*1.471,y,guideZ+.556,.353,.133,.062,.016);
      if (!b.lod) bolts(b,s*1.48,y,guideZ+.557,.171,.179,.028);
    }
  }
}

/** Four reeved wheels, twin drive housings and access grilles. */
export function traveller(b:Press,k:number) {
  b.coat(iron,Skin.Rust).box(0,.011,.014,4.017,.774,2.153,.122);
  b.coat(0x734533,Skin.Rust).box(0,.393,.056,4.226,.197,2.331,.052);
  b.coat(steel).box(0,-.349,.017,4.118,.169,2.477,.042);
  for (const side of pair) {
    const x=side*1.228;
    b.coat(enamel).box(x,-.229,.127,.992,.883,2.476,.063);
    b.coat(iron,Skin.Rust).box(x,.217,-.264,1.108,1.37,1.513,.146);
    b.coat(black,Skin.Rubber).box(x,.039,1.326,.834,.559,.187,.027);
    b.light(k?0xff8334:0x7affff,1.813).box(x,.108,1.437,.747,.062,.046,.008);
    b.coat(0x9b5a37,Skin.Caution).box(x,-.118,1.421,.644,.201,.064,.013);
    b.coat(steel).link([x,-.315,.812],[side*1.831,.388,-.429],.117,.126,0,.014);
    b.coat(black,Skin.Rubber).cable([x,-.29,.947],[side*.179,-.292,.673],.884,.054,19,11);
    b.local(side*1.758,.192,.031,0,()=>{
      b.coat(iron,Skin.Rust).drum(0,0,0,.629,1.821,36,.047);
      for (let i=0;i<6;i++) b.coat(steel).ring(0,.647-i*.241,0,.497,.692,.074,36);
    },quarter);
  }
  b.coat(0x233642,Skin.Panel).box(.011,.091,.881,1.782,.872,.968,.063);
  b.coat(wax,Skin.Decal,.089,Print.Lift).panel(0,.152,1.378,1.192,.542);
  for (let i=0;i<4;i++) {
    const x=(i-1.5)*.496;
    b.local(x,-.372,-.097,0,()=>{
      b.coat(iron,Skin.Rust).drum(0,0,0,.417,.359,30,.027);
      b.coat(black,Skin.Rubber).ring(0,0,0,.379,.421,.092,30);
      for (const s of pair) {
        b.coat(steel).ring(0,s*.137,0,.312,.477,.071,36);
        b.coat(oxide,Skin.Rust).drum(0,s*.144,0,.108,.138,20,.016);
      }
    },0,quarter);
    b.coat(iron).box(x+.209,-.213,-.082,.107,.873,.684,.032);
  }
  if (!b.lod) {
    for (const s of pair) {
      hatch(b,s*1.293,.167,.699,.839,.708,iron,Print.Grid,true);
      bolts(b,s*1.241,-.096,1.477,.351,.184,.031);
      b.coat(iron).box(s*1.918,.013,1.134,.306,.647,.161,.031);
      lamp(b,s*1.781,-.421,1.161,.658,0xff7221,4.497);
    }
  }
}

/** A large service rib hung on the return face of a tower. */
export function pipeOrgan(b:Press,k:number) {
  const light=k?0xff217a:0x50ebff;
  b.coat(iron,Skin.Panel).box(0,0,-.007,3.743,35.92,.328,.046);
  for (let i=0;i<4;i++) {
    const x=[-1.331,-.332,.697,1.384][i],r=[.281,.538,.203,.121][i];
    riser(b,x,-17.964,.812,35.996,r,i===1?0x3e525c:i===3?oxide:steel,3.959);
    b.coat(black,Skin.Rubber).drum(x-.249,0,1.133,.031,35.927,10);
  }
  for (let i=0;i<9;i++) {
    const y=(i-4)*3.991;
    b.coat(iron,Skin.Rust).box(0,y,.677,3.937,.218,1.49,.026);
    b.coat(steel).box(0,y,1.445,3.712,.146,.18,.029);
    b.coat(iron,Skin.Panel).box(-.365,y+.048,1.499,1.923,.354,.246,.058);
    b.light(light,i%3===1?.368:2.903).box(-.306,y+.052,1.627,1.583,.089,.083,.027);
    if (i%3===1) {
      grate(b,0,y+.179,2.023,3.857,1.277,.107);
      railRun(b,0,y+.177,2.571,3.987,i===7?mustard:steel);
      lamp(b,.616,y+.029,2.593,1.448,sodium,4.397,true);
      for (const sign of pair) {
        b.coat(iron,Skin.Rust).link([sign*1.783,y-1.773,.192],[sign*1.763,y+.027,2.453],.149,.116,0,.016);
      }
    }
    if (b.lod) continue;
    b.coat(black,Skin.Rubber).cable([-.113,y+.012,1.197],[1.619,y+.039,1.053],1.164,.049,14,7);
    b.coat(rust,Skin.Rust).cable([-1.667,y+.122,1.101],[.013,y+.247,1.133],.893,.022,14,8);
  }
}

/** A work light rigged at a seam on the service side of a run board.
 * Feet and tension rods are kept outside the entire contact band. */
export function boardLight(b:Press,k:number) {
  b.coat(iron,Skin.Rust).box(0,.435,-.041,.716,1.581,.344,.049);
  b.coat(steel,Skin.Panel).box(0,.477,.159,.581,1.379,.189,.037);
  bolts(b,0,.456,.262,.217,.598,.039);
  b.coat(iron,Skin.Rust).box(0,.133,.83,.287,.173,1.493,.056);
  b.coat(0x885031,Skin.Caution).box(0,.199,.796,.291,.096,.719,.016);
  for (const side of pair) {
    b.coat(steel,Skin.Rust).link([side*.162,1.033,.139],[side*.162,.156,1.438],.082,.082,12);
    b.coat(iron).box(side*.174,.149,1.379,.189,.292,.241,.032);
    b.coat(black,Skin.Rubber).cable([side*.158,.303,.241],[side*.071,.14,1.271],.316,.027,18,9);
  }
  b.coat(black).box(0,.018,1.457,1.382,.184,.777,.043);
  b.coat(rust,Skin.Panel).box(0,.092,1.44,1.571,.126,.784,.026);
  b.coat(steel).box(0,.172,1.391,1.322,.082,.583,.027);
  b.coat(iron).box(0,.251,1.429,.397,.234,.441,.056);
  for (let i=0;i<3;i++) lamp(b,0,-.039,1.207+i*.246,1.276,k?0xff892b:0xffb14e,7.686,true);
  for (let i=-3;i<=3;i++) b.coat(steel).box(i*.171,-.211,1.453,.012,.026,.741,.006);
  b.coat(iron).box(0,-.134,1.832,1.39,.264,.091,.023);
  b.light(0xff8b27,2.134).box(0,-.127,1.881,.799,.064,.035,.008);
  for (const side of pair) {
    b.coat(iron).box(side*.678,-.102,1.457,.148,.241,.771,.037);
    b.light(sodium,2.983).box(side*.756,-.11,1.448,.031,.121,.546,.009);
  }
}

function circle(w:District,q:Section) {
  for (let i=0;i<facets;i++) {
    const angle=i/facets*turn;
    const a=orbit.x+radius*Math.sin(angle),s=orbit.s-radius*Math.cos(angle);
    const k=i%11===0?2:i%3===1?1:0;
    const site=locate(q,a,orbit.y,s,angle);
    const p=setPiece(w,q,site,'orbitBay',k,0x31434e,[0,-.367,0,2*chord(0)+.033,.793,2*halfDepth]);
    for (const sign of pair) {
      const z=sign*(halfDepth-.04);
      part(w,p,[0,.606,z,2*chord(z),1.227,.104],'rail');
    }
    if (i%11===0) {
      w.light(q,a,orbit.y-1.127,s,0x27baff,48,10.23);
    }
    if (i!==13 && i!==32) continue;
    const shoe=setPiece(w,q,site,'orbitShoe',i===13?0:1,0x4d5562,[0,-.467,0,2.511,.936,2.967]);
    part(w,shoe,[0,-3.716,0,2.108,5.991,2.711]);
    part(w,shoe,[0,-6.333,0,2.624,.799,3.019]);
    for (const k of pair) {
      for (const j of pair) layConduit(w,q,[at(shoe,0,-4.376,-j*.972),
        at(shoe,k*2.718,-.512,-j*.972)],.199,iron,2);
      layConduit(w,q,[at(shoe,k*.647,-6.424,0),at(shoe,k*.647,-37.96,0)],.499,iron,7);
    }
  }
  bundle(w,q,[-10.647,14.768,27.354],[-6.192,11.47,29.912],.917,5,.063);
  bundle(w,q,[12.512,16.619,26.549],[9.348,11.771,28.49],1.218,3,.082);
}

function guidePair(w:District,q:Section,car:Placement,k:number,top:number) {
  const head=relative(car,0,top,0);
  const rack=setPiece(w,q,head,'traveller',k,0x503833,[0,0,0,4.118,1.133,2.681]);
  part(w,rack,[0,-.24,.115,2.006,1.021,1.637]);
  const guides=setPiece(w,q,relative(head,0,-guideH/2,0),'liftGuides',k,0x3b464a,
    [-guideX,0,guideZ,.301,guideH,.359]);
  part(w,guides,[guideX,0,guideZ,.301,guideH,.359]);
  for (const s of pair) {
    part(w,guides,[0,s*(guideH/2-.142),guideZ,3.987,.499,.739]);
    for (const side of pair) {
      const x=s*.394+side*.19;
      layConduit(w,q,[at(car,x*.719,2.337,-side*.171),at(head,x,-.253,-side*.311)],
        side===1?.033:.047,side===1?iron:seam,0);
    }
    layConduit(w,q,[at(car,s*1.211,-1.553,.611),at(car,s*1.531,-1.551,.627)],.097,steel,1);
    layConduit(w,q,[at(car,s*1.211,1.509,.611),at(car,s*1.534,1.528,.627)],.099,steel,1);
    // Parallel armoured tails join the lifting bracket to the lower spreader.
    for (let j=0;j<2;j++) {
      const x=s*(.341+j*.183);
      layConduit(w,q,[at(car,x,-1.572,.441),at(head,x,-guideH+.232,.571)],
        j?.034:.059,j?iron:coal,j?0:6);
    }
  }
}

function organ(w:District,q:Section,x:number,y:number,s:number,yaw:number,k:number) {
  const p=setPiece(w,q,locate(q,x,y,s,yaw),'pipeOrgan',k,0x344346,[0,0,.614,3.943,36.023,1.642]);
  for (const i of [1,4,7]) {
    const h=(i-4)*3.991;
    part(w,p,[0,h+.094,2.013,3.948,.232,1.331]);
    part(w,p,[0,h+.726,2.577,4.036,1.184,.109],'rail');
  }
}
export function receivingPlant(w:District,q:Section,near:Placement,deep:Placement,third:Placement) {
  circle(w,q);
  guidePair(w,q,near,0,4.357);
  guidePair(w,q,deep,1,4.717);
  guidePair(w,q,third,0,4.391);
  organ(w,q,9.634,-4.482,25.217,-1.704,0);
  organ(w,q,19.062,-10.492,6.319,-1.466,1);
  organ(w,q,7.688,-12.583,42.684,-.404,1);
  // Return pipes sweep past the service cylinder and elbow into a riser.
  for (let i=0;i<4;i++) {
    const x=15.932+i*.837;
    const y=3.476+i*.663;
    const s=10.482+i*.199;
    const r=[.257,.417,.156,.092][i];
    const path=[at(q,x,-23.296,s),at(q,x,y-1.413,s)];
    for (let j=1;j<=14;j++) {
      const t=j/14*quarter;
      path.push(at(q,x,y-1.413+Math.sin(t)*1.413,s+1.413*(1-Math.cos(t))));
    }
    path.push(at(q,x,y,21.402));
    layConduit(w,q,path,r,i===2?oxide:i===1?0x36525c:steel,13);
  }
  // The crossed traces flank rather than straddle the landing. Leave the
  // wall jump volume open, including a late exit at the end of the board.
  for (const s of pair) {
    for (let i=0;i<3;i++) {
      const x=10.53+s*(1.196+i*.16);
      layConduit(w,q,[at(q,x,-26.197,15.391),at(q,x,5.097,15.391),
        at(q,x+s*.041,12.561,16.114),at(q,x+s*1.442,19.112,22.216)],.047+i*.019,coal,6);
    }
  }
  bundle(w,q,[8.263,7.442,9.868],[10.173,8.623,19.568],.914,6,.061);
  bundle(w,q,[16.776,6.438,11.292],[18.424,5.795,6.047],1.074,4,.047);
  for (const k of [0,1]) {
    const s=k?15.379:9.941;
    const y=k?5.192:5.379;
    const p=setPiece(w,q,locate(q,-1.847,y,s,quarter),'boardLight',k,0x6c432d,[0,.452,.027,.743,1.602,.466]);
    part(w,p,[0,.121,.813,.332,.239,1.496]);
    part(w,p,[0,-.007,1.421,1.591,.503,.984]);
    w.light(q,-.317,y-.343,s,0xff8d32,49,7.731);
  }
  w.light(q,10.545,-7.864,11.127,0x00e8f4,319,17);
  w.light(q,1.631,-17.486,10.153,0x00ffe0,624,25);
  w.light(q,13.884,4.537,7.89,0xff8a38,88,11);
}
