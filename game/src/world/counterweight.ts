/**
 * Lift Stack · the long traction machine.
 *
 * This is not a second version of the dynamo. The machinery here is
 * stationary; only the inspection motor on the service side turns.
 * Two 120 mm plaited cables actually sit in the two radiused channels
 * in the sheave. Their tangent points, the housing bolts and the holes
 * in the top plates of the two cars all share one datum.
 *
 * Local +Z is in front of a car. Its zero is the sole of the lower
 * buffer, 5.041 m below the coupling. The cages can be inspected from
 * below, from an adjacent gantry and even from inside the lift gap.
 */
import {at,type District,type Frame,type Placement,type Section,type TriangleShell} from './blueprint';
import {Press,Skin,type Point} from './fabricator';
import {Print} from '../lighting/letterpress';
import {black,bolt,bolts,coal,copper,display,enamel,gantry,grate,hatch,iron,lamp,
  mustard,oxide,pair,pi,quarter,railRun,seam,steel,turn,union,wax,zinc} from './hardware';
import {locate,part,relative,setPiece} from './landing';
import {closedBearing} from './induction';
import {layConduit,tubeShell} from './suspension';

const ochre=0xde842d,navy=0x214253,glow=0xffad38,porcelain=0xffdf97;
const blue=0x83e5ff,slip=0x352c27,leather=0x54392d,linen=0xefe2c1;
export const tractionRadius=4.337;
const radius=tractionRadius;
const pulleyClearance=3.804;
const carriageAxis=2.372;
const span=11.38;
const returnOffset=-.567;
const top=5.041;
const ropePitch=.29;
const ropeRadius=.071;
const tangent=(angle:number,r:number,z:number):Point=>[Math.cos(angle)*r,Math.sin(angle)*r,z];

/** A radial arm, ordinary steel at the root and illuminated only along
 * its central slot. The two tapering webs keep the outer bend stiff.
 * Each fourth arm carries the yellow shop's inspection tag. */
function spoke(b:Press,j:number) {
  const live=j%2===0;
  b.coat(iron,Skin.Rust).box(2.476,0,-.021,3.393,.319,.737,.074);
  b.coat(ochre,Skin.Rust).box(2.491,0,.273,3.054,.421,.217,.048);
  b.coat(coal,Skin.Carbon).box(2.473,0,.392,2.831,.237,.133,.046);
  b.coat(steel,Skin.Alloy).box(2.386,0,.443,2.426,.139,.084,.017);
  b.coat(steel,Skin.Rust).box(3.746,0,.158,.311,.614,.796,.047);
  b.coat(oxide,Skin.Panel).box(3.644,0,.541,.296,.373,.093,.021);
  if(live)b.light(glow,2.537).box(2.529,0,.482,1.938,.129,.066,.017);
  else {
    b.coat(black,Skin.Rubber).box(2.31,0,.49,1.634,.127,.044,.014);
    b.light(0xff6d17,1.655).box(3.191,0,.51,.476,.131,.046,.009);
  }
  for(const d of pair) {
    b.coat(steel,Skin.Rust).link([1.126,d*.431,.081],[2.297,d*.127,.067],.171,.351,0,.023);
    b.coat(steel,Skin.Rust).link([3.031,d*.093,-.014],[3.824,d*.662,-.016],.192,.457,0,.029);
    b.coat(copper,Skin.Alloy).box(1.426,d*.241,.129,.338,.243,.399,.049);
    b.coat(iron,Skin.Serrated).box(3.183,d*.19,-.226,1.181,.171,.422,.042);
    if(!b.lod) {
      for(const x of [1.571,1.971,3.093,3.425])bolt(b,x,d*.143,.394,.032);
      bolt(b,3.701,d*.158,.61,.051);
    }
  }
  if(j%4===2)b.coat(wax,Skin.Decal,.017,Print.Serial).panel(2.383,0,.522,.753,.111);
}

/** Formed shell, true 360° contact at the bore. Bright top sectors
 * are repeated lenses along the outer edge; no luminous flat disc
 * in the hole, no billboard fixed to the axle. */
