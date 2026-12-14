/**
 * From the second tachograph board to the mouth of Pressure Locks.
 * Market-day freight flows along the same spine as the roofs above,
 * then turns under a low red gate into the ceramic food concourse.
 */
import { type District,type Section,at,white,pink,cyan } from './blueprint';
import { iron,pair,copper,steel,oxide,quarter } from './hardware';
import { Street } from './street-life';
import { stack,locate,blade,panel,part,ring,setPiece,overhead,relative } from './landing';
import { tower,sign,rail,cabin } from './airwell';
import { scaffold } from './canopy';
import { bundle,layConduit } from './suspension';
import { fitPlenum } from './concourse';
import { canopyRib,chandelier,coolers,fitRoofBeam,flyGallery,kitchen,marquee,pierPair,row } from './saffron-kit';

function main(w:District,q:Section,x:number,y:number,a:number,b:number,r:number,paint:number) {
  layConduit(w,q,[at(q,x,y,a),at(q,x,y,b)],r,paint,Math.min(11,Math.ceil((b-a)/2.98)));
}

function vestibule(w:District) {
  const q=w.sections[4],a=new Street(w,q);
  // This is the exposed turning court under the orbit, NOT another alley.
  // The tops of the lower tower and residential light wells should remain
  // visible over the railing throughout the landing, including off axis.
  stack(w,q,1,17.892,13.986,-1,11,2,true,-17.089);
  stack(w,q,1,25.651,18.412,-1,13,3,true,-17.481);
  stack(w,q,-1,19.607,19.573,-1,12,1,true,-15.933);
  w.light(q,14.761,2.366,18.234,0x91d7fe,23.3,5.72);
  w.light(q,14.489,-2.516,17.223,0xfc7155,8.2,4.37);
  for(const side of pair) {
    main(w,q,side*8.943,-2.13,1.1,27.034,.311,oxide);
    for(let j=0;j<3;j++) main(w,q,side*(7.618+j*.319),-1.281-j*.14,1.381,25.514,.124,j?iron:copper);
  }
  blade(w,q,-9.426,5.926,13.691,-1,7);
  blade(w,q,11.391,5.308,22.971,1,11);
  overhead(w,q,-14.474,17.691,22.38,.46,1);
  bundle(w,q,[11.547,13.62,6.81],[-12.419,14.419,14.511],2.292,6,.047);
  bundle(w,q,[14.834,15.119,14.711],[-8.214,17.284,24.931],2.517,4,.056);
  bundle(w,q,[9.419,8.314,21.931],[8.11,9.479,30.188],1.293,5,.05);
  bundle(w,q,[-11.544,5.739,14.188],[-21.169,7.983,30.123],1.643,7,.057);
  a.machine(-6.111,5.065,1,quarter);a.service(-6.074,7.318,0,quarter);
  a.barrel(-5.848,8.935,2,.41);a.cart(-5.033,10.185,0,-.33);
  a.trunk(-5.742,13.456,1,.21);a.sacks(-5.838,14.964,3);
  a.bench(-6.072,17.423,1,quarter);
  a.sacks(-5.476,20.419,2);a.post(-5.858,21.613,1,quarter);
  a.pole(-4.271,24.191,1);
  a.service(6.081,3.712,0,-quarter);
  w.spot(q,-5.62,12.426,14.113,-3.619,-.627,6.826,0x70cdff,892,.357,29,.067);
  w.spot(q,8.97,10.872,18.349,9.194,1.638,23.326,0xff9952,1037,.466,24,.081);
  w.spot(q,-5.0,11.616,25.13,2.579,2.932,25.096,0x83ebff,1323,.497,28,.117);
  w.light(q,11.157,1.739,22.263,0xff9c42,63,6.34);
  w.light(q,8.976,1.533,15.891,0x56dcff,41,7.25);

  const air=w.sections[5];
  const heel=setPiece(w,air,locate(air,0,-.024,air.length+.442),'catchPan',0,oxide,[0,-.61,.015,13.88,1.261,.562]);
  for (const s of pair) part(w,heel,[s*6.446,-1.447,-.217,.967,1.843,1.341]);
  tower(w,air,-17.672,-4.162,9.832,1,quarter);
  tower(w,air,-22.141,12.766,21.276,0);
  tower(w,air,12.611,1.67,11.369,1,-quarter);
  sign(w,air,-12.766,2.131,15.731,0,.413);
  // Oblique wall wash, not a bright round point on the landing. This
  // picks up the copper service loop and the inboard face of the shelf.
  w.spill(air,-10.728,1.352,9.584,0xff9560,49.6,8.641);
  w.spill(air,-15.291,5.57,3.738,0x79d3ff,26.6,7.182);
  bundle(w,air,[-11.924,6.428,6.131],[-8.39,10.344,-2.918],2.193,4,.034);
  rail(w,air,0,15.334,8.178,0,0);
  cabin(w,air,-5.927,9.143,8.127,1,.162);
  bundle(w,air,[-7.82,7.745,6.166],[6.826,14.623,11.282],3.222,7,.059);
  bundle(w,air,[-8.773,-.825,5.716],[-13.283,-1.177,18.134],6.9,5,.095);
  bundle(w,air,[5.412,11.911,5.13],[6.23,11.724,18.21],2.852,3,.089);
  w.spot(air,-8.319,9.836,13.016,1.626,-2.167,4.812,0x4becff,2359,.356,37,.242);
  w.spot(air,5.182,10.773,21.781,-5.928,-4.828,10.929,0xff8f51,1961,.289,32,.123);
}

