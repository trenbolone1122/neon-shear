/**
 * Porcelain Terrace's old collection, transplanted into water sumps
 * throughout the city. No sphere clusters or camera-facing impostors.
 * A tree is one installed master plus a severable low fork. LODs are
 * built from the identical scaffold: even the petal orientation comes
 * from a named substream, independent of bark and root tessellation.
 */
import { Rng } from 'kiln-engine/core';
import { Press,Skin,type Point,type PatchVertex } from './fabricator';
import { limbs,type Knot,type Stem } from './gardens';
import { move,shoot,tween,umbel,petalRim,type Emitter,type Tissue } from './yoshino';
import { Print } from '../lighting/letterpress';
import { bolt,black,coal,iron,steel,oxide,copper,zinc,wax,turn } from './hardware';

// 07/08: wet old periderm has a charcoal core, at most a few levels
// of warm chroma. The yard lamp, not the wood, can be red. Only the
// cut end and tender young growth expose a warmer layer.
const warmWood=0x443e39,dryWood=0x806f5d,innerWood=0xdeae82;
const roots=[0x3b3b37,0x41403b,0x3b3936];
const ceramic=[0x454f55,0xc7b7a1,0x6e5146];
// Same open-petal range as the modelled flowers, with a few fresher
// and a few darker groups. All three tiers read these same swatches.
const blooms=[[0xf8d1e0,0xf5c6d9,0xf7ccdb,0xf7cade,0xfbd2e0],
  [0xf7cdda,0xf5c7d8,0xf7cad6,0xfbd2e0,0xf8cedb],
  [0xf5c6d8,0xf5c7db,0xf7c8d9,0xfbd1dd,0xfacbd9]];
const p=(a:Knot):Point=>[a[0],a[1],a[2]];
const norm=(x:number,y:number,z:number):Point=>{
  const h=Math.max(1e-8,Math.hypot(x,y,z));
  return [x/h,y/h,z/h];
};
const spin=(a:Point,b:Point)=>norm(a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]);
const lerp=(a:number,b:number,t:number)=>a+(b-a)*t;
const mix=(a:Knot,b:Knot,t:number):Knot=>[lerp(a[0],b[0],t),lerp(a[1],b[1],t),lerp(a[2],b[2],t),lerp(a[3],b[3],t)];

/** Centripetal-looking interpolation with a monotone taper. Sharp
 * knots keep more of the turn than open spans. Geometry never scales a
 * radius in global XZ; cross sections rotate by parallel transport. */
function subdivide(path:Stem,steps:number) {
  if(steps===1)return path;
  const knots:Stem=[path[0]];
  for(let i=1;i<path.length;i++) {
    const a=path[Math.max(0,i-2)],b=path[i-1],c=path[i],d=path[Math.min(path.length-1,i+1)];
    for(let sub=1;sub<=steps;sub++) {
      const v=sub/steps,u=1-v;
      const at=(j:number)=>b[j]*(1+2*v)*u*u+c[j]*(3-2*v)*v*v+
        .419*(c[j]-a[j])*v*u*u-.419*(d[j]-b[j])*v*v*u;
      knots.push([at(0),at(1),at(2),lerp(b[3],c[3],v)]);
    }
  }
  return knots;
}

/** One continuous periderm. The surface coordinate follows the actual
 * arclength between neighbouring knots. It does not vary with the
 * number of longitudinal subdivisions or the length of the first span.
 * Lenticels are tiny, interrupted, slightly raised islands, not deep
 * contrasting rings. A fresh cut has its own end grain. */
