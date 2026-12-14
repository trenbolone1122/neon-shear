/**
 * Horizon behind the last physical ring. Cylindrical placement is intentional:
 * looking straight up the vents, the remaining sky is a small grey aperture
 * surrounded by closely stepped cooling stacks. This is generated once from
 * the district seed, not a viewport card. The reflection probe is derived
 * from the very same city and uses a separate linear high-radiance range.
 */
import * as T from 'three/webgpu';
import { Rng } from 'kiln-engine/core';

type Context=CanvasRenderingContext2D;
const width=4096, height=2048;
function canvas(w:number,h:number) {
  const canvas=document.createElement('canvas'); canvas.width=w;canvas.height=h;
  return canvas.getContext('2d',{alpha:false})!;
}
function radial(c:Context,x:number,y:number,r:number,hot:string,cold:string) {
  const g=c.createRadialGradient(x,y,0,x,y,r);
  g.addColorStop(0,hot);
  g.addColorStop(1,cold);
  c.fillStyle=g;c.fillRect(x-r,y-r,r*2,r*2);
}
function line(c:Context,x0:number,y0:number,x1:number,y1:number,w:number,color:string) {
  c.strokeStyle=color;c.lineWidth=w;c.beginPath();c.moveTo(x0,y0);c.lineTo(x1,y1);c.stroke();
}
function rect(c:Context,x:number,y:number,w:number,h:number,color:string) {
  c.fillStyle=color;c.fillRect(x,y,w,h);
}
function truss(c:Context,x:number,y:number,w:number,h:number,shade:string) {
  for (let i=0;i<2;i++) rect(c,x,y+i*h,w,h*.072,shade);
  const n=Math.ceil(w/h*.77);
  for (let i=0;i<n;i++) {
    const a=x+w*i/n,dy=i%2?h:0;
    line(c,a,y+dy,a+w/n,y+h-dy,h*.045,shade);
  }
}
function stack(c:Context,rng:Rng,x:number,y:number,w:number,band:number) {
  const lit=['#3d5671','#273e55','#202f43','#192635'][band];
  const dark=['#374f6b','#22374e','#1b2c3e','#132132'][band];
  const side=rng.range(.183,.462)*w, ledge=w*.086;
  rect(c,x,y,w,1591-y,lit);
  rect(c,x,y,side,1591-y,dark);
  for (let i=0;i<4;i++) {
    const h=rng.range(11,69),w0=rng.range(.063,.286)*w;
    const xx=x+rng.range(0,w-w0);
    rect(c,xx,y-h,w0,h,i%2?lit:dark);
    rect(c,xx+1,y-h-2,w0-2,4,dark);
    if (i===1) {
      const pin=rng.range(14,88),u=xx+w0/2,v=y-h-pin;
      line(c,u,v,u,v+pin,2,dark);
      for (let k=1;k<4;k++) line(c,u-k*4,v+6+6*k,u+k*4,v+6+6*k,1,dark);
      rect(c,u-1,v-1,2.3,2,'#ff754d');
      radial(c,u,v,16,'#ff2d185e','#ff2d1800');
    }
  }
  const floors=rng.range(8,16),pitch=band===3?7.23:5.12;
  const colors=['#8f99b1','#9dbbd5','#c49d7f','#cf7a39','#79c7ec','#7b93a0'];
  const windows=rng.range(.11,.36), white=rng.pick(colors);
  for (let py=y+1,f=0;py<1517;py+=floors,f++) {
    if (f%7===0 || f%17===1) {
      const rim=f%7===0?1:.52;
      rect(c,x-ledge*rim,py,w+2*ledge*rim,1+floors*.223,dark);
      rect(c,x,py+3,side,.8,'#4c6174');
      if (rng.chance(.27)) rect(c,x+side,py+1,w*.51,.84,rng.pick(colors));
      continue;
    }
    if (!rng.chance(.6)) continue;
    const color=rng.chance(.83)?white:rng.pick(colors);
    for (let px=x+3;px<x+w-pitch;px+=pitch) {
      if (!rng.chance(windows)) continue;
      c.globalAlpha=rng.range(.22,.86);
      rect(c,px,py,pitch*.63,floors*.37,color);
      if (rng.chance(.3)) rect(c,px+pitch*.28,py,.65,floors*.37,lit);
    }
    c.globalAlpha=1;
  }
  for (const margin of [0,side,w-.026*w]) {
    rect(c,x+margin,y,.037*w,1490-y,dark);
    rect(c,x+margin+.028*w,y,.016*w,1420-y,lit);
  }
  if (rng.chance(.48)) {
    const tube=x+(rng.chance(.5)?.074:.92)*w;
    const lamp=rng.pick(['#ec392d','#12d6ed','#ff7412','#9eaee4']);
    for (let py=y+17;py<1210;py+=68) rect(c,tube,py,1.67,57,lamp);
  }
  if (rng.chance(.39)) {
    const a=rng.range(y+23,1136),n=rng.range(32,140),r=x+side;
    rect(c,r-2,a-2,w*.38+4,n+4,dark);
    const ink=rng.pick(['#c95366','#188ca8','#b63f3d','#3995d7','#677ebf']);
    for (let j=0;j<n;j+=4.5) rect(c,r,a+j,w*rng.range(.08,.36),2.8,ink);
  }
}
function panorama(seed:number) {
  const c=canvas(width,height),rng=new Rng(seed).fork('offshore-stack');
  const g=c.createLinearGradient(0,0,0,height);
  for (const [t,v] of [[0,'#112238'],[.21,'#354e6f'],[.43,'#4e6989'],[.57,'#335976'],[.79,'#16263a'],[1,'#09141f']] as const) {
    g.addColorStop(t,v);
  }
  c.fillStyle=g;c.fillRect(0,0,width,height);
  for (let i=0;i<131;i++) radial(c,rng.range(0,width),rng.range(142,914),rng.range(72,527),'#b8dfff18','#b8dfff00');
  // A tower can straddle north. Reuse the same local seed for its two copies.
  for (let band=0;band<4;band++) {
    for (let i=0;i<13;i++) {
      const y=rng.range(313+band*105,1290),w=rng.range(151,465);
      const x=rng.range(-.36*w,width);
      truss(c,x,y,w,rng.range(19,55),band>1?'#142231':'#354c63');
    }
    let start=-58;
    for (let j=0;start<width;j++) {
      const w=rng.range(40,142)+17*band,y=rng.range(286+band*122,729+band*96);
      const towerSeed=rng.fork('horizon:'+band+':'+j).seed;
      stack(c,new Rng(towerSeed),start,y,w,band);
      if (start<0 || start+w>=width) stack(c,new Rng(towerSeed),start+(start<0?width:-width),y,w,band);
      start+=w*rng.range(.69,1.298);
    }
    for (let j=0;j<29;j++) {
      const cx=rng.range(0,width),cy=rng.range(470,1238);
      const color=rng.chance(.7)?'#74c9ff':'#ff6069';
      radial(c,cx,cy,rng.range(63,332),color+'2d',color+'00');
    }
    const mist=c.createLinearGradient(0,247,0,1500);
    mist.addColorStop(0,'#16314700');mist.addColorStop(.46,'#4c789b27');
    mist.addColorStop(.71,'#44608032');mist.addColorStop(1,'#172735fa');
    c.fillStyle=mist;c.fillRect(0,0,width,height);
  }
  const lower=c.createLinearGradient(0,1290,0,1927);
  lower.addColorStop(0,'#182a3d00');lower.addColorStop(.46,'#172735');lower.addColorStop(1,'#09141d');
  c.fillStyle=lower;c.fillRect(0,1290,width,height-1290);
  const tex=new T.CanvasTexture(c.canvas);
  tex.name='Sluice / outer cooling stacks';
  tex.mapping=T.EquirectangularReflectionMapping;
  tex.colorSpace=T.SRGBColorSpace;tex.wrapS=T.RepeatWrapping;
  return tex;
}