export function driveSheave(b:Press,_k:number) {
  b.local(0,0,0,0,()=>{
    b.coat(iron,Skin.Rust).lathe(0,0,0,[
      [pulleyClearance,-.657],[4.161,-.657],[4.416,-.606],[4.514,-.509],
      [4.52,-.489],[4.36,-.432],[4.267,-.369],[4.263,-.217],
      [4.394,-.142],[4.491,-.096],[4.491,.096],[4.394,.142],
      [4.263,.217],[4.267,.369],[4.36,.432],[4.52,.489],
      [4.514,.509],[4.416,.606],[4.161,.657],[pulleyClearance,.657],
      [pulleyClearance,-.657]],132);
    b.coat(black,Skin.Rubber).ring(0,0,0,4.466,4.517,.123,136);
    for(const d of pair) {
      b.coat(ochre,Skin.Rust).ring(0,d*.64,0,3.825,4.366,.094,142);
      b.coat(coal,Skin.Rubber).ring(0,d*.696,0,4.059,4.314,.057,128);
      b.coat(zinc,Skin.Alloy).ring(0,d*.729,0,3.903,3.991,.039,128);
      b.light(glow,2.789).ring(0,d*.717,0,4.063,4.232,.086,148);
      b.light(0xff681c,1.826).ring(0,d*.699,0,3.837,3.882,.087,146);
    }
    b.coat(iron,Skin.Rust).lathe(0,0,0,[
      [0,-1.62],[.673,-1.62],[.912,-1.423],[.924,-.817],[1.163,-.799],
      [1.293,-.644],[1.314,.591],[1.193,.817],[.933,.921],[.711,1.021],[0,1.021]],88);
    b.coat(ochre,Skin.Rust).ring(0,.746,0,.924,1.323,.227,82);
    b.coat(black,Skin.Rubber).ring(0,.889,0,.763,1.066,.163,88);
    b.coat(steel,Skin.Serrated).ring(0,.989,0,.681,.886,.162,92);
    b.light(porcelain,3.294).ring(0,1.05,0,.581,.731,.124,91);
    b.coat(iron,Skin.Rust).drum(0,1.094,0,.544,.227,72,.071);
  },quarter);
  for(let j=0;j<12;j++)b.local(0,0,0,0,()=>spoke(b,j),0,(j+.5)*turn/12);
  for(let j=0;j<36;j++) {
    const a=(j+.5)*turn/36;
    b.local(0,0,0,0,()=>{
      const tick=j%3===2;
      b.coat(tick?leather:oxide,Skin.Rust).box(4.317,0,.688,.143,tick?.493:.344,.184,.029);
      b.coat(black,Skin.Carbon).box(4.273,0,.756,.162,.271,.058,.012);
      b.light(tick?porcelain:glow,tick?3.441:1.624).box(4.281,0,.79,.119,tick?.291:.126,.059,.016);
      if(tick) {
        b.coat(steel,Skin.Rust).box(3.811,0,.673,.226,.217,.169,.038);
        bolt(b,3.828,0,.767,.058);
        b.coat(black,Skin.Rubber).box(1.121,0,.898,.224,.181,.111,.022);
        if(!b.lod)bolt(b,1.124,0,.961,.063);
      }
    },0,a);
  }
  // Reeving over the top half of the traction wheel. From the side
  // there is a dark shadow inside the channel and a thin steel twist.
  for(const d of pair) {
    const points:Point[]=[];
    const n=b.lod?34:84;
    for(let j=0;j<=n;j++)points.push(tangent(pi*j/n,radius,d*ropePitch));
    b.coat(seam,Skin.Carbon).tube(points,ropeRadius,b.lod?8:13);
    if(!b.lod) {
      b.coat(steel,Skin.Rust).tube(points.map(([x,y,z])=>[x,y,z+.064]),.017,7);
    }
  }
}

/** Small motor rotor at the *centre* of the stationary wheel.
 * The rotationally symmetric housing and the sealed inside drum
 * have one axial contact body, at every animation time. */
export function governorDisc(b:Press,_k:number) {
  b.local(0,0,0,0,()=>{
    b.coat(copper,Skin.Rust).drum(0,0,0,.429,.229,47,.057);
    b.coat(iron,Skin.Serrated).drum(0,.114,0,.291,.104,44,.021);
    b.light(blue,2.73).ring(0,.143,0,.311,.361,.041,55);
    b.coat(black,Skin.Rubber).drum(0,.168,0,.139,.074,45,.027);
  },quarter);
  for(let j=0;j<8;j++) {
    const a=turn*j/8;
    b.local(0,0,0,0,()=>{
      b.coat(steel,Skin.Rust).box(.191,0,.181,.136,.046,.073,.012);
      if(j===1||j===5)b.light(porcelain,3.116).box(.231,0,.224,.087,.031,.033,.008);
      if(!b.lod)bolt(b,.391,0,.124,.026);
    },0,a);
  }
}

