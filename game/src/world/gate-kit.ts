/**
 * The channel interlocks. The plates, hoist and electrical circuits are
 * different stock: replacing a blade must not remove the running rail
 * and switching an indicator must not require a second copy of the door.
 *
 * Common datums: 7 m clear span, sill at zero, header underside 5.06 m,
 * inspection side at +Z. The movable recipes stay within the depth of
 * the physical slab. Both sides are built: the reverse is visible from
 * the catwalks, from reflections and after the door has been opened.
 */
import { Print } from '../lighting/letterpress';
import type { Solid } from './blueprint';
import { Press,Skin,type Point } from './fabricator';
import { black,bolt,bolts,coal,copper,enamel,fan,handwheel,hatch,iron,mustard,oxide,
  pair,pi,quarter,rust,seam,steel,turn,union,wax,zinc } from './hardware';
import { lightbox } from './signs';
import { clearColour,gateColour,gateFamilies,gateWidths,paintCodes } from './locks';
import { podium } from './watch';

const tar=0x101923,linen=0xc5c3ac,warm=0xffac4d;
const styles=[
  {web:0x4b656c,rib:0x788383,edge:0xbe7022},
  {web:0xb2bfbe,rib:0x796960,edge:0xb14633},
  {web:0x3a4757,rib:0x635659,edge:0xcc8a32},
  {web:0x3f596a,rib:0x747468,edge:0xa96832},
] as const;

/** A little datum engraving. Separate strokes instead of reusing a
 * building number from an unrelated shop. The enamel face extends out
 * of the surrounding recess but never through its glass. */
function number(b:Press,n:number,x:number,y:number,z:number,scale:number,rgb:number) {
  const bars=[0x77,0x24,0x5d,0x6d,0x2e,0x6b,0x7b,0x25,0x7f,0x6f];
  for(let col=0;col<2;col++) {
    const mask=bars[col?n%10:Math.floor(n/10)%10];
    const px=x+(col-.5)*.676*scale;
    for(let i=0;i<7;i++) {
      if(!(mask&(1<<i))) continue;
      const wide=i%3===0;
      const u=wide?0:(i%3===1?-.222:.222);
      const v=wide?.47-i*.47/3:i<3?.232:-.232;
      b.coat(rgb,Skin.Panel,.038).box(px+u*scale,y+v*scale,z,
        (wide?.389:.078)*scale,(wide?.072:.371)*scale,.014,.004);
    }
  }
}

/** The inlaid stripes are clipped at both ends and continue over every
 * shutter hinge at exactly the same angle. No UV wrap on the outer edge. */
function warning(b:Press,x:number,y:number,z:number,w:number,h:number,invert=false) {
  b.coat(black,Skin.Rubber).box(x,y,z,w+.032,h+.036,.052,.011);
  b.coat(0xe69425,Skin.Panel).panel(x,y,z+.027,w,h,false);
  const step=Math.max(.196,h*.984),r=h*.831;
  for(let s=-w/2-r;s<w/2;s+=step) {
    const u=invert?-1:1,sw=step*.397,pz=z+.029;
    const pts:Point[]=[[s,-.5*h*u,pz],[s+sw,-.5*h*u,pz],[s+sw+r,h*.5*u,pz],[s+r,h*.5*u,pz]];
    // Clip the whole stripe, not merely its corners. A diagonal stripe
    // crossing a jamb has three or five vertices, not necessarily four.
    const clipped:Point[]=[];
    for(let j=0;j<4;j++) {
      const a=pts[j],d=pts[(j+1)%4];
      if(Math.abs(a[0])<=w/2) clipped.push([x+a[0],y+a[1],pz]);
      for(const f of pair) {
        const cut=f*w/2;
        if((a[0]-cut)*(d[0]-cut)>=0) continue;
        const ratio=(cut-a[0])/(d[0]-a[0]);
        clipped.push([x+cut,y+a[1]+ratio*(d[1]-a[1]),pz]);
      }
    }
    b.coat(tar,Skin.Panel);
    if(invert) clipped.reverse();
    for(let j=1;j+1<clipped.length;j++) {
      const [a,d,e]=[clipped[0],clipped[j],clipped[j+1]];
      const area=(d[0]-a[0])*(e[1]-a[1])-(d[1]-a[1])*(e[0]-a[0]);
      if(area>1e-8) b.tri(a,d,e);
    }
  }
}

/** The bearing reads as a stack of rings at high glancing angles.
 * Circumferential stop dogs only occur on the inspection side. */
