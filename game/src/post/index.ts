import * as THREE from 'three/webgpu';
import * as Nodes from 'three/tsl';
import { bloom as bloomNode } from 'three/addons/tsl/display/BloomNode.js';
import { createPostPipeline, type PostPipeline } from 'kiln-engine/render';
import type { GameContext, GameModule } from 'kiln-engine';
import { signalFor, type ScreenSignal } from './signal';
import { picture,type Picture } from '../perf/picture';

type Context = GameContext<any, any, any>;
// Keep the evolving node overloads at this boundary, like Kiln's Slot.
// Gameplay / effect envelopes remain independent of the renderer.
type N = any;
const n = Nodes as N;
const { vec2, vec3, vec4, float, sin, dot, floor, fract, mix, clamp, step,
  length, smoothstep, normalize, max, min, abs, screenUV, screenSize, screenCoordinate } = n;

/** Optical controls are in linear light, before the display transform.
 * 0.29 → 0.38 on the user control. The second pass redistributes energy
 * within one existing five-scale blur instead of adding another one.
 * 0.63 blends the built-in weights into [.496,.548,.60,.652,.704].
 * These gains give two lobes: a sharp annulus immediately surrounding
 * the tube, and a fainter far field from the much larger fourth/fifth
 * convolution footprints. Their sum is 4.05, vs 3 in the first pass.
 */
export const NEON_OPTICS=Object.freeze({
  strength:.38,radius:.63,threshold:1.073,saturation:1.194,knee:.138,
  weights:Object.freeze([2.04,1.38,1.08,1.285,1.132]),
  chromaGain:1.193,neutralGain:.734,peakGate:.503,roseShoulder:.692,
  tubeKnee:2.34,tubeCeiling:7.18,
});

/** Kiln's standard branch simply adds its full RGB blur. Here we use the
 * same Three bloom node, once, in the preceding HDR slot, to colour only
 * the diffused energy. Spectrally selective highlight compression takes
 * place only after the entire blur has consumed the untouched HDR source.
 * Grey panels, white lettering and cyan glass bypass this compression. */
class NeonHalo {
  readonly amount=n.uniform(NEON_OPTICS.strength);
  mix(color:N):N {
    const o=NEON_OPTICS;
    const halo:N=bloomNode(color,1,o.radius,o.threshold);
    halo.smoothWidth.value=o.knee;
    const y=vec3(.2126,.7152,.0722);
    for (let i=0;i<o.weights.length;i++) halo.bloomTintColors[i].setScalar(o.weights[i]);
    halo.highPassFn=({input,threshold,smoothWidth}:Record<string,N>)=>{
      // A red gas tube or violet edge can carry a high radiometric
      // peak while measuring too dark in Y. This second gate is still
      // HDR-only: a single channel must exceed 2.13. Do not bloom the
      // many low-level cyan and pink reflections in the wet streets.
      const c=max(vec3(0),input.rgb);
      const peak=max(c.r,max(c.g,c.b));
      const black=min(c.r,min(c.g,c.b));
      const level=max(dot(c,y),peak.mul(o.peakGate));
      const gate=smoothstep(threshold,threshold.add(smoothWidth),level);
      const chroma=peak.sub(black).div(peak.add(.003));
      const gain=mix(o.neutralGain,o.chromaGain,smoothstep(.107,.671,chroma));
      return vec4(c.mul(gate.mul(gain)),0);
    };
    const spill=halo.rgb;
    const luminance=dot(spill,y);
    const tint=max(vec3(0),mix(vec3(luminance),spill,o.saturation));
    // Reject only the very bottom of the diffuse tail; preserve the
    // distinction between the black counter and a fine stroke after
    // ACES. Use HDR source energy for the shoulder, not the halo itself.
    const toe=smoothstep(.0013,.0129,max(luminance,max(spill.r,spill.b).mul(.461)));
    const energy=max(dot(color.rgb,y),max(color.r,color.b).mul(.541));
    const cap=float(1).sub(smoothstep(.869,5.81,energy).mul(.487));
    // ACES mixes intense red towards yellow-white. At close range this
    // also fills the unlit counters between red glass strokes. Work only
    // on strong *spill*, never the source colour, white lettering, blue
    // sky, or the low-energy outer radius of an otherwise saturated halo.
    // A blue secondary distinguishes pink phosphor from orange sodium:
    // keep its blue return and suppress the cross-channel green pedestal.
    const pure=tint.r.sub(tint.g).div(tint.r.add(.023));
    const red=smoothstep(.396,.806,pure)
      .mul(smoothstep(.56,.914,tint.r.div(max(.036,tint.b))))
      .mul(smoothstep(.357,2.19,tint.r));
    const substrate=smoothstep(.131,1.914,color.r).mul(
      smoothstep(.194,.674,color.r.sub(color.g).div(color.r.add(.076))));
    const shoulder=red.mul(o.roseShoulder).mul(substrate.mul(.474).add(.526));
    const dyed=tint.mul(vec3(1).sub(vec3(.799,1.194,.756).mul(shoulder)));
    const excess=dyed.mul(this.amount).mul(toe).mul(cap);
    // The fitted ACES input matrix pushes a high-energy red discharge
    // through orange into yellow. Preserve tube chromaticity by scaling
    // its entire triplet, not subtracting red. The derivative of this
    // exponential shoulder is one at the knee; the limiting value for
    // a single red source is 7.18 scene-linear. Match on the unblurred
    // source to prevent false suppression of lettering lit by a red halo.
    const combined=color.rgb.add(excess);
    const hue=smoothstep(.439,.823,color.r.sub(color.g).div(max(.0001,color.r)))
      .mul(smoothstep(.612,1.07,color.r.div(max(.0001,color.b))));
    const range=o.tubeCeiling-o.tubeKnee;
    const over=max(0,combined.r.sub(o.tubeKnee));
    const rolled=float(1).sub(n.exp(over.mul(-1/range))).mul(range);
    const gain=float(1).sub(over.sub(rolled).div(max(.0001,combined.r)).mul(hue));
    return vec4(combined.mul(gain),color.a);
  }
}

