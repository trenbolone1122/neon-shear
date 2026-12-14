import * as T from 'three/webgpu';
import * as TSL from 'three/tsl';
import { MAX_ACTIVE,MAX_BONES,ROWS_PER_ACTOR,plies,type Blueprint,type Chassis,type Laminates } from './data';
import type { CutPlane } from '../combat/section';
import type { Vec3 } from '../shared/contracts';
import { dressArmour } from '../vfx/wet-metal';
import { coverageGate } from '../perf/coverage';
import { actorReflection } from '../perf/mirrorSelection';
import { PoseWindow } from '../perf/poseWindow';
import { includePose,perView,rigidHulls } from './bounds';

type Node=any;
const n=TSL as Node;
const {attribute,textureLoad,texture,vec2,vec3,vec4,ivec2,float,int,max,min,mix,step,
       normalize,dot,cross,clamp,smoothstep,round,abs,mat3,varying,positionGeometry,
       cameraViewMatrix,positionView}=n;
const columns=6;
const rowWidth=columns*4;
export function hasStorage(renderer?:T.WebGPURenderer):boolean {
  return !!(renderer?.backend as {isWebGPUBackend?:boolean}|undefined)?.isWebGPUBackend;
}

/** A position is reconstructed as the sum of the scaled bind axes plus
 * translation. In column order: X,Y,Z,O,plane,probe. The spare components
 * of the basis are live signals (hide, damage flash, seam temperature).
 * A second row is a different rigid body, never a mirrored negative scale. */
export class Poses {
  readonly height:number;
  readonly buffer:Float32Array;
  readonly map:T.DataTexture|null;
  readonly storage:T.StorageBufferAttribute|null;
  readonly lookup:Node;
  private lo=Infinity;
  private hi=0;
  writes=0;
  uploadedBytes=0;
  /** A sleeping post needs the same transform precision, but only its
   * primary rows. Reserve the fracture rows exclusively for the physics
   * pool. Reassigning an AI slot cannot overwrite a live distant skin. */
  constructor(readonly capacity=MAX_ACTIVE,readonly parked=0,webGPU=false) {
    this.height=capacity*ROWS_PER_ACTOR+parked*MAX_BONES;
    if (this.height>8192) throw new RangeError('Enemy pose atlas exceeds the portable texture height');
    this.buffer=new Float32Array(this.height*rowWidth);
    // StorageBufferAttribute uses a persistent GPUBuffer and queue.writeBuffer
    // on changed ranges. No texture creation/update, row-pitch repacking or
    // binding replacement during play. Use StreamDrawUsage, not Dynamic:
    // the latter asks Three to re-submit data on every draw/pass, even
    // if the moon, two spots and reflected camera use the same matrix.
    if (webGPU) {
      this.map=null;
      this.storage=new T.StorageBufferAttribute(this.buffer,4);
      this.storage.name='Warden / six vec4 rows';
      this.storage.setUsage(T.StreamDrawUsage);
      this.lookup=n.storage(this.storage,'vec4',this.height*columns).toReadOnly();
    } else {
      // Vertex storage reads are not available on WebGL2. This path is
      // selected once at device setup, never by quality or distance.
      this.storage=this.lookup=null;
      this.map=new T.DataTexture(this.buffer,columns,this.height,T.RGBAFormat,T.FloatType);
      this.map.name='Warden / GL skin rows';
      this.map.magFilter=this.map.minFilter=T.NearestFilter;
      this.map.generateMipmaps=false;
      this.map.needsUpdate=true;
    }
  }
  private dirty(start:number,count:number):void {
    this.lo=Math.min(this.lo,start);
    this.hi=Math.max(this.hi,start+count);
  }
  row(slot:number,bone:number,side=0):number {
    return slot<this.capacity?slot*ROWS_PER_ACTOR+bone+side*MAX_BONES:
      (this.capacity+slot)*MAX_BONES+bone;
  }
  set(row:number,m:T.Matrix4,plane:CutPlane|null,keep:number,hot:number,flash:number,
      bounce:Vec3|null=null,bounceStrength=0,integrity=1):void {
    const a=this.buffer,i=rowWidth*row, e=m.elements;
    this.dirty(i,rowWidth);
    a[i]=e[0];a[i+1]=e[1];a[i+2]=e[2];a[i+3]=integrity;
    a[i+4]=e[4];a[i+5]=e[5];a[i+6]=e[6];a[i+7]=flash;
    a[i+8]=e[8];a[i+9]=e[9];a[i+10]=e[10];a[i+11]=hot;
    a[i+12]=e[12];a[i+13]=e[13];a[i+14]=e[14];a[i+15]=plane?keep:0;
    a[i+16]=plane?.x??0;a[i+17]=plane?.y??0;a[i+18]=plane?.z??0;a[i+19]=plane?.w??1;
    a[i+20]=bounce?.x??0;a[i+21]=bounce?.y??0;a[i+22]=bounce?.z??0;a[i+23]=bounceStrength;
  }
  hide(row:number):void {
    const i=row*rowWidth;
    this.buffer[i+3]=0;this.dirty(i,4);
  }
  clear(slot:number):void {
    const from=rowWidth*this.row(slot,0);
    const count=(slot<this.capacity?ROWS_PER_ACTOR:MAX_BONES)*rowWidth;
    this.buffer.fill(0,from,from+count);this.dirty(from,count);
  }
  upload():void {
    if (this.hi<=this.lo) return;
    if (this.storage) {
      this.storage.clearUpdateRanges();
      this.storage.addUpdateRange(this.lo,this.hi-this.lo);
      this.storage.needsUpdate=true;
      this.uploadedBytes+=(this.hi-this.lo)*4;
    } else if (this.map) {
      this.map.needsUpdate=true;
      this.uploadedBytes+=this.buffer.byteLength;
    }
    this.writes++;this.lo=Infinity;this.hi=0;
  }
  dispose():void {this.storage?.dispose();this.map?.dispose();}
}

