import type {AnyRecord} from './marks';

type Resident={
  name:string;kind:'texture'|'geometry';bytes:number;parts:Record<string,number>;
  description:string;owners:number;cpuBytes?:number;cpuParts?:Record<string,number>;
};
type TextureSpec={
  name:string;width:number;height:number;depth:number;levels:number;samples:number;
  format:string;dimension:string;
};

/**
 * A short view can pin the entire source allocation. Count full backing
 * stores once even if L2 and L3 use distinct Attribute objects, multiple
 * vertex channels share an interleaved array, or a material reuses the
 * same raw pixels as another one. Do not assume 'buffer.size' implies
 * a retained CPU copy: Kiln can drop static arrays after GPU upload.
 * Null arrays, closed bitmaps, image decoder surfaces, the asset cache and
 * independent gameplay state are deliberately outside this byte count.
 */
export class CpuAllocations {
  private readonly seen=new Set<ArrayBufferLike>();
  readonly groups:Record<string,number>={};
  total=0;
  add(a:ArrayBufferView|undefined,bucket:string) {
    if (!a||!ArrayBuffer.isView(a)||!a.buffer.byteLength||this.seen.has(a.buffer)) return 0;
    this.seen.add(a.buffer);
    const size=a.buffer.byteLength;
    this.total+=size;
    this.groups[bucket]=(this.groups[bucket]||0)+size;
    return size;
  }
}

/** Logical allocation size in bytes, excluding driver-private tiling,
 * alignment and compression. Count all array layers and generated mips.
 * Three.Info uses an estimate; raw staging byteLength is still less useful
 * because ImageBitmap exposes no byteLength at all.
 */
export function textureBytes(s:TextureSpec):number|null {
  const texel:Record<string,number>={
    r8unorm:1,r8uint:1,r8snorm:1,r8sint:1,rg8unorm:2,rg8uint:2,r16float:2,depth16unorm:2,
    rgba8unorm:4,'rgba8unorm-srgb':4,rgba8uint:4,rgba8snorm:4,rgba8sint:4,
    bgra8unorm:4,'bgra8unorm-srgb':4,r32float:4,rg16float:4,depth32float:4,depth24plus:4,
    'depth24plus-stencil8':4,rg11b10ufloat:4,rgb10a2unorm:4,rgb9e5ufloat:4,
    rgba16float:8,rg32float:8,rgba32float:16,rgba16uint:8,rgba16sint:8,
  };
  let bytes=0;
  for (let mip=0;mip<s.levels;mip++) {
    const w=Math.max(1,s.width>>mip),h=Math.max(1,s.height>>mip);
    const layers=s.dimension==='3d'?Math.max(1,s.depth>>mip):s.depth;
    const count=layers*s.samples;
    if (texel[s.format]) bytes+=w*h*count*texel[s.format];
    else if (s.format.startsWith('bc')) {
      // BC1/4 are 8-byte blocks; BC2/3/5/6/7 are 16-byte blocks.
      const block=/^bc[14]-/.test(s.format)?8:16;
      bytes+=Math.ceil(w/4)*Math.ceil(h/4)*block*count;
    } else return null;
  }
  return bytes;
}

