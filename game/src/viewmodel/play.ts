import * as T from 'three/webgpu';
import type {RendererHost} from 'kiln-engine/render';
import type {GameContext} from 'kiln-engine';
import {contentDigest} from '../perf/contentDigest';
import {installedTier} from '../perf/quality';
import type {MotionDeck} from './motion';
import {PlayGate} from './playGate';

type Context=GameContext<any,any,any>;
// The approved play pack is a build input, never a URL or an in-session
// quality override. Ordinary builds include that pack. Use "master" when
// comparing the exact rendering optimisations against a full-mesh control.
// Vite folds the unused alternative away; only one play pack is distributed.
const edition=import.meta.env.VITE_SHEAR_FIT??'play1600-uv-view-sharp';
const chosen=edition==='play1600-uv-view-sharp'
  ? {preset:'play1600-uv-view-sharp',triangles:1600000,
      digest:'11d88d7ccd04945282712fa466fc984433d759e7b37c42f5cd5db6e2218766e5'}
  : edition==='play1000-uv-view'
    ? {preset:'play1000-uv-view',triangles:1000000,
        digest:'546f9556bd61b92bbde4d11ced96844ff922c0506cc31d6dabc1ab2e544df5a4'}
    : undefined;
type Surface=(input:T.MeshStandardMaterial,region:'hand'|'braid')=>T.MeshPhysicalNodeMaterial;
type Driver={
  isWebGPUBackend?:boolean;
  device?:{
    features:{has(name:string):boolean};
    pushErrorScope(type:'out-of-memory'|'validation'):void;
    popErrorScope():Promise<unknown>;
  };
};
const getDevice=(host:RendererHost)=>(host.renderer.backend as unknown as Driver).device;

type Packet={file:string;sha256:string;bytes:number};
type Mip={level:number;edge:number;offset:number;bytes:number;sha256:string};
type Sheet=Packet&{
  id:'hand'|'braid';width:number;height:number;format:string;
  levels:number;mips:Mip[];originalBC7:string;flipY:boolean;mipOrder:string;
};
type IndexShape={
  id:'left'|'right'|'braid';source:string;material:string;map:'hand'|'braid';vertices:number;
  triangles:number;retained:number;offset:number;bytes:number;indexSha:string;
  sha:Record<'position'|'normal'|'uv'|'index',string>;
};
type PlaySpec={
  version:1;preset:string;protocol:string;index:Packet&{type:string};
  original:number;untouched:number;play:number;hands:number;katana:number;
  rows:IndexShape[];normals:Sheet[];
};
type Panel=T.Mesh<T.BufferGeometry,T.Material>;
type Replacement={
  mesh:Panel;master:T.BufferGeometry;look:T.Material;
  fitted:T.BufferGeometry;surface:T.MeshPhysicalNodeMaterial;
};
const rootPath='assets/foreground/';
const handName='tendon_carbon_armour';
const braidName='katana_tripo_wrap';
const byteView=(data:ArrayBufferView)=>{
  if(!(data.buffer instanceof ArrayBuffer))throw Error('Shared geometry is not an immutable fit input');
  return new Uint8Array(data.buffer,data.byteOffset,data.byteLength);
};
async function hashPlay(data:ArrayBufferView) {
  return Array.from(await contentDigest(byteView(data)),b=>b.toString(16).padStart(2,'0')).join('');
}
async function requireDigest(data:ArrayBufferView,expected:string,where:string) {
  if(await hashPlay(data)!==expected)throw Error('Changed play binding: '+where);
}
async function fetchPlay(ctx:Context,item:Packet) {
  if(!/^play-(?:index\.bin|hand\.bc7|braid\.bc7)$/.test(item.file))throw Error('Unlisted play payload');
  const data=await ctx.assets.bytes(rootPath+item.file);
  if(data.length!==item.bytes)throw Error('Incomplete play payload');
  await requireDigest(data,item.sha256,item.file);
  return data;
}
export function canFit(host:RendererHost,lab:boolean):boolean {
  const tier=installedTier('ultra');
  if(!chosen||lab||(tier!=='high'&&tier!=='medium'))return false;
  const driver=host.renderer.backend as unknown as Driver;
  return driver.isWebGPUBackend===true&&driver.device?.features.has('texture-compression-bc')===true;
}
function validateFit(spec:PlaySpec) {
  if(spec.version!==1||spec.protocol!=='three-r187-play'||!chosen||spec.preset!==chosen.preset||spec.play!==chosen.triangles||
     spec.index.type!=='uint32le'||spec.index.file!=='play-index.bin'||spec.original!==6161828||
     spec.play!==spec.hands+spec.katana||spec.play!==spec.untouched+spec.index.bytes/12||
     spec.untouched!==239576||spec.rows.length!==3||spec.normals.length!==2||
     spec.normals.map(i=>i.id).sort().join('/')!=='braid/hand'||
     spec.rows.map(i=>i.id).sort().join('/')!=='braid/left/right'||
     new Uint8Array(Uint32Array.of(1).buffer)[0]!==1)
    throw Error('Alternate geometry targets an incompatible rig');
  let offset=0;
  for(const row of [...spec.rows].sort((a,b)=>a.offset-b.offset)) {
    const braid=row.id==='braid';
    if(!Number.isInteger(row.retained)||row.retained<1||row.retained>row.triangles||
       row.offset!==offset||row.bytes!==row.retained*12||row.material!==(braid?braidName:handName)||
       row.map!==(braid?'braid':'hand'))throw Error('Invalid play layout '+row.id);
    offset+=row.bytes;
  }
  if(offset!==spec.index.bytes)throw Error('Unclaimed alternate triangle ranges');
}
async function playNormal(source:T.MeshStandardMaterial,spec:Sheet,bytes:Uint8Array) {
  const t=source.normalMap as T.CompressedTexture|null;
  if(!t?.isCompressedTexture||t.format!==36492||t.mapping!==T.UVMapping||t.flipY||t.anisotropy!==8||
     t.image.width!==4096||t.image.height!==4096||t.mipmaps?.length!==13||
     source.normalScale.x!==1||source.normalScale.y!==-1)
    throw Error('Master normal binding does not match the fitted convention');
  if(spec.width!==4096||spec.height!==4096||spec.levels!==13||spec.mips.length!==13||
     spec.bytes!==22369648||spec.format!=='BC7_UNORM'||spec.flipY||spec.mipOrder!=='base-first'||
     spec.file!=='play-'+spec.id+'.bc7')throw Error('Invalid BC7 fit declaration');
  const original=new Uint8Array(spec.bytes);
  let at=0;
  const chain=spec.mips.map((m,i)=>{
    const before=t.mipmaps![i];
    const edge=4096>>i,size=Math.ceil(edge/4)**2*16;
    if(!before||before.width!==edge||before.height!==edge||before.data.byteLength!==size||
       m.edge!==edge||m.bytes!==size||m.level!==i||m.offset!==at)throw Error('Changed mip chain');
    original.set(byteView(before.data),at);
    at+=size;
    return {width:edge,height:edge,data:bytes.subarray(m.offset,at)};
  });
  if(at!==spec.bytes)throw Error('Wrong terminal blocks');
  await requireDigest(original,spec.originalBC7,spec.id+' master BC7');
  const dst=new T.CompressedTexture(chain,4096,4096,t.format,t.type,t.mapping,
    t.wrapS,t.wrapT,t.magFilter,t.minFilter,t.anisotropy,t.colorSpace);
  dst.name=t.name+' / fitted';
  dst.flipY=t.flipY;dst.channel=t.channel;dst.premultiplyAlpha=t.premultiplyAlpha;
  dst.center.copy(t.center);dst.repeat.copy(t.repeat);dst.offset.copy(t.offset);
  dst.matrix.copy(t.matrix);dst.matrixAutoUpdate=t.matrixAutoUpdate;
  dst.rotation=t.rotation;dst.generateMipmaps=false;dst.needsUpdate=true;
  return dst;
}

