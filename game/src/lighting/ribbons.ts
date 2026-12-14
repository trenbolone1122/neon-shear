/**
 * Mirror return from the luminous geometry that does NOT have a point
 * light. A marker in a gutter, for instance, is long and thin and puts
 * a very legible orange trail into a rainy bank even though it contributes
 * almost no light to the shadowed side of the street.
 *
 * We store segments, not brightness samples. For each receiving fragment
 * project the segment into the local mirror frame and solve its closest
 * point in a stretched, anisotropic metric. A single moving image can
 * cross many sheets and physically disappear behind their raised seams.
 * There is no screen-space alignment and no second scene render.
 */
import * as T from 'three/webgpu';
import * as tsl from 'three/tsl';
import type { District } from '../world/blueprint';
import { Skin,type Phosphor } from '../world/fabricator';
import { ReflectionCones,radiusInWidths } from './reflection-cones';
import { mainView } from './circuit-grid';

type Node=any;
const {Fn,If,vec3,float,mix,normalize,reflect,cross,dot,sqrt,abs,
  max,clamp,smoothstep,positionWorld,normalWorldGeometry,cameraPosition,
  uniformArray}=tsl as Node;
const N=40;
const breakpoints=[0,16,27,N];
const tile=24;
type Trace={
  x:number;y:number;z:number;u:number;v:number;w:number;radius:number;
  r:number;g:number;b:number;kind:number;owner:number;weight:number;lead:boolean;
};
type Slot={item:Trace|null;power:number;target:number};
const stream=()=>Array.from({length:N},()=>new T.Vector4(0,0,0,0));
const key=(x:number,z:number)=>x*16384+z;
const sq=(a:Node)=>a.mul(a);
const smooth=(a:number,b:number,q:number)=>{
  const t=Math.max(0,Math.min(1,(q-a)/(b-a)));return t*t*(3-2*t);
};
const zero=()=>new T.Vector3(0,0,0);

export class RibbonField {
  private readonly cells=new Map<number,Trace[]>();
  private readonly slots:Slot[]=Array.from({length:N},()=>({item:null,power:0,target:0}));
  private readonly nearest:(Trace|null)[]=Array.from({length:N},()=>null);
  private readonly costs=new Float32Array(N);
  private readonly position=stream();
  private readonly arm=stream();
  private readonly emission=stream();
  private readonly view=zero();
  private readonly last=zero();
  private history=false;
  private n=0;
  private count=0;
  private readonly starts=uniformArray(this.position);
  private readonly lengths=uniformArray(this.arm);
  private readonly colours=uniformArray(this.emission);
  private readonly cones=new ReflectionCones();
  private length=0;
  constructor(private readonly city:District) {}
  get stats(){return {pieces:this.n,active:this.count,slots:N,submitted:this.length,
    meanCandidates:+this.cones.average.toFixed(2)};}

  measure(t:Phosphor,x:number,y:number,z:number,u:number,v:number,w:number,
    section:number,owner:number,kind:string) {
    const q=this.city.sections[section];
    if(!q||t.flux<.87||t.skin===Skin.Track) return;
    const c=t.colour,l=Math.sqrt(u*u+v*v+w*w);
    const maxC=Math.max(c.x,c.y,c.z),chroma=maxC-Math.min(c.x,c.y,c.z);
    if(maxC<.165||chroma<.092||l<.093||y-q.origin.y>19) return;
    const panel=t.skin!==Skin.Tube;
    const lane=t.lead||kind==='structural'&&y-q.origin.y<.12&&y-q.origin.y>-.01;
    if(!lane&&!panel&&(l<.373||t.radius<.011)) return;
    // The graphic contributes its tube colour, not a second literal
    // copy of the letterpress over a planar camera already showing it.
    const narrow=Math.min(panel?.162:.179,Math.max(.015,t.radius));
    const subgroup=lane?0:panel||kind==='pressureBow'||kind==='intake'?2:1;
    const weight=Math.min(2.77,.497+Math.sqrt(l)*.271+Math.sqrt(t.flux)*.301+
      (Math.abs(v)>.159&&t.lead?.832:0)+(t.flux>4?.234:0)+(l>1?.234:0));
    const intensity=(lane?.533:panel?.382:.319)*Math.min(1.63,Math.sqrt(t.flux)*.697);
    const line:Trace={x,y,z,u,v,w,radius:narrow,r:c.x*intensity,g:c.y*intensity,b:c.z*intensity,
      kind:subgroup,weight,owner,lead:!!t.lead};
    const bucket=key(Math.floor(x/tile),Math.floor(z/tile));
    let cell=this.cells.get(bucket);
    if(!cell){cell=[];this.cells.set(bucket,cell);}
    cell.push(line);this.n++;
  }