function streetFair(w:District) {
  const q=w.sections[6],a=new Street(w,q);
  for(const j of pair) {
    for(let bay=0;bay<5;bay++) {
      const s=4.931+bay*7.777,k=(bay+(j>0?1:2))%4;
      stack(w,q,j,s,13.446,k,5+((bay+(j===1?1:0))%3),bay+3);
    }
    for(let i=0;i<3;i++) {
      const x=j*(12.051-.27*i);
      main(w,q,x,4.272+i*.197,1.422,40.493,i===1?.122:.093,i===2?copper:iron);
    }
    for(let i=0;i<2;i++) main(w,q,j*(12.621+.42*i),16.76,2.791,37.833,.194,i?steel:oxide);
    const step=j>0?2:0;
    blade(w,q,j*10.746,6.519,6.211+step,j,j>0?6:11);
    blade(w,q,j*11.298,7.443,17.194+step,j,j>0?3:2);
    blade(w,q,j*10.866,6.006,29.784+step,j,j>0?1:10);
    ring(w,q,j*9.921,j>0?9.726:6.492,35.592+step,j>0?1:0,-.286*j);
    row(w,q,j*10.022,4.046,14.524+step,9,quarter,j>0?1:2,1.703);
    row(w,q,j*9.552,5.381,30.116+step,7,quarter,j>0?3:0,1.79);
  }
  for(let i=0;i<3;i++) {
    const s=7.388+i*12.367;
    bundle(w,q,[-12.82,12.956,s],[12.523,9.562,s+6.276],3.012+i*.158,5,.052);
    bundle(w,q,[12.31,11.783,s],[-12.511,14.542,s+5.688],2.836,3,.061);
    bundle(w,q,[-11.472,6.965,s-4.714],[-11.883,6.147,s+5.392],1.168,5,.041);
  }
  overhead(w,q,0,14.886,8.153,0,3);
  panel(w,q,8.441,10.086,13.531,2,-.43);
  panel(w,q,-8.543,10.554,19.756,1,.271);
  overhead(w,q,0,10.864,30.913,0,3);
  overhead(w,q,0,17.388,38.67,0,3);
  coolers(w,q,-2.641,17.571,38.66,0,2);
  marquee(w,q,.344,8.071,30.813,1);
  pierPair(w,q,39.172,5.658,0);
  fitRoofBeam(w,q,39.227,6.31,1);
  for (const j of pair) {
    const s=j>0?6.872:11.044;
    const v=a.vendor(j*10.489,s,j>0?1:0,-j*quarter);
    a.stool(v,1.006,1.352);a.stool(v,-.791,1.376);
    a.awning(j*10.242,23.782,-j*quarter,j>0?0:1);
    a.vendor(j*10.203,23.683,j>0?0:1,-j*quarter);
    a.pole(j*7.788,27.789,j>0?0:1);
    a.bench(j*10.914,30.619,0,-j*quarter);
    a.machine(j*11.32,33.416,j>0?1:0,-j*quarter);
    a.bin(j*10.914,36.918,1,quarter);
  }
  a.cart(8.962,1.94,0,.614);a.trunk(-8.818,2.051,2,-.094);
  a.covered(-10.294,3.813,0,quarter);a.barrel(-8.601,4.316,1,-.22);a.sacks(-10.682,6.067,5);
  a.machine(-11.417,14.272,0,quarter);a.machine(-11.423,15.914,1,quarter);
  a.bin(-9.762,17.648,0,quarter);a.sacks(-8.538,18.281,3);a.cart(-10.415,19.186,1,-.41);
  a.trunk(10.977,13.385,3,.12);a.trunk(9.851,13.515,1,-.19);
  a.sacks(10.467,15.592,4);a.barrel(11.081,16.716,2,.48);
  a.service(9.811,18.31,0,-quarter);a.post(9.428,19.861,0,-quarter);
  a.service(-8.914,32.147,1,quarter);a.covered(-7.723,36.119,1,-.11);
  a.trunk(7.747,36.156,2,.297);a.cart(8.146,37.663,0,-.361);
  w.spot(q,10.312,13.913,9.473,-3,.272,4.05,0x66ceff,2754,.351,41,.194);
  w.spot(q,-9.833,10.761,16.34,-4.263,-.856,8.357,0xff4e43,1173,.461,32,.101);
  w.spot(q,-9.413,13.121,25.537,2.467,.221,18.412,0xa4dbff,2615,.351,36,.211);
  w.spot(q,8.201,9.733,32.46,1.872,.191,25.924,0x6695ff,1958,.453,28,.137);
  w.spot(q,3.672,5.435,39.492,.749,.261,34.419,0xffc574,598,.548,19,.091);
}

