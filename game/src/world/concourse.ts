/**
 * Architectural kit for sheltered walkways. The floor has a 2.16 m open
 * mechanical trench: the visual bars are individual, the walking surface
 * is the same uninterrupted solid as the tiles on each side. Each insert
 * shares that solid's identity. A short cut tile closes both ends exactly.
 */
import { type District,type Section,type Solid,at } from './blueprint';
import { Press,Skin,type Point } from './fabricator';
import { Print } from '../lighting/letterpress';
import { black,bolt,bolts,coal,copper,display,enamel,fan,gantry,grate,hatch,iron,lamp,
  mustard,oxide,pair,plaster,quarter,railRun,riser,rust,seam,sodium,steel,turn,wax,zinc } from './hardware';
import { locate,part,setPiece } from './landing';
import { gutterLitter } from './market';
import { lightbox } from './signs';
import { layConduit } from './suspension';
import {drainStamp} from './drainage';
import {boarding,clockFace,busApron,installStrip} from './circuit-lane';

const heat=[0xff2713,0x48d1fa,0xff861c,0x9df7ee,0xcbf9ff,0xff3154,0xffce80,0x4ad0ff];
export function lateralGrille(b:Press,k:number) {
  const c=heat[k];
  b.coat(coal,Skin.Tar).box(0,-.673,0,2.159,.117,1.998,.023);
  for (let j=0;j<3;j++) {
    const x=(j-1)*.59;
    b.coat(j%2?iron:oxide,Skin.Rust).link([x,-.579,-1],[x,-.579,1],.339,.339,24);
    b.coat(steel,Skin.Rust).link([x,-.579,.599],[x,-.579,.724],.394,.394,24);
    b.light(c,j===1?2.941:1.439).box(x,-.426,-.02,.076,.046,1.936,.014);
    if (b.lod) continue;
    b.coat(copper).conduit([[x-.104,-.461,.941],[x-.104,-.461,.024],
      [x+.194,-.493,-.239],[x+.194,-.493,-.782]],.031,.079,11,4);
  }
  for (const side of pair) {
    b.coat(iron).box(side*.963,-.333,0,.113,.647,1.989,.032);
    b.light(c,2.136).box(side*.887,-.333,0,.064,.094,1.824,.016);
    b.coat(steel,Skin.Rust).box(side*1.005,-.072,0,.143,.141,1.979,.021);
    b.coat(iron,Skin.Panel).box(0,-.092,side*.937,1.968,.187,.119,.013);
    b.coat(steel,Skin.Rust).box(0,-.018,side*.901,1.912,.043,.03,.008);
    if (!b.lod) for (let i=0;i<9;i++) {
      const z=(i-4)*.202;
      bolt(b,side*1.002,0,z,.019,true);
      b.coat(zinc).box(side*.864,-.037,z,.108,.072,.072,.008);
    }
  }
  // Keep the red mains visible through actual slits at grazing angles.
  for (let i=-6;i<=6;i++) {
    const x=i*.141;
    b.coat(i%2?iron:enamel,Skin.Rust).box(x,-.071,0,.061,.142,1.838,.012);
    if (!b.lod) b.coat(k%2?zinc:rust,Skin.Rust).box(x,-.007,.011,.023,.014,1.733,.004);
  }
  b.coat(iron).box(0,-.098,0,1.937,.19,.113,.018);
  b.coat(steel).box(0,-.023,0,1.858,.041,.028,.006);
  if (k===2||k===6) b.coat(mustard,Skin.Caution).patch(0,.004,.012,1.593,.068,false);
}

export function recessedLouvre(b:Press,k:number) {
  const c=heat[k];
  b.coat(seam,Skin.Rubber).box(0,-.328,0,2.158,.113,1.998,.018);
  b.coat(iron,Skin.Rust).box(0,-.127,0,2.153,.242,1.984,.034);
  for (const j of pair) {
    b.coat(steel,Skin.Serrated).box(0,-.038,j*.682,2.088,.076,.583,.014);
    b.coat(black,Skin.Rubber).box(0,-.048,j*.143,2.071,.063,.303,.017);
    b.light(c,2.391).box(0,-.015,j*.186,1.872,.017,.041,.003);
    b.coat(oxide,Skin.Rust).box(j*.932,-.038,0,.208,.072,1.859,.019);
    for (const z of [-.728,-.331,.331,.728]) bolt(b,j*.954,.001,z,.021,true);
  }
  if (!b.lod) for (let i=-13;i<=13;i++) {
    b.coat(iron,Skin.Rust).box(i*.063,-.037,0,.019,.077,.759,.004);
  }
  b.coat(wax,Skin.Decal,.034,Print.Barcode).patch(-.424,.003,.712,.518,.271);
}

