/**
 * A depth prefix for the two Press material families on WebGPU. Its draws
 * borrow the colour draw's object, vertex positions, animation, instance
 * stream and exact same group offsets. The camera and mirror have separate
 * run pools. The original sorted colour records (and equal-depth tie order)
 * remain untouched. Do not request a global shader invariant: that would
 * change unrelated programs and produce different rounding on the GPU.
 */
import {EqualDepth,LessEqualDepth,NodeMaterial,NoBlending,FrontSide,
  type BufferGeometry,type Object3D,type Material,type Group,type Mesh} from 'three/webgpu';
import type {Page,CameraList,DrawItem,Slice} from './districtSubmission';
import {Skin} from '../world/fabricator';
import {coverageGate} from './coverage';
import {attribute,varying} from 'three/tsl';
interface Early {
  original:NodeMaterial;
  mask:NodeMaterial;
  rigid:boolean;
  page?:Page;
}
type DepthPool={
  items:DrawItem[];
  indirect:Slice[];
  warm:Set<Page>;
  owners:Map<Object3D,Map<Material,DrawItem>>;
};
function newPool():DepthPool {
  return {items:[],indirect:[],warm:new Set(),owners:new Map()};
}
/** Only these three skins use texture coverage in surfaces.ts. Preserve
 * the full ordinary mask on unknown values or on any mixed command. */
