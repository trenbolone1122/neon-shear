/**
 * District engineering model. No render, HTML or physics-engine types here. Every dimension
 * in the model is a full dimension in metres. A site's station increases FORWARD, not along
 * local +Z. This convention is used for the route, the solid manifest, AI and the dressing.
 */
import { Rng } from 'kiln-engine/core';
import type { Run } from './suspension';
import type { LockAssembly } from './locks';
import { Layer, type AmbientEmitterSpot, type Checkpoint, type Encounter, type EnemySpawn,
  type GrappleNode, type KillVolume, type SurfaceInfo, type SurfaceKind, type SurfaceMaterial,
  type Vec3 } from '../shared/contracts';

export const V = (x = 0, y = 0, z = 0): Vec3 => ({ x, y, z });
export const plus = (v: Vec3, u: Vec3): Vec3 => V(v.x + u.x, v.y + u.y, v.z + u.z);
export const distance = (a: Vec3, b: Vec3) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
export const rad = Math.PI / 180;
export const solidMask = Layer.WorldSolid | Layer.WorldThin | Layer.Breakable;
export const movingMask = Layer.Player | Layer.EnemyBody | Layer.EnemyHurt | Layer.Projectile | Layer.Debris;
export const groups = (member: number, filter: number) => ((member << 16) | filter) >>> 0;

export const districts = [
  'Ion Wharf', 'Saffron Arcade', 'Pressure Locks', 'Railhead', 'Relay Roofs', 'Lift Stack',
  'The Long Sluice', 'Flux Foundry', 'The Hollow Sun', 'Porcelain Terrace', 'Dusk Array', 'The Last Dynamo',
] as const;
export const accents = [0x13efff, 0xff2868, 0x45fbfb, 0xff6425, 0x28d1ff, 0xff9430,
  0x14ffd7, 0xff4a1c, 0x66dbff, 0xe1faff, 0xff1392, 0xff8839];
export const cyan = 0x0df4ff, pink = 0xff0888, amber = 0xff7716, white = 0xbfeaff;
const linear = (v: number) => (v /= 255) <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
const tintCache = new Map<number, Vec3>();
export function tint(rgb: number): Vec3 {
  let color = tintCache.get(rgb);
  if (!color) {
    color = V(linear((rgb >> 16) & 255), linear((rgb >> 8) & 255), linear(rgb & 255));
    tintCache.set(rgb, color);
  }
  return color;
}

export type SectionType = 'pier' | 'deck' | 'bridge' | 'arena' | 'turn' | 'corridor' | 'station'
  | 'riser' | 'slide' | 'jump' | 'dash' | 'wall' | 'grapple' | 'surf' | 'finish';
export interface Frame { origin: Vec3; yaw: number; c: number; s: number }
export function frame(origin: Vec3, yaw: number): Frame {
  const c = Math.cos(yaw), s = Math.sin(yaw);
  return { origin, yaw, c: Math.abs(c) < 1e-8 ? 0 : c, s: Math.abs(s) < 1e-8 ? 0 : s };
}
export function at(f: Frame, x: number, y: number, station: number): Vec3 {
  return V(f.origin.x + f.c * x - f.s * station, f.origin.y + y, f.origin.z - f.s * x - f.c * station);
}
export function localX(f: Frame, x: number, z: number) {
  return (x - f.origin.x) * f.c - (z - f.origin.z) * f.s;
}
export function localStation(f: Frame, x: number, z: number) {
  return -(x - f.origin.x) * f.s - (z - f.origin.z) * f.c;
}
export function rangeBox(f: Frame, left: number, down: number, start: number, right: number, up: number, end: number) {
  const a = at(f, left, down, start), b = at(f, right, up, end);
  return { min: V(Math.min(a.x,b.x), a.y, Math.min(a.z,b.z)), max: V(Math.max(a.x,b.x), b.y, Math.max(a.z,b.z)) };
}