export type Palette={main:number;skin:Skin;rim:number;stripe:number;glow:number};
export const interiors:Palette[]=[
  {main:0x8b8586,skin:Skin.Pavement,rim:0x424051,stripe:0xd68831,glow:0xff3721},
  {main:0x455565,skin:Skin.Bank,rim:0x264153,stripe:0xd79851,glow:0xff8b33},
  {main:0x738393,skin:Skin.Pavement,rim:0x344b54,stripe:0xfb8e2e,glow:0x8feff8},
  {main:0x65636b,skin:Skin.Pavement,rim:0x484651,stripe:0xefa731,glow:0xff8f4b},
  {main:0x706459,skin:Skin.Serrated,rim:0x453834,stripe:0xfeb031,glow:0xff4f10},
  {main:0x5e737a,skin:Skin.Pavement,rim:0x454844,stripe:0xd59e22,glow:0x63fcff},
  {main:0xbac6c4,skin:Skin.Pavement,rim:0x596672,stripe:0xd08b31,glow:0xffa140},
  {main:0x545664,skin:Skin.Pavement,rim:0x47434f,stripe:0xe7804f,glow:0xf72d67},
];

export function gutter(q:Section) {
  if (q.district===1) return q.id===8?-.491:q.id===11?-2.398:q.id===7?.231:1.437;
  if(q.id===103)return 3.058;
  if(q.id===88)return 3.731;
  if(q.id===44)return 4.068;
  if(q.id===61)return 4.378;
  if(q.id===59)return 2.172;
  if(q.id===66)return 1.871;
  if(q.id===68)return -1.937;
  if(q.id===63)return 1.942;
  return q.width<10?-.176:q.id%2?-2.067:1.682;
}
export function floorKit(q:Section) {
  if (!q.solids.some(o=>o.feature==='surface')) return -1;
  if (q.id===6||q.district===1) return 0;
  if(q.district===2)return 1;
  if(q.district===3)return 2;
  if(q.district===4)return 5;
  if(q.district===5)return 3;
  if(q.id===55)return 2;
  if(q.district===7)return 4;
  if(q.district===8)return 5;
  if (q.district===9) return 6;
  if (q.district===10&&q.id!==90) return 7;
  if(q.district===11)return 7;
  return -1;
}
export function seatInserts(w:District) {
  for (const q of w.sections) {
    const k=floorKit(q);
    if (k<0) continue;
    const surface=q.solids.find(s=>s.feature==='surface')!;
    const rows=Math.floor(q.length/2),start=(q.length-rows*2)*.5;
    const x=gutter(q);
    if(q.id===19||q.id===24||q.id===28)installStrip(w,q,q.width*.5-2.953,.276,q.length-.498,+(q.id===24));
    if(q.district===4) {
      const cold=q.id===30||q.id===34;
      installStrip(w,q,(x<0?1:-1)*(q.width*.5-2.424),1.376,q.length-1.337,+cold);
    }
    for (let i=0;i<rows;i++) {
      const site=locate(q,x,0,start+2*i+1);
      const g=(i+3*q.id)%11;
      w.props.push({...site,section:q.id,tint:interiors[k].rim,variation:k,ownerId:surface.id,
        type:g===2||g===6||g===7?'recessedLouvre':'lateralGrille'});
      if ((i+q.id)%4===2) w.light(q,x,.151,start+2*i+1,interiors[k].glow,8.49,4.21);
    }
  }
}
export function concourse(w:District,q:Section,deck:Press,b:Press) {
  const k=floorKit(q),t=interiors[k],x=gutter(q),h=q.width/2,d=q.length;
  const rng=w.rng.fork('chipped floor '+q.id);
  const n=Math.floor(d/2),a=(d-2*n)*.5;
  deck.resetFrame(q);b.resetFrame(q);
  b.coat(coal,Skin.Tar).box(0,-1.021,-d*.5,q.width,.514,d-.004,.018);
  for(const s of pair) {
    const left=s<0?-h:x+1.087,right=s<0?x-1.087:h;
    const nx=Math.max(1,Math.round((right-left)/(k===0?1.31:1.914))),dx=(right-left)/nx;
    const nz=Math.round(d/(k===0?1.441:2.27)),dz=d/nz;
    b.coat(iron,Skin.Rust).box((right+left)*.5,-.457,-d*.5,right-left,.601,d-.025,.036);
    if (a>.002) b.coat(steel).box(x,-.359,s<0?-a*.5:-d+a*.5,2.169,.719,a-.012,.016);
    for(let i=0;i<nx;i++) {
      const cx=left+dx*(i+.5),edge=Math.abs(cx)>h-.96;
      for(let j=0;j<nz;j++) {
        const z=-dz*(j+.5),id=rng.int(0,31);
        const dyn=q.id===103;
        const flooded=dyn&&cx>-5.873&&cx<1.829&&j>0&&j<10&&(j!==7||i%4!==1)||
          q.id===36&&cx>-5.29&&cx<5.36&&j>1&&j<12&&(i+j)%9!==6||
          q.id===44&&cx>-4.617&&cx<3.062&&j>0&&j<14&&(i*3+j)%17!==14||
          q.id===61&&cx>-6.913&&cx<6.382&&j<16&&j>0&&(3*i+j)%11!==10||
          q.id===62&&cx>-5.827&&cx<6.916&&j>0&&(2*i+j)%13!==7||
          q.id===59&&cx>-4.171&&cx<1.129&&j>0&&(i+j)%8!==0||
          q.id===64&&cx>.832&&j%5!==0||
          (q.id===39||q.id===41)&&cx<-.641&&j%6!==0||
          q.id===88&&cx>-4.17&&cx<2.64&&j>0&&j<13&&(i+j)%13!==12||
          (q.id===92||q.id===96)&&cx>-.79&&cx<3.883&&j>1&&j<7;
        const tint=edge?t.rim:flooded?0x181f27:dyn?id%6===0?0x3e4447:0x323945:t.main;
        deck.coat(tint,edge?Skin.Panel:flooded?Skin.Runoff:t.skin,0,drainStamp(q,cx,x,id),.797+rng.range(.011,.214))
          .box(cx,-.092,z,dx-.009,.184,dz-.011,k===0?.011:.019);
        if (edge&&j%5===2) b.coat(wax,Skin.Decal,.063,Print.Grid).patch(cx,.006,z,.532,.289);
        if (id===7||id===19) {
          b.coat(0x362a2e,Skin.Streak,0,id).patch(cx,.002,z,dx*.866,dz*.764);
        }
      }
    }
    const line=x+s*1.292;
    for (let j=0;j<n;j++) {
      const z=-a-(j+.5)*2;
      b.coat(t.rim,Skin.Serrated).box(line,-.008,z,.403,.027,1.991,.004);
      b.coat(t.stripe,j%7===2?Skin.Caution:Skin.Mark).patch(line+s*.114,.008,z,.049,1.949,false);
      b.coat(steel).box(line-s*.156,-.017,z,.037,.046,1.984,.007);
      if (j%5===1) {
        b.light(t.glow,1.297).box(line,.005,z,.079,.018,.896,.004);
        b.coat(wax,Skin.Decal,.017,Print.Grid).patch(line,.012,z+.676,.111,.193);
      }
    }
    for (let j=0;j<d/4.5-1;j++) {
      const p=h-rng.range(.86,1.761),z=-rng.range(2.091,d-2.17);
      b.local(s*p,.002,z,rng.range(.187,4.916),()=>gutterLitter(b,rng.int(0,2)));
    }
    b.coat(enamel,Skin.Rust).box(0,-.577,s<0?-.027:-d+.027,q.width-.092,1.042,.051,.017);
    for(let i=-h+1;i<h-.5;i+=2.091) {
      b.coat(oxide).box(i,-.327,s<0?0:-d,1.884,.512,.093,.016);
      b.light(t.glow,2.898).box(i,-.138,s<0?.054:-d-.054,1.221,.081,.027,.009);
    }
  }
  const next=w.sections[q.id+1]?.type,prev=w.sections[q.id-1]?.type;
  const transit=q.district===3||q.district===4||q.district===7||q.district===10;
  if(next==='surf'||next==='grapple'||transit&&(next==='dash'||next==='wall'||next==='jump'))edgeStation(b,q,x);
  if(prev==='grapple'||transit&&(prev==='dash'||prev==='wall'||prev==='jump'))receiver(b,q,x,t);
  if(q.id===76||q.id===103)clockFace(b,q,x);
  if(q.id===103)busApron(b,x);
  if(q.id===19||q.id===24||q.id===28)boarding(b,q,x);
  if(q.id===36)scannerAprons(b,x,q.length);
  if(q.id===44)transferGauge(b,q);
  if(q.id===61)castingApron(b);
  if(q.id===88)studioApron(b,q,x);
}

