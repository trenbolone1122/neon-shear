import {submissionPolicy,type SubmissionPolicy} from './picture';
import type {AnyRecord} from './marks';
import {MirrorFootprint} from './mirrorFootprint';

// Only used by the private footprint experiment. Retaining the original
// shader's mip index on a half-sized target doubles its world-space filter
// radius. Change the index, not the direction of the reflected ray.
export const heldFootprint=new MirrorFootprint();

/** Diagnostic build only. No query argument has a corresponding handler
 * in the player build. A single fixture preallocates the combined set so
 * a replay can compare commands without resetting pose, history or clocks. */
const cases:Record<string,Partial<SubmissionPolicy>>={
  reference:{},
  crop:{mirror:true},
  exact:{mirror:true,slices:true},
  half:{scale:.5},
  'half-crop':{scale:.5,mirror:true,slices:true},
  set:{mirror:true,smallPixels:.98,proxy:true},
  ambient:{cheapLights:true},
  'half-set':{scale:.5,mirror:true,smallPixels:.98,proxy:true,slices:true},
  'half-ambient':{scale:.5,mirror:true,smallPixels:.98,proxy:true,cheapLights:true,slices:true},
  'three-quarter':{scale:.75,mirror:true,slices:true},
  'half-sharp':{scale:.5,mirror:true,slices:true},
  'half-sharp-set':{scale:.5,mirror:true,smallPixels:.98,proxy:true,slices:true},
  'half-sharp-set-soft':{scale:.5,mirror:true,smallPixels:.98,proxy:true,slices:true},
  'half-sharp-ambient':{scale:.5,mirror:true,smallPixels:.98,proxy:true,cheapLights:true,slices:true},
  'three-sharp':{scale:.75,mirror:true,slices:true},
  'three-sharp-ambient':{scale:.75,mirror:true,smallPixels:.98,proxy:true,cheapLights:true,slices:true},
  'seven-sharp':{scale:.875,mirror:true,slices:true},
  'set-spans':{mirror:true,slices:true,smallPixels:.98,proxy:true},
  'props-only':{mirror:true,slices:true,smallPixels:.98},
  'three-sharp-set':{scale:.75,mirror:true,slices:true,smallPixels:.98,proxy:true},
  'three-sharp-sixteen':{scale:.75,mirror:true,slices:true},
  'three-sharp-thirtytwo':{scale:.75,mirror:true,slices:true},
  'three-sharp-thirtytwo-set':{scale:.75,mirror:true,slices:true,smallPixels:.98,proxy:true},
  'three-sharp-sixteen-set':{scale:.75,mirror:true,slices:true,smallPixels:.98,proxy:true},
  'half-sharp-ambient-soft':{scale:.5,mirror:true,smallPixels:.98,proxy:true,cheapLights:true,slices:true},
  'half-sharp-ambient-firm':{scale:.5,mirror:true,smallPixels:.98,proxy:true,cheapLights:true,slices:true},
  'half-sharp-ambient-one':{scale:.5,mirror:true,smallPixels:.98,proxy:true,cheapLights:true,slices:true},
};
// Freeze the experiment's pre-optimization baseline independently of
// approval of any individual production path in picture.ts.
const original:SubmissionPolicy={mirror:false,slices:false,prepareSlices:false,
  prepareProxy:false,proxy:false,smallPixels:0,cheapLights:false,scale:0};
export function diagnosticScene() {
  const query=new URLSearchParams(location.search);
  const enabled=query.has('costLab');
  const selected=query.get('costLab')||'reference';
  const configure=(name:string)=>{
    if(!enabled||!Object.hasOwn(cases,name))throw Error('Missing private camera fixture: '+name);
    const prewarm=query.has('studyAll');
    Object.assign(submissionPolicy,original,{prepareSlices:prewarm,prepareProxy:prewarm},cases[name]);
    const align=name.includes('thirtytwo')?32:name.includes('sixteen')?16:1;
    const minimum=name.endsWith('-soft')?.5:name.endsWith('-firm')?.75:name.endsWith('-one')?1:0;
    heldFootprint.configure(submissionPolicy.scale||1,name.includes('sharp'),align,minimum);
    return {...submissionPolicy,footprint:heldFootprint.bias.value,align,minimum};
  };
  if(enabled)configure(selected);
  function replay(view:AnyRecord,image:boolean|((canvas:HTMLCanvasElement)=>void)) {
    if(!enabled)throw Error('Not a held-view experiment');
    // The world and fixed-step hooks already ran on the preceding snap.
    // Repeat only the image graph. Preserve the integrated fog history,
    // random sequence, splash generator, sleeping bodies and exposure.
    // Refresh each assigned shadow with this same geometry; an idle
    // projector must not turn into a fourth new source of work.
    view.scene.traverse((node:AnyRecord)=>{
      if(node.isLight&&node.castShadow&&node.shadow&&(node.isDirectionalLight||node.intensity>0))
        node.shadow.needsUpdate=true;
    });
    view.render(1,0);
    // A same-task callback can synchronously copy a diagnostic crop
    // without a PNG encode of the full canvas or an intervening RAF.
    if(typeof image==='function')return image(view.canvas);
    if(image)return view.canvas.toDataURL('image/png');
  }
  return {configure,replay};
}
