/**
 * Overhead services. A wall socket, cantilever and bridle carry each
 * projected installation. Cables between installations are laid through
 * the same physical loom builder as the pump hoses and power feeds.
 */
import { District,at,bank,bankGrade,bankLow,bankOffset,white,type Section } from './blueprint';
import { Print } from '../lighting/letterpress';
import { Press,Skin,type Point } from './fabricator';
import { aqua,black,bolt,bolts,coal,copper,display,enamel,fan,gantry,grate,handwheel,hatch,hot,iron,
  lamp,mustard,oxide,pair,pi,quarter,railRun,riser,rust,seam,sodium,steel,turn,union,wax,wireFence,zinc } from './hardware';
import { glassWord,lightbox,transformer } from './signs';
import { bundle,layConduit } from './suspension';
import { locate,part,relative,setPiece } from './landing';

/** Bellied square of waterproof fabric tensioned around an uneven frame.
 * The two sides have independent wear. Corner ties actually meet the posts. */
function baffle(b:Press,x:number,y:number,z:number,w:number,h:number,dy:number,pigment:number) {
  const columns=b.lod?16:97,rows=b.lod?6:29;
  function pin(i:number,j:number):Point {
    const u=i/columns,v=j/rows;
    const t=u*(1-u)*4;
    const edge=Math.sin(u*28+v*.94)*.093+Math.sin(u*43+v*8.92)*.033;
    const d=.067*Math.sin(u*23+v*5)+.016*Math.cos(v*26-u*25)+.009*Math.sin(v*49+u*33);
    const f=.161+d+.139*(1-v)*v+.074*t+edge*(1-v);
    return [x+w*(u-.5),y+(v-.5)*h+dy*u-.255*t+edge*t*(1-v),z+f*t];
  }
  b.coat(pigment,Skin.Carbon,0,5,.81).cloth(columns,rows,pin,w,h);
  b.coat(0x614039,Skin.Rubber,0,3,.72).cloth(columns,rows,pin,w,h,true);
  for (let i=0;i<columns;i++) {
    for (const j of [0,rows]) {
      b.coat(seam,Skin.Carbon).link(pin(i,j),pin(i+1,j),.043,.043,10);
      if (b.lod) continue;
      const u=pin(i,j?j-1:1),v=pin(i+1,j?j-1:1);
      u[2]+=.008;v[2]+=.008;
      b.coat(i%3===2?0x7c6245:0xa49674,Skin.Carbon).link(u,v,.009,.009,6);
      if (i%11) continue;
      const [a,c,d]=pin(i,j);
      b.local(a,c+(j?-.071:.071),d+.017,0,()=>b.coat(copper,Skin.Rust).ring(0,0,0,.029,.047,.019,16),quarter);
    }
    if (b.lod||i%23!==2) continue;
    const strap=(a:number,v:number):Point=>{
      const [x,y,z]=pin(a,v);
      return [x,y,z+.019];
    };
    b.coat(0x2e2823,Skin.Carbon).cloth(1,rows,(j,v)=>strap(i+j,v),.07,h);
    const [a,c,d]=strap(i,2);
    b.coat(copper,Skin.Rust).box(a+.021,c,d+.067,.116,.081,.066,.023);
    b.coat(black,Skin.Rubber).cable([a+.021,c,d+.069],[a+.139,c+.018,d-.146],.258,.015,16,7);
  }
  for (const s of pair) {
    const px=x+s*w*.5;
    for (const j of [0,rows]) {
      const p=pin(s<0?0:columns,j),y=p[1];
      b.coat(oxide).link([px,y,z],[px+s*.191,y+.058,z-.1],.032,.032,7);
      b.coat(steel).box(px+s*.199,y-.013,z-.109,.087,.132,.124,.014);
      bolt(b,px+s*.217,y,z-.029,.014);
    }
  }
}