/** Rubber pads between the carrier beds, two scorched repair bands
 * for each wheel and a laser-stamped maximum loading mark. Everything
 * is flush: there is no collision step anywhere in the walk lane. */
function castingApron(b:Press) {
  for(const d of pair) {
    const x=d*9.686,z=-35.486;
    for(const j of pair) {
      const t=x+j*1.383;
      for(let i=0;i<8;i++) {
        const s=z+(i-3.5)*1.681;
        b.coat(black,Skin.Rubber).patch(t,.003,s,.439,1.673,false);
        b.coat(steel,Skin.Serrated).patch(t+j*.151,.005,s,.144,1.662,false);
        b.coat(0x4c2818,Skin.Streak,0,4*i+j).patch(t,.008,s,.917,1.547);
        if(i%4===0) {
          b.coat(mustard,Skin.Caution).patch(t,.009,s,.538,.361,false);
          b.coat(wax,Skin.Mark,.117).patch(t+j*.217,.01,s+.417,.056,.441,false);
        }
      }
      const s=z+2.814*j;
      b.coat(oxide,Skin.Serrated).patch(x,.003,s,4.692,.611,false);
      b.coat(mustard,Skin.Caution).patch(x,.005,s,4.513,.343,false);
      b.coat(0x2e2322,Skin.Streak,0,8+d*3+j).patch(x+.497,.006,s+.127,3.941,1.942);
      b.coat(wax,Skin.Decal,.081,j===1?Print.Ignition:Print.Danger).patch(x,.007,s+j*.892,2.198,.739);
    }
    for(let i=0;i<10;i++) {
      const s=-3.369-3.949*i,u=d<0?-5.37:7.702;
      b.coat(0x353132,Skin.Mark).patch(u,.003,s,.292,3.823,false);
      b.coat(0xe67928,Skin.Mark,.233).patch(u,.005,s,.097,3.431,false);
      for(let j=0;j<6;j++) {
        const l=j%3===0?.442:.197;
        b.coat(wax,Skin.Mark,.039).patch(u+d*(.095+l*.5),.007,s+1.239-j*.513,l,.049,false);
      }
      if(i%4===1) {
        b.coat(wax,Skin.Decal,.069,Print.Barcode).patch(u-d*.647,.01,s,.937,.536);
        b.coat(0x462216,Skin.Streak,0,7+i).patch(u-d*.849,.011,s+.274,1.219,1.168);
      }
    }
  }
}