function solid(a:ArrayLike<number>,start:number,end:number) {
  if(!(start>=0&&end>start&&end*4<=a.length))return false;
  for(let j=start*4;j<end*4;j+=4) {
    const k=a[j];
    if(!Number.isInteger(k)||k<0||k>Skin.Bark||k===Skin.Decal||k===Skin.Streak||k===Skin.Floret)
      return false;
  }
  return true;
}
function onlyDepth(label:string) {
  const material=new NodeMaterial();
  material.name='Complete depth / '+label;
  material.colorWrite=false;
  material.depthTest=material.depthWrite=true;
  material.blending=NoBlending;
  material.fog=false;
  material.toneMapped=false;
  material.depthFunc=LessEqualDepth;
  material.side=FrontSide;
  return material;
}
export class CompleteDepth {
  private readonly position=onlyDepth('position');
  private readonly signed=onlyDepth('coverage');
  private readonly masks=new Map<NodeMaterial,NodeMaterial>();
  private readonly entries=new Map<BufferGeometry,Early>();
  private readonly rigid=new Map<Page,Uint8Array>();
  private readonly pools=new WeakMap<CameraList,DepthPool>();
  readonly stats={position:0,covered:0,mixed:0,draws:0,colours:0,folded:0,warmed:0};
  constructor(root:Group,pages:Page[]) {
    this.signed.maskNode=coverageGate(varying(attribute('districtWeight','float'),'districtCoverage'));
    for(const child of root.children) {
      const object=child as Mesh<BufferGeometry,Material>;
      const g=object.geometry,m=object.material as NodeMaterial;
      const a=g?.getAttribute('alloy');
      const page=pages.find(p=>p.draw===object);
      if(!a?.array||!g.index||!m?.isNodeMaterial||m.transparent||!m.depthWrite||!m.depthTest||
         m.side!==FrontSide||m.depthNode||m.vertexNode||m.positionNode||m.polygonOffset||
         m.alphaTest||m.alphaToCoverage||(!page&&!object.name.includes(' · ')))continue;
      if(m.name!=='Alloy / Galvanic'&&m.name!=='Slab / fresh rain')continue;
      // A material may be shared by several independent section meshes.
      // Register every one against its own layout, not only the first.
      let mask=this.masks.get(m);
      if(!mask) {
        if(m.depthFunc!==LessEqualDepth)continue;
        mask=onlyDepth('cutout '+m.name);
        mask.maskNode=m.maskNode;
        this.masks.set(m,mask);
        m.depthFunc=EqualDepth;
      }
      if(page) {
        const flags=new Uint8Array(page.compact?page.slots.length:page.words.length/5);
        for(const slot of page.slots){
          const offset=slot.byteOffset/20;
          const first=page.words[offset*5+3];
          flags[offset]=+solid(a.array,first,first+slot.source.geometry.getAttribute('position').count);
        }
        this.rigid.set(page,flags);
      }
      this.entries.set(g,{original:m,mask,page,rigid:!page&&solid(a.array,0,a.count)});
    }
    // With an unfamiliar material ABI the pass simply has no work.
  }
  /** Both signed endpoints cover every sample. A live dissolve must use
   * the exact rank expression and coordinates of the colour shader. */
  private choose(row:Early,group:unknown) {
    if(row.rigid)return this.position;
    const page=row.page;
    if(!page)return row.mask;
    const rigid=this.rigid.get(page)!;
    const offsets=(group as Slice).offsets;
    let dissolving=false;
    for(let i=0;i<offsets.length;i++) {
      const offset=offsets[i];
      // Compact commands repeat source shape, not necessarily source
      // firstInstance. Test the right master and its actual live weights.
      const source=page.compact?(offset/20)%page.slots.length:offset/20;
      if(!rigid[source])return row.mask;
      const k=offset>>>2,first=page.words[k+4];
      for(let n=0;n<page.words[k+1];n++)
        if(Math.abs(page.weights.array[first+n])!==1)dissolving=true;
    }
    return dissolving?this.signed:this.position;
  }
  private append(items:DrawItem[],pool:DepthPool,source:DrawItem,mask:NodeMaterial,
    index:number,page?:Page,force=false) {
    let grouped:Map<Material,DrawItem>|undefined;
    if(page&&!force) {
      grouped=pool.owners.get(source.object);
      if(!grouped){
        grouped=new Map();
        pool.owners.set(source.object,grouped);
      }
      const earlier=grouped.get(mask);
      if(earlier&&earlier.clippingContext===source.clippingContext) {
        const offsets=(earlier.group as Slice).offsets,add=(source.group as Slice).offsets;
        for(let i=0;i<add.length;i++)offsets.push(add[i]);
        this.stats.folded++;
        return index;
      }
    }
    if(!pool.items[index])pool.items[index]={...source};
    const duplicate=pool.items[index];
    Object.assign(duplicate,source);
    duplicate.groupOrder=-2147483647;
    duplicate.material=mask;
    if(grouped) {
      const range=pool.indirect[index]??={start:0,count:Infinity,materialIndex:0,offsets:[]};
      const from=(source.group as Slice).offsets;
      range.offsets.length=0;
      for(let j=0;j<from.length;j++)range.offsets.push(from[j]);
      duplicate.group=range;
      grouped.set(mask,duplicate);
    }
    items.push(duplicate);
    this.stats.draws++;
    return index+1;
  }
  prepare(list:CameraList) {
    if(!this.entries.size||list.scene?.overrideMaterial)return;
    const items=list.opaque;
    let pool=this.pools.get(list);
    if(!pool){pool=newPool();this.pools.set(list,pool);}
    pool.warm.clear();
    for(const group of pool.owners.values())group.clear();
    // Prefix records are appended now. Three sorts by groupOrder next.
    let index=0;
    const count=items.length;
    for(let i=0;i<count;i++){
      const source=items[i];
      const row=this.entries.get(source.geometry);
      if(!row||source.material!==row.original)continue;
      const mask=this.choose(row,source.group);
      if(mask===this.position)this.stats.position++;
      else if(mask===this.signed)this.stats.covered++;
      else this.stats.mixed++;
      this.stats.colours++;
      index=this.append(items,pool,source,mask,index,row.page);
      // Kiln reveals the real instance bindings and clears their culling
      // flags at compile time. Warm the signed dissolve even while all
      // weights currently equal one. Never substitute this draw for a
      // cutout or include geometry that has not established opacity.
      if(row.page&&!row.page.draw.frustumCulled&&mask===this.position&&!pool.warm.has(row.page)){
        index=this.append(items,pool,source,this.signed,index,undefined,true);
        pool.warm.add(row.page);
        this.stats.warmed++;
      }
    }
  }
  dispose() {
    for(const [source,mask] of this.masks){source.depthFunc=LessEqualDepth;mask.dispose();}
    this.position.dispose();
    this.signed.dispose();
    this.masks.clear();this.entries.clear();this.rigid.clear();
  }
}