function cutThrough(w:District) {
  const q=w.sections[7],a=new Street(w,q);
  for (const s of [2.147,8.717,21.373,26.857]) {
    fitPlenum(w,q,s,5.823,s<15?0:1);
    for(const side of pair) {
      const p=locate(q,side*3.987,3.584,s,-side*quarter);
      setPiece(w,q,p,'compressor',s<15?0:1,iron,[0,.44,0,1.468,.876,.682]);
    }
  }
  for (const side of pair) {
    const x=side*3.814;
    for(let i=0;i<4;i++) main(w,q,x-side*i*.34,5.462+i*.109,.091,27.956,i===2?.182:.105,i%2?steel:oxide);
    main(w,q,side*4.293,.416,.092,27.95,.211,iron);
    for (const s of [1.79,8.77,18.459,23.11]) {
      bundle(w,q,[side*4.369,4.869,s],[side*4.266,4.919,s+4.78],.741,3,.042);
      w.light(q,side*3.937,1.24,s+.351,s<16?0xff3728:0x488eff,12,5.51);
    }
  }
  pierPair(w,q,12.303,3.549,1);
  pierPair(w,q,25.218,3.516);
  a.sacks(-3.319,2.127,3);a.barrel(-3.529,3.584,0,-.37);
  a.machine(3.667,5.699,1,-quarter);a.service(3.45,8.138,1,-quarter);
  a.trunk(-3.476,7.184,0,.184);a.pole(-3.139,9.637);
  a.bin(-3.691,20.768,0,quarter);a.sacks(-3.172,22.681,3);
  a.service(3.467,20.148,0,-quarter);
  w.spot(q,-2.482,5.263,9.858,1.533,.1,3.233,0xff4941,511,.487,17,.103);
  w.spot(q,2.411,5.296,19.625,-1.179,.2,12.616,0xfe7842,782,.463,17,.142);
  w.spot(q,-2.624,5.411,25.351,2.177,-.119,21.273,0x6ac3ff,612,.46,21,.143);
}