/** Directional paint and a recessed nylon wear bed under each
 * suspended carrier. The printed threshold lives on the metal,
 * away from the central reflection band and the drainage slots. */
function transferGauge(b:Press,q:Section) {
  for(const d of pair) {
    const x=d<0?-6.267:7.481;
    const c=d<0?0xff9239:0x96d7e4;
    for(let i=0;i<12;i++) {
      const z=-2.344-i*2.879;
      b.coat(iron,Skin.Serrated).patch(x,.003,z,.752,2.789,false);
      b.coat(steel,Skin.Alloy).patch(x-d*.316,.005,z,.038,2.831,false);
      b.coat(0x342e29,Skin.Rubber).patch(x+.173*d,.005,z,.29,2.838,false);
      if(i===4||i===9) {
        b.coat(0xe6ac53,Skin.Caution).patch(x,.006,z,.626,1.674,false);
        b.coat(0x44343a,Skin.Streak,0,12+d).patch(x,.009,z,.667,.967);
      } else {
        b.coat(c,Skin.Mark,.246).patch(x-.072*d,.007,z,.081,1.956,false);
        for(let j=0;j<8;j++) {
          const length=j===0||j===4?.278:.136;
          b.coat(wax,Skin.Mark,.032).patch(x+.198*d,.008,z-.873+.23*j,length,.039,false);
        }
        if(i%3===1)b.light(c,1.629).patch(x-d*.179,.009,z-.079,.048,.568,false);
      }
    }
    const s=28.129;
    for(const v of pair) {
      const z=-s+v*2.283;
      b.coat(mustard,Skin.Caution).patch(d*8.881,.006,z,3.442,.332,false);
      b.coat(wax,Skin.Decal,.067,Print.Lift).patch(d*8.719,.008,z+v*.509,2.023,.597);
      b.coat(0x372625,Skin.Streak,0,12+d+v).patch(d*8.433,.009,z+.198,2.366,.733);
      for(const p of [-.681,.681]) {
        b.local(d*5.959+p,.009,z+.132,-d*.061,()=>{
          b.coat(wax,Skin.Decal,.037,Print.Arrows).patch(0,0,0,.851,.671);
          b.coat(0x302829,Skin.Streak,0,24+v).patch(.049,.001,.249,.781,.636);
        });
      }
    }
    for(let i=0;i<3;i++) {
      const z=-q.length*.129-9.628*i;
      b.local(x-d*1.619,.004,z,-quarter*d,()=>{
        b.coat(0xecd0a5,Skin.Decal,.049,Print.Shipment).patch(0,0,0,1.744,.821);
        b.coat(wax,Skin.Decal,.083,Print.Grid).patch(1.304,0,.139,.591,.355);
        b.coat(0x453332,Skin.Streak,0,4+i).patch(.531,.001,.253,1.837,.663);
      });
    }
  }
}

