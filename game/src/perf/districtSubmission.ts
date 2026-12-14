/**
 * Camera-local district submission for Three r187.
 *
 * The simulation still owns one transform and coverage value per installed
 * instance. Only the final dispatch is different. At construction we pack
 * immutable attributes once, with a separate page for 16- and 32-bit indices.
 * There is no welding, quantization, material change or extra transform.
 *
 * At draw time a page is not a single culling primitive. Project the original
 * source bounds, sort by the same source centre and ID, and then combine only
 * consecutive commands. A character, transparent layer, decal or independently
 * sorted section is never jumped over. Groups with no surviving range go away.
 * Native GPU draws and triangle counts remain separately observable.
 */
import {
  Box3,BufferAttribute,BufferGeometry,Frustum,IndirectStorageBufferAttribute,
  InstancedBufferAttribute,InstancedMesh,Matrix4,PCFShadowMap,REVISION,
  Sphere,StandardDrawingPipeline,StreamDrawUsage,Vector4,
  type Camera,type Group,type Material,type Object3D,type Scene,type WebGPURenderer
} from 'three/webgpu';
import {releaseAfterUpload} from 'kiln-engine/render';
import {entries,InstanceBands} from './instanceBands';
import {InstanceWindow,scissorFrustum} from './passBounds';
import {PoseWindow} from './poseWindow';
import {StaticRanges} from './staticRanges';
import {SectionRows,type SectionDriver} from './sectionRows';
import {mirrorGeometry} from './mirrorSelection';
import {picture,submissionPolicy} from './picture';
import {packFinishes} from './finishAtlas';
import {packSurfaceWords} from './surfaceWords';
import {StableMaps} from './stableMaps';
import {CompleteDepth} from './completeDepth';
import {uniformPages,type GpuDriver} from './uniformPages';

type Push=Parameters<StandardDrawingPipeline['pushRenderItem']>;
type Mesh=InstancedMesh<BufferGeometry,Material>;
export type DrawItem={
  id:number;object:Object3D;geometry:BufferGeometry;material:Material;
  groupOrder:number;renderOrder:number;z:number;group:unknown;clippingContext:unknown;
};
export type CameraList={
  opaque:DrawItem[];camera:Camera;
  scene?:{overrideMaterial?:Material|null};
  sort(opaque?:undefined,transparent?:undefined):void;
};
export type Slice={
  start:0;count:number;materialIndex:0;
  offsets:number[];
};
type DeviceView={
  isWebGPUBackend?:boolean;
  isWebGLBackend?:boolean;
  device?:{limits:{maxBufferSize:number};features:{has(feature:string):boolean}};
};
type BufferSpan={start:number;count:number};
type Slot={
  readonly source:Mesh;readonly coverage:InstancedBufferAttribute;
  readonly matrixBase:number;readonly byteOffset:number;
  matrixVersion:number;coverageVersion:number;
  readonly page:Page;
  readonly bands?:InstanceBands;
  readonly window?:InstanceWindow;
  readonly check:Mesh['intersectsFrustum'];
};
type Offsets=number|number[];
const vertexNames=['position','normal','uv','pigment','alloy'] as const;
const dimensions=[3,3,2,3,4];
const commandWords=5; // count, instanceCount, firstIndex, baseVertex, firstInstance
const commandBytes=commandWords*Uint32Array.BYTES_PER_ELEMENT;
const identity=new Matrix4();
const emptyFloat=new Float32Array(0);
const empty16=new Uint16Array(0),empty32=new Uint32Array(0);

/** The shared projection object in Three is mutable and is used by every
 * camera. Key by the actual light, not that object. Invalidate only at the
 * true snapped camera boundary, rebind or a projection/depth change. */
export class LightEpoch {
  private readonly matrix=new Matrix4();
  private system=-1;
  private reversed=false;
  version=0;
  constructor(readonly index:number) {}
  select(projection:Matrix4,camera:Camera):void {
    if (this.version&&this.system===camera.coordinateSystem&&
        this.reversed===camera.reversedDepth&&this.matrix.equals(projection)) return;
    this.system=camera.coordinateSystem;
    this.reversed=camera.reversedDepth;
    this.matrix.copy(projection);
    this.version++;
  }
}

