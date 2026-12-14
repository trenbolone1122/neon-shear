/** Separate navigation paths for the REPRODUCIBLE GPU and STOCK tests.
 * Kiln's default and Vulkan modes BOTH opt into unsafe WebGPU. Never
 * substitute either one for a stock launch. Chrome is allowed to choose
 * SwiftShader itself in a stock displayless process; it must not be
 * supplied by the caller, nor mistaken for a working hardware route.
 *
 * The only pre-navigation observer is a message/counter audit. No
 * dispatchEvent, override of browser capabilities, or patched permission.
 * Chrome creates the actual opaque origin. No origin is spoofed.
 */
import {loadPlaywright,findChrome,launch} from '../../refs/kiln/cli/lib/browser.mjs';
import {restrictions} from './district_host.mjs';
import {installWorkerAudit,workerSummary} from '../perf/worker-audit.mjs';

// This intentionally matches the direct ANGLE case in world's
// drawing-buffer.mjs. Enabling Chrome's own Vulkan compositor is
// a different experiment from enabling ANGLE's Vulkan backend.
const direct=['--use-gl=angle','--use-angle=vulkan','--ignore-gpu-blocklist'];
const targets={
  webgpu:{graphics:'vulkan',args:[],expected:'webgpu',frame:false,search:''},
  webgl2:{graphics:'default',args:direct,expected:'webgl2',frame:false,search:'?webgl'},
  embedded:{graphics:'default',args:direct,expected:'webgl2',frame:true,search:'?webgl'},
};

export function courseTarget(mode) {
  if(!Object.hasOwn(targets,mode))throw Error('Unknown course launch mode');
  return {...targets[mode],args:targets[mode].args.slice(),mode};
}

const graphicsFilter=/^--(?:enable-unsafe-webgpu|enable-unsafe-swiftshader|enable-gpu-rasterization|use-angle|use-gl|use-vulkan|disable-vulkan-surface|disable-webgpu|disable-gpu|disable-webgl|ignore-gpu-blocklist|enable-webgpu)(?:=|$)/;
const featureFilter=/^(Vulkan|WebGPU|Dawn|WebGL|SwiftShader|ANGLE)/i;
export async function commandProof(browser) {
  // Never serialize general arguments, profile paths or environment
  // variables. Keep only explicit graphics options and version numbers.
  const cdp=await browser.newBrowserCDPSession();
  try {
    const raw=(await cdp.send('Browser.getBrowserCommandLine')).arguments;
    const switches=raw.filter(v=>graphicsFilter.test(v)&&/^[-a-z0-9=_.]+$/i.test(v));
    const features=raw.filter(v=>v.startsWith('--enable-features='))
      .flatMap(v=>v.slice('--enable-features='.length).split(','))
      .map(v=>v.split(/[<:\/]/)[0]).filter(v=>featureFilter.test(v)&&/^[a-z0-9_]+$/i.test(v));
    const {gpu}=await cdp.send('SystemInfo.getInfo');
    const renderer=String(gpu?.auxAttributes?.glRenderer??'');
    // Keep only the booleans required for the designations. Never
    // persist full browser arguments, adapter serials or profile paths.
    const designated=/NVIDIA .*RTX A4000/i.test(renderer);
    const software=/SwiftShader|llvmpipe|software rasterizer/i.test(renderer);
    const angle=/ANGLE/i.test(renderer)&&/Vulkan/i.test(renderer);
    const exact=direct.every(arg=>switches.includes(arg))&&
      !switches.some(v=>/^--(?:use-vulkan|disable-vulkan-surface)/.test(v))&&
      !features.some(v=>/^(?:Vulkan|WebGPU)/i.test(v));
    const fallback=switches.filter(v=>/^--use-angle=swiftshader(?:-webgl)?$/.test(v));
    return {browser:browser.version(),switches,features,designated,software,angle,
      direct:exact,automaticSoftware:fallback.length,overrides:switches.length+features.length};
  } finally { await cdp.detach(); }
}

export function observeEvents(page) {
  const pageErrors=[],consoleErrors=[],failedRequests=[],denials=[];
  page.on('pageerror',e=>pageErrors.push(e.message));
  page.on('console',event=>{
    if(event.type()!=='error')return;
    const msg=event.text();
    if(/^Blocked pointer lock\b/i.test(msg)&&/sandboxed/i.test(msg)&&/allow-pointer-lock/.test(msg))
      denials.push('Chrome blocked pointer lock in a sandbox without allow-pointer-lock');
    else consoleErrors.push(msg);
  });
  page.on('requestfailed',r=>failedRequests.push(r.failure()?.errorText??'request failed'));
  page.on('response',r=>{
    if (r.status()>=400) failedRequests.push('HTTP '+r.status());
  });
  return {pageErrors,consoleErrors,failedRequests,denials};
}