function arcade(w:District) {
  const q=w.sections[8],a=new Street(w,q);
  for(const side of pair) {
    const offset=side>0?.179:0;
    kitchen(w,q,side*7.309,4.377+offset,side,side>0?3:1);
    kitchen(w,q,side*7.344,10.401+offset,side,side>0?0:2);
    for(let j=0;j<3;j++) {
      const s=19.561+6.12*j;
      kitchen(w,q,side*7.33,s,side,(j+(side>0?2:3))%6);
      for (let i=0;i<2;i++) flyGallery(w,q,side*7.384,6.966+i*3.716,s,side,(i+j+(side>0?1:0))%2);
      stack(w,q,side,19.912+j*7.785,11.335,-1,5+(j%2),3+j);
    }
    for(let j=0;j<4;j++) {
      const x=side*(7.552-j*.412);
      main(w,q,x,5.239+j*.207,.239,35.688,j===2?.212:.114,j===2?oxide:iron);
    }
    for(const s of [2.331,11.256,21.017]) {
      bundle(w,q,[side*6.361,5.067,s],[side*6.827,5.272,s+9.248],.663,3,.033);
    }
    const u=locate(q,side*5.947,3.543,13.912,-side*.072);
    setPiece(w,q,u,'compressor',side>0?1:0,steel,[0,.44,0,1.468,.876,.682]);
    const b=locate(q,side*5.92,3.612,26.143,-side*quarter);
    setPiece(w,q,b,'compressor',0,steel,[0,.44,0,1.468,.876,.682]);
    a.machine(side*5.769,8.216,side>0?1:0,-quarter*side);
    a.post(side*4.972,31.742,side>0?0:1,-quarter*side);
    a.pole(side*4.431,19.392);a.pole(side*4.422,20.772);
    a.bench(side*5.634,27.117,1,-quarter*side);
    if(side>0) a.cart(5.267,15.713,1,.24);
    else a.barrel(-5.842,15.936,2,.11);
  }
  for (const s of [2.411,8.709,14.618]) fitPlenum(w,q,s,5.909,s<10?0:1);
  for(let j=0;j<3;j++) main(w,q,(j-1)*.437,5.661,.144,15.637,.153,j===1?steel:oxide);
  pierPair(w,q,14.913,4.248);
  pierPair(w,q,34.809,5.609,1);
  for (const s of [3.912,11.111]) {
    bundle(w,q,[-6.578,5.214,s],[6.483,5.508,s+2.158],1.118,4,.036);
  }
  row(w,q,4.334,4.327,22.622,6,quarter,2,1.439);
  row(w,q,-5.048,4.397,23.358,8,quarter,0,1.546);
  blade(w,q,-4.453,4.471,18.814,-1,11);
  blade(w,q,4.419,4.612,21.551,1,10);
  blade(w,q,-4.322,5.328,29.422,-1,6);
  blade(w,q,4.211,7.216,30.818,1,2);
  overhead(w,q,0,10.332,25.347,0,0);
  overhead(w,q,0,8.914,33.561,0,0);
  marquee(w,q,1.189,6.199,30.222,1,-.109);
  coolers(w,q,-3.119,10.414,25.421);
  bundle(w,q,[-6.928,9.336,18.1],[6.928,8.991,23.391],2.847,3,.058);
  bundle(w,q,[6.557,9.886,21.678],[-5.873,7.875,26.388],2.268,5,.05);
  bundle(w,q,[6.612,7.026,30.048],[-6.611,6.729,32.129],1.226,4,.044);
  a.sacks(-5.367,5.845,5);a.trunk(-4.547,6.492,1,.192);
  a.bin(5.427,4.741,1,-quarter);a.sacks(5.587,6.771,3);
  a.cart(-4.623,10.067,0,-.486,true);a.barrel(-5.721,10.046,1,.219);
  a.bin(5.52,11.858,0,quarter);a.sacks(4.523,12.823,3);
  a.service(-5.619,12.478,1,quarter);a.sacks(-4.232,13.236,3);
  a.trunk(-4.819,22.831,2,-.118);a.sacks(-5.417,23.684,3);
  a.machine(5.691,24.229,0,-quarter);a.service(5.137,22.016,0,-quarter);
  a.sacks(5.33,28.822,4);a.barrel(4.824,29.912,0,.432);
  a.bin(-5.383,31.186,1,quarter);a.cart(-4.393,32.538,0,-.263);
  w.spot(q,-3.672,5.179,8.698,.473,-.263,2.195,0xff4859,512,.487,18,.036);
  w.spot(q,2.533,5.037,13.931,-2.518,.069,8.378,0xbd96ff,468,.507,21,.058);
  w.spot(q,-2.818,9.277,24.211,2.972,.087,15.714,0xadcbff,2679,.312,28,.295);
  w.spot(q,5.473,8.533,28.918,-3.513,.122,19.712,0xff49bb,1787,.469,28,.127);
  w.spot(q,-1.651,8.88,34.215,2.651,.013,27.794,0x52edff,1317,.394,22,.271);
  w.emitter(q,'steam',3.383,.138,20.162,0xafbfff,1.819);
  w.emitter(q,'steam',-3.827,.16,28.748,0xec89eb,1.46);
}