function finishes(spec: Blueprint):T.DataTexture {
  const data=new Float32Array(spec.materials.length*3*4);
  const col=new T.Color();
  for (let k=0;k<spec.materials.length;k++) {
    const m=spec.materials[k],i=k*12;
    col.set(m.color);
    data[i]=col.r;data[i+1]=col.g;data[i+2]=col.b;data[i+3]=m.emissive;
    data[i+4]=m.rough;data[i+5]=m.metal;data[i+6]=plies.indexOf(m.texture??'alloy');
    data[i+7]=m.class==='emissive'?1:0;
    data[i+8]=m.class==='glass'?.65:m.class==='paint'?.166:m.class==='carbon'?.14:.08;
    data[i+9]=m.class==='rubber'?1:0;
    data[i+10]=m.class==='glass'?.426:1;
    data[i+11]=m.class==='field'?1:0;
  }
  const t=new T.DataTexture(data,3,spec.materials.length,T.RGBAFormat,T.FloatType);
  t.name='Warden / finish cards';
  t.generateMipmaps=false;
  t.needsUpdate=true;
  return t;
}

function pose(poses:Poses,row:Node) {
  const read=(x:number)=>poses.lookup?
    poses.lookup.element(row.mul(int(columns)).add(int(x))):textureLoad(poses.map,ivec2(int(x),row));
  const x=read(0),y=read(1),z=read(2),o=read(3);
  const transform=(q:Node)=>x.xyz.mul(q.x).add(y.xyz.mul(q.y)).add(z.xyz.mul(q.z));
  const P=transform(positionGeometry).add(o.xyz);
  const on=x.w.greaterThan(.00001);
  // Hidden pieces degenerate to a point *before* rasterization, reducing
  // alpha-tested fragments in the secondary-half draw to almost zero.
  return {point:on.select(P,vec3(0)),on,transform,x,y,z,o,cut:read(4),bounce:read(5)};
}

/** Final de-resolution in the solid's own coordinates. Broken rows drop
 * out in a scan that turns at the limb, not in screen-space. The section,
 * its outer shell, the shadow and both mask halves share this key. */
