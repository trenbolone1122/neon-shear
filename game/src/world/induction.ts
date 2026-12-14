/**
 * The sun and the dynamo share the same diameter bearings but not their
 * race or armature. All dimensions are actual metres. In local space XY
 * spans the collector and +Z faces the approaching player. Nothing
 * painted in the centre of the solar ring: through the hole one should
 * see the next gallery and, at a lower angle, the sky behind the towers.
 */
import {at,type District,type Frame,type Section,type TriangleShell} from './blueprint';
import {Press,Skin,type Point} from './fabricator';
import {Print} from '../lighting/letterpress';
import {black,bolt,bolts,coal,copper,display,enamel,fan,gantry,hatch,iron,lamp,mustard,oxide,
  pair,pi,quarter,railRun,riser,rust,seam,steel,turn,union,wax,zinc} from './hardware';
import {lightbox} from './signs';
import {locate,part,relative,setPiece} from './landing';
import {tubeShell} from './suspension';

const basalt=0x22313c,carbon=0x131824,amber=0xff9b36,azurite=0x265469,bronze=0xbc7941;
const arc=0x61ebff,hot=0xff4521,lemon=0xffde79,linen=0xfff0c1,turquoise=0x4affd2;
const radial=(r:number,t:number,z:number):Point=>[r*Math.cos(t),r*Math.sin(t),z];

/** A sealed annular shell. Unlike meshing the visual tessellation,
 * this uses the same contact surface at every angle and motor speed.
 * The given extents are the inner and outer steel guards, not the swept
 * box of a blade set. The circular bore remains completely unobstructed.
 * Clockwise around the cross section, counterclockwise around the rim. */
export function closedBearing(f:Frame,inner:number,outer:number,back:number,front:number,n=192):TriangleShell {
  if(![inner,outer,back,front].every(Number.isFinite)||inner<=0||inner>=outer||
    back>=front||!Number.isInteger(n)||n<8)throw Error('Invalid collector section');
  const positions=new Float32Array(n*12),indices=new Uint32Array(n*24);
  let v=0,k=0;
  for(let i=0;i<n;i++) {
    const t=i*turn/n,cs=Math.cos(t),sn=Math.sin(t);
    for(let j=0;j<4;j++) {
      const r=j<2?outer:inner;
      const p=at(f,r*cs,r*sn,j===0||j===3?-back:-front);
      positions[v++]=p.x;positions[v++]=p.y;positions[v++]=p.z;
      const next=(i+1)%n;
      const a=4*i+j,b=4*next+j,c=4*next+(j+1)%4,d=4*i+(j+1)%4;
      indices[k++]=a;indices[k++]=b;indices[k++]=c;
      indices[k++]=a;indices[k++]=c;indices[k++]=d;
    }
  }
  return {positions,indices,topCount:0};
}

function bearing(w:District,q:Section,f:Frame,type:string,k:number,tint:number,
  inner:number,outer:number,back:number,front:number,axial=0) {
  // A model origin may be empty: here it is the very centre of a
  // twenty-metre aperture. A solid's contact datum must instead be on
  // an actual piece of steel. Attach the datum at three o'clock, where
  // maintenance can touch the track, and retain the motor origin at f.
  // Collision, rain and navigation read the full world-space mesh.
  const a=setPiece(w,q,f,type,k,tint,
    [(inner+outer)*.5,0,(back+front)*.5,outer-inner,outer-inner,front-back],'pipe');
  const shell=w.solids[a.ownerId-1];
  shell.shape='mesh';shell.geometry=closedBearing(a,inner,outer,back,front);
  // Never put the rectangular proxy on the ground graph. The metal is
  // high above the platform and is still fully hit by physical sweeps.
  shell.obstacle=false;
  if(axial)a.axial=axial;
  return a;
}

/** A full-depth heading or phosphor track. The curved tangential
 * faces use a true radius rather than a chain of overlapping boxes. */