function hash12(p: N): N {
  // Low arithmetic hash, stable at half resolution; no 43k * sine
  // precision loss on small adapters.
  const a = fract(vec3(p.x, p.y, p.x).mul(.1031));
  const b = a.add(dot(a, a.yzx.add(33.33)));
  return fract(b.x.add(b.y).mul(b.z));
}

/** A single graph for ordinary game play, overloads and reconstruction.
 * Remaps the Vigil rewind glass, pyre heat response and the two speed-line
 * banks to our screen-space fields. Sampling out of range clamps, never
 * wraps the opposite edge onto the visor. */
class TelemetryGlass {
  private readonly signalA = n.uniform(new THREE.Vector4());
  private readonly signalB = n.uniform(new THREE.Vector4());
  private readonly signalC = n.uniform(new THREE.Vector4());
  private readonly ripple = n.uniform(new THREE.Vector4(.5,.5,1,0));
  private readonly glass = n.uniform(new THREE.Vector4(0,0,0,0));
  private readonly projection = new THREE.Vector3();

  constructor(readonly signal: ScreenSignal, readonly camera: THREE.Camera) {}

  upload(scale: number): void {
    const s = this.signal;
    const f = s.output;
    this.signalA.value.set(f.chromatic, f.glitch, f.scanlines, f.datamosh);
    this.signalB.value.set(f.vignette, f.desaturate, f.radialBlur, f.speedLines);
    this.signalC.value.set(f.slowMoTint, f.damageFlash, s.time % 840, scale);
    this.glass.value.set(s.lens,s.lensSeed,Math.min(1,s.lensAge/s.lensDuration),0);
    if (s.waveAge >= s.waveDuration || !s.waveStrength) {
      this.ripple.value.set(.5,.5,1,0);
      return;
    }
    const p = this.projection.copy(s.center).applyMatrix4(this.camera.matrixWorldInverse);
    const front = p.z < -.09;
    if (front) p.applyMatrix4(this.camera.projectionMatrix);
    this.ripple.value.set(front ? p.x * .5 + .5 : .5, front ? .5 - p.y * .5 : .5,
      s.waveAge / s.waveDuration, front ? s.waveStrength*s.motion : 0);
  }

