/** K-58: phase-lock the moving sight, closing aperture and rising tone.
 * Lock is a duration at the end of warn, not an additional wait. */
export const LOCK_ON={warn:1.23,lock:.426} as const;

/** A high-energy pulse has a *real* journey even at the nearest legal
 * sight. Keep the hit and return sweeps spatial, not invulnerability
 * timers after the luminous head has already gone past. A little extra
 * length accounts for the incoming capsule surface and the tick in
 * which the pulse is released. The last few metres of the governor's
 * range use a C1 shoulder rather than a sudden change in velocity. */
export const SIGHT={minimum:1.574,approach:.193,skin:.699,top:89,knee:11} as const;

export function pulseSpeed(distance:number):number {
  const top=SIGHT.top;
  const linear=(Math.max(distance,SIGHT.minimum)-SIGHT.skin)/SIGHT.approach;
  if (linear<=top-SIGHT.knee) return linear;
  if (linear>=top+SIGHT.knee) return top;
  const remaining=(top+SIGHT.knee-linear)/(2*SIGHT.knee);
  return top-SIGHT.knee*remaining*remaining;
}

/** K-77 contact registration. Keep the simulation and light filaments
 * on the same clock: seconds of travel since the first grounded sample,
 * NOT the rendered lifetime of the steam/chips left behind. */
export const SLAM={
  attack:.428,
  descending:.358,
  ground:.618,
  settle:.766,
  reach:2.278,
  spread:.14856,
  /** An intact K-77 braces against a closing run once, on first
   * contact. Scale both the marked perimeter and travelling light
   * by this amount, never the hands, direct sweep or impact timing. */
  overdrive:1.666,
  approachLimit:23.33,
  /** The step into the lowered fists begins before the final
   * downswing. Read one committed stride of a closing runner in
   * addition to their projected run. Only a tell-distance allowance,
   * not an extension of the collision front or of K-77's hands. */
  stepRead:1.36,
  /** Leave time for a full guard after jumping a spreading front.
   * Count to the incoming release, not the start of its warning. */
  spacing:.347,
  palette:{x:1.089,y:.572,z:.038},
} as const;

export function frontRadius(age:number,scale=1):number {
  const u=Math.max(0,Math.min(1,age/SLAM.spread));
  return scale*(.242+(SLAM.reach-.242)*u*(2-u));
}
