/** Freight-street paving. Traffic still rides the exact continuous floor
 * collider. Visual expansion gaps are narrow enough not to trap a wheel.
 * The support slab, grates, channels and painted castings are separate
 * from the reflective faces so the mirror camera sees the right geometry. */
import type { District, Section } from './blueprint';
import { Press, Skin } from './fabricator';
import { Print } from '../lighting/letterpress';
import { black,coal,iron,mustard,pair,steel,zinc,bolt,grate,oxide,rust } from './hardware';
import { gutterLitter } from './market';

import {drainStamp} from './drainage';
export const isQuay=(q:Section)=>q.id===0 || q.id===2;
// The surface mask, construction and rain contacts must all agree. A
// hydraulic run is specified by its purpose, not its distance from spawn.
export const isOutfall=(q:Section)=>q.type==='surf';
export const hero=(q:Section)=>q.id<=3 || isOutfall(q);

function hydrantCover(b:Press,x:number,z:number,r=.58) {
  b.coat(black).drum(x,.001,z,r,.009,60);
  b.coat(steel).ring(x,.006,z,r*.87,r,.019,60);
  b.coat(iron,Skin.Rust).drum(x,.005,z,r*.85,.015,60,.017);
  b.coat(steel).ring(x,.011,z,r*.57,r*.588,.017,60);
  for (let j=0;j<12;j++) {
    const a=j*Math.PI/6;
    bolt(b,x+r*.937*Math.cos(a),.018,z+r*.937*Math.sin(a),.018,true);
  }
  for (let i=-4;i<=4;i++) {
    const d=i*r*.146,w=Math.sqrt((.81*r)**2-d*d)*2;
    b.coat(zinc,Skin.Rust).box(x,.018,z+d,w,.009,.013,.003);
  }
  b.coat(0xd4be80,Skin.Decal,.05,Print.Serial).patch(x,.024,z,r*.86,r*.43);
}
function services(b:Press,x:number,z:number,w:number,d:number,light:boolean) {
  b.coat(black,Skin.Rubber).box(x,-.162,z,w-.013,.05,d-.018,.012);
  if (light) {
    for (const s of pair) {
      b.light(0xff3619,2.7).box(x+s*w*.19,-.128,z,.063,.053,d-.09,.011);
      b.coat(oxide,Skin.Rust,.33).box(x+s*w*.38,-.132,z,.043,.037,d-.091,.005);
    }
  }
  grate(b,x,.001,z,w-.034,d-.028,.114);
}

/** Reflect asphalt in long irregular fields; concrete strip, fasteners and
 * gutters constrain the glints rather than painting a regular checkerboard. */