function bearing(b:Press,x:number,y:number,z:number,r:number,k:number) {
  const n=k?44:32;
  b.local(x,y,z,0,()=>{
    b.coat(seam,Skin.Rubber).drum(0,-.053,0,r,.124,n,.012);
    b.coat(zinc).ring(0,.018,0,r*.743,r*.963,.078,n);
    b.coat(k?copper:rust,Skin.Rust).ring(0,.066,0,r*.638,r*.766,.054,n);
    b.coat(iron,Skin.Panel).drum(0,.043,0,r*.617,.089,n,.017);
    b.coat(steel).drum(0,.092,0,r*.418,.078,10,.013);
    b.coat(coal).drum(0,.134,0,r*.159,.011,8);
    if(b.lod) return;
    for(let i=0;i<8;i++) {
      const u=i*turn/8;
      b.coat(iron).drum(Math.sin(u)*r*.874,.073,Math.cos(u)*r*.874,r*.055,.045,6);
    }
    b.coat(tar).box(0,.141,0,r*.711,.015,.027,.004);
    b.coat(linen,Skin.Ceramic).box(-r*.303,.149,0,r*.124,.009,.023);
  },quarter);
}

function jamb(b:Press,k:number,id:number) {
  const family=gateFamilies[id],paint=paintCodes[id];
  const x=k*4.192;
  const delta=(v:number)=>x+k*v;
  b.coat(iron,Skin.Rust).box(x,2.844,0,1.37,5.665,1.108,.064);
  b.coat(paint,Skin.Panel).box(x,.304,0,1.428,.608,1.779,.052);
  b.coat(black,Skin.Rubber).box(x,.121,0,1.451,.116,1.804,.03);
  b.coat(steel).box(x,.49,0,1.449,.079,1.781,.011);
  for(const sign of pair) {
    const z=sign*.567;
    b.coat(coal,Skin.Rubber).box(delta(-.199),2.943,z,.776,4.624,.152,.042);
    b.coat(steel).box(delta(-.619),2.813,z,.119,4.893,.233,.022);
    b.coat(paint,Skin.Rust).box(delta(.201),2.862,z,.823,4.699,.203,.041);
    b.coat(iron).box(delta(.393),2.861,z+sign*.098,.438,4.687,.144,.031);
    b.coat(zinc).box(delta(-.462),2.95,z+sign*.093,.074,4.694,.091,.014);
    b.coat(black,Skin.Slats).box(delta(-.327),2.864,z+sign*.089,.236,4.26,.116,.017);
    b.coat(steel).box(delta(-.189),2.864,z+sign*.144,.069,4.287,.043,.009);
    if(sign<0) continue;
    for(let i=0;i<4;i++) {
      const y=1.101+i*1.137;
      b.coat(iron,Skin.Panel).box(delta(.242),y,.717,.721,1.062,.142,.036);
      b.coat(black,Skin.Rubber).panel(delta(.232),y+.022,.789,.553,.794);
      b.coat(i===0||i===3?paint:enamel,Skin.Panel).box(delta(.235),y+.016,.797,.515,.741,.049,.019);
      for(const dir of pair) {
        b.coat(steel).box(delta(.252),y+dir*.447,.791,.561,.081,.085,.012);
      }
      if(i===0||i===3) {
        warning(b,delta(.235),y,.831,.476,.217,k<0);
        if(!b.lod) bolts(b,delta(.235),y+.019,.843,.211,.301,.02);
      } else if(i===1) {
        hatch(b,delta(.217),y,.83,.443,.557,paint,Print.Danger);
      } else {
        b.coat(copper,Skin.Rust).drum(delta(.257),y,.862,.081,.672,14,.009);
        for(const a of pair) b.coat(steel).drum(delta(.257),y+a*.24,.868,.111,.067,14);
      }
    }
  }
  for(const side of pair) {
    const z=side*.848;
    b.coat(seam,Skin.Rubber).box(x,.294,z,1.181,.228,.084,.029);
    b.coat(styles[family].edge,Skin.Caution).box(x,.293,z+side*.047,1.139,.19,.036,.008);
  }
  const pipe=delta(.616);
  b.coat(family===3?copper:zinc,Skin.Rust).drum(pipe,3.053,.637,.096,4.817,16);
  for(const y of [1.069,2.587,4.493]) {
    b.coat(coal,Skin.Rubber).drum(pipe,y,.638,.121,.124,14);
    b.coat(iron).box(pipe,y,.72,.314,.089,.122,.022);
  }
  if(!b.lod) {
    for(const dir of pair) bolt(b,delta(dir*.593),.29,.93,.047);
    b.coat(coal,Skin.Rubber).conduit([[pipe,4.691,.743],[pipe,5.252,.743],
      [delta(.143),5.252,.823],[delta(.142),5.839,.823]],.047,.171,12,6);
    for(let i=0;i<29;i++) {
      const y=.701+i*.147;
      b.coat(i%5===0?wax:zinc).panel(delta(-.509),y,.682,i%5===0?.057:.034,.009);
    }
  }
}

/** Fleet-standard superstructure above the sill. The leaf moves through
 * a slot between two separate flanges, then parks between the open rails. */