function sector(b:Press,r0:number,r1:number,t0:number,t1:number,z:number,d:number,n=8) {
  const v=(r:number,i:number,s:number)=>radial(r,t0+(t1-t0)*i/n,z+s*d*.5);
  for(let i=0;i<n;i++) {
    const A=v(r0,i,1),B=v(r1,i,1),C=v(r1,i+1,1),D=v(r0,i+1,1);
    const E=v(r0,i,-1),F=v(r1,i,-1),G=v(r1,i+1,-1),H=v(r0,i+1,-1);
    b.quad(A,B,C,D);b.quad(E,H,G,F);
    b.quad(F,G,C,B);b.quad(A,D,H,E);
    if(!i)b.quad(E,F,B,A);
    if(i===n-1)b.quad(D,C,G,H);
  }
}

/** Radially aligned winding cassette. The insulating tissue, conductor
 * bundles and ferrite cores are distinct, so staggered casings carve a
 * real alternating silhouette at a grazing angle. Positive Y runs out. */
function solenoid(b:Press,k:number,j:number) {
  const color=k?hot:amber;
  const live=j%4!==1;
  b.coat(iron,Skin.Rust).box(0,0,-.122,1.013,2.076,1.27,.104);
  b.coat(black,Skin.Rubber).box(0,.047,.369,.951,1.386,.883,.109);
  const turns=b.lod?4:10;
  for(let r=0;r<turns;r++) {
    const y=.066+(r-(turns-1)*.5)*1.212/turns;
    b.coat(j%5===3?bronze:copper,Skin.Rust).box(0,y,.397,1.112,.942/turns,1.062,.042);
    b.coat(j%5===3?wax:rust).box(0,y,.933,1.006,.391/turns,.008);
  }
  for(const s of pair) {
    b.coat(steel,Skin.Rust).box(0,s*.797+.051,.317,1.31,.211,1.302,.033);
    b.coat(basalt,Skin.Panel).box(0,s*.799+.051,.957,1.276,.279,.184,.029);
    b.coat(iron).box(s*.293,.053,.933,.086,1.503,.114,.014);
    if(live)b.light(color,2.372);
    else b.coat(0xa4442a,Skin.Glass,.12);
    b.box(0,s*.804+.051,1.043,.713,.072,.066,.018);
    if(!b.lod)for(const a of pair)bolt(b,a*.517,s*.794+.051,1.051,.036);
  }
  if(!b.lod) {
    b.coat(black,Skin.Rubber).conduit([[-.452,-.941,.601],[-.713,-.942,.792],
      [-.658,.252,1.127],[-.781,.809,.669],[-1.124,1.114,.133]],.061,.136,10,5);
    b.coat(bronze).conduit([[.483,-.847,.577],[.681,-1.031,.584],
      [.892,-1.033,.442],[.996,-.751,.269]],.077,.117,12,5);
  }
}

/** Static collector, with paired races either side of the rotating
 * conductor. Width and reverse spill are deliberately asymmetric. The
 * smaller collector is a clear aperture above the first sky bridge.
 * The larger has a dozen cooling towers and a front instrument rail. */
