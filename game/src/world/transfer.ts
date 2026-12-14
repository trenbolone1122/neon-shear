/**
 * Transition hardware between the hoist catwalks and the spillway. Each
 * removable tread cassette shares its carrier's continuous solver plane:
 * it is a part of the floor, not another box on the floor. A skater can
 * never catch a toe on a bit of registration paint or a countersunk screw.
 * The free-standing lock governors have independent colliders and railings.
 */
import { District,at,cyan,pink,white,type Section,type Solid } from './blueprint';
import { Print } from '../lighting/letterpress';
import { Press,Skin,type Point } from './fabricator';
import { aqua,black,bolt,bolts,coal,copper,enamel,gantry,grate,handwheel,hatch,hot,iron,
  lamp,mustard,oxide,pair,pi,quarter,railRun,riser,rust,seam,sodium,steel,turn,union,wax,zinc } from './hardware';
import { locate,part,relative,setPiece } from './landing';
import { lightbox } from './signs';
import { bundle,layConduit } from './suspension';

const depth=1.657,release=1.911;
export const cassetteDepth=depth,brinkDepth=release;
// Every transverse array has a whole number of 2 m pressings. The odd
// widths at the old pressure exchange use cut stone and a drain instead.
export const isTransfer=(q:Section)=>q.id===4||q.id===45||q.id===47||q.id===49||
  q.id===51||q.id===53||q.id===90;

/** Fused optical strip in a steel trough with side clips, gasket,
 * two terminals and a bridge of protective gratings. */
function well(b:Press,x:number,z:number,w:number,color:number,n:number,hot:number) {
  b.coat(coal,Skin.Rubber).box(x,-.074,z,w,.134,.153,.012);
  b.coat(black).box(x,-.019,z,w-.034,.019,.107,.006);
  b.light(color,hot).box(x,-.016,z,w-.133,.034,.069,.017);
  for (const j of pair) {
    b.coat(iron,Skin.Rust).box(x,-.019,z+j*.063,w-.02,.046,.026,.006);
    b.coat(steel).box(x+j*(w/2-.057),-.014,z,.099,.044,.167,.009);
    bolt(b,x+j*(w/2-.057),.009,z,.022,true);
  }
  if (!b.lod) for (let i=0;i<n;i++) {
    const xx=x+(w-.2)*((i+.5)/n-.5);
    b.coat(i%3===0?zinc:iron).box(xx,.002,z,.014,.013,.126,.005);
  }
}
function grip(b:Press,x:number,z:number,color:number) {
  b.coat(iron,Skin.Rust).box(x,-.008,z,.418,.029,.143,.019);
  b.coat(black).box(x,.002,z,.272,.011,.096,.004);
  b.coat(color).box(x,.006,z,.217,.015,.029,.006);
  for (const s of pair) bolt(b,x+s*.167,.009,z,.014,true);
}
function channel(b:Press,x:number,z:number,w:number,d:number,k:number) {
  b.coat(black,Skin.Rubber).box(x,-.209,z,w,.103,d,.017);
  for (const j of pair) {
    const y=j>0?-.159:-.173;
    b.coat(j>0?copper:steel,Skin.Rust).link([x+j*.161,y,z-.54*d],[x+j*.161,y,z+.54*d],.083,.083,12);
    b.light(k?0xfb5737:0x40e3ff,j>0?1.272:.754).box(x+j*.061,-.136,z,.043,.036,d-.091,.008);
  }
  grate(b,x,.001,z,w-.013,d-.012,.094);
}

/** A two-metre removable tread, available as pressure plate, pulled cover,
 * exposed pipe trench or paired louvred vents. */
