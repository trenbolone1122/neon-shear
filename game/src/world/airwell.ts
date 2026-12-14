/**
 * The pier ends at the flood well. Cut the first wallrun through a stack
 * of freight lifts instead of painting a neon arrow across a blank box.
 * The gap below the player stays clear through to its recovery volume.
 */
import { Rng } from 'kiln-engine/core';
import { District,amber,at,cyan,pink,white,type Section,type Solid } from './blueprint';
import { Press,Skin,type Point } from './fabricator';
import { Print } from '../lighting/letterpress';
import { aqua,black,bolt,bolts,coal,copper,display,enamel,fan,gantry,grate,handwheel,hatch,hot,iron,
  lamp,mustard,oxide,pair,pi,plaster,quarter,railRun,riser,rust,seam,sodium,steel,turn,union,
  wax,wireFence,zinc } from './hardware';
import { bundle,layConduit } from './suspension';
import { locate,part,relative,setPiece } from './landing';
import { glassWord,lightbox,verticalGlass } from './signs';
import { receivingPlant } from './hoist';
import { livedIn,lineDry } from './tenants';
import { bridgeSpine,bridgeHead } from './wall-plant';

/** Panel surface: slotted service studs on top of the pan, then a pressed
 * ceramic edge, a gasket, an active LED region and hand-placed registration
 * marks. Only the frame beyond the ride band projects out of the wall. */
function panel(b:Press,x:number,y:number,w:number,h:number,k:number,rev:boolean) {
  const trim=.033;
  b.coat(iron,Skin.Panel).box(x,y,-.049,w-.008,h-.008,.078,.013);
  b.coat(steel,Skin.Rust).box(x,y,-.021,w-.037,h-.033,.031,.012);
  b.coat(black,Skin.Rubber).box(x,y,-.005,w-.071,h-.072,.018,.006);
  const color=k%5===0?0xff3996:k%3===1?0xff0d9d:0xff2a7c;
  b.coat(color,Skin.Track,k%7===2?1.971:3.276,rev?k+128:k);
  b.panel(x,y,.006,w-.083,h-.081);
  if (b.lod) return;
  const m=k%3===0?-.261:.336;
  b.coat(0xbab89d,Skin.Decal,.032,k%2===0?Print.Barcode:Print.Grid).panel(x+m*w*.723,y-h*.5+.067,.012,w*.177,.033);
  for (const j of pair) {
    const a=x+j*(w*.5-.041);
    for (const s of pair) {
      const v=y+s*(h*.5-.041);
      b.coat(iron,Skin.Rust).box(a,v,.011,.093,.092,.023,.007);
      bolt(b,a,v,.023,.019);
    }
    b.coat(steel).box(a,y,.008,.016,h-.121,.013,.004);
    if (k%3===0) b.coat(0xa7a8ae).box(x-.251*w,y+j*(h*.5-trim),.012,w*.236,.014,.02,.005);
  }
}
export function runWall(b:Press,o:Solid) {
  const {x:d,y:h,z:w}=o.size;
  b.resetFrame(o);
  const side=o.variant;
  // The carrier is inboard, the lift maintenance spine has open risers
  // behind it. Both end frames remain behind the conductive riding plane.
  b.coat(iron,Skin.Rust).box(-side*.076,0,0,d-.542,h-.026,w-.03,.044);
  b.local(side*d*.5,0,0,side*quarter,()=>bridgeSpine(b,w,h,side));
  for(const end of pair) b.local(0,0,end*w*.5,end>0?0:pi,()=>bridgeHead(b,h,side*end));
  b.local(-side*d/2,0,0,-side*quarter,()=>{
    // 2-sided access shelf. The back has cooling fins, clamped rails and
    // three separate transformer harnesses. No projected face on the rear.
    for (const s of pair) {
      b.coat(enamel).box(0,s*(h/2-.135),-.381,w,.317,1.112,.042);
      b.coat(steel).box(0,s*(h/2-.204),.128,w-.172,.094,.123,.021);
      b.light(s<0?0x65dcff:pink,3.812).box(0,s*(h/2-.212),.199,w-.273,.027,.038,.011);
      b.coat(iron,Skin.Rust).box(s*(w/2-.061),0,-.223,.117,h-.08,.721,.024);
    }
    const nx=Math.max(6,Math.round(w/2.271)),ny=6;
    const glyphW=(w-.241)/nx,glyphH=(h-.568)/ny;
    for (let j=0;j<ny;j++) for (let i=0;i<nx;i++) {
      const x=(i+.5-nx*.5)*glyphW,y=(j+.5-ny*.5)*glyphH;
      panel(b,x,y,glyphW,glyphH,i+j*nx,side===1);
      if (b.lod||(i+j)%5!==1) continue;
      b.coat(0x352435,Skin.Streak,0,j*37+i*7);
      b.panel(x-.334,y+.17,.023,.597,glyphH*.929);
    }
    for (let i=1;i<nx;i++) {
      const x=(i-nx*.5)*glyphW;
      b.coat(coal,Skin.Rubber).box(x,0,-.057,.069,h-.212,.142,.012);
      b.coat(steel).box(x,0,.016,.023,h-.247,.026,.006);
      if (!b.lod) {
        for (let j=-7;j<=7;j++) {
          b.coat(enamel).box(x,j*.848,.028,.063,.124,.014,.006);
          bolt(b,x,j*.848,.035,.013);
        }
      }
      if (i%2===0) {
        b.coat(iron,Skin.Rust).box(x,0,-.995,.317,h+.374,.692,.056);
        b.coat(steel).box(x,0,-1.389,.271,h+.107,.132,.027);
        for (let j=-2;j<=2;j++) {
          b.coat(iron).box(x,j*2.213,-1.316,.595,.277,.381,.037);
          if (b.lod) continue;
          b.coat(copper,Skin.Rust).link([x-.187,j*2.213,-1.462],[x+.204,j*2.213,-1.462],.124,.124,12);
        }
      }
    }
    for (const side of pair) {
      b.coat(0x7b6b56,Skin.Caution).box(0,side*5.968,.121,w-.429,.241,.074,.018);
      b.coat(black,Skin.Rubber).box(0,side*6.147,.213,w-.261,.118,.134,.023);
      for (let i=0;i<7;i++) {
        const x=w*((i+.5)/7-.5);
        lamp(b,x,side*6.097,.273,1.281,i%3===0?amber:0xff4e8c,4.112);
      }
    }
  });
}

