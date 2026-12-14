/**
 * Power hall forgings, separate from the spinning assemblies. A lift shoe
 * receives two high voltage rails, porcelain-disk transformers and a
 * trussed bridge connection. Masts have a kinematic function in the
 * silhouette — supporting the collector — but are themselves static.
 */
import {at,type District,type Section} from './blueprint';
import {Press,Skin,type Point} from './fabricator';
import {Print} from '../lighting/letterpress';
import {black,bolt,bolts,coal,copper,display,enamel,fan,gantry,hatch,iron,lamp,
  mustard,oxide,pair,pi,quarter,railRun,riser,steel,turn,wax,zinc} from './hardware';
import {lightbox} from './signs';
import {locate,part,setPiece} from './landing';
import {layConduit} from './suspension';

const gold=0xffb43e,arc=0x6febff,ember=0xff3d21,mint=0x55ffcb,ceramic=0xb6d1cb,
  chrome=0x929691,gunmetal=0x374556,ballast=0x1b2631,oldPaint=0x916338;

function isolator(b:Press,x:number,y:number,z:number,h:number,n:number,r:number,live:number) {
  const ends=.16,pitch=(h-ends*2)/n;
  b.coat(iron).drum(x,y+h*.5,z,r*.67,h,20);
  for(const s of pair) {
    const a=y+h*.5+s*(h*.5-.14);
    b.coat(copper,Skin.Rust).drum(x,a,z,r*.84,.274,20,.031);
    b.coat(steel,Skin.Serrated).drum(x,a+s*.066,z,r*.901,.071,20,.009);
    b.light(live,1.896).drum(x,a+s*.131,z,r*.849,.056,20);
  }
  for(let i=0;i<n;i++) {
    const size=i%2?r*.876:r;
    if(b.lod) {
      b.coat(ceramic,Skin.Ceramic).drum(x,y+ends+pitch*(i+.53),z,size,pitch*.593,12,.023);
    } else {
      b.coat(i%3?ceramic:wax,Skin.Ceramic).lathe(x,y+ends+pitch*i,z,[
        [.48*size,0],[.741*size,.012],[.969*size,.037],[size,.062],[size,.09],
        [.947*size,.118],[.612*size,.164],[.517*size,pitch-.031],[.477*size,pitch],
      ],24);
      b.coat(iron,Skin.Rust).drum(x,y+ends+pitch*i+.012,z,.527*size,.029,20,.008);
    }
  }
}

/** A shaft has one service side at +Z. The other three sides are
 * finished as well: the last two platforms allow a sightline back
 * behind the transformer yokes. */
