/**
 * Shadow projection of the weathered sheet. The main material needs
 * surface fields for every metal fragment. A shadow needs them for only
 * two cutout layers. In particular, a completely solid post should not
 * pay for scrolling water, room light, emitter history, or the print atlas.
 *
 * Texture gradients are evaluated BEFORE the divergent branches so the
 * receiver and the shadow see the same filtered cutout. Keep those of
 * the *final coordinates*, especially at the clamped lip of a print
 * cell. A hard-coded level or a derivative of the original UV is wrong
 * at that boundary. No geometry, texture density or coverage is changed.
 */
import * as ts from 'three/tsl';
import type * as T from 'three/webgpu';
import type {bakeAlloys} from './foundry';
import {Skin} from '../world/fabricator';
type Node=any;
const {Fn,If,texture,vec2,fract,abs,clamp,floor,float,bool,smoothstep}=ts as Node;
const tri=(x:Node)=>abs(fract(x).sub(.5)).mul(2);
type Atlas=ReturnType<typeof bakeAlloys>;

function gradients(uv:Node) {
  const point=uv.toVar();
  const x=point.dFdx().toVar(),y=point.dFdy().toVar();
  return (t:T.Texture,layer?:number)=>{
    const base=texture(t,point);
    return (layer===undefined?base:base.depth(layer)).grad(x,y);
  };
}

export function casterStencil(pack:Atlas,letters:T.Texture,a:Node,st:Node,coord:Node,flowers?:T.Texture) {
  return Fn(()=>{
    const layer=floor(a.x.add(.49)),id=floor(a.z.add(.49));
    const decal=layer.equal(Skin.Decal),oil=layer.equal(Skin.Streak);
    const tile=vec2(fract(id.div(4)).mul(4),float(7).sub(floor(id.div(4))));
    const uvSheet=tile.add(clamp(st,.009,.991)).div(vec2(4,8));
    // A decal is never asphalt: the atlas layer is 0 and the primary
    // material coordinates always take the offset path. No normal map
    // lookup participates in the alpha decision.
    const base=gradients(st.add(a.z.mul(.0983)));
    const label=gradients(uvSheet);
    const macro=gradients(coord.mul(.061).add(vec2(.74,.43)));
    const metro=gradients(coord.mul(vec2(.29,.32)));
    const structure=gradients(coord.mul(vec2(.815,.813)).add(vec2(.4,.3)));
    const beads=gradients(coord.mul(1.36));
    const keep=bool(true).toVar();
    if(flowers) {
      const quadrant=vec2(fract(id.div(2)).mul(2),float(1).sub(floor(id.div(2))));
      const foliage=gradients(quadrant.add(clamp(st,.009,.991)).mul(.5));
      If(layer.equal(Skin.Floret),()=>{keep.assign(foliage(flowers).a.greaterThan(.309));});
    }
    If(decal.or(oil),()=>{
      const m=macro(pack.fields).toVar(),r=metro(pack.fields).toVar(),s=structure(pack.fields).toVar();
      If(oil,()=>{
        const fringe=tri(st.x).mul(.26).add(tri(st.y).mul(.371));
        keep.assign(s.r.mul(.21).add(r.g.mul(.39)).add(m.b.mul(.32)).sub(fringe).greaterThan(.103));
      }).Else(()=>{
        const scuff=float(1).sub(smoothstep(.11,.47,beads(pack.drops).a.add(s.b.mul(.29))));
        const dirt=smoothstep(.47,.91,m.b.mul(.48).add(r.r.mul(.39)).add(s.b.mul(.26)));
        const ink=label(letters).a.mul(base(pack.colors,0).a);
        keep.assign(ink.sub(scuff.mul(.65)).sub(dirt.mul(.68)).greaterThan(.36));
      });
    });
    return keep;
  })();
}
