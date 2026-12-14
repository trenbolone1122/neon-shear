import {
  Box3,BufferAttribute,BufferGeometry,Matrix4,Mesh,REVISION,Sphere,StaticDrawUsage,
  type Group,type Material,type Object3D,
} from 'three/webgpu';
import {releaseAfterUpload} from 'kiln-engine/render';
import type {CameraList,DrawItem} from './districtSubmission';

// A Press section has immutable, *world-space* positions. Once the
// surface table has been built it takes exactly two arrays to reproduce a
// vertex. Fold those arrays together, not the objects used by simulation,
// visibility, mirror admission, the light cache or the stable depth sort.
// No index is triangulated again and no position is assembled in a shader.
type Section=Mesh<BufferGeometry,Material>;
type Layout={mesh:Section;position:BufferAttribute;address:BufferAttribute;index:BufferAttribute};
type Plan={sources:Layout[];vertices:number;indices:number};
type Address={draw:Section;first:number;length:number};
type Range={start:number;count:number};
type Pass={drawIndexed(count:number,copies:number,first:number,base:number,instance:number):void};
type Info={update(mesh:Object3D,count:number,instances:number):void};
type Prepared={group:unknown;object:Object3D};
type Params={instanceCount:number;firstVertex:number;vertexCount:number};
export type SectionDriver={
  isWebGPUBackend:boolean;
  device:{limits:{maxBufferSize:number}};
  _draw(this:SectionDriver,object:Prepared,info:Info,context:unknown,pipeline:unknown,
    bindings:unknown,vertices:unknown,params:Params,pass:Pass,sets:unknown,camera?:number):void;
};
const origin=new Matrix4();
const droppedPosition=new Float32Array(0);
const droppedAddress=new Uint32Array(0);
const droppedShort=new Uint16Array(0);
const cpuBudget=256*1024*1024;

function layout(child:Object3D):Layout|undefined {
  const mesh=child as Section;
  if(mesh.constructor!==Mesh||!mesh.name.includes(' · ')||!mesh.receiveShadow||
     mesh.matrixAutoUpdate||mesh.matrixWorldAutoUpdate||!mesh.matrix.equals(origin)||
     !mesh.matrixWorld.equals(origin)||mesh.children.length||mesh.onBeforeRender!==Mesh.prototype.onBeforeRender||
     mesh.onAfterRender!==Mesh.prototype.onAfterRender||mesh.onBeforeShadow!==Mesh.prototype.onBeforeShadow||
     mesh.onAfterShadow!==Mesh.prototype.onAfterShadow)return;
  const g=mesh.geometry,m=mesh.material;
  if(!g||!m||Array.isArray(m)||m.transparent||('wireframe' in m&&m.wireframe)||
     (m.name!=='Alloy / Galvanic'&&m.name!=='Slab / fresh rain')||
     g.groups.length||g.indirect||g.drawRange.start||g.drawRange.count!==Infinity||
     !g.boundingBox||!g.boundingSphere||Object.keys(g.morphAttributes).length)return;
  const position=g.getAttribute('position'),address=g.getAttribute('districtAddresses'),index=g.index;
  if(!(position instanceof BufferAttribute)||!(address instanceof BufferAttribute)||
     !(index instanceof BufferAttribute)||g.getAttribute('normal')!==address||
     Object.keys(g.attributes).length!==3||position.itemSize!==3||address.itemSize!==2||
     index.itemSize!==1||!index.count||index.count%3||!position.count||position.count!==address.count||
     !(position.array instanceof Float32Array)||!(address.array instanceof Uint32Array)||
     !(index.array instanceof Uint32Array||index.array instanceof Uint16Array))return;
  for(const a of [position,address,index])
    if(a.normalized||a.usage!==StaticDrawUsage||a.array.length!==a.count*a.itemSize)return;
  return {mesh,position,address,index};
}

/** Source buffers need sole ownership: a shared BufferAttribute can belong
 * to a completely unrelated mesh which must still be uploaded on demand.
 * Refuse the optimisation rather than replacing even one aliased buffer. */