export function riserMast(b:Press,k:number) {
  const lava=k===1,c=lava?ember:gold,trim=lava?arc:mint;
  const h=lava?24.6:27.3;
  b.coat(iron,Skin.Rust).box(0,.468,0,4.21,.936,3.924,.191);
  b.coat(black,Skin.Rubber).box(0,1.034,0,3.611,.311,3.377,.077);
  b.coat(enamel,Skin.Rust).box(0,1.702,0,3.718,1.117,3.389,.158);
  for(const side of pair) {
    b.coat(oxide,Skin.Rust).box(0,side*.53+1.684,0,3.879,.177,3.577,.042);
    b.light(trim,2.641).box(side*1.947,.977,0,.096,.122,2.433,.022);
    b.coat(mustard,Skin.Caution).panel(0,1.681,side*1.697,3.383,.436,false);
    for(let j=-3;j<=3;j++)bolt(b,j*.534,.941,side*1.826,.082,true);
  }
  b.coat(ballast,Skin.Carbon).box(0,h*.5+.761,0,2.376,h-2.674,2.197,.192);
  const bays=5,dh=(h-4.387)/bays;
  for(let i=0;i<bays;i++) {
    const y=2.587+dh*(i+.5);
    for(let a=0;a<4;a++)b.local(0,y,0,a*quarter,()=>{
      const front=a===0;
      b.coat((i+a)%3===0?oldPaint:gunmetal,Skin.Rust).box(0,0,1.071,2.142,dh-.192,.384,.071);
      b.coat(coal,Skin.Slats).box(0,.064,1.272,1.819,dh-.681,.114,.037);
      b.coat(steel).box(0,dh*.5-.126,1.278,2.67,.236,.43,.033);
      for(const s of pair) {
        b.coat(iron,Skin.Rust).box(s*1.122,0,1.274,.273,dh-.233,.421,.041);
        b.coat(steel).box(s*1.094,0,1.474,.156,dh-.674,.086,.013);
        if(front) {
          b.coat(black,Skin.Rubber).box(s*.761,0,1.421,.242,dh-.926,.273,.033);
          b.light(i%2?trim:c,2.227).box(s*.76,.133,1.576,.112,dh-1.563,.113,.022);
        }
      }
      if(front&&i%2===0) {
        fan(b,0,.59,1.413,.629);
        hatch(b,.019,-.734,1.421,1.19,1.098,gunmetal,i?Print.Grid:Print.Danger);
      } else {
        const s=(i+a)%2?1:-1;
        b.coat(iron,Skin.Rust).link([-s*.837,-dh*.5+.131,1.368],[s*.837,dh*.5-.147,1.372],.226,.312,0,.033);
        if(!b.lod)for(let j=0;j<9;j++) {
          b.coat(enamel,Skin.Panel).box(0,(j-4)*.315,1.316,1.739,.066,.179,.012);
        }
      }
      if(!b.lod) {
        bolts(b,0,0,1.512,1.107,dh*.5-.436,.041);
        for(const side of pair) {
          b.coat(zinc).box(side*.854,-dh*.5+.368,1.421,.286,.229,.262,.037);
          bolt(b,side*.854,-dh*.5+.369,1.548,.067);
        }
      }
    });
  }
  for(const s of pair) {
    riser(b,s*1.736,1.614,-.862,h-2.017,.37,lava?oxide:copper,2.48);
    riser(b,s*1.654,1.897,-.137,h-2.117,.236,steel,3.19);
    for(let j=0;j<3;j++) {
      const base=2.206+j*(h-3.179)/3;
      const len=(h-3.179)/3-.162;
      isolator(b,s*1.727,base,1.193,len,Math.floor(len/.318),.462,j===1?trim:c);
      b.coat(oxide,Skin.Rust).box(s*1.463,base-.053,.176,1.319,.293,3.127,.047);
      b.light(c,2.392).box(s*1.497,base,1.741,.931,.135,.091,.013);
    }
    if(!b.lod) {
      b.coat(copper,Skin.Rust).conduit([[s*1.746,1.731,.036],[s*1.951,2.047,.051],
        [s*1.932,3.669,.027],[s*1.996,4.129,.61],[s*1.729,5.019,.632]],.131,.277,12,5);
      b.coat(coal,Skin.Carbon).cable([s*1.981,4.928,-1.032],[s*1.918,4.631,.946],1.047,.083,19,10);
    }
  }
  const walk=h-1.989;
  gantry(b,0,walk-.71,2.031,5.16,1.302,1.671,steel,1.328);
  b.coat(steel,Skin.Serrated).box(0,walk,2.088,5.373,.149,1.913,.031);
  railRun(b,0,walk+.073,2.996,5.293,mustard,1.168);
  lightbox(b,k?30:64,0,walk-.744,2.804,3.773,.973,c,3.08,true);
  b.coat(gunmetal,Skin.Panel).box(0,h-.182,0,4.613,1.762,3.931,.183);
  b.coat(iron,Skin.Rust).box(0,h+.841,0,4.914,.447,4.14,.077);
  lamp(b,0,h-.274,1.983,3.947,trim,4.784);
  for(const s of pair) {
    b.coat(black,Skin.Rubber).box(s*2.291,h-.209,0,.131,.858,3.241,.039);
    b.light(c,3.018).box(s*2.362,h-.217,0,.082,.203,3.067,.023);
    isolator(b,s*1.291,h+1.069,.262,2.516,7,.375,c);
    b.coat(iron,Skin.Rust).drum(s*1.292,h+3.618,.263,.533,.296,22,.041);
    b.coat(copper,Skin.Rust).drum(s*1.291,h+4.023,.262,.137,.801,14,.019);
    b.light(c,4.974).drum(s*1.293,h+4.482,.263,.152,.23,18,.039);
  }
  display(b,0,3.946,1.736,1.161,.578,k?Print.Ignition:Print.Relay,trim,2.492);
}