/** No allocation per light pass. Entries are created only for the district's
 * fixed, identity-space sections and InstanceWindow-managed placements.
 * Actors, debris and independently animated meshes always use their own
 * bounds and update policy. A cache hit saves a test, NEVER the shadow draw. */
class CasterRecord {
  private readonly epoch:Float64Array;
  private readonly matrix:Float64Array;
  private readonly counts:Uint32Array;
  private readonly result:Uint8Array;
  private readonly pose?:InstancedBufferAttribute;
  private readonly geometry:BufferGeometry;
  private readonly check:Object3D['intersectsFrustum'];
  constructor(readonly source:Mesh,lights:number) {
    this.epoch=new Float64Array(lights);
    this.matrix=new Float64Array(lights);
    this.counts=new Uint32Array(lights);
    this.result=new Uint8Array(lights);
    this.pose=source.instanceMatrix;
    this.geometry=source.geometry;
    this.check=source.intersectsFrustum;
  }
  sameBinding():boolean {
    const s=this.source;
    return s.geometry===this.geometry&&s.instanceMatrix===this.pose&&
      s.intersectsFrustum===this.check&&!s.matrixAutoUpdate&&!s.matrixWorldAutoUpdate;
  }
  query(light:LightEpoch,frustum:Parameters<Object3D['intersectsFrustum']>[0]):boolean {
    const slot=light.index;
    const n=this.pose?this.source.count:1;
    const v=this.pose?this.pose.version:0;
    if (this.epoch[slot]!==light.version||this.matrix[slot]!==v||this.counts[slot]!==n) {
      this.epoch[slot]=light.version;
      this.matrix[slot]=v;
      this.counts[slot]=n;
      this.result[slot]=+!this.check.call(this.source,frustum);
    }
    return !!this.result[slot];
  }
}

/** Allocate one byte-accurate upload window per shared stream. A culled
 * page may still have an unconsumed edit from several frames ago. */
function upload(target:BufferAttribute,range:BufferSpan,first:number,end:number):void {
  if (first>=end) return;
  const pending=target.updateRanges;
  if (pending.length) {
    // sync() and each compact bank have independent reusable range objects.
    // If the previous call's upload is still pending, mutate that actual
    // queued range, not the otherwise-unused scratch for this caller.
    range=pending[0];
    first=Math.min(first,pending[0].start);
    end=Math.max(end,pending[0].start+pending[0].count);
  } else pending.push(range);
  range.start=first;
  range.count=end-first;
  target.needsUpdate=true;
}

export interface PagePlan {
  sources:Mesh[];vertices:number;indices:number;capacity:number;short:boolean;
}

/** Check the ENTIRE set before transferring ownership of any source data.
 * The default path on WebGL, unsupported WebGPU adapters, changed materials,
 * storage-attribute pressure or non-identity transforms is the original
 * instancing code. Never half-pack a production scene. */
export function planPages(sources:readonly Mesh[],maxBufferSize:number,banks:1|3=1):PagePlan[] {
  if (!sources.length||!Number.isFinite(maxBufferSize)||maxBufferSize<=0) return [];
  const plans:PagePlan[]=[];
  const active:(PagePlan|undefined)[]=[];
  const material=sources[0].material;
  const unique=new Set<BufferGeometry>();
  if (material.transparent||!material.visible||('wireframe' in material&&material.wireframe===true)) return [];
  for (const s of sources) {
    const g=s.geometry,idx=g.index;
    if (!s.isInstancedMesh||s.material!==material||s.instanceColor||s.children.length||
        s.matrixAutoUpdate||s.matrixWorldAutoUpdate||!s.matrixWorld.equals(identity)||
        !s.matrix.equals(identity)||s.occlusionTest||s.renderOrder||!s.receiveShadow||
        unique.has(g)||g.groups.length||g.indirect||g.drawRange.start!==0||
        g.drawRange.count!==Infinity||!g.boundingBox||!g.boundingSphere||
        Object.keys(g.attributes).length!==vertexNames.length+1||
        !(s.instanceMatrix.array instanceof Float32Array)||
        !idx||!idx.count||idx.count%3||idx.count!==idx.array.length||
        !(idx.array instanceof Uint16Array||idx.array instanceof Uint32Array)) return [];
    unique.add(g);
    const vertices=g.getAttribute('position')?.count,capacity=s.instanceMatrix.count;
    const coverage=g.getAttribute('districtWeight');
    if (vertices<1||capacity<1||s.count>capacity||!(coverage instanceof InstancedBufferAttribute)||
        !(coverage.array instanceof Float32Array)||coverage.itemSize!==1||
        coverage.count!==capacity||coverage.normalized||coverage.meshPerAttribute!==1) return [];
    for (let a=0;a<vertexNames.length;a++) {
      const attr=g.getAttribute(vertexNames[a]);
      if (!(attr instanceof BufferAttribute)||attr.count!==vertices||
          attr.itemSize!==dimensions[a]||attr.normalized||!(attr.array instanceof Float32Array)||
          attr.array.length!==vertices*attr.itemSize) return [];
    }
    const short=idx.array instanceof Uint16Array,bytes=short?2:4,key=+short;
    if (vertices*16>maxBufferSize||idx.count*bytes>maxBufferSize||
        capacity*64*banks>maxBufferSize) return [];
    let page=active[key];
    if (!page||(page.vertices+vertices)*16>maxBufferSize||
        (page.indices+idx.count)*bytes>maxBufferSize||(page.capacity+capacity)*64*banks>maxBufferSize) {
      page={sources:[],vertices:0,indices:0,capacity:0,short};
      plans.push(page);
      active[key]=page;
    }
    page.sources.push(s);
    page.vertices+=vertices;
    page.indices+=idx.count;
    page.capacity+=capacity;
  }
  return plans;
}