function dieCut(rig:ReturnType<typeof pose>,label:string) {
  const t=varying(rig.x.w,label);
  const g=n.floor(positionGeometry.mul(vec3(26.77,113.7,18.6)));
  const r=n.fract(g.mul(vec3(.1237,.1131,.0775)));
  const p=r.add(dot(r,r.yzx.add(31.7)));
  const noise=n.fract(p.x.add(p.y).mul(p.z));
  const band=n.fract(g.y.mul(.7548776)).mul(.522);
  const edge=t.sub(band.add(noise.mul(.478)));
  const mask=t.greaterThan(.999).or(edge.greaterThanEqual(0));
  const fire=step(.001,t).mul(float(1).sub(step(.999,t)))
    .mul(float(1).sub(smoothstep(.008,.057,abs(edge))));
  const light=mix(vec3(.146,1.836,2.69),vec3(3.66,.082,.056),step(.151,band)).mul(fire);
  return {mask,light};
}

/** Derivative tangent frame for the bind-anchored, metric UV set. The
 * derivatives are taken in view coordinates after rigid transformation.
 * Mirrored islands therefore keep a consistent green-channel orientation. */
function perturb(viewN:Node,st:Node,normal:Node,amount:Node):Node {
  const dx=positionView.dFdx(),dy=positionView.dFdy();
  const U=st.dFdx(),V=st.dFdy();
  const r1=cross(dy,viewN),r2=cross(viewN,dx);
  const A=r1.mul(U.x).add(r2.mul(V.x));
  const B=r1.mul(U.y).add(r2.mul(V.y));
  const k=n.inversesqrt(max(1e-17,max(dot(A,A),dot(B,B))));
  const d=normal.mul(2).sub(1);
  return normalize(viewN.mul(max(.1,d.z)).add(A.mul(d.x).add(B.mul(d.y)).mul(k).mul(amount)));
}

/** Bind-space signed distance is interpolated from the same corners that
 * the CPU contour collector sees. Lit, masked and displaced shadow passes
 * all share this exact boundary. One shader services every material in a
 * chassis; no draw per rivet, armour leaf, finger or PBR family. */