function hoist(b:Press,id:number) {
  const finish=id===13,family=gateFamilies[id],paint=paintCodes[id];
  b.coat(iron,Skin.Rust).box(0,5.897,0,9.916,1.671,1.021,.064);
  for(const side of pair) {
    const z=.614*side;
    b.coat(coal,Skin.Rubber).box(0,5.841,z,9.83,1.387,.196,.037);
    for(const j of pair) {
      const y=5.887+j*.694;
      b.coat(paint,Skin.Panel).box(0,y,z,9.993,.244,.336,.046);
      b.coat(steel,Skin.Rust).box(0,y+j*.074,z+side*.168,10.014,.087,.06,.012);
    }
    b.coat(black,Skin.Glass).box(0,5.821,z+side*.087,3.396,1.013,.127,.034);
    for(const k of pair) {
      b.coat(paint,Skin.Panel).box(k*2.966,5.852,z+side*.061,2.339,1.091,.172,.041);
      b.coat(iron).box(k*4.401,5.81,z+side*.054,.909,1.251,.242,.074);
      if(side>0) {
        const x=k*3.034;
        warning(b,x,5.37,.771,2.104,.131,k<0);
        for(let i=0;i<4;i++) b.coat(steel).box(k*(2.159+i*.516),6.227,.79,.367,.059,.066,.014);
        if(k<0) number(b,id+1,x,5.865,.78,.529,linen);
        else {
          const sign=[58,56,30,90,23,87,26,90,64,30,26,26,90,30][id];
          lightbox(b,sign,x,5.867,.663,1.842,.599,0xd1e5e5,.873,false);
        }
        bearing(b,k*4.39,5.836,.84,.399,family%2);
      } else b.coat(steel,Skin.Slats).box(k*3.008,5.813,-.779,1.762,.707,.056,.005);
    }
  }
  for(const k of pair) {
    const x=k*4.184;
    b.coat(paint,Skin.Rust).box(x,6.939,0,1.187,.434,1.018,.064);
    b.coat(coal,Skin.Rubber).box(x,7.116,0,1.208,.114,1.099,.014);
    if(finish) continue;
    for(const a of pair) {
      b.coat(steel).box(k*3.552,8.44,a*.482,.167,3.888,.151,.019);
      b.coat(iron,Skin.Rust).box(k*3.682,8.44,a*.434,.184,3.994,.304,.027);
    }
    b.coat(paint,Skin.Rust).box(k*3.897,8.567,0,.306,3.484,1.217,.061);
    b.coat(zinc).drum(k*4.149,8.691,.211,.094,3.219,18);
    for(let m=0;m<4;m++) b.coat(iron).box(k*3.934,7.116+m*.976,.013,.653,.131,1.261,.019);
    b.coat(paint,Skin.Panel).box(k*3.901,10.249,0,.819,.653,1.396,.057);
    bearing(b,k*3.916,10.262,.71,.267,1);
    if(!b.lod) for(const j of pair) {
      b.coat(coal,Skin.Rubber).cable([k*3.92,9.947,j*.531],[k*3.693,7.172,j*.681],.613,.049,12,8);
    }
  }
  if(finish) return;
  b.coat(iron,Skin.Rust).box(0,10.569,0,8.769,.346,1.102,.052);
  for(const k of pair) {
    b.coat(steel,Skin.Rust).box(0,10.662,k*.52,8.759,.112,.187,.022);
    b.local(k*2.714,10.302,.23,0,()=>{
      b.coat(iron,Skin.Rust).drum(0,0,0,.359,1.158,32,.023);
      for(const v of pair) b.coat(steel).drum(0,v*.486,0,.406,.141,28,.018);
      if(!b.lod) for(let j=0;j<10;j++)
        b.coat(coal,Skin.Rubber).drum(0,(j-4.5)*.084,0,.377,.061,30);
    },0,quarter);
    for(const x of [2.426,2.592,2.79,2.966]) {
      b.coat(tar,Skin.Rubber).box(k*x,8.373,-.163,.043,3.616,.043);
    }
  }
  if(!b.lod) {
    b.coat(coal,Skin.Rubber).cable([-3.618,10.315,-.424],[3.62,10.307,-.431],.641,.052,26,7);
    b.coat(oxide,Skin.Rust).cable([-3.731,10.312,-.457],[1.646,10.348,-.453],.337,.023,24,7);
  }
}

/** Blank-off wings adapt to the width and treatment of the actual arena.
 * Vents, reel housings and the louvred transformer clamp to a common H beam. */