export function residency() {
  const textures=new Map<object,TextureSpec>();
  const owners=new Map<object,AnyRecord>();
  const unknown:TextureSpec[]=[];
  function created(native:AnyRecord,descriptor:AnyRecord) {
    if (!native) return;
    textures.set(native,{
      name:String(descriptor.label||''),width:native.width,height:native.height,
      depth:native.depthOrArrayLayers,levels:native.mipLevelCount,samples:native.sampleCount,
      format:native.format,dimension:native.dimension,
    });
  }
  function named(resource:AnyRecord,native:AnyRecord) {
    const entry=textures.get(native);
    if (entry) {
      if (resource.name) entry.name=resource.name;
      owners.set(native,resource);
    }
  }
  function removed(native:AnyRecord) {
    textures.delete(native);
    owners.delete(native);
  }
  function finish(view:AnyRecord) {
    const backend=view.host.renderer.backend;
    if (!backend.isWebGPUBackend) return {supported:false};
    const all:Resident[]=[],meshes=new Map<object,Resident>(),buffers=new Set<object>();
    const cpu=new CpuAllocations();
    let foreground=false;
    const visit=(object:AnyRecord)=>{
      const g=object.geometry;
      if (!g) return;
      let group=meshes.get(g);
      if (!group) {
        group={name:object.name||g.name||'geometry '+g.id,kind:'geometry',bytes:0,parts:{},
          description:(object.material?.name||object.type)+' / '+(g.index?.count??g.attributes.position?.count??0)+' elements',
          owners:0,cpuBytes:0,cpuParts:{}};
        meshes.set(g,group);
        all.push(group);
      }
      group.owners++;
      const add=(label:string,attr:any)=>{
        if (!attr) return;
        const owner=attr.isInterleavedBufferAttribute?attr.data:attr;
        const buffer=backend.get(owner).buffer;
        const warden=group!.name.startsWith('Warden / ');
        const cut=warden&&group!.name.endsWith(' / L0')&&(label==='position'||label==='index');
        const retained=cpu.add(owner.array,cut?'warden-cut':warden?'warden-other':foreground?'view':'district');
        if (retained) {
          group!.cpuBytes!+=retained;
          group!.cpuParts![label]=(group!.cpuParts![label]||0)+retained;
        }
        // One buffer can provide multiple attributes, have both a signed
        // and normalized view, or be drawn by numerous instances.
        if (!buffer||buffers.has(buffer)) return;
        buffers.add(buffer);
        group!.parts[label]=(group!.parts[label]||0)+buffer.size;
        group!.bytes+=buffer.size;
      };
      for (const name in g.attributes) add(name,g.attributes[name]);
      add('index',g.index);add('indirect',g.indirect);add('instances',object.instanceMatrix);
      add('instanceColor',object.instanceColor);
      for (const key in g.morphAttributes)
        for (const attr of g.morphAttributes[key]) add('morph:'+key,attr);
    };
    view.scene.traverse(visit);
    foreground=true;
    view.vm.scene.traverse(visit);
    for (const [native,item] of textures) {
      const bytes=textureBytes(item);
      if (bytes===null) {unknown.push(item);continue;}
      const {width:w,height:h,depth:d,levels,samples,format}=item;
      const texture=owners.get(native);
      const bucket=item.name.startsWith('warden.')?'warden-pixels':'pixels';
      let cpuBytes=cpu.add(texture?.image?.data,bucket);
      if (texture?.mipmaps) for (const mip of texture.mipmaps) cpuBytes+=cpu.add(mip?.data,bucket);
      all.push({name:item.name||'unnamed target',kind:'texture',bytes,parts:{},owners:1,cpuBytes,
        description:[w,h,d].join('×')+' '+format+' ×'+levels+' mips ×'+samples+' samples'});
    }
    textures.clear();
    owners.clear();
    const byKind=(name:string)=>all.reduce((s,r)=>s+(r.kind===name?r.bytes:0),0);
    all.sort((a,b)=>b.bytes-a.bytes);
    return {
      supported:true,scope:'GPUBuffer.size for unique resident geometry buffers; GPUTexture dimensions and format for live intercepted allocations. Excludes driver-private alignment and unrelated resources.',
      geometryBytes:byKind('geometry'),textureBytes:byKind('texture'),unknown,all,
      cpu:{scope:'Unique ArrayBuffer.byteLength behind scene vertex, index, image data and mip views. Excludes other gameplay state, decoded image bitmaps and asset cache. Not a GC estimate.',
        bytes:cpu.total,groups:cpu.groups}
    };
  }
  return {created,named,removed,finish};
}
