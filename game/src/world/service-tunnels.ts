/**
 * Shared inspection architecture, all pressed in one-to-one room
 * coordinates, not a row of repeated floor props. Ribs are formed to
 * 4.61 m, then the wall return continues up into the real ceiling.
 * The receiving chamber after a hook has no cross-beam in its throat.
 * No hanging fitting is attached to that missing bay.
 */
import {at,type District,type Section} from './blueprint';
import {Press,Skin} from './fabricator';
import {Print} from '../lighting/letterpress';
import {black,bolt,bolts,coal,copper,display,enamel,hatch,iron,lamp,
  mustard,oxide,pair,quarter,steel,wax,zinc} from './hardware';
import {locate,part,setPiece} from './landing';
import {layConduit,bundle} from './suspension';
import {fitPlenum} from './concourse';

const transfer=[0xff9653,0xff4511,0xcd4db2] as const;
const returnLamp=[0x8de9ff,0xffc340,0x928aff] as const;
const trim=[0xa56c34,0x823a29,0x653367] as const;
const mastic=0x161821;
const glass=0x0d141a;
const skin=0x435464;

/** A double haunch sits between every pair of switch cassettes.
 * The folded strut supports a twin cable tray and a re-lamped outer
 * blade. Weathering is carried under the footplate; it doesn't face
 * away from the room when the assembly is installed on the right.
 */
export function haunch(b:Press,k:number) {
  const c=transfer[k],p=trim[k];
  b.coat(iron,Skin.Rust).box(0,2.292,0,.476,4.58,.614,.051);
  b.coat(mastic,Skin.Rubber).box(0,2.316,.291,.436,4.501,.144,.032);
  b.coat(steel,Skin.Panel).box(0,.312,.114,.811,.624,.811,.049);
  b.coat(black,Skin.Carbon).box(0,.077,.112,.847,.147,.866,.018);
  b.coat(p,Skin.Rust).box(0,2.237,.3,.364,3.308,.236,.042);
  b.coat(black,Skin.Slats).box(0,2.332,.424,.227,3.098,.036,.014);
  b.light(c,1.811).box(.023,2.296,.444,.049,2.897,.039,.019);
  b.light(returnLamp[k],1.373).box(-.043,2.296,.444,.016,2.873,.028,.004);
  b.coat(mustard,Skin.Caution).panel(0,.347,.524,.712,.248,false);
  b.coat(wax,Skin.Decal,.073,Print.Serial).panel(-.039,.543,.524,.319,.093);
  b.coat(iron,Skin.Rust).box(0,4.471,.708,.782,.36,1.986,.044);
  b.coat(coal,Skin.Carbon).box(0,4.529,.886,.813,.142,1.731,.021);
  b.coat(p,Skin.Rust).link([0,3.657,.242],[0,4.414,1.538],.576,.326,0,.031);
  b.coat(steel).box(0,4.437,1.674,.633,.452,.227,.051);
  b.light(c,2.393).box(0,4.311,1.769,.454,.066,.111,.019);
  for(const side of pair) {
    b.coat(steel,Skin.Rust).box(side*.213,2.252,.273,.076,3.428,.33,.023);
    b.coat(oxide,Skin.Rust).link([side*.318,3.549,.319],[side*.318,4.266,1.618],
      .081,.081,14);
    b.coat(zinc).box(side*.247,.231,.527,.088,.36,.111,.014);
    b.coat(mastic,Skin.Rubber).box(side*.339,4.211,1.374,.116,.283,.546,.043);
    if(!b.lod) {
      b.coat(black,Skin.Rubber).cable([side*.371,4.307,1.546],
        [side*.237,3.194,.313],.38,.03,24,8);
      for(let i=0;i<8;i++) {
        const y=.718+i*.406;
        b.coat(copper,Skin.Rust).box(side*.225,y,.371,.052,.044,.214,.009);
        if(i%2===0)bolt(b,side*.227,y,.478,.023);
      }
    }
  }
  for(const u of [.936,2.642,3.638]) {
    b.coat(iron,Skin.Rust).box(0,u,.421,.473,.211,.141,.017);
    b.coat(zinc,Skin.Serrated).panel(0,u,.493,.257,.133,false);
    if(!b.lod)bolts(b,0,u,.499,.181,.058,.021);
  }
  b.coat(0x352823,Skin.Streak,0,k*5+17).panel(.039,.81,.534,.462,.636);
}