/** The chiller loft steps around a double-width apartment sash. Outer
 * returns bear on permanent frames. Neither the louvres nor the services
 * run through the occupied volume behind the glass. */
function lofty(b:Press,k:number,phase:number,j:number,shade:number,tint:number) {
  const address=k*71+phase*13+j*5;
  const apartment=phase===0&&k===1&&j===7?10:
    phase===3&&k===1&&j===7?2:phase===3&&k===0&&j===4?1:
    (j*5+k*11+phase*7+3)%12;
  const real=!b.lod && (j>0||phase%2===0);
  const x=0,base=-1.356,h=3.573,w=4.284;
  const a=base+.219,d=base+h-.156,y=(a+d)*.5;
  b.coat(shade,Skin.Facade).box(0,-2.29,.127,7.714,1.982,.487,.058);
  b.coat(shade,Skin.Facade).box(0,2.675,.126,7.713,1.351,.481,.061);
  for(const side of pair) {
    b.coat(shade,Skin.Facade).box(side*2.978,.435,.092,1.751,3.687,.442,.048);
    b.coat(iron,Skin.Rust).box(side*2.165,y,.261,.191,h,.517,.032);
    b.coat(steel).box(side*2.173,y,.528,.087,h-.142,.075,.016);
  }
  const opening=4.157;
  if(real) {
    livedIn(b,x,base,.337,w,h,2.241,apartment+12*((phase+j)%3));
    b.glaze(0,y,.411,opening,d-a+.057);
  } else {
    b.coat(0x081721,Skin.Rubber).box(0,y,.112,w,h,.281,.014);
    b.coat(0x324763,Skin.Room,1.141,address+17).panel(0,y,.411,opening,d-a+.057);
  }
  const count=2+(address%3);
  for(let i=0;i<=count;i++) {
    const x=(i/count-.5)*opening;
    b.coat(iron,Skin.Rust).box(x,y,.481,i===0||i===count?.102:.067,d-a+.11,.203,.015);
    if(!b.lod) b.coat(zinc).box(x+.023,y,.589,.011,d-a-.093,.012);
  }
  for(const v of [a-.032,d-.672,d+.036]) {
    b.coat(black,Skin.Rubber).box(0,v,.394,opening+.131,.117,.231,.012);
    b.coat(enamel).box(0,v+.007,.531,opening+.11,.093,.077,.009);
  }
  b.coat(steel,Skin.Rust).box(0,a-.103,.711,4.543,.121,.823,.026);
  if(address%4===1) {
    // A partly lowered storm screen with a bent bottom rail.
    const rows=b.lod?3:3+address%11;
    for(let n=0;n<rows;n++) b.local(0,d-.083-n*.106,.622,0,()=>{
      b.coat(iron).box(0,0,0,4.167,.046,.137);
    },.37);
    b.coat(enamel,Skin.Rust).box(0,d-.103-rows*.106,.627,4.242,.104,.097,.015);
  }
  if(address%3!==2) {
    for(const s of pair) {
      const u=s*2.027;
      b.coat(iron).box(u,a+.476,1.139,.059,1.123,.083);
      b.coat(steel).link([u,a+.985,.562],[u,a+.985,1.146],.046,.046,9);
      b.coat(iron,Skin.Rust).link([u,a-.713,.446],[u,a-.116,1.039],.089,.073);
    }
    for(const v of [a+.428,a+.981]) b.coat(v>a+.5?enamel:iron).box(0,v,1.137,4.189,.057,.073,.011);
    if(!b.lod&&address%5===0) {
      for(const side of pair) b.coat(black).box(side*1.862,.851,1.081,.04,1.957,.062);
      lineDry(b,0,1.751,1.087,3.716,address);
    }
    if(!b.lod&&address%3===1) {
      for(let i=0;i<3;i++) {
        const u=-1.45+i*.33;
        b.coat(i===2?rust:copper).drum(u,a+.084,.819,.137,.241,12);
        b.coat(iron).ring(u,a+.2,.819,.123,.153,.047,12);
        for(let j=0;j<6;j++) {
          const z=.811+.041*Math.sin(i+j);
          b.coat(j%2?0x3a6339:0x75803e,Skin.Indoor,.213)
            .link([u,a+.217,z],[u+.117*Math.cos(j),a+.38+.16*Math.sin(j),z+.054],.051,.031);
        }
      }
    }
  }
  const left=address%2?1:-1;
  const x1=left*2.957;
  b.coat(black,Skin.Rubber).box(x1,.272,.331,1.303,2.438,.277,.022);
  b.coat(0x365172,Skin.Room,.704,address+91).panel(x1,.273,.48,1.191,2.271);
  for(const v of [.921,-.353]) b.coat(iron).box(x1,v,.502,1.31,.072,.081);
  for(const s of pair) b.coat(steel).box(x1+s*.636,.276,.512,.068,2.344,.13,.019);
  const ac=-x1;
  b.coat(iron,Skin.Rust).box(ac,.141,.323,1.37,3.379,.317,.042);
  b.coat(black,Skin.Slats).box(ac,.73,.569,1.19,1.786,.199,.019);
  for(let f=0;f<11;f++) b.coat(steel).box(ac,1.546-.159*f,.698,1.124,.049,.187);
  b.coat(steel,Skin.Rust).box(ac,-.793,.653,1.364,.934,.671,.048);
  if(!b.lod) {
    b.local(ac-.136,-.781,1.012,0,()=>{
      b.coat(black).drum(0,0,0,.372,.036,20);
      for(let k=1;k<=4;k++) b.coat(enamel).ring(0,.027,0,.072*k,.072*k+.019,.031,18);
      b.coat(steel).drum(0,.054,0,.074,.088,14);
    },quarter);
    for(let i=0;i<6;i++) b.coat(iron).box(ac+.42,-.993+i*.077,1.004,.271,.033,.052);
    b.coat(copper).conduit([[ac+.58,-.743,.719],[ac+.793,-.733,.713],
      [ac+.796,-1.73,.678],[ac-.199,-1.73,.618],[ac-.201,-1.741,.313]],.031,.093,8,4);
    b.coat(iron).cable([ac-.438,-1.113,.401],[ac+.741,-1.176,.36],.523,.026,14,7);
  }
  b.coat(0x667783,Skin.Facade).box(0,-2.513,.431,7.62,1.154,.256,.047);
  b.light(tint,1.331).box(-.863,-2.843,.572,4.382,.033,.053,.014);
  if(!b.lod) {
    for(const side of pair) bolts(b,side*1.862,-2.568,.581,1.579,.353,.043);
    b.coat(0xb3aca2,Skin.Decal,.024,address%2?Print.Vent:Print.Serial).panel(x1,-2.186,.574,1.086,.392);
    b.coat(0x28211c,Skin.Streak,0,address).panel(x1+.348,-2.511,.577,.671,1.073);
  }
}

