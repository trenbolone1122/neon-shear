/**
 * Relay Roofs · the shore receivers.
 *
 * The paraboloid, struts and feed are made at local zero; +Z points out
 * along the aerial axis. The elevation joint tilts the receiver alone.
 * Its staircase, support and electrical cabinet stay upright. There is
 * deliberately no planar solid in front of the reflected surface.
 */
import {at,type District,type Frame,type Section,type TriangleShell} from './blueprint';
import {Press,Skin,type Point} from './fabricator';
import {locate,part,setPiece} from './landing';
import {Print} from '../lighting/letterpress';
import {black,bolt,bolts,coal,copper,display,enamel,gantry,grate,hatch,iron,lamp,
  mustard,oxide,pair,pi,quarter,railRun,riser,steel,turn,wax,zinc} from './hardware';
import {tubeShell} from './suspension';

const ceramic=0x98a6a9,pearl=0xd9ded4,tarnish=0x567171,base=0x395063;
const cool=0x56e4ff,amber=0xffa13f,coral=0xff3d59,ivory=0xdfffee;
const faceTone=[cool,amber,coral] as const;
const backing=.192;
const lip=4.341;
const gain=.076;
const focal=1/(4*gain);
const flare=(r:number)=>r*r*gain;
const elevation=(k:number)=>[-.163,-.367,-.289][k];
const polar=(r:number,t:number,z:number):Point=>[r*Math.cos(t),r*Math.sin(t),z];
function worldPoint(f:Frame,k:number,p:Point) {
  const [x,y,z]=p;
  const a=elevation(k),u=Math.cos(a),v=Math.sin(a);
  return at(f,x,u*y-v*z,-u*z-v*y);
}

/** Sample both surfaces in the same order around a common edge. A
 * real pole is used at each centre rather than 72 superposed poles.
 * Feed, three stays and the azimuth motor get their own solid parts.
 */
export function reflectorSkin(f:Frame,k:number):TriangleShell {
  const count=72;
  const radii=[.433,.972,1.683,2.413,3.168,3.89,lip];
  const pos:number[]=[],idx:number[]=[];
  const emit=(p:Point)=>{
    const {x,y,z}=worldPoint(f,k,p);
    pos.push(x,y,z);
  };
  const step=1+count*radii.length;
  for(const side of [0,1]) {
    const base=side*step;
    const plate=(a:number,b:number,c:number)=>{
      if(side)idx.push(a,c,b);
      else idx.push(a,b,c);
    };
    emit([0,0,-side*backing]);
    for(let j=0;j<radii.length;j++) {
      const radius=radii[j],z=flare(radius)-side*backing;
      for(let h=0;h<count;h++) {
        const a=base+1+count*j+h,b=base+1+count*j+(h+1)%count;
        emit(polar(radius,h*turn/count,z));
        if(!j)plate(base,a,b);
        else {
          plate(a-count,a,b);
          plate(a-count,b,b-count);
        }
        if(j===radii.length-1&&!side)idx.push(a+step,b+step,b,a+step,b,a);
      }
    }
  }
  return {positions:new Float32Array(pos),indices:new Uint32Array(idx),topCount:0};
}

const legs=Array.from({length:3},(_,j)=>{
  const a=(j/3+.25)*turn;
  return [polar(3.978,a,flare(3.978)),polar(.338,a,focal+.219)] as const;
});

/** Eighteen individually edged porcelain stampings, each with a step
 * down to the graphite back and a broken, illuminated calibration mark.
 * Lights do not draw across gaps in the rim.
 */
