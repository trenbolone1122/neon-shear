/**
 * Travelling hoists along the approach to the crown. The mechanical
 * envelope remains the one declared by the route: the player can swing
 * very close to these. Stack up the cheek plates, roller channel, wire
 * slots and upper/conductor flange IN the section, not out over the lane.
 * The visible amber/cyan reticle below the traveller is an optical target.
 */
import type {Section,Solid} from './blueprint';
import {Press,Skin} from './fabricator';
import {Print} from '../lighting/letterpress';
import {black,bolt,bolts,coal,copper,enamel,iron,mustard,oxide,pair,quarter,steel,wax,zinc} from './hardware';

const sunset=0xff9841, arc=0x67e4ff, flag=0xff4f27, bone=0xd2dee7;
const spindle=0x46585e;

function column(b:Press,w:number,h:number,d:number,q:Section) {
  const amber=q.district===8?sunset:flag;
  const hw=w*.5,hh=h*.5,hd=d*.5;
  const count=Math.ceil(h/2.679),pitch=h/count;
  b.coat(iron,Skin.Rust).box(0,0,0,w-.093,h-.042,d-.258,.033);
  b.coat(coal,Skin.Rubber).box(0,-hh+.052,0,w,.104,d,.017);
  b.coat(enamel,Skin.Rust).box(0,hh-.129,0,w,.244,d,.019);
  b.coat(steel,Skin.Rust).box(0,0,-hd+.085,w-.063,h-.053,.102,.014);
  for(const s of pair) {
    b.coat(spindle,Skin.Panel).box(s*(hw-.061),0,0,.093,h-.153,d-.139,.014);
    b.coat(copper,Skin.Rust).link([s*.318,-hh+.064,hd-.094],[s*.318,hh-.129,hd-.094],.125,.126,12);
    b.coat(steel).box(s*(hw-.052),0,hd-.073,.103,h-.049,.128,.011);
    b.coat(zinc).box(s*(hw-.027),0,-hd+.093,.053,h-.053,.109);
    b.local(0,0,0,s*quarter,()=>{
      b.coat(black,Skin.Slats).panel(.019,.014,hw-.012,d-.418,h-.716,false);
      for(let j=0;j<count;j++) {
        const y=(j+.5)*pitch-hh;
        b.coat(oxide,Skin.Rust).panel(.017,y,hw-.005,d-.463,pitch-.141,false);
        b.coat(coal,Skin.Rubber).panel(.027,y+.081,hw,.428,pitch-.512,false);
        b.light(j===1||j===count-2?amber:arc,1.929).panel(.086,y+.077,hw+.003,.079,pitch-.793,false);
        if(!b.lod) {
          b.coat(wax,Skin.Decal,.06,j%3?Print.Grid:Print.Serial).panel(-.184,y-.183,hw+.007,.288,.476);
          b.coat(black,Skin.Streak).panel(-.113,y-.164,hw+.011,.588,1.482);
        }
      }
    });
  }
  for(let j=0;j<count;j++) {
    const y=(j+.5)*pitch-hh;
    b.coat(j%3===1?enamel:steel,Skin.Rust).box(0,y,hd-.114,.477,pitch-.114,.128,.019);
    b.coat(black,Skin.Rubber).box(-.074,y+.021,hd-.053,.179,pitch-.311,.063,.013);
    b.light(j%3===1?amber:bone,j%3===1?3.108:1.162).box(-.074,y+.109,hd-.013,.049,pitch-.671,.032,.008);
    b.coat(oxide,Skin.Rust).box(0,y-pitch*.5+.061,-.002,w+.025,.123,d+.014,.023);
    b.coat(zinc).box(0,y-pitch*.5+.137,-.001,w+.011,.024,d+.009,.006);
    if(j===1||j===count-2) {
      b.coat(mustard,Skin.Caution).panel(.131,y+.083,hd-.043,.191,1.472,false);
      b.coat(black).box(0,y-.632,hd-.043,.819,.268,.099,.016);
      b.light(amber,2.476).panel(.051,y-.653,hd+.012,.524,.074);
    }
    for(const s of pair) {
      b.coat(spindle,Skin.Rust).box(s*.339,y+.751,hd-.096,.141,.246,.177,.019);
      if(!b.lod) {
        bolt(b,s*.337,y+.776,hd-.001,.043);
        bolt(b,s*.414,y-pitch*.5+.067,hd+.012,.036);
      }
    }
  }
}