/** Not every duct floor is a solid block. The intermediate observation
 * level contains the mechanic's station, with a three-sided maintenance
 * bench looking through a storm sash. The shallow AC room in the next
 * bay is linked by an external copper bleed loop. All of this is inside
 * the casing of the column; the access shelf and its rail are separate
 * solids below, matching the working platforms on the blind floors. */
function fitter(b:Press,k:number,phase:number,j:number,shade:number,tint:number) {
  const tag=phase*43+k*17+j;
  const cool=(tag&1)===0;
  const sign=cool?0x94ecff:k===1?0xff956b:0xff6575;
  const deck=phase<2;
  lofty(b,k,phase,j,shade,tint);
  // The pressed sill, light box and cable gland sit in front of the
  // storm header. No bright label across the working aperture.
  b.coat(iron,Skin.Rust).box(-.163,2.614,.554,5.193,1.061,.344,.064);
  b.coat(seam,Skin.Rubber).box(-.398,2.609,.727,4.351,.988,.094,.033);
  lightbox(b,[21,83,51][k],-.82,2.584,.864,2.71,.871,sign,3.431);
  b.coat(0x61717a,Skin.Panel).box(1.332,2.591,.818,1.137,.871,.212,.03);
  b.coat(wax,Skin.Decal,.179,Print.Service).panel(1.303,2.651,.942,.947,.393);
  b.light(cool?0xff9426:0x68fff9,2.644).box(1.488,2.284,.951,.524,.064,.097,.014);
  b.coat(iron,Skin.Rust).box(-.187,3.167,.891,5.033,.124,1.188,.026);
  b.coat(zinc).box(-.187,3.163,1.413,5.028,.136,.169,.011);
  if(deck) {
    const side=cool?-1:1;
    // Oil separator and twin steel bottles, seen between guard rails.
    const x=side*2.603;
    b.coat(oxide,Skin.Rust).box(x,-2.265,1.774,1.413,.221,1.428,.038);
    b.coat(iron,Skin.Rust).box(x,-1.541,1.077,1.364,1.607,.147,.04);
    for(const s of pair) {
      const xx=x+s*.323;
      b.coat(s>0?0xab552d:0x457685,Skin.Panel).lathe(xx,-2.155,1.698,[
        [.232,0],[.253,.024],[.253,.094],[.237,.114],[.249,.171],[.249,1.019],
        [.229,1.084],[.186,1.129],[.09,1.168],[.09,1.266]],18);
      b.coat(steel).drum(xx,-.902,1.698,.093,.107,12);
      b.coat(mustard).box(xx,-.827,1.698,.184,.053,.074,.017);
      b.coat(black).drum(xx,-1.896,1.698,.258,.067,18);
      if(!b.lod) {
        b.coat(black,Skin.Rubber).cable([xx,-.894,1.698],[xx+.21,-.484,1.231],.476,.029,10,8);
        b.coat(wax,Skin.Decal,.07,Print.Grid).panel(xx,-1.521,1.951,.301,.221);
      }
    }
    b.coat(steel).box(x,-1.772,1.976,1.34,.068,.077,.011);
    for(const i of pair)b.coat(steel).box(x+i*.63,-1.772,1.56,.071,.068,.881);
    b.coat(oxide,Skin.Rust).box(-x,-1.794,1.78,1.558,1.143,1.164,.068);
    hatch(b,-x,-1.801,2.368,1.448,.993,0x666b69,Print.Serial);
    b.coat(iron).box(-x,-1.151,1.791,1.61,.149,1.199,.023);
    b.coat(wax,Skin.Decal,.045,Print.Freight).panel(-x,-1.177,2.409,1.231,.162);
  }
  if(b.lod)return;
  const left=tag%2===0?-1:1;
  for(let m=0;m<3;m++) {
    const x=left*(3.683+.082*m),y=2.889-.167*m,h=1.36+.201*m;
    b.coat(m===1?copper:coal,m===1?Skin.Rust:Skin.Rubber)
      .conduit([[x,-3.314,h],[x,y,h],[left*2.687,y,h],[left*2.687,y,.461]],.036,.154,10,5);
  }
  for (const z of [1.103,1.297]) {
    b.coat(black,Skin.Rubber).cable([-2.797,3.107,z],[2.84,3.081,z+.211],z*.716,.023,22,7);
    b.coat(iron,Skin.Rust).link([-2.717,3.127,z],[-3.582,2.479,.191],.051,.049,10);
  }
  for(const s of pair) {
    b.coat(0x3a2823,Skin.Streak,0,tag+7*s).panel(s*2.867,-2.697,.577,1.167,.817);
    b.coat(0x211c19,Skin.Streak,0,tag-11*s).panel(s*2.356,2.703,.738,.281,.593);
  }
  bolts(b,1.306,2.609,.931,.477,.343,.019);
}