function shell(poses:Poses,palette:T.DataTexture,sets:Laminates):T.MeshPhysicalNodeMaterial {
  const mat=new T.MeshPhysicalNodeMaterial({roughness:.4,metalness:.64,clearcoat:.14});
  mat.name='K19 / laminate';
  // One stream keeps the signed coverage and transform address in
  // lockstep. When both LODs are present they read the *same* skin rows,
  // fragment planes and light probe; only their coverage is different.
  const address=attribute('_address','vec2');
  const row=address.x;
  const rank=coverageGate(varying(address.y,'wardenCoverage'));
  const raw=attribute('_kit','vec4');
  const rim=attribute('_rim','vec4');
  const nrm=attribute('_nrm','vec4');
  const st=attribute('_st','vec2').mul(8);
  const j=int(row.add(round(raw.x.mul(255))));
  const index=int(round(raw.y.mul(255)));
  const rig=pose(poses,j);
  const N=varying(rig.transform(nrm.xyz),'wardenNormal');
  const probe=varying(rig.bounce,'wardenProbe');
  const resolve=(i:number)=>varying(textureLoad(palette,ivec2(int(i),index)),'wardenFinish'+i);
  const base=resolve(0),f=resolve(1),coat=resolve(2);
  const signed=dot(vec4(positionGeometry,1),rig.cut);
  const cut=varying(vec4(signed.mul(rig.o.w),abs(rig.o.w),rig.z.w,rig.y.w),'wardenCut');
  const intact=cut.y.lessThan(.5);
  const digital=dieCut(rig,'shellIntegrity');
  const retained=intact.or(cut.x.greaterThanEqual(0)).and(digital.mask).and(rank);
  mat.positionNode=rig.point;
  mat.maskNode=retained;
  mat.castShadowNode=n.Fn(()=>{
    retained.not().discard();
    return vec4(0,0,0,1);
  })();
  const family=int(round(f.z));
  const image=(map:Laminates['base'])=>texture(map,st).depth(family).rgb;
  const dye=image(sets.base),detail=image(sets.normal),orm=image(sets.orm),wear=image(sets.wear);
  const ceramic=step(1.5,f.z);
  const carbon=step(.5,f.z).sub(ceramic);
  const clean=raw.z,bevel=rim.r,dirt=rim.g;
  const cover=wear.r.add(bevel.mul(.84)).sub(.892).mul(1.88).saturate();
  const scratches=wear.g.mul(1.28);
  const damage=cover.add(scratches).saturate().mul(rim.z).mul(clean.mul(.38).add(.62));
  const oxide=dirt.mul(.46).add(wear.b.mul(.242));
  const tone=clean.mul(.32).add(.68).mul(orm.r).mul(float(1.083).sub(oxide));
  const lift=float(3.01).sub(ceramic.mul(.59)).sub(carbon.mul(.38));
  const pigment=base.rgb.mul(mix(vec3(1),dye.mul(lift),carbon.mul(.13).add(.78))).mul(tone);
  const bare=mix(mix(vec3(.11,.087,.067),vec3(.588,.584,.542),wear.r),
    mix(vec3(.018,.018,.021),vec3(.227,.239,.221),wear.r),ceramic);
  const chip=mix(bare,vec3(.114,.089,.064),max(coat.y,carbon));
  const diffuse=mix(mix(pigment,chip,damage),base.rgb,f.a);
  const polish=orm.y.mul(f.x).div(float(.46).sub(carbon.mul(.05)));
  const rough=clamp(polish.add(dirt.mul(.211)).sub(damage.mul(.119)),.072,.893);
  const metal=f.y.mul(orm.z).add(damage.mul(float(1).sub(f.y)).mul(.881)).saturate();
  const ao=clean.mul(.78).add(.22).mul(orm.r);
  const seam=float(1).sub(smoothstep(.00063,.0094,cut.x)).mul(cut.y).mul(cut.z);
  const hot=mix(vec3(9.7,.239,.026),vec3(17.3,10.1,2.71),seam.pow(5)).mul(seam);
  const flash=vec3(.82,.201,.088).mul(cut.w);
  const viewN=normalize(cameraViewMatrix.mul(vec4(N,0)).xyz);
  const response=perturb(viewN,st,detail,coat.z.mul(1.14));
  const reflected=mix(diffuse,vec3(.28),metal.mul(.361)).mul(probe.rgb).mul(probe.w).mul(ao);
  mat.colorNode=diffuse;
  mat.roughnessNode=rough;
  mat.metalnessNode=metal;
  mat.aoNode=ao;
  mat.clearcoatNode=coat.x;
  mat.clearcoatRoughnessNode=rough.mul(.343).add(.079);
  mat.normalNode=response;
  mat.clearcoatNormalNode=response;
  mat.emissiveNode=base.rgb.mul(base.a).add(reflected).add(flash).add(hot).add(digital.light);
  return mat;
}

/** Composite trunks contain a 31 mm staggered cable tray running up
 * the skeleton in bind space. Each gland has its own lip, seal, crimp
 * and either a stranded conductor, coolant lumen or stranded ferrule.
 * The tray is a 3-D material: an oblique plane across the exact same
 * internal loom exposes longer ovals; a longitudinal cut follows the
 * wires instead of wallpapering round ends onto the cut.
 * The large spindle is under the dorsal stack, not at the projected
 * centroid, so both halves have matching core and manifold locations.
 */
