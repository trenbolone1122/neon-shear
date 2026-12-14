/**
 * Flux Foundry · hot metal train.
 *
 * One datum joins the rolled cradle of the crucible to the delivery
 * throat 12.183 m above it. Each ladle, stockade and nozzle is a real
 * object. Nothing is painted on a backdrop: the pour must pass correctly
 * behind a cage bar as the player moves, and silhouette through the
 * third and fourth floors of the production tower.
 *
 * The exposed metal is a tapered solid of revolution wound around a
 * slightly eccentric stream with long, hotter streaks. Fine scale comes
 * from the gravity-transported liquid normal already bound to the wet
 * surface shader. Shifting the domain along world height also works on
 * the reverse side of the stream, through the wet-floor camera. This
 * does not add a texture binding, material pass or a new light loop.
 */
import {at,type District,type Frame,type Placement,type Section} from './blueprint';
import {Press,Skin,type Point} from './fabricator';
import {Print} from '../lighting/letterpress';
import {black,bolt,bolts,coal,copper,display,enamel,fan,gantry,grate,handwheel,hatch,iron,lamp,
  mustard,oxide,pair,pi,quarter,railRun,riser,seam,steel,turn,union,wax,zinc} from './hardware';
import {locate,part,relative,setPiece} from './landing';
import {layConduit,tubeShell} from './suspension';

const slag=0x351f1c,firebrick=0x984423,clinker=0x472a23,leather=0x6b3924,oxblood=0x932820;
const redHeat=0xff3a0e,hot=0xff7917,whiteHeat=0xffdb84,lemon=0xffbd38;
const quenched=0x50839a,ice=0x71d9ff,hazard=0xe89b31,paint=0xba4826;
const mouth=12.183;
const surface=2.347;

/** Battered refractory bricks. Unlike an ordinary drum, this has a
 * deeply recessed collar, a bed with a burnt ring around the liquid
 * and two heavy trunnion castings projecting into the carriage. */
function vessel(b:Press) {
  b.coat(iron,Skin.Rust).lathe(0,0,0,[
    [0,.283],[1.154,.283],[1.279,.463],[1.488,1.87],[1.614,2.051],[1.662,2.177],
    [1.654,2.386],[1.571,2.466],[1.343,2.466],[1.311,2.181],[0,2.187]],96);
  b.coat(black,Skin.Carbon).ring(0,.674,0,1.193,1.43,.417,88);
  b.coat(steel,Skin.Serrated).ring(0,.823,0,1.226,1.51,.222,84);
  b.coat(copper,Skin.Rust).ring(0,1.737,0,1.312,1.579,.288,92);
  b.coat(black,Skin.Carbon).ring(0,1.737,0,1.534,1.613,.147,96);
  b.light(redHeat,1.384).ring(0,1.729,0,1.608,1.627,.052,96);
  b.coat(oxide,Skin.Rust).ring(0,2.264,0,1.529,1.738,.243,102);
  b.coat(slag,Skin.Rubber).ring(0,2.377,0,1.341,1.688,.097,96);
  b.coat(firebrick,Skin.Rust).ring(0,2.444,0,1.31,1.664,.073,103);
  b.coat(hot,Skin.Rust,.841).ring(0,2.426,0,1.227,1.34,.146,97);
  b.coat(oxblood,Skin.Runoff,.42).drum(0,2.26,0,1.34,.182,81);
  b.coat(hot,Skin.Runoff,2.471,53).drum(0,surface-.022,0,1.191,.081,91);
  b.light(whiteHeat,2.969).drum(0,surface+.027,0,.731,.041,93);
  b.light(redHeat,1.662).ring(0,surface+.057,0,.979,1.168,.018,89);
  for(let j=0;j<18;j++) {
    const a=(j+.5)*turn/18;
    b.local(0,0,0,a,()=>{
      b.coat(j%7?steel:hazard,Skin.Rust).box(0,2.258,1.712,.177,.36,.116,.021);
      b.coat(black,Skin.Rubber).box(0,2.284,1.772,.123,.241,.066,.019);
      b.coat(iron,Skin.Rust).link([0,.347,1.232],[0,2.072,1.574],.121,.166,0,.019);
      b.coat(oxide,Skin.Rust).box(0,1.736,1.608,.133,.244,.079,.012);
      if(j%3===1)b.light(redHeat,1.901).box(0,2.279,1.801,.061,.115,.032,.011);
      if(!b.lod) {
        bolt(b,0,1.732,1.659,.042);
        bolt(b,0,2.283,1.807,.034);
        b.coat(j%2?slag:firebrick,Skin.Rust,.083).box(0,2.466,1.447,.446,.083,.333,.027);
        const dist=1.119-.154*Math.sin(j*34.39);
        b.coat(j%2?clinker:slag,Skin.Runoff,.224).box(.067,surface+.06,dist,.133,.083,.204,.027);
        b.coat(j%2?hot:lemon,Skin.Runoff,1.986).box(.129,surface+.084,dist-.161,.033,.017,.168,.007);
      }
    });
  }
  for(const d of pair) {
    b.local(d*1.463,1.327,0,d*quarter,()=>{
      b.coat(iron,Skin.Rust).box(0,0,.053,.87,1.083,.534,.127);
      b.coat(steel,Skin.Alloy).drum(0,.41,.031,.348,.314,24,.044);
      b.local(0,0,.344,0,()=>{
        b.coat(steel,Skin.Rust).drum(0,0,0,.368,.834,42,.067);
        b.coat(black,Skin.Rubber).ring(0,.321,0,.169,.419,.159,47);
        b.coat(hazard,Skin.Rust).ring(0,.381,0,.271,.446,.118,46);
        b.light(hot,1.793).ring(0,.425,0,.212,.293,.053,49);
        b.coat(steel,Skin.Alloy).drum(0,.364,0,.207,.12,38,.03);
      },quarter);
      if(!b.lod)bolts(b,0,0,.286,.346,.437,.057);
    });
  }
}

/** Both sides are accessible. Springs, journal castings and couplers
 * stay dark against the spill while the service labels and warning
 * bands catch reflected light off the neighbouring deck. */
