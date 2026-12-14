/** Reusable construction details. In all shop assemblies +Z points out from
 * the wall, +Y is up. Cut lengths are metres and the collar pitch is physical. */
import { Press, Skin, type Point } from './fabricator';
import { amber,cyan,pink,white } from './blueprint';
import { Print } from '../lighting/letterpress';

export const iron=0x34414a, coal=0x141b23, black=0x080f1b, seam=0x1d242e, steel=0x687079,
  zinc=0xb4bdc4, rust=0x8e4b2d, enamel=0x47525a, mustard=0xee9b29, plaster=0x8b9392, copper=0xa6623a,
  oxide=0x623629, wax=0xebe0be, hot=0xff391c, aqua=0x44f9ff, orchid=0xff0a72, sodium=0xff9f38;
export const pair=[-1,1] as const;
export const pi=Math.PI, quarter=pi/2, turn=pi*2;

/** Recessed hexagon seats with a plain washer and a dark centre. */
export function bolt(b:Press,x:number,y:number,z:number,r=.024,up=false) {
  if (b.lod) return;
  b.local(x,y,z,0,()=>{
    b.coat(coal).drum(0,.05*r,0,r*1.28,.19*r,12);
    b.coat(zinc).drum(0,.32*r,0,r,.45*r,6,.07*r);
    if (r>.023) b.coat(seam).drum(0,.557*r,0,r*.45,r*.036,6);
  },up?0:quarter);
}
export function bolts(b:Press,x:number,y:number,z:number,dx:number,dy:number,r=.024) {
  if (b.lod) return;
  for (const a of pair) for (const c of pair) bolt(b,x+a*dx,y+c*dy,z,r);
}

/** A stamped plate, occluding raised edge, screw heads and a small serial. */
export function hatch(b:Press,x:number,y:number,z:number,w:number,h:number,rgb=enamel,stamp=-1,open=false) {
  b.coat(coal,Skin.Rubber).box(x,y,z+.012,w+.043,h+.048,.034,.011);
  b.coat(rgb,Skin.Panel).box(x,y,z+.046,w,h,.066,.022);
  if (open) {
    const count=Math.max(5,Math.floor(h/.079));
    b.coat(black).box(x,y,z+.089,w*.82,h*.74,.031,.007);
    for (let k=0;k<count;k++) {
      const y0=y+(k/(count-1)-.5)*h*.65;
      b.local(x,y0,z+.119,0,()=>{
        b.coat(steel).box(0,0,0,w*.77,.022,.113,.005);
      },.44);
    }
  }
  if (b.lod) return;
  bolts(b,x,y,z+.08,w*.5-.06,h*.5-.06,.014);
  for (const k of pair) {
    b.coat(iron).box(x-w*.48,y+k*h*.31,z+.097,.108,.15,.063,.012);
    b.coat(zinc).drum(x-w*.465,y+k*h*.31,z+.135,.021,.163,16);
  }
  if (stamp>=0) b.coat(0xf0dbc0,Skin.Decal,.025,stamp).panel(x,y+h*.085,z+.082,w*.71,h*.52);
  else if (!open) {
    b.coat(black).box(x+w*.34,y,z+.089,.082,.182,.042,.018);
    b.coat(zinc).box(x+w*.34,y,z+.12,.016,.129,.022,.006);
  }
}

/** A flanged pipe coupling centred at a station on a local Y run. */
export function union(b:Press,x:number,y:number,z:number,r:number,cap=true) {
  const n=r>.33?48:r>.15?32:20;
  b.coat(steel).lathe(x,y,z,[[r*.97,-.36*r],[r*1.12,-.31*r],[r*1.12,-.18*r],
    [r*1.26,-.17*r],[r*1.29,-.13*r],[r*1.29,.13*r],[r*1.26,.17*r],
    [r*1.12,.18*r],[r*1.12,.31*r],[r*.97,.36*r]],n);
  b.coat(coal,Skin.Rubber).drum(x,y,z,r*1.302,r*.057,n);
  if (b.lod || !cap) return;
  for (let j=0;j<8;j++) {
    const a=j*pi/4,px=x+Math.cos(a)*r*1.18,pz=z+Math.sin(a)*r*1.18;
    b.coat(zinc).drum(px,y,pz,r*.074,r*.46,6);
  }
}

/** Typical vertical optical, hydraulic or exhaust service with field clamps. */
export function riser(b:Press,x:number,base:number,z:number,h:number,r:number,rgb=steel,step=2.6) {
  b.coat(rgb,Skin.Rust).drum(x,base+h/2,z,r,h,r>.33?48:28,.012);
  for (let y=base+.34;y<base+h-.19;y+=step) {
    union(b,x,y,z,r,r>.155);
    b.coat(iron).box(x,y,z*.42,r*1.72,r*1.68,z*.87,.046);
    if (!b.lod) {
      b.coat(enamel,Skin.Panel).box(x,y,.044,r*3.8,.38,.114,.023);
      for (const sign of pair) bolt(b,x+sign*r*1.58,y,.104,Math.min(.034,r*.21));
    }
  }
}