/** Independent carrier above the axle with an actual service walk
 * on the back. No flat support occludes the empty spoke openings. */
export function sheaveStand(b:Press,_k:number) {
  b.coat(iron,Skin.Rust).box(0,0,-1.913,3.721,1.547,1.143,.091);
  b.coat(oxide,Skin.Serrated).box(0,-.717,-1.863,4.241,.497,1.443,.063);
  b.coat(black,Skin.Rubber).box(0,.174,-1.451,2.577,1.421,.382,.073);
  gantry(b,0,-1.684,-2.113,6.689,.728,2.087,iron,.883);
  b.coat(iron,Skin.Rust).box(0,-1.311,-2.178,6.876,.241,2.413,.033);
  b.coat(mustard,Skin.Caution).panel(0,-1.249,-.957,6.28,.128,false);
  railRun(b,0,-1.264,-3.321,6.576,ochre,1.166);
  for(const d of pair) {
    const x=d*3.12;
    b.coat(iron,Skin.Rust).box(x,.372,-2.469,.557,4.632,.621,.046);
    b.coat(ochre,Skin.Rust).box(x,.376,-2.161,.301,4.547,.126,.038);
    b.light(glow,1.527).box(x,.497,-2.069,.067,4.128,.047,.021);
    b.coat(steel,Skin.Panel).link([d*1.04,-.619,-1.811],[x,2.098,-2.473],.476,.376,0,.039);
    b.coat(oxide,Skin.Rust).link([d*1.611,-.287,-1.873],[x,1.613,-2.061],.173,.178,13);
    b.coat(black,Skin.Slats).box(d*1.464,0,-1.319,.567,.773,.137,.034);
    lamp(b,d*2.824,-1.643,-1.053,.947,blue,2.274,true);
    b.local(x,-1.257,-2.173,d*quarter,()=>railRun(b,0,0,0,2.262,steel));
    if(!b.lod) {
      b.coat(black,Skin.Rubber).cable([x,.876,-1.97],[x*.427,-.356,-1.118],.921,.057,23,11);
      for(let i=0;i<4;i++)bolt(b,x,-.697+i*.887,-2.067,.071);
    }
  }
}

/** Signal gate and rollers. The carbon scissor grating is closed
 * against an inner sheet of wire-backed amber glass; the cargo and
 * wall lamps sit in the box behind it. Both facings have a header,
 * only the public side has a station display and a call switch. */