function crewStation(k:number,phase:number,j:number) {
  return (k===1&&(phase===0&&j===4||phase===3&&j===5)) ||
    j>=2&&j<=6&&(j+phase+2*k)%5===0;
}

/** A freestanding tower is built from four bays around a core. Windows,
 * curtain-wall of ceramics, bundled riser pipes and exposed service stages
 * are assembled on different depths. */
function shaftBay(b:Press,k:number,phase:number) {
  const shade=k===0?0x425961:k===1?0x49656b:0x604032;
  const tint=k===0?0x29e5ea:k===1?0xff9e31:0xff1b87;
  const steps=b.lod?4:8;
  for (const sign of pair) {
    b.coat(iron,Skin.Rust).box(sign*4.161,0,.056,.658,53.986,.917,.089);
    b.coat(steel,Skin.Rust).box(sign*4.323,0,.59,.244,53.847,.321,.044);
  }
  for (let j=0;j<8;j++) {
    const h=6.75,y=(j-3.5)*h;
    const variant=(j+k+phase)%4;
    b.coat(iron,Skin.Rust).box(0,y-h/2+.118,.338,8.896,.291,.631,.064);
    b.coat(enamel).box(.059,y-h/2+.193,.655,8.484,.161,.181,.044);
    if (variant===0||variant===3) {
      b.local(0,y,0,0,()=>lofty(b,k,phase,j,shade,tint));
    } else {
      if(crewStation(k,phase,j)) {
        b.local(0,y,0,0,()=>fitter(b,k,phase,j,shade,tint));
      } else {
      b.coat(shade,Skin.Facade).box(0,y,.072,7.711,h-.043,.313,.052);
      b.coat(0x121f25).box(0,y+.248,.394,7.676,5.837,.448,.079);
      b.coat(steel,Skin.Rust).box(0,y+1.814,.68,7.563,1.737,.292,.084);
      for (let i=0;i<6;i++) {
        const x=(i-2.5)*1.198;
        b.coat(shade,Skin.Panel).box(x,y+1.868,.856,1.133,1.526,.27,.071);
        b.coat(iron).box(x,y+1.748,1.026,.801,.738,.183,.056);
        if (i%3!==0) b.light(tint,1.681).box(x,y+1.748,1.129,.666,.158,.056,.013);
      }
      for (let i=0;i<steps;i++) b.local(0,y+.509-i*2.391/steps,.776,0,()=>{
        b.coat(steel,Skin.Slats).box(0,0,0,7.536,.209,.653,.039);
      },.317);
      if(!b.lod) {
        const id=j*7+phase*5+k;
        b.coat(oxide,Skin.Rust).box(-.884,y-1.939,.686,4.126,.836,.182,.061);
        b.coat(wax,Skin.Decal,.094,Print.Vent).panel(-1.563,y-1.939,.784,1.779,.642);
        b.coat(zinc,Skin.Decal,.047,Print.Serial).panel(.419,y-1.899,.786,1.102,.413);
        for(const side of pair) {
          b.coat(0x231d1c,Skin.Streak,0,id*side).panel(side*2.989,y+1.797,1.001,.926,1.409);
          b.coat(0x251c18,Skin.Streak,0,id+j*side).panel(side*1.577,y-2.028,.789,1.221,.603);
        }
      }
      }
      if (phase<2) {
        b.coat(iron,Skin.Rust).box(0,y-2.544,1.35,9.228,.328,3.113,.088);
        railRun(b,0,y-2.419,2.866,9.079,phase===0?mustard:iron,1.128);
        for (const sign of pair) {
          b.coat(iron,Skin.Rust).link([sign*3.113,y-4.427,.243],[sign*3.113,y-2.573,2.671],.211,.249,0,.038);
          lamp(b,sign*2.638,y-2.716,2.744,1.442,0xffa25b,3.854,true);
        }
      }
    }
    if (b.lod) continue;
    if (j%2) {
      b.coat(iron).box(-3.982,y,.631,.334,6.632,.288,.052);
      b.light(tint,1.943).box(-4.029,y,.792,.103,6.116,.072,.036);
    }
  }
  if (phase===0 || phase===2) {
    riser(b,3.491,-26.834,.982,53.811,.329,k===1?copper:steel,3.61);
    riser(b,2.964,-26.911,1.152,53.655,.109,oxide,3.598);
    if (!b.lod) {
      for (let i=0;i<8;i++) {
        const y0=(i-3.5)*6.75;
        b.coat(coal,Skin.Rubber).cable([3.602,y0,1.357],[3.028,y0-1.819,1.239],.624,.037,13,8);
      }
    }
  }
}
export function wellColumn(b:Press,k:number) {
  b.coat(iron,Skin.Facade).box(0,0,0,4.347,53.996,4.347,.184);
  for (let i=0;i<4;i++) b.local(0,0,0,i*quarter,()=>b.local(0,0,4.343,0,()=>shaftBay(b,k,i)));
  for (let i=0;i<4;i++) {
    b.local(0,0,0,i*quarter,()=>{
      b.coat(iron,Skin.Rust).box(4.257,0,4.473,.814,54.036,.981,.104);
      for (let j=0;j<13;j++) {
        const y=(j-6)*4.088;
        b.coat(enamel).box(4.309,y,4.768,.947,1.352,.582,.084);
        b.coat(coal).box(4.29,y,5.036,.739,.948,.283,.046);
        b.light(j%3===0?0xff8c2e:0x65d0d6,2.278).box(4.281,y-.297,5.213,.612,.049,.093,.013);
      }
    });
  }
  b.coat(enamel).box(0,26.864,0,9.621,1.363,9.617,.152);
  b.coat(iron).box(0,27.627,0,6.684,2.163,6.13,.174);
  for (const s of pair) {
    b.coat(iron).drum(2.748*s,29.841,1.477,.194,6.427,19);
    const x=s*3.752,z=s>0?-2.9:2.397;
    b.coat(iron,Skin.Rust).box(x,28.213,z,1.117,1.714,2.319,.068);
    if(!b.lod) for(let j=0;j<8;j++) b.coat(enamel).box(x,28.882-j*.178,z+1.217,1.024,.063,.16);
    for(let j=0;j<3;j++) {
      const y=29.81+j*.64;
      b.coat(steel,Skin.Rust).ring(s*2.748,y,1.477,.174,.264,.113,16);
    }
    b.light(0xff4929,2.386).drum(s*2.748,33.137,1.477,.092,.164,15);
    const h=s>0?6.224:4.01;
    b.coat(steel).drum(x,28.914+h*.5,z,.043,h,9);
    b.coat(iron).drum(x,29.919,z,.083,2.1,11);
    for(let j=0;j<4;j++) b.coat(enamel).box(x,28.387+h-j*.353,z,1.726-j*.347,.039,.039);
  }
  const hue=k===0?0x96f9ff:k===1?0xffb259:0xfc2367;
  b.coat(steel,Skin.Rust).box(.239,28.547,3.151,4.516,.934,.425,.074);
  b.coat(black,Skin.Slats).box(.239,28.57,3.367,4.231,.747,.137,.027);
  for(let i=0;i<8;i++) b.light(hue,i%3?1.816:.634).box(-1.582+i*.504,28.639,3.453,.347,.075,.058,.012);
  railRun(b,0,27.56,4.63,8.997,iron,1.051);
}