function balcony(w:District) {
  const q=w.sections[9],gap=w.sections[10],a=new Street(w,q);
  for(const side of pair) {
    for(let i=0;i<3;i++) {
      if(side<0&&i===2) continue;
      stack(w,q,side,4.141+i*7.781,8.862,(i+(side>0?1:2))%4,5+i,i+3);
    }
    for(let i=0;i<3;i++) main(w,q,side*(7.981-.241*i),5.847+i*.241,.002,side<0?15.711:23.863,.095,i?steel:copper);
  }
  overhead(w,q,0,9.936,9.512,0,0);
  blade(w,q,-6.532,5.661,8.716,-1,5);
  blade(w,q,6.119,6.97,16.011,1,7);
  ring(w,q,5.172,5.43,6.68,1,-.197);
  bundle(w,q,[7.813,9.781,7.613],[-8.031,9.043,13.913],3.027,6,.058);
  bundle(w,q,[7.981,12.116,15.513],[-17.732,10.622,23.997],3.772,4,.057);
  a.sacks(-5.471,1.278,2);a.cart(-6.151,3.767,1,.298);
  a.machine(-6.421,6.542,0,quarter);a.trunk(-6.047,10.546,3,-.367);
  a.covered(-5.741,13.063,0,quarter);
  a.bench(6.377,4.314,0,-quarter);a.barrel(6.594,8.442,1,-.876);
  a.post(6.534,12.387,0,-quarter);a.service(6.372,14.987,1,-quarter);
  a.bin(6.128,18.17,0,-quarter);a.sacks(5.584,19.827,4);
  a.pole(4.75,22.76,1);a.pole(-4.75,22.76,1);
  w.spot(q,3.106,8.968,8.159,-3.471,.254,2.663,0x6ea7ff,1289,.458,25,.181);
  w.spot(q,-5.118,8.993,15.627,2.583,-.186,14.834,0xff6831,997,.389,22,.087);
  w.spot(q,6.113,10.278,23.99,.821,.394,20.094,0xff85bd,1437,.336,23,.121);
  tower(w,gap,14.451,-6.111,3.742,0,-quarter);
  tower(w,gap,-26.154,4.572,4.976,1,quarter);
  rail(w,gap,-5.332,15.871,4.829,1,0);
  cabin(w,gap,-6.631,10.161,4.983,0,-.29);
  sign(w,gap,9.876,3.175,8.427,1,-.577);
  bundle(w,gap,[7.82,5.72,-1.199],[9.892,5.11,10.436],2.042,4,.054);
  bundle(w,gap,[-8.18,4.69,-8.893],[-19.42,8.28,6.334],1.812,6,.064);
  bundle(w,gap,[-3.14,-1.778,-.029],[5.324,-4.611,10.527],4.811,5,.084);
  w.spot(gap,7.91,11.419,8.83,-4.812,-.474,6.123,0x85d4ff,1921,.371,33,.219);
}

