import * as THREE from 'three/webgpu';
import type { GameContext,RenderBinding } from 'kiln-engine';
import { createModelLoader, type ModelLoader, type RendererHost } from 'kiln-engine/render';
import type { EnemySpawn, EnemySize } from '../shared/contracts';
import { loadMotion,released,type MotionBank } from './capture';
import { buildIslands } from '../perf/islands';
import { compressedLaminates,type SurfaceSize } from '../perf/laminates';
import { pictures } from '../perf/picture';
import { parseTier } from '../perf/quality';
import { exactLaminates,sourceFor,surfaceRelease } from '../perf/textureSource';
export { buildIslands,crossFinish,SECTION_BLOCK } from '../perf/islands';

export type Context = GameContext<any, any, any>;
export interface Stage extends RenderBinding {
  scene: THREE.Scene;
  camera: THREE.PerspectiveCamera;
  host: RendererHost;
  pinned?: boolean;
}
export const roleNames = ['blade','gunner','leaper','sniper','shield','brute'] as const;
export type Role = (typeof roleNames)[number];
export const MAX_BONES = 32;
export const ROWS_PER_ACTOR = MAX_BONES * 2;
export const MAX_ACTIVE = 12;
export const MAX_DEBRIS = 144;
export const rootPath = 'assets/enemies/';
export function roleFor(spawn: Pick<EnemySpawn,'id'|'size'|'archetype'>): Role {
  const found = spawn.archetype.toLowerCase();
  if (spawn.size === 'big') return found === 'brute' || found === 'ram' || found === 'heavy'
    ? 'brute' : 'shield';
  if (found === 'blade' || found === 'leaper' || found === 'gunner' || found === 'sniper') return found;
  if (found === 'ranged') return 'gunner';
  return spawn.id % 4 === 3 ? 'leaper' : 'blade';
}

export type Triple = [number,number,number];
export interface Socket {
  name: string;
  parent: number;
  /** Root-relative rest pivot and parent-local rest translation. */
  bind: Triple;
  p: Triple;
  brk: string;
  brk_hp: number;
  brk_mass: number;
  brk_order: number;
  core: boolean;
  weak: boolean;
  /** Joint-local hurt ellipsoid: centre followed by half axes. */
  hurt: [number,number,number,number,number,number] | null;
  mount?: 'projector' | 'shield' | 'edge' | 'hammer' | 'grab';
  emit?: Triple;
  variant?: 1 | 2;
}
export interface Finish {
  name: string;
  class: 'metal' | 'rubber' | 'carbon' | 'paint' | 'chrome' | 'plastic' | 'glass' | 'field' | 'emissive';
  color: string;
  rough: number;
  metal: number;
  emissive: number;
  texture?: 'carbon'|'ceramic'|'alloy';
  wear?: number;
}
export interface Blueprint {
  version: 1;
  generation?: 'K19';
  layout?: 'WARDEN28';
  textureMetres?: number;
  uvScale?: number;
  role: Role;
  size: EnemySize;
  scale: number;
  seed: number;
  hp: number;
  joints: Socket[];
  materials: Finish[];
  meshes: {name:string; triangles:number; vertices:number; bytes:number; islands:number}[];
}
export interface Islands {
  readonly p: Float32Array;
  readonly indices: Uint32Array;
  readonly pieces: Uint32Array;
  /** Island local bounds (centre, half-extent), aligned to bind axes. */
  readonly boxes: Float32Array;
  /** Consecutive runs of at most SECTION_BLOCK original triangles.
   * Spatial rejection inside an intersected island may skip entire
   * strips. It must never reorder the surviving edges of a contour. */
  readonly blockFirst: Uint32Array;
  readonly blockBoxes: Float32Array;
  /** Per-solid source swatch and its cross-section treatment. */
  readonly finish: Uint8Array;
  readonly cross: Uint8Array;
  /** Inclusive start and exclusive end per bone. */
  readonly range: Uint32Array;
}
export interface Chassis {
  spec: Blueprint;
  index: Record<string,number>;
  geometry: THREE.BufferGeometry[];
  /** Bits 0..3 are published only once this tier may be submitted. Fully
   * resident inspection and authoring fixtures omit both readiness flags. */
  readyMask?: number;
  /** The encounter, not the renderer, waits on the complete fracture
   * accelerator, combat tiers and their GPU uploads. */
  combatReady?: boolean;
  /** Same Float32 hulls as rigidHulls(L0), shipped with the L2 manifest.
   * Do not shrink bounds to a proxy during a slow master transfer. */
  masterHulls?: Float32Array;
  motion?:MotionBank;
  islands: Islands;
  dispose(): void;
}