export function railRun(b:Press,x:number,y:number,z:number,width:number,color=mustard,height=1.075) {
  const n=Math.max(1,Math.ceil(width/2.2)),s=width/2;
  b.coat(iron,Skin.Rust).box(x,y+.098,z,width,.19,.082,.013);
  for (const t of [.435,.768]) b.coat(steel,Skin.Rust).link([x-s,y+t*height,z],[x+s,y+t*height,z],.048,.048,16);
  b.coat(color,Skin.Panel).conduit([[x-s,y+.16,z],[x-s,y+height,z],[x+s,y+height,z],[x+s,y+.16,z]],.048,.145,20,9);
  for (let i=0;i<=n;i++) {
    const xx=x+(i/n-.5)*(width-.063);
    if (i>0&&i<n) b.coat(iron).box(xx,y+height*.493,z,.062,height,.077,.014);
    b.coat(coal).box(xx,y+.073,z,.154,.145,.171,.021);
    if (!b.lod) {
      b.coat(steel).box(xx,y+.39,z,.083,.102,.112,.013);
      bolt(b,xx,y+.093,z+.086,.023);
    }
  }
}

/** Fully open deep grating: bars, perimeter channels and crossed tie rods. */
export function grate(b:Press,x:number,y:number,z:number,w:number,d:number,pitch=.094) {
  const count=Math.ceil(d/pitch),len=d/count;
  for (const side of pair) {
    b.coat(steel).box(x+side*(w*.5-.032),y-.031,z,.064,.062,d,.011);
    b.coat(steel).box(x,y-.03,z+side*(d/2-.029),w-.116,.06,.054,.007);
  }
  if (b.lod) {b.coat(iron,Skin.Grate).patch(x,y-.006,z,w-.11,d-.081,false);return;}
  for (let i=1;i<count;i++) {
    const p=z-d/2+i*len;
    b.coat(i%5===0?zinc:steel).box(x,y-.042,p,w-.075,.08,.032,.005);
  }
  for (let u=-w/2+.208;u<w/2-.15;u+=.243) b.coat(iron).box(x+u,y-.05,z,.022,.063,d-.052,.003);
  for (const s of pair) for (const k of pair) bolt(b,x+s*(w/2-.036),y,z+k*(d/2-.032),.018,true);
}

/** Mesh fences use crossing wire not an opaque diamond texture. Endpoints are
 * trimmed analytically at the frame; there is no coplanar alpha overlap. */
export function wireFence(b:Press,x:number,y:number,z:number,w:number,h:number,pitch=.215) {
  const x0=x-w/2,y0=y-h/2;
  for (const a of pair) {
    b.coat(iron).box(x+a*w/2,y,z,.077,h+.119,.096,.017);
    b.coat(iron).box(x,y+a*h/2,z,w,.087,.106,.013);
  }
  for (let i=-h;i<w;i+=pitch*(b.lod?2:1)) {
    const A=Math.max(i,0),B=Math.min(i+h,w);
    if (B-A<.019) continue;
    for (const s of pair) {
      const z0=z+s*.009;
      b.coat(steel).link([x0+A,y+s*(A-i-h/2),z0],[x0+B,y+s*(B-i-h/2),z0],.015,.015,b.lod?0:5);
    }
  }
  for (const s of pair) bolt(b,x+s*w/2,y0,z+.058,.02);
}