function wing(b:Press,id:number,side:number) {
  const start=4.829,total=gateWidths[id]/2-start,slots=Math.max(2,Math.ceil(total/2.458));
  const width=total/slots,f=gateFamilies[id],paint=paintCodes[id];
  const mid=side*(start+total/2);
  b.coat(seam,Skin.Rust).box(mid,2.844,-.071,total,5.714,.427,.018);
  for(let i=0;i<slots;i++) {
    const x=side*(start+width*(i+.5));
    const tone=(id+i+(side>0?1:0))%5;
    b.coat(paint,Skin.Panel).box(x,2.813,.164,width-.099,5.503,.118,.043);
    b.coat(steel,Skin.Rust).box(x-side*(width*.5),2.782,.075,.147,5.629,.573,.019);
    b.coat(tar,Skin.Rubber).box(x,2.626,.218,width-.389,3.968,.076,.023);
    b.coat(f===1?linen:iron,f===1?Skin.Ceramic:Skin.Slats).box(x,2.639,.254,width-.491,3.84,.043,.013);
    b.coat(steel,Skin.Rust).box(x,.545,.277,width-.128,.262,.202,.028);
    b.coat(iron,Skin.Panel).box(x,4.898,.278,width-.2,.578,.18,.02);
    if(tone===1||tone===4) {
      const r=Math.min(.435,width*.263);
      fan(b,x,3.366,.284,r,paint);
      hatch(b,x,1.49,.294,width*.514,.814,f===0?oxide:enamel,Print.Vent);
    } else if(f===2||tone===3) {
      for(const k of pair) b.coat(styles[f].edge,Skin.Rust).link(
        [x+k*(width*.5-.23),.842,.312],[x-k*(width*.5-.23),4.472,.312],.108,.128,0,.018);
      b.coat(paint,Skin.Panel).box(x,2.651,.378,width*.614,.628,.145,.023);
      b.coat(linen,Skin.Decal,.047,Print.Freight).panel(x,2.647,.456,width*.508,.497);
    } else {
      for(const k of pair) {
        const u=x+k*width*.169;
        b.coat(k>0?iron:copper,Skin.Rust).drum(u,2.511,.333,.079,3.741,14,.014);
        if(!b.lod) for(const y of [1.371,3.694]) union(b,u,y,.335,.083,false);
      }
      if(i===0) handwheel(b,x,2.819,.454,.204,mustard);
    }
    if(!b.lod) {
      for(let j=0;j<8;j++) b.coat(j===1?linen:steel).box(x+(j-3.5)*width*.093,4.884,.387,.068,.337,.041,.013);
      for(const a of pair) bolt(b,x+a*(width/2-.184),.568,.391,.027);
      b.coat(tar,Skin.Streak,.023,i+id).panel(x,4.396,.306,width*.687,.847);
    }
  }
  for(const s of pair) {
    b.coat(iron,Skin.Rust).box(mid,5.487,s*.298,total,.334,.181,.026);
    b.coat(zinc).box(mid,5.624,s*.317,total,.041,.193,.014);
    b.coat(paint,Skin.Rust).box(mid,2.659,s*.337,total,.064,.091,.014);
  }
  if(!b.lod) {
    for(let i=0;i<3;i++) {
      b.coat(i===2?oxide:coal,Skin.Rubber).cable([side*4.846,5.423,.511],
        [side*(start+total-.127),5.421,.449],.328+i*.153,.019+i*.009,18,7);
    }
  }
}

export function gateHeader(b:Press,id:number) {
  for(const k of pair) {
    jamb(b,k,id);
    if(id!==13) wing(b,id,k);
  }
  hoist(b,id);
}

/** Four closure mechanisms: a ribbed customs shutter; a ceramic pressure
 * plug; open rebar in a conductor lattice; and a slotted flood barrier.
 * A shared rubber toe and roller guides make the stopping plane legible. */
