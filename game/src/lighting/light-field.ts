/**
 * Isotropic radiance available to a drop of water, in street coordinates.
 *
 * There are thousands of independent pieces of bent tube, letters, lamps,
 * LED signs and fluorescent strips in the district. An artist shouldn't have
 * to remember to place a fog light alongside each one. We meter the actual
 * near masters once, in linear space, and add the discrete photometric
 * sources. There is no per-frame walk through those triangles or even
 * through those lights.
 *
 * Unoccupied space is free. An indirection texel points to a 10³ region of
 * the atlas with a one-voxel apron on every side. Both sides of a boundary
 * are calculated at the SAME world positions for unbroken trilinear filtering.
 * A fracture queues only the bricks touched by the broken object's light.
 */
import type * as T from 'three/webgpu';
import { Skin } from '../world/fabricator';
import { tint,type District,type Placement,type Solid } from '../world/blueprint';
import { RadianceWriter,type PageBacking } from '../perf/radiance';

export const pitch=1.1,interior=10,side=interior+2,span=pitch*interior;
const stride=side*side*side,apron=pitch*.5;
const saturate=(x:number)=>Math.min(1,Math.max(0,x));
const peak=(r:number,g:number,b:number)=>Math.max(r,g,b);
const clamp=(x:number,a:number,b:number)=>Math.min(b,Math.max(a,x));
type Div={x:number;y:number;z:number;r:number;g:number;b:number;w:number};
type Light={x:number;y:number;z:number;r:number;g:number;b:number;range:number;size:number;owner:number;test:Solid[]};
type Chunk={
  x:number;y:number;z:number;offset:number;sources:Light[];
  circuit?:number[];backing?:PageBacking;dirty?:boolean;
};
type Bounds={x:number;y:number;z:number;nx:number;ny:number;nz:number};
export type VolumePixels={
  width:number;height:number;depth:number;data:Uint8Array;
};
const pixels=(w:number,h:number,d:number):VolumePixels=>
  ({width:w,height:h,depth:d,data:new Uint8Array(w*h*d*4)});

/** Make one light cloud per master, not per instance. Use actual triangle
 * area so doubling the radial segments of a tube cannot double its energy.
 * Large sign faces get equal-area elemental quadrature; tiny arc segments
 * usually fall in the same spatial bin as the rest of their letter. */
function cards(g:T.BufferGeometry) {
  const loads=new Map<number,Div>();
  const position=g.getAttribute('position')?.array,style=g.getAttribute('alloy')?.array;
  const color=g.getAttribute('pigment')?.array,ii=g.index?.array;
  if (!ii||!position||!style||!color) return [];
  function put(x:number,y:number,z:number,r:number,g:number,b:number,w:number) {
    const key=(Math.round(x*.548)*2048+Math.round(y*.548))*2048+Math.round(z*.548);
    let a=loads.get(key);
    if (!a) {
      a={x:0,y:0,z:0,r:0,g:0,b:0,w:0};
      loads.set(key,a);
    }
    const k=peak(r,g,b)*w;
    a.r+=r*w;a.g+=g*w;a.b+=b*w;
    a.x+=x*k;a.y+=y*k;a.z+=z*k;a.w+=k;
  }
  for(let i=0;i<ii.length;i+=3) {
    const root=ii[i],kind=style[root*4],watts=style[root*4+1];
    if(watts<.055) continue;
    const led=kind===Skin.Matrix||kind===Skin.Typeface;
    const screen=kind===Skin.Television||kind===Skin.Display||kind===Skin.Blade;
    if(!(kind===Skin.Tube||kind===Skin.Track||led||screen)) continue;
    const a=3*root,c=3*ii[i+1],e=3*ii[i+2];
    const x=position[a],y=position[a+1],z=position[a+2];
    const u=position[c]-x,v=position[c+1]-y,w=position[c+2]-z;
    const l=position[e]-x,m=position[e+1]-y,n=position[e+2]-z;
    const area=Math.sqrt((v*n-w*m)**2+(w*l-u*n)**2+(u*m-v*l)**2)*.5;
    const power=area*watts*(led?.329:screen?.189:kind===Skin.Track?.136:.908);
    if(power<1e-6) continue;
    const r=color[a],gr=color[a+1],b=color[a+2];
    const cuts=area<.11?1:Math.min(14,Math.ceil(Math.sqrt(Math.max(u*u+v*v+w*w,l*l+m*m+n*n))*.66));
    if(cuts===1) {
      put(x+(u+l)/3,y+(v+m)/3,z+(w+n)/3,r,gr,b,power);
      continue;
    }
    for(let j=0;j<cuts;j++) for(let k=0;k<cuts;k++) {
      const flip=j+k>=cuts;
      const h=(flip?cuts-j-1/3:j+1/3)/cuts;
      const t=(flip?cuts-k-1/3:k+1/3)/cuts;
      put(x+u*h+l*t,y+v*h+m*t,z+w*h+n*t,r,gr,b,power/(cuts*cuts));
    }
  }
  const result:Div[]=[];
  for(const a of loads.values()) {
    if(a.w<.0094) continue;
    a.x/=a.w;a.y/=a.w;a.z/=a.w;
    const k=(.434*Math.min(3.18,Math.sqrt(a.w))+.069)/a.w;
    a.r*=k;a.g*=k;a.b*=k;
    result.push(a);
  }
  return result;
}

