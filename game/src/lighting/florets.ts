/**
 * Seven compact relief impressions in the old 1024-square allocation.
 * This is a geometry bake: the very same bud, five curved petals,
 * anthers, calyx, and pedicel meshes that hang over the player are
 * rasterised here. No photographs, paint strokes, camera-facing planes
 * or alternate colours for distant blooms.
 *
 * RG are the tangent-plane components of the interpolated normal;
 * B is the continuous tissue profile (the warm wood–rose–blush–milk
 * reflectance and transmission curve in surfaces.ts); A is coverage.
 * Premultiplication here is for mip filtering, NOT scene blending.
 * Sampling divides the first three channels by the filtered coverage
 * before applying the identical, depth-writing .309 caster/eye test.
 */
import * as T from 'three/webgpu';
import { Rng } from 'kiln-engine/core';
import type { Point } from '../world/fabricator';
import { direction,shoot,umbel,move,type Emitter,type FloralVertex } from '../world/yoshino';

const sheet=1024;
const half=sheet/2;
const supersample=2;
const res=half*supersample;
const scale=res/.298;
const centre=(res-1)*.5;
const sat=(x:number)=>x>1?1:x<0?0:x;

/** Orthographic sensor, in local centimetres rather than screen
 * pixels. Reuse the depth attachment and accumulation arrays for all
 * four tiles; only the resolved eight-bit sheet is uploaded. */
class Sensor {
  readonly depth=new Float32Array(res*res);
  readonly nx=new Float32Array(res*res);
  readonly ny=new Float32Array(res*res);
  readonly tint=new Float32Array(res*res);
  private readonly address:number[];
  constructor() {
    // Four directions at filament scale, four at flower scale. Depth
    // neighbours really occlude the back petals, not their own edges.
    this.address=[8,-8,res*8,-res*8,19+res*19,19-res*19,-19+res*19,-19-res*19];
  }
  begin() {
    this.depth.fill(-1);
  }
  readonly emit:Emitter=(part,v,idx,both)=>{
    const anther=part==='pollen';
    for(let j=0;j<idx.length;j+=3) {
      this.draw(v[idx[j]],v[idx[j+1]],v[idx[j+2]],both,anther);
    }
  };
  private draw(a:FloralVertex,b:FloralVertex,c:FloralVertex,both:boolean,anther:boolean) {
    const ax=centre+scale*a.p[0],ay=centre+scale*a.p[1];
    const bx=centre+scale*b.p[0],by=centre+scale*b.p[1];
    const cx=centre+scale*c.p[0],cy=centre+scale*c.p[1];
    const ux=bx-ax,uy=by-ay,vx=cx-ax,vy=cy-ay;
    const area=ux*vy-uy*vx;
    if(Math.abs(area)<.000001||(!both&&area<0))return;
    const x0=Math.max(0,Math.ceil(Math.min(ax,bx,cx))),x1=Math.min(res-1,Math.floor(Math.max(ax,bx,cx)));
    const y0=Math.max(0,Math.ceil(Math.min(ay,by,cy))),y1=Math.min(res-1,Math.floor(Math.max(ay,by,cy)));
    const inv=1/area,sign=area>0?1:-1;
    const du=vy*inv,dv=-uy*inv;
    for(let y=y0;y<=y1;y++) {
      let u=((x0-ax)*vy-(y-ay)*vx)*inv;
      let v=((y-ay)*ux-(x0-ax)*uy)*inv;
      let offset=y*res+x0;
      for(let x=x0;x<=x1;x++,u+=du,v+=dv,offset++) {
        const w=1-u-v;
        if(u<0||v<0||w<0)continue;
        const z=w*a.p[2]+u*b.p[2]+v*c.p[2];
        if(z<this.depth[offset])continue;
        this.depth[offset]=z;
        this.nx[offset]=(w*a.n[0]+u*b.n[0]+v*c.n[0])*sign;
        this.ny[offset]=(w*a.n[1]+u*b.n[1]+v*c.n[1])*sign;
        const value=w*a.value+u*b.value+v*c.value;
        this.tint[offset]=anther?1.117:value*(.742+.258*(w*a.ao+u*b.ao+v*c.ao));
      }
    }
  }
  resolve(data:Uint8Array,id:number) {
    const ox=(id%2)*half,oy=half*(1-Math.floor(id/2));
    const gain=255/(supersample*supersample);
    const z=this.depth;
    for(let y=0;y<half;y++)for(let x=0;x<half;x++) {
      let r=0,g=0,b=0,a=0;
      for(let dy=0;dy<supersample;dy++) {
        let i=(y*supersample+dy)*res+x*supersample;
        for(let dx=0;dx<supersample;dx++,i++) {
          const h=z[i];
          if(h===-1)continue;
          const face=.779+.221*sat(.541+h*17.99);
          let horizon=0;
          for(let k=0;k<this.address.length;k++) {
            const delta=z[i+this.address[k]]-h;
            if(delta>.0013)horizon+=Math.min(1,delta*107);
          }
          const shade=face*(1-.0371*horizon);
          r+=.5+.5*this.nx[i];
          g+=.5+.5*this.ny[i];
          b+=sat(this.tint[i]*shade);
          a++;
        }
      }
      const i=((oy+y)*sheet+ox+x)*4;
      data[i]=Math.round(r*gain);data[i+1]=Math.round(g*gain);
      data[i+2]=Math.round(b*gain);data[i+3]=Math.round(a*gain);
    }
  }
}