export function slagPan(b:Press,_k:number) {
  b.coat(black,Skin.Carbon).box(0,.179,0,4.137,.331,3.516,.046);
  b.coat(iron,Skin.Serrated).box(0,.334,0,4.258,.262,3.616,.033);
  b.coat(oxide,Skin.Rust).box(0,.383,0,3.754,.193,3.164,.042);
  for(const d of pair) {
    b.coat(black,Skin.Rubber).box(0,.279,d*1.791,4.021,.269,.101,.018);
    b.coat(mustard,Skin.Caution).panel(0,.337,d*1.826,3.993,.17,false);
    b.coat(iron,Skin.Rust).box(d*1.861,1.054,0,.548,1.361,1.621,.082);
    b.coat(paint,Skin.Panel).box(d*1.862,1.149,0,.504,.947,1.733,.069);
    b.coat(black,Skin.Slats).box(d*1.859,1.286,.866,.382,.544,.067,.023);
    b.light(hot,2.863).box(d*1.852,1.214,.912,.248,.067,.047,.021);
    for(const side of pair) {
      const x=1.843*d,z=side*1.381;
      b.coat(iron,Skin.Rust).link([x,1.404,.416*side],[x,.341,z],.263,.233,0,.037);
      b.coat(steel,Skin.Alloy).link([x+.133*d,1.384,.519*side],
        [x+.133*d,.357,z],.115,.117,18);
      b.coat(hazard,Skin.Rust).box(x,.444,z,.487,.336,.536,.043);
      b.coat(coal,Skin.Rubber).box(x,.501,z,.31,.346,.363,.036);
      b.coat(iron,Skin.Rust).drum(x,.663,z,.157,.165,20,.023);
      b.coat(zinc).ring(x,.721,z,.119,.177,.071,21);
      if(!b.lod) {
        bolt(b,x,.77,z,.074,true);
        b.coat(oxide,Skin.Rust).drum(x,.087,z,.174,.164,20,.021);
      }
    }
  }
  vessel(b);
  // Inspection tab and its folded edge are canted towards the
  // lane. Heat marks darken the rim rather than the illuminated pool.
  b.local(-.141,1.254,1.572,-.124,()=>{
    b.coat(iron,Skin.Rust).box(0,0,0,1.061,.586,.149,.041);
    b.coat(black,Skin.Rubber).box(0,0,.073,.934,.503,.062,.019);
    display(b,.016,.03,.126,.742,.332,Print.Danger,lemon,1.596);
    if(!b.lod)bolts(b,0,0,.088,.479,.219,.032);
  },-.117);
}

/** A rope-like core thickens towards the bottom as the jet breaks
 * into hot filaments. Each neighbouring dark streak belongs to the
 * outside of this actual curved line; no simulated screen refraction.
 * A shared master, made from deterministic fields, works even with
 * several simultaneous low and high pours visible through the lane. */
const pourH=mouth-surface;
// The vessel narrows the stream before the white standing wave at
// the molten pool. Keep a few angular defects in the pouring gate.
const halfWidth=(t:number)=>.497+.113*t+.187*Math.pow(1-t,13)+.032*Math.sin(t*39);
function tongue(t:number,angle:number,drift:number):Point {
  const phase=Math.sin(t*12.841)*.173;
  const r=halfWidth(t)+drift+.024*Math.sin(12*t+3*angle);
  return [Math.sin(phase+angle)*r+.036*Math.sin(11*t),
    surface+pourH*t,Math.cos(phase+angle)*r+.024*Math.cos(21*t)];
}
export function hotPour(b:Press,_k:number) {
  const n=b.lod?17:39,m=b.lod?14:32;
  for(let j=0;j<m;j++) {
    const a=j*turn/m,z=(j+1)*turn/m;
    const c=j%6===2?redHeat:j%4===1?0xffb23f:j%3===1?0xff8f18:hot;
    for(let i=0;i<n;i++) {
      const u=i/n,v=(i+1)/n;
      const flow=Math.sin((u+.149)*23+j*.861)*.256;
      b.coat(c,Skin.Runoff,2.171+flow,53).quad(tongue(u,a,0),tongue(u,z,0),tongue(v,z,0),tongue(v,a,0));
    }
  }
  for(let j=0;j<14;j++) {
    const a=j*turn/14;
    const bright=j%3===1||j%4===1;
    const hotSpot=j===1||j===9;
    const k=j%5;
    const pts:Point[]=[];
    for(let i=0;i<=n;i++) {
      const u=i/n,f=Math.sin(u*19.18+j*32.39),g=Math.sin(66.317*u-j*2.22);
      const t=a+f*.182;
      pts.push(tongue(u,t,.018*g+.021*Math.sin(j*31.41+u*7.127)));
    }
    if(bright)b.coat(hotSpot?whiteHeat:lemon,Skin.Runoff,hotSpot?2.971:2.379,53);
    else b.coat(k===2?oxblood:clinker,Skin.Runoff,k===2?.497:.246);
    b.tube(pts,bright?.038:k===2?.033:.023,b.lod?6:11);
    if(b.lod)continue;
    // Dark droplets cooling over the outer face. Interrupted
    // shoulders intentionally leave gaps between these surfaces.
    for(let i=0;i<13;i++) {
      const u=(i+.37+.28*Math.cos(i*7.113+j*4.216))/13;
      const t=a+.156*Math.cos(u*21+j*2.311);
      const d=.019+.011*Math.sin(j*8.531+i*4.112);
      const length=.0041+.017*Math.abs(Math.sin(i*4.119+j*21.824));
      const [x,y,z]=tongue(u,t,d+.046);
      const [x2,y2,z2]=tongue(u+length,t+.026,d+.047);
      const c=i%5===1||j%3===2;
      b.coat(c?whiteHeat:firebrick,Skin.Runoff,c?2.463:.921,53)
        .link([x,y,z],[x2,y2,z2],d*1.97,d*1.97,7);
    }
  }
  b.coat(lemon,Skin.Runoff,1.894,53).lathe(0,surface,0,
    [[.019,-.031],[1.123,-.031],[.947,.081],[.822,.146],[.779,.211],[.534,.473]],72);
  for(let i=0;i<37;i++) {
    const a=turn*i/37;
    b.local(0,surface+.081,0,a,()=>{
      const right=i%2===0;
      const r=.971+.229*Math.sin(i*32.61);
      const y=.092+.716*Math.pow(Math.sin(i*17.18),2);
      b.coat(right?hot:lemon,Skin.Runoff,right?3.179:2.821,53)
        .link([0,0,.571],[.053,y,r],.073,.056,9);
      if(!b.lod) {
        b.coat(right?lemon:hot,Skin.Runoff,2.163,53).drum(.053,y+.026,r,.043,.073,11,.019);
        if(i%3!==1)b.coat(redHeat,Skin.Runoff,1.913,53)
          .link([.051,y*.832,r*.918],[.026,y*.59,r+.118],.033,.039,7);
      }
    });
  }
}