export interface Section extends Frame {
  id: number; district: number; type: SectionType; length: number; width: number; rise: number;
  distance: number; travel: number; turn: number; side: number; curve: number; branch: number;
  solids: Solid[]; checkpoints: number[]; node?: GrappleNode; encounter?: Encounter;
  end: Vec3; exitYaw: number; kill?: KillVolume; name: string;
}
export type Feature = 'base' | 'surface' | 'board' | 'gate' | 'ward' | 'grapple' | 'bank' | 'trough'
  | 'siding' | 'shell' | 'roof' | 'riser' | 'truss' | 'rail' | 'tower' | 'bridge' | 'housing' | 'prop'
  | 'rod' | 'beam' | 'awning' | 'facade' | 'frame' | 'lift' | 'signage' | 'utility' | 'duct' | 'track';
export interface TriangleShell {
  positions: Float32Array; indices: Uint32Array;
  /** The top face is first in the index array. These triangles share vertices, even on curves. */
  topCount: number;
}
export interface Solid extends Frame {
  id: number; section: number; feature: Feature; size: Vec3; surface: SurfaceInfo; layer: number;
  shape: 'box' | 'drum' | 'mesh' | 'limb'; geometry?: TriangleShell;
  /** Half a centreline in world metres, lower end to upper. Size on a
   * limb is the full axis-aligned envelope, not a vertical proxy pole. */
  limb?: {x:number;y:number;z:number;r:number};
  /** Optional ornament/prop variant id, including side information for mirrored parts. */
  variant: number;
  /** Steady colour for the body's material and highlights. */
  paint: number;
  /** False for facade pieces out of a walker's vertical band and for walk surfaces themselves. */
  obstacle: boolean;
  /** Only the mechanically opening centre plate of a combat exit. */
  movingLeaf?:boolean;
  /** A real, step-height solid top belonging to a raised service post. */
  walkway?:boolean;
  broken: boolean;
}
export interface Placement extends Frame {
  section: number; type: string; ownerId: number; variation: number; tint: number;
  /** Spin about local +Z in radians per world second. The collector
   * fits inside a rigid closed annulus whose hole stays open. */
  axial?:number;
  /** Resident mechanical lift in metres. The collision and every level of the
   * visual master read this same state; an LOD transition never resets travel. */
  motion?: {lift:number;stroke:number};
  /** Signal faces are pre-installed like other props, not added at unlock time. */
  active?: {on:boolean};
}
export interface Beacon {
  position:Vec3;tint:number;strength:number;range:number;section:number;ownerId?:number;
  /** Sky and indirect bounce samples never have an image of their own. */
  diffuseOnly?:boolean;
}
export interface Fork {
  name: string; section: number; startId: number; endId: number; length: number;
  launch: Vec3; touchdown: Vec3; waypoints: Vec3[]; pieces: number[];
}
export interface Station extends Checkpoint { distance: number; section: number }
export class District {
  readonly rng: Rng;
  readonly sections: Section[] = [];
  readonly solids: Solid[] = [];
  readonly branches: Fork[] = [];
  readonly props: Placement[] = [];
  readonly locks:LockAssembly[]=[];
  readonly signals=new Map<number,{on:boolean}>();
  readonly breakableProps = new Map<number,Placement>();
  readonly lamps: Beacon[] = [];
  readonly projectors: {position:Vec3;target:Vec3;rgb:number;power:number;angle:number;range:number;mist:number}[]=[];
  readonly wiring: Run[] = [];
  readonly checkpoints: Station[] = [];
  readonly grappleNodes: GrappleNode[] = [];
  readonly killVolumes: KillVolume[] = [];
  readonly enemySpawns: EnemySpawn[] = [];
  readonly encounters: Encounter[] = [];
  readonly ambientSpots: AmbientEmitterSpot[] = [];
  readonly boundsMin = V(Infinity,Infinity,Infinity);
  readonly boundsMax = V(-Infinity,-Infinity,-Infinity);
  length = 0;
  constructor(readonly seed: number) { this.rng = new Rng(seed); }
  unpowered(owner:number) {
    return this.solids[owner-1].broken || this.signals.get(owner)?.on===false;
  }