/** Phase marks and the scratched gate numbers under the amplifier
 * racks. The wet channel lies between the arrays, never below a decal
 * or a second specular slab. Keep a crossing clear at the mid point. */
function studioApron(b:Press,q:Section,slot:number) {
  for(const d of pair) {
    const x=d<0?-4.711:slot+1.976;
    const stroke=d<0?0x7da2fb:0xfb4b7d;
    for(let i=0;i<8;i++) {
      const z=-2.271-i*4.367;
      b.coat(iron,Skin.Serrated).patch(x,.004,z,.436,4.331,false);
      b.coat(black,Skin.Carbon).patch(x,.005,z,.363,4.276,false);
      b.coat(mustard,Skin.Mark,.067).patch(x-d*.212,.006,z,.046,4.171,false);
      b.coat(wax,Skin.Mark,.079).patch(x-d*.273,.007,z,.024,3.641,false);
      for(let t=-6;t<=6;t++) {
        const y=z+t*.314,w=.078+.245*(1+Math.cos(i*3.153+t*.524))*.5;
        b.coat(steel,Skin.Rust).patch(x,.006,y,.349,.237,false);
        b.coat(black,Skin.Rubber).patch(x,.007,y,.316,.162,false);
        b.coat(stroke,Skin.Mark,.079).patch(x,.008,y,w,.116,false);
        if(t===1||t===-4)b.light(stroke,1.691).patch(x,.009,y,w,.064,false);
      }
      if(i===3)continue;
      const a=d*8.026;
      b.coat(iron,Skin.Serrated).patch(a,.003,z,1.071,3.992,false);
      b.coat(black,Skin.Rubber).patch(a,.005,z,.822,3.124,false);
      b.coat(oxide,Skin.Rust).patch(a,.006,z,.639,2.926,false);
      b.local(a,0,z,-d*quarter,()=>{
        b.coat(wax,Skin.Decal,.148,i%2===0?Print.Grid:Print.Serial).patch(0,.008,0,2.547,.584);
        b.coat(mustard,Skin.Caution).patch(0,.009,-.341,2.567,.079,false);
      });
      for(const r of pair) {
        const v=z+r*1.711;
        b.coat(mustard,Skin.Caution).patch(a,.007,v,.941,.357,false);
        b.coat(wax,Skin.Mark,.148).patch(a+.817*d,.006,v,.596,.087,false);
      }
      b.coat(0x31212a,Skin.Streak,0,41+i*d).patch(a+d*.223,.012,z-.612,2.197,3.121);
      b.coat(0x25212a,Skin.Streak,0,42+i).patch(x-d*.336,.013,z+.148,1.641,3.379);
      if(d<0)b.coat(wax,Skin.Decal,.111,i%2===0?Print.Arrows:Print.Sound)
        .patch(x+d*.971,.006,z,1.238,.683);
    }
    for(const z of [-1.67,-9.88,-21.957,-33.961]) {
      b.coat(mustard,Skin.Caution).patch(d*9.667,.008,z,1.98,.226,false);
      b.coat(enamel,Skin.Serrated).patch(d*9.667,.007,z+.154,1.89,.159,false);
    }
    b.local(-.867,0,-q.length*.317,0,()=>{
      const t=d*Math.PI*.5;
      for(let i=-7;i<=7;i++) {
        const a=t+i*.117;
        const x=Math.sin(a),y=Math.cos(a);
        b.local(x*2.741,0,-y*2.741,-a,()=>{
          b.coat(i%4===0?mustard:steel,Skin.Mark,.043).patch(0,.005,0,.063,i%4===0?.451:.213,false);
          b.coat(wax,Skin.Mark,.036).patch(0,.006,.316,.277,.051,false);
        });
      }
      b.local(d*1.826,0,.018,-d*quarter,()=>{
        b.coat(wax,Skin.Decal,.037,Print.Grid).patch(0,.007,0,1.067,.499);
        b.coat(0x262126,Skin.Streak,0,d+27).patch(.017,.008,.291,1.179,.617);
      });
    });
  }
}