/** The nozzle projects from beneath a suspended tundish. Spaced
 * insulating rings, caged stems and individually valved hot runners
 * are in physical contact with the fluted rear of the housing. */
export function spout(b:Press,_k:number) {
  b.coat(slag,Skin.Rust).lathe(0,0,0,[
    [.611,-.029],[.723,-.029],[.749,.062],[.816,.719],[1.093,1.321],
    [1.322,1.649],[1.327,2.233],[.619,2.233],[.611,-.029]],87);
  b.coat(black,Skin.Carbon).ring(0,.167,0,.513,.731,.121,64);
  b.coat(firebrick,Skin.Rust).ring(0,.446,0,.596,.842,.294,72);
  b.light(hot,2.721).ring(0,.013,0,.594,.733,.079,79);
  b.light(whiteHeat,1.793).ring(0,.337,0,.774,.863,.047,85);
  b.coat(steel,Skin.Rust).ring(0,.744,0,.752,1.029,.227,74);
  b.coat(black,Skin.Rubber).ring(0,.877,0,.811,1.077,.144,78);
  b.coat(copper,Skin.Rust).ring(0,1.182,0,.844,1.198,.231,81);
  b.coat(oxide,Skin.Rust).ring(0,1.636,0,.921,1.451,.264,82);
  b.light(redHeat,2.189).ring(0,1.441,0,1.18,1.32,.113,84);
  b.coat(iron,Skin.Rust).ring(0,2.068,0,1.204,1.562,.48,77);
  for(let j=0;j<12;j++) {
    const a=j*turn/12;
    b.local(0,0,0,a,()=>{
      b.coat(j%2?paint:iron,Skin.Rust).link([0,.711,.989],[0,2.019,1.57],.146,.233,0,.032);
      b.coat(steel,Skin.Alloy).link([0,.621,.938],[0,1.936,1.598],.083,.083,12);
      b.coat(black,Skin.Carbon).box(0,1.907,1.589,.257,.412,.209,.033);
      b.light(hot,2.074).box(0,1.947,1.692,.083,.214,.044,.009);
      if(!b.lod)bolt(b,0,1.819,1.703,.056);
    });
  }
  b.coat(iron,Skin.Panel).box(0,2.711,0,3.911,1.071,3.649,.151);
  b.coat(black,Skin.Slats).box(0,2.699,0,3.927,.628,3.687,.091);
  b.coat(hazard,Skin.Caution).panel(0,2.966,1.863,3.561,.212,false);
  for(const d of pair) {
    b.coat(steel,Skin.Rust).box(d*1.657,2.732,0,.561,1.481,3.834,.074);
    b.coat(oxide,Skin.Rust).box(d*1.659,2.729,1.941,.394,1.241,.141,.024);
    b.light(hot,1.967).box(d*1.661,2.54,2.014,.139,.522,.037,.012);
    if(!b.lod)bolt(b,d*1.66,3.164,2.038,.079);
  }
  display(b,0,2.646,1.884,1.492,.467,Print.Service,whiteHeat,1.634);
}

/** The casting is a clipped four-sided cone rather than a cylinder.
 * The same ordered run of transverse corners makes the visual pressing
 * and the closed collider. Each course can grow independently of the
 * one below, giving a pinched waist, rolled band and slate cap. */
const profiles=[
  [0,1.41,1.649,.407],
  [.636,2.419,2.039,.488],
  [2.514,4.694,2.816,.648],
  [5.627,6.013,2.913,.718],
  [7.779,6.094,2.929,.724],
  [8.363,5.509,2.569,.672],
] as const;
const refractory=profiles.map(([y,x,z,r]):Point[]=>[
  [-x+r,y,z],[x-r,y,z],[x,y,z-r],[x,y,-z+r],[x-r,y,-z],[-x+r,y,-z],[-x,y,-z+r],[-x,y,z-r],
]);
function crucibleWall(b:Press) {
  for(let j=0;j<refractory.length-1;j++) {
    const a=refractory[j],c=refractory[j+1];
    for(let k=0;k<8;k++) {
      const z=(k+1)%8;
      b.coat(k%2?oxide:j===1?slag:j===2?firebrick:iron,Skin.Rust).quad(a[k],a[z],c[z],c[k]);
    }
  }
  const last=refractory.at(-1)!,first=refractory[0];
  for(let i=1;i<7;i++) {
    b.coat(iron,Skin.Serrated).tri(last[0],last[i],last[i+1]);
    b.coat(clinker,Skin.Rust).tri(first[0],first[i+1],first[i]);
  }
}
function firedShell(f:Frame) {
  const positions=new Float32Array(24*refractory.length);
  const indices=new Uint32Array((refractory.length-1)*48+36);
  let i=0,n=0;
  for(let j=0;j<refractory.length;j++) {
    for(let k=0;k<8;k++) {
      const [x,y,z]=refractory[j][k],p=at(f,x,y,-z);
      positions[i++]=p.x;positions[i++]=p.y;positions[i++]=p.z;
      if(!j)continue;
      const a=(j-1)*8+k,b=(j-1)*8+(k+1)%8;
      indices[n++]=a;indices[n++]=b;indices[n++]=b+8;
      indices[n++]=a;indices[n++]=b+8;indices[n++]=a+8;
    }
  }
  const top=(refractory.length-1)*8;
  for(let i=1;i<7;i++) {
    indices[n++]=top;indices[n++]=i+top;indices[n++]=i+top+1;
    indices[n++]=0;indices[n++]=i+1;indices[n++]=i;
  }
  return {positions,indices,topCount:0};
}

