/**
 * Orthographic weather map. R carries the highest exposed surface in metres;
 * GBA contain the hue and falloff of nearby practicals. This is baked from
 * the collision manifest, not by shooting rays from the player or reading
 * the depth buffer each frame. A cabin, the roof of an indoor hall, the
 * steel awning on a food stall and each triangle of a bent spillway cover
 * the same area in rain and in the physical level.
 */
import * as T from 'three/webgpu';
import { tint,type District,type Solid } from '../world/blueprint';

export function rainShadow(city:District) {
  const pitch=.5,pad=14;
  const x0=Math.floor(city.boundsMin.x)-pad,z0=Math.floor(city.boundsMin.z)-pad;
  const width=Math.ceil((city.boundsMax.x+pad-x0)/pitch);
  const height=Math.ceil((city.boundsMax.z+pad-z0)/pitch);
  const count=width*height,base=city.boundsMin.y-88;
  const field=new Float32Array(count*4);
  for (let i=0;i<count;i++) field[4*i]=base;
  const U=(x:number)=>(x-x0)/pitch-.5;
  const V=(z:number)=>(z-z0)/pitch-.5;
  const X=(u:number)=>x0+(u+.5)*pitch;
  const Z=(v:number)=>z0+(v+.5)*pitch;
  const row0=(z:number)=>Math.max(0,Math.ceil(V(z)));
  const row1=(z:number)=>Math.min(height-1,Math.floor(V(z)));
  const col0=(x:number)=>Math.max(0,Math.ceil(U(x)));
  const col1=(x:number)=>Math.min(width-1,Math.floor(U(x)));
  let roofs=0,faces=0;
  function slab(o:Solid) {
    const p=o.origin,s=o.size;
    const a=s.x*.5,b=s.z*.5;
    const xLimit=Math.abs(o.c)*a+Math.abs(o.s)*b;
    const zLimit=Math.abs(o.c)*b+Math.abs(o.s)*a;
    const left=col0(p.x-xLimit),right=col1(p.x+xLimit);
    const top=row0(p.z-zLimit),bottom=row1(p.z+zLimit);
    const y=p.y+s.y*.5+.022;
    const round=o.shape==='drum';
    for (let j=top;j<=bottom;j++) {
      const z=Z(j)-p.z;
      for (let i=left;i<=right;i++) {
        const x=X(i)-p.x;
        if(o.limb) {
          const l=o.limb,flat=l.x*l.x+l.z*l.z;
          const t=flat>1e-7?(x*l.x+z*l.z)/flat:1;
          const room=l.r*l.r-((x-t*l.x)**2+(z-t*l.z)**2);
          if(room<0)continue;
          const best=flat>1e-7?t+l.y*Math.sqrt(room/(flat*(flat+l.y*l.y))):1;
          const u=Math.max(-1,Math.min(1,best));
          const cap=l.r*l.r-((x-u*l.x)**2+(z-u*l.z)**2);
          if(cap<0)continue;
          const index=4*(j*width+i);
          field[index]=Math.max(field[index],p.y+u*l.y+Math.sqrt(cap)+.022);
          continue;
        }
        if (round?x*x+z*z>a*a:Math.abs(o.c*x-o.s*z)>a || Math.abs(o.s*x+o.c*z)>b) continue;
        const k=4*(j*width+i);
        if (y>field[k]) field[k]=y;
      }
    }
  }
  function mesh(o:Solid) {
    const {positions:p,indices:t,topCount:n}=o.geometry!;
    for (let i=0;i<n*3;i+=3) {
      const a=3*t[i],b=3*t[i+1],c=3*t[i+2];
      const ax=p[a],az=p[a+2];
      const e1x=p[b]-ax,e1z=p[b+2]-az;
      const e2x=p[c]-ax,e2z=p[c+2]-az;
      const det=e1x*e2z-e1z*e2x;
      if (Math.abs(det)<.000001) continue;
      const left=col0(Math.min(ax,p[b],p[c])),right=col1(Math.max(ax,p[b],p[c]));
      const top=row0(Math.min(az,p[b+2],p[c+2])),bottom=row1(Math.max(az,p[b+2],p[c+2]));
      for (let v=top;v<=bottom;v++) {
        const z=Z(v)-az;
        for (let u=left;u<=right;u++) {
          const x=X(u)-ax;
          const s=(x*e2z-z*e2x)/det, t=(z*e1x-x*e1z)/det;
          if (s<-.000001 || t<-.000001 || s+t>1.000001) continue;
          const y=p[a+1]*(1-s-t)+p[b+1]*s+p[c+1]*t;
          const k=4*(v*width+u);
          if (y>field[k]) field[k]=y;
        }
      }
      faces++;
    }
  }
  for (const o of city.solids) {
    // No shadow from invisible world limits, grates under guardrails,
    // open cable looms or transient, destructible objects.
    if (o.feature==='shell'||o.surface.kind==='breakable'||o.feature==='rail') continue;
    // Wet branches shelter their own width, not the whole horizontal
    // AABB between the upper and lower tips. A twig or loose spray is
    // permeable at the resolution of this half-metre catchment.
    if(o.limb&&o.limb.r<.167)continue;
    if (o.geometry) {
      if (o.geometry.topCount) mesh(o);
    } else if (o.size.x>.31 && o.size.z>.31) {slab(o);roofs++;}
  }
  for (const source of city.lamps) {
    const p=source.position;
    const color=tint(source.tint);
    const r=Math.min(20,source.range),invRange=1/(r*r);
    const left=col0(p.x-r),right=col1(p.x+r),top=row0(p.z-r),bottom=row1(p.z+r);
    for (let v=top;v<=bottom;v++) {
      const z=Z(v)-p.z;
      for (let u=left;u<=right;u++) {
        const x=X(u)-p.x,d=x*x+z*z;
        if (d>r*r) continue;
        const k=4*(v*width+u),y=field[k];
        // Leave an unlit buffer behind opaque roofs. Windows and lamps
        // high above street level must still light falling rain in the shaft.
        if (y>p.y+1.2) continue;
        const light=source.strength*(1-d*invRange)**2/(21+d*1.25);
        field[k+1]+=light*color.x;
        field[k+2]+=light*color.y;
        field[k+3]+=light*color.z;
      }
    }
  }
  const data=new Uint16Array(4*count);
  for (let i=0;i<field.length;i++) data[i]=T.DataUtils.toHalfFloat(field[i]);
  const texture=new T.DataTexture(data,width,height,T.RGBAFormat,T.HalfFloatType);
  texture.name='Weather / shelters and lamp wash';
  texture.magFilter=T.LinearFilter;texture.minFilter=T.LinearFilter;
  texture.generateMipmaps=false;texture.needsUpdate=true;
  return {
    texture,width,height,roofs,faces,
    worldToUv:new T.Vector4(x0,z0,1/(width*pitch),1/(height*pitch)),
    heightAt(x:number,z:number) {
      const u=Math.round(U(x)),v=Math.round(V(z));
      if (u<0||u>=width||v<0||v>=height) return base;
      return T.DataUtils.fromHalfFloat(data[4*(v*width+u)]);
    },
  };
}
