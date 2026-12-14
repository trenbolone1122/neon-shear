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
import {StaticRanges} from './staticRanges';
import {mirrorGeometry} from './mirrorSelection';
import {picture,submissionPolicy} from './picture';
import {packFinishes} from './finishAtlas';

type Push=Parameters<StandardDrawingPipeline['pushRenderItem']>;
type Mesh=InstancedMesh<BufferGeometry,Material>;
type DrawItem={
  id:number;object:Object3D;geometry:BufferGeometry;material:Material;
  groupOrder:number;renderOrder:number;z:number;group:unknown;clippingContext:unknown;
};
type CameraList={
  opaque:DrawItem[];camera:Camera;
  sort(opaque?:undefined,transparent?:undefined):void;
};
type Slice={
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
export function planPages(sources:readonly Mesh[],maxBufferSize:number):PagePlan[] {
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
        capacity*64>maxBufferSize) return [];
    let page=active[key];
    if (!page||(page.vertices+vertices)*16>maxBufferSize||
        (page.indices+idx.count)*bytes>maxBufferSize||(page.capacity+capacity)*64>maxBufferSize) {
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

/**
 * One shared index buffer, one set of vertex arrays, one pose stream and
 * one coverage stream. Each command's baseVertex leaves all source indices
 * intact, even when a uint16 page has far more than 65,535 total vertices.
 * firstInstance points at a fixed, non-overlapping subrange. A nested
 * oblique camera cannot clobber a command the primary encoder still needs.
 */
export class Page {
  readonly draw:Mesh;
  readonly slots:Slot[]=[];
  readonly indirect:IndirectStorageBufferAttribute;
  readonly words:Uint32Array;
  readonly weights:InstancedBufferAttribute;
  private readonly matrixRange={start:0,count:0};
  private readonly weightRange={start:0,count:0};
  private readonly commandRange={start:0,count:0};
  private readonly nested:Offsets[]=[];
  constructor(plan:PagePlan,serial:number,trim=false) {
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
    this.weights=new InstancedBufferAttribute(new Float32Array(capacity),1);
    this.weights.setUsage(StreamDrawUsage);
    g.setAttribute('districtWeight',this.weights);
    const cells=trim?sources.reduce((sum,m)=>sum+entries(m.instanceMatrix.count),0):0;
    this.words=new Uint32Array((sources.length+cells)*commandWords);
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
        matrixBase:base,matrixVersion:-1,coverageVersion:-1});
      base+=source.instanceMatrix.count;
      // Remove the superseded CPU-release request. The unparented records
      // retain their immutable box/centre and mutable transforms, not a
      // second GPU or CPU copy of the immutable geometry.
      geometry.dispose();
    }
    g.boundingBox=bounds;
    g.boundingSphere=bounds.getBoundingSphere(sphere);
    const draw=this.draw=new InstancedMesh(g,material,capacity);
    draw.name='District range page '+serial+' / u'+(short?16:32);
    draw.userData.districtPage=true;
    draw.instanceMatrix.setUsage(StreamDrawUsage);
    draw.matrixAutoUpdate=draw.matrixWorldAutoUpdate=false;
    draw.castShadow=draw.receiveShadow=true;
    draw.frustumCulled=true;
    draw.intersectsFrustum=()=>true; // each source gets its original test
    draw.layers.mask=sources[0].layers.mask;
    this.sync();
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
        else offsets!.push(slot.byteOffset);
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
  private expanded=false;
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
    if (!this.expanded) return;
    const list=input as CameraList;
    if (this.renderer?.sortObjects) list.sort();
    let pool=this.byList.get(list);
    if (!pool) {
      pool=new RunPool(this.bySource.size);
      this.byList.set(list,pool);
    }
    pool.combine(list.opaque,this.bySource,this._frustum);
    this.expanded=false;
  }
  override dispose():void {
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

export type Options={pages:boolean;memoize:boolean;trim?:boolean};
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
    const plans=planPages(sources,backend.device!.limits.maxBufferSize);
    for (let i=0;i<plans.length;i++) {
      const plan=plans[i];
      const slots=plan.sources.reduce((n,m)=>n+entries(m.instanceMatrix.count),plan.sources.length);
      const trim=!!options.trim&&slots*commandBytes<=backend.device!.limits.maxBufferSize;
      const page=new Page(plan,i,trim);
      for (const slot of page.slots) root.remove(slot.source);
      root.add(page.draw);
      releaseAfterUpload(page.draw.geometry);
      pages.push(page);
    }
  }
  let pipeline:DistrictPipeline|undefined;
  if (eligible&&(options.memoize||pages.length)) {
    pipeline=new DistrictPipeline(lights,registered,pages,options.memoize);
    renderer.drawingPipeline=pipeline;
  }
  // The district's emissive survey, bounds, run windows, page builder
  // and static range probes all consumed the original seven floats above.
  // Intern the exact words only now, before any GPU upload and warm-up.
  const finishStorage=packFinishes(root);
  return {
    sync() {for (let i=0;i<pages.length;i++) pages[i].sync();},
    stats:()=>({supported,pages:pages.length,packed:pages.length?sources.length:0,
      optics:picture(),selection:{...submissionPolicy},pipeline:!!pipeline,finishStorage,
      lights:lights.length,memoized:!!pipeline?.memoize}),
    dispose() {
      if (pipeline&&renderer.drawingPipeline===pipeline) renderer.drawingPipeline=previous;
      pipeline?.dispose();
    }
  };
}