/** Disconnected U around the alignment benches, at either side of
 * the wet return path. No paint crosses the open trench. */
function scannerAprons(b:Press,x:number,length:number) {
  for(const d of pair) {
    const u=x+d*3.143;
    for(let i=0;i<6;i++) {
      const z=-(i+.5)*(length-3)/6-1.5;
      const c=(d<0)===(i%2===0)?0x75edee:0xee9e3f;
      b.coat(iron,Skin.Mark,.064).patch(u,.005,z,.238,6.378,false);
      b.coat(c,Skin.Mark,.068).patch(u,.006,z,.093,6.169,false);
      for(const s of pair) {
        b.coat(steel,Skin.Serrated).patch(u+d*.442,.007,z+s*2.191,1.021,.317,false);
        b.coat(mustard,Skin.Caution).patch(u+d*.422,.008,z+s*2.191,.976,.242,false);
        b.light(c,1.398).patch(u+d*.471,.009,z+s*2.191,.586,.049,false);
      }
      b.coat(wax,Skin.Decal,.123,i%3===2?Print.Grid:Print.Arrows).patch(u+d*1.007,.008,z,1.466,.834);
      b.coat(0x292029,Skin.Streak,0,71+d+i).patch(u+d*.823,.011,z+.379,1.967,2.223);
      b.local(d*8.934,0,z,-d*quarter,()=>{
        b.coat(black,Skin.Mark).patch(0,.004,0,5.363,.694,false);
        b.coat(c,Skin.Mark,.039).patch(0,.006,0,5.216,.494,false);
        b.coat(iron,Skin.Serrated).patch(0,.007,0,5.097,.382,false);
        b.coat(wax,Skin.Decal,.102,i%2?Print.Serial:Print.Twelve).patch(-.569,.006,.917,2.691,.914);
        b.coat(0x342124,Skin.Streak,0,17+i).patch(.152,.009,.796,3.879,1.286);
      });
    }
  }
}

/** A return shoe welded into the last 1.28 m of the existing steel
 * deck. The fixed light slit is ahead of the cross rib so the runner
 * can see it from BELOW the toe. A hollow rubber channel under each
 * tread drains away from the open trench rather than covering it.
 * Heavy underslung bracing follows a separate physical path below. */