function liftGate(b:Press,k:number) {
  const car=k?navy:ochre,hot=k?blue:glow;
  const inner=k?0x325574:0x8c4a1f;
  b.coat(black,Skin.Rubber).box(0,2.005,-.127,3.369,3.426,.191,.037);
  b.coat(inner,Skin.Glass,.273).box(0,2.166,-.026,3.072,2.852,.053,.012);
  for(const d of pair) {
    b.coat(iron,Skin.Rust).box(d*1.713,2.166,.083,.411,3.476,.467,.054);
    b.coat(car,Skin.Panel).box(d*1.728,2.174,.304,.283,3.147,.123,.034);
    b.coat(black,Skin.Slats).box(d*1.721,2.221,.359,.174,2.981,.087,.033);
    b.light(hot,2.387).box(d*1.726,2.192,.407,.058,2.678,.065,.021);
    b.coat(leather,Skin.Rust).box(d*1.611,.778,.219,.541,.892,.32,.046);
    b.coat(steel,Skin.Rust).box(d*1.611,3.432,.177,.528,.554,.479,.056);
    b.coat(black,Skin.Slats).box(d*1.678,3.411,.416,.334,.274,.057,.009);
    b.light(hot,3.131).box(d*1.676,3.423,.453,.279,.043,.022,.005);
    hatch(b,d*1.613,.771,.388,.398,.646,enamel,d<0?Print.Grid:Print.Danger);
    b.coat(steel,Skin.Alloy).box(d*.073,2.071,.193,.091,3.081,.147,.018);
    b.coat(coal,Skin.Rubber).box(d*.131,2.129,.241,.037,3.048,.078,.012);
    if(!b.lod)bolts(b,d*1.607,3.43,.426,.164,.214,.024);
  }
  // Every grille crosses another on the dry side of a boss. Pair the
  // laths across the same pivot, then attach bearings at their crossing.
  const lo=.651,step=.444,width=1.346;
  for(const d of pair) {
    for(let i=0;i<6;i++) {
      const x=d*(.131+width*(i+.5)/6);
      b.light(hot,i%2?1.333:.969).box(x,2.201,.017,k?.051:.083,2.557,.039,.013);
      b.coat(iron,Skin.Rust).box(x+.086*d,2.107,.071,.093,2.894,.069,.011);
      if(k) {
        // Half-shutter in the express grille. See the armature and
        // its yellow return in front of the daylight in the cage.
        b.coat(coal,Skin.Rubber).box(x+.109*d,2.129,.092,.133,2.466,.047,.012);
        b.coat(oxide,Skin.Rust).box(x+.093*d,2.146,.119,.048,2.497,.027,.008);
        b.coat(iron,Skin.Panel).box(x,2.561,.093,.239,.624,.063,.014);
        b.coat(black,Skin.Slats).box(x,2.584,.131,.194,.453,.027,.008);
        b.light(glow,1.937).box(x,2.686,.146,.131,.044,.022,.007);
      }
    }
    for(let i=0;i<6;i++) {
      const y=lo+i*step;
      for(const m of pair) {
        const z=.171+m*.047;
        b.coat(m===1?iron:steel,Skin.Rust).link([d*.143,y+(m===1?0:step),z],
          [d*1.496,y+(m===1?step:0),z],k?.079:.059,.079,0,.009);
      }
      if(!b.lod) {
        bolt(b,d*.821,y+step*.5,.26,.056);
        b.coat(zinc,Skin.Alloy).box(d*.144,y,.203,.091,.142,.169,.022);
      }
    }
    b.coat(iron,Skin.Rust).box(d*.808,.528,.131,1.386,.234,.28,.028);
    b.coat(mustard,Skin.Caution).panel(d*.81,.521,.277,1.201,.144,false);
    b.coat(steel,Skin.Panel).box(d*.815,3.437,.124,1.391,.209,.292,.027);
    b.coat(black,Skin.Slats).box(d*.771,3.428,.266,1.132,.111,.048,.009);
    b.light(porcelain,1.616).box(d*.843,3.413,.289,.773,.031,.033,.009);
    b.coat(0x2e1f24,Skin.Streak,0,17+d).panel(d*.976,.961,.279,.913,1.203);
  }
  b.coat(car,Skin.Panel).box(0,3.867,.128,3.921,.671,.612,.061);
  if(k)for(const d of pair) {
    b.coat(iron,Skin.Rust).box(d*.819,2.548,.281,1.277,.396,.064,.023);
    b.coat(black,Skin.Rubber).box(d*.811,2.548,.319,1.163,.318,.057,.022);
    b.coat(mustard,Skin.Caution).panel(d*.812,2.424,.351,1.103,.065,false);
    b.coat(wax,Skin.Decal,.083,d<0?Print.Freight:Print.Danger).panel(d*.817,2.588,.351,.903,.163);
  }
  b.coat(black,Skin.Rubber).box(0,3.881,.433,2.763,.621,.154,.042);
  display(b,0,3.858,.526,1.991,.431,Print.Lift,hot,2.916);
  for(const d of pair) {
    b.light(d<0?porcelain:hot,2.17).box(d*1.476,3.883,.481,.298,.077,.058,.011);
    if(!b.lod) {
      b.coat(mustard,Skin.Caution).panel(d*1.743,3.868,.443,.127,.397,false);
      bolt(b,d*1.823,3.66,.457,.043);
    }
  }
}

/** Flight deck of the carrier. It is modelled under, behind and
 * above as well as between the player's guiding uprights. */