/** Six-storey exterior marker with a bent rhombus moulded around an
 * optical core. It remains legible in silhouette deep in the well. */
export function liftMarker(b:Press,k:number) {
  const col=k===0?0x03fff4:k===1?0xff228b:0xff781d;
  b.coat(iron,Skin.Rust).box(0,0,0,3.846,13.869,.472,.089);
  b.coat(black,Skin.Glass).box(0,0,.253,3.629,13.678,.317,.096);
  b.coat(0x103442,Skin.Slats).box(0,0,.397,3.444,13.396,.084,.032);
  for (const s of pair) {
    b.coat(enamel,Skin.Rust).box(s*1.942,0,.034,.221,14.149,.54,.044);
    b.light(col,1.149).box(s*1.753,0,.51,.039,13.627,.081,.014);
    b.coat(steel,Skin.Rust).box(0,s*6.974,.141,3.935,.253,.877,.046);
    b.coat(iron,Skin.Rust).box(.414,s*5.322,-1.318,.367,.449,2.716,.074);
    b.coat(steel).box(-1.318,s*5.434,-1.421,.234,.309,2.857,.039);
    b.coat(black,Skin.Rubber).cable([-1.423,s*5.317,-.166],[.516,s*5.237,-1.873],.973,.067,18,9);
  }
  // The hooks interlock in front of a grille. Slightly unequal depths
  // prevent two independently bent tubes from fighting at the crossing.
  b.light(col,2.671).conduit([[-1.339,3.596,.687],[-1.339,4.844,.687],[.149,6.096,.687],
    [1.22,5.217,.687],[-.734,3.637,.687],[-.734,3.16,.687]],.071,.133,19,7);
  b.light(col,2.309).conduit([[1.21,4.826,.535],[1.222,3.116,.535],[-.184,1.954,.535],
    [-1.342,2.891,.535],[.519,4.523,.535],[.519,4.979,.535]],.069,.153,18,7);
  for (let j=0;j<5;j++) {
    const l=.673-j*1.207;
    b.light(col,1.77+j*.086).billet([[-1.281,l-.821],[1.241,l+.533],[1.241,l+1.017],[-1.281,l-.321]],.556,.137,.021);
    if (!b.lod) {
      for (const s of pair) {
        b.coat(steel).box(s*1.506,l,.428,.252,.534,.173,.037);
        bolt(b,s*1.508,l,.517,.059);
      }
    }
  }
  b.coat(iron).box(0,-5.413,.48,3.461,.108,.217,.031);
  b.coat(0xd7dbcb,Skin.Decal,.214,k?Print.Triad:Print.Barcode).panel(0,-6.04,.523,k?1.126:2.383,.833);
  for (let j=0;j<3;j++) {
    const y=4.617-j*4.021;
    if (!b.lod) for (const s of pair) bolts(b,s*1.733,y,.441,.116,1.437,.041);
  }
}