function bark(b:Press,stem:Stem,seed:number,paint:number,kind=0,cut=false) {
  const leader=kind===0,large=kind<=1;
  const n=b.lod===2?(leader?9:5):b.lod?(leader?16:large?9:6):(leader?46:large?19:8);
  const path=subdivide(stem,b.lod?1:leader?4:large?3:2);
  const last=path.length-1;
  const f:Point[]=[],g:Point[]=[],len=[0];
  let a:Point=[1,0,0];
  for(let j=0;j<=last;j++) {
    const prev=path[Math.max(0,j-1)],next=path[Math.min(last,j+1)],here=path[j];
    const t=norm(next[0]-prev[0],next[1]-prev[1],next[2]-prev[2]);
    if(!j&&Math.abs(t[0])>.84)a=[0,0,1];
    const v=spin(t,a);a=spin(v,t);
    f.push(a);g.push(v);
    if(j)len.push(len[j-1]+Math.hypot(here[0]-prev[0],here[1]-prev[1],here[2]-prev[2]));
  }
  function contour(i:number,j:number,lift=0):Point {
    const [x,y,z,r]=path[j],distance=len[j],theta=turn*(i/n)+distance*.26;
    const growth=distance*1.17+.41*Math.sin(distance*1.731+seed);
    const fold=Math.sin(theta*5+growth+seed)*.047+Math.sin(theta*3-growth*.68)*.027;
    const under=Math.sin(theta*11-3*growth)*.016+Math.sin(theta*19+growth*5)*.008;
    const radius=r*(1+fold+under)+lift;
    const u=Math.cos(theta)*radius,v=Math.sin(theta)*radius;
    return [x+u*f[j][0]+v*g[j][0],y+u*f[j][1]+v*g[j][1],z+u*f[j][2]+v*g[j][2]];
  }
  const skin:PatchVertex[]=[],cells:number[]=[];
  // A cylinder with its seam duplicated in UV only. Central differences
  // around the seam see BOTH neighbours. Use a transported frame for
  // the angular scale and the true path distance for the axial scale.
  // The two fine grain fields use this same arc in surfaces.ts.
  // Do not project a world-space streak down the side of a fork.
  const radius=leader?.286:large?.124:.065;
  for(let j=0;j<=last;j++) {
    const span=path[j][3];
    for(let i=0;i<=n;i++) {
      const u=heading(contour(i-1,j),contour(i+1,j));
      const v=heading(contour(i,Math.max(0,j-1)),contour(i,Math.min(last,j+1)));
      const h=spin(u,v);
      const sx=turn*radius*i/n;
      const sy=len[j];
      const flute=.5+.5*Math.sin(i*turn*7/n+sy*1.468+seed);
      const fade=Math.min(1,span/.041);
      const cavity=.921-.049*Math.pow(flute,3)*fade;
      skin.push({p:contour(i,j),n:h,u:sx,v:sy,paint,ao:Math.round(24*cavity)/24});
      if(i&&j) {
        const c=skin.length-1,a=c-n-2;
        cells.push(a,a+1,c,a,c,c-1);
      }
    }
  }
  b.coat(paint,Skin.Bark,0,seed*.11).indexedPatch(skin,cells);
  const cap=p(path[last]);
  b.coat(cut?innerWood:kind===3?warmWood:oxide,Skin.Bark,.013);
  for(let i=0;i<n;i++)b.tri(cap,contour(i,last),contour(i+1,last));
  if(b.lod||!large)return;
  const rng=new Rng(seed+413);
  // A section of a ridge on the ACTUAL circumferential mesh. Computing
  // a straight chord between two fresh samples of a circle can hide
  // most of a lenticel inside the bark, especially across a fork.
  const mark=(u:number,v:number,lift:number):Point=>{
    const i=Math.floor(u),j=Math.max(0,Math.min(last-1,Math.floor(v)));
    const x=u-i,y=Math.min(1,Math.max(0,v-j));
    const outer=x>=y;
    const A=contour(i,j,lift),B=contour(i+1,j+1,lift);
    const C=contour(i+Number(outer),j+Number(!outer),lift);
    const s=1-Math.max(x,y),t=Math.min(x,y),w=Math.abs(x-y);
    return [A[0]*s+B[0]*t+C[0]*w,A[1]*s+B[1]*t+C[1]*w,A[2]*s+B[2]*t+C[2]*w];
  };
  for(let j=1;j<last-1;j++) {
    const r=path[j][3],axial=Math.max(.01,len[j+1]-len[j]),pitch=n/(turn*r);
    if(r<.051||r<.125&&!rng.chance(.258))continue;
    const rows=leader?rng.int(4,10):rng.int(1,3);
    for(let k=0;k<rows;k++) {
      const i=rng.range(0,n),s=pitch*Math.min(r*.309,.0061+.0269*rng.next()**1.43);
      const w=rng.range(.0027,.0053)/axial,y=j+rng.range(.073,.911);
      const length=Math.max(2,Math.ceil(s*1.56)),shear=rng.range(-.0015,.0016)/axial;
      const curl=rng.range(.00026,.00087),warp=rng.range(-.00092,.00099)/axial;
      const cork=rng.pick([0x504d43,0x5b554b,0x554f4b,0x56524b,0x5b554a]);
      const shadow=rng.pick([0x34332e,0x343230,0x363533]);
      const strip=(t:number):[Point,Point,Point]=>{
        const arc=.41+.59*4*t*(1-t);
        const a=i+t*s,v=y+shear*t+arc*warp;
        return [mark(a,v-w*arc*.56,.00096),mark(a,v,curl*arc+.00103),mark(a,v+w*arc*.44,.00112)];
      };
      let left=strip(0);
      for(let h=1;h<=length;h++) {
        const right=strip(h/length);
        if(length<4||h===1||h===length||!rng.chance(.302)) {
          b.coat(cork,Skin.Bark).quad(left[0],right[0],right[1],left[1]);
          b.coat(shadow,Skin.Bark).quad(left[1],right[1],right[2],left[2]);
        }
        left=right;
      }
    }
  }
}