function vaultedHall(w:District) {
  const q=w.sections[11],a=new Street(w,q);
  // Entrance is open along the western wall up to s8, allowing the
  // player to use the relief catwalk without climbing a cabinet.
  for(const j of pair) {
    for(let i=0;i<7;i++) {
      const s=4.099+i*6.107;
      if(j>0||i>0) kitchen(w,q,j*11.91,s,j,(i+(j<0?5:2))%6);
      if(j>0||i>0) flyGallery(w,q,j*11.92,4.138,s,j,(i+(j>0?0:1))%2);
      flyGallery(w,q,j*11.774,7.843,s,j,i%2);
    }
    for(let i=0;i<3;i++) {
      main(w,q,j*(9.549+i*.423),11.547+.322*i,0,44.957,.149,i===1?oxide:steel);
      main(w,q,j*(10.039+i*.167),4.267+.213*i,j<0?8.168:0,44.573,.073,i?iron:copper);
    }
    for(let i=0;i<4;i++) {
      const s=7.583+i*9.011;
      bundle(w,q,[j*10.163,6.773,s-1.716],[j*10.763,7.773,s+6.813],1.697,4,.047);
      blade(w,q,j*(8.984+(i%2)*.39),6.322+.233*(i%2),s,j,[5,2,11,3,1,10,6,4][2*i+(j>0?1:0)]);
      if (i===2) continue;
      const v=a.vendor(j*8.799,s+2.814,(i+(j>0?1:0))%2,-j*quarter);
      a.stool(v,1.164,1.64);a.stool(v,-.823,1.467);
    }
    a.machine(j*9.718,14.117,j>0?0:1,-j*quarter);
    a.sacks(j*9.469,16.437,4);
    a.cart(j*9.274,23.141,j>0?1:0,j*.281);
    a.bin(j*9.571,26.357,j>0?0:1,quarter);
    a.trunk(j*8.429,27.558,1,j*.336);a.barrel(j*8.536,25.762,0,j*.9);
    a.service(j*9.783,28.991,0,-j*quarter);
    a.bench(j*9.599,31.341,1,-j*quarter);
    a.machine(j*9.69,33.616,0,-j*quarter);
    a.sacks(j*9.122,41.574,4);a.barrel(j*8.447,40.497,2,j*.63);
    for(let i=0;i<3;i++) row(w,q,j*7.447,5.617,10.849+i*12.628,7,quarter,i+(j>0?0:2),1.693);
  }
  for(let j=0;j<6;j++) {
    const s=3.648+j*7.414;
    canopyRib(w,q,s,j%2);
    if(j%2===0) fitPlenum(w,q,s+3.602,13.511,j===0?1:0);
    if(j<5) for (const side of pair)
      bundle(w,q,[side*6.269,13.174,s],[side*6.461,13.331,s+7.414],.958+j*.196,4,.067);
  }
  for(let j=0;j<3;j++) chandelier(w,q,7.513+.681*(j%2),9.767+j*12.941,j%2);
  for(const s of [15.067,28.887]) {
    row(w,q,0,8.031,s,11,0,s>20?1:2,1.663);
    bundle(w,q,[-9.211,9.872,s-.41],[9.327,9.643,s+.88],1.772,3,.041);
  }
  pierPair(w,q,2.098,6.471,1);pierPair(w,q,43.247,6.291,0);
  fitRoofBeam(w,q,2.112,6.816,1);fitRoofBeam(w,q,43.247,6.634,0);
  marquee(w,q,.691,5.457,2.119,0);marquee(w,q,-.238,5.403,43.787,1);
  panel(w,q,7.091,8.225,18.312,1,-.317);
  panel(w,q,-6.671,8.386,33.76,2,.271);
  a.sacks(6.679,3.91,4);a.trunk(7.912,4.271,2,.218);a.cart(9.767,5.218,0,-.519);
  a.covered(-7.623,40.528,1,-.389);
  a.pole(-5.817,36.125,1);a.pole(5.883,39.712,1);
  w.spot(q,-3.152,5.981,4.339,1.765,-.231,.007,0xa4dfff,943,.477,19,.092);
  w.spot(q,7.216,11.761,11.227,-.35,.201,6.953,0xff773b,2323,.388,26,.246);
  w.spot(q,-6.729,12.174,16.624,1.481,.647,12.851,0x668aff,2367,.438,29,.246);
  w.spot(q,4.534,12.611,25.649,-4.641,.422,20.819,0xfebd86,2031,.424,31,.202);
  w.spot(q,-6.592,11.923,33.499,1.272,.14,27.616,0xff6b49,1984,.408,29,.137);
  w.spot(q,6.623,12.437,41.453,-2.224,.117,36.276,0x8bdcff,2045,.441,39,.231);
  w.spot(q,-3.985,6.813,43.211,-.878,.286,42.629,0xffbea6,851,.493,19,.149);
  for(const j of pair) w.emitter(q,'steam',j*7.834,.61,j>0?22.615:30.278,0xe2aec9,1.17);
}