/** Material-independent line/solid test. Sources mounted flush with a
 * housing must still light its FRONT. Ignore the housing containing the
 * source, not an entire tower, corridor or group of neighbouring buildings.
 * Clip in object space to keep the thin walls on angled stations opaque. */
export function blocked(x:number,y:number,z:number,dx:number,dy:number,dz:number,o:Pick<Solid,'origin'|'size'|'c'|'s'>) {
  const ox=x-o.origin.x,oy=y-o.origin.y,oz=z-o.origin.z;
  const hx=.5*o.size.x,hy=.5*o.size.y,hz=.5*o.size.z;
  let far=1.00001,near=.00001;
  if(Math.abs(dy)<1e-7) {
    if(oy<-hy||oy>hy) return false;
  } else {
    const u=(-hy-oy)/dy,v=(hy-oy)/dy;
    far=Math.min(far,Math.max(u,v)); near=Math.max(near,Math.min(u,v));
    if (near>=far) return false;
  }
  let start=ox*o.c-oz*o.s,dir=dx*o.c-dz*o.s;
  if(Math.abs(dir)<1e-7) { if(Math.abs(start)>hx) return false; }
  else {
    const u=(-hx-start)/dir,v=(hx-start)/dir;
    far=Math.min(far,Math.max(u,v)); near=Math.max(near,Math.min(u,v));
    if(near>=far) return false;
  }
  start=ox*o.s+oz*o.c;dir=dx*o.s+dz*o.c;
  if(Math.abs(dir)<1e-7) return Math.abs(start)<=hz;
  const u=(-hz-start)/dir,v=(hz-start)/dir;
  return Math.max(near,Math.min(u,v))<Math.min(far,Math.max(u,v));
}

function blockers(city:District) {
  const bins=new Map<number,Solid[]>();
  // All blockers whose AABB overlaps any source's maximum influence
  // radius in this 12 m bucket. The final test is an exact OBB slab clip.
  for(const o of city.solids) {
    if(o.geometry || o.feature==='ward'||o.surface.kind==='rail'||o.surface.kind==='pipe'||o.surface.kind==='grate'||
      o.surface.kind==='breakable'||o.surface.kind==='sign') continue;
    const {x,y,z}=o.size;
    if(Math.max(x*y,x*z,y*z)<2.49) continue;
    const dx=(Math.abs(o.c*x)+Math.abs(o.s*z))/2+12.8;
    const dz=(Math.abs(o.s*x)+Math.abs(o.c*z))/2+12.8;
    const a=Math.floor((o.origin.x-dx)/12),b=Math.floor((o.origin.x+dx)/12);
    const c=Math.floor((o.origin.z-dz)/12),d=Math.floor((o.origin.z+dz)/12);
    for(let j=c;j<=d;j++) for(let i=a;i<=b;i++) {
      const key=j*4096+i;
      let cell=bins.get(key);
      if(!cell) {cell=[];bins.set(key,cell);}
      cell.push(o);
    }
  }
  return (src:Light)=>{
    const cand=bins.get(Math.floor(src.z/12)*4096+Math.floor(src.x/12));
    if(!cand) return;
    for(const o of cand) {
      const y=Math.abs(src.y-o.origin.y)-o.size.y*.5;
      if(y>src.range) continue;
      const a=src.x-o.origin.x,b=src.z-o.origin.z;
      const x=Math.abs(o.c*a-o.s*b)-o.size.x*.5;
      const z=Math.abs(o.s*a+o.c*b)-o.size.z*.5;
      if(x<=.008&&y<=.008&&z<=.008) continue;
      if(Math.max(0,x)**2+Math.max(0,y)**2+Math.max(0,z)**2>src.range*src.range) continue;
      src.test.push(o);
    }
  };
}