/**
 * The terminal mesh press and the atlas sensor consume the SAME small
 * surfaces. Every triangle is part of the existing indexed draw. Bark
 * never owns a cut-out; the only mask owner is Skin.Floret.
 */
function modelling(b:Press,exposure=1):Emitter {
  return (tissue:Tissue,v,idx,both)=>{
    const wood=tissue==='twig'||tissue==='stalk';
    const petal=tissue==='corolla',bud=tissue==='bud',anther=tissue==='pollen';
    const shade=wood?.91:exposure;
    const air=wood?.005:petal?.134:bud?.073:anther?.148:.061;
    b.coat(0xffffff,wood?Skin.Bark:Skin.Petal,air,petal?1:bud?2:3,shade)
      .indexedPatch(v,idx,both);
  };
}
const heading=(a:Point,b:Point)=>norm(b[0]-a[0],b[1]-a[1],b[2]-a[2]);
const sat=(a:number)=>Math.min(1,Math.max(0,a));
const sides=[[-1,-1],[1,-1],[1,1],[-1,1]];
const corners=[0,1,2,0,2,3];

/** A spray is a fixed impression along a load-bearing twig, with the
 * full projected penumbra of the other shoots baked onto the vertices.
 * A pendant is the last, more open, pair of umbels on a new spur.
 * All dimensions and phase values are generated BEFORE any tier test. */
type Spray={
  at:Point;axis:Point;phase:number;seed:number;sun:number;size:number;
  pendant:boolean;outer:boolean;
};
const cellSize=.459;
const cell=(x:number,y:number,z:number)=>x+64*y+4096*z;
const grid=(v:number)=>Math.floor(v/cellSize);

/** Find shade cast across a shoot by neighbouring clusters. The crown
 * is not spherical: compare actual lateral and overhead distances to
 * the other spurs, not distance to a fictitious centre. A small upper
 * cone intercepts the skylight, a shell under the twig attenuates the
 * uplight. Use the complete population for ALL detail tiers so the
 * colour of a surviving cluster cannot flicker during a handoff. */
class Crown {
  readonly spurs:Spray[]=[];
  readonly grid=new Map<number,Spray[]>();
  add(q:Spray) {
    this.spurs.push(q);
    const id=cell(grid(q.at[0]),grid(q.at[1]),grid(q.at[2]));
    let bin=this.grid.get(id);
    if(!bin)this.grid.set(id,bin=[]);
    bin.push(q);
  }
  private openness(q:Spray) {
    const [x,y,z]=q.at;
    const X=grid(x),Y=grid(y),Z=grid(z);
    let sky=0,around=0;
    for(let i=-1;i<=1;i++)for(let j=-1;j<=1;j++)for(let k=-1;k<=1;k++) {
      const neighbors=this.grid.get(cell(X+i,Y+j,Z+k));
      if(!neighbors)continue;
      for(const other of neighbors) {
        if(q===other)continue;
        const dx=other.at[0]-x,dy=other.at[1]-y,dz=other.at[2]-z;
        const d2=dx*dx+dy*dy+dz*dz;
        if(d2>=cellSize*cellSize)continue;
        // Only the solid angle of foliage matters, not the number of
        // reserved cells. A pendant contains about a quarter as much.
        const r=other.size*(other.pendant?.0687:.136);
        const cover=(1-d2/(cellSize*cellSize))*r*r/(d2+r*r);
        around+=cover;
        if(dy>0)sky+=cover*(.363+.637*dy/Math.sqrt(d2));
      }
    }
    return .182+.818/(1+.209*around+.476*sky);
  }
  finish(b:Press,k:number) {
    for(const q of this.spurs) {
      if(b.lod===2&&!q.outer)continue;
      const ambient=this.openness(q);
      const exposure=sat(q.sun)*ambient;
      impression(b,k,q.at,q.axis,q.phase,new Rng(q.seed),exposure,
        q.size*(b.lod===2?1.052:1),q.pendant);
    }
  }
}