function vanes(b:Press,k:number) {
  const ink=faceTone[k];
  const radii=[.455,1.222,1.986,2.711,3.419,3.957,4.28];
  const facets=b.lod?2:5;
  for(let i=0;i<18;i++) {
    const t=i*turn/18,v=(i+1)*turn/18;
    const bright=(i+2*k)%6===2;
    const panel=(i+3*k)%5===1?pearl:i%3===0?tarnish:ceramic;
    for(let j=0;j<radii.length-1;j++) {
      const lo=radii[j]+.009,hi=radii[j+1]-.009;
      const face=j===4&&bright?base:j===3&&i%5===2?enamel:panel;
      for(let h=0;h<facets;h++) {
        const l=t+.005+(v-t-.01)*h/facets,r=t+.005+(v-t-.01)*(h+1)/facets;
        const A=polar(lo,l,flare(lo)),B=polar(hi,l,flare(hi));
        const C=polar(hi,r,flare(hi)),D=polar(lo,r,flare(lo));
        b.coat(face,Skin.Panel,0,(31*i+19*j)%27,.767+.026*j).quad(A,B,C,D);
        if(!b.lod&&(j===3||j===5)&&i%3===1&&h===1) {
          const label=(a:number,angle:number):Point=>polar(a,angle,flare(a)+.032);
          b.coat(wax,Skin.Decal,.047,j===3?Print.Grid:Print.Barcode)
            .quad(label(lo,l),label(hi,l),label(hi,r),label(lo,r),true);
        }
        if(!b.lod&&j===2&&i%4===1&&h===0) {
          const stain=(a:number,angle:number):Point=>polar(a,angle,flare(a)+.028);
          b.coat(0x473337,Skin.Streak,0,11+i)
            .quad(stain(lo,l),stain(hi,l),stain(hi,r),stain(lo,r),true);
        }
        if(!b.lod) {
          b.coat(steel,Skin.Rust).quad(B,polar(hi,l,flare(hi)-.065),polar(hi,r,flare(hi)-.065),C);
          if(!h)b.coat(iron).quad(A,polar(lo,l,flare(lo)-.059),polar(hi,l,flare(hi)-.059),B);
        }
      }
      if(j===4&&bright) {
        const m=(t+v)*.5;
        b.light(ink,2.64).link(polar(3.499,m,flare(3.499)+.046),
          polar(3.896,m,flare(3.896)+.046),.177,.047);
      }
    }
    b.local(0,0,0,0,()=>{
      b.coat(i%3===0?oxide:steel,Skin.Rust).box(4.259,0,1.347,.349,.254,.329,.054);
      b.light(i%3===0?ivory:ink,i%3===0?3.847:2.988).box(4.253,.043,1.537,.131,.107,.079,.031);
      if(i%3===0) {
        b.coat(black,Skin.Rubber).box(4.541,0,1.273,.242,.352,.434,.033);
        b.coat(copper).box(4.654,.012,1.347,.137,.279,.286,.041);
        b.light(ink,3.811).box(4.738,.013,1.345,.068,.237,.218,.022);
      }
      if(!b.lod) {
        bolts(b,4.248,0,1.527,.123,.093,.025);
        b.coat(steel,Skin.Rust).link([.617,0,-.357],[4.131,0,1.069],.119,.148);
        for(let h=0;h<5;h++) {
          const a=.831+h*.653,c=.222+h*.264;
          b.coat(iron,Skin.Rust).link([a,0,c-.557],[a+.312,0,flare(a+.312)-.148],.058,.057);
        }
      }
    },0,t);
  }
}

function feed(b:Press,k:number) {
  const tint=faceTone[k];
  for(const [foot,head] of legs) {
    b.coat(black,Skin.Rubber).link(foot,head,.131,.131,24);
    b.coat(steel,Skin.Rust).link(foot,[foot[0]*.819,foot[1]*.819,foot[2]+.467],.194,.194,22);
    b.coat(copper).link(head,[head[0]*2.768,head[1]*2.768,head[2]-.383],.149,.149,19);
    b.local(...foot,0,()=>{
      b.coat(iron).box(0,0,.064,.351,.351,.204,.029);
      bolts(b,0,0,.182,.129,.129,.024);
    });
  }
  b.local(0,0,focal,0,()=>{
    b.coat(enamel,Skin.Rust).lathe(0,0,0,
      [[0,-.683],[.479,-.683],[.514,-.603],[.246,-.219],[.246,-.163],
        [.358,-.147],[.419,.112],[.448,.498],[.313,.591],[0,.591]],57);
    b.coat(copper).ring(0,-.607,0,.253,.514,.129,48);
    for(let j=0;j<5;j++)b.coat(steel).drum(0,-.249+j*.06,0,.317,.029,39);
    b.coat(black,Skin.Rubber).drum(0,.595,0,.339,.128,39,.021);
    b.light(tint,3.831).ring(0,.661,0,.222,.301,.057,44);
    b.coat(steel,Skin.Rust).drum(0,.659,0,.155,.23,26,.027);
    b.light(ivory,2.918).drum(0,.778,0,.086,.047,29);
  },quarter);
}