// One immutable command shape and one original instance bank for shadow,
// warm-up and unknown cameras. Each real colour camera owns a separate
// command pair and a separate scratch bank, never modified by its peer.
// Banks are selected by the view that is being projected, not by the
// last active camera, which can be a different nested encoder.
class CompactView {
  private readonly indices:Uint32Array;
  private readonly owners:Int32Array;
  private readonly versions:Float64Array;
  private readonly capacity:number;
  private readonly matrixRange={start:0,count:0};
  private readonly weightRange={start:0,count:0};
  private readonly commandRange={start:0,count:0};
  private m0=Infinity;private m1=0;
  private w0=Infinity;private w1=0;
  private c0=Infinity;private c1=0;
  private view=0;
  constructor(private readonly page:Page) {
    const {slots,words,draw}=page;
    const capacity=this.capacity=draw.instanceMatrix.count/3;
    const length=slots.length*commandWords;
    if(!Number.isInteger(capacity)||words.length!==length*3)throw Error('Invalid compact banks');
    this.indices=new Uint32Array(capacity);
    this.owners=new Int32Array(capacity*2).fill(-1);
    this.versions=new Float64Array(capacity*2).fill(-1);
    // firstIndex, baseVertex and count are immutable for every command;
    // only firstInstance and instanceCount can change between projections.
    words.copyWithin(length,0,length);
    words.copyWithin(length*2,0,length);
  }
  use(view:1|2):void {this.view=view;}
  select(slot:Slot,frustum:Frustum):number {
    const {page,view}=this,draw=slot.source,n=draw.count;
    if(!view||!page.draw.frustumCulled||!draw.frustumCulled||n<2)return slot.byteOffset;
    const window=slot.window;
    if(!window||window.draw!==draw||slot.check!==draw.intersectsFrustum||n>draw.instanceMatrix.count)return slot.byteOffset;
    const indices=this.indices;
    let kept=0;
    for(let i=0;i<n;i++)if(window.admits(frustum,i))indices[kept++]=i;
    // The enclosing instance predicate was positive: a contradictory or
    // missing bound must fail open. This also covers unrevealed warm-up.
    if(!kept||kept===n)return slot.byteOffset;
    const p=(slot.byteOffset>>>2)+view*page.slots.length*commandWords;
    const base=slot.matrixBase;
    let first=base+indices[0];
    if(indices[kept-1]-indices[0]+1!==kept) {
      // Noncontiguous YES/NO/YES cannot be sent as one sub-draw. Compact
      // in *original* source order; preserve weights by exact bit copy.
      first=base+view*this.capacity;
      const m=page.draw.instanceMatrix.array,w=page.weights.array;
      const version=slot.matrixVersion;
      for(let j=0;j<kept;j++){
        const from=base+indices[j],to=first+j,identity=to-this.capacity;
        if(this.owners[identity]!==from||this.versions[identity]!==version){
          const start=to*16;
          m.copyWithin(start,from*16,from*16+16);
          this.owners[identity]=from;this.versions[identity]=version;
          if(start<this.m0)this.m0=start;
          if(start+16>this.m1)this.m1=start+16;
        }
        if(w[to]!==w[from]){
          w[to]=w[from];
          if(to<this.w0)this.w0=to;
          if(to+1>this.w1)this.w1=to+1;
        }
      }
    }
    const commands=page.words;
    if(commands[p+1]!==kept||commands[p+4]!==first){
      commands[p+1]=kept;commands[p+4]=first;
      if(p+1<this.c0)this.c0=p+1;
      if(p+5>this.c1)this.c1=p+5;
    }
    return p*4;
  }
  commit():void {
    const p=this.page;
    if(this.m1)upload(p.draw.instanceMatrix,this.matrixRange,this.m0,this.m1);
    if(this.w1)upload(p.weights,this.weightRange,this.w0,this.w1);
    if(this.c1)upload(p.indirect,this.commandRange,this.c0,this.c1);
    this.m0=this.w0=this.c0=Infinity;
    this.m1=this.w1=this.c1=this.view=0;
  }
}