export function cargoLift(b:Press,k:number) {
  const car=k?navy:ochre,light=k?blue:glow;
  b.coat(iron,Skin.Rust).box(0,2.156,0,3.762,3.934,2.996,.109);
  b.coat(car,Skin.Serrated).box(0,.257,0,4.256,.417,3.614,.066);
  b.coat(black,Skin.Carbon).box(0,.11,0,3.997,.221,3.273,.043);
  b.coat(iron,Skin.Rust).box(0,4.217,0,4.231,.277,3.431,.043);
  b.coat(steel,Skin.Serrated).box(0,4.33,0,4.24,.122,3.361,.024);
  b.coat(coal,Skin.Slats).box(.01,4.394,.31,2.491,.204,1.921,.027);
  b.local(0,0,1.472,0,()=>liftGate(b,k));
  b.local(0,0,-1.521,pi,()=>{
    b.coat(iron,Skin.Panel).box(0,2.083,.033,3.596,3.476,.244,.046);
    hatch(b,-.379,1.816,.151,2.157,2.271,car,Print.Freight);
    hatch(b,1.068,1.817,.168,.691,2.274,enamel,Print.Grid,true);
    b.coat(black,Skin.Slats).box(0,3.492,.179,3.159,.622,.107,.021);
    for(const d of pair) {
      b.light(light,2.117).box(d*.812,3.564,.279,1.327,.064,.047,.014);
      b.coat(black,Skin.Rubber).box(d*1.714,2.117,.176,.176,3.495,.177,.026);
    }
    b.coat(mustard,Skin.Caution).panel(0,.349,.299,3.447,.161,false);
  });
  for(const d of pair) {
    b.local(d*1.914,0,-.014,d*quarter,()=>{
      b.coat(steel,Skin.Rust).box(0,2.121,.029,2.963,3.46,.217,.034);
      b.coat(black,Skin.Rubber).box(0,2.176,.132,2.781,3.293,.142,.027);
      for(const j of pair) {
        hatch(b,j*.735,.982,.214,1.278,.821,car,j>0?Print.Serial:Print.Grid);
        b.coat(iron,Skin.Slats).box(j*.674,2.443,.203,1.214,1.796,.097,.019);
        b.coat(car,Skin.Rust).link([j*1.157,1.716,.287],[j*.221,3.193,.287],.13,.098,0,.023);
        b.light(light,1.961).box(j*1.376,2.226,.273,.046,2.634,.062,.017);
        b.coat(iron,Skin.Rust).box(j*1.56,2.278,.039,.274,4.197,.462,.042);
        b.coat(zinc).box(j*1.619,2.266,.286,.141,4.02,.117,.023);
      }
      b.coat(wax,Skin.Decal,.119,Print.Danger).panel(.226,3.587,.221,1.561,.368);
      b.coat(0x382928,Skin.Streak,0,33+k).panel(.971,1.677,.376,.927,2.347);
      for(const z of [.643,3.733]) {
        b.coat(iron,Skin.Rust).box(d*.591,z,.417,.964,.592,.569,.047);
        b.coat(mustard,Skin.Caution).panel(d*.574,z,.711,.713,.217,false);
        b.coat(black,Skin.Rubber).box(d*.591,z,.79,.671,.397,.219,.066);
      }
    });
    b.coat(oxide,Skin.Rust).box(d*1.611,4.464,.134,.448,.531,2.276,.046);
    b.coat(steel,Skin.Rust).link([d*1.578,4.493,.211],[d*.389,4.979,.027],.302,.286,0,.038);
    b.coat(iron).box(0,4.496,d*.439,3.214,.111,.379,.021);
    b.coat(iron,Skin.Rust).drum(0,4.871,d*ropePitch,.251,.384,21,.022);
    b.coat(ochre,Skin.Rust).ring(0,4.978,d*ropePitch,.091,.283,.117,26);
    b.coat(mustard,Skin.Caution).panel(0,.269,d>0?1.813:-1.819,3.918,.181,false);
    lamp(b,d*1.124,.012,.229,1.461,light,3.783,true);
    for(const j of pair) {
      b.coat(iron,Skin.Rust).box(d*1.682,.103,j*1.19,.722,.219,.483,.042);
      b.coat(black,Skin.Rubber).drum(d*1.684,-.019,j*1.187,.224,.164,24,.037);
      if(!b.lod)b.coat(copper,Skin.Rust).ring(d*1.684,-.043,j*1.187,.173,.23,.031,25);
    }
  }
}

/** The guide steel is a vertical extrusion. An upper rank thus
 * neighbours a lower one without a seam in the actual counterweight
 * channel. The enamel inserts alternate to let a stationary viewer
 * measure the climb. A low deck can be seen through the web.
 */
