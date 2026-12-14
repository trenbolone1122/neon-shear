/**
 * Small mesh press, in local metres. The per-section and the reusable asset paths use
 * exactly this writer. There are no material groups: layer, radiance, occlusion and decal
 * variation go into vertex attributes so a whole assembled machine is one indexed draw.
 * +Z is the shopfront, -Z is positive station in a route frame.
 */
import * as T from 'three/webgpu';
import { tint, type Frame, type TriangleShell } from './blueprint';

export enum Skin {
  Alloy, Road, Panel, Ceramic, Glass, Grate, Slats, Caution, Tube, Window, Rubber, Rust, Display,
  Asphalt, Tar, Mark, Blade, Poster, Pavement, Streak, Decal, Room, Bank, Carbon, Serrated, Typeface, Matrix, Runoff, Track,
  Television,Indoor,Facade,Floret,Petal,Bark,
}
export type Point = [number,number,number];
/** Input-only format for smooth manufactured patches. There is still
 * just one physical, indexed, five-attribute layout on the GPU. */
export type PatchVertex={
  p:Point;n:Point;u:number;v:number;paint:number;ao:number;
};
/** The optical silhouette of a real emitting part, in the same frame as
 * its pressed vertices. The vector from its centre to one end is signed;
 * rotating an asset rotates the highlight on the water too. These records
 * are consumed at installation and are not vertex attributes. */
export type Phosphor={
  x:number;y:number;z:number;u:number;v:number;w:number;radius:number;
  colour:Readonly<{x:number;y:number;z:number}>;flux:number;skin:Skin;
  lead?:boolean;
};
type Profile = readonly [number,number][];
const side=[-1,1] as const;
const p=(x: number,y: number,z: number): Point=>[x,y,z];
const minus=(a: Point,b: Point): Point=>[a[0]-b[0],a[1]-b[1],a[2]-b[2]];
const length=(v: Point)=>Math.hypot(v[0],v[1],v[2]);
const unit=(v: Point): Point=>{
  const k=1/(length(v)||1);
  return [v[0]*k,v[1]*k,v[2]*k];
};
function cross(u: Point,v: Point): Point {
  return [u[1]*v[2]-u[2]*v[1],u[2]*v[0]-u[0]*v[2],u[0]*v[1]-u[1]*v[0]];
}
const uvsFor = (layer: Skin) => layer===Skin.Window ? 13 : layer===Skin.Road || layer===Skin.Asphalt ? 4 :
  layer===Skin.Grate ? 1 : layer===Skin.Panel ? 3.2 : layer===Skin.Slats ? 1.6 : layer===Skin.Caution ? 1.35 : 2.1;

/** Callers supply local shape coordinates. UV sizes are in metres unless a decal is
 * explicitly fitted. Nesting multiplies the current affine frame, never mutates the input. */