export function collector(b:Press,k:number) {
  const dynamo=k===1;
  const tooth=dynamo?42:32;
  const r=dynamo?16.031:12.081;
  const c=dynamo?arc:turquoise;
  const key=dynamo?hot:amber;
  const skin=dynamo?0x36434a:0x455960;
  const inner=dynamo?12.737:10.235;
  b.local(0,0,0,0,()=>{
    b.coat(basalt,Skin.Carbon).lathe(0,0,0,[
      [inner,-1.751],[r+.319,-1.751],[r+.661,-1.381],[r+.746,-1.199],
      [r+.746,-.831],[r-.211,-.686],[r-.343,.263],[r-.38,.512],
      [r-.468,.721],[inner+.273,.713],[inner,.441],[inner,-1.751],
    ],224);
    b.coat(steel,Skin.Rust).ring(0,-1.689,0,inner-.038,r+.383,.332,256);
    b.light(c,2.321).ring(0,-1.862,0,inner+.093,inner+.278,.214,256);
    b.coat(iron,Skin.Rust).ring(0,.679,0,inner-.04,inner+.417,.318,256);
    b.coat(steel).ring(0,.739,0,r-.737,r+.337,.292,256);
    b.light(key,dynamo?4.476:4.139).ring(0,.869,0,inner-.111,inner+.147,.144,320);
    b.light(c,2.37).ring(0,-.631,0,r+.246,r+.421,.182,256);
    b.light(c,1.623).ring(0,-.639,0,inner-.047,inner+.062,.209,256);
    b.coat(oxide,Skin.Rust).ring(0,-.017,0,r+.172,r+.419,.721,256);
  },quarter);
  for(let j=0;j<tooth;j++) {
    const t=j*turn/tooth,d=.5*turn/tooth;
    b.coat(j%3?skin:enamel,Skin.Panel);
    sector(b,inner+.443,r+.692,t-d+.003,t+d-.003,.897,.517,b.lod?3:8);
    b.coat(black,Skin.Rubber);
    sector(b,r-.201,r+.461,t-d*.928,t+d*.928,1.173,.124,b.lod?3:7);
    if(j%4===3)b.coat(0xb76c42,Skin.Glass,.145);
    else b.light(j%4===1?linen:c,j%4===1?2.381:1.946);
    sector(b,r+.229,r+.318,t-d*.834,t+d*.834,1.284,.092,b.lod?3:8);
    // Longitudinal service plates and the true thumping silhouettes of
    // the outer fins. Keep the half-open slots between the cooling boxes.
    b.local(0,0,0,0,()=>{
      b.coat(iron,Skin.Rust).box(0,r+.567,-.162,.244,.792,3.166,.039);
      b.coat(steel).box(0,r+.628,1.338,.433,.551,.384,.062);
      b.coat(mustard,Skin.Caution).panel(0,r+.614,1.543,.369,.261,false);
      b.coat(black,Skin.Rubber).box(0,inner+.394,1.253,.146,.728,.159,.023);
      if(j%2===0) {
        const y=r+.792;
        b.coat(enamel,Skin.Rust).box(-.237,y,-.717,1.372,1.139,2.986,.167);
        b.coat(iron,Skin.Slats).box(-.267,y+.046,.724,1.121,.822,.237,.043);
        b.coat(steel).box(-.237,y+.391,-.691,1.526,.229,2.722,.048);
        b.light(key,2.326).box(-.247,y+.364,.838,.841,.069,.085,.009);
        if(!b.lod) {
          hatch(b,-.234,y-.13,.871,1.031,.446,steel,Print.Grid);
          b.coat(oxide,Skin.Rust).conduit([[-.377,y+.332,-1.336],[-.241,y+1.032,-1.145],
            [.436,y+1.157,-1.163],[.738,y+.891,-.889],[.794,y+.047,-.871]],.091,.219,11,6);
        }
      }
      if(!b.lod) {
        bolts(b,0,r+.646,1.535,.123,.179,.043);
        b.coat(steel,Skin.Serrated).box(-.191,r-.619,1.194,1.237,.479,.109,.018);
        b.coat(0xbec5b9,Skin.Decal,.083,j%5?Print.Grid:Print.Serial).panel(-.277,r-.633,1.264,.846,.379);
      }
    },0,t-quarter+d);
  }
  if(dynamo) {
    for(let i=0;i<tooth;i++)b.local(0,0,0,0,()=>{
      b.local(0,14.237,1.471,0,()=>solenoid(b,k,i));
      b.coat(oxide,Skin.Rust).box(.429,15.584,1.327,.559,.551,.621,.041);
      b.light(arc,1.399).box(.431,15.579,1.618,.323,.261,.104,.022);
    },0,i*turn/tooth);
  }
}

/** The fly ring is one instanced, paged model rotating about the exact
 * machine origin. It has no time-varying shader texture or second shell.
 * The large dark gaps deliberately break rotational symmetry. */
