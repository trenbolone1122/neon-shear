import type {Frame} from './blueprint';

/**
 * The material variation on a flat paving stone is an integer in [0,31].
 * Put the direction to its adjacent slot in the spare fractional bits.
 * Four dyadic fractions survive the float32 transfer intact. The integer,
 * all cut and pressed vertices, the optical footprint and the broad-phase
 * surface stay identical. A worker preparing a rotated deck uses the
 * same basis as camera, collision and the narrow grill that ends the run.
 *
 *       +X  -X  +Z  -Z
 * code   1   2   3   4    0 = ungraded; never flow across a drain seam
 */
export function drainStamp(site:Frame,x:number,outlet:number,detail:number) {
  if(x===outlet)return detail;
  const sense=x<outlet?1:-1;
  const sign=Math.abs(site.c)>.5?site.c*sense:-site.s*sense;
  const major=Math.abs(site.c)>.5?1:3;
  return detail+(major+(sign<0?1:0))*.0625;
}