export class Press {
  /** Only real, open-front modelled spaces go here. One fully preallocated
   * forward draw serves all the glass panes in all instanced assemblies. */
  readonly panes:T.Matrix4[]=[];
  readonly phosphors:Phosphor[]=[];
  private readonly pos: number[]=[];
  private readonly nor: number[]=[];
  private readonly st: number[]=[];
  private readonly color: number[]=[];
  private readonly style: number[]=[];
  private readonly idx: number[]=[];
  private readonly m = new T.Matrix4();
  private base=tint(0x364453);
  private mat=Skin.Alloy;
  private glow=0;
  private detail=0;
  private shade=1;
  private chamber: {toRoom:T.Matrix4; w:number; h:number; d:number; light:number}|undefined;
  private lip=false;
  private scale=1;
  constructor(readonly lod=0) {}
  get count() { return this.idx.length/3; }
  resetFrame(f?: Frame) {
    if (f) this.m.makeRotationY(f.yaw).setPosition(f.origin.x,f.origin.y,f.origin.z);
    else this.m.identity();
    return this;
  }
  local(x: number,y: number,z: number,yaw: number,draw: ()=>void,pitch=0,roll=0) {
    const saved=this.m.clone();
    const next=new T.Matrix4().makeRotationFromEuler(new T.Euler(pitch,yaw,roll,'YXZ')).setPosition(x,y,z);
    this.m.multiply(next);
    draw();
    this.m.copy(saved);
  }
  coat(rgb: number,mat=Skin.Alloy,emission=0,detail=0,shade=1) {
    this.base=tint(rgb); this.mat=mat; this.glow=emission; this.detail=detail;
    this.shade=shade; this.scale=1/uvsFor(mat);
    return this;
  }
  light(rgb: number,power=4,anim=0) { return this.coat(rgb,Skin.Tube,power,anim); }
  private phosphor(x:number,y:number,z:number,u:number,v:number,w:number,r:number) {
    if(this.lod||this.glow<.147||this.chamber) return;
    const skin=this.mat;
    if(skin!==Skin.Tube&&skin!==Skin.Track&&skin!==Skin.Display&&skin!==Skin.Matrix&&
       skin!==Skin.Blade&&skin!==Skin.Typeface&&skin!==Skin.Television) return;
    if(Math.max(r*r,u*u+v*v+w*w)<.00103) return;
    const e=this.m.elements;
    this.phosphors.push({
      x:e[0]*x+e[4]*y+e[8]*z+e[12],y:e[1]*x+e[5]*y+e[9]*z+e[13],z:e[2]*x+e[6]*y+e[10]*z+e[14],
      u:e[0]*u+e[4]*v+e[8]*w,v:e[1]*u+e[5]*v+e[9]*w,w:e[2]*u+e[6]*v+e[10]*w,
      radius:r,colour:this.base,flux:this.glow,skin,
    });
  }
  private strip(x:number,y:number,z:number,a:number,b:number,c:number) {
    if(a>=b&&a>=c) this.phosphor(x,y,z,a,0,0,Math.max(b,c));
    else if(b>=c) this.phosphor(x,y,z,0,b,0,Math.max(a,c));
    else this.phosphor(x,y,z,0,0,c,Math.max(a,b));
  }
  /** The furniture in a room uses the SAME coordinates as its back wall.
   * From any nested lathe, lamp, curtain fold or cabinet transform the three
   * local fractions recover the fixed lighting field at its actual depth.
   * No new attribute or renderer uniform for each room / each instance. */
  interior(w:number,h:number,d:number,light:number,draw:()=>void) {
    const last=this.chamber;
    this.chamber={toRoom:this.m.clone().invert(),w,h,d,light};
    try {draw();} finally {this.chamber=last;}
  }
  private v(a: Point,n: Point,u: number,v: number,ao=1) {
    const e=this.m.elements, x=a[0],y=a[1],z=a[2],i=this.pos.length/3;
    const nx=n[0],ny=n[1],nz=n[2];
    const worldY=e[1]*nx+e[5]*ny+e[9]*nz;
    const X=e[0]*x+e[4]*y+e[8]*z+e[12],Y=e[1]*x+e[5]*y+e[9]*z+e[13],Z=e[2]*x+e[6]*y+e[10]*z+e[14];
    this.pos.push(X,Y,Z);
    this.nor.push(e[0]*nx+e[4]*ny+e[8]*nz,worldY,e[2]*nx+e[6]*ny+e[10]*nz);
    let detail=this.detail;
    if(this.chamber&&this.mat===Skin.Indoor) {
      const c=this.chamber,m=c.toRoom.elements;
      u=(m[0]*X+m[4]*Y+m[8]*Z+m[12])/c.w+.5;
      v=(m[1]*X+m[5]*Y+m[9]*Z+m[13])/c.h;
      const depth=1+(m[2]*X+m[6]*Y+m[10]*Z+m[14])/c.d;
      detail=c.light+Math.max(.004,Math.min(.996,depth*.884+.058));
    }
    this.st.push(u,v);
    this.color.push(this.base.x,this.base.y,this.base.z);
    // A translucent lamina has no permanently black underside. In the
    // flower pass AO is the actual occlusion of the spur inside the
    // crown; front and reverse irradiance are evaluated at the pixel.
    const thin=this.mat===Skin.Petal||this.mat===Skin.Floret;
    const occ=this.shade*ao*(!thin&&worldY<0?1+0.39*worldY:1);
    // Values above one are a rolled/chipped lip, not extra prelighting. Keep the
    // back-side occlusion below it so the shader can recover both quantities.
    this.style.push(this.mat,this.glow,detail,occ+(this.lip?2:0));
    return i;
  }
  /** Signed duplicate only for thin sheets. Never enable DoubleSide
   * for a lot that also includes the thick trunk and the cast sump.
   * Winding, normal and UVs agree across the two shadow silhouettes. */
  indexedPatch(vertices:readonly PatchVertex[],faces:readonly number[],both=false) {
    const save=this.base;
    for(let pass=0;pass<=(both?1:0);pass++) {
      const first=this.pos.length/3;
      for(const {p:a,n,u,v,paint,ao} of vertices) {
        this.base=tint(paint);
        this.v(a,pass?[-n[0],-n[1],-n[2]]:n,u,v,ao);
      }
      for(let j=0;j<faces.length;j+=3) {
        this.idx.push(first+faces[j],first+faces[j+1+pass],first+faces[j+2-pass]);
      }
    }
    this.base=save;
    return this;
  }
  tri(a: Point,b: Point,c: Point) {
    const u=minus(b,a),v=minus(c,a),n=unit(cross(u,v)), s=this.scale;
    this.idx.push(this.v(a,n,0,0),this.v(b,n,length(u)*s,0),this.v(c,n,0,length(v)*s));
  }
  quad(a: Point,b: Point,c: Point,d: Point,fit=false) {
    const u=minus(b,a),v=minus(d,a),n=unit(cross(u,v));
    const w=fit ? 1 : length(u)*this.scale, h=fit ? 1 : length(v)*this.scale;
    const i=this.v(a,n,0,0);
    this.v(b,n,w,0); this.v(c,n,w,h); this.v(d,n,0,h);
    this.idx.push(i,i+1,i+2,i,i+2,i+3);
  }
  /** Two shallow, cupped faces on a fixed twig. Preserve the same
   * UVs across the seam and reverse only winding and normals on the
   * back. Mirroring the atlas here would cast a rectangular fringe
   * through the negative spaces between the flowers. */
  spray(width:number,height:number,camber:number,curl:number) {
    for(const dir of side) {
      const first=this.pos.length/3;
      for(let row=0;row<2;row++)for(let k=0;k<3;k++) {
        const t=k-1;
        const pos=p(width*t*.5,height*(row-.5)+curl*t*t,camber*(1-t*t)+t*curl*(row-.5));
        const n=unit(p((camber*t*3.33-curl*(row-.5))/width,-curl*t/height,1));
        this.v(pos,p(n[0]*dir,n[1]*dir,n[2]*dir),k*.5,row,.94+row*.06);
      }
      for(let k=0;k<2;k++) {
        const a=first+k,b=a+1,c=b+3,d=a+3;
        if(dir===1)this.idx.push(a,b,c,a,c,d);
        else this.idx.push(a,d,c,a,c,b);
      }
    }
  }
  /** A flush, swept dash is not necessarily a box. Meter the luminous
   * centreline from the four manufactured corners, including bank roll,
   * camber and the changing station heading. Only the exposed strip is a
   * source: a rounded case's six sides should not make six wet images. */
  ribbon(a:Point,b:Point,c:Point,d:Point,fit=false) {
    this.quad(a,b,c,d,fit);
    if(this.glow<.147||this.mat!==Skin.Tube||this.lod) return;
    const across=minus(b,a),along=minus(d,a);
    const w=length(across),h=length(along);
    const first=w>h?d:b,last=w>h?b:d;
    const ax=(first[0]+a[0])*.5,ay=(first[1]+a[1])*.5,az=(first[2]+a[2])*.5;
    const bx=(last[0]+c[0])*.5,by=(last[1]+c[1])*.5,bz=(last[2]+c[2])*.5;
    const n=this.phosphors.length;
    this.phosphor((ax+bx)*.5,(ay+by)*.5,(az+bz)*.5,(bx-ax)*.5,(by-ay)*.5,(bz-az)*.5,Math.min(w,h)*.5);
    if(this.phosphors.length>n) this.phosphors[n].lead=true;
  }
  /** A tensioned skin needs a single UV field across its whole width.
   * Shared normals are derived from the deformed mesh, including along
   * the four open edges; reflection should not jump at cell boundaries.
   * Call a second time with reverse=true to give the lining its own finish. */
  cloth(nx:number,ny:number,point:(x:number,y:number)=>Point,w:number,h:number,reverse=false) {
    const stride=nx+1;
    const pins:Point[]=[];
    for (let j=0;j<=ny;j++) for (let i=0;i<=nx;i++) pins.push(point(i,j));
    const start=this.pos.length/3;
    for (let j=0;j<=ny;j++) for (let i=0;i<=nx;i++) {
      const k=j*stride+i;
      const u=minus(pins[i===nx?k:k+1],pins[i?k-1:k]);
      const v=minus(pins[j===ny?k:k+stride],pins[j?k-stride:k]);
      const n=unit(reverse?cross(v,u):cross(u,v));
      const sx=(reverse?nx-i:i)*w*this.scale/nx;
      this.v(pins[k],n,sx,j*h*this.scale/ny);
      if (!i||!j) continue;
      const a=start+k-stride-1,b=a+1,c=b+stride,d=a+stride;
      if (reverse) this.idx.push(a,d,c,a,c,b);
      else this.idx.push(a,b,c,a,c,d);
    }
    return this;
  }
  /** Single-sided screen or flush instrument, viewed from +Z. */
  panel(x: number,y: number,z: number,w: number,h: number,fit=true) {
    if (this.mat===Skin.Room) this.base={x:w,y:h,z:0};
    if(this.glow>=.147) this.strip(x,y,z,w*.5,h*.5,0);
    const left=x-w/2,right=x+w/2,low=y-h/2,high=y+h/2;
    this.quad([left,low,z],[right,low,z],[right,high,z],[left,high,z],fit);
    return this;
  }
  /** The acrylic in front of a furnished space is optically thin, but the
   * building body and its frontage have a resident collision shell. */
  glaze(x:number,y:number,z:number,w:number,h:number) {
    const pane=new T.Matrix4().makeScale(w,h,1).setPosition(x,y,z);
    this.panes.push(pane.premultiply(this.m));
    return this;
  }
  /** Metres per cell travel in the two pigment channels. The material
   * reconstructs an invariant world-space address at the bottom-left
   * jamb, even when dynamic instancing reorders the visible placements. */
  suites(x:number,y:number,z:number,w:number,h:number,nx:number,ny:number,style:number,power:number,seed:number) {
    this.coat(0,Skin.Window,power,seed);
    this.base={x:w/nx,y:h/ny,z:style};
    return this.crop(x,y,z,w,h,0,0,nx,ny);
  }
  /** Precise subset of an authored atlas page. v is measured from the bottom. */
  crop(x:number,y:number,z:number,w:number,h:number,l:number,d:number,r:number,u:number) {
    const n:Point=[0,0,1];
    if(this.glow>=.147) this.strip(x,y,z,w*.5,h*.5,0);
    const i=this.v([x-w/2,y-h/2,z],n,l,d);
    this.v([x+w/2,y-h/2,z],n,r,d);this.v([x+w/2,y+h/2,z],n,r,u);
    this.v([x-w/2,y+h/2,z],n,l,u);
    this.idx.push(i,i+1,i+2,i,i+2,i+3);
    return this;
  }
  patch(x: number,y: number,z: number,w: number,d: number,fit=true) {
    if(this.glow>=.147) this.strip(x,y,z,w*.5,0,d*.5);
    this.quad([x-w/2,y,z+d/2],[x+w/2,y,z+d/2],[x+w/2,y,z-d/2],[x-w/2,y,z-d/2],fit);
    return this;
  }
  /** Six faces, twelve rolled edges and eight corner facets. Edge normals interpolate
   * between face normals; principal faces remain completely flat for sharp reflection. */
  box(x: number,y: number,z: number,width: number,height: number,depth: number,bevel=0) {
    const a=width/2,b=height/2,c=depth/2;
    if(this.glow>=.147) this.strip(x,y,z,a,b,c);
    const r=this.lod>0 ? 0 : Math.min(bevel,a*0.72,b*0.72,c*0.72);
    const h=[a,b,c], k=[a-r,b-r,c-r], ctr=[x,y,z];
    for (let axis=0;axis<3;axis++) for (const sign of side) {
      const u=(axis+1)%3,v=(axis+2)%3;
      const pt=(du: number,dv: number): Point=>{
        const f: Point=[x,y,z]; f[axis]+=sign*h[axis]; f[u]+=sign*du*k[u]; f[v]+=dv*k[v]; return f;
      };
      if (axis===0) this.quad(pt(-sign,sign),pt(-sign,-sign),pt(sign,-sign),pt(sign,sign));
      else if (axis===1) this.quad(pt(1,-1),pt(1,1),pt(-1,1),pt(-1,-1));
      else this.quad(pt(-1,-1),pt(1,-1),pt(1,1),pt(-1,1));
    }
    if (r<0.00001) return this;
    this.lip=true;
    for (let j=0;j<3;j++) {
      const u=(j+1)%3,v=(j+2)%3;
      for (const su of side) for (const sv of side) {
        const strip=(along: number,axis: number)=>{
          const f: Point=[x,y,z], n: Point=[0,0,0];
          f[j]+=along*k[j]; f[u]+=su*(axis===u?h[u]:k[u]); f[v]+=sv*(axis===v?h[v]:k[v]);
          n[axis]=axis===u?su:sv;
          return this.v(f,n,(along+1)*k[j]*this.scale,axis===u?0:r*this.scale);
        };
        const flip=-su*sv;
        const i=strip(-flip,u); strip(flip,u); strip(flip,v); strip(-flip,v);
        this.idx.push(i,i+1,i+2,i,i+2,i+3);
      }
    }
    for (const sx of side) for (const sy of side) for (const sz of side) {
      const f=[sx,sy,sz], at=(axis: number)=>{
        const point: Point=[0,0,0], n: Point=[0,0,0]; n[axis]=f[axis];
        for (let l=0;l<3;l++) point[l]=ctr[l]+f[l]*(axis===l?h[l]:k[l]);
        return this.v(point,n,axis===1?r:0,axis===2?r:0);
      };
      const i=at(0); at(1); at(2);
      if (sx*sy*sz>0) this.idx.push(i,i+1,i+2); else this.idx.push(i,i+2,i+1);
    }
    this.lip=false;
    return this;
  }
  /** Turn a closed profile along local Y. Radius/Y pairs wind from bottom out, up, in.
   * Creases along the profile stay sharp; the cylindrical direction is smoothly shaded. */
  lathe(x: number,y: number,z: number,profile: Profile,sectors=16) {
    if(this.glow>=.147&&!this.lod) {
      let outer=0,inner=Infinity,low=Infinity,high=-Infinity;
      for(const [r,h] of profile) {
        outer=Math.max(outer,r);inner=Math.min(inner,r);
        low=Math.min(low,h);high=Math.max(high,h);
      }
      const cy=y+(high+low)*.5,half=(high-low)*.5;
      if(inner>outer*.691&&outer>.141) {
        // Annular lens. A segment of the annulus may light a neighbouring
        // wall. Recording its empty hub as a source would be a phantom.
        const r=(inner+outer)*.5,width=Math.max(half,(outer-inner)*.5);
        const count=Math.max(8,Math.min(36,Math.ceil(2*Math.PI*r/.66)));
        const offset=Math.PI/count,arm=Math.sin(offset)*r,centre=Math.cos(offset)*r;
        for(let j=0;j<count;j++) {
          const a=(j*2+1)*offset,u=Math.cos(a),v=Math.sin(a);
          this.phosphor(x+u*centre,cy,z+v*centre,-v*arm,0,u*arm,width);
        }
      } else this.phosphor(x,cy,z,0,half,0,outer);
    }
    const n=this.lod>0?Math.max(6,sectors>>1):sectors;
    let v=0;
    for (let row=0;row<profile.length-1;row++) {
      const [ra,ya]=profile[row], [rb,yb]=profile[row+1], dr=rb-ra,dy=yb-ya;
      const span=Math.hypot(dr,dy);
      if (!span || (!ra && !rb)) continue;
      for (let k=0;k<=n;k++) {
        const a=k/n*Math.PI*2, sn=Math.sin(a),cs=Math.cos(a), u=k/n*Math.max(ra,rb)*Math.PI*2*this.scale;
        const normal: Point=[dy*sn/span,-dr/span,dy*cs/span];
        const i=this.v([x+ra*sn,y+ya,z+ra*cs],normal,u,v);
        this.v([x+rb*sn,y+yb,z+rb*cs],normal,u,v+span*this.scale);
        if (k) {
          if (ra) this.idx.push(i-2,i,i+1);
          if (rb) this.idx.push(i-2,i+1,i-1);
        }
      }
      v+=span*this.scale;
    }
    return this;
  }
  drum(x: number,y: number,z: number,radius: number,height: number,sectors=16,round=0) {
    const h=height/2,b=this.lod?0:Math.min(round,h*0.75,radius*0.4);
    return this.lathe(x,y,z,b?
      [[0,-h],[radius-b,-h],[radius,-h+b],[radius,h-b],[radius-b,h],[0,h]] :
      [[0,-h],[radius,-h],[radius,h],[0,h]],sectors);
  }
  ring(x: number,y: number,z: number,inner: number,outer: number,h: number,sectors=32) {
    return this.lathe(x,y,z,[[inner,-h/2],[outer,-h/2],[outer,h/2],[inner,h/2],[inner,-h/2]],sectors);
  }
  /** Solid bar or pipe cut between two sockets. */
  link(a: Point,b: Point,w: number,h=w,sections=0,bevel=0) {
    const delta=minus(b,a), span=length(delta);
    if (span<1e-5) return this;
    const m=this.m.clone(),y=new T.Vector3(...delta).normalize();
    const rot=new T.Quaternion().setFromUnitVectors(new T.Vector3(0,1,0),y);
    this.m.multiply(new T.Matrix4().makeRotationFromQuaternion(rot).setPosition(
      (a[0]+b[0])*0.5,(a[1]+b[1])*0.5,(a[2]+b[2])*0.5));
    if (sections) this.drum(0,0,0,w/2,span,sections);
    else this.box(0,0,0,w,span,h,bevel);
    this.m.copy(m);
    return this;
  }
  /** Tubes are swept in a rotation-minimising frame. A 90-degree plumbing bend
   * retains a round cross-section; the seam never twists a whole turn. */
  tube(points: Point[],radius: number,facets=20,repeat=0) {
    if (points.length<2) return this;
    if(this.glow>=.147&&!this.lod) for(let i=1;i<points.length;i++) {
      const a=points[i-1],b=points[i];
      this.phosphor((a[0]+b[0])*.5,(a[1]+b[1])*.5,(a[2]+b[2])*.5,
        (b[0]-a[0])*.5,(b[1]-a[1])*.5,(b[2]-a[2])*.5,radius);
    }
    const n=this.lod?Math.max(7,facets>>1):facets;
    const slope=(i: number)=>unit(minus(points[Math.min(points.length-1,i+1)],points[Math.max(0,i-1)]));
    let dir=slope(0), a=unit(cross(dir,Math.abs(dir[1])>0.86?[1,0,0]:[0,1,0])),v=0;
    for (let i=0;i<points.length;i++) {
      const p=points[i];
      if (i) v+=length(minus(p,points[i-1]));
      dir=slope(i);
      const b=unit(cross(dir,a));
      a=unit(cross(b,dir));
      for (let j=0;j<=n;j++) {
        const theta=(j/n)*Math.PI*2,cs=Math.cos(theta),sn=Math.sin(theta);
        const normal:Point=[a[0]*cs+b[0]*sn,a[1]*cs+b[1]*sn,a[2]*cs+b[2]*sn];
        const vertex:Point=[p[0]+normal[0]*radius,p[1]+normal[1]*radius,p[2]+normal[2]*radius];
        const id=this.v(vertex,normal,(j/n)*(repeat || Math.PI*2*radius*this.scale),v*this.scale);
        if (i && j) {
          const k=id-n-2;
          this.idx.push(k,k+1,id,k,id,id-1);
        }
      }
    }
    return this;
  }
  /** Radius-limited fillets between straight runs. Retain explicit straight tangent
   * points at sockets so flanges and welded clamps can be placed analytically. */
  conduit(points: Point[],radius: number,fillet=radius*2,facets=20,steps=8) {
    const curve: Point[]=[points[0]];
    steps=this.lod?Math.max(2,steps>>1):steps;
    for (let i=1;i<points.length-1;i++) {
      const p=points[i],u=minus(points[i-1],p),v=minus(points[i+1],p);
      const ru=length(u),rv=length(v),span=Math.min(fillet,ru*.47,rv*.47);
      if (span<0.0001) continue;
      for (let j=0;j<=steps;j++) {
        const t=j/steps, k=span*(1-t)**2/ru, m=span*t*t/rv;
        curve.push([p[0]+u[0]*k+v[0]*m,p[1]+u[1]*k+v[1]*m,p[2]+u[2]*k+v[2]*m]);
      }
    }
    curve.push(points[points.length-1]);
    return this.tube(curve,radius,facets);
  }
  /** Convex cut stock with a straight peripheral chamfer. The outline is CCW,
   * authored in the XY plane, so the machined face always points at +Z. */
  billet(points: [number,number][],z: number,d: number,r=0.018) {
    const count=points.length;
    const cx=points.reduce((s,p)=>s+p[0],0)/count;
    const cy=points.reduce((s,p)=>s+p[1],0)/count;
    const face=z+d*.5,back=z-d*.5;
    r=this.lod?0:Math.min(d*.4,r);
    for (let i=0;i<count;i++) {
      const a=points[i],b=points[(i+1)%count];
      const pa:Point=[a[0],a[1],back],pb:Point=[b[0],b[1],back];
      const qa:Point=[a[0],a[1],face-r],qb:Point=[b[0],b[1],face-r];
      this.tri([cx,cy,back],pb,pa);
      this.quad(pa,pb,qb,qa);
      if (r>0) {
        const bevel=(p:[number,number]):Point=>{
          const k=r/Math.max(.00001,Math.hypot(p[0]-cx,p[1]-cy));
          return [p[0]+(cx-p[0])*k,p[1]+(cy-p[1])*k,face];
        };
        this.lip=true;
        this.quad(qa,qb,bevel(b),bevel(a));
        this.lip=false;
        this.tri([cx,cy,face],bevel(a),bevel(b));
      } else this.tri([cx,cy,face],qa,qb);
    }
    return this;
  }
  cable(a: Point,b: Point,sag: number,r: number,n=12,sides=6) {
    const count=this.lod?Math.ceil(n*0.5):n;
    const u=unit([b[2]-a[2],0,a[0]-b[0]]);
    let last: Point=a;
    for (let i=0;i<=count;i++) {
      const t=i/count;
      const center: Point=[a[0]+(b[0]-a[0])*t,a[1]+(b[1]-a[1])*t-4*sag*t*(1-t),a[2]+(b[2]-a[2])*t];
      const tangent=unit([b[0]-a[0],b[1]-a[1]-4*sag*(1-2*t),b[2]-a[2]]);
      const v=unit(cross(tangent,u));
      for (let j=0;j<=sides;j++) {
        const angle=2*Math.PI*j/sides;
        const norm: Point=[0,0,0];
        for (let k=0;k<3;k++) norm[k]=u[k]*Math.cos(angle)+v[k]*Math.sin(angle);
        const id=this.v([center[0]+r*norm[0],center[1]+r*norm[1],center[2]+r*norm[2]],norm,j/sides,t*length(minus(b,a))*this.scale);
        if (i && j) {
          const k=id-sides-2;
          this.idx.push(k,k+1,id,k,id,id-1);
        }
      }
      last=center;
    }
    return last;
  }
  /** An exact view of collision triangles with UVs in actual site metres, including
   * continuous UV phase across adjacent triangles and the narrow drainage fillet. */
  shell(g: TriangleShell,site: Frame) {
    const points=g.positions,t=g.indices;
    const read=(k: number): Point=>p(points[t[k]*3],points[t[k]*3+1],points[t[k]*3+2]);
    this.resetFrame();
    for (let i=0;i<t.length;i+=3) {
      const a=read(i),b=read(i+1),c=read(i+2),n=unit(cross(minus(b,a),minus(c,a)));
      for (const v of [a,b,c]) {
        const x=v[0]-site.origin.x,z=v[2]-site.origin.z;
        const u=x*site.c-z*site.s, st=-(x*site.s+z*site.c);
        this.idx.push(this.v(v,n,u*this.scale,st*this.scale));
      }
    }
    return this;
  }
  finish() {
    const g=new T.BufferGeometry();
    g.setAttribute('position',new T.Float32BufferAttribute(this.pos,3));
    g.setAttribute('normal',new T.Float32BufferAttribute(this.nor,3));
    g.setAttribute('uv',new T.Float32BufferAttribute(this.st,2));
    g.setAttribute('pigment',new T.Float32BufferAttribute(this.color,3));
    g.setAttribute('alloy',new T.Float32BufferAttribute(this.style,4));
    g.setIndex(this.idx);
    g.computeBoundingBox(); g.computeBoundingSphere();
    return g;
  }
}