/** Five courses on each side of the big tilt furnace. The vents
 * narrow towards the bottom. Radiance comes from behind thick ribs,
 * with a ragged hot edge formed by the individual refractory tiles.
 * No smooth neon oval is painted into the recess. */
function furnaceFace(b:Press,front:boolean) {
  for(let j=0;j<6;j++) {
    const y=2.838+j*.491,w=3.842+j*.213;
    b.coat(iron,Skin.Rust).box(0,y,2.938,w*2.197,.443,.36,.067);
    b.coat(black,Skin.Rubber).box(0,y,3.128,w*2.019,.413,.137,.031);
    b.coat(firebrick,Skin.Rust,.223).box(0,y,3.187,w*2,.294,.087,.013);
    b.light(j%3===1?lemon:hot,front?3.697:1.38).box(0,y,3.219,w*1.958,.267,.071,.011);
    b.light(j===4?whiteHeat:lemon,front?4.173:1.649).box(0,y-.019,3.256,w*1.793,.087,.036,.013);
    b.coat(steel,Skin.Rust).box(0,y-.198,3.251,w*2.032,.072,.211,.017);
    for(const d of pair) {
      b.coat(clinker,Skin.Rust).box(d*w*.977,y,3.252,.163,.269,.138,.012);
      b.coat(hazard,Skin.Caution).panel(d*w*.982,y-.017,3.324,.126,.213,false);
      if(b.lod)continue;
      const n=Math.ceil(w/.279);
      for(let i=0;i<n;i++) {
        const x=d*w*(i+.5)/n;
        const h=.026+.088*Math.pow(Math.sin(i*4.026+j*1.637),3)+.08;
        b.coat(i%5===2?firebrick:slag,Skin.Rust,.164)
          .box(x,y+.126,3.293,w/n-.016,h,.064);
        if(i%3===1)b.light(redHeat,.861)
          .box(x-.034,y-.134,3.304,w/n-.079,.032,.027);
      }
    }
  }
  // These members retain the vent, not a series of floating
  // graphic strokes. Their returning ends bolt into the cast collar.
  for(const d of pair) {
    for(let i=0;i<3;i++) {
      const x=d*(.596+1.288*i);
      b.coat(steel,Skin.Rust).link([x*.586,2.369,3.338],[x*1.363,5.626,3.341],.209,.294,0,.027);
      b.coat(black,Skin.Rubber).link([x*.586,2.379,3.469],[x*1.363,5.619,3.473],.099,.073,0,.017);
      b.coat(oxide,Skin.Rust).box(x*1.362,5.413,3.407,.339,.421,.224,.043);
      if(!b.lod)bolt(b,x*1.362,5.474,3.531,.079);
    }
    const p=d*5.344;
    b.coat(paint,Skin.Rust).link([d*4.264,2.296,2.679],[p,5.843,2.908],.429,.659,0,.058);
    b.coat(steel,Skin.Rust).link([d*4.159,2.296,2.92],[p-.114*d,5.843,3.139],.157,.157,13);
    b.coat(iron,Skin.Panel).box(d*4.312,6.72,2.917,2.131,2.376,1.047,.146);
    b.coat(oxblood,Skin.Rust).box(d*4.312,6.696,3.407,1.946,2.127,.273,.051);
    b.coat(black,Skin.Slats).box(d*4.323,6.783,3.56,1.603,1.489,.197,.047);
    for(let i=-3;i<=3;i++) {
      const y=6.812+i*.171;
      b.coat(steel,Skin.Rust).box(d*4.336,y,3.664,1.48,.069,.103,.016);
      if(i%2===0)b.light(front?redHeat:ice,1.673).box(d*4.371,y-.078,3.662,1.077,.062,.061,.011);
    }
    hatch(b,d*2.317,6.927,2.934,1.431,1.413,enamel,front?Print.Danger:Print.Grid);
    b.coat(mustard,Skin.Caution).panel(d*2.227,6.028,3.043,1.744,.29,false);
    b.coat(slag,Skin.Streak,0,16+d).panel(d*2.248,6.388,3.162,1.743,1.483);
    for(const a of pair) {
      b.coat(black,Skin.Rubber).box(d*4.319+a*.794,6.687,3.683,.141,1.984,.099,.023);
      b.coat(copper,Skin.Rust).link([d*4.319+a*.791,5.844,3.724],
        [d*4.319+a*.791,7.536,3.724],.078,.078,11);
    }
  }
  b.coat(iron,Skin.Rust).box(0,6.784,3.113,2.784,1.994,.552,.136);
  b.coat(black,Skin.Carbon).box(0,6.796,3.322,2.475,1.786,.384,.104);
  display(b,0,6.901,3.518,2.247,1.112,front?Print.Impeller:Print.Freight,front?hot:ice,2.464);
  b.coat(hazard,Skin.Caution).panel(0,6.172,3.589,1.779,.103,false);
  b.coat(steel,Skin.Rust).box(0,5.562,3.155,10.976,.293,.613,.071);
  b.coat(iron,Skin.Serrated).box(0,2.419,2.931,8.331,.346,.783,.069);
  for(const d of pair) {
    b.light(redHeat,1.944).box(2.283*d,2.511,3.346,3.426,.069,.044,.009);
    b.coat(mustard,Skin.Caution).panel(d*4.344,5.572,3.477,1.411,.176,false);
    b.coat(steel,Skin.Rust).link([d*1.487,.327,1.913],[d*3.787,2.383,2.929],.249,.329,0,.047);
    b.coat(iron,Skin.Rust).link([d*.361,.213,1.863],[d*.793,2.264,2.983],.286,.301,0,.043);
    b.light(hot,1.675).link([d*.292,.253,1.987],[d*.733,2.198,3.127],.077,.077,12);
    if(!b.lod)b.coat(black,Skin.Rubber).cable([d*1.641,2.291,3.128],[d*3.741,2.166,3.312],.723,.076,23,11);
  }
}