export function slipTower(w:District,q:Section,x:number,y:number,s:number,k:number,yaw=0) {
  const h=k?24.6:27.3;
  const a=setPiece(w,q,locate(q,x,y,s,yaw),'riserMast',k,iron,[0,.473,0,4.219,.946,3.927]);
  part(w,a,[0,1.596,0,3.856,1.311,3.482]);
  part(w,a,[0,h*.5+.721,.068,2.886,h-2.627,2.973]);
  for(const d of pair) {
    part(w,a,[d*1.732,h*.5+.801,-.839,.822,h-1.659,.822],'pipe').shape='drum';
    part(w,a,[d*1.664,h*.5+.711,-.129,.519,h-1.751,.519],'pipe').shape='drum';
    part(w,a,[d*1.723,h*.5+.675,1.193,.916,h-1.534,.916],'pipe').shape='drum';
    part(w,a,[d*1.291,h+2.343,.262,.711,2.631,.711],'pipe').shape='drum';
    part(w,a,[d*1.292,h+4.112,.263,.324,1.026,.324],'pipe').shape='drum';
  }
  part(w,a,[0,h-.101,0,4.711,2.217,4.101]);
  part(w,a,[0,h-2.658,2.053,5.29,1.481,1.94]);
  part(w,a,[0,h-1.319,2.997,5.301,1.219,.108],'rail');
  part(w,a,[0,h-2.696,2.954,3.923,1.122,.346],'sign');
  w.spill(q,x+Math.sin(yaw)*1.978,y+6.783,s-Math.cos(yaw)*1.978,k?ember:gold,69,13.711);
  w.spill(q,x+Math.sin(yaw)*2.114,y+h-.558,s-Math.cos(yaw)*2.114,k?arc:mint,127,18.92);
  w.emitter(q,'steam',x,y+h+1.371,s,k?0xc7dfff:0xffd099,2.031);
  return a;
}

/** Single-stroke compressed capitals made of independently replaceable
 * tube runs. Coordinates are a sign painter's grid. O is octagonal,
 * L has a short return, H two vertical returns, W a distinct spine.
 * No glyphs in the logotype are textures, sprites or remote fonts. */
const lines:Record<string,number[][]>={
  A:[[0,0,0,7,2,10,6,10,8,7,8,0],[.1,4,7.9,4]],
  C:[[8,7,8,8,6,10,2,10,0,8,0,2,2,0,6,0,8,2,8,3]],
  D:[[0,0,0,10,5,10,8,7,8,3,5,0,0,0]],
  E:[[8,10,0,10,0,0,8,0],[0,5,6,5]],
  F:[[8,10,0,10,0,0],[0,5,6,5]],
  H:[[0,0,0,10],[8,0,8,10],[0,5,8,5]],
  I:[[1,0,7,0],[4,0,4,10],[1,10,7,10]],
  K:[[0,0,0,10],[0,4,8,10],[2,5,8,0]],
  L:[[0,10,0,0,8,0,8,1]],
  M:[[0,0,0,10],[0,10,4,5],[4,5,8,10],[8,10,8,0]],
  N:[[0,0,0,10],[0,10,8,0],[8,0,8,10]],
  O:[[2,0,0,2,0,8,2,10,6,10,8,8,8,2,6,0,2,0]],
  R:[[0,0,0,10,6,10,8,8,8,6,6,5,0,5],[3,5,8,0]],
  S:[[8,8,7,10,2,10,0,8,0,6,1,5,7,5,8,4,8,2,6,0,1,0,0,2]],
  T:[[0,10,8,10],[4,10,4,0]],
  U:[[0,10,0,2,2,0,6,0,8,2,8,10]],
  W:[[0,10,0,0],[0,0,4,5],[4,5,8,0],[8,0,8,10]],
  X:[[0,0,8,10],[0,10,8,0]],
  Y:[[0,10,0,8,4,5,8,8,8,10],[4,5,4,0]],
};
function letter(b:Press,c:string,x:number,y:number,unit:number,rgb:number) {
  if(c===' ')return;
  const sockets=new Set<string>();
  for(const run of lines[c]) {
    const path:Point[]=[];
    for(let j=0;j<run.length;j+=2) {
      const X=x+(run[j]-4+.103*(run[j+1]-5))*unit,Y=y+(run[j+1]-5)*unit;
      path.push([X,Y,.842]);
      const node=run[j]+':'+run[j+1];
      if(sockets.has(node)) {
        if(c==='M'||c==='N'||c==='W')b.local(X,Y,.838,0,()=>{
          b.light(rgb,3.204).drum(0,0,0,unit*.677,unit*1.149,13,unit*.27);
        },quarter);
        continue;
      }
      sockets.add(node);
      if(!b.lod) {
        b.coat(black).link([X,Y,.334],[X,Y,.811],.086,.087,9);
        b.coat(chrome).link([X,Y,.637],[X,Y,.781],.114,.103,11);
      }
    }
    b.coat(steel).tube(path.map(([u,v])=>[u,v,.633] as Point),unit*.782,b.lod?7:10);
    b.light(rgb,3.196).tube(path,unit*.603,b.lod?8:14);
  }
}

