import * as T from 'three/webgpu';
import * as TSL from 'three/tsl';
import { MAX_ACTIVE } from './data';
import type { Joints } from './joints';
import { transmit } from '../vfx/transmission';
import { perView } from './bounds';

// The film has no collision body of its own. Its visual support and a
// slightly inset hurt volume share the projector's animated local frame.
// All visible cells and lookup rows use model coordinates, so they do not
// drift or billboard when the unit turns or the perspective changes.
type F=any;
const {Fn,uniform,vec2,vec3,vec4,float,uv,abs,min,max,fract,dot,sin,exp,attribute,varying,
       length,smoothstep,step,fwidth,clamp,mix}=TSL as F;

function membrane():T.PlaneGeometry {
  const geometry=new T.PlaneGeometry(.834,1.282,30,34);
  const points=geometry.getAttribute('position');
  for (let i=0;i<points.count;i++) {
    const x=points.getX(i),y=points.getY(i);
    points.setXYZ(i,x,y-.044,.236-x*x*.854-y*y*.153);
  }
  geometry.computeVertexNormals();
  return geometry;
}

const line=(d:F,width:F,spread:F)=>float(1).sub(smoothstep(width,width.add(spread),abs(d)));
const fractal=(p:F)=>fract(sin(dot(p,vec2(63.73,119.181))).mul(1471.837));

function project(clock:F,scene:T.Scene):T.MeshBasicNodeMaterial {
  const mat=new T.MeshBasicNodeMaterial({
    side:T.DoubleSide,transparent:true,fog:false,depthTest:true,depthWrite:false,
    blending:T.CustomBlending,blendEquation:T.AddEquation,
    blendSrc:T.OneFactor,blendDst:T.OneMinusSrcAlphaFactor,
    blendSrcAlpha:T.OneFactor,blendDstAlpha:T.OneMinusSrcAlphaFactor,
  });
  mat.forceSinglePass=true;
  mat.name='Mantle / open-cell impulse film';
  // Premultiplied alpha: fade the luminous membrane along with the
  // projector housing. A plate arriving late must not leave a free-
  // floating fully lit hex film ahead of the phased-in shell.
  const appearance=varying(attribute('_entrance','float'),'mantleCoverage');
  mat.fragmentNode=Fn(()=>{
    const p=uv().sub(.5).mul(vec2(.834,1.282));
    const ax=abs(p.x),ay=abs(p.y);
    // Overlapping support halfspaces form a six-pointed bowed escutcheon.
    const head=ax.mul(.628).add(p.y).sub(.708);
    const tail=ax.mul(.866).sub(p.y).sub(.712);
    const side=ax.add(ay.mul(.078)).sub(.403);
    const edge=max(max(ay.sub(.611),side),max(head,tail)).negate();
    const aa=clamp(fwidth(edge).mul(.77),.0006,.014);
    const inside=smoothstep(0,aa,edge);
    const time=clock.mul(.934);
    // Select the nearest of the staggered hexagon centres, and measure
    // distance to its sides in local coordinates. No thin-line aliasing
    // when a cell is seen in profile or across the far side of a plaza.
    const cell=vec2(1,1.73205080757);
    const pix=p.mul(24.48);
    const h0=fract(pix.div(cell)).sub(.5).mul(cell);
    const h1=fract(pix.div(cell).add(.5)).sub(.5).mul(cell);
    const pick=step(dot(h0,h0),dot(h1,h1));
    const h=mix(h1,h0,pick);
    const ident=pix.sub(h);
    const seed=fractal(ident);
    const corner=max(abs(h.x),dot(abs(h),vec2(.5,.8660254)));
    const dd=abs(corner.sub(.5));
    const cellWidth=clamp(aa.mul(18.337),.013,.26);
    const skeleton=line(dd,float(.0128),cellWidth);
    const detail=float(1).sub(smoothstep(.006,.033,aa));
    const scan=fract(time.mul(.613).sub(p.y.mul(.844)).add(seed.mul(.097)));
    const pulse=exp(scan.mul(-11.8));
    const ragged=fract(time.mul(.187).add(ident.y.mul(.073)).add(seed));
    const stable=smoothstep(.012,.184,ragged);
    const fleck=step(.813,seed).mul(step(.77,stable));
    const glint=exp(ragged.sub(.897).abs().mul(-94));
    const live=stable.mul(.691).add(.309);
    const fade=exp(edge.max(0).mul(-15.67));
    const r=length(p.sub(vec2(0,.044)));
    const opening=smoothstep(.127,.263,r);
    const tone=vec3(1.043,.0068,.144);
    const edgeColor=mix(tone,vec3(.548,.023,1.067),smoothstep(-.627,.56,p.y));
    const frame=line(edge.sub(.0063),float(.0019),aa).mul(3.631);
    const inlay=line(edge.sub(.0148),float(.00092),aa).mul(.673);
    const engraving=line(edge.sub(.028),float(.00132),aa).mul(
        step(.26,fract(p.y.mul(19.67).add(ax.mul(11)).add(time.mul(.07)))));
    const seal=line(r.sub(.184),float(.0015),aa).mul(step(.233,
        fract(p.y.mul(71).add(p.x.mul(52.4))))).mul(.598);
    const marks=line(r.sub(.201),float(.00061),aa).mul(.48);
    const network=skeleton.mul(detail).mul(live).mul(pulse.mul(.81).add(.166).add(fade.mul(.83)));
    const body=live.mul(pulse.mul(.079).add(.021).add(fleck.mul(.033))).add(glint.mul(.18));
    const basal=edgeColor.mul(frame.add(inlay).add(engraving).add(fade.mul(.338)));
    const light=tone.mul(network.add(body).mul(opening)).add(basal)
      .add(vec3(1.44,.18,.137).mul(seal.add(marks)));
    const alpha=min(.61,body.mul(.473).add(network.mul(.23)).mul(opening).add(fade.mul(.29)));
    const visible=inside.mul(appearance);
    return transmit(scene,light.mul(visible),alpha.mul(visible));
  })();
  return mat;
}