  /** Three queues reserve space independently for floor dashes, structural
   * bars and upper signs. A dense sequence of curb lamps cannot starve
   * the skyline. A continuous priority envelope brings the last several
   * candidates to zero before replacing any of them. */
  update(camera:T.PerspectiveCamera,dt:number) {
    const eye=camera.position,p=this.view;
    camera.getWorldDirection(p);
    p.multiplyScalar(8.32).add(eye);
    const cut=!this.history||this.last.distanceToSquared(eye)>36||dt>.26;
    this.history=true;this.last.copy(eye);
    const top=this.nearest,dist=this.costs;
    top.fill(null);dist.fill(1210);
    for(let i=Math.floor((p.x-43)/tile);i<=Math.floor((p.x+43)/tile);i++) {
      for(let j=Math.floor((p.z-43)/tile);j<=Math.floor((p.z+43)/tile);j++) {
        const list=this.cells.get(key(i,j));
        if(!list) continue;
        for(let k=0;k<list.length;k++) {
          const f=list[k];
          const dx=f.x-p.x,dy=f.y-p.y,dz=f.z-p.z;
          const d=dx*dx+dy*dy+dz*dz;
          if(d>1776) continue;
          const c=(d+11)/(f.weight*f.weight);
          const first=breakpoints[f.kind];
          let j=breakpoints[f.kind+1]-1;
          if(c>=dist[j]||f.owner&&this.city.unpowered(f.owner)) continue;
          while(j>first&&dist[j-1]>c){top[j]=top[j-1];dist[j]=dist[j-1];j--;}
          top[j]=f;dist[j]=c;
        }
      }
    }
    // A slot changing hands must never slide from an old lens to a new
    // one. Crossfade intensity at the actual geometrical centres instead.
    for(let i=0;i<N;i++) {
      const s=this.slots[i],item=s.item;
      const j=item?top.indexOf(item):-1;
      if(j>=0&&item) {
        top[j]=null;
        s.target=1-smooth(.631,1,dist[j]/dist[breakpoints[item.kind+1]-1]);
      } else {
        s.target=0;
        if(cut||s.power<.013||item?.owner&&this.city.unpowered(item.owner)) s.item=null;
      }
    }
    let cursor=0,draw=0;this.count=0;
    for(let i=0;i<N;i++) {
      const slot=this.slots[i];
      if(!slot.item) {
        while(cursor<N&&!top[cursor]) cursor++;
        slot.power=0;
        if(cursor<N) {
          slot.item=top[cursor]!;
          slot.target=1-smooth(.631,1,dist[cursor]/dist[breakpoints[slot.item.kind+1]-1]);
          cursor++;
        }
      }
      const f=slot.item;
      if(!f)continue;
      slot.power+=(slot.target-slot.power)*(cut?1:1-Math.exp(-Math.max(dt,0)*(slot.target>0?18:33)));
      // Pack after the handoff logic. The visible order may change, but
      // identity, gain, and the world-space segment stay together. The
      // loop no longer solves a line projection for an unused slot.
      if(slot.power<=0)continue;
      this.position[draw].set(f.x,f.y,f.z,f.radius);
      this.arm[draw].set(f.u,f.v,f.w,f.lead?1:0);
      const extent=radiusInWidths(Math.max(f.r,f.g,f.b)*slot.power);
      this.emission[draw].set(f.r*slot.power,f.g*slot.power,f.b*slot.power,extent);
      draw++;
      if(slot.power>.003)this.count++;
    }
    this.length=draw;
    this.cones.build(eye,this.position,this.arm,this.emission,draw);
  }