export function flyRing(b:Press,k:number) {
  const dyn=k===1,r=dyn?10.711:9.373;
  const inner=dyn?8.578:8.121,outer=dyn?12.539:10.067;
  const c=dyn?arc:lemon,amberLight=dyn?hot:amber;
  b.local(0,0,0,0,()=>{
    b.coat(iron,Skin.Rust).ring(0,-.196,0,inner,outer,1.426,256);
    b.coat(steel).ring(0,.413,0,inner-.131,inner+.624,.558,256);
    b.coat(black,Skin.Carbon).ring(0,.501,0,r-.41,r+.413,.367,256);
    b.light(amberLight,dyn?4.394:3.348).ring(0,.563,0,outer-.379,outer,.206,320);
    b.light(c,3.812).ring(0,.727,0,inner-.183,inner+.061,.198,320);
    b.coat(steel).ring(0,-.687,0,inner-.149,inner+.317,.462,256);
    b.light(c,2.061).ring(0,-.798,0,inner-.171,inner+.051,.262,256);
    b.light(amberLight,1.762).ring(0,-.126,0,inner-.048,inner+.113,.427,256);
  },quarter);
  const n=dyn?36:24;
  for(let j=0;j<n;j++) {
    const t=turn*j/n,d=turn/n*.5;
    const shoulder=dyn&&j%3===0,flare=j%6<2;
    b.coat(j%3===2?steel:j%5===0?oxide:azurite,Skin.Rust);
    sector(b,inner+.237,outer-.406,t-d*.937,t+d*.937,.881,.512,b.lod?4:9);
    if(shoulder) {
      b.light(hot,3.684);
      sector(b,r-.79,r+.838,t-.027,t+.039,1.187,.161,b.lod?3:7);
    } else {
      b.coat(black,Skin.Rubber);
      sector(b,inner+.486,inner+.769,t-d*.949,t+d*.949,1.164,.127,b.lod?3:7);
      b.light(flare?linen:c,flare?4.693:2.359);
      sector(b,inner+.571,inner+.668,t-d*.844,t+d*.844,1.251,.113,b.lod?4:8);
    }
    b.local(0,0,0,0,()=>{
      if(dyn) {
        b.coat(enamel,Skin.Serrated).box(0,11.916,1.041,1.484,.376,.412,.032);
        b.coat(0xdfd2ae,Skin.Decal,.049,Print.Barcode).panel(0,11.877,1.251,1.09,.247);
      }
      if(shoulder)return;
      const a=(inner+outer)*.5+.107,w=dyn?.682:.398;
      b.coat(iron,Skin.Rust).box(0,a,1.036,.614,w,.463,.027);
      b.coat(bronze,Skin.Rust).box(.017,a,1.268,.453,w*.857,.146,.046);
      if(flare)b.light(amberLight,3.111).box(.017,a,1.327,.225,w*.612,.091,.027);
      if(b.lod)return;
      for(const s of pair)bolt(b,s*.428,a,1.144,.058);
    },0,t-quarter);
  }
}

/** The secondary drive is a rim-driven, separately geared impeller.
 * Tapered sweeps reveal the hot face behind the copper. Never draw a
 * filled luminous disc across the slot. Heat escapes between the arms. */