export function validate(spec: Blueprint, role: Role): Record<string,number> {
  if (spec.version !== 1 || spec.role !== role || spec.joints.length > MAX_BONES ||
    spec.meshes.length !== 3 || !spec.materials.length || spec.materials.length > 32) {
    throw new Error('Unrecognized shell manifest: ' + role);
  }
  const index: Record<string,number> = Object.create(null);
  for (let i=0; i<spec.joints.length; i++) {
    const j=spec.joints[i];
    if (j.parent >= i || (i > 0 && j.parent < 0) || j.name in index ||
      j.brk !== j.name || !(j.brk_mass > 0 && j.brk_hp > 0) ||
      (j.hurt && j.hurt.slice(3).some(v => v <= 0))) {
      throw new Error('Invalid break joint '+role+'/'+j.name);
    }
    for (let k=0;k<3;k++) {
      const parent = j.parent < 0 ? 0 : spec.joints[j.parent].bind[k];
      if (Math.abs(parent+j.p[k]-j.bind[k])>.0001) throw new Error('Rest mismatch: '+j.name);
    }
    index[j.name] = i;
  }
  for (const name of ['root','waist','head','core','hip_L','hip_R','knee_L','knee_R','ankle_L','ankle_R',
    'shoulder_L','shoulder_R','elbow_L','elbow_R','wrist_L','wrist_R']) {
    if (!(name in index)) throw new Error('Missing required joint '+name+' in '+role);
  }
  if (spec.size === 'big' && !index.armour) throw new Error('Unarmoured heavy '+role);
  return index;
}

async function loadChassis(loader: ModelLoader, spec: Blueprint): Promise<Chassis> {
  const index=validate(spec,spec.role);
  const geometry: THREE.BufferGeometry[]=[];
  let islands: Islands | undefined;
  try {
    for (let level=0;level<3;level++) {
      const item=spec.meshes[level];
      const file=await loader.load(rootPath+item.name);
      const mesh=file.scene.children[0] as THREE.Mesh;
      if (!mesh.isMesh) throw new Error('Expected one compressed primitive for '+item.name);
      const geo=mesh.geometry;
      geometry.push(geo);
      const raw=geo.getAttribute('position');
      const normal=geo.getAttribute('normal');
      const kit=geo.getAttribute('_kit');
      const rim=geo.getAttribute('_rim');
      if (!geo.index || !kit || !rim || raw.count!==item.vertices || geo.index.count!==item.triangles*3) {
        throw new Error('Shell attribute mismatch '+item.name);
      }
      // Normalized vec3 integers are not a portable WebGPU vertex format.
      // Decode the position once; pad the signed unit normal to an actual
      // four-channel attribute. All other packed channels stay normalized.
      const p=new Float32Array(raw.count*3);
      const high = spec.layout === 'WARDEN28';
      if (high && !geo.getAttribute('_st')) throw new Error('Missing metric UV on '+item.name);
      const normals=high?new Int16Array(raw.count*4):new Int8Array(raw.count*4);
      const maxN=high?32767:127;
      for (let i=0;i<raw.count;i++) {
        p[i*3]=raw.getX(i)*1.25;
        p[i*3+1]=raw.getY(i)*1.25+1;
        p[i*3+2]=raw.getZ(i)*1.25;
        normals[i*4]=Math.round(normal.getX(i)*maxN);
        normals[i*4+1]=Math.round(normal.getY(i)*maxN);
        normals[i*4+2]=Math.round(normal.getZ(i)*maxN);
      }
      geo.setAttribute('position',new THREE.BufferAttribute(p,3));
      geo.deleteAttribute('normal');
      const normalData=new THREE.BufferAttribute(normals,4,true);
      geo.setAttribute('_nrm',normalData);
      // Three's standard node material still reads geometry.normal while
      // constructing the tangent frame. Provide a normalized packed view.
      geo.setAttribute('normal',normalData);
      geo.boundingSphere=new THREE.Sphere(new THREE.Vector3(0,1,0),2.2);
      geo.boundingBox=null;
      if (level===0) {
        const spans=mesh.userData.spans ?? file.parser.json.meshes[0].extras.spans;
        islands=buildIslands(p,geo.index.array as Uint32Array,kit.array as Uint8Array,spans,spec.joints.length,spec.materials);
      }
      for (const m of Array.isArray(mesh.material)?mesh.material:[mesh.material]) m.dispose();
      mesh.removeFromParent();
    }
    if (!islands) throw new Error('No section data');
    return {spec,index,islands,geometry,dispose:()=>{ for (const g of geometry) g.dispose(); }};
  } catch (error) {
    for (const g of geometry) g.dispose();
    throw error;
  }
}

