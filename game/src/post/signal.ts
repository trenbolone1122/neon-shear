import type { ScreenFx, Vec3 } from '../shared/contracts';

export const controls = [
  'chromatic', 'glitch', 'scanlines', 'datamosh', 'vignette',
  'desaturate', 'radialBlur', 'speedLines', 'slowMoTint', 'damageFlash',
] as const satisfies readonly (keyof ScreenFx)[];

function clean(): ScreenFx {
  return {
    chromatic: 0, glitch: 0, scanlines: 0, datamosh: 0, vignette: 0,
    desaturate: 0, radialBlur: 0, speedLines: 0, slowMoTint: 0, damageFlash: 0,
  };
}

function sat(value: number): number {
  return Number.isFinite(value) ? Math.max(0, Math.min(1, value)) : 0;
}

/** Zero endpoint derivatives keep a 2-frame hit and a 2-second rebuild
 * composable. Incoming hits neither cancel an older tail nor re-trigger
 * the start of an unrelated effect. */
function ease(v: number): number {
  v = sat(v);
  return v * v * (3 - 2 * v);
}

class Envelope {
  readonly target = clean();
  active = false;
  age = 0;
  attack = 0;
  hold = 0;
  duration = 0;
  push(value: Partial<ScreenFx>, attack: number, hold: number, release: number): void {
    this.age = 0;
    this.attack = Math.max(0, attack);
    this.hold = this.attack + Math.max(0, hold);
    this.duration = this.hold + Math.max(.001, release);
    this.active = true;
    for (const k of controls) this.target[k] = sat(value[k] ?? 0);
  }
  get weight(): number {
    if (this.age < this.attack) return ease(this.age / this.attack);
    if (this.age <= this.hold) return 1;
    return ease((this.duration - this.age) / (this.duration - this.hold));
  }
}

export class ScreenSignal {
  readonly base = clean();
  readonly output = clean();
  readonly peaks = clean();
  wavePeak = 0;
  stops = 0;
  shocks = 0;
  splashes = 0;
  lensAge = 1;
  lensSeed = 0;
  lensStrength = 0;
  lensDuration = .361;
  readonly passes = Array.from({ length: 18 }, () => new Envelope());
  readonly center = { x: 0, y: 0, z: 0 };
  time = 0;
  waveAge = 1;
  waveDuration = .3;
  waveStrength = 0;
  movement = 0;
  dilation = 0;
  risk = 0;
  /** Display preference, not a simulation property. Preserve this on
   * respawn and retry, and retain the timing and location of all tells. */
  motion = 1;
  /** Kept separate so gameplay and the vignette don't fight for custody
   * of clock.scale. VFX hands one multiplier to the player controller. */
  stopLeft = 0;
  private stopScale = 1;
  get scale(): number { return this.stopLeft > 0 ? this.stopScale : 1; }
  stop(duration: number, scale: number): void {
    if (!(duration > 0)) return;
    this.stops++;
    this.stopScale = Math.min(this.scale, sat(scale));
    this.stopLeft = Math.min(.24, Math.max(this.stopLeft, duration));
  }
  set(value: Partial<ScreenFx>): void {
    for (const k of controls) if (value[k] !== undefined) this.base[k] = sat(Number(value[k]));
  }
  setMotion(value: unknown): void {
    const amount = Number(value);
    this.motion = Number.isFinite(amount) ? sat(amount) : 1;
  }
  pulse(value: Partial<ScreenFx>, a: number, h: number, r: number): void {
    let which = this.passes[0];
    for (const pass of this.passes) {
      if (!pass.active) { which = pass; break; }
      if (pass.duration - pass.age < which.duration - which.age) which = pass;
    }
    which.push(value, a, h, r);
  }
  shock(point: Vec3, strength: number, duration = .33): void {
    this.center.x = point.x;
    this.center.y = point.y;
    this.center.z = point.z;
    this.waveDuration = Math.max(.03, duration);
    this.waveAge = 0;
    this.waveStrength = sat(strength);
    this.wavePeak = Math.max(this.wavePeak,this.waveStrength);
    this.shocks++;
  }
  splash(seed:number,strength:number):void {
    if (this.motion<=0 || this.lensAge<this.lensDuration || !Number.isFinite(seed)) return;
    this.lensSeed=seed;
    this.lensStrength=sat(strength);
    this.lensDuration=.319+.118*sat(seed);
    this.lensAge=0;
    this.splashes++;
  }
  get lens():number {
    if (this.lensAge>=this.lensDuration) return 0;
    const t=this.lensAge/this.lensDuration;
    return this.lensStrength*this.motion*ease(t/.103)*ease((1-t)/.551);
  }
  /** Unscaled seconds; time dilation must not prevent its own expiry. */
  advance(dt: number): void {
    if (dt < 0 || !Number.isFinite(dt)) return;
    this.time += dt;
    this.waveAge += dt;
    this.lensAge += dt;
    this.stopLeft = Math.max(0, this.stopLeft - dt);
    const o = this.output;
    for (const k of controls) o[k] = this.base[k];
    o.speedLines = Math.max(o.speedLines, this.movement);
    o.radialBlur = Math.max(o.radialBlur, this.movement * .36);
    o.chromatic = Math.max(o.chromatic, this.movement * .28 + this.dilation * .22);
    o.vignette = Math.max(o.vignette, this.movement * .28 + this.risk * .2);
    o.slowMoTint = Math.max(o.slowMoTint, this.dilation);
    o.desaturate = Math.max(o.desaturate, this.dilation * .33);
    for (const p of this.passes) {
      if (!p.active) continue;
      const w = p.weight;
      for (const k of controls) {
        const q = p.target[k] * w;
        o[k] = Math.max(o[k], q);
      }
      p.age += dt;
      if (p.age >= p.duration) p.active = false;
    }
    // Screen displacement and driven streaks are opt-out. Keep just the
    // colour/edge response at minimum motion; world-space spells, timings,
    // threat rings, lighting, deflect windows and hit-stop stay unchanged.
    o.datamosh *= this.motion;
    o.radialBlur *= this.motion;
    o.speedLines *= this.motion;
    o.glitch *= this.motion;
    o.chromatic *= this.motion;
    o.scanlines *= this.motion;
    o.damageFlash *= .35+.65*this.motion;
    for (const k of controls) this.peaks[k]=Math.max(this.peaks[k],o[k]);
  }
  reset(): void {
    for (const p of this.passes) p.active = false;
    this.time = this.stopLeft = this.dilation = this.movement = this.risk = 0;
    this.waveAge = 1;
    this.lensAge=1;
    this.splashes=this.lensStrength=this.lensSeed=0;
    this.waveStrength = 0;
    this.wavePeak = this.shocks = this.stops = 0;
    for (const k of controls) this.peaks[k] = this.output[k] = this.base[k] = 0;
  }
}

const signals = new WeakMap<object, ScreenSignal>();
export function signalFor(ctx: object): ScreenSignal {
  let found = signals.get(ctx);
  if (!found) {
    found = new ScreenSignal();
    signals.set(ctx, found);
  }
  return found;
}