export async function openStock({root,width,height}) {
  const pw=loadPlaywright(root);
  const executablePath=findChrome();
  if(!pw||!executablePath)throw Error('Missing local Chrome or Playwright');
  // Kiln's launcher cannot be used here: its 'default' still overrides
  // the GPU policy. Ignore Playwright's synthetic graphics arguments
  // too. Any software choice below must be Chrome's native fallback.
  const args=['--headless=new','--no-sandbox','--disable-setuid-sandbox','--disable-dev-shm-usage',
    '--enable-automation','--mute-audio','--window-size='+width+','+height];
  if(args.some(v=>graphicsFilter.test(v)||v.startsWith('--enable-features=')))
    throw Error('Stock process launch list has a graphics override');
  const browser=await pw.chromium.launch({
    executablePath,headless:false,ignoreDefaultArgs:['--disable-gpu','--headless',
      '--enable-unsafe-swiftshader','--use-angle=swiftshader','--use-angle=swiftshader-webgl'],
    args,
  });
  try {
    const platform=await commandProof(browser);
    if(platform.overrides!==platform.automaticSoftware||platform.automaticSoftware&&!platform.software)
      throw Error('Unexpected effective GPU flags on stock Chrome');
    const context=await browser.newContext({viewport:{width,height},deviceScaleFactor:1});
    const page=await context.newPage();
    return {browser,context,page,platform,suppliedGPUFlags:0};
  } catch(error) {
    await browser.close().catch(()=>{});
    throw error;
  }
}