/** Screens and inspection scaffold slung from the starboard eaves. */
export function portico(b:Press,k:number) {
  const span=6.806;
  const lampColor=k?0x62c9ff:0xa5fa71;
  b.coat(iron,Skin.Rust).box(0,-.138,-.173,span,.262,1.748,.043);
  gantry(b,0,.381,-.239,span,.769,1.288,steel,1.203);
  for (const z of [-.968,.621]) {
    b.coat(iron,Skin.Rust).box(0,-.317,z,span,.156,.198,.061);
    b.coat(steel).link([-3.418,.827,z],[3.39,.827,z],.146,.146,18);
  }
  for (let j=0;j<6;j++) {
    const x=-2.753+j*1.094;
    b.coat(j%2?oxide:iron,Skin.Panel).box(x,-.188,.776,1.051,.313,.341,.061);
    if (!b.lod) bolts(b,x,-.178,.962,.41,.084,.025);
    b.coat(steel).box(x,-.324,-.314,.125,.249,1.927,.03);
    if (j!==0&&j!==1&&j!==5) continue;
    lamp(b,x,-.317,.929,.928,lampColor,3.849);
  }
  for (const s of pair) {
    const z=s*.748-.24;
    b.coat(steel,Skin.Rust).box(3.173,1.272,z,.424,4.218,.329,.066);
    b.coat(iron).box(3.214,3.209,z,.431,.728,.527,.074);
    b.coat(iron,Skin.Rust).link([3.221,3.24,z],[-2.977,.422,z],.158,.139,0,.023);
    b.coat(steel).link([3.29,2.911,z],[-.831,.352,z],.183,.167,0,.022);
    b.coat(oxide).link([3.168,2.581,z],[.441,.487,z],.078,.078,11);
    b.coat(iron).box(-3.229,.221,z,.231,1.127,.229,.028);
    b.coat(steel).box(-3.268,.891,z,.26,.351,.312,.051);
  }
  railRun(b,-.073,.731,-.981,6.144,steel,1.138);
  if (k) {
    baffle(b,.421,-1.012,.599,5.365,1.153,.24,0x733027);
    for (const s of pair) {
      b.coat(steel).box(.421+s*2.844,-.761,.469,.144,2.049,.182,.043);
    }
    for (let j=0;j<4;j++) {
      const x=-1.527+j*1.37;
      lamp(b,x,-.434,.172,1.061,j%2?0xff5d29:0xff9665,3.816,true);
    }
    b.local(-2.891,.921,.053,0,()=>transformer(b,0,0,0));
  } else {
    wireFence(b,-1.242,-1.049,.628,3.978,1.439,.246);
    wireFence(b,1.973,-.721,.516,2.157,.937,.229);
    b.local(-1.323,.699,.382,0,()=>{
      b.coat(iron,Skin.Rust).box(0,.071,.116,2.786,1.312,.398,.056);
      b.coat(steel).box(0,.051,.327,2.661,1.187,.116,.031);
      b.coat(0xb6ae76,Skin.Decal,.143,Print.Danger).panel(-.353,.047,.395,1.483,.768);
      b.coat(0x4c5042,Skin.Rust).panel(.813,-.011,.403,.849,1.067);
      b.coat(0xc5be93,Skin.Decal,.079,Print.Triad).panel(.769,-.039,.415,.699,.973);
      bolts(b,0,.074,.416,1.191,.429,.034);
      lamp(b,0,.78,.311,1.941,lampColor,1.911);
    },-.121,-.056);
    b.coat(black,Skin.Rubber).conduit([[-1.712,.513,.829],[-1.268,.14,.968],
      [-.741,-.042,.756],[.431,-.168,.812],[1.473,.217,.623]],.063,.217,14,7);
    if (!b.lod) {
      for (let i=0;i<4;i++) {
        const x=-3.067+i*.123;
        b.coat(i===1?0x49362b:coal,Skin.Rubber)
          .cable([x,-.304,.815],[x+2.464+i*.241,-.342,.879],.677+i*.421,.022+i*.004,21,9);
      }
    }
  }
  b.coat(black).box(1.923,.917,-.186,1.786,1.592,1.29,.093);
  hatch(b,1.937,1.174,.413,1.673,.686,iron,Print.Grid);
  fan(b,1.899,.741,.432,.459,iron);
  b.coat(iron,Skin.Rust).box(2.006,1.734,-.174,1.892,.162,1.392,.032);
  for (let i=0;i<4;i++) {
    const x=2.446+i*.172;
    b.coat(i===1?copper:steel,Skin.Rust).conduit([[x,.772,-.246],[x,1.841,-.531],
      [x+1.177,1.958,-.614],[3.602,2.643,-.281]],.062,.288,14,7);
  }
}

/** One-language horizontal lettering above the aisle. Back rail and
 * separate standoff beads are visible from the street behind it. */
