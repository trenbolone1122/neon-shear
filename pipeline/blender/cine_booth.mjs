/**
 * Loopback-only recording booth. Use this ONLY for the offline edit.
 * Stock and live acceptance runs must keep their original browser
 * permission, storage, network and input behavior.
 *
 * The one intercepted resource is the main document. It is served
 * byte-for-byte from the local master and given restrictive response
 * headers, not additional code. JS, WASM, art and worker imports are
 * then served through the ordinary build server. The only allowed POST
 * destination is our separately bound, per-run RGBA encoder on loopback.
 */
import {createHash} from 'node:crypto';
import {launch} from '../../refs/kiln/cli/lib/browser.mjs';
import {commandProof,observeEvents} from './district_browser.mjs';

const must=(ok,why)=>{if(!ok)throw Error(why);};
const digest=data=>createHash('sha256').update(data).digest('hex');
const permissions='camera=(), microphone=(), geolocation=(), payment=(), usb=(), display-capture=()';
const policy=[
  "default-src 'none'",
  "script-src 'self' blob: 'unsafe-inline' 'unsafe-eval' 'wasm-unsafe-eval'",
  "style-src 'self' 'unsafe-inline'",
  "worker-src 'self' blob:",
  "img-src 'self' blob: data:",
  "font-src 'self' blob: data:",
  "media-src 'self' blob: data:",
  "connect-src 'self' data: blob: http://127.0.0.1:*",
  "form-action 'none'",
  "base-uri 'none'",
  "frame-ancestors 'none'",
].join('; ');

function memoryOnly() {
  // Refuse persistent access before the game imports. This exercises
  // Kiln's real memory store, without manufacturing preference data.
  // Do not modify clocks, random numbers, key bindings or the renderer.
  for(const field of ['localStorage','sessionStorage','indexedDB','caches']) {
    Object.defineProperty(window,field,{
      configurable:false,enumerable:true,
      get(){throw new DOMException('Private capture: no persistence','SecurityError');},
    });
  }
  let violations=0;
  addEventListener('securitypolicyviolation',()=>{violations++;});
  Object.defineProperty(window,'__checkBooth',{value:async()=>{
    let blocked=0;
    for(const field of ['localStorage','sessionStorage','indexedDB','caches']) {
      try{void window[field];}
      catch(error){if(error.name==='SecurityError')blocked++;}
    }
    const privacy=document.permissionsPolicy??document.featurePolicy;
    const microphone=(await navigator.permissions.query({name:'microphone'})).state;
    const camera=(await navigator.permissions.query({name:'camera'})).state;
    return {blocked,violations,storage:window.__kiln.state().storage,microphone,camera,
      noMic:privacy?!privacy.allowsFeature('microphone'):false,
      noCamera:privacy?!privacy.allowsFeature('camera'):false};
  }});
}

export async function openBooth({url,root,width,height,timeout,pageDigest}) {
  const site=new URL(url);
  must(site.protocol==='http:'&&site.hostname==='127.0.0.1'&&site.port&&site.pathname==='/'&&
    !site.username&&!site.password,'Only the private master may enter the booth');
  const session=await launch({root,width,height,gpu:'vulkan',
    args:['--disable-background-networking','--disable-sync','--no-pings',
      '--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1']});
  const {page,context,browser}=session;
  try {
    const platform=await commandProof(browser);
    must(platform.designated&&platform.angle&&!platform.software&&platform.features.includes('Vulkan'),
      'Recording requires the designated hardware');
    const problems=observeEvents(page);
    const network={game:0,encoder:0,preflight:0,other:0,sockets:0,denied:0};
    let encoder='';
    page.on('request',request=>{
      const location=new URL(request.url());
      const method=request.method();
      if(location.origin===site.origin&&['GET','HEAD'].includes(method))network.game++;
      else if(location.origin===encoder&&/^\/frame\/\d+$/.test(location.pathname)&&
              ['OPTIONS','POST'].includes(method)) {
        if(method==='POST')network.encoder++;
        else network.preflight++;
      } else if(!['data:','blob:'].includes(location.protocol))network.other++;
    });
    page.on('websocket',()=>{network.sockets++;});
    // No service-worker registration in this build. A fresh, ephemeral
    // context and an explicit deny-list prevent media acquisition even
    // on hosts that have physical devices and pre-existing permissions.
    await context.grantPermissions([],{origin:site.origin});
    await page.addInitScript(memoryOnly);
    // The exact navigation only, once: the 8 MiB per-frame encoder traffic
    // must NOT pass through a Javascript request-body or route handler.
    let unchanged=false;
    await page.route(url,async route=>{
      const response=await route.fetch({maxRedirects:0});
      if(response.status()!==200||digest(await response.body())!==pageDigest) {
        network.denied++;
        return route.abort();
      }
      unchanged=true;
      await route.fulfill({response,headers:{...response.headers(),
        'content-security-policy':policy,'permissions-policy':permissions,
        'referrer-policy':'no-referrer','cache-control':'no-store'}});
    },{times:1});
    const began=Date.now();
    const entry=await page.goto(url,{waitUntil:'domcontentloaded',timeout});
    must(unchanged&&entry?.status()===200&&entry.headers()['content-security-policy']===policy&&
      entry.headers()['permissions-policy']===permissions,'Missing recording policy');
    await page.waitForFunction(()=>window.__kiln?.ready||window.__kiln?.phase==='failed',
      null,{timeout,polling:100});
    const boot=await page.evaluate(async()=>{
      const k=window.__kiln;
      if(k.ready)await k.stepOnly(0);
      return {phase:k.phase,version:k.version,faults:window.__kilnFaults?.length??0};
    });
    const bootMs=Date.now()-began;
    must(boot.phase==='ready'&&!boot.faults,'Game failed in the recording booth');
    await page.waitForSelector('#kiln-boot',{state:'detached',timeout:10000});
    const api={
      call:(name,args=[])=>page.evaluate(([name,args])=>window.__kiln.call(name,...args),[name,args]),
      view:lens=>page.evaluate(v=>window.__kiln.view(v?.[0]??null,v?.[1],v?.[2]),lens),
      state:()=>page.evaluate(()=>window.__kiln.state()),
      errors:()=>page.evaluate(()=>window.__kiln.errors.slice()),
    };
    const setEncoder=origin=>{
      const target=new URL(origin);
      must(!encoder&&target.protocol==='http:'&&target.hostname==='127.0.0.1'&&target.port&&
        target.origin!==site.origin&&target.origin===origin,'Unowned film transport');
      encoder=target.origin;
    };
    const examine=async()=>{
      const state=await page.evaluate(()=>window.__checkBooth());
      const pages=context.pages().length;
      const workers=context.serviceWorkers().length;
      const cookies=(await context.cookies()).length;
      const isolated=state.storage==='memory'&&state.blocked===4&&state.violations===0&&
        state.noMic&&state.noCamera&&state.microphone==='denied'&&state.camera==='denied'&&
        pages===1&&workers===0&&cookies===0&&network.other===0&&!network.denied&&
        network.game>0&&network.sockets===0;
      return {isolated,documentVerified:unchanged,...state,pages,workers,cookies,
        traffic:{...network},platform};
    };
    return {...session,...problems,api,bootMs,ok:true,phase:boot.phase,info:boot,examine,setEncoder,
      close:()=>browser.close()};
  } catch(error) {
    await browser.close().catch(()=>{});
    throw error;
  }
}