  compose(color: N): N {
    const src: N = n.convertToTexture(color);
    const A = this.signalA, B = this.signalB, C = this.signalC;
    const t = C.z;
    const uv = screenUV;
    const px = screenCoordinate.xy;
    const centered = uv.sub(.5);
    const aspect = vec2(screenSize.x.div(max(1, screenSize.y)),1);
    const q = centered.mul(aspect);
    const rad = length(q);
    const vignette = smoothstep(.246, 1.063, rad);
    const tick = floor(t.mul(29));
    const nearEdge = smoothstep(.13,.85,rad);
    const fromImpact = uv.sub(this.ripple.xy).mul(aspect);
    const age = this.ripple.z;
    const d = length(fromImpact);
    const r = d.sub(float(.012).add(age.mul(.756)));
    const wave = r.mul(52).sin().mul(float(1).sub(smoothstep(.012,.095,abs(r))))
      .mul(float(1).sub(age)).mul(this.ripple.w);
    const shift = fromImpact.div(max(.001,d)).div(aspect).mul(wave).mul(.017);
    // Glass slip in thin sensor rows, and an independent scrolling sync
    // head. A third, wider block is deliberately quantized in two axes.
    const band = floor(uv.y.mul(191));
    const coarse = floor(uv.y.mul(28));
    const hl = hash12(vec2(band.mul(.37),tick));
    const hc = hash12(vec2(coarse,tick.add(19)));
    const slip = step(.891, hl).mul(hash12(vec2(band,tick.add(5))).sub(.5));
    const bar = float(1).sub(smoothstep(.009,.097,abs(fract(uv.y.add(t.mul(.86))).sub(.5))));
    const torn = slip.mul(.126).add(bar.mul(hl.sub(.5)).mul(.048))
      .add(step(.837,hc).mul(hc.sub(.917)).mul(.971)).mul(A.y);
    const blockCoord = floor(uv.mul(vec2(41,54)));
    const identity = hash12(blockCoord.add(floor(t.mul(13))));
    const compression = step(.663,identity).mul(A.w);
    const block = vec2(19,6).div(screenSize);
    const hold = floor(uv.div(block)).add(.5).mul(block);
    const moshed = mix(uv,hold,compression).add(vec2(identity.sub(.7).mul(.112),hc.sub(.5).mul(.039)).mul(compression));
    const sampleUv = moshed.add(shift).add(vec2(torn, A.y.mul(.001).mul(hl)));
    const radial = normalize(q.add(.00001)).div(aspect);
    const rgbSpan = radial.mul(nearEdge).mul(float(.00053).add(A.x.mul(.011)))
      .add(vec2(A.y.mul(hl.sub(.5)).mul(.026),0));
    const get = (p: N): N => src.sample(clamp(p,vec2(.0005),vec2(.9995))).rgb;
    return n.Fn(() => {
      const center = get(sampleUv);
      const result = vec3(get(sampleUv.add(rgbSpan)).r,center.g,get(sampleUv.sub(rgbSpan)).b).toVar();
      // One short, motion-gated splash reuses the resolved HDR transfer;
      // no additional camera, history target or full-screen pass. Droplets
      // are excluded from the sight picture. The advancing wet lip focuses
      // the image first, its shallow drying tail then relaxes the refraction.
      n.If(this.glass.x.greaterThan(.001),()=>{
        const wet=this.glass;
        const uvGrid=vec2(9,6);
        const field=uv.mul(uvGrid),cell=floor(field);
        const value=hash12(cell.add(wet.y.mul(59.4)));
        const radius=hash12(cell.add(wet.y.mul(47.1)).add(1.36));
        const clear=smoothstep(.301,.433,rad);
        const chosen=step(.793,value).mul(clear).mul(wet.x);
        const drift=wet.z.mul(wet.z).mul(.281);
        const centre=vec2(radius.mul(.51).add(.228),fract(value.mul(81.7)).mul(.361).add(.193).add(drift));
        const st=fract(field).sub(centre).mul(vec2(aspect.x.mul(6/9),1));
        const d=st.div(radius.mul(.071).add(.037)).mul(vec2(1.14,float(1.13).sub(wet.z.mul(.269))));
        const r=length(d);
        const drop=float(1).sub(smoothstep(.721,1.061,r));
        const rim=smoothstep(.51,.781,r).mul(drop);
        const bend=d.div(aspect).mul(drop).mul(float(.0174).sub(wet.z.mul(.0041)));
        const refraction=get(sampleUv.sub(bend));
        const shine=rim.mul(max(0,dot(d,vec2(.552,-.877)))).mul(.137);
        const lens=refraction.mul(float(1).sub(rim.mul(.114))).add(vec3(.746,.901,1).mul(shine));
        result.assign(mix(result,lens,drop.mul(chosen).mul(.771)));
      });
      // Uniform branches keep the expensive streak and smear kernels
      // dormant until the corresponding envelope is active.
      n.If(B.z.greaterThan(.001), () => {
        const off = centered.mul(B.z).mul(nearEdge).mul(.021);
        const smear = get(sampleUv.sub(off)).mul(.31)
          .add(get(sampleUv.sub(off.mul(2))).mul(.24))
          .add(get(sampleUv.sub(off.mul(3))).mul(.19))
          .add(get(sampleUv.sub(off.mul(4))).mul(.15))
          .add(get(sampleUv.sub(off.mul(5))).mul(.11));
        result.assign(mix(result,smear,nearEdge.mul(B.z).mul(.791)));
      });
      n.If(A.w.greaterThan(.002), () => {
        // Propagate a short maximum to the right at a corrupted macroblock:
        // saturated silhouettes visibly pull into a sorted pixel comb.
        const drift = vec2(float(.0024).add(identity.mul(.016)),0);
        const sort = max(get(sampleUv.sub(drift)),get(sampleUv.sub(drift.mul(2))));
        const line = max(sort,get(sampleUv.sub(drift.mul(2.648))));
        result.assign(mix(result,max(result,line),compression.mul(.77)));
      });
      // Shallow split-tone curve. It retains the game's copper accents
      // rather than washing the shadows in an undifferentiated cyan fog.
      const lum = dot(result,vec3(.2126,.7152,.0722));
      const toe = float(1).sub(smoothstep(.06,.473,lum));
      const grade = result.mul(vec3(1.021,1.012,1.026)).add(vec3(-.008,-.006,.002));
      const rolled = grade.add(vec3(.001,.008,.018).mul(toe)).add(vec3(.009,.002,-.004).mul(lum));
      result.assign(mix(rolled,vec3(lum).mul(vec3(.81,.99,1.095)),B.y));
      result.mulAssign(mix(vec3(1),vec3(.696,1.091,1.168),C.x));
      result.addAssign(vec3(.024,.112,.174).mul(vignette).mul(C.x));
      // The cracked lens flares briefly at the wave crest, not uniformly.
      result.addAssign(vec3(.075,.162,.183).mul(abs(wave)));
      const magenta = vec3(.96,.084,.388);
      const cyan = vec3(.068,.787,1);
      n.If(B.w.greaterThan(.003), () => {
        const a = n.atan(q.y,q.x);
        const speedBank = (strands: number, phase: number, drift: number): N => {
          const u = a.mul(strands).add(phase);
          const seed = hash12(vec2(floor(u),phase));
          const width = abs(fract(u).sub(.5));
          const stripe = float(1).sub(smoothstep(.006,.093,width));
          const head = fract(rad.mul(1.236).sub(t.mul(drift)).add(seed.mul(1.96)));
          return stripe.mul(step(.607,seed)).mul(smoothstep(.214,.932,head))
            .mul(smoothstep(.301,.811,rad));
        };
        const white = speedBank(61,.32,1.36);
        const blue = speedBank(89,17.8,1.97);
        result.addAssign(mix(cyan,vec3(1),.48).mul(white).mul(B.w).mul(.73));
        result.addAssign(mix(cyan,magenta,smoothstep(-.71,.55,q.x)).mul(blue).mul(B.w).mul(.694));
      });
      const scan = sin(px.y.mul(2.655).add(t.mul(7.3)));
      const damaged = vec3(1,.163,.126).mul(vignette.mul(.59).add(.12)).mul(C.y);
      result.addAssign(damaged);
      result.mulAssign(float(1).sub(vignette.mul(float(.206).add(B.x.mul(.671)))));
      result.mulAssign(float(1).sub(scan.mul(.113).add(.086).mul(A.z)));
      result.addAssign(mix(magenta,cyan,hc).mul(hl).mul(step(.952,hl)).mul(A.y).mul(.234));
      const noise = hash12(px.add(vec2(tick,tick.mul(.913)))).sub(.5);
      result.addAssign(noise.mul(float(.012).add(A.y.mul(.053))).mul(float(1).sub(min(lum,.974))));
      return vec4(clamp(result,0,1),1);
    })();
  }
}