/** Overhangs must not end on a tile boundary. Fit a completed piece
 * into its aperture with an isotropic correction, never a clip plane
 * through the petals. Usually the correction is exactly one. Only one
 * local stamp's temporary input vertices are alive at once. */
function stamp(emit:Emitter,centreX:number,centreY:number,limit:number,
  draw:(collect:Emitter)=>void) {
  const calls:Parameters<Emitter>[]=[];
  let reach=limit;
  draw((part,v,idx,both)=>{
    for(const {p} of v)reach=Math.max(reach,Math.abs(p[0]),Math.abs(p[1]));
    calls.push([part,v,idx,both]);
  });
  const fit=limit/reach;
  for(const [part,v,idx,both] of calls) {
    for(const {p} of v) {
      p[0]=centreX+fit*p[0];
      p[1]=centreY+fit*p[1];
      p[2]*=fit;
    }
    emit(part,v,idx,both);
  }
}

/** Local x,y,z in millimetres, direction of the spur in the picture
 * plane, crop in umbels. The first number is also the junction on the
 * main twig. Nothing hangs from a radial hub. Each of these branchlets
 * has a distinct, uneven outline; small terminal buds reach beyond the
 * mass and the youngest ones leave a good deal of bare twig showing. */
type Spur=[x:number,y:number,z:number,phase:number,groups:number];
const shoots:Spur[][]=[
  [[-88,26,-7,1.51,2],[-54,-26,-18,-1.19,3],[-19,42,-9,1.68,3],
    [19,-61,-15,-1.17,2],[68,23,-12,.38,3],[88,-43,2,-.68,1]],
  [[-81,-36,-14,-2.14,2],[-42,48,-8,1.66,3],[-17,-56,-18,-1.85,2],
    [19,9,-42,-.18,2],[54,64,-14,1.28,2],[86,3,3,-.63,2]],
  [[-92,21,-21,-2.87,1],[-63,-47,-4,-1.26,2],[-29,39,-21,1.92,2],
    [8,-38,-7,-1.46,2],[37,78,-5,1.31,1],[58,12,-32,.84,2],[83,-37,-9,-.71,2]],
];

