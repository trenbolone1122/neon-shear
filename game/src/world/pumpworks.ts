/**
 * Tide works: axial ventilation, precipitation pumps, cantilevers and
 * distribution galleries. The visible bearings use the same pivot as the
 * turning blades. Everything in here is shop-local, front along +Z.
 */
import { Press,Skin,type Point } from './fabricator';
import { Print } from '../lighting/letterpress';
import { amber,cyan,pink,white } from './blueprint';
import { aqua,black,bolt,bolts,coal,copper,display,enamel,fan,gantry,grate,handwheel,hatch,hot,iron,
  lamp,mustard,oxide,pair,pi,plaster,quarter,railRun,riser,rust,seam,sodium,steel,turn,union,
  wax,wireFence,zinc } from './hardware';

function rotorLeaf(b:Press,angle:number,flip:number) {
  const cuts=b.lod?6:24,n=b.lod?3:9;
  const point=(i:number,j:number,side:number):Point=>{
    const t=i/cuts,s=j/n;
    const r=1.116+t*4.562;
    const width=.169+.278*(1-t)**2+.068*Math.sin(t*pi);
    const a=angle+flip*(.233*t+.279*t*t+(s-.5)*width);
    const z=(s-.5)*(.489+.62*t)+.235*Math.sin(s*pi)*(.996-.43*t)+.032*side;
    return [r*Math.cos(a),r*Math.sin(a),z];
  };
  for (let i=0;i<cuts;i++) {
    b.coat(i===cuts-1?mustard:iron,Skin.Rust);
    for (let j=0;j<n;j++) {
      const a=point(i,j,1),c=point(i+1,j,1),d=point(i+1,j+1,1),e=point(i,j+1,1);
      const f=point(i,j,-1),g=point(i+1,j,-1),h=point(i+1,j+1,-1),k=point(i,j+1,-1);
      if (flip>0) {b.quad(a,c,d,e);b.quad(f,k,h,g);}
      else {b.quad(a,e,d,c);b.quad(f,g,h,k);}
      if (j===0) b.quad(a,f,g,c);
      if (j===n-1) b.quad(e,d,h,k);
      if (i===cuts-1) b.quad(c,g,h,d);
    }
    if (!b.lod) b.coat(steel).link(point(i,n,0),point(i+1,n,0),.055,.055,12);
  }
  for (let i=0;i<4;i++) {
    const p=point(1,i*2+1,1);
    if (!b.lod) bolt(b,p[0],p[1],p[2],.042);
  }
}
export function turbine(b:Press,k:number) {
  for (let i=0;i<8;i++) rotorLeaf(b,i*turn/8,k%2?-1:1);
  b.local(0,0,0,0,()=>{
    b.coat(enamel,Skin.Rust).lathe(0,0,0,[[0,-.56],[.971,-.56],[1.162,-.411],[1.292,-.292],[1.292,.35],
      [1.219,.41],[1.049,.562],[.962,.698],[.621,.743],[.421,.839],[0,.839]],68);
    b.coat(coal).ring(0,.522,0,.978,1.229,.088,68);
    b.light(0xd0efff,2.17).ring(0,.585,0,1.03,1.062,.061,68);
    b.coat(black).drum(0,.867,0,.618,.15,56,.037);
    b.coat(steel).drum(0,.953,0,.317,.053,28,.016);
  },quarter);
  for (let j=0;j<16;j++) {
    const a=j*pi/8;
    bolt(b,.816*Math.cos(a),.816*Math.sin(a),.754,.056);
  }
}

/** Four-quadrant volute with vent shutters, motor control boxes and a
 * high-luminance rear diffuser. Light penetrates between moving leaves. */
