/**
 * The run board is also the carrier of a vertical lift switch. The player
 * touches only the flush contact face. Looking along the board reveals its
 * narrower trussed end frame, maintenance ladder, isolators and return runs.
 * The switch cabinet never encroaches on the wall-kick clearance prism.
 */
import type { District } from './blueprint';
import { Press,Skin,type Point } from './fabricator';
import { Print } from '../lighting/letterpress';
import { black,bolt,bolts,coal,copper,enamel,hatch,iron,lamp,mustard,oxide,pair,quarter,
  rust,seam,sodium,steel,union,wax,zinc } from './hardware';
import { lightbox } from './signs';

function angle(b:Press,x:number,y:number,z:number,w:number,h:number,d:number,c:number) {
  b.coat(c,Skin.Rust).box(x,y,z,.038,h,d);
  for(const s of pair) b.coat(c,Skin.Rust).box(x,y,z+s*(d*.5-.023),w,h,.047,.009);
}
function conduit(b:Press,x:number,y:number,z:number,length:number,r:number,c:number) {
  b.coat(c,Skin.Rust).drum(x,y,z,r,length,12);
  for(let j=-2;j<=2;j++) {
    const v=y+j*length*.219;
    b.coat(steel).drum(x,v,z,r*1.231,.138,12);
    b.coat(black,Skin.Rubber).drum(x,v,z,r*1.271,.046,12);
  }
}
function cableLadder(b:Press,x:number,y:number,z:number,width:number,height:number) {
  for(const sign of pair) {
    const u=x+sign*(width*.5-.025);
    b.coat(enamel,Skin.Rust).box(u,y,z,.064,height,.117,.009);
    for(let i=0;i<=5;i++) b.coat(iron).box(u,y-height*.5+.06+i*(height-.12)/5,z-.108,.12,.123,.244);
  }
  const n=Math.round(height/.316);
  for(let j=0;j<n;j++) {
    const v=y-height*.5+(j+.5)*height/n;
    b.coat(j%9===1?mustard:zinc,Skin.Rust).link([x-width*.5,v,z],[x+width*.5,v,z],.041,.041,8);
  }
}
function diamond(b:Press,x:number,y:number,z:number,r:number,rgb:number) {
  for(const s of pair) for(const k of pair) {
    const corner:Point=[x+s*r,y,z],top:Point=[x,y+k*r*1.23,z];
    b.light(rgb,2.354).link(corner,top,.039,.04,7);
    b.coat(oxide).box(corner[0],y,z-.024,.046,.117,.074);
  }
  b.light(rgb,3.073).box(x,y+.051,z,.035,.166,.037);
  b.light(rgb,3.073).box(x,y-.091,z,.035,.029,.037);
}
/** Heading towards the end from the deck. Positive hand puts the outer
 * flange on the right. The rung saddle remains on the service side only. */