/** A transported local frame, never a billboard. Foliage rolls around
 * the projection of the twig, not a global XY line. Back faces share
 * both the winding-reversed outline and the optical thickness. The four
 * small windows of page 3 are real different pairs of young umbels.
 * Mirroring, shallow saddle curvature and independent illumination
 * break recurrence without changing a single projected petal outline. */
function impression(b:Press,k:number,at:Point,axis:Point,spinAngle:number,rng:Rng,
  exposure:number,size=1,pendant=false) {
  const low=at[1]<2.62;
  const horizontal=Math.sin(spinAngle),drop=Math.cos(spinAngle);
  const nx=horizontal*(low?.813:1.203)+axis[0]*.284;
  const ny=drop*(low?.773:.912)-(low?.153:.327)+.216*axis[1];
  const nz=(low?.928:.781)+.332*axis[2]+.031*at[2]+rng.range(-.199,.239);
  const front=norm(nx,ny,nz);
  const f=spin([0,1,0],front),g=spin(front,f);
  const a=axis[0]*f[0]+axis[1]*f[1]+axis[2]*f[2];
  const d=axis[0]*g[0]+axis[1]*g[1]+axis[2]*g[2];
  const rollAngle=Math.atan2(d,a)+rng.range(-.713,.749)+.29*drop;
  const tangent=move(move([0,0,0],f,Math.cos(rollAngle)),g,Math.sin(rollAngle));
  const up=spin(front,tangent);
  const diameter=(pendant?.149:.298)*size;
  const width=diameter*rng.range(.927,1.083);
  const height=diameter*rng.range(.914,1.076);
  const roll=rng.range(-.059,.071)*width;
  const v:PatchVertex[]=[];
  const paint=rng.pick(blooms[k]);
  const id=pendant?3:rng.int(0,2);
  const value=Math.round(24*sat(exposure))/24;
  const flipX=rng.sign(),flipY=rng.sign();
  const tu=pendant?(rng.chance(.5)?.25:.75):.5;
  const tv=pendant?(rng.chance(.5)?.25:.75):.5;
  const pitch=pendant?.25:.5;
  // Minor differences in height of the two sides of the twig cast a
  // soft shadow across the flower mass, not a single uniform colour.
  const slope=rng.range(-.211,.231),lean=rng.range(-.192,.183);
  for(const [x,y] of sides) {
    const pos=move(move(move(at,tangent,.5*x*width),up,.5*y*height),front,roll*x*y);
    const n=norm(...move(move(front,tangent,.247*x-.046*y),up,.238*y-.059*x));
    const ao=Math.round(8*(.956+slope*x+lean*y))/8;
    v.push({p:pos,n,u:tu+flipX*x*pitch,v:tv+flipY*y*pitch,ao,paint});
  }
  b.coat(paint,Skin.Floret,.014+.054*value,id,.138+.86*value)
    .indexedPatch(v,corners,true);
}

/** Each lateral lifts off the parent, its younger growth narrowing and
 * turning down. End growth hangs below the last flower-bearing shoulder.
 * In every tier placements use the same parametric distance, not the
 * sampling density of the particular tube manufactured for this view. */
