import {
  BufferAttribute,DataTexture,FloatType,NearestFilter,NoColorSpace,RGBAFormat,RGFormat,
  type BufferGeometry,type Group,type Mesh,type WebGPURenderer
} from 'three/webgpu';
import * as tsl from 'three/tsl';

// A pair of *addresses*, not quantized components:
//
//       31                22 21                                 0
//   x | finish row [ 9: 0] | normal row [three binary32 words]   |
//   y | finish row [19:10] | UV row     [two binary32 words]     |
//
// The dictionary for normal directions is separate from the UV dictionary.
// Thus neither side has to duplicate records just because of chart seams,
// hard corners, material changes or placement in a different district page.
// The vertex fetch itself is uint32x2; converting the two addresses through
// float32 or a normalized attribute here would lose the high bits.
const width=2048;
const shift=11;
const addressBits=2*shift;
const capacity=1<<addressBits;
const addressMask=capacity-1;
const fieldBits=32-addressBits;
const finishLimit=1<<(fieldBits*2);
const columnMask=width-1;
const binary=(v:Float32Array)=>new Uint32Array(v.buffer,v.byteOffset,v.length);
const round=(x:number)=>Math.ceil(x/width)*width;
const mix=(a:number,b:number)=>Math.imul(a^b,0x01000193);

function hash(a:number,b:number,c:number):number {
  let h=mix(mix(mix(0x811c9dc5,a),b),c);
  h=Math.imul(h^(h>>>16),0x7feb352d);
  h=Math.imul(h^(h>>>15),0x846ca68b);
  return (h^(h>>>16))>>>0;
}

/** Orientation and coordinate equality is word equality, including
 * negative zero. No epsilon, arithmetic reconstruction, normal
 * renormalization or object-identity comparisons are used here. */
export class WordDictionary {
  private entries_:number=0;
  private index:Uint32Array;
  private storage:Uint32Array;
  readonly stride:number;
  get entries(){return this.entries_;}
  constructor(readonly components:2|3,initial=4096) {
    if(!Number.isInteger(initial)||initial<1||(initial&(initial-1))||initial>capacity)
      throw Error('Invalid surface dictionary size');
    this.stride=components===2?2:4;
    this.index=new Uint32Array(initial*2);
    this.storage=new Uint32Array(initial*this.stride);
  }
  private grow():boolean {
    if(this.entries_===capacity)return false;
    const src=this.storage,stride=this.stride;
    const next=new Uint32Array(this.index.length*2);
    const mask=next.length-1;
    for(let i=0,k=0;i<this.entries_;i++,k+=stride) {
      let slot=hash(src[k],src[k+1],stride===4?src[k+2]:0)&mask;
      while(next[slot])slot=(slot+1)&mask;
      next[slot]=i+1;
    }
    this.index=next;
    const expanded=new Uint32Array(src.length*2);
    expanded.set(src);
    this.storage=expanded;
    return true;
  }
  /** Write into an uncommitted CPU page. A capacity miss returns false
   * before any geometry has been edited; the old vertex contract survives. */
  press(values:Float32Array,finishes:Float32Array,target:Uint32Array):boolean {
    const count=finishes.length;
    const width=this.components,stride=this.stride;
    const lane=width===3?0:1;
    if(values.length!==count*width||target.length!==count*2)
      throw Error('Unexpected district attribute dimensions');
    const src=binary(values);
    let index=this.index,mask=index.length-1,table=this.storage;
    let last=-1,prior=-1;
    for(let i=0,k=0,p=lane;i<count;i++,k+=width,p+=2) {
      const a=src[k],b=src[k+1],c=width===3?src[k+2]:0;
      const finish=finishes[i];
      if(width===3&&(!Number.isInteger(finish)||finish<0||finish>=finishLimit))return false;
      const high=lane?finish>>>fieldBits:finish;
      if(last>=0&&table[last]===a&&table[last+1]===b&&(width===2||table[last+2]===c)){
        target[p]=prior|(high<<addressBits);
        continue;
      }
      let slot=hash(a,b,c)&mask;
      while(index[slot]){
        const at=(index[slot]-1)*stride;
        if(table[at]===a&&table[at+1]===b&&(width===2||table[at+2]===c))break;
        slot=(slot+1)&mask;
      }
      if(!index[slot]) {
        if(this.entries_*stride===table.length) {
          if(!this.grow())return false;
          table=this.storage;
          index=this.index;
          mask=index.length-1;
          slot=hash(a,b,c)&mask;
          while(index[slot])slot=(slot+1)&mask;
        }
        const at=this.entries_++*stride;
        index[slot]=this.entries_;
        table[at]=a;table[at+1]=b;
        if(width===3)table[at+2]=c;
      }
      prior=index[slot]-1;
      last=prior*stride;
      target[p]=prior|(high<<addressBits);
    }
    return true;
  }
  pixels() {
    const length=round(Math.max(1,this.entries_));
    const data=new Float32Array(length*this.stride);
    binary(data).set(this.storage.subarray(0,this.entries_*this.stride));
    return {width,height:length/width,data};
  }
}

