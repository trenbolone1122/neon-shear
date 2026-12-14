/**
 * Sluice Twelve material foundry. All master operations are periodic: stamped
 * damage, aggregate, abrasion, brushing and discolouration tile without losing
 * the normal derivatives across a boundary. Coarse grime and water are sampled
 * separately, in metres, so they never line up with a repeat of the base tile.
 *
 * Four layers, each 2048². Dielectric enamel, rolled metal with oxide, asphalt
 * and anthracite polymer. Linear albedo + AO and tangent normal XY + roughness
 * + metalness. The family is not selected by altering a brightness multiplier.
 * Lighting and emissive transfer do not enter the albedo bake.
 */
import * as T from 'three/webgpu';
import { Rng } from 'kiln-engine/core';

const sat=(n:number)=>n<0?0:n>1?1:n;
const u8=(n:number)=>(sat(n)*255+.5)|0;
const cubic=(t:number)=>t*t*(3-2*t);
const curve=(a:number,b:number,value:number)=>cubic(sat((value-a)/(b-a)));
const mod=(n:number)=>n-Math.floor(n);

/** Wrapped bicubic-value basis. This small input grid generates every spatial
 * frequency; changing a seed changes erosion but never UVs or dimensions. */
function addBand(dst:Float32Array,n:number,rng:Rng,nx:number,ny:number,gain:number) {
  const data=new Float32Array(nx*ny);
  for (let i=0;i<data.length;i++) data[i]=rng.next()-.5;
  const xs=new Uint16Array(n), xf=new Float32Array(n);
  for (let x=0;x<n;x++) {
    const u=x*nx/n;
    xs[x]=Math.floor(u);
    xf[x]=cubic(u-xs[x]);
  }
  for (let y=0;y<n;y++) {
    const v=y*ny/n,iy=Math.floor(v),fy=cubic(v-iy),row=iy*nx,next=((iy+1)%ny)*nx;
    for (let x=0;x<n;x++) {
      const j=xs[x],k=(j+1)%nx,tx=xf[x];
      const a=data[row+j]+(data[row+k]-data[row+j])*tx;
      const b=data[next+j]+(data[next+k]-data[next+j])*tx;
      dst[y*n+x]+=(a+(b-a)*fy)*gain;
    }
  }
}

export function noiseFields(rng:Rng,n:number) {
  const cloud=new Float32Array(n*n), stria=new Float32Array(n*n);
  const detail=new Float32Array(n*n), weather=new Uint8Array(n*n*4);
  const wash=new Float32Array(n*n),grit=new Float32Array(n*n);
  for (let i=0;i<8;i++) {
    const f=1<<i;
    addBand(cloud,n,rng,3*f,3*f,.63*Math.pow(.66,i));
    addBand(stria,n,rng,8*f,1*f,.68*Math.pow(.76,i));
    addBand(detail,n,rng,11*f,11*f,.53*Math.pow(.85,i));
    if (i<5) addBand(wash,n,rng,8*f,5*f,.64*Math.pow(.69,i));
    if (i<4) addBand(grit,n,rng,61*f,59*f,.69*Math.pow(.85,i));
  }
  for (let i=0;i<n*n;i++) {
    const u=4*i;
    weather[u]=u8(.5+cloud[i]*1.3);
    weather[u+1]=u8(.5+stria[i]*.93);
    weather[u+2]=u8(.5+detail[i]*.81);
    weather[u+3]=u8(.5+wash[i]*1.04);
  }
  return { cloud,stria,detail,grit,wash,weather };
}

/** Brush strokes with varying length, taper and interrupted edges. Fine hairline
 * scratches scatter light independently from the broader worn rim underneath. */
function scour(height:Float32Array,n:number,rng:Rng,amount:number) {
  for (let i=0;i<amount;i++) {
    const x=rng.range(0,n), y=rng.range(0,n), len=rng.range(.006,.097)*n;
    const theta=rng.chance(.58)?rng.gaussian(-.28,.095):rng.range(0,Math.PI);
    const dx=Math.cos(theta),dy=Math.sin(theta),width=rng.range(.21,1.38);
    const depth=rng.range(.025,.34);
    const count=rng.int(1,5);
    for (let j=0;j<count;j++) {
      const off=j*rng.range(1,7),stop=len*rng.range(.25,1.08);
      for (let k=0;k<stop;k++) {
        if (rng.chance(.07)) continue;
        const s=k/stop,force=Math.min(s*10,1,(1-s)*5)*depth;
        const shear=off+rng.range(-.26,.26)+Math.sin(k*.024)*.61;
        for (let u=-1;u<=1;u++) {
          const a=k*dx-(shear+u*width)*dy, b=k*dy+(shear+u*width)*dx;
          const index=(((y+b+n)|0)%n)*n+(((x+a+n)|0)%n);
          height[index]+=force*(u?.14:-1);
        }
      }
    }
  }
}