export function carWays(b:Press,_k:number) {
  const h=span;
  for(const d of pair) {
    b.local(d*carriageAxis,0,returnOffset,0,()=>{
      b.coat(iron,Skin.Rust).box(0,0,-.113,.341,h,.597,.022);
      b.coat(steel,Skin.Alloy).box(-d*.144,0,.056,.194,h,.291,.024);
      b.coat(steel,Skin.Rust).box(d*.207,0,-.109,.193,h,.692,.018);
      b.coat(oxide,Skin.Rust).box(.036,0,-.337,.596,h,.144,.025);
      b.coat(black,Skin.Rubber).box(d*.087,0,.189,.137,h,.191,.016);
      b.coat(copper,Skin.Rust).drum(d*.344,0,-.13,.052,h,13);
      b.light(glow,1.781).box(d*.074,0,.282,.043,h-.09,.037,.012);
      for(let i=0;i<6;i++) {
        const y=h*((i+.5)/6-.5);
        b.coat(seam,Skin.Rubber).box(.076,y,.026,.538,.532,.344,.031);
        b.coat(i%3===0?ochre:iron,Skin.Rust).box(.068,y,.116,.658,.452,.191,.032);
        b.coat(steel).box(.096,y,.229,.571,.353,.113,.021);
        b.coat(black,Skin.Slats).box(.092,y,.285,.486,.271,.061,.016);
        b.light(i%3===0?blue:glow,2.487).box(.19,y+.014,.326,.17,.119,.037,.012);
        b.coat(wax,Skin.Decal,.098,Print.Grid).panel(-.03,y,.327,.144,.137);
        if(b.lod)continue;
        for(const s of pair) {
          bolt(b,.182*s,y-.121,.307,.029);
          b.coat(zinc,Skin.Serrated).box(.18*s,y+.262,.247,.057,.176,.027,.011);
        }
      }
      for(const sign of pair) {
        const z=(h/2-.233)*sign;
        b.coat(iron,Skin.Rust).box(0,z,-.976,.667,.457,1.977,.041);
        b.coat(steel,Skin.Alloy).box(0,z,-1.909,.713,.461,.171,.037);
        b.coat(ochre,Skin.Caution).panel(0,z,.022,.549,.244,false);
      }
    });
  }
  for(const j of pair) {
    const y=(span/2-.334)*j;
    b.coat(iron,Skin.Rust).box(0,y,-2.496,5.397,.571,.324,.043);
    b.coat(black,Skin.Rubber).box(0,y,-2.359,4.521,.375,.076,.019);
    b.coat(mustard,Skin.Caution).panel(.192,y+.011,-2.311,3.937,.247,false);
    b.light(j<0?glow:porcelain,2.188).box(0,y-.211,-2.318,3.872,.039,.034,.009);
  }
  for(let i=0;i<4;i++) {
    const y=(i-1.5)*(span-.688)/4;
    const d=i%2?1:-1;
    b.coat(iron,Skin.Rust).link([-2.431*d,y-1.34,-2.556],[2.437*d,y+1.34,-2.556],.167,.217,0,.017);
    b.coat(oxide,Skin.Rust).link([-2.431*d,y-1.27,-2.714],[2.437*d,y+1.41,-2.714],.086,.086,13);
  }
}

export function returnMass(b:Press,_k:number) {
  b.coat(steel,Skin.Rust).box(0,-1.592,-.026,1.336,2.996,1.237,.067);
  for(let j=0;j<5;j++) {
    const y=-.613-.547*j;
    b.coat(j===1?leather:iron,Skin.Rust).box(0,y,-.019,1.463,.511,1.291,.073);
    b.coat(j%2?oxide:ochre,Skin.Panel).box(0,y,.647,1.327,.449,.159,.043);
    b.coat(j===1?mustard:coal,j===1?Skin.Caution:Skin.Serrated).panel(0,y,.731,1.076,.281,false);
  }
  for(const d of pair) {
    b.coat(coal,Skin.Rubber).box(d*.523,-1.581,.721,.201,2.817,.124,.027);
    b.coat(steel,Skin.Rust).box(d*.523,-1.581,.771,.122,2.714,.099,.027);
    b.coat(black,Skin.Rubber).drum(0,-.141,d*ropePitch,.176,.328,22,.021);
    b.coat(zinc).ring(0,-.014,d*ropePitch,.083,.207,.067,24);
    b.light(glow,2.157).box(d*.521,-1.593,.827,.047,2.019,.041,.011);
  }
  b.coat(iron,Skin.Rust).box(0,-3.106,.033,1.579,.246,1.327,.042);
  lamp(b,0,-3.211,.284,1.271,glow,2.873,true);
}

/** A watertight square stock extrusion. This is deliberately not the
 * bounding rectangle of a rotated arm. The end rings are reversed
 * and all the side faces preserve the same winding in world space.
 * The modeller's spoke is slightly deeper than it is wide. A round
 * wire of the same thickness is a poor approximation at the hub.
 */
