import {BufferAttribute,DataTexture,FloatType,NearestFilter,NoColorSpace,RGBAFormat,
  type BufferGeometry,type Group,type Mesh} from 'three/webgpu';
import * as shader from 'three/tsl';
import type {GraphicsTier} from './quality';

// Two four-component texels per record. The unused fourth pigment lane
// avoids a third dependent read at a row boundary. An exact, integral
// Float32 attribute covers the full two-dimensional grid. Seven source
// values are never rounded, clamped, normalised, or reinterpreted in
// shader arithmetic. Interpolation takes place AFTER vertex lookup.
const width=2048;
const rowShift=10;
const rowMask=(1<<rowShift)-1;
const maximum=2048*(1<<rowShift);
const words=(a:Float32Array)=>new Uint32Array(a.buffer,a.byteOffset,a.length);
const mix=(h:number,x:number)=>Math.imul(h^x,16777619);
const avalanche=(h:number)=>{
  h=Math.imul(h^(h>>>16),0x7feb352d);
  h=Math.imul(h^(h>>>15),0x846ca68b);
  return (h^(h>>>16))>>>0;
};
function hash(a:number,b:number,c:number,d:number,e:number,f:number,g:number) {
  return avalanche(mix(mix(mix(mix(mix(mix(mix(2166136261,a),b),c),d),e),f),g));
}

/** Intern on IEEE-754 bits. This deliberately distinguishes +0 and -0.
 * A colliding hash never determines equality, and input order defines
 * the output addresses independently of worker completion order. */
export class FinishAtlas {
  private slots=new Uint32Array(32768);
  private records=new Uint32Array(8*16384);
  entries=0;
  vertices=0;
  probes=0;
  private grow() {
    if(this.entries>=maximum)throw new Error('District material dictionary capacity exceeded');
    const next=new Uint32Array(this.slots.length*2);
    const mask=next.length-1,r=this.records;
    for(let n=0,p=0;n<this.entries;n++,p+=8) {
      let slot=hash(r[p],r[p+1],r[p+2],r[p+4],r[p+5],r[p+6],r[p+7])&mask;
      while(next[slot])slot=(slot+1)&mask;
      next[slot]=n+1;
    }
    const records=new Uint32Array(this.records.length*2);
    records.set(r);
    this.records=records;
    this.slots=next;
  }
  press(pigment:Float32Array,alloy:Float32Array) {
    const count=pigment.length/3;
    if(!Number.isInteger(count)||alloy.length!==4*count)throw Error('Mismatched material channels');
    const src=words(pigment),other=words(alloy),indices=new Float32Array(count);
    let prior=-8,r=this.records,slots=this.slots,mask=slots.length-1;
    for(let i=0,k=0,j=0;i<count;i++,k+=3,j+=4) {
      const a=src[k],b=src[k+1],c=src[k+2],d=other[j],e=other[j+1],f=other[j+2],g=other[j+3];
      if(prior>=0&&a===r[prior]&&b===r[prior+1]&&c===r[prior+2]&&
        d===r[prior+4]&&e===r[prior+5]&&f===r[prior+6]&&g===r[prior+7]) {
        indices[i]=prior>>>3;
        continue;
      }
      if(this.entries*8===r.length) {
        this.grow();r=this.records;slots=this.slots;mask=slots.length-1;
      }
      let slot=hash(a,b,c,d,e,f,g)&mask;
      while(slots[slot]) {
        const p=(slots[slot]-1)<<3;
        if(a===r[p]&&b===r[p+1]&&c===r[p+2]&&d===r[p+4]&&e===r[p+5]&&f===r[p+6]&&g===r[p+7])
          break;
        this.probes++;
        slot=(slot+1)&mask;
      }
      if(!slots[slot]) {
        const p=this.entries++<<3;
        slots[slot]=this.entries;
        r[p]=a;r[p+1]=b;r[p+2]=c;
        r[p+4]=d;r[p+5]=e;r[p+6]=f;r[p+7]=g;
      }
      const id=slots[slot]-1;
      indices[i]=id;
      prior=id<<3;
    }
    this.vertices+=count;
    return indices;
  }
  pixels() {
    const height=Math.max(1,Math.ceil(this.entries/(1<<rowShift)));
    const result=new Float32Array(width*height*4);
    words(result).set(this.records.subarray(0,this.entries*8));
    return {width,height,data:result};
  }
}