export function bridgeHead(b:Press,height:number,hand:number) {
  const h=height-.13;
  const x=hand*.327;
  b.coat(black,Skin.Slats).box(x,0,-.259,1.576,h,.263,.037);
  for(let k=0;k<3;k++) conduit(b,hand*(.049+k*.212),0,-.057,h,.084,k===1?copper:enamel);
  for(const s of pair) {
    const u=x+s*.748;
    angle(b,u,0,.041,.181,h+.037,.313,iron);
    b.coat(steel).box(u+s*.084,0,.139,.029,h-.367,.132,.006);
    for(let f=0;f<7;f++) {
      const y=(f-3)*(h-.293)/6;
      b.coat(oxide,Skin.Rust).box(u,y,.21,.252,.293,.096,.017);
      if(!b.lod) {
        b.coat(steel,Skin.Rust).box(u,y,.26,.233,.181,.029,.007);
        bolt(b,u,y,.276,.052);
      }
    }
  }
  const n=6,dy=(h-.328)/n;
  for(let j=0;j<n;j++) {
    const y=(j+.5-n*.5)*dy;
    const side=(j%2?-1:1)*hand;
    b.coat(j%2===0?0x77513a:steel,Skin.Rust)
      .link([x+side*.723,y-dy*.47,.019],[x-side*.723,y+dy*.47,.019],.114,.137,0,.016);
    b.coat(iron).box(x,y-dy*.5,.06,1.573,.162,.193,.016);
    b.coat(steel).box(x,y-dy*.5+.061,.16,1.566,.041,.038);
    b.coat(black,Skin.Rubber).box(x+.526*hand,y,.133,.206,1.532,.156,.016);
    b.light(j===1||j===4?0xffb12c:0xff3456,j===1?2.86:4.045)
      .box(x+.526*hand,y-.084,.227,.073,.823,.047,.011);
    if(j%3===2) {
      b.coat(iron,Skin.Facade).box(x,y-.872,.181,1.414,.343,.172,.017);
      b.coat(0xc4872e,Skin.Caution).panel(x,y-.883,.273,1.326,.211);
    }
  }
  cableLadder(b,x-.268*hand,-.332,.306,.527,11.432);
  b.coat(seam,Skin.Rubber).box(x,.417,.281,1.273,1.751,.358,.047);
  b.coat(steel,Skin.Rust).box(x,.421,.467,1.258,1.687,.121,.023);
  b.coat(iron,Skin.Panel).box(x,.424,.539,1.121,1.594,.069,.021);
  lightbox(b,30,x,.142,.579,1.032,.614,0xffb03c,2.491);
  diamond(b,x,.846,.636,.224,0xff942d);
  b.coat(wax,Skin.Decal,.113,Print.Serial).panel(x,.512,.579,.513,.084);
  for(const sign of pair) {
    b.coat(steel).box(x+sign*.657,.461,.381,.096,1.637,.439,.011);
    b.coat(iron,Skin.Rust).box(x,sign*5.748,.227,1.723,.425,.304,.046);
    b.light(sign<0?0xff7c31:0xff2854,3.882).box(x+.092,sign*5.737,.414,1.146,.083,.093,.013);
  }
  if(!b.lod) {
    b.coat(iron).box(x,1.489,.197,1.366,.139,.822,.017);
    lamp(b,x,1.377,.521,.867,0xff9c71,2.119,true);
    bolts(b,x,.428,.613,.464,.717,.031);
    for(let j=0;j<3;j++) b.coat(coal,Skin.Rubber).cable([x-.604+.094*j,-.249,.397],
      [x+.516,-1.413-.116*j,.153],.63+.11*j,.024,18,7);
  }
}

/** Looking across the shaft from the catwalk. Webbing and ladders shadow
 * the inner sheet; copper risers turn around genuine pipe bends. */
