/**
 * The atmosphere has one optical integral, shared by solid and transparent
 * scene materials, rain, smoke, glints, particles and the planar reflection.
 * Native WebGPU is used only for the two compute kernels and an optional
 * isolated stopwatch. Three owns the sampled RGBA16F 3D texture and all
 * rendering. No touching, reading or resolving the main depth buffer.
 */
import * as T from 'three/webgpu';
import * as nodes from 'three/tsl';
import type { District } from '../world/blueprint';
import { at } from '../world/blueprint';
import { climate,PracticalField,span,type VolumePixels } from './light-field';
import { blueNoise,curve,offset,qualities,vapour,type Tier } from './strata';
import { scatteringProgram } from './scatter-program';
import type { RainState } from './weather';

// Three's public renderer intentionally hides the GPUDevice, texture views
// and timestamp extension. Confine the native WebGPU bridge to this module.
type Native=any;
type Node=any;
type ShadowLight=T.DirectionalLight|T.SpotLight;
const {Fn,uniform,vec3,vec4,cameraPosition,cameraViewMatrix,positionWorld,
  screenUV,texture3D,output,abs,max,clamp,log2,smoothstep}=nodes as Node;
const labelA='Air / inject and reproject',labelB='Air / depth integral';
const usage={
  texture:{upload:2,sample:4,store:8},
  buffer:{read:1,source:4,destination:8,uniform:64,resolve:512},
};
const v4=(a:Float32Array,i:number,x:number,y:number,z:number,w:number)=>{
  a[i]=x;a[i+1]=y;a[i+2]=z;a[i+3]=w;
};
type Spot={light:T.SpotLight;owner:number;weight:number};
type Stats={label:string;width:number;height:number;depth:number;gpuMs:number|null};

/** Pass times are collected ONLY on the inspector's explicit request.
 * Normal play never waits on the device, maps a buffer or writes a query. */
function meter(device:Native,width:number,height:number,layers:number) {
  let queries:Native,resolve:Native,read:Native,armed=false,valid=false;
  return {
    begin() {
      if (!device.features.has('timestamp-query')) return;
      if(!queries) {
        queries=device.createQuerySet({type:'timestamp',count:4});
        resolve=device.createBuffer({label:'Air / stamp copy',size:32,usage:usage.buffer.resolve|usage.buffer.source});
        read=device.createBuffer({label:'Air / stamp staging',size:32,usage:usage.buffer.read|usage.buffer.destination});
      }
      valid=false;armed=true;
    },
    descriptor(label:string,start:number) {
      return armed?{label,timestampWrites:{querySet:queries,beginningOfPassWriteIndex:start,endOfPassWriteIndex:start+1}}:{label};
    },
    resolve(enc:Native) {
      if(!armed) return;
      enc.resolveQuerySet(queries,0,4,resolve,0);
      enc.copyBufferToBuffer(resolve,0,read,0,32);
      armed=false;valid=true;
    },
    async end():Promise<Stats[]> {
      armed=false;
      if(!valid) return [];
      await read.mapAsync(1);
      try {
        const q=new BigUint64Array(read.getMappedRange());
        return [labelA,labelB].map((label,i)=>({
          label,width,height,depth:layers,gpuMs:Number(q[2*i+1]-q[2*i])*1e-6,
        }));
      } finally {read.unmap();valid=false;}
    },
    destroy() {queries?.destroy();resolve?.destroy();read?.destroy();},
  };
}

