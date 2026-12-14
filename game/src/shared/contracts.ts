// Shared contract between the world, the player/viewmodel and the enemies/VFX parts.
// Types only: no renderer, no DOM, no engine imports, so every part and every test can use it.
// Change only by agreement with the orchestrator (see BRIEF.md section 6).
// Units: metres, seconds, radians. Y is up. Right-handed. Colours are linear RGB 0..1.

export interface Vec3 { x: number; y: number; z: number }
export interface Quat { x: number; y: number; z: number; w: number }

/** Binding movement numbers. The world generator sizes every gap against these. */
export const MOVE = {
  capsuleRadius: 0.35, capsuleHeight: 1.8, eyeHeight: 1.62, crouchHeight: 1.0,
  gravity: 26, runSpeed: 8, skateMax: 15, surfCap: 60, jumpSpeed: 8.7, stepUp: 0.4,
  /** Ground is walkable when normal.y >= this (slope under 45.57 degrees); steeper is a surf ramp. */
  walkableNormalY: 0.7,
  dashDistance: 12, dashTime: 0.18,
  wallMinSpeed: 6, wallRunMaxTime: 2.4, wallRunGravityScale: 0.18, wallRunMinFaceHeight: 2.6,
  grappleRange: 32, attackReach: 3.4, attackLunge: 5,
} as const;

/** Rapier collision groups (membership bits). Filters are built from these by each part. */
export const Layer = {
  /** Everything the player and enemies cannot pass through. */
  WorldSolid: 1 << 0,
  /** Rails, cables, grates: block bodies, ignored by camera probes. */
  WorldThin: 1 << 1,
  Player: 1 << 2,
  /** Enemy movement capsule. */
  EnemyBody: 1 << 3,
  /** Per-part hurt volumes the blade tests against. */
  EnemyHurt: 1 << 4,
  /** Detached parts and prop fragments (collide with world only). */
  Debris: 1 << 5,
  /** Checkpoints, kill volumes, encounter triggers (sensors). */
  Trigger: 1 << 6,
  Projectile: 1 << 7,
  /** World props the blade can cut. */
  Breakable: 1 << 8,
} as const;

/** What a surface is for. Stored per collider by the world and returned by surface queries. */
export type SurfaceKind =
  | 'floor' | 'surfRamp' | 'wallRun' | 'wall' | 'glass' | 'grate' | 'rail' | 'pipe' | 'sign'
  | 'water' | 'conveyor' | 'breakable' | 'kill';
export type SurfaceMaterial = 'concrete' | 'metal' | 'glass' | 'plastic' | 'neon' | 'wetAsphalt' | 'carbon' | 'flesh' | 'energy';

export interface SurfaceInfo {
  kind: SurfaceKind;
  material: SurfaceMaterial;
  /** True when the player may wall-run on it (flat, tall enough, free of obstacles). */
  wallRunnable: boolean;
  /** Emissive tint of nearby neon, used by effects to colour sparks and decals. */
  tint: Vec3;
  /** Stable id of the world object the collider belongs to. */
  ownerId: number;
}

export interface Checkpoint { id: number; position: Vec3; yaw: number; radius: number; order: number }
export interface GrappleNode { id: number; position: Vec3; range: number }
export interface KillVolume { id: number; min: Vec3; max: Vec3 }
export type EnemySize = 'small' | 'big';
export interface EnemySpawn {
  id: number; position: Vec3; yaw: number; size: EnemySize;
  /** Encounter this spawn belongs to; an encounter wakes when the player crosses its trigger. */
  encounter: number;
  /** Suggested archetype (blade grunt, gunner, shield heavy, ...); the enemy part may remap. */
  archetype: string;
  /** Patrol loop on the nav surface, empty for a stationary post. */
  patrol: Vec3[];
  /**
   * Optional world -> AI positioning hints, validated by the world against the dressed geometry
   * (on the nav surface, clear of props). All are world-space positions.
   */
  /** A spot behind solid cover that blocks player line of sight. */
  cover?: Vec3;
  /** The spot beside `cover` from which the enemy can lean out and fire. */
  peek?: Vec3;
  /** A raised firing position with long sight lines (sniper and gunner posts). */
  perch?: Vec3;
}
export interface Encounter { id: number; triggerMin: Vec3; triggerMax: Vec3; checkpoint: number; arenaMin: Vec3; arenaMax: Vec3 }