/**
 * One shared index buffer, one set of vertex arrays, one pose stream and
 * one coverage stream. Each command's baseVertex leaves all source indices
 * intact, even when a uint16 page has far more than 65,535 total vertices.
 * firstInstance points at a fixed, non-overlapping subrange. A nested
 * oblique camera cannot clobber a command the primary encoder still needs.
 */
export class Page {
  readonly draw:Mesh;
  readonly compact?:CompactView;
  readonly slots:Slot[]=[];
  readonly indirect:IndirectStorageBufferAttribute;
  readonly words:Uint32Array;
  readonly weights:InstancedBufferAttribute;
  private readonly matrixRange={start:0,count:0};
  private readonly weightRange={start:0,count:0};
  private readonly commandRange={start:0,count:0};
  private readonly nested:Offsets[]=[];
  constructor(plan:PagePlan,serial:number,trim=false,compact=false) {
    if(trim&&compact)throw Error('Cannot mix command-band and compact page layouts');
    const banks=compact?3:1;
    const g=new BufferGeometry(),bounds=new Box3(),sphere=new Sphere();
    const {sources,capacity,vertices,indices,short}=plan;
    const material=sources[0].material;
    // Transfer one attribute at a time. Drop original backing stores as
    // soon as they have been copied, before constructing the next array.
    for (let a=0;a<vertexNames.length;a++) {
      const name=vertexNames[a],width=dimensions[a];
      const merged=new Float32Array(width*vertices);
      let pos=0;
      for (const source of sources) {
        const attr=source.geometry.getAttribute(name) as BufferAttribute;
        merged.set(attr.array,pos);
        pos+=attr.array.length;
        attr.array=emptyFloat;
      }
      g.setAttribute(name,new BufferAttribute(merged,width));
    }
    const index=short?new Uint16Array(indices):new Uint32Array(indices);
    g.setIndex(new BufferAttribute(index,1));
    this.weights=new InstancedBufferAttribute(new Float32Array(capacity*banks),1);
    this.weights.setUsage(StreamDrawUsage);
    g.setAttribute('districtWeight',this.weights);
    const cells=trim?sources.reduce((sum,m)=>sum+entries(m.instanceMatrix.count),0):0;
    this.words=new Uint32Array((sources.length*banks+cells)*commandWords);
    this.indirect=new IndirectStorageBufferAttribute(this.words,commandWords);
    this.indirect.setUsage(StreamDrawUsage);
    g.setIndirect(this.indirect,[]);
    let firstIndex=0,baseVertex=0,base=0,subrange=sources.length;
    for (let j=0;j<sources.length;j++) {
      const source=sources[j],geometry=source.geometry;
      const ix=geometry.index!;
      const p=j*commandWords;
      this.words[p]=ix.count;
      this.words[p+1]=source.count;
      this.words[p+2]=firstIndex;
      this.words[p+3]=baseVertex;
      this.words[p+4]=base;
      index.set(ix.array,firstIndex);
      ix.array=short?empty16:empty32;
      firstIndex+=ix.count;
      baseVertex+=geometry.getAttribute('position').count;
      bounds.union(geometry.boundingBox!);
      const coverage=geometry.getAttribute('districtWeight') as InstancedBufferAttribute;
      const bands=trim&&source.instanceMatrix.count>1?
        new InstanceBands(source,this.words,subrange,j*commandBytes):undefined;
      if (bands) subrange+=entries(source.instanceMatrix.count);
      this.slots.push({source,coverage,page:this,byteOffset:j*commandBytes,bands,
        window:InstanceWindow.of(source),check:source.intersectsFrustum,
        matrixBase:base,matrixVersion:-1,coverageVersion:-1});
      base+=source.instanceMatrix.count;
      // Remove the superseded CPU-release request. The unparented records
      // retain their immutable box/centre and mutable transforms, not a
      // second GPU or CPU copy of the immutable geometry.
      geometry.dispose();
    }
    g.boundingBox=bounds;
    g.boundingSphere=bounds.getBoundingSphere(sphere);
    const draw=this.draw=new InstancedMesh(g,material,capacity*banks);
    draw.name='District range page '+serial+' / u'+(short?16:32);
    draw.userData.districtPage=true;
    draw.instanceMatrix.setUsage(StreamDrawUsage);
    draw.matrixAutoUpdate=draw.matrixWorldAutoUpdate=false;
    draw.castShadow=draw.receiveShadow=true;
    draw.frustumCulled=true;
    draw.intersectsFrustum=()=>true; // each source gets its original test
    draw.layers.mask=sources[0].layers.mask;
    this.sync();
    if(compact)this.compact=new CompactView(this);
    draw.onBeforeRender=(_r,_s,_c,_g,_m,group)=>{
      const range=group as unknown as Slice;
      if (!range?.offsets) throw Error('District submission lost its command range');
      this.nested.push(g.indirectOffset);
      g.indirectOffset=range.offsets;
    };
    draw.onAfterRender=(renderer,_s,_c,_g,_m,group)=>{
      const range=group as unknown as Slice;
      g.indirectOffset=this.nested.pop()!;
      // r187 does not know indirect GPU command contents, so it omits
      // Info.update for this branch. These CPU-authored lengths are exact.
      // Report every native command, not one draw per grouped submission.
      const info=renderer.info as unknown as {update:(mesh:Mesh,n:number,count:number)=>void};
      for (let i=0;i<range.offsets.length;i++) {
        const p=range.offsets[i]>>>2;
        info.update(draw,this.words[p],this.words[p+1]);
      }
    };
    g.addEventListener('dispose',()=>{
      this.indirect.dispose();
      for (const slot of this.slots) slot.source.dispose();
      this.nested.length=0;
    });
  }
  sync():void {
    const matrices=this.draw.instanceMatrix;
    let a=Infinity,b=0,c=Infinity,d=0,e=Infinity,f=0;
    for (let i=0;i<this.slots.length;i++) {
      const s=this.slots[i],mesh=s.source,m=mesh.instanceMatrix,w=s.coverage;
      const j=i*commandWords+1;
      if (this.words[j]!==mesh.count) {
        this.words[j]=mesh.count;
        if (j<e) e=j;
        f=j+1;
      }
      if (s.matrixVersion!==m.version) {
        const start=s.matrixBase*16;
        matrices.array.set(m.array,start);
        if (start<a) a=start;
        b=start+m.array.length;
        s.matrixVersion=m.version;
        m.clearUpdateRanges();
      }
      if (s.coverageVersion!==w.version) {
        const start=s.matrixBase;
        this.weights.array.set(w.array,start);
        if (start<c) c=start;
        d=start+w.array.length;
        s.coverageVersion=w.version;
        w.clearUpdateRanges();
      }
    }
    upload(matrices,this.matrixRange,a,b);
    upload(this.weights,this.weightRange,c,d);
    upload(this.indirect,this.commandRange,e,f);
  }
}