function lateral(b:Press,k:number,wood:Emitter,crown:Crown,from:Point,azimuth:number,
  rng:Rng,low:boolean,weight:number,seed:number,pendulous:boolean) {
  const outward=norm(Math.sin(azimuth),0,Math.cos(azimuth));
  const across:Point=[outward[2],0,-outward[0]];
  const reach=low?rng.range(.457,.811):rng.range(.701,1.199)*(pendulous?1.106:1);
  const rise=low?rng.range(.189,.447):rng.range(.433,1.188)*(pendulous?.64:1);
  const amount=low?rng.range(.292,.601):
    pendulous?rise+rng.range(.189,.593):rise*rng.range(.331,1.117);
  const sway=rng.range(-.226,.214);
  const curve=(t:number):Point=>{
    const z=move(move(from,outward,reach*t*(1.23-.23*t)),across,sway*Math.sin(t*2.414));
    z[1]+=rise*t*(1.89-.89*t)-amount*t*t*t;
    if(low) {
      // Open sightline past the flower-bearing extension at the end of
      // the cut bough. The rear-facing twigs form the sleeve behind it.
      if(z[2]>2.329)z[2]=2.329+.109*(z[2]-2.329);
      if(z[1]<1.455)z[1]=1.455+.224*(z[1]-1.455);
    }
    return z;
  };
  if(b.lod!==2) {
    const nodes=b.lod?[0,.357,.709,1]:[0,.273,.518,.774,1];
    let last=from;
    const r0=low?.00561:.00943;
    const radius=(t:number)=>r0*(1-.782*t);
    for(let i=1;i<nodes.length;i++) {
      const next=curve(nodes[i]);
      shoot(wood,last,next,radius(nodes[i-1]),radius(nodes[i]),'twig',
        b.lod?3:5,i===1?roots[k]:warmWood);
      last=next;
    }
  }
  const rotation=rng.range(-1.571,1.684);
  const top=sat((from[1]-2.341)/3.47);
  const exposure=low?.341+.456*weight:.329+.382*weight+.254*top;
  function place(at:Point,x:Point,i:number,light:number,angle:number,young:boolean,outer:boolean) {
    const variant=new Rng(seed+1327*i);
    const shade=light+variant.range(-.211,.243);
    const u=variant.range(-.223,.184);
    const axis=norm(x[0]+u,x[1]+.681*u,x[2]*(low?.561:.791));
    const phase=angle+variant.range(-.764,.771);
    const size=variant.range(.881,1.146)*(low?.978:1.169);
    crown.add({at,axis,phase,sun:shade,size,seed:variant.seed+81373,pendant:young,outer});
  }
  // A line of flowers along the full length, not a terminal pom-pom.
  // The final spur often holds only two little groups on exposed wood.
  const stops=[.978,.861,.714,.523,.335,.139];
  for(let i=0;i<stops.length;i++) {
    const t=stops[i]+rng.range(-.041,.019);
    const p=curve(t),tangent=heading(curve(t-.044),curve(t+.031));
    const angle=rotation+i*2.399963;
    const pin=move(p,across,.014*Math.sin(angle));
    pin[1]+=.014*Math.cos(angle);
    const young=i===0&&(pendulous||rng.chance(.484))||i===5&&rng.chance(.341);
    place(pin,tangent,i,exposure+.216*t,angle,young,i!==1&&i!==4);
  }
  // A new growing point bends under its own load. The smaller daughter
  // buds sit at the tip, with a separate spray midway down the fork.
  for(let j=0;j<3;j++) {
    const sign=j===1?-1:1;
    const t=.764-.262*j+rng.range(-.06,.059);
    const start=curve(t);
    const side=rng.range(.147,.331)*(low?.819:1);
    const length=rng.range(.132,.317)*(low?.818:1);
    const end=move(move(start,across,side*sign),outward,length);
    end[1]+=rng.range(-.276,.297)*(low?.716:1)-(pendulous?.114:0);
    if(low) {end[2]=Math.min(end[2],2.358);end[1]=Math.max(end[1],1.421);}
    const elbow=tween(start,end,.576);
    elbow[1]+=.062+rng.next()*.063;
    if(!b.lod) {
      shoot(wood,start,elbow,.00447,.00296,'twig',3,warmWood);
      shoot(wood,elbow,end,.00296,.00163,'twig',3,warmWood);
    }
    const offset=rotation+2.4*j+.731;
    const early=j===0?rng.chance(.63):rng.chance(.168);
    place(end,heading(elbow,end),6+j*2,exposure+.171,offset,early,true);
    if(!low)place(elbow,heading(start,elbow),7+j*2,exposure+.047,offset+1.423,false,j===1);
  }
}

/** Clothes the actual branch between successive laterals. One rank of
 * flowering spurs follows the upper side of the wood and alternates to
 * either side, with dark intervals at old, non-fruiting branch junctions.
 * Attach to the interpolated bark radius rather than to a centreline. */