export function intake(b:Press,k:number) {
  const cold=k===1?0x2ff8ff:0xddecff;
  const trim=k===1?0x28ccdb:0xb0bdd2;
  b.coat(iron,Skin.Rust).box(0,1.36,-2.81,23.92,16.31,1.533,.113);
  b.local(0,0,0,0,()=>{
    b.coat(cold,Skin.Glass,k===1?1.469:2.485).drum(0,-1.644,0,5.97,.538,128,.129);
    b.coat(0x527289,Skin.Rust).lathe(0,0,0,[[5.657,-1.816],[6.792,-1.816],[6.766,-.128],
      [6.467,.17],[6.446,.681],[6.292,.77],[5.928,.77],[5.816,.677],[5.747,.217],[5.774,-1.816]],132);
    b.coat(steel).ring(0,.762,0,6.107,6.283,.087,144);
    b.coat(iron).ring(0,.719,0,5.898,6.031,.16,144);
    b.light(cold,3.765).ring(0,-.141,0,5.702,5.762,.25,128);
    b.coat(coal,Skin.Rubber).ring(0,.718,0,6.317,6.404,.166,128);
    b.coat(zinc,Skin.Rust).ring(0,.961,0,1.318,1.375,.086,80);
    for (const r of [1.419,3.807,5.016]) b.coat(iron).ring(0,1.022,0,r-.024,r+.024,.062,96);
  },quarter);
  for (let i=0;i<64;i++) {
    const a=i*pi/32,c=Math.cos(a),s=Math.sin(a);
    b.local(0,0,0,0,()=>{
      if (i%4===0) {
        b.coat(enamel).box(6.39,0,.432,.546,.491,.631,.047);
        b.coat(iron).box(6.483,0,.756,.369,.593,.237,.027);
        b.light(i%16===0?hot:trim,2.416).box(6.385,0,.893,.319,.085,.057,.015);
        b.coat(iron).box(3.524,0,1.077,4.627,.056,.066,.009);
      } else {
        b.coat(steel).box(6.477,0,.416,.433,.091,.551,.014);
      }
      if (b.lod) return;
      b.coat(steel).box(6.938,0,-.736,1.525,.111,2.035,.026);
    },0,a);
    bolt(b,c*6.192,s*6.192,.819,.048);
  }
  for (const sign of pair) {
    const x=sign*9.464;
    b.coat(iron,Skin.Panel).box(x,1.227,-.891,5.117,15.988,3.149,.097);
    b.coat(seam).box(x,.811,.982,4.942,14.92,.641,.064);
    for (let i=0;i<4;i++) {
      const y=-5.571+i*3.622;
      b.coat(steel,Skin.Panel).box(x,y,1.388,4.823,3.537,.264,.067);
      hatch(b,x+.21*sign,y,1.547,3.49,2.881,k?rust:iron,i===1?Print.Vent:-1,i%3!==1);
      if (!b.lod) {
        bolts(b,x,y,1.539,2.318,1.598,.045);
        b.coat(coal).box(x,y-1.56,1.531,4.741,.19,.361,.028);
      }
    }
    riser(b,x+sign*2.037,-6.769,1.944,15.016,.324,oxide,3.689);
    riser(b,x-sign*2.11,-6.8,1.873,15.284,.261,steel,3.56);
    for (let j=0;j<5;j++) {
      const dx=sign*(.886+j*.362);
      b.coat(j%2?steel:iron,Skin.Rust).conduit([[x,6.158+j*.319,1.411],[x,6.158+j*.319,3.132],
        [x+dx,6.158+j*.319,3.132],[x+dx,4.98,3.132],[x+dx,4.98,1.27]],.117,.426,16,7);
    }
    b.coat(0xbed2d8,Skin.Decal,.038,Print.Twelve).panel(x,-2.281,1.669,2.436,1.617);
    for (let i=0;i<7;i++) lamp(b,x-sign*2.139,-5.88+i*2.137,2.262,.934,i%2?cold:hot,4.18);
  }
  for (const y of [-6.659,7.084]) {
    b.coat(iron,Skin.Rust).box(0,y,-.029,23.425,.649,4.618,.097);
    gantry(b,0,y,.82,23.84,.973,3.21,iron,1.467);
    for (let i=0;i<13;i++) {
      const x=-11.039+i*1.854;
      b.coat(steel,Skin.Rust).box(x,y,2.535,1.808,.849,.142,.052);
      b.coat(coal,Skin.Rubber).box(x,y,2.614,1.41,.381,.103,.031);
      if (i%2) b.light(y<0?0x9accff:hot,6.11).box(x,y,2.692,.894,.073,.048,.011);
      bolts(b,x,y,2.618,.793,.292,.041);
    }
    if (y>0) railRun(b,0,y+.408,2.198,23.34,iron);
  }
  for (let j=0;j<3;j++) {
    const y=8.71+.912*j;
    b.coat(j%2?oxide:enamel,Skin.Rust).link([-12.66,y,0],[12.41,y,0],.816,.816,32);
    for (let i=0;i<6;i++) b.local(-11+i*4.28,y,0,0,()=>union(b,0,0,0,.414),0,quarter);
  }
}