/** The ordered list is sorted once by Three's own stock opaque comparator.
 * The renderer's ordinary second sort is then idempotent: keys remain those
 * of each run's first item. No hand-recreated depth or tie-break rule. */
class RunPool {
  readonly groups:Slice[];
  constructor(n:number) {
    this.groups=Array.from({length:n},()=>({start:0,count:Infinity,materialIndex:0,offsets:[]}));
  }
  combine(items:DrawItem[],slots:Map<Object3D,Slot>,frustum:Frustum):void {
    let keep=0,used=0;
    let last:Slot|undefined;
    let previous:DrawItem|undefined;
    let offsets:number[]|undefined;
    for (let i=0;i<items.length;i++) {
      const item=items[i],slot=slots.get(item.object);
      if (slot) {
        if (!last||last.page!==slot.page||previous!.clippingContext!==item.clippingContext||
            previous!.groupOrder!==item.groupOrder||previous!.renderOrder!==item.renderOrder) {
          const draw=slot.page.draw;
          const range=this.groups[used++];
          offsets=range.offsets;
          offsets.length=0;
          item.object=draw;
          item.geometry=draw.geometry;
          item.group=range;
          items[keep++]=item;
        }
        if (slot.bands&&slot.page.draw.frustumCulled) slot.bands.append(offsets!,frustum);
        else offsets!.push(slot.page.compact?.select(slot,frustum)??slot.byteOffset);
      } else {
        items[keep++]=item;
      }
      previous=item;
      last=slot;
    }
    items.length=keep;
  }
}

