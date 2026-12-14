/**
 * One event clock shared between the airborne vertices and the wetted
 * surface fragment. The impact is indexed by its landing cell, not by its
 * position on the image. At phase 1 the drop is on the ground. On the
 * next frame the surface reads that same event number as its newest wave,
 * while the air reads the following event number as its next drop.
 *
 * No state buffer, per-pixel gather, loss of history on turn, or ray per
 * drop. The landing point is an integer hash so fast-math contractions
 * cannot create different pseudo-random positions in the two pipelines.
 */
import * as tsl from 'three/tsl';
import type { RainState } from './weather';
import type { Vec3 } from '../shared/contracts';
type N=any;
const {Fn,If,vec2,vec3,vec4,float,uint,int,abs,floor,fract,smoothstep,
  max,min,clamp}=tsl as N;

export const storms=[
  {cells:34,scale:1.178,period:1.426,seed:127,chord:0,strength:1,offset:0},
  {cells:36,scale:2.317,period:1.674,seed:937,chord:.54193,strength:.91,offset:0},
  {cells:30,scale:4.176,period:2.723,seed:3301,chord:-.37639,strength:.54,offset:197},
] as const;
export type RainBand=typeof storms[number];
export const linkedDrops=storms.reduce((sum,b)=>sum+b.cells*b.cells,0);
const primeX=1500450271,primeZ=661920113,tickPrime=2246822519;
const opA=0x7feb352d,opB=0x846ca68b;
const scatter=.418;

/** All shader rotations use the very same two numeric coefficients.
 * Local Y is world +Z; never use a view-projected ellipse for a ring. */
export function rotate(q:N,angle:number) {
  if(angle===0)return q;
  const c=Math.cos(angle),s=Math.sin(angle);
  return vec2(q.x.mul(c).sub(q.y.mul(s)),q.y.mul(c).add(q.x.mul(s)));
}

export function waterGrid(p:N,b:RainBand) {
  return rotate(p,b.chord).mul(b.scale).add(b.offset);
}
export function worldGrid(cell:N,b:RainBand) {
  return rotate(cell.sub(b.offset).div(b.scale),-b.chord);
}

// A reversible integer avalanche on the uint ring. Every component of
// the output is derived from the same word. The 11-bit coordinates give
// sub-millimetre precision even in the largest (.849 m) cells.
function bits(x:N) {
  const a=x.bitXor(x.shiftRight(uint(16))).mul(uint(opA));
  const b=a.bitXor(a.shiftRight(uint(15))).mul(uint(opB));
  return b.bitXor(b.shiftRight(uint(16)));
}
const n11=(v:N)=>float(v.bitAnd(uint(2047))).mul(1/2048);
export function event(cell:N,time:N,band:RainBand,next:boolean) {
  const code=uint(int(cell.x)).mul(uint(primeX))
    .bitXor(uint(int(cell.y)).mul(uint(primeZ))).bitXor(uint(band.seed));
  const tap=bits(code);
  const cadence=n11(tap).mul(.571).add(.771).mul(band.period);
  const clock=time.mul(cadence).add(n11(tap.shiftRight(uint(11))));
  const index=uint(floor(clock)).add(uint(next?1:0));
  const spot=bits(tap.add(index.mul(uint(tickPrime))));
  const x=n11(spot),z=n11(spot.shiftRight(uint(11)));
  const strength=float(spot.shiftRight(uint(22))).mul(1/1024);
  const offset=vec2(x,z).sub(.5).mul(scatter);
  return {offset,strength,age:fract(clock),cadence};
}

// JS bitwise arithmetic is signed. Keep every multiply in the uint
// ring and always shift the sign OUT. Express time in the same float32
// domain as the shader, including the previous tick of the fixed clock.
const fr=Math.fround,imul=Math.imul;
function scramble(x:number) {
  const a=imul(x^(x>>>16),opA);
  const b=imul(a^(a>>>15),opB);
  return (b^(b>>>16))>>>0;
}
const timeAt=(t:number,rate:number,phase:number)=>fr(fr(fr(t)*rate)+phase);
const interval=(i:number)=>fr((i/2048-.5)*fr(scatter));

/** Splash contacts are an optional query, not another simulation. The
 * sheets can ask for the events in (time-dt, time] independently of which
 * fixed-step module ran first. A stationary eye can call repeatedly with
 * the same time and get byte-identical results. Never accumulate time or
 * consume a shared RNG here. There is no GPU fence, download or readback.
 *
 * Each five-float record: worldX, worldY, worldZ, mass [0,1), age seconds.
 * Entries are sorted by an isotropic, seeded weighted reservoir. A budget
 * of only three foreground crowns must not sample just the first row of a
 * Cartesian grid. Stroke/footfall and hem impacts are separate producers.
 * The returned object and array are reused by the next query. */