export function tundish(b:Press,_k:number) {
  crucibleWall(b);
  b.coat(iron,Skin.Rust).box(0,7.967,0,12.323,.371,6.197,.119);
  b.coat(black,Skin.Rubber).box(0,8.162,0,11.817,.132,6.044,.063);
  b.coat(steel,Skin.Serrated).box(0,8.388,0,11.843,.331,6.044,.092);
  b.coat(iron,Skin.Rust).box(0,.133,0,3.347,.37,3.896,.083);
  b.coat(coal,Skin.Carbon).box(0,.012,0,3.103,.313,3.693,.034);
  for(const d of pair) {
    b.local(0,0,0,d<0?pi:0,()=>furnaceFace(b,d>0));
    b.local(0,0,0,d*quarter,()=>{
      b.coat(iron,Skin.Rust).box(0,6.472,6.117,3.716,2.641,.677,.074);
      b.coat(steel,Skin.Rust).box(0,6.316,6.424,3.283,2.424,.352,.049);
      b.coat(black,Skin.Carbon).box(0,6.441,6.606,3.029,2.123,.144,.031);
      fan(b,0,6.414,6.783,.912,iron);
      for(const s of pair) {
        b.coat(paint,Skin.Rust).box(1.227*s,6.417,6.711,.376,1.973,.161,.033);
        b.light(hot,1.833).box(s*1.211,6.328,6.792,.122,1.391,.061,.014);
        b.coat(oxide,Skin.Rust).link([s*1.732,1.468,3.456],
          [s*1.893,5.773,6.037],.332,.332,20);
        b.coat(iron,Skin.Rust).link([s*1.446,1.429,3.413],
          [s*1.639,5.721,6.127],.141,.141,13);
      }
    });
  }
}

/** Exhaust train. A red throat recessed behind raised pipe staves
 * glows through the split metal stack, even when seen against the
 * white cloud at the very top. Its bore is closed below the louvres. */
export function retort(b:Press,_k:number) {
  b.coat(iron,Skin.Rust).lathe(0,0,0,[
    [0,0],[1.667,0],[1.847,.257],[1.847,.438],[1.582,.734],
    [1.582,2.307],[1.252,2.714],[1.001,3.516],[1.001,8.359],
    [1.131,8.773],[1.183,10.227],[1.039,10.497],[.842,10.497],
    [.81,9.714],[0,9.611]],80);
  b.coat(hazard,Skin.Rust).ring(0,.484,0,1.437,1.893,.191,80);
  b.coat(coal,Skin.Carbon).ring(0,1.481,0,1.469,1.694,1.473,80);
  b.coat(oxide,Skin.Rust).ring(0,2.129,0,1.466,1.739,.313,81);
  b.coat(steel,Skin.Rust).ring(0,3.374,0,.997,1.281,.324,69);
  b.coat(black,Skin.Slats).ring(0,5.774,0,.983,1.043,4.498,72);
  for(const y of [3.711,6.013,8.217]) {
    b.coat(copper,Skin.Rust).ring(0,y,0,.962,1.193,.292,63);
    b.coat(black,Skin.Rubber).ring(0,y,0,1.144,1.243,.173,63);
    b.light(redHeat,1.546).ring(0,y-.03,0,1.183,1.256,.063,77);
  }
  b.coat(slag,Skin.Rust).ring(0,9.539,0,.987,1.201,1.922,69);
  b.coat(steel,Skin.Rust).ring(0,9.881,0,1.139,1.372,.161,76);
  b.coat(iron,Skin.Rust).ring(0,10.366,0,1.053,1.341,.167,76);
  b.light(hot,1.927).ring(0,10.143,0,1.136,1.247,.254,75);
  b.coat(slag,Skin.Rubber).drum(0,9.713,0,1.041,.176,70,.023);
  b.light(redHeat,1.283).drum(0,9.883,0,.864,.123,73,.024);
  for(let i=0;i<10;i++) {
    b.local(0,0,0,turn*i/10,()=>{
      b.coat(black,Skin.Carbon).box(0,1.524,1.699,.529,1.516,.167,.036);
      b.coat(oxide,Skin.Rust).link([0,1.989,1.739],[0,3.464,1.184],.227,.164,0,.029);
      b.coat(iron,Skin.Rust).box(0,5.831,1.089,.347,4.549,.209,.036);
      b.coat(black,Skin.Rubber).box(0,5.845,1.197,.156,4.176,.089,.023);
      b.coat(steel,Skin.Alloy).box(0,5.851,1.241,.066,3.982,.06,.011);
      b.coat(oxide,Skin.Rust).box(0,9.461,1.24,.246,2.12,.161,.037);
      if(i%2===1) {
        b.light(hot,1.816).box(0,1.529,1.786,.146,.946,.066,.014);
        b.coat(iron,Skin.Rust).box(0,9.424,1.332,.411,1.921,.167,.037);
        b.light(whiteHeat,2.511).box(0,9.361,1.419,.136,1.528,.067,.016);
      } else {
        b.coat(steel,Skin.Panel).box(0,1.537,1.793,.241,1.225,.094,.027);
        b.coat(hazard,Skin.Caution).panel(0,1.511,1.844,.196,.793,false);
      }
      if(!b.lod) {
        for(const y of [3.727,5.554,6.384,8.23])bolt(b,0,y,1.283,.076);
        b.coat(zinc,Skin.Alloy).link([.146,4.164,1.117],[.146,7.997,1.117],.044,.044,11);
      }
    });
  }
}

/** Rolled guides protect the ends of the carriage. The open front
 * leaves the spout visible; only the service side receives a ladder,
 * a crown and valves. The large empty rectangle is a real opening. */