const base=(x:number)=>Math.floor((x-21)/span)*span;
const size=(x:number,r:number)=>Math.ceil((x+21-r)/span);
function box(city:District):Bounds {
  const a=city.boundsMin,b=city.boundsMax,x=base(a.x),y=base(a.y),z=base(a.z);
  return {x,y,z,nx:size(b.x,x),ny:size(b.y,y),nz:size(b.z,z)};
}
const pack=(v:number)=>Math.min(255,Math.round(Math.sqrt(v*.216)*255));
function encode(buf:Float32Array,data:Uint8Array) {
  for(let i=0,j=0;i<buf.length;i+=3,j+=4) {
    data[j]=pack(buf[i]);data[j+1]=pack(buf[i+1]);data[j+2]=pack(buf[i+2]);data[j+3]=255;
  }
}
// Cap complete per-state tables. High-density or budget-overflow pages use
// the original ordered arithmetic on pre-tested rays, never stale pixels.
const tableBudget=32*1024*1024;

export class PracticalField {
  private readonly bounds:Bounds;
  private readonly list:Light[]=[];
  private readonly chunks=new Map<number,Chunk>();
  private readonly mutable=new Map<number,{broken:boolean;chunks:Set<Chunk>}>();
  private readonly changed:Chunk[]=[];
  readonly index:VolumePixels;
  public atlas!:VolumePixels;
  private readonly scratch=new Float32Array(stride*3);
  private readonly tile=pixels(side,side,side);
  private readonly upload:VolumePixels={...this.tile};
  private tableBytes=0;
  private replayBytes=0;
  private compiledPages=0;
  private orderedPages=0;
  private cards=0;
  private cells=0;
  constructor(private readonly city:District) {
    const b=this.bounds=box(city);
    this.index=pixels(b.nx,b.ny,b.nz);
    for(const light of city.lamps) {
      const {strength,position:p}=light,c=tint(light.tint);
      const w=Math.min(2.61,.0162*strength+.143);
      this.seed(p.x,p.y,p.z,c.x*w,c.y*w,c.z*w,
        Math.min(12.63,light.range*.733),clamp(.812+strength*.0067,.99,2.78),light.ownerId||0);
    }
  }
  private seed(x:number,y:number,z:number,r:number,g:number,b:number,range:number,size:number,owner:number) {
    this.list.push({x,y,z,r,g,b,range,size,owner,test:[]});
  }
  capture(g:T.BufferGeometry,placements?:Placement[]) {
    const cloud=cards(g);
    for(const a of cloud) {
      const radius=clamp(1.643+1.633*Math.sqrt(a.w),2.076,5.61);
      const width=clamp(.663+.233*Math.sqrt(a.w),.68,1.529);
      if(!placements) {
        this.seed(a.x,a.y,a.z,a.r,a.g,a.b,radius,width,0);
        this.cards++;
        continue;
      }
      for(const p of placements) {
        const x=p.origin.x+p.c*a.x+p.s*a.z,y=p.origin.y+a.y,z=p.origin.z+p.c*a.z-p.s*a.x;
        this.seed(x,y,z,a.r,a.g,a.b,radius,width,p.ownerId);this.cards++;
      }
    }
  }
  private add(l:Light) {
    const b=this.bounds,halo=l.range+apron;
    const x0=Math.max(0,Math.floor((l.x-b.x-halo)/span)),x1=Math.min(b.nx-1,Math.floor((l.x-b.x+halo)/span));
    const y0=Math.max(0,Math.floor((l.y-b.y-halo)/span)),y1=Math.min(b.ny-1,Math.floor((l.y-b.y+halo)/span));
    const z0=Math.max(0,Math.floor((l.z-b.z-halo)/span)),z1=Math.min(b.nz-1,Math.floor((l.z-b.z+halo)/span));
    if(x0>x1||y0>y1||z0>z1) return;
    const changed:number[]=[];
    if(l.owner&&(this.city.breakableProps.has(l.owner)||this.city.signals.has(l.owner))) changed.push(l.owner);
    for(const b of l.test) if(b.movingLeaf&&!changed.includes(b.id)) changed.push(b.id);
    for(const id of changed) if(!this.mutable.has(id))
      this.mutable.set(id,{broken:this.city.unpowered(id),chunks:new Set()});
    for(let z=z0;z<=z1;z++) for(let y=y0;y<=y1;y++) for(let x=x0;x<=x1;x++) {
      const key=(z*b.ny+y)*b.nx+x;
      let chunk=this.chunks.get(key);
      if(!chunk) {
        const offset=this.chunks.size;
        chunk={x:b.x+x*span,y:b.y+y*span,z:b.z+z*span,offset,sources:[]};
        this.chunks.set(key,chunk);
      }
      chunk.sources.push(l);
      for(const id of changed) this.mutable.get(id)!.chunks.add(chunk);
    }
  }
  bake() {
    const occluders=blockers(this.city);
    for(const l of this.list) {
      occluders(l);
      this.add(l);
    }
    // Reverse the ownership relation once, preserving the original dirty
    // ordering on a multi-owner frame. Both emitter and leaf affect a page.
    // Never assume red and clear are complementary, even on a broken gate.
    for(const [id,entry] of this.mutable)
      for(const c of entry.chunks) (c.circuit??=[]).push(id);
    const writer=new RadianceWriter(this.scratch.length);
    this.cells=Math.ceil(Math.cbrt(this.chunks.size+1));
    if(this.cells>127) throw new Error('District exceeds the volumetric address range');
    const extent=this.cells*side;
    const layers=Math.ceil((this.chunks.size+1)/(this.cells*this.cells));
    this.atlas=pixels(extent,extent,layers*side);
    const n=this.cells,table=this.index.data,rgba=this.atlas.data;
    for(const [i,c] of this.chunks) {
      const a=c.offset%n,b=Math.floor(c.offset/n)%n,d=Math.floor(c.offset/(n*n));
      table[4*i]=a;table[4*i+1]=b;table[4*i+2]=d;table[4*i+3]=255;
      const result=this.light(c,c.circuit?writer:undefined);
      // Every future state is backed above; do not retain the full cloud
      // and the original scene's neighboring occluder arrays for these.
      if (c.backing) c.sources.length=0;
      for(let z=0;z<side;z++) for(let y=0;y<side;y++) {
        const addr=4*((d*side+z)*extent*extent+(b*side+y)*extent+a*side);
        const row=4*(z*side+y)*side;
        rgba.set(result.subarray(row,row+side*4),addr);
      }
    }
    // Only fracture-neighbour bricks can ever change again.
    this.list.length=0;
    this.chunks.clear();
    return this;
  }
  private light(c:Chunk,writer?:RadianceWriter) {
    const buf=this.scratch;
    buf.fill(0);
    if (writer) writer.begin(c.circuit!);
    for(const l of c.sources) {
      const condition=writer?writer.source(l.owner,this.city):l.owner&&this.city.unpowered(l.owner)?-1:0;
      if(condition<0) continue;
      const x0=c.x-apron-l.x,y0=c.y-apron-l.y,z0=c.z-apron-l.z;
      const radius=l.range,r2=radius*radius,w2=l.size*l.size;
      const xa=Math.max(0,Math.ceil((-radius-x0)/pitch)),xb=Math.min(side-1,Math.floor((radius-x0)/pitch));
      const ya=Math.max(0,Math.ceil((-radius-y0)/pitch)),yb=Math.min(side-1,Math.floor((radius-y0)/pitch));
      const za=Math.max(0,Math.ceil((-radius-z0)/pitch)),zb=Math.min(side-1,Math.floor((radius-z0)/pitch));
      for(let k=za;k<=zb;k++) {
        const z=z0+k*pitch;
        for(let j=ya;j<=yb;j++) {
          const y=y0+j*pitch,yz=y*y+z*z;
          if(yz>r2) continue;
          row:for(let i=xa;i<=xb;i++) {
            const x=x0+i*pitch,d=x*x+yz;
            if(d>=r2) continue;
            let visible=condition;
            for(let m=0;m<l.test.length;m++) {
              const wall=l.test[m];
              if(!blocked(l.x,l.y,l.z,x,y,z,wall)) continue;
              if(!wall.movingLeaf) continue row;
              // The physical leaf is at the closed datum during bake. An
              // open actuator unpowers it before the first lift tick. A
              // ray crossing multiple leaves must wait for ALL to release.
              if(writer) visible=writer.through(visible,wall.id);
              else if(!this.city.unpowered(wall.id)) continue row;
            }
            const f=1-d/r2,p=f*f*w2/(w2+d);
            const n=3*((k*side+j)*side+i);
            if(writer) writer.contribute(visible,n,l.r*p,l.g*p,l.b*p);
            else {
              buf[n]+=l.r*p;buf[n+1]+=l.g*p;buf[n+2]+=l.b*p;
            }
          }
        }
      }
    }
    if(writer) {
      const data=c.backing=writer.finish(buf,encode,tableBudget-this.tableBytes);
      if(data.compiled) {this.compiledPages++;this.tableBytes+=data.bytes;}
      else {this.orderedPages++;this.replayBytes+=data.bytes;}
      return data.render(this.city,buf,this.tile.data,encode);
    }
    encode(buf,this.tile.data);
    return this.tile.data;
  }
  update(visit:(p:VolumePixels,x:number,y:number,z:number)=>void) {
    const changes=this.changed;
    for(const [owner,state] of this.mutable) {
      const next=this.city.unpowered(owner);
      if(state.broken===next) continue;
      state.broken=next;
      for(const c of state.chunks) if(!c.dirty) {
        c.dirty=true;
        changes.push(c);
      }
    }
    const n=this.cells,count=changes.length;
    if(!count) return 0;
    try {
      for(let i=0;i<count;i++) {
        const c=changes[i];
        const x=c.offset%n,y=Math.floor(c.offset/n)%n,z=Math.floor(c.offset/(n*n));
        this.upload.data=c.backing!.render(this.city,this.scratch,this.tile.data,encode);
        visit(this.upload,x*side,y*side,z*side);
      }
    } finally {
      for(let i=0;i<count;i++) changes[i].dirty=false;
      changes.length=0;
      this.upload.data=this.tile.data;
    }
    return count;
  }
  releasePixels() {
    this.atlas.data=new Uint8Array();
    this.index.data=new Uint8Array();
  }
  get origin(){return this.bounds;}
  stats() {
    const {width,height,depth}=this.atlas;
    return {meteredAreaLights:this.cards,beacons:this.city.lamps.length,dynamic:this.mutable.size,
      compiledPages:this.compiledPages,orderedPages:this.orderedPages,
      circuitTableBytes:this.tableBytes,circuitReplayBytes:this.replayBytes,
      fieldMiB:+(width*height*depth/262144).toFixed(2),voxelMetres:pitch};
  }
}