async function bareCourse(options,target) {
  const {width,height,timeout}=options;
  // An exposed strip of host page to the right lets the test cross the
  // actual iframe boundary and come back, without using magic coordinates
  // outside the browser window. No host pixels are included in the clip.
  const viewport={width:width+(target.frame?56:0),height};
  const {browser,context,page}=await launch({root:options.root,...viewport,
    gpu:target.graphics,args:target.args});
  try {
    const platform=await commandProof(browser);
    if(!platform.designated||!platform.angle||platform.software)
      throw Error('The designated hardware is not rendering this run');
    if(target.graphics==='default'&&!platform.direct)
      throw Error('Incorrect ANGLE launch switches');
    const probes=observeEvents(page);
    await page.addInitScript(installWorkerAudit);
    const start=Date.now();
    let surface=page;
    if(target.frame) {
      // Opaque origin, exact viewport. This single external shell is not
      // bundled, written to dist, or used for any game request. Using a
      // separate shell means no change to code or headers in the release.
      const url=new URL('private-host.html',options.url).href;
      await page.goto(url,{waitUntil:'load',timeout});
      if(await page.locator('iframe').getAttribute('sandbox')!==restrictions)
        throw Error('Incorrect browser sandbox');
      surface=page.frame('district');
      if(!surface)throw Error('Sandboxed district failed to load');
      // This observer belongs only to the outer document. In particular
      // it never sends a postMessage, updates a child control or proxies a
      // single input. It proves the physical crossing even when the child
      // renderer process does not receive the leave/out notification.
      await page.evaluate(()=>{
        const frame=document.querySelector('iframe');
        const moved=[];
        document.addEventListener('mousemove',ev=>{
          const area=frame.getBoundingClientRect();
          if(ev.clientX<area.right||ev.clientX>=innerWidth||ev.clientY<0||ev.clientY>=innerHeight) return;
          moved.push({x:ev.clientX,y:ev.clientY,buttons:ev.buttons,
            onHost:ev.target!==frame,trusted:ev.isTrusted});
        },{passive:true,capture:true});
        window.__crossings=()=>moved.slice();
      });
    } else {
      await page.goto(options.url,{waitUntil:'load',timeout});
    }
    const status=await surface.waitForFunction(()=>{
      if(window.__kiln?.ready||window.__kiln?.phase==='failed')return 'boot';
      if(document.getElementById('software-continue')?.getClientRects().length)return 'software';
      return '';
    },
      null,{polling:100,timeout});
    const software=await status.jsonValue()==='software';
    if(software)throw Error('Unexpected software fallback on the hardware run');
    const phase=await surface.evaluate(()=>window.__kiln.phase);
    const ev=surface.evaluate.bind(surface);
    const shoot=await context.newCDPSession(page);
    const binding={evaluate:ev,locator:surface.locator.bind(surface),
      waitForFunction:surface.waitForFunction.bind(surface),
      mouse:page.mouse,keyboard:page.keyboard,
      crossings:target.frame?()=>page.evaluate(()=>window.__crossings()):null,
      screenshot:args=>page.screenshot({...args,clip:{x:0,y:0,width,height}}),
      captureLossless:async()=>{
        const payload=await shoot.send('Page.captureScreenshot',{
          format:'png',fromSurface:true,optimizeForSpeed:true,captureBeyondViewport:false,
          clip:{x:0,y:0,width,height,scale:1},
        });
        return Buffer.from(payload.data,'base64');
      }};
    // A direct ANGLE swap may be discarded by the time an asynchronous
    // capture reaches the compositor. Read the actual drawing buffer
    // synchronously inside the engine render task, then put that PNG
    // directly below the actual HUD. Neither canvas nor UI is retouched.
    const api={
      state:()=>ev(()=>window.__kiln.state()),
      errors:()=>ev(()=>window.__kiln.errors.slice()),
      advance:ms=>ev(v=>window.__kiln.advance(v),ms),
      snap:n=>ev(v=>window.__kiln.snap(v),n),
      captureReadback:()=>ev(async()=>{
        const k=window.__kiln;
        const canvas=document.getElementById('game');
        const before=k.state(),backend=before.render?.backend;
        const result={backend,frame:before.frame,tick:before.step,appTime:before.time,
          width:canvas.width,height:canvas.height};
        k.lastFrame='';
        k.grab=true;
        try { await k.snap(1); }
        finally { k.grab=false; }
        const after=k.state();
        result.submitted=after.frame;
        result.step=after.step;
        result.time=after.time;
        // Do not request an extension or touch the GL context until
        // after the submitted frame has reached the readback boundary.
        if(backend==='webgl2') {
          const gl=canvas.getContext('webgl2');
          result.buffer={lost:gl.isContextLost(),error:gl.getError(),
            width:gl.drawingBufferWidth,height:gl.drawingBufferHeight,
            default:gl.getParameter(gl.FRAMEBUFFER_BINDING)===null,
            complete:gl.checkFramebufferStatus(gl.FRAMEBUFFER)===gl.FRAMEBUFFER_COMPLETE};
          const b=result.buffer;
          if(b.lost||b.error||!b.default||!b.complete||b.width!==canvas.width||b.height!==canvas.height)
            throw Error('Incomplete GL drawing buffer');
        }
        if(after.frame!==before.frame+1||after.step!==before.step||after.time!==before.time)
          throw Error('Capturing a still changed the simulation clock');
        if(!k.lastFrame?.startsWith('data:image/png;')||k.lastFrame.length<160000)
          throw Error('Missing or implausibly small drawing-buffer readback');
        result.encodedLength=k.lastFrame.length;
        const rect=canvas.getBoundingClientRect(),style=getComputedStyle(canvas);
        const mirror=document.createElement('img');
        mirror.setAttribute('aria-hidden','true');
        mirror.dataset.kilnCapture='true';
        Object.assign(mirror.style,{position:'fixed',pointerEvents:'none',margin:'0',padding:'0',
          border:'0',maxWidth:'none',maxHeight:'none',left:rect.left+'px',top:rect.top+'px',
          width:rect.width+'px',height:rect.height+'px',zIndex:style.zIndex,
          visibility:style.visibility,opacity:style.opacity,imageRendering:style.imageRendering});
        canvas.after(mirror);
        mirror.src=k.lastFrame;
        await mirror.decode();
        if(mirror.naturalWidth!==canvas.width||mirror.naturalHeight!==canvas.height)
          throw Error('Readback dimensions changed');
        return result;
      }),
    };
    const audit=async()=>workerSummary(await ev(()=>window.__workerAudit));
    return {ok:phase==='ready',phase,bootMs:Date.now()-start,browser,launch:platform,software,audit,
      api,page:binding,...probes,close:()=>browser.close()};
  } catch(error) {
    await browser.close().catch(()=>{});
    throw error;
  }
}

export async function openCourse({url,mode,...setup}) {
  const target=courseTarget(mode);
  const options={...setup,url:url+target.search};
  return bareCourse(options,target);
}