export function skyDome(seed:number) {
  const sky=panorama(seed),w=512,h=256;
  const c=canvas(w,h);
  c.drawImage(sky.image,0,0,w,h);
  const image=c.getImageData(0,0,w,h).data;
  const half=T.DataUtils.toHalfFloat,data=new Uint16Array(w*h*4);
  const linear=new Float32Array(256);
  for (let i=0;i<256;i++) linear[i]=new T.Color().setRGB(i/255,0,0,T.SRGBColorSpace).r;
  for (let y=0;y<h;y++) for (let x=0;x<w;x++) {
    const i=(y*w+x)*4,j=((h-y-1)*w+x)*4;
    const light=Math.max(linear[image[j]],linear[image[j+1]],linear[image[j+2]]);
    const power=(.8+light**2*13)*(1+.91*y/h);
    const skylight=Math.exp(-((y/h-.88)**2)*38-((x/w-.6)**2)*108);
    data[i]=half(linear[image[j]]*power+skylight*.51);
    data[i+1]=half(linear[image[j+1]]*power+skylight*.72);
    data[i+2]=half(linear[image[j+2]]*power+skylight*1.06);
    data[i+3]=half(1);
  }
  const env=new T.DataTexture(data,w,h,T.RGBAFormat,T.HalfFloatType);
  env.name='Sluice / linear dome probe';
  env.mapping=T.EquirectangularReflectionMapping;env.colorSpace=T.LinearSRGBColorSpace;
  env.minFilter=T.LinearFilter;env.magFilter=T.LinearFilter;env.needsUpdate=true;
  return {sky,env,dispose(){env.dispose();sky.dispose();}};
}
