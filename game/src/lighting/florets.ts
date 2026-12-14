/**
 * Four branchlet impressions on one linear-coverage sheet. These are NOT
 * camera billboards: each little spray is folded and placed on a real twig
 * in the tree. Stamens, seams and the notch between the lips of each petal
 * still resolve on the low branches where the runner can reach the tree.
 * The main pass and shadow receiver sample the same coverage, including
 * for the backs of the sprays. Transparent texels neither write depth nor
 * turn a cluster of small flowers into a large rectangular shadow.
 */
import * as T from 'three/webgpu';
import { Rng } from 'kiln-engine/core';
type Brush=CanvasRenderingContext2D;
const tau=2*Math.PI;

function flower(c:Brush,rng:Rng,x:number,y:number,r:number,light:number,opening:number) {
  c.save();
  c.translate(x,y);c.rotate(rng.next()*tau);c.scale(r,r*opening);
  const lobes=rng.chance(.088)?6:5;
  const rot=rng.range(-.07,.07);
  const root=light<.19?'#702432':light<.47?'#af2240':'#da2449';
  const middle=light<.23?'#ce4965':light<.5?'#f2778f':'#ffb4c2';
  const tip=light<.12?'#ef718d':light<.29?'#ff8ba6':light<.71?'#ffbbcf':'#ffe5e7';
  const wax=c.createRadialGradient(.012,-.016,.062,.027,-.031,1.062);
  wax.addColorStop(0,root);wax.addColorStop(.32,middle);wax.addColorStop(.93,tip);
  wax.addColorStop(1,'#fff0f2');
  for(let k=0;k<lobes;k++) {
    c.save();
    c.rotate(k*tau/lobes+rot+rng.range(-.088,.088));
    c.scale(rng.range(.89,1.123),rng.range(.864,1.097));
    const head=rng.range(.82,.958),lip=rng.range(.013,.12);
    c.beginPath();c.moveTo(.013,.071);
    c.bezierCurveTo(-.228,-.169,-.601,-.437,-.449,-.824);
    c.bezierCurveTo(-.371,-1.002,-.171,-1.092,-.032,-.963);
    c.lineTo(.019,-head);
    c.bezierCurveTo(lip,-1.074,.31,-1.129,.461,-.827);
    c.bezierCurveTo(.612,-.592,.298,-.089,.013,.071);
    c.fillStyle=wax;c.fill();
    c.lineWidth=.014;c.strokeStyle='rgba(252,230,221,.59)';c.stroke();
    for(let j=-1;j<=1;j++) {
      c.beginPath();c.moveTo(.024*j,-.103);
      c.quadraticCurveTo(.132*j,-.371,j*.231+rng.range(-.063,.061),-.87+.113*Math.abs(j));
      c.lineWidth=.016;c.strokeStyle='rgba(157,35,60,.26)';c.stroke();
    }
    c.restore();
  }
  for(let k=0;k<12;k++) {
    const a=k*tau/12+rng.range(-.11,.11),length=rng.range(.178,.473);
    const dx=Math.cos(a)*length,dy=Math.sin(a)*length;
    c.beginPath();c.moveTo(0,0);c.lineTo(dx,dy);
    c.strokeStyle='#ffdab5';c.lineWidth=.024;c.stroke();
    c.beginPath();c.arc(dx,dy,.032,0,tau);
    c.fillStyle='#ffd46e';c.fill();
  }
  c.restore();
}

function spoon(c:Brush,x:number,y:number,a:number,size:number,v:number) {
  c.save();c.translate(x,y);c.rotate(a);c.scale(size,size);
  const blade=c.createLinearGradient(-.3,0,.3,0);
  blade.addColorStop(0,'#633439');
  blade.addColorStop(.44,v>.5?'#847341':'#5f4133');
  blade.addColorStop(.56,'#a38747');
  blade.addColorStop(1,'#391f33');
  c.beginPath();c.moveTo(0,0);
  c.bezierCurveTo(-.314,-.159,-.239,-.718,.081,-1.211);
  c.bezierCurveTo(.092,-.86,.411,-.211,0,0);
  c.fillStyle=blade;c.fill();
  c.beginPath();c.moveTo(0,0);c.quadraticCurveTo(.039,-.52,.081,-1.211);
  c.lineWidth=.014;c.strokeStyle='#bd7847';c.stroke();c.restore();
}

function umbel(c:Brush,rng:Rng,variant:number) {
  const centres:number[][]=[];
  c.lineCap='round';c.lineJoin='round';
  const families=variant===3?5:variant===0?8:7;
  const anchorX=256+rng.range(-31,31),anchorY=301+rng.range(-26,26);
  for(let f=0;f<families;f++) {
    const u=f*tau/families+rng.range(-.23,.23);
    const dx=Math.cos(u),dy=Math.sin(u);
    const reach=rng.range(83,157),x=256+dx*reach,y=249+dy*reach;
    const a=x*.63+anchorX*.37-21*dy,b=y*.63+anchorY*.37+21*dx;
    c.beginPath();c.moveTo(anchorX,anchorY);c.quadraticCurveTo(a,b,x,y);
    c.strokeStyle='#532632';c.lineWidth=rng.range(4.6,7.6);c.stroke();
    c.strokeStyle='#aa5141';c.lineWidth=1.62;c.stroke();
    spoon(c,x,y,u+.81,rng.range(39,86),rng.next());
    spoon(c,a,b,u+2.57,rng.range(44,91),rng.next());
    for(let k=0;k<(f%2?7:6);k++) {
      const v=u+k*tau/6+rng.range(-.43,.43);
      const r=rng.range(12,75),xp=x+Math.cos(v)*r,yp=y+Math.sin(v)*r;
      if(xp<47||xp>465||yp<46||yp>465)continue;
      c.beginPath();c.moveTo(x,y);c.lineTo(xp,yp);
      c.strokeStyle='#772238';c.lineWidth=rng.range(1.6,3.7);c.stroke();
      centres.push([xp,yp,rng.range(18,36),rng.next(),rng.range(.53,1),rng.next()]);
    }
  }
  for(let j=0;j<13;j++) centres.push([rng.range(162,347),rng.range(133,346),
    rng.range(27,46),rng.range(.14,1),rng.range(.58,1),rng.range(.23,1)]);
  centres.sort((a,b)=>a[5]-b[5]);
  for(const [x,y,r,light,opening,depth] of centres) {
    flower(c,rng,x,y,r,light*.69+depth*.31,opening);
  }
}

/** Do not use the world RNG stream. Wet ground and scripted enemy waves
 * are identical with or without flowers on a distant balcony. */
export function bakeFlorets(seed:number) {
  const surface=document.createElement('canvas');surface.width=surface.height=1024;
  const c=surface.getContext('2d')!;
  for(let j=0;j<4;j++) {
    c.save();c.translate((j%2)*512,Math.floor(j/2)*512);
    c.beginPath();c.rect(6,6,500,500);c.clip();
    umbel(c,new Rng(seed).fork('sakura / spray '+j),j);c.restore();
  }
  const texture=new T.CanvasTexture(surface);
  texture.name='Porcelain • cherry umbel / both faces';
  texture.anisotropy=8;texture.colorSpace=T.SRGBColorSpace;
  return texture;
}