/** Only the world pass owns this sampling grid. The separate foreground
 * pass, its MSAA, hands and blade, HUD, FXAA, bloom and final output remain
 * at the requested presentation scale. The centre sample already contains
 * AO. Add only a bounded, local high-frequency difference from the raw HDR
 * image, attenuated near high-contrast signs, rather than sharpening the
 * occlusion, grain or the foreground itself. No intermediate allocation.
 * Native tiers preserve the original graph, including its node identity. */
function restoreWorld(color:N,depth:N,layout:Picture):N {
  if(layout.world===1)return color;
  const pass=depth.passNode;
  pass.setResolutionScale(layout.world);
  if(layout.detail===0)return color;
  const source=pass.getTextureNode('output');
  return n.Fn(()=>{
    const d=vec2(1).div(vec2(n.textureSize(source,0)));
    const dx=vec2(d.x,0),dy=vec2(0,d.y);
    const a=source.sample(screenUV.sub(dx)).rgb;
    const b=source.sample(screenUV.add(dx)).rgb;
    const c=source.sample(screenUV.sub(dy)).rgb;
    const e=source.sample(screenUV.add(dy)).rgb;
    const raw=source.rgb;
    const low=min(raw,min(min(a,b),min(c,e)));
    const high=max(raw,max(max(a,b),max(c,e)));
    const average=a.add(b).add(c).add(e).mul(.25);
    const span=high.sub(low);
    const contrast=max(span.r,max(span.g,span.b));
    const strength=float(layout.detail).div(contrast.mul(1.7).add(1));
    const sharpen=clamp(raw.add(raw.sub(average).mul(strength)),low,high);
    const ratio=clamp(color.rgb.add(.0001).div(raw.add(.0001)),0,1);
    return vec4(max(color.rgb.add(sharpen.sub(raw).mul(ratio)),vec3(0)),color.a);
  })();
}