export function openVolume(renderer:T.WebGPURenderer,scene:T.Scene,camera:T.PerspectiveCamera,
  city:District,field:PracticalField,key:T.DirectionalLight,spots:Spot[],
  fixtures:readonly {mist:number}[],rain:RainState,tier:Tier) {
  const backend=renderer.backend as Native;
  if(!backend.isWebGPUBackend||!backend.device) throw new Error('Volumetric atmosphere requires a WebGPU device');
  const device=backend.device,queue=device.queue;
  const shape=qualities[tier],{width,height,layers}=shape,h=height*1.5;
  const stopwatch=meter(device,width,height,layers);
  const keep:Native[]=[];
  const dimensions=[width,h,layers];
  const atlas=new T.Storage3DTexture(width,h,layers);
  atlas.name='Air / cumulative in-scatter and transmittance';
  atlas.type=T.HalfFloatType;atlas.format=T.RGBAFormat;
  atlas.generateMipmaps=false;
  atlas.magFilter=atlas.minFilter=T.LinearFilter;
  renderer.initTexture(atlas);
  const integral=backend.get(atlas).texture.createView({baseMipLevel:0,mipLevelCount:1});
  function tracked(o:Native) {keep.push(o);return o;}
  function temporary(label:string) {
    const tex=device.createTexture({label,size:dimensions,dimension:'3d',format:'rgba16float',
      usage:usage.texture.store|usage.texture.sample});
    return tracked(tex).createView();
  }
  const history=[temporary('Air / incoming A'),temporary('Air / incoming B')];
  const layout=(p:VolumePixels)=>({bytesPerRow:p.width*4,rowsPerImage:p.height});
  function upload(label:string,data:VolumePixels,dim='3d') {
    const size=[data.width,data.height,data.depth];
    const texture=tracked(device.createTexture({label,dimension:dim,size,format:'rgba8unorm',
      usage:usage.texture.upload|usage.texture.sample}));
    queue.writeTexture({texture},data.data,layout(data),size);
    return texture;
  }
  const started=performance.now();
  field.bake();
  const lights=upload('Air / incident lamp radiance',field.atlas);
  const addresses=upload('Air / lit brick index',field.index);
  const {x,y,z}=field.origin;
  const pixels=field.atlas;
  field.releasePixels();
  const grit=upload('Air / blue noise rank',blueNoise(city.seed),'2d');
  const clouds=upload('Air / advecting density',vapour(city.seed));
  const areas=upload('Air / height and climate',climate(city),'2d');
  const bakeMs=performance.now()-started;
  const linear=device.createSampler({minFilter:'linear',magFilter:'linear'});
  const repeat=device.createSampler({minFilter:'linear',magFilter:'linear',
    addressModeU:'repeat',addressModeV:'repeat',addressModeW:'repeat'});
  const reversed=renderer.reversedDepthBuffer;
  const contact=device.createSampler({minFilter:'linear',magFilter:'linear',compare:reversed?'greater-equal':'less-equal'});
  const fallback=tracked(device.createTexture({label:'Air / prewarm only',format:'depth32float',
    size:[1,1],usage:usage.texture.sample}));
  const program=scatteringProgram(shape);
  const kernel=(label:string,code:string,entryPoint:string)=>device.createComputePipeline({
    label,layout:'auto',compute:{module:device.createShaderModule({label,code}),entryPoint},
  });
  const inject=kernel(labelA,program.inject,'inject'),sum=kernel(labelB,program.integrate,'accumulate');
  const constants=new Float32Array(136);
  const uniformBuffer=tracked(device.createBuffer({label:'Air / frustum and lighting',size:constants.byteLength,
    usage:usage.buffer.destination|usage.buffer.uniform}));
  const block={buffer:uniformBuffer};
  const group=(pipe:Native,resources:Native[])=>device.createBindGroup({layout:pipe.getBindGroupLayout(0),
    entries:resources.map((resource,binding)=>({binding,resource}))});
  const accumulate=history.map(view=>group(sum,[block,view,integral]));
  const mapped=[key,...spots.map(s=>s.light)];
  const slots=[clouds.createView(),grit.createView(),areas.createView(),addresses.createView(),
    lights.createView(),linear,repeat];
  const oldMaps:Native[]=[],shadeViews:Native[]=[];
  let gather:Native[]=[];
  const shadowImage=(l:ShadowLight)=>{
    const map=l.shadow.map?.depthTexture;
    return map&&backend.has(map)&&backend.get(map).texture||fallback;
  };
  function refresh() {
    let changed=!gather.length;
    for(let i=0;i<mapped.length;i++) {
      const tex=shadowImage(mapped[i]);
      if(tex===oldMaps[i]) continue;
      oldMaps[i]=tex;shadeViews[i]=tex.createView({aspect:'depth-only'});
      changed=true;
    }
    if(changed) gather=history.map((write,i)=>group(inject,[block,history[1-i],write,...slots,...shadeViews,contact]));
  }
  const oldClip=new T.Matrix4(),previousEye=new T.Vector3(1e6,1e6,1e6);
  const lastAxis=new T.Vector3(),forward=new T.Vector3();
  const oldOwner=[-1,-1];
  const mirrorEye=uniform(-4096);
  const pit=at(city.sections[3],3.961,4.713,13.211);
  v4(constants,20,x,y,z,1/span);
  v4(constants,24,1/pixels.width,1/pixels.height,1/pixels.depth,reversed?1:-1);
  v4(constants,124,pit.x,pit.y,pit.z,32.141);
  const fan=city.props.find(p=>p.type==='turbine');
  if(fan) {
    v4(constants,128,fan.origin.x,fan.origin.y,fan.origin.z,5.783);
    v4(constants,132,fan.s,0,fan.c,fan.variation?-1.164:.972);
  }
  const direction=new T.Vector3();
  let oldElevation=-4096,oldTime=-1,frames=0,cuts=0,shadows=0,rebaked=0;
  let oldLighting=-1,relights=0;
  let refreshPhase=-1,refreshRows=0,cutRelights=0;
  function dispatch(phase:number,rows:number) {
    queue.writeBuffer(uniformBuffer,0,constants);
    const enc=device.createCommandEncoder({label:'Air / district atmosphere'});
    const first=enc.beginComputePass(stopwatch.descriptor(labelA,0));
    first.setPipeline(inject);first.setBindGroup(0,gather[phase]);
    first.dispatchWorkgroups(Math.ceil(width/4),Math.ceil(rows/4),Math.ceil(layers/4));
    first.end();
    const second=enc.beginComputePass(stopwatch.descriptor(labelB,2));
    second.setPipeline(sum);second.setBindGroup(0,accumulate[phase]);
    second.dispatchWorkgroups(Math.ceil(width/8),Math.ceil(rows/8));
    second.end();
    stopwatch.resolve(enc);queue.submit([enc.finish()]);
  }
  // On a displacement larger than the overlap of our light cameras the
  // very first sample previously used the atlas aperture approximation.
  // That is safe in a shadowless visitor view, but left the sky a frame
  // darker during a respawn. The directional map is also submitted for
  // THIS frame. Three calls onAfterRender after that nested pass reaches
  // the queue and BEFORE its enclosing mirror/eye pass is submitted.
  //
  // Re-light only that one invalid frame in place. Neither the clock,
  // the wind, history index, light-owner swap nor the geometry advances.
  // Leave the first dispatch intact: a map/debug-only visit might never
  // draw a caster, and publishing the previous district is never valid.
  const originalAfter=scene.onAfterRender;
  const afterMap:typeof scene.onAfterRender=function(...args) {
    originalAfter.apply(scene,args);
    if(refreshPhase<0||args[2]!==key.shadow.camera)return;
    const phase=refreshPhase;
    refreshPhase=-1;
    refresh();
    if(oldMaps[0]===fallback)return;
    key.shadow.matrix.toArray(constants,48);
    constants[31]=1;constants[16]=0;
    dispatch(phase,refreshRows);
    shadows++;oldLighting|=1;cutRelights++;
  };
  scene.onAfterRender=afterMap;
  function submit(clock:number,elevation:number) {
    refreshPhase=-1;
    const eye=camera.position;
    camera.getWorldDirection(forward);
    const delta=eye.distanceTo(previousEye),dt=clock-oldTime;
    const turn=forward.dot(lastAxis);
    const pages=field.update((chunk,x,y,z)=>{
      queue.writeTexture({texture:lights,origin:[x,y,z]},chunk.data,layout(chunk),
        [chunk.width,chunk.height,chunk.depth]);
    });
    rebaked+=pages;
    const cut=delta>5.7||turn<.739||dt>.3||dt<0||pages>0;
    if(cut) cuts++;
    const confidence=cut?0:Math.max(.18,.791-.061*delta-.674*(1-turn));
    const a=camera.matrixWorld.elements,p=camera.projectionMatrix.elements;
    v4(constants,0,eye.x,eye.y,eye.z,clock);
    v4(constants,4,a[0]/p[0],a[1]/p[0],a[2]/p[0],p[8]);
    v4(constants,8,a[4]/p[5],a[5]/p[5],a[6]/p[5],p[9]);
    v4(constants,12,forward.x+p[8]*constants[4]+p[9]*constants[8],
      forward.y+p[8]*constants[5]+p[9]*constants[9],
      forward.z+p[8]*constants[6]+p[9]*constants[10],elevation);
    v4(constants,16,confidence,frames%233,oldElevation,0);
    v4(constants,120,rain.intensity,rain.wind.x,rain.wind.z,0);
    mirrorEye.value=elevation>-1000?2*elevation-eye.y:-4096;
    oldClip.toArray(constants,32);
    refresh();
    // Read the previous completed shadow images with THEIR matrices, not
    // the matrices the renderer will use after moving this frame's light.
    // On rebinding an actual fixture, no shaft uses the previous owner's
    // occluder. The hot spot waits until the new map has been drawn.
    direction.subVectors(key.position,key.target.position).normalize();
    const validSun=oldMaps[0]!==fallback&&delta<8;
    shadows=+validSun;
    let lighting=+validSun;
    v4(constants,28,direction.x,direction.y,direction.z,validSun?1:0);
    key.shadow.matrix.toArray(constants,48);
    for(let i=0;i<2;i++) {
      const info=spots[i],l=info.light,source=fixtures[info.owner],k=96+12*i;
      l.shadow.matrix.toArray(constants,64+16*i);
      const valid=source&&oldMaps[i+1]!==fallback&&info.owner===oldOwner[i];
      direction.subVectors(l.target.position,l.position).normalize();
      const gain=valid?source.mist*l.intensity*.196:0;
      if(valid) shadows++;
      if(valid) lighting|=2<<i;
      v4(constants,k,l.position.x,l.position.y,l.position.z,1/Math.max(.1,l.distance));
      v4(constants,k+4,direction.x,direction.y,direction.z,Math.cos(l.angle));
      v4(constants,k+8,l.color.r,l.color.g,l.color.b,gain);
      oldOwner[i]=info.owner;
    }
    // The first view after a camera cut cannot use the previous district's
    // depth maps. Nor is that first view a valid history for the following
    // frame, when those maps finally exist. Allowing the unlit frame to
    // survive only in the centre of the viewport left a bright, two-cell
    // band along its edges. Refresh the whole volume on either transition.
    if(lighting!==oldLighting) {
      constants[16]=0;oldLighting=lighting;relights++;
    }
    const rows=elevation>-1000?h:height,phase=frames%2;
    dispatch(phase,rows);
    if(cut&&!validSun&&frames>0&&key.shadow.needsUpdate) {
      refreshPhase=phase;refreshRows=rows;
    }
    oldClip.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse);
    previousEye.copy(eye);oldElevation=elevation;oldTime=clock;lastAxis.copy(forward);frames++;
  }
  // Cumulative values live at slice ENDS. Centre the texture read there;
  // a depth inside a voxel interpolates the ray's integral continuously.
  // Screen UV comes from this pass's viewport, not a presumed 1080p size.
  const sample=(position:Node)=>{
    const mirror=abs(cameraPosition.y.sub(mirrorEye)).lessThan(.0041);
    const positive=max(.0,cameraViewMatrix.mul(vec4(position,1)).z.negate());
    const metres=nodes.length(cameraPosition.sub(position)) as Node;
    const end=positive.mul(nodes.min(1,metres.max(.0001).reciprocal().mul(205)));
    const index=log2(end.div(offset).add(1)).div(curve).sub(.5/layers);
    const u=mirror.select(clamp(screenUV.x.mul(.5),.5/width,.5-.5/width),screenUV.x);
    const v=mirror.select(clamp(screenUV.y.mul(1/3).add(2/3),2/3+.5/h,1-.5/h),
      clamp(screenUV.y.mul(2/3),.5/h,2/3-.5/h));
    const field=texture3D(atlas,vec3(u,v,index)).level(0);
    // The far representations may disappear only once their contribution
    // is provably zero. Continue the inscatter itself through the last slice.
    return vec4(field.rgb,field.a.mul(smoothstep(132,205,metres).oneMinus()));
  };
  const previous=scene.userData.fogSample;
  scene.userData.fogSample=sample;
  scene.userData.fogMeter=stopwatch;
  scene.fogNode=Fn(()=>{
    const optical=sample(positionWorld);
    return vec4(output.rgb.mul(optical.a).add(optical.rgb),output.a);
  })();
  return {
    submit,
    state:()=>({tier,width,height,layers,frames,cuts,relights,cutRelights,shadows,rebaked,bakeMs:Math.round(bakeMs),
      eyeMiB:+(width*h*layers*24/1048576).toFixed(2),...field.stats()}),
    dispose() {
      if(scene.onAfterRender===afterMap)scene.onAfterRender=originalAfter;
      refreshPhase=-1;
      delete scene.userData.fogMeter;
      if(previous) scene.userData.fogSample=previous;else delete scene.userData.fogSample;
      stopwatch.destroy();
      for(const item of keep) item.destroy();
      atlas.dispose();
    },
  };
}