export class Fields {
  private readonly extents=new T.Box3();
  private readonly single=new T.Box3();
  readonly time=uniform(0);
  readonly model=membrane();
  readonly material:T.MeshBasicNodeMaterial;
  readonly mesh:T.InstancedMesh<T.PlaneGeometry,T.MeshBasicNodeMaterial>;
  private readonly coverage:T.InstancedBufferAttribute;
  count=0;
  constructor(readonly scene:T.Scene,capacity=MAX_ACTIVE) {
    this.model.computeBoundingBox();
    this.coverage=new T.InstancedBufferAttribute(new Float32Array(capacity).fill(1),1);
    this.coverage.setUsage(T.StreamDrawUsage);
    this.model.setAttribute('_entrance',this.coverage);
    this.material=project(this.time,scene);
    this.mesh=new T.InstancedMesh(this.model,this.material,capacity);
    this.mesh.name='Mantle / shield film';
    perView(this.mesh);
    this.mesh.renderOrder=119;
    this.mesh.instanceMatrix.setUsage(T.StreamDrawUsage);
    this.mesh.count=1;
    scene.add(this.mesh);
  }
  begin(t:number):void {this.count=0;this.extents.makeEmpty();this.time.value=t;}
  add(rig:Joints,weight=1):void {
    if (!(weight>0)) return;
    const matrix=rig.get('shield').model;
    this.coverage.setX(this.count,weight);
    this.mesh.setMatrixAt(this.count++,matrix);
    this.extents.union(this.single.copy(this.model.boundingBox!).applyMatrix4(matrix));
  }
  commit():void {
    this.mesh.count=this.count;
    this.mesh.visible=this.count>0;
    if (this.count) {
      this.mesh.userData.visibilityBounds=this.extents.expandByScalar(.0025);
      this.mesh.instanceMatrix.clearUpdateRanges();
      this.mesh.instanceMatrix.addUpdateRange(0,this.count*16);
      this.mesh.instanceMatrix.needsUpdate=true;
      this.coverage.clearUpdateRanges();
      this.coverage.addUpdateRange(0,this.count);
      this.coverage.needsUpdate=true;
    }
  }
  dispose():void {
    this.scene.remove(this.mesh);
    this.mesh.dispose();this.material.dispose();this.model.dispose();
  }
}