function sleeve(b:Press,k:number,wood:Emitter,crown:Crown,path:Stem,seed:number,low:boolean) {
  const end=path.length-1,n=low?10:13;
  const start=low?.217:.146;
  const rng=new Rng(seed).fork('old wood and tight spurs');
  for(let j=0;j<n;j++) {
    const t=start+(1-start)*(j+rng.range(.087,.937))/n;
    const u=t*end,i=Math.min(end-1,Math.floor(u));
    const here=mix(path[i],path[i+1],u-i);
    const axis=heading(p(path[i]),p(path[i+1]));
    const side=spin(axis,Math.abs(axis[1])<.958?[0,1,0]:[1,0,0]);
    const up=spin(side,axis);
    const roll=(j%2?-1:1)*rng.range(.42,1.815);
    const away=norm(...move(move([0,0,0],side,Math.sin(roll)),up,Math.cos(roll)));
    const heel=move(p(here),away,here[3]*.817);
    const at=move(heel,away,rng.range(.041,.089));
    if(!b.lod)shoot(wood,heel,at,.00361,.00183,'twig',4,roots[k]);
    const pendant=j%4===2||t<.351;
    const sun=rng.range(.482,.879)+.147*t;
    const size=rng.range(.939,1.112);
    crown.add({at,axis,phase:roll,sun,size,seed:seed+339979+j*3583,pendant,outer:j%3!==1});
  }
}

function cloud(b:Press,path:Stem,k:number,seed:number,low:boolean,crown:Crown) {
  const end=path.length-1,n=low?12:18;
  const wood=modelling(b);
  const leader=path[end];
  const bearing=Math.atan2(leader[0],leader[2]);
  sleeve(b,k,wood,crown,path,seed,low);
  for(let j=0;j<n;j++) {
    const rng=new Rng(seed+1291*j);
    const weight=1-j/(n-1);
    const t=end*(1-(low?.731:.843)*(1-weight)**1.077);
    const a=Math.min(end-1,Math.floor(t));
    const from=p(mix(path[a],path[a+1],t-a));
    const fan=((j%5)-2)*.818+rng.range(-.324,.351);
    const angle=bearing+fan+.391*Math.sin(j*.746+k*2.96);
    const pendulous=!low&&weight>.291&&(j%4===0||j===2);
    lateral(b,k,wood,crown,from,angle,rng,low,weight,seed+101177*j,pendulous);
  }
  if(!low&&!b.lod&&leader[1]<4.121&&leader[2]>1.781) {
    // Free-hanging extremities have real pedicels. At a distance the
    // underlying impressions remain, so there is no isolated pop-in.
    const pin=p(leader);
    const face=norm(.48*Math.sin(bearing),-.436,.447+.323*Math.cos(bearing));
    const toe=move(pin,face,.101);
    shoot(wood,pin,toe,.0039,.00207);
    umbel(wood,toe,face,5,new Rng(seed+89137),['open','open','bud','open','cup']);
  }
}

/** A reach-height shoot on the end of the breakable branch. Three
 * adjoining spurs hang at slightly different depths, opening away from
 * the wood. The lower bud is only a few millimetres across. No sprite
 * ever substitutes for these flowers in the near tier. */
function terminal(b:Press,stem:Stem,k:number) {
  const start=p(stem.at(-1)!);
  const sign=k===1?-1:1;
  const crook=move(start,[.036*sign,-.052,.151]);
  const tip=move(start,[-.024*sign,-.129,.264]);
  const second=move(tip,[.034*sign,.035,-.016]);
  const third=move(tip,[-.037*sign,-.036,-.009]);
  const shoulder=move(start,[.049*sign,.001,.103]);
  const left=move(start,[-.066*sign,-.063,.144]);
  if(b.lod) {
    const x=heading(crook,tip);
    impression(b,k,tween(crook,tip,.81),x,.923,new Rng(8181+k),.781,1.074,true);
    return;
  }
  const wood=modelling(b);
  // Sweep the thin daughter spurs continuously through the joints.
  // Bent tips in the near field must not look like cut drinking straws.
  bark(b,[[...start,.00687],[...crook,.00481],[...tip,.00197]],713,roots[k],3);
  const spur=(root:Point,to:Point,r:number,seed:number,sense:number)=>{
    const bend=move(tween(root,to,.483),[.0041*sense,.0049,.0031*sense]);
    bark(b,[[...root,r],[...bend,r*.659],[...to,r*.432]],seed,warmWood,3);
  };
  spur(tween(crook,tip,.45),second,.00257,1297,1);
  spur(tween(crook,tip,.76),third,.00206,7073,-1);
  spur(tween(start,crook,.45),shoulder,.00317,2221,1);
  spur(tween(start,crook,.86),left,.00289,1913,-1);
  umbel(wood,tip,norm(-.089,-.195,1),5,new Rng(3691+94*k),['open','open','bud','open','open']);
  umbel(wood,second,norm(.423,.254,1),5,new Rng(3919+17*k),['open','cup','bud','cup','bud']);
  umbel(wood,third,norm(-.277,-.481,1),5,new Rng(4127+31*k),['open','bud','bud','open','cup']);
  umbel(wood,shoulder,norm(.213,.184,1),6,new Rng(9023+29*k),['open','cup','open','open','bud','open']);
  umbel(wood,left,norm(-.641,-.266,1),5,new Rng(4003+97*k),['open','open','cup','open','open']);
}