/** The alternate index is a view over the same immutable position, normal,
 * UV, skeleton and skin-weight objects. The two fitted 4096 normal chains
 * are derived from that very source rig. Never resample a channel during
 * a change of pose. Both versions are prepared and drawn before the title.
 */
export class PlaySwitch {
  private readonly parts:Replacement[]=[];
  private readonly looks=new Map<string,T.MeshPhysicalNodeMaterial>();
  private readonly normals:T.CompressedTexture[]=[];
  private readonly gate=new PlayGate();
  private alternate=false;
  private transitions=0;
  private constructor(readonly info:PlaySpec) {}
  static async bind(ctx:Context,root:T.Object3D,sources:Map<string,T.MeshStandardMaterial>,
    makeSurface:Surface) {
    if(!chosen)throw Error('Fitted foreground pack not installed');
    const files=['play.json','play-index.bin','play-hand.bc7','play-braid.bc7'];
    ctx.assets.expect(files.map(k=>rootPath+k));
    const raw=await ctx.assets.bytes(rootPath+'play.json');
    await requireDigest(raw,chosen.digest,'manifest');
    const spec=JSON.parse(new TextDecoder().decode(raw)) as PlaySpec;
    validateFit(spec);
    const [data,...tiles]=await Promise.all([spec.index,...spec.normals].map(x=>fetchPlay(ctx,x)));
    const out=new PlaySwitch(spec);
    try{
      for(let i=0;i<spec.normals.length;i++){
        const sheet=spec.normals[i];
        const name=sheet.id==='hand'?handName:braidName;
        const gltf=sources.get(name);
        if(!gltf)throw Error('Cannot match the master normal namespace');
        const normal=await playNormal(gltf,sheet,tiles[i]);
        out.normals.push(normal);
        const input=gltf.clone();
        input.normalMap=normal;
        // The TSL closure captures the source tangent map. Swapping a
        // field after carbon() is NOT equivalent to building it here.
        let skin:T.MeshPhysicalNodeMaterial;
        try {skin=makeSurface(input,sheet.id);}
        finally {input.dispose();}
        out.looks.set(name,skin);
        if(skin.map!==gltf.map||skin.normalMap!==normal||skin.aoMap!==gltf.aoMap||
           skin.roughnessMap!==gltf.roughnessMap||skin.metalnessMap!==gltf.metalnessMap||
           skin.emissiveMap!==gltf.emissiveMap)throw Error('Unexpected alternate texture binding');
      }
      const candidates:Panel[]=[];
      let tris=0,meshes=0;
      root.traverse(o=>{
        const mesh=o as Panel;
        if(!mesh.isMesh)return;
        meshes++;
        tris+=mesh.geometry.index!.count/3;
        if(out.looks.has(mesh.material.name))candidates.push(mesh);
      });
      if(tris!==spec.original||meshes!==22||candidates.length!==3)throw Error('Changed fitted rig');
      const pending=new Set(spec.rows);
      for(const mesh of candidates) {
        const g=mesh.geometry,index=g.index!,look=mesh.material;
        const proof=await hashPlay(g.attributes.position.array);
        const row=spec.rows.find(x=>x.sha.position===proof);
        const surface=out.looks.get(look.name)!;
        if(!row||!pending.delete(row)||row.material!==look.name||index.count!==3*row.triangles||
           !(index.array instanceof Uint32Array)||g.attributes.position.count!==row.vertices||
           g.groups.length||g.drawRange.start!==0||g.drawRange.count!==Infinity||
           look.side!==surface.side||look.type!==surface.type)throw Error('Master geometry mismatch');
        if(row.id!=='braid'&&(!(mesh as T.SkinnedMesh).isSkinnedMesh||
           (mesh as T.SkinnedMesh).skeleton.bones.length!==64))throw Error('Missing skeleton');
        // Skin index promotion and normalized weights are owned by the
        // original loader and backend. Neither can be replaced here.
        for(const k of ['normal','uv','index'] as const)
          await requireDigest(k==='index'?index.array:g.attributes[k].array,row.sha[k],row.id+' '+k);
        const indices=new Uint32Array(data.buffer,data.byteOffset+row.offset,row.retained*3);
        await requireDigest(indices,row.indexSha,row.id+' triangles');
        for(let j=0;j<indices.length;j++)if(indices[j]>=row.vertices)throw Error('Out of bounds fit');
        const copy=new T.BufferGeometry();
        copy.name=g.name+' / fitted';
        for(const [name,attribute] of Object.entries(g.attributes))copy.setAttribute(name,attribute);
        copy.morphAttributes=g.morphAttributes;
        copy.morphTargetsRelative=g.morphTargetsRelative;
        copy.boundingBox=g.boundingBox;
        copy.boundingSphere=g.boundingSphere;
        copy.setIndex(new T.BufferAttribute(indices,1));
        out.parts.push({mesh,master:g,look,fitted:copy,surface});
      }
      if(pending.size)throw Error('Unmatched alternate surface');
      return out;
    }catch(error){out.dispose();throw error;}
  }
  set(play:boolean) {
    if(play===this.alternate)return;
    for(const part of this.parts){
      part.mesh.geometry=play?part.fitted:part.master;
      part.mesh.material=play?part.surface:part.look;
    }
    this.alternate=play;
    this.transitions++;
  }
  advance(deck:MotionDeck,alpha:number) {
    this.set(this.gate.select(deck,alpha));
  }
  stats() {
    return {preset:this.info.preset,play:this.alternate,transitions:this.transitions,
      weight:this.gate.weight,stable:this.gate.stableDraws,
      submitted:this.alternate?this.info.play:this.info.original};
  }

  /** On allocation or validation failure, release only the optional
   * resources. The resident original has already completed warm-up. GPU
   * device loss is handled by the normal host recovery path instead.
   */
  async warm(host:RendererHost,draw:()=>Promise<unknown>) {
    const device=getDevice(host);
    if(!device)throw Error('Fitted foreground requires a live WebGPU renderer');
    device.pushErrorScope('out-of-memory');
    device.pushErrorScope('validation');
    try {
      this.set(true);
      for(const texture of this.normals)host.renderer.initTexture(texture);
      await draw();
    } finally {
      const validation=device.popErrorScope();
      const memory=device.popErrorScope();
      const errors=await Promise.all([validation,memory]);
      if(errors.some(Boolean))throw Error('Optional foreground upload failed');
    }
  }
  dispose() {
    this.set(false);
    for(const {fitted} of this.parts){
      for(const field of Object.keys(fitted.attributes))fitted.deleteAttribute(field);
      fitted.morphAttributes={};
      fitted.dispose();
    }
    for(const look of this.looks.values())look.dispose();
    for(const normal of this.normals)normal.dispose();
    this.parts.length=0;this.looks.clear();this.normals.length=0;
  }
}