/** Inspection gondola. Light comes from inside the impact cage; the
 * body casts a silhouette between the shaft and the camera. */
export function skyCabin(b:Press,k:number) {
  const tint=k?0x4cffff:0xff9f41;
  b.coat(iron,Skin.Rust).box(0,0,0,2.383,2.764,2.112,.158);
  for (let i=0;i<4;i++) b.local(0,0,0,i*quarter,()=>{
    const z=i%2?1.213:1.081,w=i%2?2.145:2.384;
    b.coat(black,Skin.Rubber).box(0,.032,z,w-.054,2.366,.141,.064);
    b.coat(0x324957,Skin.Room,2.661,6+i+k).panel(0,.149,z+.079,w-.252,1.897);
    for (let j=-3;j<=3;j++) {
      b.coat(steel).box(j*(w-.264)/6,.097,z+.184,.057,2.221,.091,.016);
    }
    for (const s of pair) {
      b.coat(iron).box(s*w*.473,.089,z+.173,.169,2.841,.221,.046);
      b.coat(copper).box(s*w*.47,.274,z+.286,.052,1.878,.091,.022);
      b.coat(steel).box(0,s*1.187,z+.14,w+.063,.282,.317,.027);
      b.coat(black).box(0,s*1.327,z+.141,w+.122,.138,.496,.034);
      b.light(tint,5.179).box(0,s*1.111,z+.372,w-.216,.089,.06,.013);
      if (!b.lod) bolts(b,s*w*.463,.013,z+.292,.034,1.014,.026);
    }
    b.coat(rust,Skin.Panel).box(0,-.889,z+.257,w-.147,.531,.136,.031);
    b.coat(wax,Skin.Decal,.166,i%2?Print.Serial:Print.Lift).panel(0,-.893,z+.343,1.34,.466);
    if (!b.lod) {
      b.coat(black,Skin.Rubber).box(0,1.574,z-.238,.517,.542,.372,.047);
      b.light(k?0xffaf4d:0xff752f,7.683).box(0,1.611,z-.041,.391,.134,.047,.017);
    }
  });
  for (const s of pair) {
    b.coat(iron,Skin.Rust).box(0,s*1.44,0,2.879,.213,2.588,.064);
    b.coat(steel).box(0,s*1.529,0,2.751,.176,2.417,.046);
    b.coat(iron).box(s*.759,-1.657,0,.231,.282,2.346,.039);
    b.coat(iron,Skin.Rust).link([s*.903,1.449,0],[s*.217,2.179,0],.219,.231,0,.047);
    b.coat(steel).link([s*.173,2.15,0],[s*.173,4.317,0],.089,.089,19);
    b.coat(steel).link([s*1.298,1.556,1.137],[s*.291,2.247,0],.059,.059,13);
    b.coat(steel).link([s*1.298,1.556,-1.137],[s*.291,2.247,0],.059,.059,13);
  }
  b.coat(iron).box(0,2.264,0,1.126,.391,.784,.068);
  b.coat(iron).box(0,4.271,0,1.46,.692,1.063,.069);
  b.coat(black).drum(0,-1.644,0,.623,.181,28,.033);
  b.light(tint,4.133).drum(0,-1.746,0,.516,.103,32,.034);
  if (!b.lod) {
    for (const s of pair) b.local(s*.359,4.391,.469,0,()=>{
      b.coat(iron).drum(0,0,0,.337,.282,28,.027);
      b.coat(steel).drum(0,.139,0,.236,.137,26,.014);
      b.coat(black).drum(0,.203,0,.149,.092,12,.022);
    },quarter);
  }
}