function roller(b:Press) {
  b.coat(tar,Skin.Rubber).box(0,2.677,-.081,6.899,4.476,.177);
  for(let i=0;i<15;i++) {
    const y=.561+i*.303;
    b.coat(i%4===0?0x536570:0x415360,Skin.Rust).box(0,y,.036,6.837,.283,.226,.037);
    b.coat(steel).box(0,y+.114,.162,6.844,.027,.034,.007);
    if(!b.lod) {
      b.coat(iron,Skin.Slats).panel(0,y+.016,.153,6.341,.093,false);
      for(const s of pair) b.coat(black,Skin.Rubber).box(s*3.277,y,.157,.169,.156,.032,.008);
    }
  }
  for(const s of pair) {
    b.coat(styles[0].edge,Skin.Rust).link([s*3.288,.383,.176],[s*.39,2.598,.175],.221,.126,0,.019);
    b.coat(iron,Skin.Rust).link([s*3.292,4.886,.183],[s*.4,2.59,.184],.206,.11,0,.021);
    b.coat(iron,Skin.Panel).box(s*2.75,2.57,.224,.388,4.329,.116,.044);
    for(const y of [.812,2.539,4.314]) {
      b.coat(steel).box(s*2.75,y,.274,.53,.275,.077,.02);
      b.coat(black,Skin.Rubber).panel(s*2.75,y,.317,.32,.081);
      if(!b.lod) for(const a of pair) bolt(b,s*2.75+a*.19,y,.316,.03);
    }
  }
  b.coat(iron,Skin.Panel).box(0,2.572,.191,6.709,.283,.166,.028);
  b.coat(0xc7cbc4,Skin.Decal,.017,Print.Freight).panel(-1.654,3.766,.157,1.658,.829);
}
function pressure(b:Press) {
  b.coat(black,Skin.Rubber).box(0,2.593,-.057,6.781,4.641,.227,.051);
  for(const s of pair) {
    b.coat(0x949d99,Skin.Ceramic).box(s*1.708,2.672,.026,3.365,4.433,.19,.071);
    for(let i=0;i<4;i++) {
      const y=1.021+i*1.051;
      const x=s*(i===0||i===3?1.774:2.331);
      const w=i===0||i===3?2.841:1.709;
      b.coat(i===1?0x7d8f93:0xb6c1ba,Skin.Ceramic).box(x,y,.139,w,.989,.148,.057);
      b.coat(iron).box(x+s*w*.38,y,.22,.153,.547,.069,.02);
      b.coat(i%2===0?0xce5235:0x3d535b,Skin.Panel).box(x-s*w*.243,y,.219,w*.176,.09,.046,.012);
      if(!b.lod) b.coat(0x263d47,Skin.Decal,.03,Print.Barcode).panel(x,y-.228,.216,.482,.243);
    }
    b.coat(oxide,Skin.Rust).box(s*3.267,2.611,.221,.161,4.416,.188,.035);
  }
  b.local(0,2.57,.173,0,()=>{
    b.coat(iron,Skin.Rust).drum(0,0,0,1.389,.186,64,.04);
    b.coat(steel).ring(0,.088,0,1.231,1.418,.121,64);
    b.coat(oxide,Skin.Panel).ring(0,.14,0,1.069,1.141,.054,64);
    b.coat(black,Skin.Rubber).drum(0,.119,0,.946,.087,48,.021);
    for(let i=0;i<12;i++) b.local(0,.131,0,i*turn/12,()=>{
      b.coat(steel).box(0,0,1.198,.122,.063,.368,.023);
      b.coat(zinc).drum(0,.034,1.264,.051,.031,6);
    });
  },quarter);
}
function induction(b:Press) {
  for(let i=-5;i<=5;i++) {
    const x=i*.599;
    b.coat(steel,Skin.Rust).box(x,2.579,.023,.221,4.791,.287,.049);
    b.coat(iron,Skin.Slats).box(x,2.572,.157,.136,4.723,.039,.009);
    for(const y of [.586,2.614,4.651]) {
      b.coat(iron,Skin.Panel).box(x,y,.044,.333,.431,.37,.032);
      b.coat(0xb27329,Skin.Caution).box(x,y-.062,.232,.229,.121,.041,.007);
    }
  }
  // Two interleaved weaves, physically separated from the vertical bars.
  for(const dir of pair) for(let i=-13;i<=13;i++) {
    const t=.442*i,lo=Math.max(-3.41,t-2.353),hi=Math.min(3.41,t+2.353);
    if(hi-lo<.04) continue;
    const z=-.178+dir*.032;
    b.coat(steel,Skin.Rust).link([lo,2.601+dir*(lo-t),z],[hi,2.601+dir*(hi-t),z],.044,.048,0,.007);
  }
  for(const y of [.926,2.501,4.212]) {
    b.coat(iron,Skin.Panel).box(0,y,.231,6.799,.229,.073,.018);
    b.coat(black,Skin.Rubber).box(0,y,.271,6.776,.099,.026,.006);
  }
}
function flood(b:Press) {
  b.coat(seam,Skin.Rubber).box(0,2.662,-.106,6.911,4.579,.189,.033);
  for(let i=0;i<6;i++) {
    const y=.786+.734*i;
    const paint=i%3===2?0x536b7e:0x364859;
    b.coat(paint,Skin.Panel).box(0,y,.053,6.848,.703,.302,.054);
    b.coat(black,Skin.Rubber).box(0,y-.157,.202,6.49,.152,.028,.009);
    for(const s of pair) {
      b.coat(steel).box(s*1.928,y+.126,.217,2.343,.165,.047,.011);
      b.coat(paint,Skin.Slats).panel(s*1.924,y+.131,.246,2.106,.124,false);
      b.coat(zinc).box(s*3.232,y-.157,.237,.191,.153,.081,.019);
    }
  }
  for(const y of [1.187,3.988]) {
    b.local(0,y,.233,0,()=>{
      b.coat(steel).drum(0,0,0,.099,6.624,18);
      for(const s of pair) {
        b.coat(copper,Skin.Rust).drum(0,s*2.579,0,.127,1.186,18,.017);
        for(const p of [2.018,3.123]) b.coat(iron).drum(0,s*p,0,.147,.081,16);
      }
    },0,quarter);
  }
  b.coat(0xe8dcbd,Skin.Decal,.011,Print.Vent).panel(1.945,2.532,.246,1.803,.828);
}
export function gateLeaf(b:Press,family:number) {
  const style=styles[family];
  [roller,pressure,induction,flood][family](b);
  for(const s of pair) {
    b.coat(style.rib,Skin.Rust).box(s*3.407,2.531,-.017,.259,5.219,.671,.052);
    b.coat(iron,Skin.Panel).box(s*3.379,2.546,.319,.209,5.201,.089,.018);
    b.coat(steel).box(s*3.258,2.582,.302,.078,4.994,.062,.021);
    b.coat(style.web,Skin.Panel).box(0,2.532+s*2.391,0,6.933,.346,.629,.045);
    b.coat(tar,Skin.Rubber).box(0,2.53+s*2.559,.011,6.942,.115,.617,.021);
    b.coat(steel).box(0,2.545+s*2.246,.067,6.751,.129,.633,.029);
    warning(b,0,2.532+s*2.411,.318,6.626,.221,s>0);
    for(const y of [.703,2.634,4.417]) {
      b.coat(iron,Skin.Rust).box(s*3.356,y,.293,.269,.483,.112,.019);
      if(!b.lod) bolts(b,s*3.351,y,.351,.068,.171,.021);
    }
    b.coat(iron,Skin.Rust).link([s*3.277,.438,-.247],[s*.113,2.546,-.246],.159,.137,0,.022);
    b.coat(steel,Skin.Rust).link([s*3.277,4.786,-.247],[s*.113,2.546,-.246],.159,.137,0,.021);
    b.coat(iron).box(s*2.533,2.441,-.233,.119,4.288,.163,.029);
  }
  b.coat(iron,Skin.Rust).box(0,2.575,.279,1.506,1.513,.124,.058);
  b.coat(black,Skin.Glass).box(0,2.575,.343,1.373,1.388,.046,.026);
  b.coat(iron,Skin.Panel).box(0,2.578,-.247,2.671,.575,.176,.037);
  b.local(0,2.579,-.343,pi,()=>{
    b.coat(linen,Skin.Decal,.053,Print.Danger).panel(0,0,0,.992,.495);
  });
  for(const k of pair) {
    b.coat(steel).box(k*.713,2.579,.34,.084,1.362,.077,.017);
    if(!b.lod) for(const sign of pair) bolt(b,k*.712,2.577+sign*.583,.379,.028);
  }
}