export class DistrictPipeline extends StandardDrawingPipeline {
  private readonly sections=new Map<Object3D,StaticRanges>();
  private readonly crop=new Frustum();
  private readonly product=new Matrix4();
  private cropped=false;
  private reflected=false;
  private readonly cameras=new Map<Camera,LightEpoch>();
  private readonly cache=new Map<Object3D,CasterRecord>();
  private readonly pageByMesh=new Map<Object3D,Page>();
  private readonly bySource=new Map<Object3D,Slot>();
  private readonly byList=new WeakMap<CameraList,RunPool>();
  private readonly projected=new Vector4();
  private shadow?:LightEpoch;
  primary?:Camera;
  private expanded=false;
  history?:StableMaps;
  full?:CompleteDepth;
  rows?:SectionRows;
  constructor(shadows:Camera[],registered:Object3D[],readonly pages:Page[],readonly memoize:boolean) {
    super();
    for (const cam of shadows) this.cameras.set(cam,new LightEpoch(this.cameras.size));
    for (const node of registered) {
      const s=node as Mesh;
      if (!s.isMesh||s.matrixAutoUpdate||s.matrixWorldAutoUpdate||!s.matrixWorld.equals(identity)) continue;
      this.cache.set(s,new CasterRecord(s,this.cameras.size));
      if(submissionPolicy.slices||submissionPolicy.prepareSlices) {
        const bounds=StaticRanges.forMesh(s);
        if(bounds)this.sections.set(s,bounds);
      }
    }
    for (const page of pages) {
      this.pageByMesh.set(page.draw,page);
      for (const slot of page.slots) this.bySource.set(slot.source,slot);
    }
  }
  override begin(camera:Camera,context:unknown):void {
    super.begin(camera,context);
    this.expanded=false;
    this.shadow=this.renderer?.shadowMap.type===PCFShadowMap?this.cameras.get(camera):undefined;
    if (this.shadow) this.shadow.select(this._projScreenMatrix,camera);
    this.reflected=camera.name==='Wharf / tide mirror';
    this.cropped=this.reflected&&submissionPolicy.mirror&&
      scissorFrustum(this._projScreenMatrix,this.product,this.crop,camera,this.renderer?.getRenderTarget());
  }
  override project(...args:Parameters<StandardDrawingPipeline['project']>):void {
    // WebGPU Low only, only the reflected camera. Leave all world and
    // shadow lists alone. GL keeps its full reflected lights so those
    // objects use the same program family that warmed at the title.
    if(this.reflected&&submissionPolicy.cheapLights) {
      const lamp=args[0] as Object3D&{isLight?:boolean;isHemisphereLight?:boolean};
      if(lamp.isLight&&!lamp.isHemisphereLight&&!lamp.children.length)return;
    }
    super.project(...args);
  }
  override isCulled(o:Object3D,camera:Camera):boolean {
    if(this.reflected&&submissionPolicy.smallPixels>0&&o.frustumCulled&&!this._bundleDepth&&
       this.bySource.has(o)&&InstanceWindow.of(o as Mesh)?.subpixel(this._projScreenMatrix,
         camera.userData.nativeWidth,camera.userData.nativeHeight,submissionPolicy.smallPixels))return true;
    if(this.cropped&&o.frustumCulled&&!this._bundleDepth&&this.cache.has(o))
      return !o.intersectsFrustum(this.crop);
    if (this.shadow&&o.frustumCulled&&!this._bundleDepth) {
      const record=this.cache.get(o);
      if (record) {
        if (!o.castShadow) return true; // PCF excludes receivers
        if (this.memoize&&record.sameBinding()) return record.query(this.shadow,this._frustum);
      }
    }
    return super.isCulled(o,camera);
  }
  override pushRenderItem(list:Push[0],object:Push[1],geo:Push[2],material:Push[3],
    groupOrder:Push[4],z:Push[5],group:Push[6],clipping:Push[7]):void {
    const page=this.pageByMesh.get(object);
    if(this.reflected&&submissionPolicy.proxy&&!group) {
      const proxy=mirrorGeometry(object);
      if(proxy)return super.pushRenderItem(list,proxy,proxy.geometry,material,groupOrder,z,group,clipping);
    }
    if(!page&&submissionPolicy.slices&&!group&&!this._bundleDepth&&!cameraArray(list)) {
      const section=this.sections.get(object);
      const ranges=section?.select(list as CameraList,this.cropped?this.crop:this._frustum,material);
      if(ranges) {
        for(let i=0;i<ranges.size;i++)
          super.pushRenderItem(list,object,geo,material,groupOrder,z,ranges.groups[i],clipping);
        return;
      }
    }
    if (!page) return super.pushRenderItem(list,object,geo,material,groupOrder,z,group,clipping);
    const {camera}=list as CameraList;
    const force=!object.frustumCulled;
    const sorted=this.renderer?.sortObjects===true;
    const p=this.projected;
    for (let j=0;j<page.slots.length;j++) {
      const source=page.slots[j].source;
      if (this.shadow&&!source.castShadow) continue;
      if (!force&&(!source.visible||source.count===0||!source.layers.test(camera.layers)||
          this.isCulled(source,camera))) continue;
      if (sorted) {
        const centre=source.geometry.boundingSphere!.center;
        p.set(centre.x,centre.y,centre.z,1).applyMatrix4(source.matrixWorld).applyMatrix4(this._projScreenMatrix);
      }
      super.pushRenderItem(list,source,source.geometry,material,groupOrder,sorted?p.z:0,null,clipping);
      this.expanded=true;
    }
  }
  override finishRenderList(input:unknown):void {
    super.finishRenderList(input);
    const list=input as CameraList;
    if(this.history&&this.renderer?.shadowMap.type===PCFShadowMap&&list.scene===this.history.scene)
      this.history.prepare(list.camera,!!list.scene.overrideMaterial);
    // The outer render list can be consumed after both the mirror and
    // active shadows. Never reuse a scratch bank across those encoders.
    // Unknown cameras, array cameras, pre-warm and shadow overrides use
    // the original geometry in its original order.
    const lane=this.pages.length&&this.history&&list.scene===this.history.scene&&
      !list.scene.overrideMaterial&&!(list.camera as Camera&{isArrayCamera?:boolean}).isArrayCamera?
      list.camera===this.primary?1:this.reflected?2:0:0;
    const frustum=this.cropped?this.crop:this._frustum;
    if(lane) {
      const a=list.opaque;
      let end=0;
      for(let i=0;i<a.length;i++){
        const row=a[i];
        const window=PoseWindow.of(row.object);
        if(window&&!row.group&&window.mesh.geometry===row.geometry){
          const range=window.select(frustum,lane);
          if(range===false)continue;
          if(range)row.group=range;
        }
        a[end++]=row;
      }
      a.length=end;
    }
    if (!this.expanded) {
      this.full?.prepare(list);
      this.rows?.combine(list,this.renderer?.sortObjects===true);
      return;
    }
    if (this.renderer?.sortObjects) list.sort();
    let pool=this.byList.get(list);
    if (!pool) {
      pool=new RunPool(this.bySource.size);
      this.byList.set(list,pool);
    }
    if(lane)for(let i=0;i<this.pages.length;i++)this.pages[i].compact?.use(lane);
    pool.combine(list.opaque,this.bySource,frustum);
    if(lane)for(let i=0;i<this.pages.length;i++)this.pages[i].compact?.commit();
    this.expanded=false;
    this.full?.prepare(list);
    this.rows?.combine(list,this.renderer?.sortObjects===true);
  }
  override dispose():void {
    this.rows?.dispose();
    this.full?.dispose();
    this.sections.clear();
    this.cameras.clear();
    this.cache.clear();
    this.pageByMesh.clear();
    this.bySource.clear();
    super.dispose();
  }
}