/** Viewmodel must be composited after world shading but before bloom and
 * transfer. The optional callback receives an HDR vec4 in scene-linear space.
 * No material recompile is necessary to turn the screen effects on or off. */
export function createNeonPost(renderer: THREE.WebGPURenderer, scene: THREE.Scene, camera: THREE.Camera,
  ctx: Context, composite?: (color: N) => N): PostPipeline {
  const glass = new TelemetryGlass(signalFor(ctx),camera);
  const halo = new NeonHalo();
  const layout=picture();
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1;
  const post = createPostPipeline(renderer,scene,camera,{
    aa: 'fxaa',
    ao: { scale: layout.ao, samples: layout.taps, radius: .436, thickness: .54, strength: .79 },
    bloom: false,
    slots: {
      beforeAA: ({color,depth}) => {
        const world=restoreWorld(color,depth,layout);
        return composite?.(world) ?? world;
      },
      afterAA: ({color}) => halo.mix(color),
      final: ({color}) => glass.compose(color),
    },
  });
  // Preserve the original setting / governor API without installing a
  // second bloom pyramid or editing the engine's shared post graph.
  const effects=[...post.effects];
  effects.splice(Math.max(0,effects.indexOf('fxaa')),0,'bloom');
  const api:PostPipeline={
    pipeline:post.pipeline,effects,
    get config(){return {...post.config,bloom:{strength:halo.amount.value,
      radius:NEON_OPTICS.radius,threshold:NEON_OPTICS.threshold}};},
    get:(name:string)=>name==='bloom'?halo.amount.value:post.get(name),
    set(name,value) {
      if (name!=='bloom') return post.set(name,value);
      if (!Number.isFinite(value)) return false;
      halo.amount.value=Math.min(1,Math.max(0,value));
      return true;
    },
    render() {
      glass.upload((ctx.render as unknown as { host?: { renderScale: number } } | null)?.host?.renderScale ?? 1);
      post.render();
    },
    rebuild(config) {
      if (config.bloom===false) api.set('bloom',0);
      else if (config.bloom?.strength!==undefined) api.set('bloom',config.bloom.strength);
      post.rebuild({...config,bloom:false,slots:post.config.slots});
      effects.splice(0,effects.length,...post.effects);
      const aa=effects.indexOf('fxaa');
      effects.splice(aa===-1?effects.length:aa,0,'bloom');
    },
    dispose:()=>post.dispose(),
  };
  return api;
}

export function createPostModule(): GameModule<Context> {
  return {
    name: 'post',
    init(ctx) {
      const signal = signalFor(ctx);
      signal.setMotion(ctx.settings.get('motion'));
      ctx.scope.add(ctx.settings.onChange((key:string,value:unknown)=>{
        if (key==='motion') signal.setMotion(value);
      }),'post.motion');
      const pipeline = (ctx.render as unknown as {post?: PostPipeline} | null)?.post;
      this.state = () => ({ effects: pipeline?.effects, bloom: pipeline?.get('bloom') ?? 0, ao: pipeline?.get('ao') ?? 0,
        optics:{...NEON_OPTICS,strength:pipeline?.get('bloom')??NEON_OPTICS.strength},
        screen: { ...signal.output }, motion:signal.motion, timeScale: signal.scale,
        lens:{splashes:signal.splashes,strength:signal.lens} });
      this.text = () => 'Visor: ' + (signal.output.glitch > .07 ? 'image tearing' :
        signal.output.slowMoTint > .07 ? 'time dilation' : 'clear');
      this.commands = {
        contact: (strength=.79) => pipeline?.set('ao',Math.min(1,Math.max(0,strength))),
        pulse: (target: Parameters<ScreenSignal['pulse']>[0], attack=.01, hold=.1, release=.3) =>
          signal.pulse(target,attack,hold,release),
        clear: () => signal.reset(),
      };
      this.reset = () => signal.reset();
      ctx.scope.add(() => signal.reset(),'post.signal');
    },
  };
}