/** A deep walk-through maintenance gallery. Mesh panels are wire pairs:
 * the cold sky and the moving plant remain legible through the span. */
export function gallery(b:Press,k:number) {
  const w=[15.38,20.789,29.73,25.747][k],half=w/2;
  const warm=k%2!==0;
  const tone=warm?0xeca459:0x83bad9;
  const slats=Math.ceil(w/2.392),span=w/slats;
  gantry(b,0,-.414,0,w,.763,1.978,iron,1.341);
  b.coat(iron,Skin.Rust).box(0,-.052,0,w,.216,2.245,.046);
  for (const sign of pair) {
    railRun(b,0,.041,sign*1.01,w-.114,sign===1?rust:iron,1.115);
    for (const i of [-1,0,1]) {
      const y=-.725+.216*i;
      b.coat(i===0?copper:iron,Skin.Rust).link([-half,y,.673*sign],[half,y,.673*sign],i===0?.156:.136,.16,18);
    }
    b.coat(steel).box(0,2.463,sign*1.033,w,.131,.242,.023);
    b.coat(iron).box(0,2.401,sign*1.112,w,.289,.136,.027);
  }
  for (let i=0;i<slats;i++) {
    const x=-half+(i+.5)*span;
    if (i%5!==3 || !warm) wireFence(b,x,1.266,1.087,span-.059,2.346,.164);
    else {
      hatch(b,x,1.23,1.102,span-.056,2.104,iron,Print.Vent,true);
      b.coat(steel).box(x,1.254,1.038,span,2.385,.137,.028);
    }
    b.coat(i%4===0?rust:steel,Skin.Rust).box(x,-.251,1.087,span-.056,.559,.168,.041);
    b.coat(iron).box(x,2.459,0,.119,.13,2.331,.022);
    if (i%2===0) {
      lamp(b,x,-.728,1.211,1.376,tone,5.271,true);
      b.coat(black).box(x,-.218,1.193,1.156,.226,.075,.021);
      b.light(warm?sodium:hot,4.7).box(x,-.21,1.231,1.011,.066,.038,.011);
    } else {
      b.coat(wax,Skin.Decal,.03,Print.Barcode).panel(x,-.21,1.185,1.243,.328);
    }
    if (b.lod) continue;
    bolts(b,x,-.247,1.178,span*.458,.168,.027);
    for (let j=0;j<3;j++) {
      b.coat(coal,Skin.Rubber).cable([x-span/2,-.623,-.254+j*.071],[x+span/2,-.622,-.454],
        .149+.11*j+.147*Math.cos(i*.53),.018,17,9);
    }
  }
  for (const sign of pair) {
    const x=sign*(half-.611);
    b.coat(iron,Skin.Rust).box(x,.719,0,.642,3.48,2.17,.046);
    b.coat(enamel).box(x,.914,1.201,.711,3.147,.254,.034);
    bolts(b,x,.914,1.328,.238,1.457,.038);
    b.coat(mustard,Skin.Caution).box(x,.241,1.356,.757,.918,.067,.014);
  }
}

/** Raised transfer booth. A clocked corner and a roof that edges out to
 * different depths break the straight line of the residential shopfronts. */