  /** Residual measured perpendicular to the ray, with a larger footprint in
   * its normal plane than across it. Never distort the view or roughen
   * an entire sign just to lengthen its reflected image. */
  streaks(receives:Node,film:Node,breakup:Node,perturb:Node) {
    const C=this.starts,A=this.lengths,L=this.colours;
    return Fn(()=>{
      const total=vec3(0).toVar();
      const W=positionWorld,N=normalWorldGeometry,eye=cameraPosition.sub(W);
      const d2=dot(eye,eye);
      If(mainView.greaterThan(.5).and(receives).and(d2.lessThan(1780)).and(film.greaterThan(.063)),()=>{
        const V=normalize(eye).toVar();
        const side=cross(N,V);
        const X=side.div(sqrt(max(.00001,dot(side,side)))).toVar();
        const mirror=reflect(V.negate(),N).toVar();
        const Y=cross(mirror,X).toVar();
        const cosine=dot(N,V).toVar();
        const incidence=clamp(cosine,0,1);
        const grazing=float(1).sub(incidence);
        const soft=grazing.mul(.062).add(.092).toVar();
        const shift=perturb.toVar();
        this.cones.visit(X,cosine,sqrt(d2),shift.x,(i:Node)=>{
          const lamp=C.element(i),d=lamp.xyz.sub(W),strip=A.element(i),a=strip.xyz;
          const height=dot(d,N),depth=dot(d,mirror),end=dot(a,mirror);
          const colour=L.element(i),invScale=max(.1,depth);
          const sx=lamp.w.mul(.963).add(invScale.mul(.00931)).add(strip.w.mul(.0183)).add(.0152);
          const bx=dot(d,X).add(shift.x.mul(invScale)),ax=dot(a,X);
          const across=abs(bx).sub(abs(ax)).lessThan(colour.w.mul(sx));
          If(across.and(height.greaterThan(-.031)).and(depth.add(abs(end)).greaterThan(.042)),()=>{
            const sy=lamp.w.add(invScale.mul(soft)).add(.117);
            const x=bx.div(sx);
            const y=dot(d,Y).add(shift.y.mul(invScale)).div(sy);
            const u=ax.div(sx),v=dot(a,Y).div(sy);
            const along=clamp(x.mul(u).add(y.mul(v)).negate().div(sq(u).add(sq(v)).add(.0004)),-1,1);
            const dx=x.add(along.mul(u)),dy=y.add(along.mul(v));
            const dotDist=sq(dx).add(sq(dy));
            const centre=d.add(a.mul(along));
            const attenuation=float(1).div(dot(centre,centre).mul(.00247).add(1));
            // A flush dash sits only 17–23 mm above its own wet bank.
            // For these fitted strips, use the recess depth rather than
            // an overhead sign's broad backing plate as the horizon.
            const lip=mix(float(.218),float(.033),strip.w);
            const visible=smoothstep(-.031,lip,height).mul(smoothstep(.042,.491,depth.add(end.mul(along))));
            const taper=float(1).sub(smoothstep(sq(colour.w.sub(1.35)),sq(colour.w),dotDist));
            const light=visible.mul(attenuation).mul(taper).div(sq(dotDist.mul(.523).add(1)));
            total.addAssign(colour.xyz.mul(light));
          });
        });
        const fade=float(1).sub(smoothstep(506,1780,d2));
        const filmGain=film.mul(.911).add(.169).mul(breakup).mul(grazing.mul(.791).add(.789));
        total.mulAssign(fade.mul(filmGain));
      });
      const peak=max(total.r,max(total.g,total.b));
      return total.div(sqrt(sq(peak.mul(1.451)).add(1)));
    })();
  }
}
