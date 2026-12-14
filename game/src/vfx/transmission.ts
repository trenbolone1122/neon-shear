import type { Scene } from 'three/webgpu';
import { positionWorld,vec4 } from 'three/tsl';

type Node=any;
type Integral=(point:Node)=>Node;

/** The district owns the single camera-space extinction grid and the
 * mirror fallback. Read its cumulative integral at THIS transparent
 * fragment, not the opaque surface behind it. Alpha is unchanged.
 *
 * With One / OneMinusSrcAlpha blending a fragment sends L*T + a*S.
 * The already shaded background then supplies its own (1-a)*S term:
 * together they account for exactly one camera-to-fragment sightline.
 * Adding S at zero alpha would reveal a rectangle around every spark.
 * The optical stage can also run without an atmosphere for unit tests.
 */
export function transmit(scene:Scene,radiance:Node,coverage:Node,additive=false):Node {
  const sample=scene.userData.fogSample as Integral|undefined;
  if (typeof sample!=='function') return vec4(radiance,coverage);
  const field=sample(positionWorld);
  const extinction=radiance.mul(field.a);
  return vec4(additive?extinction:extinction.add(field.rgb.mul(coverage)),coverage);
}