const destinations=[
  {text:'HOLLOW SUN',c:gold,alt:mint,spacing:1.321},
  {text:'DYNAMO',c:ember,alt:arc,spacing:1.798},
  {text:'RED LINE',c:0xff372d,alt:0xfcecc7,spacing:1.259},
  {text:'RELAY',c:0x57f4ff,alt:0xffc75d,spacing:1.538},
  {text:'LIFT STACK',c:0xff9831,alt:0x85e7ff,spacing:1.101},
  {text:'FLUX',c:0xff4a23,alt:0xffb440,spacing:1.847},
  {text:'DUSK ARRAY',c:0xff2171,alt:0x92b3ff,spacing:1.289},
] as const;
export function stationType(b:Press,k:number) {
  const {text,c,alt,spacing}=destinations[k];
  const unit=spacing/10.83,d=text.length*spacing+.91,h=unit*10+1.134;
  b.coat(iron,Skin.Rust).box(0,0,-.163,d,h,.743,.107);
  b.coat(black,Skin.Slats).box(0,0,.191,d-.309,h-.277,.221,.053);
  gantry(b,0,0,-.641,d-.243,h-.537,.692,gunmetal,1.271);
  for(const a of pair) {
    b.coat(steel,Skin.Rust).box(0,a*(h*.5-.093),.313,d+.073,.19,.549,.041);
    b.light(alt,1.861).box(0,a*(h*.5-.196),.581,d-.654,.037,.061,.012);
    b.coat(chrome).box(a*(d*.5-.074),0,.283,.186,h+.091,.527,.049);
    for(let j=0;j<5;j++) {
      const x=a*(d*.5-.843-j*.348);
      b.light(j===1?c:alt,2.887).box(x,-h*.5+.111,.623,.267,.076,.147,.012);
      if(!b.lod)bolt(b,x,h*.5-.091,.597,.044);
    }
    if(!b.lod)b.coat(coal,Skin.Rubber).cable([a*d*.364,-h*.5,.097],[a*d*.227,-h*.5,-.414],.527,.061,22,10);
  }
  for(let i=0;i<text.length;i++) {
    const x=(i-(text.length-1)*.5)*spacing;
    b.coat(iron,Skin.Rust).box(x,0,.293,.088,h-.337,.113,.023);
    letter(b,text[i],x,.013,unit,c);
  }
}

export function nameplate(w:District,q:Section,x:number,y:number,s:number,k:number,yaw=0) {
  const {text,spacing,c:tint}=destinations[k];
  const width=text.length*spacing+.91;
  const p=setPiece(w,q,locate(q,x,y,s,yaw),'stationType',k,iron,
    [0,0,-.099,k<2?k?11.724:14.134:width+.061,
      k<2?k?2.873:2.426:spacing*10/10.83+1.211,1.867],'sign','neon');
  for(const d of pair) {
    const X=d*(k<2?k?4.143:5.274:width*.357);
    layConduit(w,q,[at(p,X,-.321,.361),at(p,X,.746,.467),at(p,X,2.217,.512),
      at(p,X,2.327,2.363)],.216,oxide,3);
    w.light(q,x+Math.cos(yaw)*X+Math.sin(yaw)*1.443,y-.461,
      s+Math.sin(yaw)*X-Math.cos(yaw)*1.443,tint,62,13.865);
  }
  w.emitter(q,'neonFlicker',x+Math.sin(yaw)*1.412,y-.638,s-Math.cos(yaw)*1.412,tint,1.754);
}