export function inspection(b:Press,k:number) {
  const color=k===0?0x313d45:0x444447;
  const tone=k===0?0x5bfcff:0xff6232;
  b.coat(color,Skin.Panel).box(0,1.952,0,5.264,3.934,2.916,.145);
  b.coat(iron,Skin.Rust).box(0,.19,0,5.383,.383,3.008,.055);
  b.coat(iron,Skin.Rust).box(0,3.763,.128,5.832,.339,3.399,.069);
  for (const s of pair) {
    b.local(s*2.59,0,0,s*quarter,()=>{
      b.coat(steel).box(0,1.754,.066,2.448,3.013,.186,.061);
      b.coat(iron).box(0,1.873,.178,2.36,2.89,.157,.051);
      b.coat(black).box(0,2.113,.272,2.133,1.747,.114,.033);
      b.coat(0x334c56,Skin.Room,.283,2+k).panel(0,2.12,.339,2.016,1.627);
      b.coat(steel).box(0,1.255,.371,2.276,.133,.415,.022);
      b.coat(iron).box(0,.786,.191,2.363,.342,.158,.028);
      b.coat(mustard,Skin.Decal,.01,Print.Dock).panel(-.218,.788,.279,1.13,.316);
      for (let j=0;j<6;j++) {
        b.coat(iron).box(-.91+j*.36,2.185,.373,.033,1.623,.093,.006);
        b.coat(steel).box(0,1.472+j*.254,.364,2.083,.037,.056,.005);
      }
      lamp(b,0,3.092,.303,1.716,tone,3.788,true);
      hatch(b,-.669,.715,.336,.819,.741,steel,Print.Danger);
      b.coat(zinc,Skin.Poster,.037,k?Print.Relay:Print.Customs).panel(.473,.72,.335,.601,.889);
    });
    b.coat(iron,Skin.Rust).box(s*2.435,1.897,1.46,.365,3.61,.551,.044);
    for (let i=0;i<4;i++) {
      b.coat(steel).box(s*2.453,.503+i*.879,1.483,.437,.157,.63,.032);
      bolts(b,s*2.452,.502+i*.879,1.803,.153,.056,.021);
    }
  }
  b.coat(black).box(-.593,1.751,1.518,2.865,3.328,.306,.065);
  for (let j=0;j<23;j++) {
    b.coat(j%6===1?0x556462:0x384248,Skin.Rust).box(-.598,.167+.13*j,1.728,2.794,.125,.149,.029);
  }
  b.coat(plaster,Skin.Decal,.031,Print.Triad).panel(-.61,1.689,1.816,2.005,1.392);
  b.coat(0xcd8834,Skin.Caution).box(-.597,.107,1.724,2.792,.204,.248,.023);
  hatch(b,1.553,1.487,1.486,.967,2.233,steel,Print.Grid);
  fan(b,1.547,2.959,1.524,.432,iron);
  riser(b,2.119,.007,1.821,3.641,.086,copper,1.17);
  handwheel(b,2.119,1.233,2.02,.19);
  display(b,-.572,3.256,1.832,2.712,.559,k===0?Print.Customs:Print.Freight,tone,2.391);
  b.coat(iron,Skin.Panel).box(0,4.772,.37,5.388,1.829,3.124,.116);
  for (let j=0;j<3;j++) {
    const x=-1.84+1.821*j;
    b.coat(steel,Skin.Rust).box(x,4.797,1.99,1.761,1.478,.296,.043);
    b.coat(seam).box(x,4.785,2.133,1.53,1.328,.082,.022);
    b.coat(iron).link([x-.759,4.216,2.194],[x+.725,5.447,2.194],.116,.103,0,.024);
    b.coat(iron).link([x-.759,5.419,2.18],[x+.747,4.191,2.18],.116,.103,0,.024);
    bolts(b,x,4.783,2.149,.801,.682,.026);
  }
  for (const s of pair) b.local(s*2.717,4.836,.35,s*quarter,()=>{
    fan(b,-.644,0,.071,.653,enamel);
    hatch(b,.777,0,.009,1.287,1.317,iron,Print.Grid,true);
    lamp(b,.133,.755,.186,2.303,tone,3.61,true);
  });
  b.coat(steel).box(0,5.687,.431,5.916,.217,3.742,.072);
  b.coat(black).box(0,5.799,.463,5.918,.09,3.623,.016);
  railRun(b,0,5.834,2.221,5.588,steel);
  for (const s of pair) b.local(s*2.803,5.844,.433,s*quarter,()=>railRun(b,0,0,0,3.537,steel));
  b.coat(steel,Skin.Panel).box(-.728,6.466,-.481,2.93,1.269,1.485,.093);
  hatch(b,-.627,6.527,.31,2.324,.964,enamel,-1,true);
  for (let j=0;j<3;j++) {
    b.coat(coal,Skin.Rubber).cable([-2.409,5.79,2.301],[1.865,5.71,2.356],.471+j*.168,.026,24,11);
  }
}

/** Physical back for the large harbour advertisement. The lobby below the
 * screen is a series of deep dark windows with a roof-level maintenance cage. */