export function drive(b:Press,k:number) {
  const n=11;
  b.local(0,0,0,0,()=>{
    b.coat(iron,Skin.Rust).ring(0,-.167,0,7.476,8.128,1.272,224);
    b.coat(black,Skin.Carbon).ring(0,.136,0,7.899,8.33,.941,256);
    b.light(hot,3.198).ring(0,.641,0,8.012,8.231,.277,256);
    b.coat(steel,Skin.Rust).ring(0,.125,0,2.749,3.599,1.568,176);
    b.light(arc,3.454).ring(0,.776,0,3.331,3.581,.414,176);
    b.coat(black,Skin.Rubber).ring(0,.497,0,2.918,3.307,1.139,176);
  },quarter);
  for(let j=0;j<n;j++) {
    const t=j*turn/n;
    const cuts=b.lod?6:18;
    const pin=(u:number,v:number,front:number)=>{
      const r=3.348+u*4.479;
      const a=t-.157*u-.354*u*u+v*(.245+.062*Math.sin(u*pi));
      const z=.073+.394*Math.sin(u*3.492)+.38*v+.323*front;
      return radial(r,a,z);
    };
    for(let i=0;i<cuts;i++) {
      const u=i/cuts,v=(i+1)/cuts;
      const a=pin(u,-.5,1),b1=pin(v,-.5,1),c=pin(v,.5,1),d=pin(u,.5,1);
      const e=pin(u,-.5,-1),f=pin(v,-.5,-1),g=pin(v,.5,-1),h=pin(u,.5,-1);
      b.coat(i%5===0?copper:oxide,Skin.Rust).quad(a,b1,c,d);
      b.coat(iron,Skin.Rust).quad(h,g,f,e);
      b.coat(steel,Skin.Carbon).quad(e,f,b1,a);
      b.coat(basalt,Skin.Panel).quad(h,d,c,g);
      b.coat(black,Skin.Rubber).link(a,b1,.125,.107,9);
      b.coat(bronze,Skin.Rust).link(c,d,.193,.18,10);
      b.light(j===3||j===7?linen:hot,2.883).link(pin(u,-.277,1.294),pin(v,-.277,1.294),.093,.089,9);
      if(i%4===1&&!b.lod) {
        b.coat(steel).link(pin(u,-.47,1.217),pin(u,.493,1.222),.065,.046);
        const p=pin(u,.369,1.311);
        bolt(b,p[0],p[1],p[2],.069);
      }
    }
    b.local(0,0,0,0,()=>{
      b.coat(iron,Skin.Panel).box(0,7.617,.533,1.761,.711,.821,.136);
      b.coat(zinc,Skin.Serrated).box(0,7.751,.931,1.341,.201,.127,.021);
      b.light(j%3===0?arc:hot,2.311).box(0,7.488,.941,1.237,.112,.126,.021);
      if(!b.lod)bolts(b,0,7.672,.947,.763,.199,.041);
    },0,t-.474-quarter);
  }
}

/** The bore of the dynamo is physically closed by the pressure hull.
 * A cast through the bars of the copper rotor hits that hull. The
 * sapphire centre bearing is static and has several luminous recesses. */
export function fluxHub(b:Press,k:number) {
  b.local(0,0,0,0,()=>{
    b.coat(iron,Skin.Rust).drum(0,-1.312,0,8.639,1.596,224,.231);
    b.coat(0xbb5426,Skin.Serrated,.453).ring(0,-.427,0,2.89,7.867,.238,224);
    for(let i=0;i<8;i++) {
      const r=3.412+i*.543;
      b.light(i===6?0xffbd50:i%3?0xff4a16:0xff8631,i===6?3.687:i%3?2.054:1.603)
        .ring(0,-.262,0,r,r+.327,.171,192);
      b.coat(oxide,Skin.Rust).ring(0,-.127,0,r-.048,r+.071,.238,192);
    }
    b.coat(enamel,Skin.Rust).lathe(0,0,0,[
      [0,-.993],[2.856,-.993],[2.879,1.761],[3.018,1.957],[3.001,2.146],
      [2.789,2.242],[2.613,2.773],[2.461,2.961],[1.937,3.059],
      [1.741,3.319],[1.261,3.568],[0,3.634],
    ],160);
    b.coat(black,Skin.Carbon).ring(0,2.976,0,1.967,2.511,.252,192);
    b.light(arc,3.389).ring(0,3.09,0,2.281,2.457,.189,192);
    b.coat(steel,Skin.Serrated).ring(0,3.366,0,1.611,1.901,.344,144);
    b.coat(black,Skin.Glass).drum(0,3.532,0,1.626,.389,144,.036);
    b.light(arc,4.631).drum(0,3.698,0,1.441,.123,144,.041);
    b.coat(0x284d5b,Skin.Glass,.614).drum(0,3.739,0,1.227,.173,144,.042);
    b.light(linen,5.194).ring(0,3.779,0,.961,1.123,.146,144);
    b.light(arc,2.337).drum(0,3.876,0,.798,.123,144,.042);
    b.coat(black,Skin.Carbon).drum(0,3.921,0,.471,.192,108,.044);
  },quarter);
  for(let j=0;j<32;j++)b.local(0,0,0,0,()=>{
    b.coat(basalt,Skin.Rust).box(0,5.41,-.054,.113,4.815,.151,.019);
    b.coat(iron,Skin.Rust).box(0,2.761,2.408,.318,.674,.761,.043);
    b.coat(copper,Skin.Rust).box(0,2.637,2.841,.221,.34,.111,.024);
    bolt(b,0,2.662,2.889,.064);
    if(j%2===0) {
      b.coat(iron,Skin.Panel).box(0,1.996,3.197,.245,.714,.42,.047);
      b.coat(steel).box(0,1.954,3.414,.171,.47,.093,.032);
      b.light(j%4===0?linen:arc,2.516).box(0,2.065,3.472,.134,.143,.059,.022);
    }
    if(b.lod)return;
    b.coat(coal,Skin.Rubber).link([-.12,2.915,1.994],[0,2.634,2.844],.082,.071,9);
    b.coat(steel).link([.12,2.918,1.986],[.011,2.699,2.918],.082,.071,9);
    if(j%4===2)b.coat(wax,Skin.Decal,.162,Print.Danger).panel(0,2.219,3.041,.421,.206);
  },0,j*turn/32);
}