export function spillFrame(b:Press,_k:number) {
  for(const d of pair) {
    const x=d*2.239;
    for(const j of pair) {
      const z=j*1.521;
      b.coat(iron,Skin.Rust).box(x,7.372,z,.318,14.74,.336,.036);
      b.coat(black,Skin.Carbon).box(x,7.374,z+.138,.209,14.451,.16,.036);
      b.coat(oxide,Skin.Rust).box(x,7.477,z+.224,.14,14.306,.097,.019);
      b.coat(steel,Skin.Alloy).box(x-d*.137,7.484,z+.141,.083,14.285,.073,.019);
      // Fire side only. A sliver of radiation baked into the curved
      // lip survives the hand-over to the travelling workshop lights.
      // The viewer-facing plane and the heel remain dark bare steel.
      for(let i=0;i<5;i++) {
        const y=1.792+2.438*i,c=i===0||i===4?redHeat:hot;
        b.coat(c,Skin.Rust,i===0?.279:i===4?.456:.709)
          .box(x-d*.174,y+.731,z-.053,.031,2.429,.184,.011);
        b.coat(c,Skin.Alloy,i===0?.511:i===4?.733:1.144)
          .box(x-d*.183,y+.729,z-.134,.027,2.387,.023,.007);
      }
      b.coat(iron,Skin.Rust).box(x,.558,z,.637,1.094,.711,.067);
      b.coat(paint,Skin.Panel).box(x,.623,z+.294,.471,.863,.238,.037);
      b.coat(hazard,Skin.Caution).panel(x,.733,z+.419,.381,.379,false);
      b.coat(oxide,Skin.Rust).box(x,14.351,z,.547,.693,.726,.051);
      for(let i=0;i<5;i++) {
        const y=1.751+i*2.944;
        b.coat(black,Skin.Rubber).box(x,y,z,.579,.393,.591,.033);
        b.coat(steel,Skin.Rust).box(x,y+.051,z,.603,.234,.632,.021);
        b.coat(hazard,Skin.Panel).box(x,y-.072,z+.337,.391,.133,.057,.019);
        if(i===1||i===3)b.light(ice,2.193).box(x,y+.059,z+.311,.379,.047,.067,.011);
        if(!b.lod)bolt(b,x,y-.043,z+.389,.054);
      }
    }
    for(let i=0;i<4;i++) {
      const y=1.769+i*2.947;
      const q=i%2?-1:1;
      b.coat(steel,Skin.Rust).link([x,y,-1.429*q],[x,y+2.967,1.429*q],.178,.141,0,.026);
      b.coat(slag,Skin.Rust).link([x,y+.062,1.547],[x,y+.062,-1.547],.169,.194,0,.032);
      b.coat(oxide,Skin.Rust).link([x+d*.149,y,-1.556*q],[x+d*.149,y+2.967,1.556*q],.094,.094,12);
      if(i%2===1) {
        b.coat(hazard,Skin.Rust).box(x,y+.39,1.526,.491,.733,.391,.037);
        b.coat(coal,Skin.Slats).box(x,y+.39,1.711,.326,.521,.132,.017);
        b.light(redHeat,1.724).box(x,y+.342,1.772,.163,.271,.061,.013);
      }
    }
    b.coat(copper,Skin.Rust).link([x,1.387,-1.811],[x,13.611,-1.811],.174,.174,13);
    b.coat(oxide,Skin.Rust).link([x,11.828,1.416],[d*1.337,14.519,1.543],.293,.307,0,.031);
  }
  b.coat(iron,Skin.Rust).box(0,14.558,0,4.994,.531,3.851,.071);
  b.coat(hazard,Skin.Caution).panel(0,14.617,1.933,4.573,.221,false);
  for(const d of pair)lamp(b,d*1.139,14.344,1.931,1.221,lemon,2.674,true);
  for(const y of [1.779,4.702,7.646,10.592,13.533]) {
    b.coat(iron,Skin.Rust).box(0,y,-1.656,4.372,.216,.163,.033);
    b.coat(black,Skin.Rubber).box(0,y+.115,-1.774,4.337,.117,.146,.019);
  }
  for(const d of pair) {
    b.coat(steel,Skin.Rust).box(d*.307,7.417,-1.924,.081,13.876,.093,.016);
    b.coat(hazard,Skin.Rust).box(d*.307,7.417,-1.969,.027,13.778,.029,.007);
  }
  for(let i=0;i<37;i++) {
    const y=.643+.369*i;
    b.coat(i%4===2?hazard:steel,Skin.Serrated).box(.001,y,-1.924,.611,.061,.121,.009);
  }
  b.local(-1.327,1.154,-1.967,pi,()=>{
    b.coat(iron,Skin.Panel).box(0,.06,0,1.147,2.189,.496,.071);
    b.coat(hazard,Skin.Caution).panel(0,.941,.257,.927,.197,false);
    hatch(b,0,-.474,.267,.831,.783,enamel,Print.Grid,true);
    handwheel(b,0,.316,.418,.381,paint);
    if(!b.lod)bolts(b,0,.04,.269,.519,.949,.041);
  });
}

/** The taller rails and roof guard belong to the same identity but
 * are separate shapes. No movement blocker enters the empty centre. */
function stockade(w:District,q:Section,f:Frame) {
  const frame=setPiece(w,q,f,'spillFrame',0,iron,[2.239,7.364,1.539,.422,14.725,.436]);
  for(const d of pair) {
    for(const j of pair) {
      if(d!==1||j!==1)part(w,frame,[d*2.239,7.364,j*1.539,.422,14.725,.436]);
      part(w,frame,[d*2.239,.556,j*1.534,.642,1.112,.747]);
    }
    const x=2.239*d;
    for(let i=0;i<4;i++) {
      const y=1.769+2.947*i,m=i%2?-1:1;
      part(w,frame,[x,y,-.013,.183,.196,3.067]);
      const l=part(w,frame,[x,y+1.478,0,.183,.191,.187],'pipe');
      l.obstacle=false;l.shape='mesh';
      l.geometry=tubeShell([at(f,x,y,1.429*m),at(f,x,y+2.967,-1.429*m)],.113,8);
    }
  }
  part(w,frame,[0,14.552,0,4.994,.531,3.851]);
  part(w,frame,[0,7.428,-1.924,.734,13.963,.127],'rail');
  part(w,frame,[-1.327,1.211,-2.051,1.147,2.199,.733]);
  for(const y of [1.779,4.702,7.646,10.592,13.533])part(w,frame,[0,y,-1.689,4.382,.256,.261]);
}

/** Both the loaded pot and its parked empty service twin bear on
 * the steel bed, never the lip. For the former include the column of
 * molten material; it is not a billboard that can be swept through. */