/** Three matching cassette finishes integrated with the switch
 * cabinets: transfer hoist, furnace plenum and acoustic baffle.
 * Lines on the strips are physical slots with a separate safety mesh.
 */
export function accessShutter(b:Press,k:number) {
  const power=transfer[k],edge=returnLamp[k],p=trim[k],warm=k===1;
  b.coat(iron,Skin.Rust).box(0,2.351,.003,4.783,4.701,.566,.097);
  b.coat(black,Skin.Rubber).box(.01,2.188,.274,4.461,4.121,.193,.049);
  b.coat(steel,Skin.Serrated).box(0,.118,.142,4.694,.236,.956,.036);
  b.coat(p,Skin.Rust).box(0,4.376,.281,4.719,.481,.771,.046);
  b.coat(iron,Skin.Panel).box(0,4.492,.687,4.332,.124,.081,.014);
  lamp(b,.412,4.276,.693,3.266,edge,2.86);
  const x=.034;
  for(const side of pair) {
    const u=side*1.058;
    b.coat(skin,Skin.Panel).box(u,2.098,.398,2.062,3.764,.117,.047);
    b.coat(glass,Skin.Carbon).box(u,2.614,.437,1.922,2.364,.099,.027);
    b.coat(p,Skin.Slats).box(u,2.65,.489,1.863,2.072,.063,.019);
    b.coat(mastic,Skin.Rubber).box(side*2.141,2.207,.427,.208,3.976,.159,.043);
    b.coat(steel,Skin.Rust).box(side*2.132,2.017,.521,.081,3.641,.061,.017);
    b.coat(copper,Skin.Rust).box(side*.031,2.271,.524,.033,3.423,.056,.013);
    for(let i=0;i<12;i++) {
      const y=1.703+.174*i;
      const lit=i%4===1&&k!==0;
      b.local(u,y,.539,0,()=>{
        b.coat(i%3===2?p:iron,warm?Skin.Rust:Skin.Alloy).box(0,0,0,1.763,.078,.174,.014);
        if(lit)b.light(power,i===5?2.621:1.591).box(0,-.047,.009,1.654,.022,.061,.007);
        if(k===2&&!b.lod) b.coat(zinc).box(side*.671,0,.097,.079,.053,.076,.012);
      },-.448);
    }
    hatch(b,u,.799,.456,1.811,.923,side>0?p:enamel,side===1?Print.Grid:Print.Barcode);
    b.coat(mustard,Skin.Caution).panel(u,1.329,.477,1.81,.151,false);
    b.coat(black,Skin.Rubber).box(u,.193,.516,1.913,.317,.261,.041);
    b.coat(steel,Skin.Serrated).box(u,.201,.642,1.763,.246,.063,.016);
    b.light(power,1.638).box(u,.221,.676,1.574,.036,.041,.014);
    b.coat(0x4b3633,Skin.Streak,0,34+k+side).panel(u+.224,.931,.657,1.046,1.382);
    if(b.lod)continue;
    for(let j=0;j<5;j++) {
      const y=.568+.773*j;
      b.coat(coal,Skin.Rubber).box(side*1.997,y,.558,.253,.174,.168,.014);
      b.coat(zinc).box(side*1.986,y,.632,.119,.104,.037,.008);
      bolt(b,side*1.978,y,.654,.039);
    }
    bolts(b,u,2.67,.63,.839,1.036,.029);
  }
  b.coat(black,Skin.Slats).box(x,3.992,.486,3.983,.244,.153,.025);
  b.coat(wax,Skin.Decal,.093,Print.Serial).panel(-1.14,3.972,.569,1.378,.196);
  for(let j=0;j<9;j++) {
    b.light(j===0?power:j<5?edge:0x70352d,j<4?1.844:.161)
      .box(1.786-.171*j,3.992,.578,.117,.072,.047,.013);
  }
  display(b,-1.676,4.336,.728,.751,.289,k===0?Print.Lift:k===1?Print.Impeller:Print.Sound,power,2.413);
}

