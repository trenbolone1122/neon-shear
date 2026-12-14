import {installedTier,type GraphicsTier} from './quality';

/** Immutable render graph requested at boot. The selected image tier is
 * intentionally orthogonal to encounter, clipping, asset visibility,
 * camera, motion, physics and enemy mesh eligibility. Driving one of those
 * from a quality setting would make the proof cameras meaningless.
 *
 * There is one orthographic directional shadow and two perspective work
 * shadows. There are no directional cascades. The reflection samples a
 * mip chain sized independently of the foreground composition. */
export interface Picture {
  readonly surfaceSize:1024|2048|4096;
  readonly sun:number;
  readonly work:number;
  readonly fog:Readonly<{width:number;height:number;layers:number}>;
  readonly world:number;
  readonly mirror:number;
  readonly mirrorFloor:number;
  readonly detail:number;
  readonly ao:number;
  readonly taps:number;
  readonly field:number;
  readonly veil:number;
  readonly adaptive:boolean;
}

const cameraOriginal={
  surfaceSize:4096,sun:3072,work:2048,fog:{width:208,height:118,layers:80},
  world:1,mirror:1,mirrorFloor:0,detail:0,ao:.75,taps:12,field:38912,veil:36864,adaptive:false
} as const;

/** Ultra and High share the same camera graph by reference. Only the
 * laminate source changes at High: the authored RGBA input is replaced
 * with the 4096 compressed array, not a new content set or film grade. */
export const pictures={
  ultra:cameraOriginal,
  high:cameraOriginal,
  medium:{
    ...cameraOriginal,surfaceSize:2048,sun:2560,work:1536,
    world:.76,detail:.36,mirror:.5,mirrorFloor:.5,
    fog:{width:128,height:72,layers:56},
  },
  low:{
    ...cameraOriginal,surfaceSize:1024,sun:2048,work:1024,
    world:.66,detail:.44,mirror:.5,mirrorFloor:.5,
    fog:{width:96,height:54,layers:40},
  },
} as const satisfies Readonly<Record<GraphicsTier,Picture>>;

export function picture():Picture {
  return pictures[installedTier('high')];
}

/** The exact scissor and conservative static spans are universal. Only the
 * mirror camera on explicitly reduced tiers may substitute a resident
 * reflected actor or reject a strictly subpixel reflected draw. */
export interface SubmissionPolicy {
  mirror:boolean;
  slices:boolean;
  prepareSlices:boolean;
  prepareProxy:boolean;
  proxy:boolean;
  smallPixels:number;
  cheapLights:boolean;
  scale:number;
}
/** The measured-build harness can exercise private fixtures. The consumer
 * entry point includes no commands, query flags or persistence for them. */
export function policyFor(tier:GraphicsTier,_backend:string):SubmissionPolicy {
  const reduced=tier==='medium'||tier==='low';
  return {
    mirror:true,slices:true,prepareSlices:false,prepareProxy:false,
    proxy:reduced,smallPixels:reduced ? .98 : 0,scale:0,
    // Both backends built new material variants during play when only
    // the mirror changed its lights. Reuse the complete source set.
    cheapLights:false,
  };
}
export const submissionPolicy=policyFor('ultra','webgpu');
/** Bind only once per renderer boot, before actor or district assembly.
 * Selection in the options panel cannot alter this record. A late release
 * from an older renderer must not reset a recovered renderer's policy. */
let active:SubmissionPolicy|undefined;
export function installSubmission(tier:GraphicsTier,backend:string):()=>void {
  const selected=active=policyFor(tier,backend);
  Object.assign(submissionPolicy,selected);
  return ()=>{
    if(active!==selected)return;
    active=undefined;
    Object.assign(submissionPolicy,policyFor('ultra','webgpu'));
  };
}