export function reflector(b:Press,k:number) {
  b.local(0,0,0,0,()=>{
    const profile:[number,number][]=[[0,-backing]];
    for(let i=1;i<=15;i++) {
      const r=lip*i/15;
      profile.push([r,flare(r)-backing]);
    }
    profile.push([lip,flare(lip)-.048]);
    for(let i=14;i>=0;i--) {
      const r=lip*i/15;
      profile.push([r,flare(r)-.048]);
    }
    b.local(0,0,0,0,()=>{
      b.coat(iron,Skin.Rust).lathe(0,0,0,profile,108);
      b.coat(coal,Skin.Serrated).ring(0,1.334,0,4.241,4.395,.27,121);
      b.light(faceTone[k],3.893).ring(0,1.472,0,4.299,4.371,.036,128);
      b.coat(steel).ring(0,1.431,0,4.384,4.422,.139,127);
      b.coat(black,Skin.Rubber).drum(0,-.291,0,1.022,.51,54,.121);
      b.coat(copper,Skin.Rust).drum(0,-.137,0,.593,.433,55,.063);
      b.light(ivory,2.186).ring(0,.051,0,.283,.427,.093,55);
      b.coat(steel).drum(0,.046,0,.224,.167,39,.029);
      for(const r of [1.781,2.881,3.811])b.coat(tarnish,Skin.Rust).ring(0,flare(r)-.316,0,r-.093,r+.035,.282,66);
    },quarter);
    vanes(b,k);
    feed(b,k);
  },elevation(k));
}

/** Girder bearing, inspection gallery, local switching room and a
 * continuous ladder trunk. Across the void the two vertical vanes of
 * the illuminated range ruler are visible even behind the reflector.
 */
export function receiverMast(b:Press,k:number) {
  const glow=faceTone[k];
  b.coat(iron,Skin.Rust).box(0,-8.837,-2.417,2.437,16.798,2.466,.129);
  b.coat(steel,Skin.Rust).box(0,-1.029,-2.078,2.963,2.211,2.941,.24);
  b.coat(base,Skin.Panel).box(0,-.021,-1.286,2.359,1.863,2.037,.25);
  b.coat(iron,Skin.Rust).box(0,-4.411,-2.119,3.657,3.884,3.211,.119);
  b.coat(steel,Skin.Rust).box(0,-6.424,-2.172,5.674,.448,5.664,.047);
  b.coat(mustard,Skin.Caution).panel(0,-6.423,.676,5.317,.257,false);
  gantry(b,0,-7.091,-2.098,5.628,1.125,4.591,iron,.999);
  grate(b,0,-6.182,-2.174,5.376,5.481,.142);
  railRun(b,0,-6.17,.542,5.636,k?mustard:steel);
  railRun(b,0,-6.17,-4.859,5.652,oxide);
  for(const side of pair) {
    const x=side*1.083;
    b.coat(black,Skin.Rubber).box(x,-10.948,-1.168,.537,12.478,.39,.066);
    b.light(glow,2.603).box(x,-10.932,-.943,.113,12.307,.108,.027);
    for(let i=0;i<15;i++) {
      const u=-7.759-i*.601;
      b.coat(steel).box(x,u,-.951,.596,.057,.19,.016);
      b.light(i%5===0?ivory:glow,2.512).box(x+side*.214,u,-.871,i%5===0?.238:.102,.109,.112,.027);
    }
    b.local(side*1.447,.064,-1.419,side*quarter,()=>{
      b.coat(iron,Skin.Rust).drum(0,-.053,0,.864,1.213,39,.094);
    },quarter);
    b.local(side*1.524,.036,-1.446,side*quarter,()=>{
      b.local(0,0,0,0,()=>{
        b.coat(steel,Skin.Rust).drum(0,0,0,.719,.789,42,.071);
        b.coat(copper).drum(0,.413,0,.646,.189,45,.041);
        b.light(glow,3.137).ring(0,.516,0,.391,.549,.077,54);
        b.coat(coal,Skin.Serrated).drum(0,.531,0,.349,.193,32,.029);
      },quarter);
    });
    b.local(side*2.693,-6.169,-2.158,side*quarter,()=>{
      railRun(b,0,0,0,5.437,mustard);
    });
    b.local(side*1.839,-4.35,-2.081,side*quarter,()=>{
      b.coat(base,Skin.Panel).box(0,0,0,3.218,3.73,.247,.031);
      display(b,-.114,.61,.122,2.217,.941,Print.Relay,glow,1.871);
      hatch(b,.56,-.809,.143,.942,1.311,steel,Print.Danger);
      hatch(b,-.593,-.808,.139,1.059,1.317,enamel,-1,true);
      lamp(b,0,1.663,.114,2.451,ivory,2.731,true);
    });
    riser(b,side*1.498,-17.121,-3.346,14.473,.176,side>0?oxide:steel,2.847);
    b.coat(steel,Skin.Rust).link([side*1.07,-9.341,-2.984],[side*2.637,-6.583,-3.911],.198,.213);
    b.coat(steel,Skin.Rust).link([side*1.07,-9.341,-1.311],[side*2.637,-6.583,-.147],.198,.213);
    for(let j=0;j<2;j++) {
      const u=side*(1.642+j*.163);
      b.coat(j?steel:oxide,Skin.Rust).conduit([[u,-5.927,-1.113],[u,-2.019,-1.113],
        [u,-1.638,-1.967],[u,-.972,-2.121],[u,-.211,-1.576]],.073,.217,12,4);
    }
    b.coat(steel).drum(side*.449,-11.682,-.811,.047,10.714,11);
  }
  for(let i=0;i<27;i++)b.coat(steel).link([-.489,-6.918-i*.381,-.827],[.489,-6.918-i*.381,-.827],.058,.064,9);
  b.coat(black,Skin.Rubber).box(0,-4.276,-.476,2.786,2.736,.163,.037);
  b.coat(steel,Skin.Panel).box(0,-4.276,-.407,2.611,2.554,.136,.033);
  display(b,0,-3.68,-.327,2.382,1.024,Print.Relay,glow,2.337);
  hatch(b,-.572,-4.882,-.337,.979,.873,tarnish,Print.Grid);
  hatch(b,.567,-4.888,-.334,1.116,.879,steel,Print.Danger);
  if(!b.lod) {
    for(const side of pair)for(let i=0;i<8;i++) {
      bolt(b,side*1.188,-5.432+i*.314,-.336,.034);
      b.coat(black,Skin.Rubber).box(side*1.361,-5.14+i*.307,-.371,.126,.141,.107,.013);
    }
    b.coat(oxide,Skin.Streak,0,11).panel(.731,-5.391,-.284,.913,.469);
    b.coat(coal,Skin.Rubber).cable([-1.347,-6.632,.389],[.917,-6.633,.372],.957,.059,18,9);
  }
}