export const plies=['alloy','carbon','ceramic'] as const;
export const passes=['base','normal','orm','wear'] as const;
export type Pass = (typeof passes)[number];
export type Laminates=Record<Pass,THREE.DataArrayTexture|THREE.CompressedArrayTexture>;
/** The release index selects one immutable material representation per boot.
 * Worker-backed inputs retain the same transfer function, mip filter,
 * layer order, anisotropy and tiling as the original array renderer. */
async function loadLaminates(ctx: Context,size:SurfaceSize,renderer?:THREE.WebGPURenderer): Promise<Laminates> {
  const marker=surfaceRelease();
  const selected=sourceFor(ctx.flags.quality,size,marker);
  if(renderer&&selected.container==='ktx2')
    return compressedLaminates(ctx,renderer,selected.edge);
  // Keep private inspector URLs available only outside a sealed build.
  if(renderer&&marker===null&&new URLSearchParams(location.search).get('laminates')==='ktx2')
    return compressedLaminates(ctx,renderer,size);
  return exactLaminates(ctx,selected.edge,selected.container==='png'?'png':'webp');
}

/** The map stores an independent scratch mask in A, not opacity. Both
 * premultiplication and transfer-function conversion must stay disabled. */
async function loadEtching(ctx: Context): Promise<THREE.Texture> {
  const bytes=await ctx.assets.bytes(rootPath+'etch.png');
  const buffer=bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength) as ArrayBuffer;
  const pixels=await createImageBitmap(new Blob([buffer],{type:'image/png'}),{
    premultiplyAlpha:'none',colorSpaceConversion:'none',imageOrientation:'none',
  });
  const map=new THREE.Texture(pixels);
  map.name='watch.etch.xyz';
  map.colorSpace=THREE.NoColorSpace;
  map.wrapS=map.wrapT=THREE.RepeatWrapping;
  map.anisotropy=4;
  map.needsUpdate=true;
  return map;
}

type Supply={value?:Laminates;failure?:unknown;claimed:boolean;pending:Promise<void>};
const surfaceQueue=new WeakMap<Context,Supply>();
function surfaceSize(ctx:Context):SurfaceSize {
  const tier=parseTier(ctx.flags.quality);
  return pictures[tier==='auto'?'ultra':tier].surfaceSize;
}
/** Overlap texture setup with district creation. The first-person GLB
 * loader is disposed by this point; an inspection stage not taking this
 * early path continues to load its surfaces on demand. */