function cameraArray(list:Push[0]):boolean {
  return ((list as CameraList).camera as Camera&{isArrayCamera?:boolean}).isArrayCamera===true;
}

export type Options={pages:boolean;memoize:boolean;trim?:boolean;primary?:Camera};
export function districtSubmission(renderer:WebGPURenderer,scene:Scene,root:Group,sources:Mesh[],options:Options) {
  const backend=renderer.backend as DeviceView;
  const previous=renderer.drawingPipeline;
  const eligible=REVISION==='187'&&
    (!!backend.isWebGPUBackend||(submissionPolicy.proxy&&!!backend.isWebGLBackend))&&
    previous?.constructor===StandardDrawingPipeline&&renderer.sortObjects;
  // GL can select the conservative render lists, never a storage page or
  // GPU indirect command. Neither a missing device nor a lacking backend
  // can enter the indirect-first-instance branch.
  const supported=eligible&&!!backend.isWebGPUBackend&&!!backend.device?.features.has('indirect-first-instance');
  const pages:Page[]=[];
  const registered=root.children.slice();
  const lights:Camera[]=[];
  scene.traverse(node=>{
    const caster=node as Object3D & {isSpotLight?:boolean;isDirectionalLight?:boolean;shadow?:{camera:Camera}};
    if (caster.castShadow&&(caster.isSpotLight||caster.isDirectionalLight)&&caster.shadow)
      lights.push(caster.shadow.camera);
  });
  if (supported&&options.pages) {
    const compact=!!options.primary&&!options.trim;
    const plans=planPages(sources,backend.device!.limits.maxBufferSize,compact?3:1);
    for (let i=0;i<plans.length;i++) {
      const plan=plans[i];
      const slots=plan.sources.reduce((n,m)=>n+entries(m.instanceMatrix.count),plan.sources.length);
      const trim=!!options.trim&&slots*commandBytes<=backend.device!.limits.maxBufferSize;
      const page=new Page(plan,i,trim,compact);
      for (const slot of page.slots) root.remove(slot.source);
      root.add(page.draw);
      releaseAfterUpload(page.draw.geometry);
      pages.push(page);
    }
  }
  let pipeline:DistrictPipeline|undefined;
  if (eligible&&(options.memoize||pages.length)) {
    pipeline=new DistrictPipeline(lights,registered,pages,options.memoize);
    pipeline.primary=options.primary;
    if(pages.length&&backend.isWebGPUBackend) {
      if(options.primary)pipeline.history=new StableMaps(scene,options.primary,root,registered,pages);
      pipeline.full=new CompleteDepth(root,pages);
    }
    renderer.drawingPipeline=pipeline;
  }
  // The district's emissive survey, bounds, run windows, page builder
  // and static range probes all consumed the original seven floats above.
  // Intern the exact words only now, before any GPU upload and warm-up.
  // Survey coverage and section ranges first, then replace only addresses.
  // Position, index, basis and every source float are bit-preserved.
  const finishStorage=packFinishes(root);
  const surfaceWords=finishStorage&&eligible?packSurfaceWords(root,renderer):undefined;
  if(surfaceWords&&pipeline?.full)
    pipeline.rows=SectionRows.create(root,renderer.backend as unknown as SectionDriver);
  const uploader=eligible?uniformPages(renderer.backend as unknown as GpuDriver):undefined;
  return {
    sync() {for (let i=0;i<pages.length;i++) pages[i].sync();},
    stats:()=>({supported,pages:pages.length,packed:pages.length?sources.length:0,
      optics:picture(),selection:{...submissionPolicy},pipeline:!!pipeline,finishStorage,
      surfaceWords:surfaceWords?.stats,uniformPages:uploader?.stats,sectionRows:pipeline?.rows?.stats,
      transfers:uploader?.packets,
      lights:lights.length,memoized:!!pipeline?.memoize,
      shadowReuse:pipeline?.history?.stats,fullDepth:pipeline?.full?.stats}),
    dispose() {
      if (pipeline&&renderer.drawingPipeline===pipeline) renderer.drawingPipeline=previous;
      surfaceWords?.dispose();
      pipeline?.dispose();
    }
  };
}