export function newsstand(b:Press,k:number) {
  b.coat(iron,Skin.Rust).box(0,4.829,0,6.18,9.603,4.111,.145);
  b.coat(seam).box(0,.29,0,6.39,.581,4.282,.061);
  b.coat(steel).box(0,.599,0,6.438,.073,4.319,.019);
  for (const s of pair) {
    b.local(s*3.106,0,0,s*quarter,()=>{
      for (let i=0;i<4;i++) {
        const y=1.731+i*2.202;
        b.coat(iron,Skin.Rust).box(0,y,0,3.884,2.187,.217,.058);
        b.coat(steel).box(0,y+1.012,.083,3.94,.149,.371,.022);
        b.coat(black).box(.712,y,.17,1.943,1.633,.142,.043);
        b.coat(0x446e7c,Skin.Room,.776,i+3).panel(.704,y,.253,1.791,1.526);
        b.coat(iron).box(.734,y,.296,.075,1.619,.106,.012);
        b.coat(steel).box(.714,y-.833,.261,2.116,.159,.52,.022);
        hatch(b,-.795,y,.163,1.387,1.785,enamel,i===0?Print.Danger:Print.Serial,i%2===1);
      }
      riser(b,1.616,.013,.416,9.79,.15,oxide);
      riser(b,1.201,.013,.65,9.893,.214,steel);
      for (const i of [0,1,2]) {
        lamp(b,-.587,3.04+i*2.224,.236,1.918,i%2?sodium:aqua,2.051,true);
      }
    });
    const x=2.934*s;
    b.coat(iron).box(x,4.929,2.088,.382,9.189,.523,.063);
    for (let i=0;i<6;i++) b.coat(steel).box(x,1.367+i*1.48,2.176,.437,.172,.693,.027);
  }
  for (let i=0;i<3;i++) {
    const x=-1.846+i*1.83;
    b.coat(steel,Skin.Rust).box(x,2.421,2.103,1.678,3.111,.279,.046);
    b.coat(black).box(x,2.628,2.189,1.523,2.317,.25,.042);
    b.coat(0x668597,Skin.Room,.56,3+i).panel(x,2.623,2.328,1.411,2.186);
    b.coat(iron).box(x,2.593,2.374,.059,2.264,.091,.012);
    b.coat(iron).box(x,2.859,2.37,1.496,.063,.11,.012);
    b.coat(iron).box(x,1.433,2.407,1.623,.16,.69,.022);
    if (i===2) for (let j=0;j<10;j++) b.coat(enamel).box(x,3.624-j*.17,2.443,1.439,.091,.13,.021);
  }
  b.coat(iron,Skin.Panel).box(0,4.261,2.263,6.52,.278,1.49,.063);
  gantry(b,0,6.43,2.461,6.173,4.096,.792,iron,1.376);
  b.coat(enamel,Skin.Panel).box(0,9.617,0,6.739,.42,5.126,.052);
  railRun(b,0,9.836,2.37,6.392,steel);
  for (const s of pair) b.local(s*3.17,9.823,-.009,s*quarter,()=>railRun(b,0,0,0,4.576,steel));
  for (let i=0;i<3;i++) {
    const x=-2.213+1.77*i;
    b.coat(iron,Skin.Rust).drum(x,10.436,-.368,.626,1.441,40,.089);
    union(b,x,11.112,-.367,.621,false);
    b.coat(seam).drum(x,11.592,-.366,.488,.743,32,.034);
    b.light(hot,2.812).ring(x,11.973,-.376,.372,.471,.068,44);
  }
  const x=-2.473;
  b.coat(steel).drum(x,12.82,1.268,.119,6.222,28,.029);
  for (let j=0;j<8;j++) b.coat(iron).box(x-.59+j*.061,13.668+j*.219,1.311,2.323-j*.122,.043,.049,.012);
  b.light(hot,8.12).drum(x,16.011,1.264,.11,.214,20,.027);
}

export function anchor(b:Press,k:number) {
  const l=k===0?3.036:k===1?5.044:8.344;
  gantry(b,0,0,0,l,.669,.521,iron,.873);
  for (const s of pair) {
    const x=s*(l/2-.051);
    b.coat(iron,Skin.Rust).box(x,0,0,.214,1.246,.813,.031);
    b.coat(steel).box(x,0,.464,.181,1.273,.122,.029);
    bolts(b,x,0,.538,.053,.492,.021);
  }
  for (const a of pair) b.coat(black,Skin.Rubber).cable([-l/2,-.128,.014],[l/2,-.117,.037],.506+.139*a,.024,18,10);
}