/** A physical red shackle and a separated keyhole. In the live state
 * the interlock is replaced by two upward route chevrons. Each active
 * cover is metered by the practical light field under its own owner ID. */
function shackle(b:Press,x:number,y:number,z:number,r:number,green:boolean) {
  const rgb=green?clearColour:gateColour;
  b.local(x,y,z,0,()=>{
    if(green) {
      for(const k of pair) for(const n of [-.281,.312]) {
        b.light(rgb,4.391).link([k*r*.701,(n-.227)*r,0],[0,(n+.199)*r,0],r*.177,r*.176,0,.024);
      }
      return;
    }
    const p:Point[]=[[-.41*r,.032*r,0]];
    const count=b.lod?8:18;
    for(let i=0;i<=count;i++) p.push([-.41*r*Math.cos(i*pi/count),(.38+.417*Math.sin(i*pi/count))*r,0]);
    p.push([r*.41,r*.021,0]);
    b.light(rgb,5.47).tube(p,.084*r,12);
    b.light(rgb,4.42).box(0,-r*.299,0,1.252*r,.887*r,.14*r,.054*r);
    b.coat(tar,Skin.Glass).box(0,-r*.411,.077*r,.131*r,.392*r,.036*r,.013*r);
    b.local(0,-r*.217,.087*r,0,()=>b.coat(black).drum(0,0,0,r*.162,r*.043,22),quarter);
  });
}
export function gateSignal(b:Press,k:number) {
  const on=!!(k%2),finish=k>=2,rgb=on?clearColour:gateColour;
  shackle(b,0,5.818,.824,.529,on);
  for(const s of pair) {
    for(let i=0;i<4;i++) {
      const x=s*(.619+i*.249);
      b.light(rgb,i===3?2.26:3.567).box(x,5.828,.812,.139,.304+i*.067,.036,.011);
    }
    b.light(rgb,4.825).box(s*3.863,2.863,.742,.119,3.914,.057,.013);
    b.light(rgb,3.023).box(s*3.863,2.863,-.743,.119,3.914,.057,.012);
    for(let j=0;j<9;j++) {
      const y=1.102+j*.441;
      b.coat(iron).box(s*3.863,y,.772,.196,.029,.041,.007);
    }
    b.light(rgb,2.843).box(s*2.852,5.187,.79,1.842,.063,.044,.013);
    b.light(rgb,2.049).box(s*2.852,5.181,-.792,1.842,.063,.045,.011);
    if(!on&&!finish) {
      for(let j=0;j<3;j++) {
        const x=s*(1.064+j*.424);
        for(const a of pair)
          b.light(rgb,2.958).link([x+s*.266,2.576+a*.384,.394],[x,2.576,.394],.083,.061,0,.014);
      }
      for(const h of [1.332,3.884]) b.light(rgb,2.323).box(s*2.594,h,.396,1.198,.038,.028,.011);
    } else if(on&&!finish) {
      for(let n=0;n<3;n++) {
        const z=.616+n*.571;
        b.light(rgb,2.447).link([s*1.184,.038,z+.441],[0,.038,z],.097,.023,0,.006);
      }
    }
  }
  if(!on&&!finish) shackle(b,0,2.577,.414,.654,false);
}

