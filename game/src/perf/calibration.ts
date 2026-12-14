import type {RendererHost} from 'kiln-engine/render';
import type {Context} from '../enemies/data';
import {announceQuality,parseTier,type GraphicsTier} from './quality';
import {installSubmission} from './picture';
import {installFinishes} from './finishAtlas';
import {elapsedMs,cacheEpoch} from './elapsed';
import {adapterLimit,atMost,identifyAdapter,type AdapterClass,type DriverInfo} from './adapter';

const profile='graphics.probe.v4';
type Measurement={duration:number;backend:string;compressed:boolean;ms:number;at:number;capacity:number;adapter:AdapterClass;diagnostic?:GraphicsTier};
type Selection={tier:GraphicsTier;reason:string;test?:Measurement;cached:boolean};
const pixelBase=1920*1080;
const width=1280,height=720;
// A real offscreen graphics workload: three layers of subpixel triangles
// and view-varying arithmetic in a linear half-float target. The browser
// never reads back, composites, or displays a single benchmark pixel.
// The result is a conservative device classification, NOT reported FPS.
const shader=`
struct Surface {
  @builtin(position) screen : vec4f,
  @location(0) p : vec3f,
}
@vertex fn vertex(@builtin(vertex_index) id:u32,@builtin(instance_index) layer:u32)->Surface {
  let corners=array<vec2f,6>(
    vec2f(0,0),vec2f(1,0),vec2f(0,1),vec2f(0,1),vec2f(1,0),vec2f(1,1));
  let cell=id/6u;
  let uv=(vec2f(f32(cell%640u),f32(cell/640u))+corners[id%6u])/vec2f(640,360);
  let k=0.37+f32(layer)*0.24;
  let phase=uv*vec2f(5.7,3.1)+k;
  let peak=sin(phase.x)*cos(phase.y);
  var v:Surface;
  v.screen=vec4f(uv*2.0-vec2f(1.0),k*0.75,1.0);
  v.p=vec3f(uv.x+k,uv.y,peak);
  return v;
}
@fragment fn fragment(f:Surface)->@location(0) vec4f {
  let N=normalize(vec3f(f.p.z,f.p.y-f.p.x,0.71));
  let eye=normalize(vec3f(0.2-f.p.x,1.17-f.p.y,1.6));
  let hue=mix(vec3f(0.07,0.18,0.36),vec3f(0.66,0.157,0.01),abs(f.p.z));
  var light=vec3f(0.02);
  for(var i=0u;i<4u;i++) {
    let s=f32(i)*0.261;
    let r=vec3f(0.47+s,0.87-s,0.93+s)-f.p;
    let wi=normalize(r);
    let h=normalize(wi+eye);
    let lambert=max(dot(N,wi),0.0);
    let specular=pow(max(dot(h,N),0.0),23.0);
    light+=(lambert*hue+specular*vec3f(0.23,0.51,0.71))/(0.13+dot(r,r));
  }
  return vec4f(light,1.0);
}`;
// Keep the browser-only probe local; the engine also type-checks under
// DOM-only TypeScript installations that do not ship WebGPU ambient types.
interface ProbeDevice {
  features:{has(name:string):boolean};
  createShaderModule(d:{label:string;code:string}):unknown;
  createTexture(d:{label:string;format:string;size:number[];usage:number}):
    {createView():unknown;destroy():void};
  createRenderPipelineAsync(d:{
    label:string;layout:'auto';primitive:{topology:string};
    vertex:{module:unknown;entryPoint:string};
    fragment:{module:unknown;entryPoint:string;targets:{format:string}[]};
  }):Promise<unknown>;
  createCommandEncoder(d:{label:string}):{
    beginRenderPass(d:{colorAttachments:Array<{
      view:unknown;loadOp:string;storeOp:string;clearValue:{r:number;g:number;b:number;a:number};
    }>}):{setPipeline(p:unknown):void;draw(vertices:number,instances:number):void;end():void};
    finish():unknown;
  };
  queue:{submit(commands:unknown[]):void;onSubmittedWorkDone():Promise<void>};
}
type Driver=DriverInfo&{device?:ProbeDevice};
export function medianMs(samples:readonly number[]):number {
  const values=samples.filter(v=>Number.isFinite(v)&&v>0).slice().sort((a,b)=>a-b);
  if(values.length<3)return Infinity;
  const middle=values.length>>1;
  return values.length%2?values[middle]:(values[middle-1]+values[middle])/2;
}
export function chooseTier(ms:number,capacity:number,pixels:number,compressed:boolean):GraphicsTier {
  // Advertised system RAM is NOT graphics RAM. It can only lower a
  // choice, never prove that a device has enough local memory for Ultra.
  // Texture sizes may change at boot. Mesh and collision stay on L0.
  if(!compressed||!Number.isFinite(ms)||!(ms>0)||!(pixels>0)||capacity<=4)return 'low';
  const cost=ms*(.62+.38*Math.max(.5,pixels/pixelBase));
  if(cost>4.6)return 'low';
  if(cost>2.5)return 'medium';
  if(cost>1.25||capacity<8)return 'high';
  return 'ultra';
}
async function probe(device:ProbeDevice):Promise<number> {
  const module=device.createShaderModule({label:'Display / load probe',code:shader});
  const format='rgba16float';
  const texture=device.createTexture({label:'Display / boot surface',format,
    size:[width,height],usage:0x10 /* GPUTextureUsage.RENDER_ATTACHMENT */});
  try {
    const pipeline=await device.createRenderPipelineAsync({
      label:'Display / boot sample',layout:'auto',primitive:{topology:'triangle-list'},
      vertex:{module,entryPoint:'vertex'},
      fragment:{module,entryPoint:'fragment',targets:[{format}]},
    });
    const view=texture.createView();
    async function draw(){
      const command=device.createCommandEncoder({label:'Display / boot sample'});
      const pass=command.beginRenderPass({colorAttachments:[{view,loadOp:'clear',storeOp:'store',
        clearValue:{r:0,g:0,b:0,a:1}}]});
      pass.setPipeline(pipeline);
      pass.draw(640*360*6,3);
      pass.end();
      const buffer=command.finish();
      const begin=elapsedMs();
      device.queue.submit([buffer]);
      await device.queue.onSubmittedWorkDone();
      return elapsedMs()-begin;
    }
    // First creation, shader compilation and an idle adapter's ramp-up
    // are not estimates of steady throughput. Warm independently.
    const first=await draw();
    if(first>225)return Infinity;
    await draw();
    const samples:number[]=[];
    for(let n=0;n<7;n++) {
      const ms=await draw();
      samples.push(ms);
      if(n>=2&&medianMs(samples)>20)break;
    }
    return medianMs(samples);
  } finally { texture.destroy(); }
}