export type PackStyle='source'|'dictionary'|'normals'|'coordinates'|'combined';
type Binding={style:PackStyle;atlas?:DataTexture};
let packing:Binding={style:'source'};
type Coverage='all'|'reduced';
// Compile-time gate only. The release check can restrict the table to
// Medium and Low if the native nineteen-camera fingerprints disagree.
// Never expose a runtime switch: a live graph uses one vertex contract.
const dictionaryCoverage:Coverage='all';
export function dictionaryFor(tier:GraphicsTier,coverage:Coverage=dictionaryCoverage):boolean {
  return coverage==='all'||tier==='medium'||tier==='low';
}
export function installFinishes(tier:GraphicsTier):()=>void {
  return selectFinishPack(dictionaryFor(tier)?'dictionary':'source');
}
export function selectFinishPack(style:PackStyle) {
  const selected:Binding={style};
  if(style==='combined'||style==='dictionary') {
    const t=selected.atlas=new DataTexture(new Float32Array(8),2,1,RGBAFormat,FloatType);
    t.name='Sluice / full precision finishes';
    t.colorSpace=NoColorSpace;
    t.minFilter=t.magFilter=NearestFilter;
    t.generateMipmaps=false;
    t.flipY=false;
  }
  packing=selected;
  // Register with the boot scope before the first material is created.
  // Release also covers a failed district build; an older renderer cannot
  // dispose the newer graph's atlas during a device recovery.
  return ()=>release(selected);
}
/** Executed by the surface graph before district assembly. The DataTexture
 * is given its complete dimensions before warm-up, never resized live. */
export function finishNodes() {
  const {attribute,varying,uint,ivec2,textureLoad}=shader as Record<string,any>;
  if(!packing.atlas)return {a:attribute('alloy','vec4'),pigment:attribute('pigment','vec3')};
  const index=uint(attribute('finishRow','float'));
  const column=index.bitAnd(uint(rowMask)).shiftLeft(uint(1));
  const row=index.shiftRight(uint(rowShift));
  const read=(delta:number)=>textureLoad(packing.atlas,ivec2(column.add(uint(delta)),row));
  return {a:varying(read(1)),pigment:varying(read(0).xyz)};
}
export function packFinishes(root:Group) {
  const atlas=packing.atlas;
  if(!atlas)return;
  const dictionary=new FinishAtlas();
  const seen=new Set<BufferGeometry>();
  let draws=0;
  root.traverse(node=>{
    const g=(node as Mesh).geometry;
    if(!g||seen.has(g))return;
    const color=g.getAttribute('pigment'),style=g.getAttribute('alloy');
    if(!color&&!style)return;
    if(!color||!style||color.count!==style.count||color.itemSize!==3||style.itemSize!==4||
        !(color.array instanceof Float32Array)||!(style.array instanceof Float32Array))
      throw Error('Incompatible district surface: '+node.name);
    const index=dictionary.press(color.array,style.array);
    g.setAttribute('finishRow',new BufferAttribute(index,1));
    g.deleteAttribute('pigment');
    g.deleteAttribute('alloy');
    draws++;
    seen.add(g);
  });
  if(!draws)throw Error('No district surfaces qualified');
  const image=dictionary.pixels();
  atlas.image=image;
  atlas.needsUpdate=true;
  const {vertices,entries,probes}=dictionary;
  return {vertices,entries,probes,draws,original:vertices*28,packed:vertices*4+image.data.byteLength,
    texture:image.data.byteLength,style:packing.style};
}
function release(selected:Binding) {
  const texture=selected.atlas;
  selected.atlas=undefined;
  if(packing===selected)packing={style:'source'};
  texture?.dispose();
}
export function disposeFinishPack() { release(packing); }