// The fallen petal lies on a single, nearly flat surface. Its exposed
// silhouette follows these exact Bezier samples of the full petal.
// Keep high-curvature shoulders and all five samples around the notch;
// spend the triangles saved on the live flower's calyx and stem.
const dryRim=[0,2,4,6,7,9,11,13,15,16,17,19,20,21,22,23,25,26,27,29,31,33,35,37,39,41]
  .map(i=>petalRim[i]);

/** A settled single petal uses the identical contour and sinus as its
 * attached counterpart. The lamina bows away from the wet surface by
 * less than a millimetre. Its actual underside rests on the receiving
 * surface, not on a horizontal translucent puddle above the pavement. */
export function fallenPetal(b:Press,x:number,y:number,z:number,length:number,col:number,rng:Rng) {
  const l=length*rng.range(.919,1.037),w=l*rng.range(.771,.979);
  const a=rng.next()*turn,c=Math.cos(a),s=Math.sin(a);
  const lift=rng.range(.00028,.00146);
  const vertices:PatchVertex[]=[],faces:number[]=[];
  const point=(u:number,v:number)=>{
    const U=u*w,V=(v-.5)*l;
    const h=lift*(.113+2.447*u*u+.473*v*v);
    vertices.push({p:[x+U*c+V*s,y+h,z+U*s-V*c],n:norm(-u*.27,1,v*.139),
      u:u+.5,v,paint:v<.174?0xe692ab:col,ao:v<.174?.798:1});
  };
  point(0,.521);
  for(const [u,v] of dryRim)point(u,v);
  for(let i=0;i<dryRim.length;i++)faces.push(0,i+1,(i+1)%dryRim.length+1);
  b.coat(col,Skin.Petal,.087,0).indexedPatch(vertices,faces);
}
function planter(b:Press,k:number) {
  const n=b.lod===2?34:80;
  // Raised weatherstrip, pedestal, flared fired shell, captured copper
  // scroll, reveal, bevelled top, gutter slits and a protected uplight.
  b.coat(black,Skin.Rubber).drum(0,.039,0,1.119,.078,n,.009);
  b.coat(iron,Skin.Rust).lathe(0,0,0,[[.977,.04],[1.123,.067],[1.165,.12],[1.165,.157],
    [1.104,.173],[1.11,.215],[1.044,.256]],n);
  b.coat(ceramic[k],Skin.Ceramic).lathe(0,0,0,[[1.063,.163],[1.139,.204],[1.146,.281],[1.201,.39],
    [1.211,.419],[1.189,.477],[1.169,.541],[1.086,.571],[1.021,.526],[.963,.407]],n);
  b.coat(copper,Skin.Rust).ring(0,.194,0,1.078,1.147,.037,n);
  b.coat(coal).ring(0,.422,0,1.178,1.226,.043,n);
  b.light(0xff845f,1.49).ring(0,.423,0,1.217,1.231,.021,n);
  b.coat(steel).ring(0,.478,0,1.094,1.256,.097,n);
  b.coat(ceramic[k],Skin.Ceramic).lathe(0,0,0,[[1.174,.491],[1.251,.518],[1.273,.557],
    [1.264,.578],[1.237,.597],[1.077,.597],[1.05,.573],[1.05,.497]],n);
  b.coat(copper,Skin.Panel).ring(0,.598,0,1.187,1.211,.006,n);
  b.coat(black,Skin.Rubber).ring(0,.528,0,1.012,1.069,.063,n);
  b.light(0xff8ca3,2.741).ring(0,.553,0,1.012,1.049,.023,n);
  b.coat(0x36201f,Skin.Bark).drum(0,.478,0,1.024,.119,n);
  if(b.lod===2)return;
  for(let j=0;j<18;j++)b.local(0,0,0,j*turn/18,()=>{
    b.coat(iron,Skin.Rust).box(.003,.263,1.137,.058,.363,.071,.013);
    b.coat(copper).box(.003,.419,1.221,.051,.106,.036,.009);
    b.coat(oxide,Skin.Rust).box(.003,.562,1.161,.071,.076,.217,.009);
    if(b.lod)return;
    bolt(b,0,.606,1.154,.021,true);
    b.coat(coal).box(.202,.229,1.134,.166,.069,.023,.007);
    for(let i=-2;i<=2;i++)b.coat(zinc).box(.203+i*.027,.229,1.153,.011,.074,.023);
    if(j%3===0) {
      b.coat(coal).box(-.184,.299,1.161,.258,.162,.049,.014);
      b.coat(wax,Skin.Decal,.04,j%2?Print.Grid:Print.Serial).panel(-.178,.307,1.187,.229,.116);
    }
  });
  const rng=new Rng(991+k);
  for(let j=0;j<13;j++) {
    const phi=j*turn/13+Math.sin(j)*.123,s=Math.sin(phi),c=Math.cos(phi);
    const a:Knot=[.164*s,.699,.164*c,.122],z=rng.range(.76,1.016);
    const path:Stem=[a,[.401*s,.606,.402*c,rng.range(.061,.113)],
      [.636*s+.073*c,.554,.634*c-.083*s,.069],[z*s,.531,z*c,.022]];
    bark(b,path,200+j,roots[k],2);
  }
  if(b.lod)return;
  for(let j=0;j<121;j++) {
    const a=rng.next()*turn,d=Math.sqrt(rng.next())*.699+.309;
    const x=d*Math.sin(a),z=d*Math.cos(a),r=rng.range(.021,.067);
    b.coat(rng.pick([0x312523,0x464031,0x59443b,0x413633]),Skin.Bark);
    b.lathe(x,.528,z,[[r*.88,0],[r,r*.127],[r*.681,r*.507],[0,r*.623]],7);
    if(j%4===0)fallenPetal(b,x,.544+r*.513,z,.018,rng.pick(blooms[k]),rng);
  }
  for(let j=0;j<86;j++) {
    const a=rng.next()*turn,d=rng.range(1.086,1.225);
    fallenPetal(b,d*Math.sin(a),.601+rng.range(.0001,.0013),d*Math.cos(a),rng.range(.014,.021),rng.pick(blooms[k]),rng);
  }
  // Keep the swept petals inside the street and clear of the gutter
  // drop. Cut into six individual windrows instead of a radial halo.
  for(let j=0;j<6;j++) {
    const a=rng.range(-1.91,1.97),d=rng.range(1.43,2.58);
    for(let i=0;i<42;i++) {
      const x=d*Math.sin(a)+rng.gaussian(.02,.237),z=d*Math.cos(a)+rng.gaussian(.077,.431);
      if(x*x+z*z<1.676||z< -1.271)continue;
      fallenPetal(b,x,rng.range(.003,.0053),z,rng.range(.014,.022),rng.pick(blooms[k]),rng);
    }
  }
}