/** The approach hoop has no inner, moving ring. Its larger clear
 * space is important: grapple landings pass through its lower chord.
 * In peripheral vision the projecting insulators resemble sun rays. */
export function heliostat(b:Press,k:number) {
  const warm=k===0;
  const c=warm?lemon:turquoise;
  const r=12.136;
  b.local(0,0,0,0,()=>{
    b.coat(iron,Skin.Rust).ring(0,0,0,r,r+1.476,1.177,288);
    b.coat(steel,Skin.Serrated).ring(0,.453,0,r+.4,r+1.217,.644,288);
    b.coat(black,Skin.Carbon).ring(0,.462,0,r-.156,r+.262,.513,288);
    b.light(c,3.258).ring(0,.632,0,r-.201,r+.076,.284,288);
    b.light(c,2.344).ring(0,-.511,0,r-.177,r+.751,.218,288);
    b.light(amber,2.779).ring(0,-.34,0,r+1.356,r+1.601,.394,288);
  },quarter);
  for(let j=0;j<34;j++)b.local(0,0,0,0,()=>{
    const long=j%5===0||j%7===1;
    b.coat(steel,Skin.Rust).box(0,r+.921,.731,1.011,1.419,.579,.099);
    b.coat(black,Skin.Slats).box(0,r+.918,.993,.821,1.021,.121,.026);
    if(long)b.light(c,2.794).box(0,r+.911,1.074,.279,.719,.131,.023);
    b.coat(oxide,Skin.Rust).box(.041,r+(long?2.281:1.842),0,long?.634:.437,long?2.442:1.183,1.427,.062);
    b.coat(warm?bronze:azurite,Skin.Panel).box(.047,r+1.814,.726,.467,1.143,.173,.021);
    const y=r+(long?3.277:2.164);
    b.coat(steel).box(.044,y,.068,.738,.394,1.583,.051);
    b.light(j%9===1?linen:amber,2.567).box(.042,y+.231,.092,.634,.106,1.491,.026);
    if(b.lod)return;
    for(const s of pair) {
      b.coat(iron,Skin.Rust).link([s*.746,r+1.427,-.127],[s*.192,y-.163,-.142],.121,.109,12);
      bolt(b,s*.367,r+1.193,1.057,.061);
    }
  },0,j*turn/34);
}