export function tread(b:Press,k:number) {
  const material=[0x4d575f,0x5c636b,0x59616b,0x485861,0x526064,0x63584d][k];
  const w=1.982,d=depth-.017;
  b.coat(coal,Skin.Rubber).box(0,-.291,0,w,.119,d,.019);
  for (const s of pair) {
    b.coat(iron).box(s*.971,-.121,0,.041,.225,d-.009,.014);
    b.coat(steel).box(0,-.058,s*(d*.5-.022),1.923,.115,.037,.007);
  }
  if (k===2) {
    channel(b,-.336,0,1.219,d-.061,0);
    b.coat(steel,Skin.Rust).box(.627,-.071,0,.648,.142,d-.064,.019);
    for (const s of pair) grip(b,.619,s*.556,oxide);
    b.coat(mustard,Skin.Caution).patch(.617,.003,0,.434,.223,false);
    return;
  }
  if (k===4) {
    channel(b,0,-.49,1.891,.539,1);
    b.coat(material,Skin.Panel).box(0,-.081,.294,1.874,.162,.996,.028);
    grip(b,.083,.548,zinc);
    b.coat(0xe3ddc7,Skin.Decal,.021,Print.Vent).patch(.023,.004,.163,.824,.46);
    for (const s of pair) {
      b.coat(mustard,Skin.Caution).patch(s*.745,.003,.296,.127,.806,false);
      bolt(b,s*.864,.002,.616,.024,true);
    }
    return;
  }
  b.coat(iron,Skin.Rust).box(0,-.123,0,1.903,.208,d-.051,.028);
  b.coat(material,k===3?Skin.Serrated:Skin.Bank,0,37*k+5).box(0,-.077,0,1.891,.154,d-.077,.018);
  for (const s of pair) for (const side of pair) {
    const x=.876*s,z=.691*side;
    b.coat(black).drum(x,0,z,.045,.007,17,.002);
    bolt(b,x,.003,z,.022,true);
    if (k===3||k===5) continue;
    grip(b,s*.473,side*.589,k===1?copper:zinc);
  }
  if (k===3) {
    for (let j=0;j<2;j++) {
      const z=j===0?-.354:.329;
      b.coat(oxide,Skin.Rust).box(0,.002,z,1.491,.009,.591,.004);
      b.coat(iron,Skin.Slats).box(0,.005,z,1.448,.006,.549,.003);
      if (!b.lod) for (let i=0;i<15;i++) {
        const x=(i-7)*.093;
        b.coat(i%3?steel:enamel).box(x,.006,z,.037,.012,.502,.005);
      }
    }
  }
  if (k===1) {
    b.coat(wax,Skin.Decal,.043,Print.Serial).patch(-.338,.002,0,.812,.494);
    b.coat(wax,Skin.Decal,.027,Print.Barcode).patch(.543,.002,-.003,.563,.391);
  }
  if (k===5) {
    for (const s of pair) {
      b.coat(0x874b2d,Skin.Rust).box(s*.749,-.004,0,.203,.019,1.461,.007);
      for (let i=0;i<4;i++) {
        b.coat(0xf9ac42,Skin.Mark).patch(s*.743,.007,(i-1.5)*.342,.163,.281);
      }
    }
    b.coat(0xcfd8d4,Skin.Decal,.061,Print.Twelve).patch(.041,.002,.029,.982,.714);
    well(b,0,-.574,1.013,0xffad52,7,2.713);
  }
}

/** Folded front casing, with the lens protected by rolled flanges and
 * clamp-down shoulders. The inner half changes from drain to guide to
 * perforated pressure plate depending on its position in the bank. */
