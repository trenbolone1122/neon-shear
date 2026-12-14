import * as T from 'three/webgpu';
import type { Vec3 } from '../shared/contracts';
import { Brush } from './brushes';
import { across,blueWhite,cyan,up } from './particles';
import type { Sheets } from './sheets';

const vector=()=>new T.Vector3();
const V=()=>({a:vector(),b:vector(),age:Infinity});
const fade=.161;
const count=36;

/** Two tracks of measured blade sockets, not a synthetic arc in front
 * of the camera. A further point between every measured pair is generated
 * by a centripetal-looking, bounded cubic so an isolated fast frame
 * doesn't leave a flat facet across the path. */
export class EdgePath {
  readonly track=Array.from({length:count},V);
  readonly color=vector().copy(cyan);
  readonly p=vector();readonly q=vector();
  readonly a=vector();readonly b=vector();readonly c=vector();readonly d=vector();
  readonly temp=vector();readonly temp2=vector();
  samples=0;intensity=1;sequence=-1;
  private at(i:number) {return this.track[Math.min(this.samples-1,Math.max(0,i))];}
  add(base:Vec3,tip:Vec3,tint:Vec3=cyan,energy=1,sequence=-1):void {
    if (this.samples && (this.at(0).b.distanceToSquared(tip)>5.61 ||
       (sequence>=0 && sequence!==this.sequence))) this.samples=0;
    if (this.samples && this.at(0).b.distanceToSquared(tip)<.0000071 &&
        this.at(0).a.distanceToSquared(base)<.0000071) return;
    const i=Math.min(count-1,this.samples++);
    this.samples=Math.min(count,this.samples);
    const fresh=this.track[i];
    for (let k=i;k>0;k--) this.track[k]=this.track[k-1];
    this.track[0]=fresh;
    fresh.a.copy(base);fresh.b.copy(tip);fresh.age=0;
    this.sequence=sequence;this.color.copy(tint);this.intensity=energy;
  }
  step(dt:number):void {
    for (let i=0;i<this.samples;i++) this.track[i].age+=dt;
    while (this.samples && this.track[this.samples-1].age>fade) this.samples--;
  }
  private midpoint(i:number,which:'a'|'b',out:T.Vector3):void {
    const p=this.at(i)[which],q=this.at(i+1)[which];
    const t=this.temp.subVectors(q,this.at(i-1)[which]);
    const r=this.temp2.subVectors(this.at(i+2)[which],p);
    const m=.533*p.distanceTo(q);
    out.lerpVectors(p,q,.5).addScaledVector(t.clampLength(0,m*2),.0625)
      .addScaledVector(r.clampLength(0,m*2),-.0625);
  }
  render(s:Sheets):void {
    if (this.samples<2) return;
    let last=0;
    for (let j=0;j<=2*(this.samples-1);j++) {
      const i=j>>1,pt=this.track[i];
      let age=pt.age;
      if (j&1) {
        this.midpoint(i,'a',this.b);this.midpoint(i,'b',this.c);
        age=(pt.age+this.track[i+1].age)*.5;
      } else {this.b.copy(pt.a);this.c.copy(pt.b);}
      const heat=Math.max(0,1-age/fade);
      this.b.lerp(this.c,.159+age*1.878);
      if (j) {
        const offset=age/fade;
        s.quad(this.b,this.a,this.d,this.c,Brush.Edge,this.color,.846*this.intensity,
          this.at(0).age/fade,.171,0,heat,last);
        this.p.lerpVectors(this.d,this.a,.037+.006*Math.sin(j*.46));
        this.q.lerpVectors(this.c,this.b,.037+.006*Math.sin((j+1)*.46));
        s.line(this.p,this.q,.0081,.0073,Brush.Plasma,blueWhite,
          this.intensity*heat*heat*.53,offset,.113,0,heat,last);
      }
      this.a.copy(this.b);this.d.copy(this.c);last=heat;
    }
  }
  reset():void {this.samples=0;this.sequence=-1;}
}

function scalar(key:number):number {
  let x=Math.imul(key^(key>>>16),0x21f0aaad);
  x=Math.imul(x^(x>>>15),0x735a2d97);
  return ((x^(x>>>15))>>>0)/2147483648-1;
}

/** A bounded midpoint-displacement tree. Temporal jitter lives between
 * the pinned contact points. Stepped harmonics make the fork jump while
 * the principal discharge remains connected; no broken line segments. */
export class PlasmaPath {
  readonly p=Array.from({length:33},vector);
  readonly x=vector();readonly y=vector();readonly n=vector();
  readonly t=vector();readonly a=vector();readonly b=vector();readonly c=vector();
  arc(s:Sheets,start:Vec3,end:Vec3,width:number,energy:number,col:Vec3,age:number,seed:number,
      jitter:number,fork=true):void {
    const p=this.p;
    p[0].copy(start);p[32].copy(end);
    this.n.subVectors(end,start);
    const length=this.n.length();
    if (length<.008) return;
    this.n.multiplyScalar(1/length);
    this.x.crossVectors(this.n,Math.abs(this.n.y)>.871?across:up).normalize();
    this.y.crossVectors(this.x,this.n);
    const epoch=Math.floor(age*8.233);
    const key=(Math.floor(seed*864621)+epoch*45791)|0;
    let amplitude=Math.min(1.11,length)*jitter;
    for (let h=16;h>0;h>>=1) {
      for (let i=h;i<32;i+=h*2) {
        p[i].lerpVectors(p[i-h],p[i+h],.5)
          .addScaledVector(this.x,scalar(key+i*17)*amplitude)
          .addScaledVector(this.y,scalar(key+97+i*15)*amplitude);
      }
      amplitude*=.572;
    }
    for (let j=0;j<32;j++) {
      const energyAt=energy*(.92+.113*scalar(key+j*3));
      s.line(p[j],p[j+1],width*1.31,width*1.31,Brush.Plasma,col,energyAt,age,seed,0,j/32,(j+1)/32);
      if (j%3===0) s.card(p[j],width*.72,width*.72,seed,Brush.Coal,col,energyAt*.732,age,seed);
    }
    if (!fork) return;
    for (let j=0;j<3;j++) {
      const root=6+j*8+Math.floor(seed*5);
      this.a.copy(p[root]);
      this.b.copy(this.a).addScaledVector(this.n,length*.161)
        .addScaledVector(this.x,scalar(key+371+j)*length*.264)
        .addScaledVector(this.y,scalar(key+783+j)*length*.161);
      for (let k=1;k<=6;k++) {
        this.c.lerpVectors(p[root],this.b,k/6)
          .addScaledVector(this.x,scalar(key+j*19+k*31)*length*.026)
          .addScaledVector(this.y,scalar(key+j*7+k*41)*length*.028);
        s.line(this.a,this.c,width*.663,width*.48,Brush.Plasma,col,
          energy*(1-k/7)*.619,age,seed);
        this.a.copy(this.c);
      }
    }
  }
}
