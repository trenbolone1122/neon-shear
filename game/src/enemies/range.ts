import { BLEND_SECONDS,MAX_APPROACH } from '../perf/continuity';

/** Rendering can use lower-detail geometry before the source contour
 * data is available. Absence of a tier is not an LOD request: a runner
 * closing on an L2 sentry keeps seeing that L2 until a better resident
 * level can take over. Never use L3 inside its approved optical range
 * or on a fractured/zoomed subject, even during a delayed download. */
export function residentDetail(wanted:number,available:number):number {
  const mask=available&(wanted<3?7:15);
  for (let lod=wanted;lod<4;lod++) if (mask&(1<<lod)) return lod;
  for (let lod=wanted-1;lod>=0;lod--) if (mask&(1<<lod)) return lod;
  return -1;
}

/** One signed-coverage channel is shared by tier changes and arrivals.
 * The former require two complementary surfaces; the latter require
 * a single growing set of covered pixels. Serialise those operations,
 * otherwise a half-visible arriving pair would display the outgoing
 * surface at full opacity due to the complementary threshold.
 *
 * This runs from submitted view time, not network or physics time. A
 * long tab suspension cannot make a new silhouettes' first exposure
 * opaque. Do not restart this clock on an ordinary camera rotation. */
export class Appearance {
  static readonly seconds=.376;
  private progress=1;
  weight=1;
  get mixing():boolean {return this.progress<1;}
  arrive():void {this.progress=this.weight=0;}
  render(dt:number):number {
    if (this.mixing) {
      const step=Number.isFinite(dt)?Math.max(0,dt)/Appearance.seconds:0;
      const t=this.progress=Math.min(1,this.progress+Math.min(.128,step));
      this.weight=t*t*(3-2*t);
    }
    return this.weight;
  }
}

/** Integrate enough lead to finish a full optical transition at the
 * maximum approach rate. A nearby waiting guard keeps the original
 * detailed threshold; crossing the same point at speed starts earlier,
 * not after the player has gone through the guard. Retreat never
 * shortens the raw near threshold. */
export function wantedDetail(distance:number,scale:number,closing:number,previous:number,
    quality:string,tiers:number):number {
  // Preserve contact and inspection distance on *all* presets. A
  // texture tier must not bring a simplified UV chart right up to
  // the camera. The same high shell also owns the cut silhouette.
  const near=6.67;
  const mid=quality==='low'?8.35:quality==='medium'?13.48:19.73;
  const lead=Math.max(0,Math.min(MAX_APPROACH,closing))*(BLEND_SECONDS+.053);
  const d=(distance-lead)/Math.max(.001,scale);
  if (d<near*(previous===0?1.181:1)) return 0;
  if (d<mid*(previous>=0&&previous<2?1.147:1)) return 1;
  if (tiers<=3 || distance-lead<=56*Math.max(1,scale)*(previous>=0&&previous<3?1.136:1)) return 2;
  return 3;
}