export function brink(b:Press,k:number) {
  const side=k===0 || k===2?-1:1;
  const end=k>1;
  const tone=end?sodium:side<0?0xff6761:0x64eafa;
  b.coat(coal,Skin.Rubber).box(0,-.274,0,1.983,.14,release-.014,.019);
  b.coat(iron,Skin.Rust).box(0,-.117,-.647,1.977,.218,.59,.032);
  b.coat(steel).box(0,-.048,-.881,1.979,.091,.13,.019);
  well(b,0,-.724,1.938,tone,19,3.871);
  b.coat(0x837356,Skin.Rust).box(0,-.052,-.479,1.949,.106,.281,.014);
  b.coat(0xe6a445,Skin.Caution).patch(0,.005,-.483,1.832,.203,false);
  const x=side*.685;
  b.coat(oxide,Skin.Rust).box(x,-.113,.305,.594,.224,1.281,.031);
  b.coat(iron,Skin.Rust).box(x,-.018,.316,.523,.041,1.218,.015);
  for (const j of pair) grip(b,x,.301+j*.397,steel);
  b.coat(0xd8cb98,Skin.Decal,.067,Print.Grid).patch(x,.005,.308,.379,.316);
  if (end) {
    channel(b,-side*.306,.311,1.323,1.263,1);
  } else {
    b.coat(steel,Skin.Bank,0,k*7).box(-side*.307,-.093,.304,1.327,.185,1.258,.024);
    b.coat(seam,Skin.Rubber).box(-side*.307,-.006,.306,1.17,.017,1.102,.007);
    for (let j=0;j<4;j++) {
      for (const dir of pair) {
        const y=.001,z=.017+.231*j;
        const cx=-side*.307;
        const to:Point=[cx+dir*.448,y,z+.183],from:Point=[cx+dir*.018,y,z-.022];
        b.coat(j===3?steel:0xdbcda8,Skin.Mark,.051).link(from,to,.081,.011);
      }
    }
    for (const j of pair) for (const a of pair) bolt(b,-side*.307+a*.616,.001,.31+j*.554,.023,true);
  }
  b.coat(steel).box(0,-.369,-.901,1.991,.729,.091,.018);
  b.coat(coal,Skin.Rubber).box(0,-.382,-.945,1.883,.404,.038,.008);
  for (const j of pair) {
    b.light(tone,2.148).box(.457*j,-.273,-.967,.717,.089,.048,.013);
    b.coat(oxide,Skin.Rust).box(j*.845,-.741,-.878,.184,1.039,.151,.026);
    b.coat(iron).box(j*.845,-.619,-.936,.237,.372,.119,.022);
  }
}

/** Install the reusable plates on one closed hull. There is deliberately
 * no duplicate physical top surface at the joins. */
function skin(w:District,q:Section,surface:Solid,x:number,s:number,type:string,k:number) {
  w.props.push({...locate(q,x,0,s),tint:surface.paint,type,variation:k,ownerId:surface.id,section:q.id});
}
function fitFloor(w:District,q:Section) {
  const surface=q.solids.find(s=>s.feature==='surface')!;
  const rows=Math.floor((q.length-release)/depth),columns=q.width/2;
  const rng=w.rng.fork('pressed:'+q.id);
  for (let i=0;i<columns;i++) {
    const x=2*i+1-q.width*.5;
    const edge=i===0 || i===columns-1;
    skin(w,q,surface,x,q.length-release*.5,'brink',(x<0?0:1)+(Math.abs(x)>2.399?2:0));
    for (let j=0;j<rows;j++) {
      const s=q.length-release-(j+.5)*depth;
      const k=edge?2:(i===2||i===columns-3)&&j%3===0?4:
        j%5===2&&i===columns-2?5:rng.pick([0,0,0,0,1,3]);
      skin(w,q,surface,x,s,'tread',k);
    }
  }
}
export function transferBase(b:Press,q:Section) {
  const rows=Math.floor((q.length-release)/depth);
  const left=q.length-release-rows*depth;
  b.resetFrame(q);
  b.coat(iron,Skin.Rust).box(0,-.825,-q.length/2,q.width-.024,.914,q.length-.016,.067);
  if (left>.003) b.coat(steel,Skin.Panel).box(0,-.187,-left*.5,q.width-.017,.374,left,.019);
  for (const s of pair) {
    const h=q.width/2;
    b.coat(iron,Skin.Rust).box(s*(h-.052),-.599,-q.length*.5,.112,1.143,q.length-.024,.024);
    b.coat(steel,Skin.Rust).box(s*(h-.11),-.107,-q.length*.5,.197,.195,q.length-.043,.024);
    b.coat(oxide,Skin.Panel).box(s*(h-.171),-.003,-q.length/2,.049,.017,q.length-.088,.007);
    b.coat(iron,Skin.Rust).link([s*(h+.071),-.67,-.109],[s*(h+.071),-.67,-q.length+.107],.313,.313,22);
    for (let j=0;j<rows;j++) {
      const z=-q.length+release+(j+.5)*depth;
      b.local(s*(h+.054),-.684,z,0,()=>union(b,0,0,0,.176,false),quarter);
      b.coat(iron).box(s*(h-.057),-.552,z,.592,.893,.173,.034);
      b.light(j%2===0?0x3dd8f4:0xff4730,1.441).box(s*(h-.17),.008,z,.081,.023,.521,.009);
    }
    b.coat(steel,Skin.Panel).box(s*(h-.096),-.312,-.154,.189,.609,.298,.017);
  }
  for (let i=0;i<q.width/2;i++) {
    const x=i*2+1-q.width*.5;
    b.coat(iron,Skin.Rust).box(x,-.682,-.041,1.983,1.132,.089,.034);
    b.coat(black).box(x,-.318,.017,1.518,.377,.069,.018);
    lamp(b,x,-.322,.033,1.26,0xff9249,3.375);
    b.coat(mustard,Skin.Caution).box(x,-.728,.016,1.824,.184,.103,.018);
  }
}