export function bridgeSpine(b:Press,w:number,h:number,side:number) {
  const count=Math.max(4,Math.round(w/3.49)),pitch=(w-.19)/count;
  b.coat(iron,Skin.Slats).box(0,0,-.372,w-.227,h-.481,.138);
  for(const y of [-5.33,-3.467,-.483,2.116,5.018]) {
    b.coat(iron,Skin.Rust).box(0,y,-.178,w-.181,.394,.237,.03);
    b.coat(steel,Skin.Rust).box(0,y+.161,-.063,w-.266,.083,.156);
    b.coat(seam).box(0,y-.152,-.073,w-.271,.061,.152);
  }
  for(let j=0;j<count;j++) {
    const x=pitch*(j+.5-count*.5),s=j%2?-1:1;
    b.coat(0x222934,Skin.Facade).box(x,0,-.179,pitch-.241,h-.597,.142,.027);
    const steelwork=j%3===0?0x754132:0x415564;
    for(let k=0;k<3;k++) {
      const y=(k-1)*3.934;
      const jDir=k%2?-s:s;
      const left=x-jDir*(pitch*.5-.118),right=x+jDir*(pitch*.5-.118);
      b.coat(steelwork,Skin.Rust).link([left,y-1.944,.097],[right,y+1.963,.097],.241,.253,0,.027);
      b.coat(steel).link([left,y-1.932,.245],[right,y+1.953,.245],.181,.059);
      b.coat(enamel,Skin.Rust).box(x,y-1.973,.204,pitch+.093,.163,.227,.019);
      b.coat(iron).box(left,y-1.922,.223,.574,.426,.164,.043);
      if(!b.lod) bolts(b,left,y-1.922,.31,.179,.128,.035);
      b.light(k===1?0xff5531:0x83dffa,1.62).box(x,y-1.942,.327,pitch*.379,.042,.043,.009);
    }
    angle(b,x+pitch*.5,0,.113,.287,h+.036,.677,iron);
    if(j===0||j===count-1||j%3===0) {
      conduit(b,x+.43,0,.41,h,.133,copper);
      conduit(b,x+.762,0,.323,h-.113,.087,oxide);
      cableLadder(b,x-.776,.077,.598,.593,h-.642);
    } else {
      for(let k=0;k<5;k++) {
        const u=x+(k-2)*.39;
        conduit(b,u,.071,.307,h-.394,k%2?.116:.171,k===2?copper:iron);
      }
      for(const j of pair) b.coat(enamel,Skin.Rust).box(x,j*2.962,.519,2.537,.343,.296,.043);
    }
    b.coat(0x57646d,Skin.Rust).box(x,-.627,.462,pitch*.747,1.539,.541,.054);
    if(j%3!==0) hatch(b,x,-.602,.743,pitch*.661,1.233,iron,j%2?Print.Grid:Print.Serial,j%3===2);
    else lightbox(b,22,x,-.635,.744,pitch*.592,.873,0x74eeff,1.799,true);
    b.coat(mustard,Skin.Caution).box(x,-1.342,.727,pitch*.731,.079,.047);
    if(!b.lod) {
      for(let i=0;i<3;i++) {
        const l=x-pitch*.33+i*.131;
        b.coat(i===1?oxide:coal,Skin.Rubber).conduit([[l,-1.274,.579],[l,-2.512-i*.216,.579],
          [x+pitch*.344,-2.512-i*.216,.572],[x+pitch*.344,-3.614,.572],
          [x+pitch*.343,-3.768,.072]],.027,.149,9,5);
      }
      lamp(b,x,.376,.579,pitch*.393,j%2?0xff922c:0x97ecff,j%3===0?2.839:1.816,true);
    }
  }
  for(const s of pair) {
    angle(b,s*(w*.5-.127),0,.27,.182,h-.118,.769,oxide);
    for(let i=0;i<3;i++) {
      const y=s*(4.899+i*.331);
      b.coat(i===1?copper:steel,Skin.Rust).link([-w*.5+.034,y,.449],[w*.5-.034,y,.449],.217,.217,13);
      for(let j=-2;j<=2;j++) {
        b.local(w*.209*j,y,.449,0,()=>union(b,0,0,0,.109,false),0,quarter);
      }
    }
    const z=.741;
    b.coat(iron,Skin.Rust).box(0,s*5.716,z,w-.39,.284,.169,.016);
    b.light(side>0?0xff315f:0x36e9e8,2.319).box(0,s*5.71,z+.092,w-.642,.047,.028);
  }
}

export function fitWallPlant(w:District) {
  for(const q of w.sections) {
    if(q.type!=='wall') continue;
    const o=q.solids.find(o=>o.feature==='board')!;
    const side=q.side;
    w.block(q,'prop',side*3.373,2.5,q.length*.5,.927,13.28,o.size.z-.013,'wall','metal',iron);
    for(const s of pair) {
      const center=q.length*.5+s*(o.size.z*.5+.231);
      w.block(q,'prop',side*2.726,2.5,center,1.659,13,.481,'wall','metal',iron);
      w.block(q,'prop',side*2.726,2.941,center+s*.352,1.354,1.761,.436,'sign','neon',0xff853b);
      w.light(q,side*2.164,4.18,center+s*1.284,0xff7841,38,7.39);
      w.light(q,side*3.714,1.048,center+s*.93,0x2ab6ff,23,7.5);
    }
    w.light(q,side*4.181,3.814,q.length*.391,0x58e5ff,71,11.34);
  }
}