/** A hook where effects may attach permanent emitters (steam vents, sparks, rain splashes, holograms). */
export interface AmbientEmitterSpot { id: number; kind: 'steam' | 'sparks' | 'drip' | 'hologram' | 'fan' | 'neonFlicker' | 'rainSheet' | 'embers' | 'petals'; position: Vec3; normal: Vec3; scale: number; tint: Vec3 }

export interface RayHit { hit: boolean; distance: number; point: Vec3; normal: Vec3; surface: SurfaceInfo | null; colliderHandle: number }

/** Provided by the world part. Colliders live in the single shared Rapier world. */
export interface WorldApi {
  readonly seed: number;
  /** The shared Rapier world (typed loosely here to keep this file engine-free). */
  readonly physicsWorld: unknown;
  readonly rapier: unknown;
  readonly boundsMin: Vec3; readonly boundsMax: Vec3;
  readonly playerStart: Checkpoint;
  readonly checkpoints: readonly Checkpoint[];
  readonly grappleNodes: readonly GrappleNode[];
  readonly killVolumes: readonly KillVolume[];
  readonly enemySpawns: readonly EnemySpawn[];
  readonly encounters: readonly Encounter[];
  readonly ambientSpots: readonly AmbientEmitterSpot[];
  surfaceOf(colliderHandle: number): SurfaceInfo | null;
  raycast(origin: Vec3, dir: Vec3, maxDist: number, layers: number): RayHit;
  /** Height of the walkable surface under a point, or null over the void. The one height source. */
  groundHeight(x: number, z: number, fromY: number): number | null;
  /** Grid/graph path on walkable surfaces for enemies; empty when unreachable. */
  findPath(from: Vec3, to: Vec3, agentRadius: number): Vec3[];
  /** True if the straight walk between two points stays on walkable ground. */
  walkable(from: Vec3, to: Vec3, agentRadius: number): boolean;
  /** Tell the world a breakable prop was cut so it swaps to its broken state. */
  breakProp(ownerId: number, cut: CutEvent): boolean;
  /** Ambient light probe: average neon colour and intensity at a point, for lighting dynamic objects. */
  sampleAmbient(p: Vec3): { color: Vec3; intensity: number };
  /** 0 = dry, 1 = standing water: the same puddle mask the ground shader uses, for settled petals, splashes and footsteps. */
  groundWetness?(x: number, z: number): number;
}

export type MoveState = 'skate' | 'surf' | 'wallrun' | 'air' | 'grapple' | 'slide' | 'dash' | 'dead';

/** The blade's swept volume for one fixed step: two segments (previous and current blade pose). */
export interface BladeSweep {
  active: boolean;
  prevBase: Vec3; prevTip: Vec3; base: Vec3; tip: Vec3;
  /** Unit normal of the cutting plane and the travel direction of the edge. */
  planeNormal: Vec3; edgeDir: Vec3;
  /** Which authored attack this is, e.g. 'slashR', 'slashL', 'overhead', 'stab', 'spin', 'dashCut'. */
  attack: string;
  /** Rises by one per swing so a target is cut at most once per swing. */
  swingId: number;
}

export interface CutEvent {
  swingId: number; attack: string; point: Vec3; planeNormal: Vec3; edgeDir: Vec3;
  /** Blade speed at the contact point, m/s. */
  speed: number;
  /** Direction from the attacker's eye to the contact, for knock-back and "from behind" tests. */
  from: Vec3;
}

/** Provided by the player part. */
export interface PlayerApi {
  readonly position: Vec3;        // capsule centre
  readonly eye: Vec3;
  readonly velocity: Vec3;
  readonly forward: Vec3;         // camera forward
  readonly yaw: number; readonly pitch: number;
  readonly state: MoveState;
  readonly speed: number;         // horizontal speed
  readonly alive: boolean;
  readonly slowMo: number;        // 1 = normal time, lower while dash-aiming
  readonly blade: BladeSweep;
  /** World-space blade base and tip this frame, for trails and edge effects. */
  readonly bladeBase: Vec3; readonly bladeTip: Vec3;
  /** True while a deflect/parry window is open; projectiles hitting the blade are returned. */
  readonly deflecting: boolean;
  kill(cause: 'projectile' | 'melee' | 'void' | 'laser' | 'explosion', from: Vec3): void;
  respawn(at: Checkpoint): void;
  /** Camera kick/shake request from combat and effects. */
  impulse(kind: 'hit' | 'kill' | 'bigKill' | 'deflect' | 'land' | 'explosion', strength: number): void;
}