export function bazaar(b:Press,k:number) {
  const color=k?0x64effc:0x72acff;
  const w=4.285;
  for (const j of pair) {
    b.coat(iron,Skin.Rust).box(0,j*.61,-.087,w,.158,.391,.026);
    b.coat(steel).box(0,j*.665,.023,w+.137,.044,.236,.011);
    b.coat(iron,Skin.Rust).box(j*2.021,.297,-.183,.251,2.084,.317,.054);
    b.coat(steel).box(j*2.023,-.771,-.19,.298,.133,.402,.032);
    b.coat(black).link([j*2.034,.763,-.237],[j*1.716,1.307,-.166],.104,.111,15);
    b.coat(zinc).box(j*1.778,1.146,-.191,.261,.224,.136,.046);
  }
  gantry(b,0,1.368,-.149,w+.511,.469,.617,iron,1.227);
  b.coat(black,Skin.Rubber).box(0,.043,-.089,3.991,1.117,.113,.028);
  for (let i=0;i<12;i++) {
    b.coat(i%3===0?steel:iron,Skin.Rust).box(0,-.459+i*.09,.041,3.991,.034,.081,.007);
  }
  glassWord(b,k?43:85,0,.015,.158,k?1.04:.891,color,4.776,false);
  for (let i=0;i<4;i++) {
    const x=(i-1.5)*1.103;
    b.light(color,1.691).box(x,-.629,.189,.854,.03,.054,.009);
    b.coat(coal,Skin.Rubber).cable([x,-.623,-.133],[x+.64,-.541,-.113],.331,.022,17,9);
  }
  b.local(-1.634,.083,-.456,pi,()=>transformer(b,0,0,0));
  b.local(.41,.191,-.421,pi,()=>transformer(b,0,0,0));
  for (const s of pair) {
    b.coat(iron).box(s*1.546,-.057,-.273,.133,1.616,.314,.029);
    if (!b.lod) bolts(b,s*2.055,.043,.137,.044,.596,.021);
  }
  b.coat(0x815333,Skin.Caution).box(0,1.017,.149,1.322,.113,.073,.016);
}

/** Copper coils seen through a protective cage. Red comes from a real
 * stack of separated hot elements. It is not a transparent glow card. */
export function shunt(b:Press,k:number) {
  const color=k===1?0xff391b:0xff0e21;
  const w=3.042;
  b.coat(iron,Skin.Rust).box(0,0,-.232,w,7.788,1.149,.133);
  b.coat(0x260f18,Skin.Glass,.087).box(0,0,.371,2.857,7.579,.148,.042);
  for (let i=0;i<7;i++) {
    const x=(i-3)*.381;
    const z=.528+(i%2)*.107;
    b.coat(oxide,Skin.Rust).drum(x,.11,z,.154,7.234,19,.016);
    b.coat(copper,Skin.Rust).drum(x,.082,z,.143,7.459,20,.016);
    for (let j=0;j<9;j++) {
      const y=(j-4)*.799;
      const strength=(i*11+j*3+k)%17;
      const power=strength===4||strength===11?.071:.918+strength*.147;
      b.light(color,power).drum(x,y,z,.166,.697,b.lod?12:19,.032);
      b.coat(iron,Skin.Rust).drum(x,y+.371,z,.181,.066,16,.013);
      if (!b.lod) {
        b.coat(copper,Skin.Rust).drum(x,y-.276,z,.171,.061,16,.013);
        b.coat(steel,Skin.Rust).box(x,y+.121,z+.209,.177,.412,.091,.012);
        b.light(color,power*1.537).box(x,y+.198,z+.26,.118,.124,.053,.017);
      }
    }
    b.coat(steel).box(x,3.716,.811,.177,.353,.397,.041);
  }
  for (const s of pair) {
    b.coat(iron,Skin.Rust).box(s*1.416,0,.937,.291,8.021,1.108,.051);
    b.coat(steel,Skin.Rust).box(s*1.484,0,1.517,.161,7.737,.117,.031);
    riser(b,s*1.559,-3.944,.311,7.873,.141,oxide,1.832);
    for (let i=0;i<4;i++) {
      const y=(i-1.5)*1.924;
      b.coat(0x261e21,Skin.Rust).link([s*1.37,y-.883,1.413],[-s*1.382,y+.886,1.389],.126,.092,0,.019);
      b.coat(iron).box(s*1.312,y+.917,1.408,.368,.233,.206,.033);
      if (!b.lod) bolt(b,s*1.303,y+.919,1.523,.043);
    }
    b.coat(iron).box(0,s*3.818,.381,3.413,.281,2.479,.047);
    b.coat(steel).box(0,s*3.716,1.527,3.41,.109,.137,.019);
    b.coat(oxide,Skin.Rust).box(0,s*1.891,1.317,3.113,.163,.344,.026);
  }
  if (!b.lod) {
    wireFence(b,0,0,1.219,2.747,7.435,.163);
    for (let i=0;i<9;i++) {
      const x=(i-4)*.284;
      b.coat(i===2?oxide:black,Skin.Rubber)
        .cable([x,3.886,.87],[x+.563,4.399,-.777],.19+i*.031,.026+i*.005,17,9);
    }
  }
  b.coat(iron,Skin.Rust).box(.019,.022,1.311,3.297,.381,.443,.066);
  b.coat(0x936333,Skin.Caution).box(.749,.021,1.52,1.361,.241,.111,.017);
  b.coat(wax,Skin.Decal,.117,Print.Barcode).panel(-.818,.022,1.544,.871,.245);
}