export function halo(w:District,q:Section,x:number,y:number,s:number,yaw:number,k:number) {
  const f=locate(q,x,y,s,yaw);
  const body=bearing(w,q,f,'heliostat',k,bronze,11.944,13.633,-.624,1.031);
  for(let i=0;i<34;i++) {
    const a=turn*i/34;
    const long=i%5===0||i%7===1;
    const tip=long?15.654:14.58;
    const L=13.49;
    const u=at(body,-Math.sin(a)*L,Math.cos(a)*L,0);
    const v=at(body,-Math.sin(a)*tip,Math.cos(a)*tip,0);
    const strut=part(w,body,[0,0,0,1,1,1],'pipe');
    strut.shape='mesh';strut.geometry=tubeShell([u,v],.486,8);
    strut.obstacle=false;
    if(i%4===1) {
      const dx=12.03*Math.sin(a);
      w.spill(q,x-dx*Math.cos(yaw),y+12.11*Math.cos(a),s-dx*Math.sin(yaw),k?arc:amber,61,10.7);
    }
  }
  return body;
}

export function machine(w:District,q:Section,x:number,y:number,s:number,k:number,yaw=0) {
  const dyn=k===1;
  const f=locate(q,x,y,s,yaw);
  const body=bearing(w,q,f,'collector',k,iron,dyn?12.61:10.095,dyn?16.821:12.884,
    -1.971,dyn?2.573:1.553);
  bearing(w,q,relative(f,0,0,.026),'flyRing',k,coal,dyn?8.387:7.934,dyn?12.511:10.076,
    -.986,1.413,dyn?.447:-.216);
  // Raised fin shoulders carry a sensor, hose and a recessed beacon.
  // Use a ring of occluders with real air between them.
  const count=dyn?42:32;
  for(let j=0;j<count;j+=2) {
    const a=turn*(j+.5)/count,r=dyn?16.031:12.081;
    const x0=(r+.792)*Math.cos(a),y0=(r+.792)*Math.sin(a);
    const shell=part(w,body,[x0,y0,-.717,1.384,1.384,3.074]);
    shell.shape='mesh';shell.geometry=tubeShell([at(f,x0,y0,2.208),at(f,x0,y0,-.832)],.741,10);
    shell.obstacle=false;
  }
  if(dyn) {
    const hub=setPiece(w,q,f,'fluxHub',k,enamel,[0,0,-1.26,17.287,17.287,1.563]);
    const shell=w.solids[hub.ownerId-1];
    shell.shape='mesh';shell.geometry=tubeShell([at(f,0,0,2.108),at(f,0,0,.151)],8.627,128);
    const bearingCase=part(w,hub,[0,0,1.329,5.762,5.762,3.863]);
    bearingCase.shape='mesh';bearingCase.geometry=tubeShell([at(f,0,0,.516),at(f,0,0,-3.234)],2.917,80);
    const cap=part(w,hub,[0,0,3.353,3.497,3.497,1.291]);
    cap.shape='mesh';cap.geometry=tubeShell([at(f,0,0,-2.731),at(f,0,0,-3.999)],1.747,64);
    bearing(w,q,relative(f,0,0,.879),'drive',k,copper,2.761,8.363,-.81,1.111,-.821);
    w.spill(q,x,y,s-4.199,arc,344,22);
    for(const d of pair) {
      w.emitter(q,'embers',x+d*5.82,y-3.311,s-1.373,amber,1.681);
      w.emitter(q,'steam',x+d*9.897,y-11.691,s-2.369,hot,2.768);
    }
  }
  const lamps=dyn?14:10;
  for(let j=0;j<lamps;j++) {
    const t=turn*(j+.477)/lamps,r=dyn?13.031:10.476;
    const dx=r*Math.cos(t),dy=r*Math.sin(t),off=dyn?2.879:1.739;
    w.light(q,x+dx*Math.cos(yaw)+Math.sin(yaw)*off,y+dy,
      s+dx*Math.sin(yaw)-Math.cos(yaw)*off,dyn?hot:amber,dyn?85:71,14.7);
  }
  return body;
}