function interior(point:Node,rho:Node,heat:Node,under:Node):Node {
  const pass=(x:Node,lo:number,hi:number)=>float(1).sub(smoothstep(lo,hi,x));
  const ring=(r:Node,d:number,w:number)=>pass(abs(r.sub(d)),w*.7,w);
  const sway=n.sin(point.y.mul(19.77)).mul(.00272);
  const loc=vec2(point.x.add(sway),point.z.add(.018).add(n.sin(point.y.mul(13.54)).mul(.00174)));
  const p=loc.mul(vec2(31.2,34.3));
  const grid=vec2(p.x.add(n.fract(n.floor(p.y).mul(.5))),p.y);
  const id=n.floor(grid);
  const scramble=n.fract(id.x.mul(.547).add(id.y.mul(.286)).add(.451));
  const v=n.fract(grid).sub(.5);
  const r=n.length(v).mul(float(1).add(scramble.mul(.254)));
  const slant=dot(v,vec2(-.699,.712));
  const gasket=pass(r,.434,.463);
  const face=pass(r,.311,.327);
  const ap=pass(r,.234,.258);
  const bronze=vec3(.684,.282,.092);
  const silver=vec3(.411,.465,.527);
  const casing=mix(silver,bronze,step(.593,scramble));
  const cushion=mix(under.mul(.381),vec3(.022,.024,.033),gasket);
  const grain=n.sin(dot(point,vec3(3301.2,1694.7,563.6))).mul(.146).add(.854);
  const rim=ring(r,.375,.049).mul(slant.mul(1.12).add(.783));
  const shell=cushion.add(casing.mul(rim)).add(ring(r,.417,.012).mul(.163));
  const wire=n.fract(v.mul(9.31).add(.5)).sub(.5);
  const strands=pass(n.length(wire),.273,.464);
  const exposed=bronze.mul(strands.mul(1.234).add(.134))
    .add(vec3(2.442,.527,.019).mul(strands).mul(heat).mul(grain));
  const liquid=vec3(.019,.296,.716).mul(ap)
    .add(vec3(.014,1.32,2.759).mul(ring(r,.2,.033)))
    .add(vec3(.277,1.23,1.73).mul(pass(n.length(v.sub(vec2(-.061,.11))),.021,.06)));
  const lead=mix(exposed,liquid,step(.791,scramble));
  const connector=mix(lead,vec3(.031,.032,.042).add(ring(r,.164,.047).mul(.177)),step(scramble,.22));
  const tray=mix(shell,vec3(.009,.008,.012).add(connector.mul(ap)),face)
    .add(casing.mul(ring(r,.262,.017)));

  const hub=loc.mul(29.47),radius=n.length(hub);
  const theta=n.atan(hub.y,hub.x);
  const spokes=pass(abs(n.fract(theta.mul(3.81972)).sub(.5)),.264,.333);
  const fin=vec3(.529,.49,.41).mul(ring(radius,.737,.14)).mul(spokes.mul(.69).add(.25));
  const layers=vec3(.035,.037,.044).add(fin).add(silver.mul(ring(radius,.93,.052)))
    .add(bronze.mul(ring(radius,.531,.054))).add(vec3(2.996,.344,.081).mul(ring(radius,.432,.031)));
  const central=vec3(.047,.179,.21).add(vec3(.217,.721,1.341).mul(ring(radius,.214,.04)));
  const spine=layers.add(central.mul(pass(radius,.266,.304))).mul(grain);
  const detail=mix(tray,spine,pass(radius,.978,1.037));
  return mix(under,detail,pass(rho,.784,.931));
}

/** Cycles and the real-time shell use identical curvature, AO, temperature,
 * and wear inputs. The cut itself is generated from individual closed solids:
 * bushings, cables and laminate ends get distinct colour, ferrule and lumen. */