/** Periodic height = coalescing hemispherical beads. The derivative is used for
 * both micro-normal detail and the refracted planar/room reflection offsets. */
function beadHeight(n:number,rng:Rng) {
  const h=new Float32Array(n*n);
  for (let i=0;i<65000;i++) {
    const x=rng.range(0,n),y=rng.range(0,n);
    const r=(.00042+.00215*rng.next()**3)*n;
    const R=r*(rng.chance(.089)?rng.range(1.25,3.2):1);
    for (let a=Math.floor(y-R);a<=y+R;a++) for (let b=Math.floor(x-r);b<=x+r;b++) {
      const sq=1-((b-x)/r)**2-((a-y)/R)**2;
      if (sq<=0) continue;
      const p=((a+n)%n)*n+(b+n)%n;
      h[p]=Math.max(h[p],Math.sqrt(sq)*r*.31);
    }
  }
  return h;
}

/** +V is upward in texture space. Central differences give the outward
 * tangent normal. No gamma encoding on any of these data channels. */
function sobelXY(src:Float32Array,dest:Uint8Array,n:number,start:number,amplitude:number) {
  for (let y=0;y<n;y++) {
    const lo=((y+n-1)%n)*n,hi=((y+1)%n)*n;
    for (let x=0;x<n;x++) {
      const i=y*n+x,l=(x+n-1)%n,r=(x+1)%n;
      const du=((src[y*n+l]-src[y*n+r])*2+src[lo+l]-src[lo+r]+src[hi+l]-src[hi+r])*.25;
      const dv=((src[lo+x]-src[hi+x])*2+src[lo+l]-src[hi+l]+src[lo+r]-src[hi+r])*.25;
      const k=amplitude*.5/Math.sqrt(1+amplitude*amplitude*(du*du+dv*dv));
      dest[start+i*4]=u8(.5+du*k); dest[start+i*4+1]=u8(.5+dv*k);
    }
  }
}

function sampleOptions<Tex extends T.Texture>(tex:Tex,label:string,quality=8) {
  tex.name=label;
  tex.wrapS=tex.wrapT=T.RepeatWrapping;
  tex.minFilter=T.LinearMipmapLinearFilter;
  tex.magFilter=T.LinearFilter;
  tex.anisotropy=quality;
  tex.generateMipmaps=true;
  tex.needsUpdate=true;
  return tex;
}