function plan(root:Group,max:number):Plan[] {
  const plans:Plan[]=[],seen=new Set<object>();
  const live:Plan[]=[];
  const edge=Math.min(max,cpuBudget);
  for(const child of root.children){
    const row=layout(child);
    if(!row)continue;
    const {mesh,index,position,address}=row,vertices=position.count,elements=index.count;
    if(vertices*12>edge||elements*4>edge)continue;
    for(const field of [position,address,index]) {
      if(seen.has(field))return [];
      seen.add(field);
    }
    let p=live.find(bucket=>{
      const head=bucket.sources[0].mesh;
      return head.material===mesh.material&&head.castShadow===mesh.castShadow&&
        head.layers.mask===mesh.layers.mask&&head.renderOrder===mesh.renderOrder&&
        (bucket.vertices+vertices)*12<=edge&&(bucket.indices+elements)*4<=edge;
    });
    if(!p){
      p={vertices:0,indices:0,sources:[]};
      plans.push(p);live.push(p);
    }
    p.sources.push(row);
    p.vertices+=vertices;p.indices+=elements;
  }
  const owners=new Set(plans.flatMap(p=>p.sources.map(s=>s.mesh)));
  let shared=false;
  root.traverse(o=>{
    const obj=o as Section,g=obj.geometry;
    if(!g||owners.has(obj))return;
    if(g.index&&seen.has(g.index))shared=true;
    for(const key in g.attributes)if(seen.has(g.attributes[key]))shared=true;
  });
  return shared?[]:plans.filter(p=>p.sources.length>1);
}

/** A run is a single renderer row and one or more native primitive
 * lists. The first list is an ordinary Three group. Extras follow where the
 * material, page, clipping, pass and ordering keys permit exact reuse of
 * the state it bound. Every camera owns its own list of runs. */
class OrderedSections {
  readonly materialIndex=0;
  start=0;
  count=0;
  readonly pairs:number[]=[];
  begin(first:number,length:number) {
    this.start=first;this.count=length;this.pairs.length=0;
  }
  extend(first:number,length:number):boolean {
    const list=this.pairs,n=list.length;
    if(!n&&first===this.start+this.count){this.count+=length;return true;}
    if(n&&first===list[n-2]+list[n-1]){list[n-1]+=length;return true;}
    list.push(first,length);
    return false;
  }
}

export class SectionRows {
  private readonly address=new Map<Object3D,Address>();
  private readonly groups=new WeakMap<CameraList,OrderedSections[]>();
  private readonly pages:Section[]=[];
  private readonly reset:()=>void;
  readonly stats={sections:0,pages:0,extraBytes:0,sourceRows:0,rows:0,adjacent:0};

  static create(root:Group,driver:SectionDriver):SectionRows|undefined {
    if(REVISION!=='187'||!driver.isWebGPUBackend||typeof driver._draw!=='function'||
       !Number.isSafeInteger(driver.device?.limits?.maxBufferSize))return;
    const plans=plan(root,driver.device.limits.maxBufferSize);
    if(plans.length)return new SectionRows(plans,driver);
  }

  private constructor(plans:Plan[],driver:SectionDriver) {
    for(const p of plans)this.pack(p);
    this.stats.pages=this.pages.length;
    this.stats.sections=this.address.size;
    // Narrow, device-local r187 hook, not a prototype change. Only the
    // tagged groups from this exact ABI may issue another indexed native
    // command. Three binds every pipeline, buffer, group and stencil state,
    // handles the readiness check and draws the ordinary first interval.
    // Keeping all extra calls inside draw() also preserves both Info and
    // the independent per-pass observer's submitted-triangle counters.
    const original=driver._draw;
    const submit:SectionDriver['_draw']=function(r,info,context,pipeline,bindings,vertices,params,pass,sets,camera) {
      original.call(this,r,info,context,pipeline,bindings,vertices,params,pass,sets,camera);
      const run=r.group;
      if(!(run instanceof OrderedSections)||!run.pairs.length)return;
      if(params.instanceCount!==1||params.firstVertex!==run.start||params.vertexCount!==run.count)
        throw Error('Ordered section draw parameters changed');
      const list=run.pairs;
      for(let i=0;i<list.length;i+=2) {
        pass.drawIndexed(list[i+1],1,list[i],0,0);
        info.update(r.object,list[i+1],1);
      }
    };
    driver._draw=submit;
    this.reset=()=>{if(driver._draw===submit)driver._draw=original;};
  }