  /** The only way into the solid list. Never infer a collider from a render LOD. */
  add(section: Section, feature: Feature, p: Vec3, size: Vec3, kind: SurfaceKind, material: SurfaceMaterial,
    paint: number, yaw = section.yaw, variant = 0, owner?: number): Solid {
    const layer = kind === 'breakable' ? Layer.Breakable :
      (kind === 'grate' || kind === 'rail' || kind === 'pipe') ? Layer.WorldThin : Layer.WorldSolid;
    const id = this.solids.length + 1;
    const surface: SurfaceInfo = {
      ownerId: owner ?? id, kind, material, wallRunnable: kind === 'wallRun',
      tint: tint(kind === 'wallRun' ? pink : accents[section.district]),
    };
    const obstacle = kind !== 'floor' && kind !== 'grate' && kind !== 'surfRamp' &&
      feature !== 'shell' && feature !== 'roof' && feature !== 'truss';
    const solid: Solid = { ...frame(p,yaw), id, section: section.id, feature, size, surface, layer,
      shape: 'box', variant, paint, obstacle, broken: false };
    this.solids.push(solid);
    section.solids.push(solid);
    return solid;
  }

  block(q: Section, feature: Feature, x: number, y: number, s: number, w: number, h: number, d: number,
    kind: SurfaceKind = 'wall', material: SurfaceMaterial = 'metal', paint = 0x334559, variant = 0): Solid {
    return this.add(q, feature, at(q,x,y,s), V(w,h,d), kind, material, paint, q.yaw, variant);
  }
  emitter(q: Section, kind: AmbientEmitterSpot['kind'], x: number, y: number, s: number, color: number, scale = 1, normal = V(0,1,0)) {
    this.ambientSpots.push({ id: this.ambientSpots.length, kind, position: at(q,x,y,s), normal, scale, tint: tint(color) });
  }
  light(q: Section, x: number, y: number, s: number, rgb: number, strength: number, range: number,ownerId?:number) {
    this.lamps.push({ position: at(q,x,y,s), tint: rgb, strength, range, section: q.id,ownerId });
  }
  spill(q:Section,x:number,y:number,s:number,rgb:number,strength:number,range:number) {
    this.lamps.push({position:at(q,x,y,s),tint:rgb,strength,range,section:q.id,diffuseOnly:true});
  }
  spot(q:Section,x:number,y:number,s:number,a:number,b:number,c:number,
    rgb:number,power:number,angle:number,range:number,mist:number) {
    this.projectors.push({position:at(q,x,y,s),target:at(q,a,b,c),rgb,power,angle,range,mist});
  }
}

export const bank = {
  angle: 54, span: 6.8, throat: 1.32, entry: 6.6, thickness: 0.74, cuts: 32,
} as const;
export const bankGrade = Math.tan(bank.angle * rad);
export const bankOffset = (q: Section, t: number) => q.curve * Math.sin(Math.PI * t) ** 2;
export const bankLow = (q: Section, t: number) => -bank.entry + (q.rise + bank.entry) * t;

/** A closed, positively wound swept slab, with no duplicate verts, zero-area edges or breaks
 * in adjacency. The edges of the two banks and the V drain share the exact same samples. */
export function sweep(q: Section, cuts: number, thickness: number, cross: (u: number) => [Vec3, Vec3]): TriangleShell {
  const points: number[] = [], top: number[] = [], side: number[] = [];
  for (let i = 0; i <= cuts; i++) {
    const [a,b] = cross(i / cuts);
    points.push(a.x,a.y,a.z, b.x,b.y,b.z, a.x,a.y-thickness,a.z, b.x,b.y-thickness,b.z);
    if (!i) continue;
    const t = (i-1) * 4;
    // +local X cross -local Z = +Y
    top.push(t,t+1,t+5, t,t+5,t+4);
    side.push(t+2,t+7,t+3, t+2,t+6,t+7,
      t,t+4,t+6, t,t+6,t+2,
      t+1,t+3,t+7, t+1,t+7,t+5);
  }
  const k = cuts * 4;
  side.push(0,2,3, 0,3,1, k,k+3,k+2, k,k+1,k+3);
  if (q.length < 0.01 || thickness <= 0) throw new Error('Invalid slab: ' + q.name);
  return { positions: new Float32Array(points), indices: new Uint32Array(top.concat(side)), topCount: top.length / 3 };
}

export function surfPoint(q: Section, x: number, u: number) {
  return at(q, x + bankOffset(q,u), bankLow(q,u) + bankGrade * Math.max(0, Math.abs(x) - bank.throat/2), q.length * u);
}
export const isGap = (type: SectionType) => type === 'jump' || type === 'dash' || type === 'wall' || type === 'grapple';