export function scaffold(w:District,q:Section,x:number,y:number,s:number,r:number,k:number) {
  const p=setPiece(w,q,locate(q,x,y,s,r),'portico',k,0x465361,[0,.219,-.121,6.853,1.186,1.917]);
  part(w,p,[3.253,1.288,-.212,.489,4.248,1.927]);
  part(w,p,[1.965,1.211,-.164,1.884,1.187,1.453]);
  part(w,p,[-.081,1.329,-1.007,6.154,1.223,.107],'rail');
  part(w,p,[-.153,-.849,.671,k?5.719:6.309,k?1.331:1.739,.227]);
  if (!k) part(w,p,[-1.291,.767,.514,2.861,1.534,.626]);
  for (const t of pair) {
    layConduit(w,q,[at(p,3.221,3.24,-t*.748+.24),at(p,-2.977,.422,-t*.748+.24)],.091,zinc,0);
  }
  w.light(q,x-1.8,y-.687,s-.82,k?0xfe8e66:0xb8f6d1,k?57:21,10);
}
export function coil(w:District,q:Section,side:number,st:number,k:number) {
  const f=st/q.length;
  const x=bankOffset(q,f)+side*10.557;
  const y=bankLow(q,f)+bank.span*bankGrade+3.799;
  const p=setPiece(w,q,locate(q,x,y,st,-side*.83),'shunt',k,0x803221,[0,0,.322,3.251,7.776,2.29]);
  for (const s of pair) part(w,p,[s*1.47,0,.934,.317,8.066,1.188],'pipe');
  w.light(q,x-side*1.857,y-.391,st-1.14,0xff0d21,97,12);
  w.emitter(q,'sparks',x-side*1.319,y+1.131,st-1.188,0xff3e1f,.651);
}
export function canopy(w:District) {
  const pier=w.sections[0],market=w.sections[2],bank=w.sections[46],far=w.sections[48];
  scaffold(w,pier,4.731,8.734,24.522,-.167,0);
  bundle(w,pier,[1.523,9.53,24.899],[5.378,13.27,19.633],1.411,3,.059);
  bundle(w,pier,[1.527,9.47,24.761],[6.618,9.745,34.144],2.411,4,.043);
  // Extra hanging tails between the left kiosk, its motor and upper eaves.
  bundle(w,pier,[-4.417,11.676,20.794],[-4.623,5.891,21.877],1.552,5,.039);
  scaffold(w,market,10.924,5.771,14.61,-.708,1);
  const sign=setPiece(w,market,locate(market,-5.064,5.093,21.231,.27),'bazaar',0,0x66e8ff,
    [0,.013,-.031,4.381,1.486,.434],'sign','neon');
  part(w,sign,[0,1.373,-.121,4.853,.579,.654]);
  for (const s of pair) {
    const y=s>0?9.331:9.997;
    layConduit(w,market,[at(sign,s*2.077,1.583,.133),at(market,-7.978+s*1.644,y,20.693)],.071,iron,3);
  }
  w.light(market,-4.434,4.489,20.921,0x69b6fb,58,13);
  bundle(w,market,[-7.412,6.814,19.478],[4.597,11.421,26.396],1.994,3,.033);
  bundle(w,market,[7.742,6.114,15.451],[6.483,11.036,24.131],1.497,5,.05);
  coil(w,bank,1,12.873,0);coil(w,bank,-1,19.217,1);
  coil(w,bank,1,29.663,1);coil(w,bank,-1,35.12,0);
  coil(w,far,-1,9.817,0);coil(w,far,1,14.141,1);
}