export function shutter(w:District,q:Section,d:number,r:number,z:number,k:number,y=0) {
  const p=setPiece(w,q,locate(q,d*r,y,z,-d*quarter),'accessShutter',k,iron,
    [0,2.346,.172,4.791,4.692,.883]);
  part(w,p,[0,.127,.17,4.701,.254,.973]);
  part(w,p,[0,4.308,.542,4.741,.649,.696]);
  w.spill(q,d*(r-1.329),y+3.28,z,returnLamp[k],22.314,6.479);
}

export function rib(w:District,q:Section,d:number,r:number,z:number,k:number,y=0) {
  const p=setPiece(w,q,locate(q,d*r,y,z,-d*quarter),'haunch',k,trim[k],[0,2.304,.084,.558,4.608,.779]);
  part(w,p,[0,.32,.134,.886,.64,.924]);
  part(w,p,[0,4.459,.77,.828,.444,1.961]);
  for(let i=0;i<4;i++) {
    const x=(i+.5)*.25;
    part(w,p,[0,3.676+.724*x,.324+1.216*x,.687,.502,.38]);
  }
}

/** Each aisle carries two overhead hydraulic feeds, the live bus on
 * insulated spacers and a shallow loom between the service housings.
 * Each train of looms ends before a blind roller, not inside it.
 */
export function tunnelRoof(w:District,q:Section,k:number,spans:readonly number[],s0=0) {
  const top=k===0?5.15:6.3,slide=q.type==='slide';
  const n=q.length,h=q.width*.5;
  const bright=k===2?[5,7,5,4]:k?[2,0,6,2]:[2,4,6,2];
  for(let i=0;i<spans.length;i++) {
    const s=spans[i];
    fitPlenum(w,q,s,top-.457,bright[i%4]);
    for(const d of pair) {
      const x=d*(h-.67);
      const railHeight=top-.761;
      layConduit(w,q,[at(q,x,4.273,s+.216),at(q,x,railHeight,s+.216),
        at(q,x-d*.537,top-.387,s+.216),at(q,d*.26,top-.387,s+.216)],.114,iron,3);
      if(i%2===1)w.spill(q,d*(h-1.86),top-1.276,s,d<0?transfer[k]:returnLamp[k],34,8.263);
    }
  }
  for(const side of pair) {
    const r=h-.572;
    for(let j=0;j<3;j++) {
      const x=side*(r-j*.372),y=top-.389-.459*j*.5;
      const a=s0+.081,b=n-.081;
      // For the slide the body does not exceed Y=4.21. Leave the
      // high plenum above it: no pressure feed at ankle clearance.
      layConduit(w,q,[at(q,x,y+.127,a),at(q,x,y,a+.713),at(q,x,y,b-.753),at(q,x,y+.219,b)],
        j===0?.212:j===1?.119:.085,j===0?steel:j===1?oxide:copper,Math.ceil((b-a)/2.097));
    }
    for(let j=1;j<spans.length;j++) {
      const a=spans[j-1],b=spans[j];
      const x=side*(h-1.776);
      const sag=slide?.273:k===0?.22:.519;
      bundle(w,q,[x,top-.693,a+.628],[x+side*.173,top-.661,b-.598],sag,
        j%2?3:2,.062,.173);
    }
  }
  if(!slide&&k!==0) {
    const x=h-1.473;
    const s=spans[spans.length-1];
    bundle(w,q,[-x,top-.593,s],[x,top-.817,s+1.071],.664,4,.044,.126);
  }
}