export function pourPlant(w:District,q:Section,x:number,y:number,s:number,yaw=0) {
  const base=locate(q,x,y,s,yaw);
  const p=setPiece(w,q,base,'slagPan',0,oxblood,[0,.222,0,4.258,.444,3.631]);
  const body=part(w,p,[0,1.193,0,2.911,1.947,2.911]);
  body.shape='drum';
  const rim=part(w,p,[0,2.072,0,3.452,.766,3.452]);
  rim.shape='drum';
  for(const d of pair)part(w,p,[d*1.833,1.112,.013,.731,1.513,1.731]);
  stockade(w,q,base);
  setPiece(w,q,base,'hotPour',0,hot,[0,surface+pourH*.5,0,1.144,pourH,1.144],'pipe','metal',true);
  const head=setPiece(w,q,relative(base,0,mouth,0),'spout',0,firebrick,[0,2.711,0,3.927,1.133,3.834]);
  for(const [height,diameter,length] of [[.397,1.473,.816],[1.107,2.161,.801],[1.814,2.913,.967]]) {
    const segment=part(w,head,[0,height,0,diameter,length,diameter],'pipe');
    segment.shape='drum';
  }
  w.spill(q,x,y+3.171,s,hot,159.472,13.67);
  w.spill(q,x,y+10.986,s,hot,144.249,13.394);
  // A very shallow diffuse lobe leaves the surface at the rim
  // opposite the nozzle. It lights the bed and catches one side of
  // the pillar. Do not introduce a specular point on the apron.
  for(const d of pair) {
    const position=at(base,d*1.164,2.806,-1.292);
    w.lamps.push({position,tint:d>0?hot:redHeat,strength:74.881,range:8.714,section:q.id,diffuseOnly:true});
  }
  w.emitter(q,'sparks',x,y+surface+.357,s,lemon,1.947);
  w.emitter(q,'embers',x+.379,y+surface+.133,s-.321,hot,2.316);
  w.emitter(q,'steam',x-.223,y+surface+.133,s+.393,lemon,1.344);
  w.emitter(q,'embers',x+.139,y+mouth-.361,s+.214,redHeat,1.719);
  w.emitter(q,'sparks',x-.32,y+mouth-.441,s-.24,whiteHeat,1.373);
  w.emitter(q,'sparks',x+.493,y+4.516,s-.192,hot,1.613);
  w.emitter(q,'embers',x-.771,y+surface+.386,s-.518,lemon,2.681);
}

export function furnace(w:District,q:Section,x:number,y:number,s:number,yaw=0) {
  const f=locate(q,x,y,s,yaw);
  const body=setPiece(w,q,f,'tundish',0,paint,[0,4.061,0,10.527,8.233,4.619]);
  const casing=w.solids[body.ownerId-1];
  casing.shape='mesh';casing.geometry=firedShell(f);casing.obstacle=false;
  part(w,body,[0,8.119,0,12.333,.757,6.181]);
  part(w,body,[0,.137,0,3.32,.382,3.896]);
  for(const d of pair) {
    part(w,body,[0,3.912,d*3.154,9.217,3.336,.731]);
    part(w,body,[0,6.792,d*3.133,10.943,2.376,.937]);
    part(w,body,[6.344*d,6.431,0,.881,2.613,3.726]);
    part(w,body,[1.963*d,1.491,2.463,.716,1.873,.596],'pipe');
  }
  w.spill(q,x,y+4,s-3.913,hot,134.123,15.79);
  w.emitter(q,'embers',x,y+3.139,s-3.317,hot,1.683);
  return body;
}

export function exhaust(w:District,q:Section,x:number,y:number,s:number) {
  const f=locate(q,x,y,s);
  const base=setPiece(w,q,f,'retort',0,slag,[0,1.203,0,3.539,2.417,3.539],'pipe','metal',true);
  for(const [h,r,d] of [[2.93,1.318,1.192],[5.791,1.229,4.839],[9.397,1.371,2.311]]) {
    const section=part(w,base,[0,h,0,r*2,d,r*2],'pipe');section.shape='drum';
  }
  w.emitter(q,'steam',x,y+10.511,s,0xff9941,2.412);
  w.emitter(q,'embers',x,y+10.623,s,hot,1.683);
  return base;
}

/** Each side of the annealing line has two rolls driven from a
 * rubber-isolated bearing. The orange strip between them is solid
 * bar stock, with a blackened underside, fine yellow edges and a
 * long, blistered red face just proud of the creased guide plate.
 * In the cooler vestibule a different roll is already cold. */