function departure(w:District) {
  const q=w.sections[12],a=new Street(w,q);
  for(const j of pair) {
    for(let n=0;n<3;n++) stack(w,q,j,4.833+n*7.794,8.293,((j>0?1:2)+n)%4,6-n,n+1);
    blade(w,q,j*5.391,6.669,j>0?6.441:11.184,j,j>0?7:6);
    main(w,q,j*7.813,4.891,.11,24.34,.181,j>0?oxide:steel);
    main(w,q,j*7.601,5.199,.11,24.36,.134,copper);
    a.post(j*6.041,21.171,j>0?1:0,-j*quarter);
    a.pole(j*4.921,26.449,1);
  }
  overhead(w,q,0,10.993,12.711,0,0);overhead(w,q,0,15.583,18.811,0,0);
  marquee(w,q,.062,8.313,10.746,0);
  coolers(w,q,1.044,15.807,18.815,0,3);
  bundle(w,q,[-7.051,10.242,7.234],[7.719,12.881,13.894],4.619,6,.068);
  bundle(w,q,[7.033,11.382,18.342],[-6.791,8.551,24.219],2.091,4,.082);
  a.cart(-5.332,3.918,1,.388);a.machine(-6.017,6.679,0,quarter);
  a.sacks(-5.298,9.431,4);a.barrel(-6.163,10.528,2,.883);
  a.bin(-5.831,13.203,0,quarter);a.covered(-5.931,17.188,0,-quarter);
  a.service(6.137,2.448,1,-quarter);a.covered(5.677,6.144,1,quarter);
  a.trunk(5.339,9.317,1,-.141);a.barrel(5.944,11.318,1,-.355);
  a.bench(6.029,14.291,0,-quarter);a.bin(5.947,17.819,0,-quarter);
  a.sacks(5.318,19.195,2);a.pole(-3.664,26.433);a.pole(3.667,26.427);
  w.spot(q,4.377,9.627,7.434,-1.147,.129,4.541,0x91d5ff,1876,.389,31,.164);
  w.spot(q,-5.946,8.632,16.624,2.131,.311,13.423,0xff884f,935,.433,23,.084);
  w.spot(q,3.892,7.213,22.872,-2.367,-.394,26.173,0x57dfff,1716,.422,24,.181);
}
export function saffron(w:District) {
  vestibule(w);streetFair(w);cutThrough(w);arcade(w);balcony(w);vaultedHall(w);departure(w);
}