/** Suspended steel pipe on a riveted under-truss. */
export function freightRail(b:Press,k:number) {
  const w=[26.479,33.679,20.137][k];
  b.coat(iron).box(0,-.661,0,w,.176,1.667,.034);
  gantry(b,0,-1.437,0,w,1.417,1.447,steel,1.741);
  b.coat(k===1?0x2c4752:0x3d515b,Skin.Rust).link([-w/2,.376,0],[w/2,.376,0],1.741,1.741,56);
  b.coat(iron,Skin.Rust).link([-w/2,-.443,.944],[w/2,-.443,.944],.231,.231,28);
  b.coat(oxide,Skin.Rust).link([-w/2,.816,.877],[w/2,.816,.877],.137,.137,19);
  railRun(b,0,1.298,.313,w-.145,oxide,1.026);
  const n=Math.ceil(w/3.224);
  for (let i=0;i<n;i++) {
    const x=w*(i+.5)/n-w/2;
    b.local(x,.379,0,0,()=>union(b,0,0,0,.874,!b.lod),0,quarter);
    b.coat(iron,Skin.Rust).box(x,-.679,.092,.341,.214,2.416,.047);
    b.coat(steel).box(x,-.992,1.046,.271,.497,.234,.034);
    b.coat(black,Skin.Rubber).box(x,-1.912,.627,1.549,.319,.556,.053);
    b.light(i%2?0xff8821:0xffb447,3.829).box(x,-1.941,.921,1.316,.164,.067,.016);
    if (!b.lod) {
      b.coat(coal,Skin.Rubber).cable([x-1.17,-.789,.865],[x+1.192,-.666,1.188],.614,.054,19,12);
      bolts(b,x,-1.914,.918,.6,.107,.029);
    }
  }
}

/** Front of the catch deck, with raked support braces and temporary
 * steel. Braces recede beneath the platform, never overhang the gap. */
export function catchPan(b:Press,k:number) {
  const w=13.917;
  b.coat(iron,Skin.Rust).box(0,-.631,0,w,1.201,.547,.11);
  b.coat(enamel,Skin.Panel).box(0,-.382,.284,w-.121,.698,.154,.041);
  b.coat(steel).box(0,-.095,.293,w,.129,.177,.031);
  gantry(b,0,-1.993,-.605,w,1.48,1.588,oxide,1.783);
  b.coat(steel).link([-w/2,-2.617,.371],[w/2,-2.617,.371],.173,.173,20);
  b.coat(oxide,Skin.Rust).link([-w/2,-1.676,-.337],[w/2,-1.676,-.337],.736,.736,40);
  for (let j=0;j<10;j++) {
    const x=w*((j+.5)/10-.5);
    b.coat(iron,Skin.Panel).box(x,-.507,.366,1.294,.824,.244,.027);
    b.coat(black,Skin.Rubber).box(x,-.349,.501,1.137,.39,.147,.026);
    b.light(j%4===0?0xff5f24:0xffbb4d,5.583).box(x,-.332,.582,.996,.133,.079,.025);
    b.coat(mustard,Skin.Caution).box(x,-.806,.512,1.274,.184,.061,.014);
    if (!b.lod) {
      bolts(b,x,-.33,.579,.51,.133,.026);
      for (let i=0;i<7;i++) b.coat(steel).box(x+(i-3)*.139,-.338,.626,.019,.167,.021,.006);
      if (j%2) b.local(x,-1.676,-.337,0,()=>union(b,0,0,0,.377),0,quarter);
    }
  }
  for (const sign of pair) {
    b.coat(iron,Skin.Rust).link([sign*6.479,-1.57,-.761],[sign*4.109,-5.771,-4.126],.611,.638,0,.072);
    b.coat(steel,Skin.Rust).link([sign*6.193,-2.039,-.486],[sign*4.183,-5.913,-3.815],.237,.328,0,.061);
    b.coat(coal,Skin.Rubber).cable([sign*1.221,-1.632,.258],[sign*6.661,-2.517,.233],1.386,.054,25,11);
    b.coat(copper,Skin.Rust).conduit([[sign*6.122,-1.35,-1.133],[sign*6.501,-1.568,.061],
      [sign*6.58,-2.989,.061],[sign*5.185,-3.346,.061],[sign*4.036,-3.414,-4.112]],.124,.436,19,7);
  }
}