export function warmSurfaces(ctx:Context,renderer?:THREE.WebGPURenderer):void {
  if(surfaceQueue.has(ctx))return;
  const supply:Supply={claimed:false,pending:Promise.resolve()};
  surfaceQueue.set(ctx,supply);
  supply.pending=loadLaminates(ctx,surfaceSize(ctx),renderer).then(value=>{
    supply.value=value;
  },error=>{supply.failure=error;});
  ctx.scope.add(()=>{
    surfaceQueue.delete(ctx);
    void supply.pending.then(()=>{
      if(!supply.claimed&&supply.value)for(const t of Object.values(supply.value))t.dispose();
    });
  },'sentry / laminate bootstrap');
}

export class Foundry {
  readonly roster=new Map<Role,Chassis>();
  private etching: THREE.Texture | null=null;
  private plies: Laminates|null=null;
  get surfaces(): Laminates {
    if (!this.plies) throw new Error('No Warden material library');
    return this.plies;
  }
  get detail(): THREE.Texture {
    if (!this.etching) throw new Error('Etching map unavailable');
    return this.etching;
  }
  get(role: Role): Chassis {
    const result=this.roster.get(role);
    if (!result) throw new Error('Unloaded role '+role);
    return result;
  }
  async prepareSurfaces(ctx:Context,renderer?:THREE.WebGPURenderer):Promise<void> {
    const offered=surfaceQueue.get(ctx);
    if(!offered||offered.claimed) {
      this.plies=await loadLaminates(ctx,surfaceSize(ctx),renderer);
      return;
    }
    offered.claimed=true;
    await offered.pending;
    if(!offered.value)throw offered.failure??Error('Surface preparation failed');
    this.plies=offered.value;
    offered.value=undefined;
  }
  async load(ctx: Context,stage: Stage,roles: readonly Role[]=roleNames,rehearsal=false): Promise<void> {
    const loader=createModelLoader(stage.host.renderer,ctx.assets);
    try {
      ctx.assets.expect(roles.map(r=>rootPath+r+'.json'));
      const specs=await Promise.all(roles.map(r=>ctx.assets.json<Blueprint>(rootPath+r+'.json')));
      const banks=await Promise.all(specs.map(s=>!rehearsal&&released.includes(s.role)?loadMotion(ctx,s):undefined));
      for (const spec of specs) ctx.assets.expect(spec.meshes.map(m=>({url:rootPath+m.name,bytes:m.bytes})));
      if (specs.some(s=>s.layout==='WARDEN28')) {
        await this.prepareSurfaces(ctx,stage.host.renderer);
      }
      if (specs.some(s=>s.layout!=='WARDEN28')) this.etching=await loadEtching(ctx);
      // Two parallel decoders prevent a transient peak of six full
      // uncompressed meshes, GLTF parser buffers and CPU cut arrays.
      for (let i=0;i<specs.length;i+=2) {
        const batch=await Promise.allSettled(specs.slice(i,i+2).map(s=>loadChassis(loader,s)));
        for (let j=0;j<batch.length;j++) {
          const item=batch[j];
          if (item.status==='fulfilled') {
            item.value.motion=banks[i+j];
            this.roster.set(item.value.spec.role,item.value);
          }
        }
        for (const item of batch) if (item.status==='rejected') throw item.reason;
      }
    } catch (error) {
      this.dispose();
      throw error;
    } finally { loader.dispose(); }
  }
  dispose(): void {
    for (const a of this.roster.values()) a.dispose();
    this.roster.clear();
    if (this.plies) {
      for (const texture of Object.values(this.plies)) texture.dispose();
      this.plies=null;
    }
    if (this.etching) {
      this.etching.dispose();
      (this.etching.image as ImageBitmap).close();
      this.etching=null;
    }
  }
}