export interface EnemyView {
  id: number; size: EnemySize; archetype: string; position: Vec3; alive: boolean; alert: boolean;
  /** Horizontal radius, in world metres, of the posed body used for player separation. */
  radius?: number;
  /** Standing height, in world metres, of the posed body used for player separation. */
  height?: number;
  /**
   * Signed world-space distance in metres from `point` to the nearest attached, posed hull of this enemy
   * (negative = inside). Writes the outward surface normal into `normal`. Used by the player capsule and the
   * camera so the view can never enter an enemy body, alive, staggered or mid-attack. `alpha` is the render
   * interpolation factor (0..1) between the previous and current fixed tick, so the queried hull matches the
   * pose that is actually drawn; omitted = the current tick.
   */
  clearance?(point: Vec3, normal: Vec3, alpha?: number): number;
}

/** Provided by the enemy part. */
export interface EnemyApi {
  readonly alive: number;
  list(): readonly EnemyView[];
  /** Tests the blade sweep against every hurt volume; applies break damage; returns what was cut. */
  resolveBlade(sweep: BladeSweep, attackerEye: Vec3): CutResult[];
  /** Nearest living enemy inside a cone from the eye, for the attack lunge. */
  nearestInCone(eye: Vec3, forward: Vec3, maxDist: number, halfAngle: number): EnemyView | null;
  resetEncounter(encounter: number): void;
  resetAll(): void;
}
export interface CutResult { enemyId: number; part: string; killed: boolean; armourBroken: boolean; event: CutEvent }

/** Names every part may emit. The VFX part implements all of them, pooled and pre-warmed. */
export type VfxName =
  | 'bladeTrail' | 'bladeSparks' | 'cutFlash' | 'cutSeam' | 'oilSpray' | 'coolantSpray' | 'electricArc'
  | 'limbSever' | 'coreBurst' | 'bigKillShock' | 'debrisSmoke' | 'deflectRing' | 'bulletTracer' | 'muzzleFlash'
  | 'laserTelegraph' | 'dashStreak' | 'speedLines' | 'wallRunSparks' | 'surfSpray' | 'landingDust' | 'grappleBeam'
  | 'glitchKill' | 'glitchDeath' | 'respawnRebuild' | 'checkpointPulse' | 'hologramFlicker' | 'neonShatter'
  | 'glassShatter' | 'steamVent' | 'rainSplash' | 'embers' | 'shieldBreak' | 'enemySpawnWarp'
  | 'slashArc' | 'explosion' | 'shieldHit' | 'groundSlam' | 'attackWarning' | 'searchBeam'
  | 'petalFall' | 'petalBurst';

export interface VfxParams {
  position: Vec3; normal?: Vec3; direction?: Vec3; velocity?: Vec3; scale?: number; tint?: Vec3;
  /** For beams, trails and arcs. */
  to?: Vec3;
  /** Seconds; omitted = the effect's authored length. */
  duration?: number;
  strength?: number;
}

/** Screen-space glitch/cyberpunk post controls. All values 0..1 unless noted, eased by the VFX part. */
export interface ScreenFx {
  chromatic: number; glitch: number; scanlines: number; datamosh: number; vignette: number;
  desaturate: number; radialBlur: number; speedLines: number; slowMoTint: number; damageFlash: number;
}

/** Provided by the VFX part. */
export interface VfxApi {
  emit(name: VfxName, p: VfxParams): number;       // returns a handle, 0 if the pool is full
  stop(handle: number): void;
  /** Continuous effects (blade trail, speed lines, grapple beam) are driven every frame. */
  drive(name: VfxName, p: VfxParams, active: boolean): void;
  /** Adds to the screen effect targets for a while (kill hit-stop glitch, death tear, respawn rebuild). */
  pulseScreen(fx: Partial<ScreenFx>, attack: number, hold: number, release: number): void;
  setScreenBase(fx: Partial<ScreenFx>): void;
  /** Hit-stop: scales game time for a few frames; the loop owner applies it. */
  readonly timeScale: number;
  requestHitStop(seconds: number, scale: number): void;
}