function receiver(b:Press,q:Section,g:number,t:Palette) {
  const h=q.width*.5;
  const bays=Math.ceil(q.width/2.116),dx=q.width/bays;
  const cold=q.district===8?0x6cfff0:0x89efff;
  for(let i=0;i<bays;i++) {
    const x=-h+dx*(i+.5),pole=i%2?-1:1;
    const v=Math.abs(x)<3.881?cold:t.glow;
    b.coat(iron,Skin.Rust).box(x,-.693,-.014,dx-.009,1.11,.092,.016);
    b.coat(black,Skin.Slats).box(x,-.763,.032,dx-.154,.568,.065,.008);
    b.coat(steel,Skin.Serrated).link([x-pole*dx*.427,-1.063,.017],[x+pole*dx*.427,-.444,.017],.121,.132,0,.015);
    b.coat(enamel,Skin.Panel).box(x,-.284,.041,dx-.103,.369,.042,.012);
    b.coat(black,Skin.Rubber).box(x,-.257,.061,dx-.311,.217,.044,.012);
    b.light(v,3.193).panel(x,-.242,.089,dx-.469,.117);
    b.coat(copper,Skin.Rust).link([x-dx*.501,-1.147,.028],[x+dx*.501,-1.147,.028],.091,.092,13);
    b.coat(oxide,Skin.Rust).box(x-dx*.5+.086,-.653,.025,.15,1.247,.149,.017);
    for(const s of pair) {
      b.coat(steel).box(x+s*(dx*.5-.174),-1.128,.067,.191,.183,.144,.024);
      bolt(b,x+s*(dx*.5-.174),-1.119,.144,.043);
      bolt(b,x+s*(dx*.5-.113),-.323,.114,.031);
      b.coat(zinc).box(x+s*dx*.163,-.251,.097,.031,.186,.022,.002);
    }
    if(i%3===1) {
      b.coat(iron,Skin.Panel).box(x,-.814,.087,.717,.311,.039,.008);
      b.coat(wax,Skin.Decal,.114,Print.Grid).panel(x,-.812,.114,.633,.271);
    }
  }
  for(const s of pair) {
    const a=s<0?-h+.022:g+1.567,c=s<0?g-1.567:h-.022;
    const count=Math.ceil((c-a)/1.976),pitch=(c-a)/count;
    if(pitch<.236) continue;
    for(let j=0;j<count;j++) {
      const x=a+(j+.5)*pitch,w=pitch-.024;
      b.coat(iron,Skin.Rust).box(x,-.018,-.29,w,.052,.572,.008);
      b.coat(t.rim,Skin.Serrated).box(x,.004,-.291,w-.03,.014,.539,.004);
      b.coat(t.stripe,Skin.Caution).patch(x,.013,-.311,w-.113,.223,false);
      b.coat(black,Skin.Rubber).box(x,.008,-.096,w-.11,.013,.083,.003);
      b.light(t.glow,1.923).box(x,.014,-.097,w-.146,.009,.032,.002);
      for(const f of pair)bolt(b,x+f*(w*.5-.064),.014,-.49,.03,true);
      b.coat(0x31231f,Skin.Streak,0,iHash(q.id,s,j)).patch(x,.016,-.578,w-.087,.931);
      if((j+q.id)%3===0)b.coat(wax,Skin.Decal,.033,Print.Serial).patch(x,.004,-1.049,w*.607,.379);
    }
  }
}

const iHash=(section:number,side:number,index:number)=>(section*227+side*19+index*137)%773;

/** The three older odd-pitch basins do not take the 2 m nose cartridge.
 * A spanning strip is folded over the fixed floor; its end shoes stop
 * on either side of the open grate. The top is flush within 15 mm.
 * This is not the plane of the mirror or a second slab in the simulation. */
function edgeStation(b:Press,q:Section,cx:number) {
  const h=q.width*.5,z=-q.length;
  for(const s of pair) {
    const a=s<0?-h+.021:cx+1.113,c=s<0?cx-1.113:h-.021;
    const count=Math.ceil((c-a)/1.59),pitch=(c-a)/count;
    for(let j=0;j<count;j++) {
      const x=a+(j+.5)*pitch,w=pitch-.014;
      const cold=q.district===10?0x828bff:0x74faff;
      const tint=Math.abs(x)>h-2.047?0xff9632:x<0?0xff4631:cold;
      b.coat(iron,Skin.Rust).box(x,-.017,z+.232,w,.049,.459,.009);
      b.coat(steel,Skin.Serrated).box(x,.001,z+.232,w-.031,.018,.425,.003);
      b.coat(black,Skin.Rubber).box(x,.009,z+.133,w-.094,.014,.147,.006);
      b.light(tint,2.296).box(x,.013,z+.129,w-.153,.012,.079,.004);
      b.coat(mustard,Skin.Caution).patch(x,.012,z+.311,w-.142,.155,false);
      b.coat(iron,Skin.Rust).box(x,-.121,z+.014,w,.249,.038,.014);
      b.coat(enamel,Skin.Serrated).box(x,-.002,z+.541,w-.021,.022,.099,.005);
      for(let i=1;i<17;i++) {
        const p=x+(i/17-.5)*(w-.133);
        b.coat(i%4===1?zinc:iron).box(p,.017,z+.131,.022,.011,.103);
      }
      for(const t of pair) {
        const u=x+t*(w*.5-.053);
        bolt(b,u,.012,z+.312,.029,true);bolt(b,u,.011,z+.147,.024,true);
        b.coat(steel,Skin.Panel).box(u,-.166,z-.013,.107,.32,.034,.008);
      }
      if(j%3===1)b.coat(wax,Skin.Decal,.076,Print.Grid).patch(x,.007,z+.738,.443,.204);
      if((j+q.id)%3===0) {
        b.coat(0x2e221e,Skin.Streak,0,iHash(q.id,s,j)).patch(x,.023,z+.737,w-.071,1.371);
        b.coat(0xbcb198,Skin.Decal,.052,Print.Launch).patch(x,.007,z+1.22,w*.769,.616);
      }
    }
  }
}