export function cherry(b:Press,k:number) {
  planter(b,k);
  const {root,arms}=limbs(k);
  const crown=new Crown();
  bark(b,root,177+k,roots[k]);
  cloud(b,root.slice(11),k,236281+k,false,crown);
  for(let i=0;i<arms.length;i++) {
    const stem=arms[i];
    bark(b,stem,123+i*39,roots[k],1);
    cloud(b,stem,k,819711+i*4210+16742*k,false,crown);
  }
  crown.finish(b,k);
}
export function cherryBough(b:Press,k:number) {
  const {low}=limbs(k);
  const crown=new Crown();
  bark(b,low,127+k,roots[k],1);
  cloud(b,low,k,3251+119*k,true,crown);
  crown.finish(b,k);
  terminal(b,low,k);
}
export function sawnBough(b:Press,k:number) {
  const {low}=limbs(k);
  const stub=mix(low[0],low[1],.706);stub[3]=.102;
  bark(b,[[...p(low[0]),.139],stub],997,roots[k],1,true);
  const rng=new Rng(8907+k);
  for(let i=0;i<8;i++) {
    const a=i*turn/8;
    const x=stub[0]+Math.sin(a)*.081,y=stub[1]+Math.cos(a)*.074,z=stub[2]-.021*Math.cos(a);
    b.coat(i%2?innerWood:dryWood,Skin.Bark,.039);
    b.tri([x-.009,y,z],[x+.012,y+.008,z],[x-.011,y+.021,z+rng.range(.033,.079)]);
  }
}