/** Riveted three-chord space frame along X. */
export function gantry(b:Press,x:number,y:number,z:number,w:number,h:number,d:number,rgb=steel,pitch=1.23) {
  for (const j of pair) for (const k of pair) {
    b.coat(rgb,Skin.Rust).box(x,y+j*h/2,z+k*d/2,w,.119,.124,.012);
  }
  const cuts=Math.ceil(w/pitch),span=w/cuts;
  for (let i=0;i<=cuts;i++) {
    const xx=x-w/2+span*i;
    for (const k of pair) {
      const zz=z+k*d/2;
      b.coat(iron).box(xx,y,zz,.094,h,.115,.008);
      b.coat(rgb).box(xx,y+k*h/2,z,.11,.11,d,.009);
      if (i===cuts) continue;
      const dy=(i%2?-.49:.49)*h;
      b.coat(rgb,Skin.Rust).link([xx,y+dy,zz],[xx+span,y-dy,zz],.088,.114,0,.01);
    }
  }
}
export function lamp(b:Press,x:number,y:number,z:number,w:number,rgb=white,power=6,down=false) {
  b.local(x,y,z,0,()=>{
    b.coat(iron).box(0,0,0,w,.193,.214,.041);
    b.coat(coal,Skin.Rubber).box(0,0,.111,w-.097,.162,.063,.016);
    b.light(rgb,power).box(0,.004,.151,w-.147,.094,.043,.021);
    if (b.lod) return;
    for (const s of pair) {
      b.coat(steel).box(s*(w/2-.042),0,.072,.059,.225,.224,.014);
      b.coat(iron).box(0,s*.079,.147,w-.127,.017,.072,.006);
    }
    for (let p=-w*.35;p<w*.37;p+=.196) b.coat(zinc).box(p,0,.176,.011,.176,.02,.003);
  },down?quarter:0);
}
/** Sealed phosphor face with integral ballast and a rubber rain gasket. */
export function display(b:Press,x:number,y:number,z:number,w:number,h:number,ink:Print,rgb=cyan,power=3.2) {
  const e=Math.min(.083,h*.034);
  b.coat(coal).box(x,y,z,w+e*2,h+e*2,e*3.43,e*.54);
  b.coat(iron).box(x,y,z+e*1.15,w+e*1.2,h+e*1.2,e*2,e*.32);
  b.coat(black,Skin.Glass).box(x,y,z+e*2.04,w+e*.47,h+e*.47,e*.61,e*.16);
  b.coat(rgb,Skin.Display,power,ink).panel(x,y,z+e*2.42,w,h);
  for (const s of pair) {
    b.coat(steel).box(x,y+s*(h/2+e*.71),z+e*1.05,w+e*3,e*.91,e*3.87,e*.31);
    if (b.lod) continue;
    b.coat(steel).box(x+s*(w/2+e*.6),y,z+e*1.99,e*.74,h+e*.79,e*1.21,e*.24);
    b.coat(seam).box(x+s*(w*.43),y-h*.5-e*1.61,z-e*.58,e*3.8,e*1.5,e*2,e*.25);
    for (const k of pair) bolt(b,x+s*(w*.5-e),y+k*(h/2+e*.6),z+e*3,.22*e);
  }
}

export function fan(b:Press,x:number,y:number,z:number,r:number,color=iron) {
  b.local(x,y,z,0,()=>{
    const n=r>.65?64:40;
    b.coat(color,Skin.Panel).box(0,0,-r*.17,2.26*r,2.26*r,.37*r,.091*r);
    b.coat(black,Skin.Rubber).drum(0,.031*r,0,.977*r,.061*r,n);
    b.coat(zinc).ring(0,.107*r,0,r*.92,r*.994,.188*r,n);
    b.coat(color).ring(0,.179*r,0,r*.931,r*1.03,.07*r,n);
    b.coat(steel).drum(0,.12*r,0,.191*r,.195*r,n,.024*r);
    for (let k=0;k<9;k++) {
      b.local(0,.11*r,0,k/9*turn,()=>{
        b.coat(iron).quad([-.11*r,-.025*r,.135*r],[.096*r,.042*r,.885*r],
          [.41*r,.017*r,.782*r],[.05*r,.068*r,.13*r]);
        b.coat(steel).link([.046*r,.042*r,.11*r],[.382*r,.019*r,.787*r],.019*r,.02*r,8);
      });
    }
    if (!b.lod) {
      for (let k=1;k<=5;k++) {
        const a=(.08+.132*k)*r;
        b.coat(steel).ring(0,.229*r,0,a,a+.012*r,.016*r,n);
      }
      for (let i=0;i<4;i++) b.local(0,.23*r,0,i/4*pi,()=>{
        b.coat(iron).box(0,0,0,1.947*r,.041*r,.023*r,.007*r);
      });
      b.coat(seam).drum(0,.24*r,0,.19*r,.096*r,36,.017*r);
      b.coat(zinc).drum(0,.288*r,0,.146*r,.029*r,32,.011*r);
    }
  },quarter);
  bolts(b,x,y,z+.018*r,r,r,.028*r);
}

/** A geodesic warning cage around a rotating hatch handle. */
export function handwheel(b:Press,x:number,y:number,z:number,r:number,rgb=hot) {
  b.local(x,y,z,0,()=>{
    b.coat(steel).drum(0,-.092,0,.044,.24,20,.009);
    b.coat(rgb,Skin.Panel).ring(0,0,0,r-.016,r+.016,.036,44);
    for (let i=0;i<3;i++) b.local(0,0,0,i*pi/3,()=>{
      b.coat(rgb,Skin.Panel).box(0,0,0,2*r-.018,.021,.026,.007);
    });
    b.coat(zinc).drum(0,.016,0,r*.26,.057,8,.009);
  },quarter);
}