function forgedArm(f:Frame,a:Point,b:Point,w:number,depth:number):TriangleShell {
  const vx=b[0]-a[0],vy=b[1]-a[1];
  const scale=w*.5/Math.hypot(vx,vy);
  const dx=-vy*scale,dy=vx*scale;
  const positions=new Float32Array(24),indices=new Uint32Array(36);
  let n=0,i=0;
  for(const p of [a,b]) {
    for(const [u,v] of [[-1,-1],[1,-1],[1,1],[-1,1]]) {
      const q=at(f,p[0]+dx*u,p[1]+dy*u,-(p[2]+v*depth*.5));
      positions[n++]=q.x;positions[n++]=q.y;positions[n++]=q.z;
    }
  }
  const face=(a:number,b:number,c:number,d:number)=>{
    indices[i++]=a;indices[i++]=b;indices[i++]=c;
    indices[i++]=a;indices[i++]=c;indices[i++]=d;
  };
  face(0,3,2,1);face(4,5,6,7);
  for(let j=0;j<4;j++)face(j,(j+1)%4,(j+1)%4+4,j+4);
  return {positions,indices,topCount:0};
}

/** Retain the contact witness on the actual steel (never in a
 * bore or the empty centre of a helical group). World-space mesh
 * persists through both rendering tiers and any date of loading. */
function bar(w:District,p:Placement,a:Point,b:Point,width:number,depth:number) {
  const s=part(w,p,[(a[0]+b[0])*.5,(a[1]+b[1])*.5,(a[2]+b[2])*.5,width,width,depth]);
  s.shape='mesh';
  s.geometry=forgedArm(p,a,b,width,depth);
  s.obstacle=false;
}

function wheel(w:District,q:Section,f:Frame,d:number) {
  const pulley=setPiece(w,q,f,'driveSheave',0,ochre,[4.157,0,.019,.716,.716,1.377],'pipe');
  const edge=w.solids[pulley.ownerId-1];
  edge.shape='mesh';edge.geometry=closedBearing(f,pulleyClearance,4.519,-.682,.767,108);
  edge.obstacle=false;
  const hub=part(w,pulley,[0,0,-.024,2.592,2.592,1.758],'pipe');
  hub.shape='mesh';hub.geometry=tubeShell([at(f,0,0,1.556),at(f,0,0,-1.047)],1.239,36);
  hub.obstacle=false;
  for(let j=0;j<12;j++) {
    const a=(j+.5)*turn/12;
    const raised=(x:number,y:number,z:number):Point=>[x*Math.cos(a)-y*Math.sin(a),x*Math.sin(a)+y*Math.cos(a),z];
    bar(w,pulley,raised(.822,0,.028),raised(4.017,0,.028),.417,.861);
    for(const s of pair) {
      bar(w,pulley,raised(3.031,s*.093,-.014),raised(3.824,s*.662,-.016),.193,.457);
      bar(w,pulley,raised(1.126,s*.431,.081),raised(2.297,s*.127,.067),.171,.351);
    }
  }
  // Rotational phase belongs to the model group. Two small governor
  // variants let the handed motors run in opposite directions without
  // duplicating the pulley, gantry or any of the stationary castings.
  const motor=setPiece(w,q,relative(f,0,0,1.263),'governorDisc',Number(d>0),steel,
    [0,0,.032,.858,.858,.312]);
  const axle=w.solids[motor.ownerId-1];
  axle.shape='mesh';axle.geometry=tubeShell([at(motor,0,0,.119),at(motor,0,0,-.241)],.433,24);
  axle.obstacle=false;
  motor.axial=d*.711;
  const bridge=setPiece(w,q,f,'sheaveStand',0,iron,[0,-.028,-1.897,3.709,1.672,1.164]);
  part(w,bridge,[0,-1.673,-2.116,6.881,.916,2.381]);
  part(w,bridge,[0,-.69,-3.317,6.676,1.203,.091],'rail');
  for(const s of pair) {
    part(w,bridge,[s*3.12,.37,-2.401,.572,4.632,.721]);
    part(w,bridge,[s*3.126,-.681,-2.192,.121,1.181,2.327],'rail');
    bar(w,bridge,[s*1.04,-.619,-1.811],[s*3.12,2.098,-2.473],.476,.391);
  }
  return pulley;
}

/** Closed cars can be stood on. Buffers, approach gate, roof coupler
 * and projecting roller assemblies stay on the same rigid identity
 * but leave the four hollows around the roof cap empty. */