/** Event names on the engine event bus (ctx.events), payloads below. */
export interface GameEvents {
  'player:state': { from: MoveState; to: MoveState };
  'player:jump': { wall: boolean };
  'player:dash': { from: Vec3; to: Vec3 };
  'player:land': { speed: number; surface: SurfaceKind };
  'player:attack': { attack: string; swingId: number };
  'player:death': { cause: string; at: Vec3 };
  'player:respawn': { checkpoint: number };
  'player:checkpoint': { checkpoint: number };
  /** `enemyId` is the attacker whose shot or limb was deflected; required on direct melee (arm) parries. */
  'player:deflect': { point: Vec3; enemyId?: number };
  'enemy:cut': CutResult;
  'enemy:killed': { enemyId: number; size: EnemySize; at: Vec3 };
  'enemy:alert': { enemyId: number };
  'enemy:fire': { enemyId: number; from: Vec3; dir: Vec3; kind: 'bullet' | 'laser' | 'rocket' };
  /**
   * Enemy attack events (emitted by src/enemies, consumed by player HUD, camera, audio and VFX).
   * `dir` is normalized attacker -> player. `distance` is measured from the player capsule skin.
   * One point of damage is fatal to the player.
   */
  /**
   * Attack telegraph begins; `duration` is seconds until the attack releases.
   * Optional marker times from the motion clip, in seconds relative to this event:
   * `descending` = the attacking limb starts its downward/inward path,
   * `touch` = the limb reaches its contact (floor or player).
   */
  'enemy:windup': {
    enemyId: number;
    kind: 'slash' | 'leap' | 'rush' | 'slam' | 'bullet' | 'laser';
    at: Vec3;
    duration: number;
    descending?: number;
    touch?: number;
  };
  /** A shot passed close to the player without hitting. */
  'enemy:nearMiss': { enemyId: number; kind: 'bullet' | 'laser'; at: Vec3; dir: Vec3; distance: number };
  /** An attack connected with the player. `intent` names the attack that produced it. */
  'enemy:hit': {
    enemyId: number;
    kind: 'bullet' | 'laser' | 'melee';
    intent: 'bullet' | 'laser' | 'slash' | 'leap' | 'rush' | 'slam';
    at: Vec3;
    dir: Vec3;
    damage: number;
  };
  /** A melee attack reached its contact frame (whether or not it hit the player). */
  'enemy:strike': { enemyId: number; kind: 'slash' | 'leap' | 'rush' | 'slam'; at: Vec3; dir: Vec3 };
  /** An enemy foot planted, emitted from the footstep marker on the playing motion clip (never from a timer). */
  'enemy:step': { enemyId: number; at: Vec3; side: 'L' | 'R'; speed: number; wet: number; size: EnemySize };
  /** An airborne enemy (leap, jump) touched down; emitted once from the real ankle contact. `speed` is m/s at contact. */
  'enemy:land': { enemyId: number; at: Vec3; speed: number; wet: number };
  /** An enemy shot struck a world surface. `wet` is ground wetness 0..1 at the point. */
  'enemy:impact': { enemyId: number; kind: 'bullet' | 'laser'; at: Vec3; normal: Vec3; material: SurfaceMaterial; wet: number };
  'encounter:start': { encounter: number };
  'encounter:clear': { encounter: number };
  /**
   * Physical exit gate of an encounter arena (emitted by src/world, which owns the gate mesh, collider
   * and its open/close motion). The exit is solid while 'locked'; the world opens it on 'encounter:clear'
   * and re-locks it when the encounter is reset by a player respawn. `at` is the gate centre.
   */
  'world:gate': { encounter: number; state: 'locked' | 'opening' | 'open'; at: Vec3 };
  'world:break': { ownerId: number; kind: SurfaceKind; at: Vec3; propType?: string; material?: SurfaceMaterial };
}

/** Where each part registers itself so the others can reach it after init (filled by src/main.ts). */
export interface GameServices {
  world: WorldApi | null;
  player: PlayerApi | null;
  enemies: EnemyApi | null;
  vfx: VfxApi | null;
}
export const services: GameServices = { world: null, player: null, enemies: null, vfx: null };