function spray(emit:Emitter,rng:Rng,variant:number) {
  const bank=shoots[variant];
  const slope=variant===0?-.147:variant===1?.271:-.09;
  const centreLine=(x:number):Point=>[x,.013*Math.sin(x*39+variant)+x*slope,-.041+.009*Math.sin(x*28)];
  let last=centreLine(-.127);
  for(let j=0;j<bank.length;j++) {
    const [mmX,mmY,mmZ,phase,groups]=bank[j];
    const x=mmX*.001,y=mmY*.001,z=mmZ*.001;
    const base=centreLine(x);
    const parent=(i:number)=>.00126+.00113*(1-i/bank.length);
    shoot(emit,last,base,parent(j),parent(j+1));
    last=base;
    const c=Math.cos(phase),s=Math.sin(phase);
    const shoulder:Point=[x-.006*s,(base[1]+y)*.53,z-.022];
    const heel:Point=[x,y,z];
    shoot(emit,base,shoulder,.00154,.00113);
    shoot(emit,shoulder,heel,.00116,.00081);
    for(let i=0;i<groups;i++) {
      const side=i===0?0:i===1?-1:1;
      const a=phase+side*rng.range(1.233,2.419);
      const start=i===0?heel:shoulder;
      const t=i===0?heel:
        move(heel,[-s*side*.018-c*.011,c*side*.018-s*.011,rng.range(-.024,.016)]);
      if(i)shoot(emit,start,t,.00124,.00085);
      const outward=direction(Math.cos(a)+rng.range(-.188,.274),
        Math.sin(a)+rng.range(-.182,.091),rng.range(.185,1.716));
      const shootSeed=rng.fork(2767*j+2231*i);
      const early=groups===1||j===bank.length-1&&i===0;
      const n=early?5:rng.int(4,6);
      umbel(emit,t,outward,n,shootSeed,early?['open','bud','cup','open','bud']:undefined,
        rng.range(.942,1.049));
    }
  }
}

/** The last quadrant is four independent half-scale apertures, still
 * sampled at the same physical texel pitch. These pendants are never
 * obtained by down-scaling a full mass. Closed buds, sparse groups
 * and exposed stalks project independently over the margins. */
function pendants(emit:Emitter,rng:Rng) {
  for(let cell=0;cell<4;cell++) {
    const cx=cell%2?.0745:-.0745,cy=cell>1?.0745:-.0745;
    stamp(emit,cx,cy,.0674,piece=>{
      const base:Point=[-.045,-.013,-.037];
      const heel:Point=[-.009,.008,-.021];
      const toe:Point=[.017,-.01,-.003];
      shoot(piece,base,heel,.00183,.00117);
      shoot(piece,heel,toe,.00117,.00094);
      const a=cell*1.71;
      umbel(piece,heel,direction(-.57,.37+.73*Math.sin(a),.722),cell===1?4:5,
        rng.fork(291*cell+311),cell===3?['bud','open','bud','cup','open']:undefined);
      umbel(piece,toe,direction(.399,-.83+.637*Math.cos(a),.841),cell%2?4:5,
        rng.fork(3721*cell+69),cell===0?['open','bud','open','cup','bud']:undefined);
      if(cell===2) {
        const front:Point=[.014,.013,.003];
        shoot(piece,heel,front,.00093,.00079);
        umbel(piece,front,direction(.621,.281,.984),4,rng.fork(3193));
      }
    });
  }
}

export function bakeFlorets(seed:number) {
  const data=new Uint8Array(sheet*sheet*4),sensor=new Sensor();
  const rng=new Rng(seed).fork('Porcelain / detached petals and spurs');
  for(let i=0;i<4;i++) {
    sensor.begin();
    const stream=rng.fork(4209*i);
    if(i===3)pendants(sensor.emit,stream);
    else stamp(sensor.emit,0,0,.14,piece=>spray(piece,stream,i));
    sensor.resolve(data,i);
  }
  const texture=new T.DataTexture(data,sheet,sheet,T.RGBAFormat,T.UnsignedByteType);
  texture.name='Porcelain • cherry umbel / both faces';
  texture.anisotropy=8;
  texture.colorSpace=T.NoColorSpace;
  texture.magFilter=T.LinearFilter;
  texture.minFilter=T.LinearMipmapLinearFilter;
  texture.generateMipmaps=true;
  texture.needsUpdate=true;
  return texture;
}