/** Fully manual, URL-selected and studio boots must never pay the extra
 * work or change their capture graph. A menu selection is applied only
 * at a new boot; one explicit launch argument has highest precedence. */
export async function calibrate(ctx:Context,host:RendererHost,lab:boolean,recoveryTier?:GraphicsTier):Promise<Selection> {
  const saved=parseTier(ctx.settings.get('quality'));
  const query=new URLSearchParams(location.search);
  const requested=query.has('quality')?parseTier(ctx.flags.quality):saved;
  const recover=parseTier(recoveryTier);
  const session=lab?undefined:identifyAdapter(host);
  let choice:Selection;
  if(recover!=='auto') {
    // A recovery is a continuation of the already selected session,
    // not a fresh timing run and not a change to the stored preference.
    // Auto may only restore the same or a lower budget on a changed
    // renderer. In particular never restore Ultra onto software.
    const tier=session&&requested==='auto'
      ?atMost(recover,adapterLimit(session.bucket,host.backend)):recover;
    choice={tier,reason:'Restored after a graphics reset.',cached:false};
  } else if(requested!=='auto'||lab||ctx.flags.manual) {
    choice={tier:requested==='auto'?'ultra':requested,
      reason:query.has('quality')?'Fixed by launch options.':lab||ctx.flags.manual?'Capture settings.':'Saved preference.',
      cached:false};
  } else {
    const adapter=session?.bucket??'unknown';
    // A busy tab can distort a short benchmark by an order of magnitude.
    // The selected asset set is derived from the measured board residency
    // ceiling. The standalone diagnostic is no longer a boot dependency.
    const tier=adapterLimit(adapter,host.backend);
    choice={tier,cached:false,
      reason:adapter==='software'?'Compatibility settings.':
        adapter==='unknown'?'Graphics card not recognised. Conservative settings.':
        adapter==='integrated'?'Integrated graphics.':
        'Selected for the graphics card’s memory class.'};
    if(query.has('graphicsProbe')&&host.backend==='webgpu'&&adapter!=='software') {
      const profile=await diagnose(ctx,host,adapter);
      choice={...choice,...profile};
    }
  }
  ctx.flags.quality=choice.tier;
  ctx.scope.add(announceQuality(ctx.settings,choice.tier,choice.reason),'display / graphics tier');
  if(!lab) {
    ctx.scope.add(installSubmission(choice.tier,host.backend),'district / camera policy');
    ctx.scope.add(installFinishes(choice.tier),'district / full precision finish table');
  }
  return choice;
}