// A continuous XZ lookup around the route, not an abrupt switch at a
// checkpoint. The vertical datum follows each ramp and trough; bridges
// have a clear top but a thick bank under the deck.
const atmosphere=[
  // differential extinction / metre, copper wash, turquoise wash
  [.036,.081,.339],[.043,.426,.038],[.052,.233,.474],[.042,.139,.251],
  [.023,.042,.318],[.048,.314,.247],[.055,.041,.346],[.048,.438,.034],
  [.059,.128,.842],[.022,.188,.349],[.031,.483,.071],[.046,.543,.172],
];
/** Air is drawn into the last machine along the arcing line on the
 * floor. Ventilation is strongest in the central return and gives way
 * to unmodified steam over both banks. This is a world-space scalar,
 * precomputed once per cell, not a view-dependent fog override.
 *
 * Runout is on the far side of the machine, inlet beyond the shutter.
 * Neither checkpoint, camera cut nor mirror image should ever switch
 * between two atmospheres.
 */
export function dynamoDraft(side:number,station:number) {
  const smooth=(x:number)=>{const u=saturate(x);return u*u*(3-2*u);};
  const intake=smooth((station+.5)/8.7);
  const exhaust=1-smooth((station-43.7)/17.8);
  const halfWidth=6.669+smooth((station-2)/36)*6.711;
  const pocket=1-smooth((Math.abs(side)-halfWidth)/13.846);
  return intake*exhaust*pocket;
}
export function climate(city:District) {
  const b=box(city);
  const wx=b.nx*span,wz=b.nz*span;
  const out=pixels(Math.ceil(wx/2.5),Math.ceil(wz/2.5),1);
  const field=new Float32Array(out.width*out.height*5);
  // Weighted projected distance to every nearby section centre line.
  for (const q of city.sections) {
    const [extinct,warm,cool]=atmosphere[q.district];
    const radius=56+q.width*.5;
    const x0=Math.max(0,Math.floor((Math.min(q.origin.x,q.end.x)-radius-b.x)*out.width/wx));
    const x1=Math.min(out.width-1,Math.ceil((Math.max(q.origin.x,q.end.x)+radius-b.x)*out.width/wx));
    const z0=Math.max(0,Math.floor((Math.min(q.origin.z,q.end.z)-radius-b.z)*out.height/wz));
    const z1=Math.min(out.height-1,Math.ceil((Math.max(q.origin.z,q.end.z)+radius-b.z)*out.height/wz));
    const canyon=q.type==='wall'||q.type==='grapple'||q.type==='surf';
    const under=q.type==='slide'||q.type==='corridor';
    const hoist=q.id>=3&&q.id<=5;
    const d=hoist?.061:extinct*(under?1.28:canyon?1.136:1);
    for(let j=z0;j<=z1;j++) {
      const z=b.z+(j+.5)*wz/out.height-q.origin.z;
      for(let i=x0;i<=x1;i++) {
        const x=b.x+(i+.5)*wx/out.width-q.origin.x;
        const along=clamp(-q.s*x-q.c*z,0,q.length);
        const r2=(x+q.s*along)**2+(z+q.c*along)**2;
        if(r2>=radius*radius) continue;
        const w=((1-r2/(radius*radius))/(1+.0174*r2))**2;
        const n=5*(j*out.width+i);
        field[n]+=w*(q.origin.y+q.rise*along/q.length);
        field[n+1]+=w*d;field[n+2]+=w*(hoist?.016:warm);
        field[n+3]+=w*(hoist?.923:cool);
        field[n+4]+=w;
      }
    }
  }
  for(let n=0,p=0;n<field.length;n+=5,p+=4) {
    const w=.0000047,scale=1/(field[n+4]+w);
    out.data[p]=Math.round(255*saturate(((field[n]-20*w)*scale+90)/120));
    out.data[p+1]=Math.round(255*saturate((field[n+1]+.039*w)*scale*10));
    out.data[p+2]=Math.round(255*saturate((field[n+2]+.2*w)*scale));
    out.data[p+3]=Math.round(255*saturate((field[n+3]+.54*w)*scale));
  }
  const final=city.sections.find(q=>q.type==='finish'&&q.district===11);
  if(final) {
    const dx=wx/out.width,dz=wz/out.height;
    const midX=final.origin.x-final.s*final.length*.5;
    const midZ=final.origin.z-final.c*final.length*.5;
    const left=Math.max(0,Math.floor((midX-b.x-49.7)/dx));
    const right=Math.min(out.width,Math.ceil((midX-b.x+49.7)/dx));
    const near=Math.max(0,Math.floor((midZ-b.z-49.7)/dz));
    const far=Math.min(out.height,Math.ceil((midZ-b.z+49.7)/dz));
    for(let j=near;j<far;j++)for(let i=left;i<right;i++) {
      const x=b.x+(i+.5)*dx-final.origin.x;
      const z=b.z+(j+.5)*dz-final.origin.z;
      const u=dynamoDraft(final.c*x-final.s*z,-final.s*x-final.c*z);
      if(u<=0)continue;
      const p=(j*out.width+i)*4;
      out.data[p+1]=Math.round(out.data[p+1]*(1-.748*u));
    }
  }
  return out;
}