/** Pilot-valve governor outside the ride volume. Door edge, barrel bands,
 * pressure gauge, a brass bleed valve with a fluted handwheel, hydraulic
 * hoses to the pit and a guarded LED warning tower. */
export function governor(b:Press,k:number) {
  const color=k?0x2e5159:0x78422c,glow=k?0x3be5fa:0xff5537;
  b.coat(iron,Skin.Rust).box(0,-.312,-.291,2.854,.603,2.113,.061);
  b.coat(steel).box(0,-.028,-.316,2.871,.082,2.169,.026);
  b.coat(coal,Skin.Rubber).box(.291,.122,-.373,1.761,.237,1.396,.069);
  b.coat(color,Skin.Panel).box(.274,1.151,-.388,1.716,1.971,1.322,.094);
  hatch(b,.318,1.127,.299,1.477,1.629,enamel,k?Print.Vent:Print.Danger,true);
  b.coat(steel).box(.293,2.141,-.367,1.832,.129,1.467,.031);
  b.coat(iron,Skin.Rust).box(.234,2.242,-.351,1.71,.142,1.303,.036);
  b.coat(coal,Skin.Rubber).box(-.942,.161,-.418,.839,.315,1.423,.067);
  riser(b,-.928,.169,-.238,3.748,.269,rust,1.124);
  riser(b,-1.171,.138,-.902,3.591,.113,steel,.967);
  for (let i=0;i<3;i++) {
    const h=.431+i*1.073;
    b.coat(black).link([-.928,h,-.239],[-.928,h,.193],.287,.286,22);
    b.local(-.928,h,.173,0,()=>union(b,0,0,0,.144,false),quarter);
    if (i===1) handwheel(b,-.928,h,.392,.312,hot);
    else b.local(-.928,h,.259,0,()=>{
      b.coat(zinc).drum(0,0,0,.209,.104,28,.018);
      b.coat(wax,Skin.Glass,.151).drum(0,.064,0,.173,.046,36,.014);
      for (let j=0;j<14;j++) {
        const a=j*pi/9;
        b.local(0,.091,0,a,()=>b.coat(black).box(.139,0,0,.032,.009,.011,.003));
      }
      b.local(0,.094,0,i===0?.373:2.115,()=>b.coat(hot).box(.058,0,0,.17,.009,.019,.004));
    },quarter);
  }
  for (const s of pair) {
    const x=.279+s*.624;
    riser(b,x,2.236,-.771,2.01,.068,steel,.941);
    b.coat(iron).box(x,2.34,-.749,.247,.157,.491,.047);
  }
  b.coat(iron).box(.284,3.459,-.659,1.695,1.586,.197,.069);
  lightbox(b,k?30:64,.291,3.708,-.503,1.719,.671,glow,2.97,true);
  lamp(b,.293,3.023,-.468,1.573,glow,3.11);
  b.coat(iron).link([.791,2.146,.199],[.791,2.489,.199],.141,.141,19);
  b.coat(black).drum(.791,2.512,.207,.159,.093,24,.019);
  b.light(glow,3.124).lathe(.791,2.556,.207,[[.142,0],[.129,.213],[.102,.274],[.054,.299],[0,.301]],27);
  for (const s of pair) for (const z of pair) bolt(b,1.302*s,.016,-.307+.958*z,.039,true);
  if (b.lod) return;
  for (let j=0;j<4;j++) {
    const x=1.173+j*.047;
    b.coat(j===1?copper:coal,j===1?Skin.Rust:Skin.Rubber)
      .conduit([[x-.427,1.729,-.184],[x,1.742,-.184],[x+.099,1.395,.069],[x,.801,.233],
        [x-.122,.212,.357],[x-.441,.146,.117]],.019,.097,12,6);
  }
  b.coat(wax,Skin.Decal,.037,Print.Grid).panel(.198,.161,.347,.419,.124);
  b.coat(iron,Skin.Rust).conduit([[-.928,3.837,-.238],[-.928,4.409,-.231],
    [-1.152,4.416,-.688],[-1.171,3.673,-.902]],.116,.234,19,8);
}
function cabinet(w:District,q:Section,side:number,s:number,k:number) {
  const x=side*(q.width*.5+.63);
  const where=locate(q,x,0,s,-side*1.039);
  const p=setPiece(w,q,where,'governor',k,0x435365,[0,-.291,-.289,2.878,.627,2.172]);
  part(w,p,[.278,1.236,-.369,1.771,2.191,1.49]);
  part(w,p,[-.927,2.196,-.238,.653,4.441,.647],'pipe').shape='drum';
  part(w,p,[.279,3.517,-.555,1.858,1.598,.532],'sign');
  part(w,p,[-.928,1.511,.197,.641,.641,.659],'pipe');
  part(w,p,[.774,2.589,.19,.339,.443,.351],'sign');
  w.light(q,x-side*.986,2.451,s-.347,k?0x55daff:0xff562b,37,8.43);
  w.emitter(q,'steam',x-side*.182,2.791,s-.541,0x75ddff,1.281);
  for (const a of pair) {
    const pts=[at(where,a*.721,-.598,-.178),at(where,a*.794,-1.015,-.123),
      at(where,a*.471,-1.739,-.472),at(q,x-side*1.894,-2.151,s+.417*a)];
    layConduit(w,q,pts,.126,a>0?copper:iron,2);
  }
}
export function fitTransfers(w:District) {
  for (const q of w.sections) if (isTransfer(q)) fitFloor(w,q);
  const launch=w.sections[45],pit=w.sections[47];
  cabinet(w,launch,-1,launch.length-1.756,0);
  cabinet(w,launch,1,launch.length-5.121,1);
  cabinet(w,pit,-1,2.77,1);
  cabinet(w,pit,1,6.702,0);
  bundle(w,launch,[-8.433,3.942,18.643],[-13.213,5.983,26.111],1.699,5,.043);
  bundle(w,pit,[8.283,3.979,6.472],[13.417,6.588,-1.947],1.21,4,.059);
  for(const id of [49,51,53,90]) {
    const site=w.sections[id];
    const hand=id===49||id===90?-1:1,out=site.width*.5;
    cabinet(w,site,hand,2.331,id%2);
    cabinet(w,site,-hand,site.length-2.417,(id+1)%2);
    bundle(w,site,[hand*(out+.577),3.916,2.199],[hand*(out+3.31),5.515,-1.413],1.331,4,.055);
    bundle(w,site,[-hand*(out+.643),3.966,site.length-2.557],
      [-hand*(out+3.917),5.821,site.length+1.431],1.113,3,.047);
  }
}