export function buildStreet(city:District,q:Section,deck:Press,trim:Press) {
  const rng=city.rng.fork('drainage:'+q.id);
  deck.resetFrame(q);trim.resetFrame(q);
  const h=q.width/2,l=q.length,market=q.type==='arena';
  trim.coat(0x11161b,Skin.Tar).box(0,-.764,-l/2,q.width,1.032,l,.093);
  const sew=market?-2.72:1.38;
  const roadL=market?-5.52:-4.22, roadR=market?3.81:4.47;
  const seam=market?.87:.73;
  const body=(left:number,right:number,palette:readonly number[],material:Skin,splits:number,scale:number)=>{
    const width=(right-left)/splits;
    for (let j=0;j<splits;j++) {
      let leftStation=0;
      const x=left+width*(j+.5);
      for (let k=0;leftStation<l-.01;k++) {
        const start=leftStation;
        let d=Math.min(rng.range(scale*.64,scale*1.33),l-start);
        if (l-start-d<scale*.46) d=l-start;
        const z=-start-d*.5;
        const shade=rng.pick(palette);
        const bevel=material===Skin.Asphalt?.008:.018;
        const outlet=x<roadL?roadL-.071:x>roadR?roadR+.071:sew;
        const grade=drainStamp(q,x,outlet,rng.int(0,17));
        deck.coat(shade,material,0,grade).box(x,-.095,z,width-.009,.19,d-.015,bevel);
        if (material!==Skin.Asphalt && !trim.lod) {
          for (const a of pair) for (const b of pair) bolt(trim,x+a*(width/2-.083),.001,z+b*(d/2-.067),.014,true);
          if (rng.chance(.27)) {
            trim.coat(0xd2c190,Skin.Decal,.038,rng.pick([Print.Barcode,Print.Grid,Print.Vent]))
              .patch(x,.003,z,width*.33,Math.min(d*.44,.32));
          }
        }
        leftStation+=d;
      }
    }
  };
  const tar=[0x43464c,0x4a5055,0x515057,0x4a494a,0x42484d];
  const paving=[0x75767b,0x6a7074,0x696d74,0x666667,0x575e64];
  const concrete=[0x60666c,0x555e66,0x5c636c,0x636970];
  body(roadL,sew-seam/2,market?concrete:tar,market?Skin.Pavement:Skin.Asphalt,market?2:1,market?3:8.75);
  body(sew+seam/2,roadR,market?concrete:tar,market?Skin.Pavement:Skin.Asphalt,market?3:1,market?3:7.5);
  body(-h,roadL-.14,paving,Skin.Pavement,market?3:2,2.77);
  body(roadR+.14,h,paving,Skin.Pavement,market?4:2,2.43);
  for (const x of [roadL-.071,roadR+.071]) {
    trim.coat(black).box(x,-.073,-l/2,.137,.144,l-.071,.017);
    trim.coat(steel).box(x,-.018,-l/2,.057,.042,l-.02,.007);
    for (let z=-.43;z>-l;z-=1.17) {
      trim.coat(iron).box(x,.004,z,.108,.013,.21,.004);
      bolt(trim,x,.014,z,.018,true);
    }
  }
  // The utility trench jogs visually between plates and open bars, with real
  // recessed pipes underneath the latter. Its collider remains a flush grate.
  const count=Math.ceil(l/1.62),span=l/count;
  for (let i=0;i<count;i++) {
    const z=-span*(i+.5);
    if (i%8>=3 && i%8<=6) {
      services(trim,sew,z,seam,span,market || i%7===0);
    } else {
      deck.coat(i%2?iron:steel,Skin.Panel).box(sew,-.078,z,seam-.019,.156,span-.023,.018);
      if (!trim.lod) for (const s of pair) {
        trim.coat(black).box(sew,.003,z+s*(span*.45-.105),seam*.43,.008,.061,.002);
        trim.coat(zinc).box(sew,.009,z+s*(span*.45-.105),seam*.29,.013,.018,.003);
      }
    }
    for (const side of pair) {
      const x=sew+side*(seam*.5-.017);
      trim.coat(rust,Skin.Rust).box(x,-.034,z,.036,.064,span-.022,.009);
    }
  }
  hydrantCover(trim,-2.26,-12.79,.551);
  hydrantCover(trim,3.18,-28.69,.493);
  for (let i=0;i<9;i++) {
    const x=rng.pick([roadL+.34,roadR-.31]),z=-rng.range(2.18,l-1.6);
    trim.coat(mustard,Skin.Mark).patch(x,.0046,z,.071,rng.range(.49,1.9));
    trim.coat(0xd9d4b8,Skin.Decal,.02,Print.Grid).patch(x,.006,z+.13,.26,.76);
  }
  // A series of worn overspray stencils is close enough to read from a
  // crouch. Leave the entire upper half of the route legible in a run.
  trim.coat(0xa7a595,Skin.Decal,0,market?Print.Dock:Print.Twelve).patch(market?-.07:-2.14,.005,-18.1,1.65,2.25);
  trim.coat(0xa7a595,Skin.Decal,0,market?Print.Serial:Print.Dock).patch(-2.15,.007,-16.35,1.58,.57);
  // A tide line, washed into corners by the wind and traffic. Keep the
  // start's guide mark clear, less material in the centre of the footway.
  const discard=market?
    [[-6.114,9.612],[-5.93,12.79],[-6.124,16.773],[-5.613,19.866],[-7.451,26.926],[-3.329,29.113],
      [5.611,11.43],[7.736,13.191],[4.591,16.073],[6.359,19.804],[4.159,23.126],[7.283,25.266],[3.129,32.831],
      [-.748,14.856],[1.424,22.341],[-3.109,34.149]]:
    [[-4.352,9.91],[-3.72,12.781],[-4.107,15.572],[-5.017,17.694],[-4.046,19.764],[-4.293,24.97],
      [-6.156,26.641],[-4.241,32.84],[4.903,8.81],[5.314,11.924],[4.086,14.539],[4.913,18.394],[5.123,23.536],
      [5.714,26.009],[4.314,29.816],[6.728,32.591],[1.42,21.268],[1.374,27.048],[1.768,35.446]];
  for (const [x,s] of discard) {
    const count=Math.abs(x)>3?rng.int(0,4):0;
    trim.local(x,0,-s,rng.range(-2.49,3.049),()=>gutterLitter(trim,count));
  }
  for (const side of pair) {
    trim.coat(iron).box(0,-.47,side>0?-l+.014:-.014,q.width-.34,.89,.082,.027);
    for (let x=-h+1;x<h-.4;x+=1.49) {
      trim.coat(0x7f5231,Skin.Caution).box(x,-.248,side>0?-l-.026:.026,1.24,.32,.041,.008);
      trim.light(0xffbf6b,4.3).box(x,-.088,side>0?-l-.058:.058,.76,.083,.047,.013);
    }
  }
  trim.coat(0xf2ad38,Skin.Caution).patch(0,.005,-l+.46,q.width-1.98,.27,false);
  trim.light(market?0xff1986:0xa4ffff,1.6).box(0,-.008,-l+.062,q.width-1.8,.034,.081,.011);
}