export function bakeAlloys(seed:number,n=2048) {
  const {base,nrm,weather,enamel}=forgeAlloys(seed,n);
  return alloyMaps(base,nrm,weather,enamel,n);
}
export function forgeAlloys(seed:number,n=2048) {
  const rng=new Rng(seed).fork('wetted foundry / 02');
  const count=n*n,layers=4;
  const base=new Uint8Array(count*4*layers),nrm=new Uint8Array(count*4*layers);
  const {cloud,stria,detail,grit,wash,weather}=noiseFields(rng,n);
  const damage=new Float32Array(count),height=new Float32Array(count);
  scour(damage,n,rng,Math.ceil(.79*n));
  const dew=beadHeight(n,rng), enamel=new Uint8Array(count*4);
  sobelXY(dew,enamel,n,0,1.72);
  for (let i=0;i<count;i++) {
    enamel[4*i+2]=u8(dew[i]*1.6);
    enamel[4*i+3]=u8(.5+damage[i]*2.2+grit[i]*.21);
  }
  for (let layer=0;layer<layers;layer++) {
    for (let y=0;y<n;y++) {
      const turning=layer===1?rng.range(-.035,.03):0;
      for (let x=0;x<n;x++) {
        const j=y*n+x,i=4*(j+layer*count);
        const c=cloud[j],d=detail[j],s=stria[j],g=grit[j],h=wash[j];
        const grain=rng.next()-.5, scratch=damage[j];
        const cavities=curve(-.12,-.49,g+grain*.25);
        const drip=curve(.09,.57,s+h*.41+g*.18);
        let red=1,green=1,blue=1,a=1,r=0,m=0,z=0,ao=1;
        if (layer===0) {
          // Pigmented enamel over a sanded ferrous substrate.
          const under=curve(.24,.39,c*.77+d*.71+g*.41+grain*.09-scratch*.42);
          const chip=curve(.29,.34,h*.56+d*.58+g*.42+grain*.09-scratch*.8);
          a=.84+h*.29+c*.28+d*.32+grain*.18-drip*.42-under*.28;
          red=1+chip*.12;green=1-under*.27-chip*.14;blue=1-under*.42-chip*.24;
          r=.30+h*.13+d*.16+grain*.12+under*.21+drip*.08;
          m=chip*.94;
          z=.058*grain+.112*d+.047*g+.17*scratch-under*.11-chip*.144-drip*.015;
          ao=1-under*.23-cavities*.18+Math.min(0,scratch)*.45;
        } else if (layer===1) {
          // Brushed zinc, oxidising around scratches. The dark ochre pits
          // are dielectrics even when the parent panel is polished steel.
          const rust=curve(.156,.33,d*.61+h*.68+g*.46+grain*.14-scratch*.89);
          a=.79+grain*.14+d*.38+h*.23+s*.11+turning-drip*.28-rust*.18;
          green=1-rust*.63;blue=1-rust*.83;red=1+rust*.12;
          r=.225+.114*grain+turning+d*.21+rust*.39+drip*.1;
          m=.95-rust*.92;
          z=grain*.038+turning*1.9+d*.064+.49*scratch-rust*.14-cavities*.06;
          ao=1-cavities*.21-drip*.13+Math.min(0,scratch)*.53;
        } else if (layer===2) {
          // Basalt aggregate and tar. Dark crevices do not become shiny
          // merely because their neighbours were polished by traffic.
          const chip=curve(-.04,.19,g+d*.54+grain*.44);
          const tar=curve(.01,.39,h-d*.6+g*.07);
          const grouted=curve(.33,.55,c+h*.61-g*.17);
          a=.53+chip*.25+c*.39+d*.26+grain*.34-tar*.19-cavities*.18;
          red=1+h*.082;blue=1-h*.16;
          r=.49+.21*d+grain*.15+chip*.088-tar*.19-grouted*.18;
          m=0;
          z=(grain*.247+chip*.21+g*.41+d*.18-cavities*.23+scratch*.23)*(1-tar*.67);
          ao=.94-cavities*.34+chip*.05;
        } else {
          // Vulcanised gaskets, conductor insulation, carbon sheets.
          const a1=mod((x+y)*128/n),a2=mod((x-y)*128/n);
          const braid=(a1<.5?a2:1-a2)*.11;
          a=.68+h*.26+d*.18+grain*.13+braid-s*.121;
          r=.48+d*.106+grain*.08+braid;
          m=0;
          z=grain*.062+braid+scratch*.15;
          ao=.98-cavities*.16;
        }
        height[j]=z;
        base[i]=u8(a*red);base[i+1]=u8(a*green);base[i+2]=u8(a*blue);base[i+3]=u8(ao);
        nrm[i+2]=u8(Math.max(.08,r));nrm[i+3]=u8(m);
      }
    }
    sobelXY(height,nrm,n,layer*count*4,layer===2?1.64:2.02);
  }
  return {base,nrm,weather,enamel,n};
}
export function alloyMaps(base:Uint8Array,nrm:Uint8Array,weather:Uint8Array,enamel:Uint8Array,n:number) {
  const layers=4;
  const colors=sampleOptions(new T.DataArrayTexture(base,n,n,layers),'Sluice / linear albedo • occlusion');
  const surface=sampleOptions(new T.DataArrayTexture(nrm,n,n,layers),'Sluice / normal XY • roughness • metal');
  const fields=sampleOptions(new T.DataTexture(weather,n,n),'Sluice / precipitation fields',4);
  const drops=sampleOptions(new T.DataTexture(enamel,n,n),'Sluice / dew slopes • coverage • scuff',8);
  return { colors,surface,fields,drops,
    dispose() { colors.dispose(); surface.dispose(); fields.dispose(); drops.dispose(); } };
}
