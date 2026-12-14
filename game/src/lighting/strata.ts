import type { VolumePixels } from './light-field';
import { pictures } from '../perf/picture';

/** Seeded, toroidal void-and-cluster ranks. Starting from a sparse set,
 * move the tightest cluster to the largest void. Rank the remaining dots
 * backwards by removal, fill the holes forward, then reverse the polarity
 * for the dense half. Each threshold has the same high-frequency bias.
 * Done once on the CPU; the frame advances by an irrational phase. */
export function blueNoise(seed:number,width=64):VolumePixels {
  const n=width**2;
  let state=seed|0;
  const random=()=>{
    state=(Math.imul(state,1664525)+1013904223)|0;
    return (state>>>0)/4294967296;
  };
  const active=new Uint8Array(n),pressure=new Float32Array(n);
  const radius=5,window=radius*2+1,weight=new Float32Array(window*window);
  for(let y=-radius;y<=radius;y++) for(let x=-radius;x<=radius;x++)
    weight[(radius+y)*window+radius+x]=Math.exp(-(x*x+y*y)/(2*1.51*1.51));
  const update=(k:number,value:number)=>{
    active[k]=+(value>0);
    const x=k%width,y=Math.floor(k/width);
    let m=0;
    for(let j=-radius;j<=radius;j++) {
      const row=((y+j+width)%width)*width;
      for(let i=-radius;i<=radius;i++) {
        pressure[row+((x+i+width)%width)]+=weight[m++]*value;
      }
    }
  };
  function extremum(dot:number,order:number) {
    let best=-1e6,key=-1;
    for(let i=0;i<n;i++) {
      if(active[i]!==dot) continue;
      const score=pressure[i]*order;
      if(score>best) {best=score;key=i;}
    }
    return key;
  }
  const init=n>>3;
  for(let k=0;k<init;) {
    const i=Math.floor(random()*n);
    if(!active[i]) {update(i,1);k++;}
  }
  for(let i=0;i<n;i++) {
    const packed=extremum(1,1);update(packed,-1);
    const empty=extremum(0,-1);update(empty,1);
    if(empty===packed) break;
  }
  const spare=active.slice(),base=pressure.slice(),rank=new Uint16Array(n);
  for(let i=init-1;i>=0;i--) {
    const k=extremum(1,1);update(k,-1);rank[k]=i;
  }
  active.set(spare);pressure.set(base);
  for(let i=init;i<n/2;i++) {
    const k=extremum(0,-1);update(k,1);rank[k]=i;
  }
  pressure.fill(0);
  for(let k=0;k<n;k++) {
    if(active[k]) active[k]=0;
    else update(k,1);
  }
  for(let i=n/2;i<n;i++) {
    const k=extremum(1,1);update(k,-1);rank[k]=i;
  }
  const bytes=new Uint8Array(n*4);
  for(let i=0;i<n;i++) {
    const y=Math.floor(i/width),x=i%width;
    const k=((x+17)%width)*width+(width-1-y),j=((y+29)%width)*width+(x+47)%width;
    bytes[4*i]=rank[i]*256/n;
    bytes[4*i+1]=rank[k]*256/n;
    bytes[4*i+2]=rank[j]*256/n;
    bytes[4*i+3]=255;
  }
  return {width,height:width,depth:1,data:bytes};
}

/** Three independent, band-limited scalar fields on the torus. Different
 * advection velocities let one layer shear past the next. A true 3D field
 * avoids the horizontal projection streaks of a scrolling noise sheet. */
export function vapour(seed:number,side=48):VolumePixels {
  const f=new Float32Array(side*side*side*4);
  let state=(seed^0x6e299f3)|0;
  const random=()=>{
    state=(Math.imul(state,747796405)+2891336453)|0;
    const n=Math.imul((state>>>((state>>>28)+4))^state,277803737);
    return ((n^(n>>>22))>>>0)/4294967296;
  };
  const blend=(lo:number,hi:number,v:number)=>lo+(hi-lo)*v;
  const smooth=(v:number)=>v*v*v*(v*(v*6-15)+10);
  for(let channel=0;channel<3;channel++) for(let octave=0;octave<4;octave++) {
    const n=3<<octave,amp=[.53,.247,.141,.082][octave];
    const grid=new Float32Array(n*n*n);
    for(let j=0;j<grid.length;j++) grid[j]=random();
    let i=channel;
    for(let z=0;z<side;z++) {
      const a=z*n/side,k=Math.floor(a);
      const z0=k*n*n,z1=((k+1)%n)*n*n,t=smooth(a-k);
      for(let y=0;y<side;y++) {
        const b=y*n/side,j=Math.floor(b);
        const y0=j*n,y1=((j+1)%n)*n,v=smooth(b-j);
        for(let x=0;x<side;x++) {
          const c=x*n/side,l=Math.floor(c);
          const x0=l,x1=(l+1)%n,u=smooth(c-l);
          const p=blend(grid[z0+y0+x0],grid[z0+y0+x1],u);
          const q=blend(grid[z0+y1+x0],grid[z0+y1+x1],u);
          const r=blend(grid[z1+y0+x0],grid[z1+y0+x1],u);
          const s=blend(grid[z1+y1+x0],grid[z1+y1+x1],u);
          f[i]+=amp*blend(blend(p,q,v),blend(r,s,v),t);
          i+=4;
        }
      }
    }
  }
  const data=new Uint8Array(f.length);
  for(let i=0;i<f.length;i++) data[i]=Math.min(255,Math.max(0,Math.round((f[i]-.5)*352+127.5)));
  return {width:side,height:side,depth:side,data};
}

export const qualities={
  low:pictures.low.fog,
  medium:pictures.medium.fog,
  high:pictures.high.fog,
  ultra:pictures.ultra.fog,
} as const;
export type Tier=keyof typeof qualities;
export type Shape=typeof qualities[Tier];
export const offset=4,limit=239,curve=Math.log2(1+limit/offset);
export function boundary(i:number,n:number) {
  return offset*(2**(i*curve/n)-1);
}
export function layer(z:number,n:number) {
  return Math.log2(1+z/offset)*n/curve;
}