export function cutSurface(poses:Poses):T.MeshBasicNodeMaterial {
  const material=new T.MeshBasicNodeMaterial({side:T.DoubleSide,depthWrite:true});
  material.name='Warden / severed cross section';
  material.polygonOffset=true;
  material.polygonOffsetFactor=0;
  material.polygonOffsetUnits=-2;
  const a=attribute('slice','vec4');
  const m=pose(poses,int(round(a.x)));
  material.positionNode=m.point;
  const digital=dieCut(m,'sectionIntegrity');
  material.maskNode=digital.mask;
  const heat=varying(m.z.w,'endHeat');
  const p=positionGeometry;
  const local=a.yz;
  const rho=n.length(local);
  const seed=n.fract(a.w);
  const trunk=step(8,a.w);
  const tag=n.floor(a.w).sub(trunk.mul(8));
  const family=(k:number)=>float(1).sub(step(.5,abs(tag.sub(k))));
  const rubber=family(1),muscle=family(2),copper=family(3),coolant=family(4);
  const ceramic=family(5),emitter=family(6),glass=family(7);
  const fine=n.fract(p.mul(691.31).add(seed));
  const hatch=n.fract(fine.x.mul(.378).add(fine.z.mul(.432)).add(fine.y.mul(.114)));
  const stripe=n.sin(rho.mul(77).add(seed.mul(13))).mul(.127).add(.873);
  const edge=smoothstep(.754,1.021,rho);
  const halo=(d:number,width:number)=>float(1).sub(smoothstep(width*.46,width,abs(rho.sub(d))));
  const wireCells=n.fract(local.mul(3.54)).sub(.5);
  const twine=float(1).sub(smoothstep(.22,.39,n.length(wireCells)));
  const conductor=vec3(1.627,.467,.082).mul(twine.mul(.91).add(.56));
  const myofibre=vec3(.496,.066,.024).mul(twine.mul(.66).add(.1));
  const sheath=vec3(.013,.009,.015);
  const lumen=vec3(.067,2.57,4.17).mul(float(1).sub(smoothstep(.23,.693,rho)));
  const wire=mix(sheath,conductor.mul(1.48),float(1).sub(smoothstep(.39,.51,rho)))
    .add(conductor.mul(halo(.69,.047)));
  const rubberSeal=vec3(.032,.031,.042).mul(stripe).add(halo(.88,.022).mul(.068));
  const alloy=mix(vec3(.052,.057,.069),vec3(.374,.319,.251),seed.mul(.81).add(hatch.mul(.19)));
  let core=mix(alloy.mul(stripe),rubberSeal,rubber);
  core=mix(core,myofibre.add(sheath),muscle);
  core=mix(core,wire,copper);
  core=mix(core,rubberSeal.add(lumen).add(vec3(.026,.42,.74).mul(halo(.66,.073))),coolant);
  core=mix(core,mix(vec3(.068,.073,.088),vec3(.61,.58,.511),edge),ceramic);
  core=mix(core,vec3(4.31,.17,.061).mul(stripe),emitter);
  core=mix(core,vec3(.116,.019,.027).add(halo(.79,.045).mul(.197)),glass);
  core=mix(core,interior(p,rho,heat,core),trunk);
  const molten=mix(vec3(3.18,.064,.008),vec3(8.913,2.64,.371),edge.pow(4));
  const heatWeight=float(1).sub(max(rubber,muscle).mul(.713)).sub(coolant.mul(.86));
  material.colorNode=core.mul(hatch.mul(.287).add(.72)).add(digital.light)
    .add(molten.mul(heat).mul(heat).mul(heatWeight).mul(edge.mul(.517).add(.036)));
  return material;
}

interface Group {
  source:T.BufferGeometry;
  readonly projection?:PoseWindow;
  readonly reflected?:ReturnType<typeof actorReflection>;
  readonly bounds:T.Box3;
  readonly mesh:T.Mesh<T.InstancedBufferGeometry,T.MeshPhysicalNodeMaterial>;
  readonly address:T.InstancedBufferAttribute;
  geometry:T.InstancedBufferGeometry;
  used:number;
}

/** One instanced pass per occupied detail tier. The address is a row in a
 * single atlas, not the instance index; a body can cross an LOD boundary
 * without invalidating its current pose, cap rows or physics handles. */