/** A protected service pedestal, including the gasketed rear cover that
 * characters physically stand behind. The opposite half is a supported
 * platform, not a floating firing marker or a step into thin air. */
export function gatePost(b:Press,k:number) {
  const side=k%2?1:-1,precision=k>1;
  const {width:w,height:h,depth:d,postWidth:pw,postDepth:pd,postHeight:ph}=podium;
  const paint=precision?0x687789:0x586663,edge=precision?0x81cad4:0xc88938;
  b.coat(iron,Skin.Rust).box(0,h*.487,0,w-.067,h*.831,d-.05,.054);
  b.coat(steel).box(0,h-.061,0,w,.121,d,.034);
  b.coat(tar,Skin.Rubber).box(0,.061,0,w-.021,.093,d-.097,.022);
  b.coat(enamel,Skin.Grate).patch(-side*.648,h+.003,.037,1.716,1.929,false);
  b.coat(edge,Skin.Caution).patch(0,h+.007,-.962,w-.193,.172,false);
  for(const j of pair) {
    b.coat(black,Skin.Slats).box(0,.147,j*1.083,w-.252,.137,.042,.009);
    b.coat(zinc).box(j*1.522,.151,0,.131,.255,d,.017);
    for(let i=0;i<5;i++) {
      b.coat(steel,Skin.Rust).box((i-2)*.672,.172,j*1.084,.193,.209,.044,.011);
      if(!b.lod) for(const s of pair)
        bolt(b,j*1.531,h+.003,s*(.307+.124*i),.018,true);
    }
  }
  b.local(side*podium.postX,h,podium.postZ,0,()=>{
    b.coat(iron,Skin.Rust).box(0,ph/2,0,pw,ph,pd-.093,.064);
    b.coat(steel).box(0,ph-.064,0,pw,.128,pd,.037);
    for(const a of pair) {
      b.coat(seam,Skin.Rubber).box(a*.676,ph/2,0,.143,ph-.093,pd,.031);
      b.coat(paint,Skin.Panel).box(0,1.122,a*.151,1.251,2.106,.138,.056);
      b.coat(steel).box(a*.484,.163,0,.311,.329,.469,.031);
      b.coat(zinc,Skin.Rust).box(a*.454,1.118,.196,.087,1.726,.074,.017);
    }
    b.coat(black,Skin.Slats).box(0,1.636,.227,.738,.56,.038,.013);
    b.coat(0x626d70,Skin.Panel).box(0,.77,.221,.724,.794,.037,.017);
    b.coat(wax,Skin.Decal,.217,Print.Danger).panel(0,.803,.242,.663,.338);
    for(let i=0;i<6;i++) b.coat(steel).box(0,1.419+i*.084,.243,.719,.026,.023,.008);
    b.coat(edge,Skin.Caution).box(0,2.111,.217,1.156,.126,.061,.01);
    const pilot=precision?0x65e2f4:warm;
    b.light(pilot,1.971).box(0,1.249,.228,.646,.056,.04,.011);
    for(const k of pair) {
      b.coat(copper,Skin.Rust).box(k*.59,1.192,.223,.073,1.774,.032,.007);
      b.coat(black,Skin.Rubber).box(k*.459,1.329,.235,.064,1.394,.023,.008);
      b.light(pilot,1.638).box(k*.459,1.336,.245,.029,1.299,.017,.006);
      for(let i=0;i<3;i++) {
        const y=.621+.477*i;
        b.coat(zinc).box(k*.543,y,.241,.226,.068,.04,.011);
        bolt(b,k*.541,y,.26,.019);
      }
      b.local(k*(pw*.5+.003),ph*.5,0,k*quarter,()=>{
        b.coat(enamel,Skin.Rust).panel(0,0,0,.339,ph-.143,false);
        b.coat(black,Skin.Rubber).panel(-.049,.029,.003,.129,ph-.366,false);
        b.light(pilot,1.516).panel(-.046,.097,.006,.051,ph-.583);
        b.coat(edge,Skin.Caution).panel(.081,-.019,.006,.093,ph-.268,false);
      });
    }
    b.coat(0x463632,Skin.Streak,0,143+k).panel(-.069,.479,.246,.619,.278);
    // Door return for the reverse aisle. Keep the hinge, grommets,
    // louvres and maintenance strips inside the depth of the existing
    // cover cabinet; no change to the narrow service strip behind it.
    b.local(0,1.135,-.196,pi,()=>{
      b.coat(iron,Skin.Panel).box(0,0,0,1.131,1.836,.053,.018);
      b.coat(black,Skin.Slats).panel(0,.418,.027,.818,.591,false);
      b.coat(linen,Skin.Decal,.114,Print.Barcode).panel(.143,-.414,.028,.439,.197);
      b.coat(steel,Skin.Panel).box(-.258,-.407,.027,.279,.269,.008,.003);
      b.coat(wax,Skin.Decal,.166,Print.Service).panel(-.258,-.409,.032,.237,.19);
      b.coat(seam,Skin.Rubber).box(0,.019,.028,.817,.109,.009,.003);
      b.light(pilot,1.471).box(0,.019,.033,.721,.047,.009,.004);
      b.coat(edge,Skin.Caution).panel(0,-.693,.028,.871,.097,false);
      for(const t of pair) {
        b.coat(zinc,Skin.Rust).box(t*.462,.028,.028,.039,1.646,.014,.005);
        b.coat(edge,Skin.Mark,.113).box(t*.522,.129,.031,.041,.827,.009,.003);
        b.coat(steel).box(0,t*.817,.027,.853,.047,.014,.003);
      }
      if(b.lod)return;
      for(let j=0;j<7;j++) {
        const y=.194+j*.073;
        b.coat(j%2?zinc:steel,Skin.Rust).box(0,y,.029,.798,.019,.015,.006);
        b.coat(iron).box(0,y-.017,.031,.798,.017,.011,.003);
      }
      for(const t of pair) {
        for(let j=0;j<3;j++) {
          const y=t*(.263+j*.236);
          b.coat(steel,Skin.Rust).box(-.491,y,.029,.132,.08,.017,.007);
          b.coat(zinc).box(-.491,y+.017,.036,.12,.019,.008,.004);
          bolt(b,.466,y,.035,.019);
          bolt(b,-.435,y,.036,.017);
        }
        for(let j=0;j<4;j++) {
          const x=t*(.11+j*.068);
          b.coat(j===1?edge:enamel,Skin.Mark,.191).box(x,-.139,.029,.049,.063,.009,.003);
        }
      }
      b.coat(oxide,Skin.Streak,0,51+k).panel(.128,-.563,.03,.411,.193);
      bolts(b,0,0,.032,.494,.846,.019);
    });
    if(!b.lod) {
      bolts(b,0,.773,.244,.308,.331,.024);
      b.coat(black,Skin.Rubber).box(0,.304,.214,.793,.116,.038,.009);
      b.coat(edge,Skin.Decal,.021,Print.Serial).panel(.039,.304,.24,.362,.116);
    }
  });
}