/** A suspended plenum with replaceable blower cassettes. Local X runs
 * across a lane. Its hull includes the ceiling channels and fire mains. */
export function plenum(b:Press,k:number) {
  const c=heat[k];
  b.coat(iron,Skin.Rust).box(0,.21,.039,4.693,.452,1.244,.045);
  b.coat(black,Skin.Rubber).box(0,.017,0,4.372,.152,.958,.025);
  for (const s of pair) {
    b.coat(steel,Skin.Rust).box(s*2.291,.033,0,.113,.434,1.592,.019);
    b.coat(iron).box(0,-.136,s*.693,4.593,.161,.109,.023);
    b.coat(oxide,Skin.Rust).link([-2.318,-.038,s*.819],[2.318,-.038,s*.819],.178,.178,15);
    for (let j=0;j<3;j++) {
      const x=(j-1)*1.897;
      b.coat(steel).link([x-.042,-.038,s*.819],[x+.043,-.038,s*.819],.228,.228,17);
    }
  }
  b.local(0,-.093,.023,0,()=>{
    for (const s of pair) {
      b.coat(enamel,Skin.Slats).box(s*.763,0,0,1.266,.863,.039,.012);
      if (!b.lod) for (let j=0;j<11;j++)
        b.coat(steel).box(s*.763,(j-5)*.072,.026,1.227,.019,.074,.003);
      hatch(b,s*1.773,.012,.031,.681,.909,steel,s>0?Print.Serial:Print.Barcode);
      lamp(b,s*1.07,.47,.067,1.781,c,3.417);
    }
  },quarter);
}
export function fitPlenum(w:District,q:Section,s:number,y:number,k:number,start=0) {
  const n=Math.max(1,Math.floor(q.width/4.72));
  for (let j=0;j<n;j++) {
    const x=(j-(n-1)/2)*4.71+start;
    setPiece(w,q,locate(q,x,y,s),'plenum',k,iron,[0,.125,.037,4.712,.718,1.855]);
  }
}

/** Sealed roll shutters are 1.26 m above the sole. All exposed teeth,
 * guide shoes and the light slit stop at that datum, never below it. */
export function cutGate(b:Press,o:Solid) {
  const w=o.size.x,h=o.size.y,d=o.size.z,c=o.paint;
  b.resetFrame(o);
  b.coat(iron,Skin.Rust).box(0,0,0,w,h,d-.239,.071);
  for (const s of pair) {
    b.local(0,0,s*(d*.5-.134),s<0?Math.PI:0,()=>{
      b.coat(coal).box(0,0,0,w-.091,h-.09,.111,.034);
      for(let j=0;j<7;j++) {
        const x=(j-3)*(w-.417)/7;
        b.coat(j%2?enamel:iron,Skin.Panel).box(x,.193,.037,(w-.441)/7-.018,2.051,.139,.049);
        if(j===0||j===6) hatch(b,x,.361,.113,.877,1.477,steel,Print.Danger);
        if (Math.abs(j-3)===2) b.coat(steel,Skin.Slats).box(x,.311,.114,.972,1.182,.052,.031);
        bolts(b,x,.201,.117,.471,.894,.027);
      }
      b.coat(c,Skin.Caution).box(0,-h/2+.284,.084,w-.211,.468,.089,.021);
      b.light(0xff771b,6.437).box(0,-h/2+.081,.113,w-.276,.072,.069,.017);
      b.coat(steel).box(0,-h/2+.568,.112,w-.323,.063,.081,.015);
      const red=0xff3918;
      for(const sign of pair) {
        for(let j=0;j<4;j++) {
          const x=sign*(1.339+.479*j);
          for(const u of pair)
            b.light(red,5.579).link([x+u*.179,.673,.169],[x,.456,.169],.089,.056,0,.008);
        }
        b.coat(wax,Skin.Decal,.067,Print.Barcode).panel(sign*1.478,-.535,.118,.911,.277);
      }
      lightbox(b,30,0,.121,.203,1.732,1.016,0xffb342,2.448,true);
    });
    b.coat(steel,Skin.Serrated).box(s*(w/2-.096),0,0,.188,h,d,.033);
  }
}