/** Opt-in diagnostic only. Never called by normal players, video
 * captures, automatic recovery, the title or the settings screen. */
async function diagnose(ctx:Context,host:RendererHost,adapter:AdapterClass) {
    const driver=host.renderer.backend as unknown as Driver;
    const device=driver.device;
    const compressed=!!device&&(device.features.has('texture-compression-bc')||
      device.features.has('texture-compression-astc')||device.features.has('texture-compression-etc2'));
    const memory=(navigator as Navigator&{deviceMemory?:number}).deviceMemory;
    const capacity=typeof memory==='number'&&memory>0?memory:6;
    const pixels=Math.max(1,host.canvas.clientWidth)*Math.max(1,host.canvas.clientHeight)*
      Math.min(window.devicePixelRatio||1,2)**2;
    const cached=ctx.store.get<Measurement|null>(profile,null);
    const age=cached?cacheEpoch()-cached.at:-1;
    const valid=cached&&cached.backend===host.backend&&cached.compressed===compressed&&cached.adapter===adapter&&
      cached.capacity===capacity&&Number.isFinite(cached.ms)&&cached.ms>0&&age>=0&&age<7*86400000;
    let test:Measurement;
    if(valid)test=cached;
    else {
      ctx.boot.set(9,'Checking graphics speed');
      const began=elapsedMs();
      let ms=Infinity;
      if(device&&host.backend==='webgpu'&&adapter!=='software') {
        try {ms=await probe(device);}
        catch {ctx.log.warn('render','Display test unavailable; selecting conservative settings.');}
      }
      test={ms,backend:host.backend,compressed,capacity,adapter,at:cacheEpoch(),duration:elapsedMs()-began};
      if(Number.isFinite(ms)&&ms>0)ctx.store.set(profile,test);
    }
    return {test:{...test,diagnostic:chooseTier(test.ms,capacity,pixels,compressed)},cached:!!valid};
}

/** A fixed world pass has already applied the selected tier's scale.
 * Never multiply that by another reduction of the final drawing buffer:
 * doing so would also shrink the native foreground, post and UI. Keep the
 * engine's neutral entry for the existing display host on all four tiers. */
export function scaleLadder(_tier:GraphicsTier) {
  return [{scale:1,off:[] as string[]}];
}
export function safeDisplay(screen:string|undefined,paused:boolean):boolean {
  return paused&&(screen==='title'||screen==='pause'||screen==='result'||screen==='options');
}