export function tower(w:District,q:Section,x:number,y:number,s:number,k:number,r=0) {
  const a=setPiece(w,q,locate(q,x,y,s,r),'wellColumn',k,0x485e66,[0,0,0,9.293,54.087,9.293]);
  part(w,a,[0,27.173,0,9.679,2.092,9.697]);
  for (let i=0;i<4;i++) {
    const side=relative(a,0,0,0,i*quarter);
    w.add(q,'prop',at(side,0,0,-5.011),{x:8.866,y:53.841,z:1.139},'wall','metal',0x31484e,side.yaw,k,a.ownerId);
    if (i>=2) continue;
    for (let j=0;j<8;j++) {
      const variant=(j+k+i)%4;
      if (variant!==1&&variant!==2) continue;
      const h=(j-3.5)*6.75-2.548;
      w.add(q,'prop',at(side,0,h,-5.627),{x:9.217,y:.337,z:3.113},'wall','metal',0x344753,side.yaw,k,a.ownerId);
      w.add(q,'prop',at(side,0,h+.699,-7.209),{x:9.092,y:1.124,z:.104},'rail','metal',0x434755,side.yaw,k,a.ownerId);
    }
  }
}
export function sign(w:District,q:Section,x:number,y:number,s:number,k:number,r:number) {
  const c=k===0?0x27eeff:k===1?0xff3f93:0xff872e;
  const p=setPiece(w,q,locate(q,x,y,s,r),'liftMarker',k,c,[0,0,.151,4.011,14.063,1.064],'sign','neon');
  for (const s of pair) {
    part(w,p,[.414,s*5.322,-1.318,.367,.449,2.716]);
    part(w,p,[-1.318,s*5.434,-1.421,.234,.309,2.857]);
  }
  w.light(q,x-.228,y-2.616,s-1.29,c,73,16);
}
export function rail(w:District,q:Section,x:number,y:number,s:number,k:number,r:number) {
  const width=[26.479,33.679,20.137][k];
  const a=setPiece(w,q,locate(q,x,y,s,r),'freightRail',k,0x31505f,[0,.269,0,width,2.027,1.931],'pipe');
  part(w,a,[0,-1.514,0,width,1.412,1.534]);
  part(w,a,[0,1.822,.307,width,1.141,.079],'rail');
  return a;
}
export function cabin(w:District,q:Section,x:number,y:number,s:number,k:number,r:number) {
  const a=setPiece(w,q,locate(q,x,y,s,r),'skyCabin',k,0x584133,[0,-.061,0,2.869,3.301,2.58]);
  part(w,a,[0,1.903,0,1.793,.807,1.016]);
  part(w,a,[0,3.232,0,.433,2.114,.091],'pipe');
  part(w,a,[0,4.257,0,1.441,.717,1.156]);
  w.light(q,x,y-1.271,s,k?0x5adeff:0xff8b29,48,9.24);
  return a;
}
export function fitAirwell(w:District) {
  const q=w.sections[3];
  const p=setPiece(w,q,locate(q,0,-.037,q.length+.462),'catchPan',0,0x33464a,[0,-.693,.016,13.887,1.262,.557]);
  part(w,p,[0,-1.951,-.603,13.882,1.581,1.616]);
  tower(w,q,14.416,-4.289,24.66,0,-.171);
  tower(w,q,23.897,-16.411,7.871,1,.139);
  tower(w,q,29.816,18.832,35.82,2,.124);
  tower(w,q,12.014,-22.424,46.232,1,-.211);
  tower(w,q,-13.618,-6.714,27.463,2,.068);
  tower(w,q,-15.859,-8.831,2.144,0,.361);
  sign(w,q,12.616,2.71,18.013,0,-.298);
  sign(w,q,18.151,-17.237,4.463,2,-.249);
  sign(w,q,21.753,11.124,31.16,1,-.193);
  sign(w,q,-7.549,2.821,23.292,1,.711);
  sign(w,q,4.319,-13.117,39.396,1,.198);
  // Lifts and the air-bridge span. The nearest track runs from the
  // balcony to the freight tower with a shorter inspection siding below.
  rail(w,q,19.137,5.836,11.124,2,.247);
  rail(w,q,1.76,-12.253,19.291,1,-.154);
  rail(w,q,17.101,-8.147,3.128,0,.071);
  rail(w,q,-4.591,15.418,26.44,1,.161);
  const near=cabin(w,q,13.785,-.428,9.778,0,-.193);
  const deep=cabin(w,q,4.489,-18.771,18.869,1,.058);
  const third=cabin(w,q,17.008,-14.718,3.087,0,.437);
  receivingPlant(w,q,near,deep,third);
  bundle(w,q,[-2.697,8.669,1.417],[13.061,9.583,20.027],2.362,5,.054);
  bundle(w,q,[3.938,-3.421,17.891],[15.219,-3.629,3.273],3.974,8,.057);
  bundle(w,q,[-5.288,11.238,24.192],[19.263,10.992,2.478],2.681,4,.077);
  bundle(w,q,[6.441,9.762,19.828],[15.269,14.642,32.629],2.322,7,.043);
  bundle(w,q,[-2.132,-4.718,9.059],[7.863,-3.045,17.711],4.737,5,.041);
  const c=setPiece(w,q,locate(q,6.455,0,18.978,-.786),'signalPost',1,0x7d522a,[0,.411,0,.829,.821,.833]);
  part(w,c,[0,3.739,0,.424,6.893,.438],'pipe').shape='drum';
  part(w,c,[0,7.073,.917,.331,.797,1.928]);
  part(w,c,[0,6.889,1.713,1.647,.339,.242]);
  setPiece(w,q,locate(q,4.693,0,19.064,.333),'pallet',1,0x436587,[0,.795,0,2.166,1.593,1.278],'breakable','carbon');
  setPiece(w,q,locate(q,3.117,0,18.546,.394),'carryCase',1,0x436587,[0,.38,0,1.179,.76,.957],'breakable','plastic');
  setPiece(w,q,locate(q,-4.952,0,19.708,.209),'cask',2,0x764722,[0,.474,0,.688,.946,.688],'breakable','metal',true);
  w.light(q,4.846,3.724,18.481,0xff892b,84,10);
  w.light(q,2.013,-2.667,15.457,0x38fcff,61,12);
  w.light(q,7.773,3.062,7.924,0xff9c43,46,10);
  w.light(q,-.237,4.671,23.088,0x27e8ef,127,18);
  w.emitter(q,'rainSheet',4.285,13.518,14.236,0x71ffed,4.877);
}