type Page={
  geometry:BufferGeometry;
  normal:Float32Array;
  uv:Float32Array;
  finishes:Float32Array;
  addresses:Uint32Array;
};
type Sheet=ReturnType<WordDictionary['pixels']>;
function build(pages:Page[],components:2|3) {
  // Execute each survey in a separate scope. An RGB dictionary with
  // millions of entries does not keep its hash slots alive for the UV
  // build. Large installations skip the first small rehashes.
  const table=new WordDictionary(components,pages.length>64?1<<20:4096);
  for(const p of pages) {
    if(!table.press(components===3?p.normal:p.uv,p.finishes,p.addresses))return;
  }
  return {entries:table.entries,image:table.pixels()};
}

function sheet(name:string,image:Sheet,normal:boolean) {
  const t=new DataTexture(image.data,image.width,image.height,normal?RGBAFormat:RGFormat,FloatType);
  t.name='District / binary32 '+name;
  t.minFilter=t.magFilter=NearestFilter;
  t.colorSpace=NoColorSpace;
  t.generateMipmaps=false;
  t.flipY=false;
  t.needsUpdate=true;
  return t;
}

/** Restore each channel at the renderer's attribute boundary, *before*
 * instancing, normal transforms, tangent-frame derivatives or interpolation.
 * The renderer uses this same context to build the shadow material. Never
 * insert a fragment-domain lookup into the camera graph only. */
function contextFor(renderer:WebGPURenderer,normals:DataTexture,coordinates:DataTexture) {
  const {attribute,textureLoad,uint,ivec2,varying}=tsl as Record<string,any>;
  const addresses=attribute('districtAddresses','uvec2');
  const entry=(word:any)=>{
    const index=word.bitAnd(uint(addressMask));
    return ivec2(index.bitAnd(uint(columnMask)),index.shiftRight(uint(shift)));
  };
  const normal=textureLoad(normals,entry(addresses.x)).xyz;
  const coordinate=varying(textureLoad(coordinates,entry(addresses.y)).xy);
  const finish=addresses.x.shiftRight(uint(addressBits))
    .bitOr(addresses.y.shiftRight(uint(addressBits)).shiftLeft(uint(fieldBits)));
  type Builder={geometry?:BufferGeometry};
  type Lookup=(name:string,builder:Builder)=>any;
  const context=(renderer as any).contextNode.value as {getAttribute?:Lookup};
  const prior=context.getAttribute;
  const restore:Lookup=(name,builder)=>{
    if(builder.geometry?.hasAttribute('districtAddresses')){
      if(name==='normal')return normal;
      if(name==='uv')return coordinate;
      if(name==='finishRow')return finish;
    }
    return prior?.(name,builder)??null;
  };
  context.getAttribute=restore;
  return ()=>{
    if(context.getAttribute===restore){
      if(prior)context.getAttribute=prior;
      else delete context.getAttribute;
    }
    normals.dispose();
    coordinates.dispose();
  };
}

export function packSurfaceWords(root:Group,renderer:WebGPURenderer) {
  const backend=renderer.backend as any;
  if(!backend.isWebGPUBackend||!backend.device?.limits||
      backend.device.limits.maxTextureDimension2D<width||!(renderer as any).contextNode?.value)return;
  const pages:Page[]=[],seen=new Set<BufferGeometry>();
  let invalid=false,vertices=0;
  root.traverse(o=>{
    const g=(o as Mesh).geometry;
    if(!g||seen.has(g)||!g.hasAttribute('finishRow'))return;
    seen.add(g);
    const normal=g.getAttribute('normal'),uv=g.getAttribute('uv'),finish=g.getAttribute('finishRow');
    if(!normal||!uv||normal.count!==finish.count||uv.count!==finish.count||
       normal.itemSize!==3||uv.itemSize!==2||finish.itemSize!==1||
       !(normal.array instanceof Float32Array)||!(uv.array instanceof Float32Array)||
       !(finish.array instanceof Float32Array)||normal.normalized||uv.normalized||finish.normalized||
       finish.count*8>backend.device.limits.maxBufferSize) {
      invalid=true;return;
    }
    pages.push({geometry:g,normal:normal.array,uv:uv.array,finishes:finish.array,
      addresses:new Uint32Array(finish.count*2)});
    vertices+=finish.count;
  });
  if(!vertices||invalid)return;
  const n=build(pages,3);
  if(!n)return;
  const u=build(pages,2);
  if(!u)return;
  const normals=sheet('normals',n.image,true);
  const coords=sheet('coordinates',u.image,false);
  const dispose=contextFor(renderer,normals,coords);
  for(const page of pages) {
    const g=page.geometry,attribute=new BufferAttribute(page.addresses,2);
    // The normal alias preserves Three's hasGeometryAttribute test on
    // instanced objects. Both names reference ONE buffer and only the
    // explicit uint32x2 node is a vertex input in generated shaders.
    g.setAttribute('districtAddresses',attribute);
    g.setAttribute('normal',attribute);
    g.deleteAttribute('uv');
    g.deleteAttribute('finishRow');
  }
  const textures=n.image.data.byteLength+u.image.data.byteLength;
  return {stats:{vertices,geometries:pages.length,normals:n.entries,coordinates:u.entries,
    textures,original:vertices*24,packed:vertices*8+textures,saved:vertices*16-textures},dispose};
}