  private pack(p:Plan) {
    const g=new BufferGeometry(),bounds=new Box3();
    const first=p.sources[0].mesh;
    const draw=new Mesh(g,first.material);
    draw.name='Ordered district · '+this.pages.length;
    draw.receiveShadow=first.receiveShadow;draw.castShadow=first.castShadow;
    draw.renderOrder=first.renderOrder;
    draw.layers.mask=first.layers.mask;
    draw.matrixAutoUpdate=draw.matrixWorldAutoUpdate=false;
    // Copy one stream at a time. Releasing the arrays does NOT invalidate
    // their saved counts, versions, boxes, or identities. StaticRanges has
    // already surveyed positions and retains its original interval keys.
    const pos=new Float32Array(p.vertices*3);
    let at=0;
    for(const s of p.sources){
      pos.set(s.position.array,at);at+=s.position.array.length;
      s.position.array=droppedPosition;
    }
    g.setAttribute('position',new BufferAttribute(pos,3));
    const address=new Uint32Array(p.vertices*2);
    at=0;
    for(const s of p.sources){
      address.set(s.address.array,at);at+=s.address.array.length;
      s.address.array=droppedAddress;
    }
    const packed=new BufferAttribute(address,2);
    g.setAttribute('districtAddresses',packed);g.setAttribute('normal',packed);
    const index=new Uint32Array(p.indices);
    let base=0;
    at=0;
    for(const s of p.sources) {
      const local=s.index.array,mesh=s.mesh;
      this.address.set(mesh,{draw,first:at,length:local.length});
      this.stats.extraBytes+=4*local.length-local.byteLength;
      // Offset by an exact integer; the page limit leaves ample headroom
      // for 32-bit addresses. No floating-point component is edited.
      for(let i=0;i<local.length;i++)index[at++]=local[i]+base;
      base+=s.position.count;
      s.index.array=local instanceof Uint16Array?droppedShort:droppedAddress;
      bounds.union(mesh.geometry.boundingBox!);
      // Cancel the no-longer-needed per-source CPU release registrations.
      mesh.geometry.dispose();
    }
    g.setIndex(new BufferAttribute(index,1));
    g.boundingBox=bounds;g.boundingSphere=bounds.getBoundingSphere(new Sphere());
    releaseAfterUpload(g);
    this.pages.push(draw);
  }

  /** Called after all pre-Z copies and normal, per-source range decisions.
   * Re-sort with the engine comparator, not an approximate material key.
   * Preserve the first ID, z and the relative order of every original
   * sample, even when a neighbouring draw uses the same depth value. */
  combine(list:CameraList,sorted:boolean):void {
    const items=list.opaque;
    if(!items.length)return;
    if(sorted)list.sort();
    let groups=this.groups.get(list);
    if(!groups){groups=[];this.groups.set(list,groups);}
    let keep=0,used=0;
    let last:DrawItem|undefined,run:OrderedSections|undefined;
    for(let i=0;i<items.length;i++) {
      const row=items[i],slot=this.address.get(row.object);
      if(!slot){last=undefined;run=undefined;items[keep++]=row;continue;}
      const range=row.group as Range|null;
      const offset=range?.start??0,length=range?.count??slot.length;
      if(offset<0||length<=0||offset+length>slot.length||offset%3||length%3)
        throw Error('District section range escaped its source');
      const first=slot.first+offset;
      this.stats.sourceRows++;
      if(run&&last&&last.object===slot.draw&&last.material===row.material&&
         last.groupOrder===row.groupOrder&&last.renderOrder===row.renderOrder&&
         last.clippingContext===row.clippingContext) {
        if(run.extend(first,length))this.stats.adjacent++;
        continue;
      }
      run=groups[used]??=new OrderedSections();
      used++;
      run.begin(first,length);
      row.object=slot.draw;row.geometry=slot.draw.geometry;row.group=run;
      items[keep++]=last=row;
    }
    this.stats.rows+=used;
    items.length=keep;
  }

  dispose():void {
    this.reset();this.address.clear();
    for(const mesh of this.pages)mesh.geometry.dispose();
    this.pages.length=0;
  }
}