/** Bonded threads across the unreachable upper reaches of a seal and
 * the two channel returns. No full-screen alpha card and no covering of
 * the visible sky. The physical curtain carries very little radiance;
 * cable tensioners are much brighter near the pedestrian level. */
export function inductionWeb(b:Press,o:Solid) {
  b.resetFrame(o);
  const w=o.size.x,h=o.size.y;
  const posts=Math.ceil(w/7.112),p=w/posts;
  const rows=Math.ceil(h/4.617);
  const top=h*.5,outer=o.variant===4;
  for(let i=0;i<=posts;i++) {
    const x=(i/posts-.5)*w;
    const heavy=i%5===0&&!outer;
    b.coat(heavy?iron:coal,Skin.Rust).box(x,0,0,heavy?.047:.014,h,heavy?.074:.018);
    if(outer||i===posts) continue;
    for(const j of [1,2]) b.coat(steel,Skin.Rust).box(x+p*j/3,0,.019,.008,h,.009);
  }
  for(let j=0;j<rows;j++) {
    const y=top-j*h/rows;
    b.coat(outer?coal:steel,Skin.Rust).box(0,y,-.029,w,.012,.017);
    if(outer||j%3!==0) continue;
    for(let i=0;i<posts;i+=3) {
      const x=(i/posts-.5)*w;
      b.coat(seam,Skin.Rubber).box(x,y,-.011,.089,.177,.101);
      b.coat(copper,Skin.Rust).box(x,y,.034,.201,.073,.062);
    }
  }
}