function runway(b:Press,w:number,h:number,d:number,q:Section) {
  const t=q.district===8?sunset:flag;
  const hw=w*.5,hh=h*.5,hd=d*.5;
  const n=Math.floor(w/1.199),pitch=w/n;
  b.coat(spindle,Skin.Rust).box(0,0,0,w,h-.153,d-.392,.024);
  for(const s of pair) {
    b.coat(steel,Skin.Rust).box(0,s*(hh-.06),0,w,.114,d,.022);
    b.coat(black,Skin.Rubber).box(0,s*(hh-.171),0,w,.103,d-.099,.016);
    b.coat(oxide).box(0,s*(hh-.161),hd-.052,w,.057,.047,.006);
    b.coat(copper,Skin.Rust).link([-hw+.112,-.178,s*(hd-.095)],[hw-.102,-.178,s*(hd-.095)],.109,.108,10);
  }
  for(let j=0;j<n;j++) {
    const x=(j+.5)*pitch-hw;
    const odd=(j%2)*2-1;
    for(const s of pair) {
      b.coat(j%5?iron:mustard,Skin.Rust).box(x,0,s*(hd-.184),pitch-.036,.631,.122,.021);
      b.coat(black,Skin.Grate).box(x,0,s*(hd-.121),pitch-.203,.479,.016);
      b.coat(enamel,Skin.Rust).link([x-pitch*.438,.281*odd,s*(hd-.102)],
        [x+pitch*.438,-.284*odd,s*(hd-.102)],.181,.134,0,.016);
      b.coat(steel,Skin.Rust).box(x-pitch*.5+.042,0,s*(hd-.117),.091,h-.157,.213,.014);
    }
    if(j%4===1) {
      b.coat(black).box(x,.013,hd-.031,pitch-.228,.351,.093,.021);
      b.light(j===1||j===n-3?t:arc,3.815).panel(x,.061,hd+.018,pitch-.386,.123);
      b.coat(mustard,Skin.Caution).panel(x,-.091,hd+.019,pitch-.342,.109,false);
    }
    if(!b.lod) {
      bolts(b,x,.002,hd+.006,pitch*.442,.341,.036);
      if(!(j%3))b.coat(wax,Skin.Decal,.12,Print.Grid).panel(x,-.302,hd-.007,.434,.104);
    }
  }
}

function traveller(b:Press,q:Section) {
  const hot=q.district===8?sunset:flag;
  b.coat(iron,Skin.Rust).box(0,.166,0,1.387,1.04,1.358,.072);
  b.coat(enamel,Skin.Panel).box(0,.331,.611,1.404,.467,.188,.049);
  b.coat(black,Skin.Rubber).box(0,.287,.691,1.327,.211,.039,.018);
  b.light(hot,4.18).box(0,.29,.713,1.178,.062,.029,.008);
  b.coat(mustard,Skin.Caution).panel(0,.482,.713,1.238,.134,false);
  b.coat(spindle,Skin.Rust).box(0,-.387,0,1.274,.473,1.298,.057);
  b.coat(iron,Skin.Slats).box(0,-.514,0,1.294,.183,1.256,.026);
  b.coat(black,Skin.Rubber).box(0,-.661,0,1.094,.113,1.241,.019);
  for(const s of pair) {
    b.coat(steel,Skin.Rust).box(s*.624,-.103,.196,.174,.907,.747,.021);
    b.coat(oxide,Skin.Rust).box(s*.486,-.159,.649,.218,.439,.129,.037);
    b.local(s*.481,-.166,.664,0,()=>{
      b.coat(steel).drum(0,0,0,.19,.104,18,.021);
      b.coat(black,Skin.Rubber).drum(0,.038,0,.143,.077,18,.017);
      b.light(arc,3.139).ring(0,.079,0,.083,.131,.029,24);
    },quarter);
    b.coat(zinc).box(s*.648,.565,0,.123,.253,1.412,.013);
  }
  b.coat(wax,Skin.Decal,.086,Print.Serial).panel(0,-.183,.681,.424,.334);
  b.local(0,-1.25,0,0,()=>{
    b.light(0xff951d,5.327).ring(0,0,0,.91,1,.086,72);
    b.light(arc,3.8).ring(0,0,0,.55,.59,.095,56);
  },quarter);
}

export function pressHoist(b:Press,q:Section,s:Solid) {
  b.resetFrame(s);
  if(s.feature==='grapple')traveller(b,q);
  else if(s.size.x>s.size.y)runway(b,s.size.x,s.size.y,s.size.z,q);
  else column(b,s.size.x,s.size.y,s.size.z,q);
}