export function landingQuery(heightAt:(x:number,z:number)=>number|null) {
  const capacity=64;
  const data=new Float32Array(5*capacity);
  const score=new Float64Array(capacity);
  const result={data,count:0};
  const layers=storms.map(b=>{
    const n=b.cells*b.cells;
    return {b,c:fr(Math.cos(b.chord)),s:fr(Math.sin(b.chord)),scale:fr(b.scale),
      column:NaN,row:NaN,seed:new Uint32Array(n),rate:new Float32Array(n),phase:new Float32Array(n)};
  });
  return (time:number,dt:number,eye:Vec3)=>{
    result.count=0;
    if(!(dt>0&&time>=0&&Number.isFinite(dt+time+eye.x+eye.y+eye.z)))return result;
    const before=Math.max(0,time-Math.min(dt,.091));
    const ex=fr(eye.x),ez=fr(eye.z);
    for(let i=0;i<layers.length;i++) {
      const band=layers[i],{b,c,s,scale,seed,rate,phase}=band;
      const size=b.cells,half=size*.5;
      const anchorX=fr(fr(fr(ex*c)-fr(ez*s))*scale+b.offset);
      const anchorZ=fr(fr(fr(ez*c)+fr(ex*s))*scale+b.offset);
      const column=Math.floor(anchorX)-half,row=Math.floor(anchorZ)-half;
      // A grid only changes when crossing a cell edge. Normal held view:
      // one multiply-add and two integer floors per candidate per endpoint.
      if(band.column!==column||band.row!==row) {
        band.column=column;band.row=row;
        const frequency=fr(b.period);
        for(let j=0,n=0;j<size;j++) {
          const line=imul(row+j,primeZ)^b.seed;
          for(let k=0;k<size;k++,n++) {
            const tap=seed[n]=scramble(imul(column+k,primeX)^line);
            phase[n]=((tap>>>11)&2047)/2048;
            rate[n]=fr(fr(fr((tap&2047)/2048*fr(.571))+fr(.771))*frequency);
          }
        }
      }
      for(let n=0;n<rate.length;n++) {
        const clock=timeAt(time,rate[n],phase[n]),epoch=Math.floor(clock);
        if(epoch===Math.floor(timeAt(before,rate[n],phase[n])))continue;
        const u=column+n%size+.5,v=row+Math.floor(n/size)+.5;
        const edge=(half-1.2-Math.max(Math.abs(u-anchorX),Math.abs(v-anchorZ)))/3.51;
        if(edge<=.15)continue;
        const spot=scramble(seed[n]+imul(epoch,tickPrime));
        const x=fr(fr(fr(u+interval(spot&2047))-b.offset)/scale);
        const z=fr(fr(fr(v+interval((spot>>>11)&2047))-b.offset)/scale);
        const wx=fr(fr(x*c)+fr(z*s)),wz=fr(fr(z*c)-fr(x*s));
        const y=heightAt(wx,wz);
        if(y===null||y>eye.y+4.12||y<eye.y-10.2)continue;
        const dx=wx-ex,dz=wz-ez,d2=dx*dx+dz*dz;
        if(d2<.29||d2>14.91**2)continue;
        const mass=(spot>>>22)/1024;
        const age=(clock-epoch)/rate[n];
        const weight=b.strength*(.419+.581*mass)*Math.min(1,edge)/(1+.0138*d2);
        const rank=(scramble(spot^3412789)+1)/(4294967297*weight);
        const count=result.count;
        if(count===capacity&&rank>=score[count-1])continue;
        let j=Math.min(count,capacity-1);
        while(j>0&&score[j-1]>rank) {
          score[j]=score[j-1];
          const f=j*5;
          data[f]=data[f-5];data[f+1]=data[f-4];data[f+2]=data[f-3];
          data[f+3]=data[f-2];data[f+4]=data[f-1];j--;
        }
        score[j]=rank;
        const f=j*5;
        data[f]=wx;data[f+1]=y-.022;data[f+2]=wz;data[f+3]=mass;data[f+4]=Math.min(dt,age);
        if(count<capacity)result.count++;
      }
    }
    return result;
  };
}

/** Only slots in the close bank take a targeted trajectory. Slots are
 * bound to the absolute grid modulo rather than the camera's lower-left
 * corner. A step over a cell edge therefore recycles only the far row of
 * already invisible drops; ALL interior velocities and optics persist. */
export function trajectories(index:N,anchor:N,t:N,rain:RainState,flight:N,freeEdge:N,
  velocity:N,speed:N) {
  return Fn(()=>{
    const out=vec4(flight,freeEdge).toVar();
    let start=0;
    for(const b of storms) {
      const count=b.cells*b.cells,end=start+count;
      const offset=start;
      If(index.greaterThanEqual(uint(offset)).and(index.lessThan(uint(end))),()=>{
        const q=waterGrid(anchor.xz,b);
        const serial=index.sub(uint(offset));
        const relative=vec2(float(serial.mod(uint(b.cells))),float(serial.div(uint(b.cells))));
        const low=floor(q).sub(b.cells/2);
        const centre=relative.sub(floor(relative.sub(low).div(b.cells)).mul(b.cells));
        const point=event(centre,t,b,true);
        const target=worldGrid(centre.add(.5).add(point.offset),b);
        const height=rain.height(vec3(target.x,0,target.y));
        const seconds=float(1).sub(point.age).div(point.cadence);
        const landing=target.sub(velocity.xz.mul(seconds));
        const y=height.sub(.022).add(seconds.mul(speed));
        const ring=abs(centre.add(.5).sub(q));
        const half=b.cells*.5;
        // Zero opacity at both the cell seam and the top of each
        // trajectory. Bright short drops die at their actual receiver.
        const bounds=float(1).sub(smoothstep(half-4.71,half-1.2,max(ring.x,ring.y)));
        const birth=smoothstep(.001,.141,point.age);
        const intensity=bounds.mul(birth).mul(.697+.571*b.strength)
          .mul(point.strength.mul(.617).add(.692));
        const active=smoothstep(-70,-29,height.sub(anchor.y));
        // Void space keeps its free-fall particles. Never place a second
        // rain floor floating above a chasm or below a disconnected roof.
        If(active.greaterThan(.001),()=>{
          out.assign(vec4(landing.x,y,landing.y,intensity.mul(active)));
        });
      });
      start=end;
    }
    return out;
  })();
}