export function hotRoll(b:Press,_k:number) {
  b.coat(iron,Skin.Panel).box(0,2.321,-.098,4.751,4.642,.631,.096);
  b.coat(black,Skin.Carbon).box(0,2.343,.196,4.351,3.918,.393,.073);
  b.coat(clinker,Skin.Rust).box(0,2.357,.36,3.983,3.614,.297,.069);
  b.coat(black,Skin.Slats).box(0,2.274,.479,3.774,3.491,.127,.037);
  b.coat(oxide,Skin.Rust).box(0,.386,.261,4.728,.768,1.072,.058);
  b.coat(iron,Skin.Serrated).box(0,.799,.392,4.742,.169,1.111,.041);
  b.coat(black,Skin.Rubber).box(0,.817,.974,4.619,.128,.119,.024);
  b.coat(mustard,Skin.Caution).panel(0,.826,1.036,4.334,.092,false);
  for(const d of pair) {
    const x=d*2.051;
    b.coat(iron,Skin.Rust).box(x,2.367,.463,.718,4.39,.776,.063);
    b.coat(oxblood,Skin.Rust).box(x,2.388,.811,.568,4.163,.237,.053);
    b.coat(black,Skin.Slats).box(x,2.271,.914,.427,3.554,.163,.024);
    b.coat(steel,Skin.Rust).box(x,.43,.64,.877,.861,.784,.063);
    b.coat(enamel,Skin.Rust).box(x,.549,1.019,.681,.54,.127,.034);
    hatch(b,x,.537,1.088,.481,.419,leather,Print.Grid);
    b.coat(black,Skin.Carbon).box(x,2.137,1.059,.598,2.016,.347,.051);
    for(const j of pair) {
      b.coat(hazard,Skin.Rust).box(x+.196*j,2.154,1.226,.079,2.04,.114,.024);
      b.coat(steel,Skin.Rust).box(x+.286*j,2.123,1.197,.046,1.977,.081,.019);
    }
    for(const j of pair) {
      const y=2.201+j*.574;
      b.local(x,y,1.184,0,()=>{
        b.coat(steel,Skin.Rust).drum(0,0,0,.314,.329,27,.037);
        b.coat(oxide,Skin.Rust).ring(0,.136,0,.134,.343,.144,34);
        b.coat(hazard,Skin.Rust).ring(0,.177,0,.162,.301,.101,36);
        b.coat(black,Skin.Rubber).ring(0,.234,0,.127,.256,.066,34);
        b.light(j>0?redHeat:ice,1.976).ring(0,.269,0,.162,.183,.037,33);
        b.coat(zinc,Skin.Alloy).drum(0,.211,0,.124,.232,20,.029);
      },quarter);
    }
    b.coat(clinker,Skin.Rust).box(d*.877,.446,.917,1.437,.497,.246,.056);
    b.coat(black,Skin.Slats).box(d*.881,.438,1.051,1.287,.304,.119,.029);
    for(let j=0;j<6;j++) {
      const u=d*(.338+j*.216);
      b.light(j%2===0?hot:redHeat,1.588).box(u,.44,1.111,.039,.212,.042,.013);
    }
    b.coat(steel,Skin.Rust).box(x,3.851,.887,.584,1.092,.408,.063);
    b.coat(black,Skin.Rubber).box(x,3.862,1.064,.431,.834,.194,.041);
    b.light(d>0?ice:hot,2.016).box(x,3.828,1.178,.181,.612,.067,.017);
    for(let j=0;j<5;j++) {
      b.coat(iron,Skin.Rust).box(x,3.624+j*.114,1.211,.341,.027,.031,.006);
    }
    const y=2.201+d*.574;
    b.local(0,y,.918,0,()=>{
      b.coat(iron,Skin.Rust).drum(0,0,0,.409,3.967,62,.031);
      b.coat(steel,Skin.Serrated).drum(0,0,0,.427,3.317,71,.037);
      b.coat(black,Skin.Rubber).ring(0,0,0,.396,.437,.136,63);
      for(const j of pair) {
        b.coat(oxide,Skin.Rust).ring(0,1.582*j,0,.411,.488,.168,68);
        b.coat(copper,Skin.Alloy).ring(0,1.494*j,0,.423,.456,.098,59);
        b.coat(iron,Skin.Rust).ring(0,1.261*j,0,.417,.441,.067,57);
        if(b.lod)continue;
        for(let k=0;k<5;k++) {
          const h=(k+.5)*.229*j;
          b.coat(k%2?iron:coal,Skin.Rust).ring(0,h,0,.42,.439,.019,56);
        }
      }
    },0,quarter);
  }
  b.coat(black,Skin.Carbon).box(0,2.105,.911,2.966,.223,.943,.031);
  b.light(redHeat,1.413).box(0,2.148,1.319,2.841,.167,.386,.026);
  b.light(hot,2.027).box(0,2.171,1.398,2.819,.114,.279,.021);
  b.light(whiteHeat,2.341).box(0,2.227,1.329,2.678,.046,.443,.012);
  b.coat(iron,Skin.Serrated).box(0,2.026,1.324,2.967,.082,.493,.021);
  for(let j=0;j<17;j++) {
    const x=(j-8)*.151;
    b.coat(j%3?clinker:oxblood,Skin.Rust,.269).box(x,2.121,1.54,
      .109,.037+.036*Math.cos(j*3.427),.041,.004);
  }
  b.coat(oxide,Skin.Rust).box(0,3.623,.694,3.804,.917,.534,.083);
  b.coat(black,Skin.Slats).box(0,3.713,.966,3.562,.499,.126,.023);
  b.coat(hazard,Skin.Caution).panel(0,3.42,1.014,3.314,.127,false);
  b.coat(steel,Skin.Serrated).box(0,4.373,.364,4.79,.371,1.226,.051);
  b.coat(iron,Skin.Rust).box(0,4.373,.929,4.316,.291,.229,.031);
  display(b,-.746,3.817,1.043,1.479,.487,Print.Ignition,hot,2.318);
  display(b,.998,3.79,1.044,1.028,.422,Print.Grid,whiteHeat,1.946);
  lamp(b,0,4.288,1.109,2.349,redHeat,2.319,true);
  if(!b.lod) {
    b.coat(slag,Skin.Streak,0,11).panel(.898,.723,1.041,1.056,.167);
    b.coat(clinker,Skin.Streak,0,16).panel(-1.122,.697,1.042,.593,.141);
    for(const d of pair) {
      b.coat(wax,Skin.Decal,.093,d===1?Print.Serial:Print.Danger).panel(d*.814,.927,1.039,.764,.181);
      bolts(b,d*2.048,3.841,1.163,.213,.469,.046);
      bolts(b,d*.873,.434,1.124,.616,.133,.037);
    }
  }
}

export function anneal(w:District,q:Section,f:Frame) {
  const p=setPiece(w,q,f,'hotRoll',0,oxblood,[0,2.317,.071,4.751,4.642,.948]);
  part(w,p,[0,.443,.447,4.744,.891,1.223]);
  part(w,p,[0,4.304,.534,4.774,.592,1.181]);
  part(w,p,[0,3.673,.816,3.757,.924,.476]);
  part(w,p,[0,2.161,1.287,2.937,.284,.567]);
  for(const d of pair) {
    part(w,p,[d*2.044,2.241,.819,.716,4.314,.609]);
    part(w,p,[d*2.047,2.153,1.254,.676,2.129,.442]);
    const shaft=part(w,p,[0,2.201+d*.574,.918,3.912,.838,.838],'pipe');
    shaft.shape='mesh';
    shaft.geometry=tubeShell([at(p,-1.913,2.201+d*.574,-.918),at(p,1.913,2.201+d*.574,-.918)],
      .43,20);
    shaft.obstacle=false;
  }
  const origin=at(f,0,2.211,-1.811);
  w.lamps.push({position:origin,tint:hot,strength:39.334,range:8.74,section:q.id,diffuseOnly:true});
  return p;
}
