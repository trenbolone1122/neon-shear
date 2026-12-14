/**
 * Partition the large plate graph by optical role rather than by a new
 * draw or a material swap. A bare plate has no glowing gas, a painted
 * label has no row driver, a tube has no legible perforated print, and
 * chip and oxide fragments outside a sign do not need its heavy ink page.
 * Keeping these decisions fragment-local also handles mirrored props,
 * cutout coverage and mixed-material cluster pages without sorting them.
 */
import * as ts from 'three/tsl';
import type * as T from 'three/webgpu';
type Node=any;
const {Fn,If,texture,vec2,vec3,vec4}=ts as Node;

/** The coordinates, magnification, anisotropy and trilinear filtering
 * are identical to an unguarded read. Supply both gradients explicitly
 * to avoid undefined derivatives in nonuniform fragment control flow. */
export function printed(enabled:Node,map:T.Texture,address:Node) {
  return Fn(()=>{
    const v=vec4(0).toVar();
    const coord=address.toVar();
    const dx=coord.dFdx().toVar(),dy=coord.dFdy().toVar();
    If(enabled,()=>{v.assign(texture(map,coord).grad(dx,dy));});
    return v;
  })();
}

/** The second, dependent read must take its gradients AFTER the first
 * sample and before branching. It therefore gets its own derivative
 * scope. The rail is a full-size weathered display, not a cheap emissive
 * stand-in, and still receives both levels of moving liquid distortion. */
export function railWater(enabled:Node,wash:T.Texture,W:Node,time:Node) {
  const addr=vec2(W.z.mul(.816),W.y.mul(.076).add(time.mul(.131)));
  const run=printed(enabled,wash,addr);
  const washUV=vec2(W.z.mul(3.073),W.y.mul(.704)).add(run.rg.mul(.103));
  const damage=printed(enabled,wash,washUV);
  return vec2(damage.g,run.r);
}

/** The RGB part of a fragment's emitter. A room, a moving rail and
 * ordinary printed hardware share an electrical drive but never need
 * each other's phosphors. No cutout or shutter clips the direct lighting. */
export function discharge(active:Node,rail:Node,liquid:Node,panel:(wet:Node)=>Node,
  ordinary:Node,pigment:Node,grade:(radiance:Node)=>Node) {
  return Fn(()=>{
    const output=vec3(0).toVar();
    const surface=liquid.toVar();
    If(active,()=>{
      const body=vec3(0).toVar();
      If(rail,()=>{
        body.assign(pigment.mul(panel(surface)));
      }).Else(()=>{
        body.assign(ordinary);
      });
      output.assign(grade(body));
    });
    return output;
  })();
}