/** Most of a relay is out of reach on the other side of an air well.
 * A projectile, a grappling approach from above and a camera get the
 * same physical surfaces there as if it stood beside a bench.
 */
export function receiver(w:District,q:Section,x:number,y:number,s:number,yaw:number,k:number) {
  const f=locate(q,x,y,s,yaw),glow=faceTone[k];
  const r=setPiece(w,q,f,'reflector',k,ceramic,[0,0,-.096,.973,.829,.201]);
  const o=w.solids[r.ownerId-1];
  o.shape='mesh';o.geometry=reflectorSkin(f,k);o.obstacle=false;
  for(const [a,b] of [...legs,[[0,0,focal-.664],[0,0,focal+.771]] as [Point,Point]]) {
    const e=part(w,r,[a[0],a[1],a[2],.33,.316,.287],'pipe');
    e.geometry=tubeShell([worldPoint(f,k,a),worldPoint(f,k,b)],a[0]===0&&a[1]===0?.449:.076);
    e.shape='mesh';e.obstacle=false;
  }
  const p=setPiece(w,q,f,'receiverMast',k,base,[0,-8.837,-2.417,2.437,16.798,2.466]);
  part(w,p,[0,-.516,-1.906,3.69,2.89,3.286]);
  part(w,p,[0,-4.411,-2.119,3.832,3.884,3.347]);
  part(w,p,[0,-6.424,-2.172,5.674,.448,5.664]);
  part(w,p,[0,-7.132,-2.098,5.638,1.181,4.624]);
  for(const side of pair) {
    part(w,p,[0,-5.641,-2.156+side*2.702,5.643,1.123,.141],'rail');
    part(w,p,[side*2.693,-5.641,-2.158,.128,1.123,5.413],'rail');
    part(w,p,[side*1.497,-11.728,-3.349,.381,10.784,.383],'pipe').shape='drum';
    part(w,p,[side*1.082,-11.764,-1.167,.531,10.811,.416],'pipe');
  }
  part(w,p,[0,-11.767,-.887,.999,10.694,.281],'rail');
  w.spill(q,x+Math.sin(yaw)*2.39,y+1.619,s-Math.cos(yaw)*2.39,glow,63,9.815);
  w.light(q,x,y-5.194,s-.227,k===1?amber:cool,31,9.629);
}