export class Battalion {
  readonly hulls:Float32Array;
  readonly groups:Group[]=[];
  // A dormant wrapper aliases L2's attribute buffers until its own tier
  // arrives. Disposing it at swap could destroy the still-visible buffers.
  // Retain the few tiny wrappers until retirement of the whole battalion.
  private readonly retired:T.InstancedBufferGeometry[]=[];
  readonly material:T.MeshPhysicalNodeMaterial;
  readonly palette:T.DataTexture;
  draws=0;
  triangles=0;
  constructor(readonly kit:Chassis,readonly poses:Poses,maps:Laminates,
      readonly stage:T.Scene) {
    if (kit.spec.layout!=='WARDEN28') throw new Error('Unsupported enemy geometry '+kit.spec.role);
    this.hulls=kit.masterHulls??rigidHulls(kit);
    this.palette=finishes(kit.spec);
    this.material=shell(poses,this.palette,maps);
    dressArmour(this.material,stage);
    for (let i=0;i<kit.geometry.length;i++) {
      const src=kit.geometry[i];
      const geometry=new T.InstancedBufferGeometry();
      geometry.setIndex(src.index);
      for (const [key,attr] of Object.entries(src.attributes)) geometry.setAttribute(key,attr);
      const banks=poses.storage?3:1;
      const address=new T.InstancedBufferAttribute(new Float32Array((poses.capacity*2+poses.parked)*2*banks),2);
      address.setUsage(T.StreamDrawUsage);
      geometry.setAttribute('_address',address);
      geometry.boundingSphere=new T.Sphere(new T.Vector3(),10000);
      geometry.instanceCount=1;
      const mesh=new T.Mesh(geometry,this.material);
      mesh.name='Warden / '+kit.spec.role+' / L'+i;
      perView(mesh);mesh.matrixAutoUpdate=false;
      const projection=poses.storage?new PoseWindow(address,mesh):undefined;
      mesh.castShadow=true;mesh.receiveShadow=true;
      stage.add(mesh);
      const reflected=i<2?actorReflection(mesh,kit.geometry[2],address):undefined;
      if(reflected)perView(reflected);
      this.groups.push({source:src,mesh,geometry,address,bounds:new T.Box3(),used:0,reflected,projection});
    }
  }
  /** Fixed-step boundary only. A stream commits an entire prepared buffer
   * set in one turn, before the visual director chooses any transition.
   * Nothing is uploaded here and there is no per-frame allocation. */
  sync():void {
    const mask=this.kit.readyMask;
    if (mask===undefined) return;
    for(let i=0;i<this.groups.length;i++) {
      const group=this.groups[i],source=this.kit.geometry[i];
      if (!(mask & (1<<i)) || group.source===source) continue;
      const geometry=new T.InstancedBufferGeometry();
      geometry.setIndex(source.index);
      for(const [key,attribute] of Object.entries(source.attributes))
        geometry.setAttribute(key,attribute);
      geometry.setAttribute('_address',group.address);
      geometry.boundingSphere=group.geometry.boundingSphere;
      geometry.instanceCount=0;
      this.retired.push(group.geometry);
      group.source=source;
      group.mesh.geometry=group.geometry=geometry;
    }
  }
  begin():void {
    for (const group of this.groups) {group.used=0;group.bounds.makeEmpty();}
    this.draws=this.triangles=0;
  }
  instance(slot:number,level:number,second=false,coverage=1):void {
    if (!coverage || level<0) return;
    const g=this.groups[level];
    const row=this.poses.row(slot,0,second?1:0);
    g.address.setXY(g.used++,row,coverage);
    if(g.projection)g.projection.append(g.bounds,g.used-1,this.hulls,this.poses.buffer,row);
    else includePose(g.bounds,this.hulls,this.poses.buffer,row);
  }
  commit():void {
    for (const g of this.groups) {
      g.geometry.instanceCount=g.used;
      g.mesh.visible=g.used>0;
      if(g.reflected) {
        g.reflected.geometry.instanceCount=g.used;
        g.reflected.userData.visibilityBounds=g.bounds;
      }
      if (g.used) {
        // Leave the degenerate warmup draws unbounded until live poses
        // have been committed. A warmup draw must never be culled.
        g.mesh.userData.visibilityBounds=g.bounds;
        this.draws++;
        this.triangles+=g.geometry.index!.count/3*g.used;
        g.address.clearUpdateRanges();
        g.address.addUpdateRange(0,g.used*2);
        g.address.needsUpdate=true;
      }
    }
  }
  dispose():void {
    for (const retired of this.retired) retired.dispose();
    this.retired.length=0;
    for (const g of this.groups) {
      this.stage.remove(g.mesh);
      g.reflected?.geometry.dispose();
      g.geometry.dispose();
    }
    this.palette.dispose();
    this.material.dispose();
  }
}