export function carAt(w:District,q:Section,f:Frame,k:number) {
  const body=setPiece(w,q,f,'cargoLift',k,k?navy:ochre,[0,2.211,-.05,4.179,4.178,3.318]);
  part(w,body,[0,2.227,1.683,3.861,3.599,.441]);
  part(w,body,[0,3.862,1.898,2.771,.656,.201]);
  part(w,body,[0,.198,0,4.281,.422,3.624]);
  part(w,body,[0,4.298,.024,4.199,.217,3.351]);
  part(w,body,[0,4.425,.302,2.483,.167,1.873]);
  part(w,body,[0,4.832,.015,.574,.449,1.074],'pipe');
  for(const d of pair) {
    part(w,body,[d*1.611,4.467,.134,.448,.531,2.276]);
    bar(w,body,[d*1.578,4.493,.211],[d*.389,4.979,.027],.302,.287);
    for(const r of pair) {
      part(w,body,[d*1.697,.013,r*1.191,.717,.207,.494]);
      part(w,body,[d*2.041,2.177,r*1.584,.336,4.115,.253]);
    }
    for(const y of [.643,3.733])part(w,body,[d*2.391,y,-.59,.821,.593,.927]);
  }
  return body;
}

/** Modules are stacked from the pulley downwards. The two vertical
 * routes and the four backstays do not block an imaginary 5 m wall
 * down the middle of the channel: that's where the car travels. */
function guides(w:District,q:Section,f:Frame) {
  const p=setPiece(w,q,f,'carWays',0,steel,
    [carriageAxis,0,returnOffset-.054,.673,span,.762],'pipe');
  part(w,p,[-carriageAxis,0,returnOffset-.054,.673,span,.762],'pipe');
  for(const j of pair) {
    const y=(span/2-.334)*j;
    part(w,p,[0,y,-2.484,5.397,.577,.407]);
    for(const d of pair)part(w,p,[d*carriageAxis,j*(span/2-.233),returnOffset-.976,.681,.457,1.977]);
  }
  for(let i=0;i<4;i++) {
    const y=(i-1.5)*(span-.688)/4,d=i%2?1:-1;
    bar(w,p,[-2.431*d,y-1.34,-2.556],[2.437*d,y+1.34,-2.556],.167,.217);
    bar(w,p,[-2.431*d,y-1.27,-2.714],[2.437*d,y+1.41,-2.714],.086,.086);
  }
}

function downrope(w:District,q:Section,f:Frame,x:number,length:number) {
  // Lay the entire tangent in a single straight span, including the
  // service stripe formed by a different strand at the mouth of the rope.
  for(const d of pair) {
    const z=ropePitch*d;
    layConduit(w,q,[at(f,x,.017,-z),at(f,x,-length-.041,-z)],ropeRadius,seam,0);
    layConduit(w,q,[at(f,x,.017,-z-.064),at(f,x,-length-.031,-z-.064)],.017,steel,0);
    layConduit(w,q,[at(f,x,-length+.32,-z),at(f,x,-length+.113,-z)],.098,copper,1);
  }
}

export function traction(w:District,q:Section,x:number,y:number,s:number,
  yaw:number,d:number,k:number,carY:number,returnY:number,guideCount:number) {
  const axis=locate(q,x,y,s,yaw);
  const l=y-carY,l2=y-returnY;
  if(!(l>top+.54&&l2>1.621&&guideCount*span>=l))throw Error('Reeving too short at '+q.id);
  wheel(w,q,axis,d);
  const a=radius*d;
  const side=relative(axis,a,-l,0);
  carAt(w,q,side,k);
  const weight=relative(axis,-a,-l2,0);
  setPiece(w,q,weight,'returnMass',0,ochre,[0,-1.602,.055,1.491,3.237,1.417]);
  downrope(w,q,axis,a,l-top);
  downrope(w,q,axis,-a,l2);
  // Leave the last 0.66 m directly below the wheel free; the top
  // cap of the guide bears against the machine walkway behind it.
  for(let n=0;n<guideCount;n++)guides(w,q,relative(axis,a,-span*(n+.5)-.661,0));
  for(const i of pair) {
    const u=a+i*carriageAxis;
    const v=d*3.149;
    layConduit(w,q,[at(axis,u,-.799,2.511),at(axis,u,-.353,2.511),
      at(axis,v,.159,2.511)],.264,iron,2);
  }
  const c=Math.cos(yaw),t=Math.sin(yaw);
  w.spill(q,x+a*c,carY+.304,s+a*t-2.392,k?blue:glow,54.613,10.136);
  w.spill(q,x,y-1.417,s-2.132,glow,71.88,12.239);
  return axis;
}
