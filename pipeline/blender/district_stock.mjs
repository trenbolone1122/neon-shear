/** Test the actual unforced entry in a new, unmodified Chrome process.
 * RC2 scope: evaluate the GPU warning, accidental key presses and a
 * deliberate handoff to the Low loader, NOT software playability or
 * success loading the title. The unresponsive RC1 software boot retains
 * its own failed receipt and is never replaced by this smaller check.
 *
 * Only the notice and its acceptance are user inputs. No adapter is
 * faked, no WebGL extension is preloaded, no storage or URL setting is
 * supplied and no step/harness call is used to manufacture progress.
 */
import {mkdir,writeFile} from 'node:fs/promises';
import {resolve,join} from 'node:path';
import {performance} from 'node:perf_hooks';
import {startServer} from '../../refs/kiln/cli/lib/serve.mjs';
import {observeEvents,openStock} from './district_browser.mjs';
import {releaseIdentity} from './cine_origin.mjs';
const id=process.argv[2],root=resolve('game');
if(resolve('.')!=='/workspace/rig'||!id||!/^rc2-stock[0-9]*$/.test(id))
  throw Error('Provide an unused software-notice evidence ID on the assigned worker');
const folder=resolve('out/progress/rig_animator',id);
const size={width:1920,height:1080};
const clock=performance.now();
const elapsed=()=>Math.round(performance.now()-clock);
const clean=x=>String(x).split('\n')[0].replace(/(?:https?|data|blob):\S+/g,'[resource]')
  .replace(/(?:bearer|password|secret|api[-_ ]?key|token)\s*[:=]?\s*\S+/gi,'[redacted]')
  .replace(/[a-z0-9/_+=.-]{32,}/gi,'[opaque]').slice(0,300);
const release=await releaseIdentity();
await mkdir(folder);
const report={ok:false,release,trial:'stock',scope:'GPU warning and Low handoff only',
  platform:null,picture:size,titleTested:false,playabilityTested:false,checks:[],issues:[],progress:[],
  network:{requests:0,heavy:0,firstHeavyMs:null,low:[],wrong:0,failed:0},crashes:0};
const server=await startServer({dir:join(root,'dist')});
const checkpoint=async()=>writeFile(join(folder,'progress.json'),JSON.stringify({
  at:elapsed(),accepted:report.accepted??null,notice:report.notice,platform:report.platform,
  network:report.network,checks:report.checks.length,issues:report.issues,last:report.progress.at(-1),
  pulses:report.progress.length,ready:report.ready},null,2)+'\n');
function check(label,ok,observed) {
  report.checks.push({label,pass:!!ok,value:observed});
  if(!ok)report.issues.push(label);
}
function requireCheck(label,valid,value) {
  check(label,valid,value);
  if(!valid)throw Error('Stock check stopped: '+label);
}
// All requests are observed before navigation. Only counts, timing
// and public channel/tier labels are retained, never request contents.
function recordRequest(request) {
  const path=new URL(request.url()).pathname;
  const n=report.network;
  n.requests++;
  if(!/^\/assets\/(?:viewmodel|enemies)\//.test(path)&&!/[.]p[0-9]+$/.test(path))return;
  n.heavy++;
  n.firstHeavyMs??=elapsed();
  const m=/\/(base|normal|orm|wear)[.](1024|2048|4096)[.]ktx2[.][a-f0-9]{24}[.]p0$/.exec(path);
  if(m) {
    if(m[2]!=='1024')n.wrong++;
    else if(!n.low.includes(m[1]))n.low.push(m[1]);
  } else if(/\.(?:base|normal|orm|wear)\.webp\./.test(path))n.wrong++;
}
function installProbe() {
  // The performance timeline and the trusted click are on the SAME
  // page clock, so boundary requests are classified even if they reach
  // Chrome's observer after locator.click() has already resolved.
  performance.setResourceTimingBufferSize(4096);
  const click={time:null,trusted:false,count:0};
  const keyboard=[];
  window.addEventListener('keydown',ev=>{
    if(['Enter','Space','Tab'].includes(ev.code))keyboard.push({
      code:ev.code,trusted:ev.isTrusted,target:ev.target?.id,repeat:ev.repeat});
  },{capture:true,passive:true});
  document.addEventListener('click',ev=>{
    if(!ev.target?.closest?.('#software-continue'))return;
    click.count++;
    click.trusted=ev.isTrusted;
    click.time=performance.now();
  },{capture:true,passive:true});
  const main=()=>document.querySelector('#kiln-boot');
  const visible=el=>!!el?.getClientRects().length&&!el.hidden;
  // Kiln unmounts the whole loader after the ready fade. Retain only
  // its most recently OBSERVED counters: never infer asset bytes or
  // force 100% merely because a title replaced the progress bar.
  // The live denominator may grow with another expect() batch.
  const retained={loaded:0,done:0,announced:0,setup:0};
  function inspectLoader(node) {
    const payload=node?.querySelector('[data-assets]')?.dataset;
    const percent=node?.querySelector('[role=progressbar]')?.getAttribute('aria-valuenow');
    if(payload?.bytes!=null)retained.loaded=Number(payload.bytes);
    if(payload?.complete!=null)retained.done=Number(payload.complete);
    if(payload?.announced!=null)retained.announced=Number(payload.announced);
    if(percent!=null)retained.setup=Number(percent);
  }
  window.__stockNotice=()=>{
    const k=window.__kiln;
    const parent=main();
    const heavy=performance.getEntriesByType('resource').filter(r=>
      /^\/assets\/(?:viewmodel|enemies)\//.test(new URL(r.name).pathname));
    inspectLoader(parent);
    const bar=parent?.querySelector('[role=progressbar]');
    const title=document.getElementById('front');
    const control=document.getElementById('software-continue');
    const warning=document.getElementById('software-notice');
    const initial=click.time===null;
    const pageState=k?.ready?k.state():null;
    return {
      at:Math.round(performance.now()),phase:k?.phase??'opening',
      ready:!!k?.ready,faults:k?.errors?.length??0,early:window.__kilnFaults?.length??0,
      manual:!!k?.flags?.manual,low:k?.flags?.quality==='low',
      forced:!!location.search,click:{...click},title:visible(title),visible:visible(control),
      message:visible(control)?document.getElementById('software-title')?.textContent:'',
      help:visible(control)?document.getElementById('software-help')?.textContent:'',
      fallback:visible(control)?document.getElementById('software-fallback')?.textContent:'',
      instructionFocus:document.activeElement===warning,
      instructionVisible:visible(warning),focus:document.activeElement?.id,
      role:warning?.getAttribute('role'),keyboard:keyboard.map(q=>({...q})),
      description:warning?.getAttribute('aria-describedby'),name:warning?.getAttribute('aria-labelledby'),
      action:visible(control)?control.textContent:'',enabled:visible(control)&&!control.disabled,
      describedBy:control?.getAttribute('aria-describedby'),
      focused:document.activeElement===control,loading:visible(bar),
      busy:parent?.getAttribute('aria-busy')??null,
      ...retained,loaderPresent:!!parent,
      label:parent?.querySelector('[data-label]')?.textContent?.slice(0,100)??'',
      preflight:heavy.reduce((n,r)=>n+Number(initial||r.startTime<click.time),0),
      resources:heavy.length,
      finishedBytes:initial?performance.getEntriesByType('resource').reduce((n,r)=>
        n+r.encodedBodySize,0):undefined,
      installed:pageState?.modules?.ui?.graphics?.tier,
      requested:pageState?.modules?.ui?.graphics?.requested,
      screen:pageState?.modules?.ui?.screen,backend:pageState?.render?.backend,
      paused:pageState?.paused,input:pageState?.modules?.player?.attacks,
      ordinal:pageState?.step,
    };
  };
  let last=0,loaded=-1,setup=-1,phase='',ready=false;
  const publish=()=>{
    const k=window.__kiln;
    const boot=main();
    // Observe the last mutation even when it arrives between two
    // published pulses or while the loading screen is fading out.
    inspectLoader(boot);
    if(!boot||!k||ready)return;
    const now=performance.now();
    const fresh=retained.loaded;
    const percent=retained.setup;
    if((now-last<1250&&k.phase===phase&&percent===setup&&fresh===loaded)||
       (now-last<120&&k.phase===phase))return;
    const row=window.__stockNotice();
    window.__stockPulse(row);
    last=now;loaded=fresh;setup=percent;phase=k.phase;
    ready=k.ready||k.phase==='failed';
  };
  const mutations=new MutationObserver(publish);
  mutations.observe(document,{childList:true,subtree:true,attributes:true,
    attributeFilter:['data-bytes','data-complete','data-announced','aria-valuenow','hidden']});
  // A heartbeat is distinct from loader progress. It only proves that
  // the rendering page still services tasks, never that a byte arrived.
  const timer=setInterval(()=>{
    if(ready){clearInterval(timer);mutations.disconnect();}
    else publish();
  },1500);
}

let session,observer;
try {
  session=await openStock({root,...size});
  const {page,platform,suppliedGPUFlags}=session;
  Object.assign(report,{platform,suppliedGPUFlags});
  observer=observeEvents(page);
  page.on('request',recordRequest);
  page.on('crash',()=>{report.crashes++;});
  await page.exposeFunction('__stockPulse',row=>{
    const sample={elapsed:elapsed(),...row};
    report.progress.push(sample);
    if(sample.elapsed-(report.printed??0)>15000) {
      report.printed=sample.elapsed;
      console.log('Stock progress',sample.elapsed,'ms',sample.phase,sample.setup+'%',
        'assets',sample.loaded,'Low',sample.low);
      checkpoint().catch(()=>{});
    }
  });
  await page.addInitScript(installProbe);
  requireCheck('no graphics override supplied; stock Chrome selected software',
    suppliedGPUFlags===0&&platform.overrides===platform.automaticSoftware&&platform.software,
    {supplied:suppliedGPUFlags,effective:platform.switches,software:platform.software});
  await page.goto(server.url,{waitUntil:'domcontentloaded',timeout:35000});
  const control=page.locator('#software-continue');
  await control.waitFor({state:'visible',timeout:35000});
  await page.screenshot({path:join(folder,'00-notice.png'),timeout:15000});
  const notice=report.notice=await page.evaluate(()=>window.__stockNotice());
  const before=report.before={requests:report.network.requests,heavy:report.network.heavy,at:elapsed()};
  requireCheck('GPU instructions receive focus instead of the risky action',
    notice.instructionVisible&&notice.instructionFocus&&notice.visible&&!notice.focused&&notice.enabled&&
    notice.busy==='false'&&!notice.forced&&!notice.manual&&!notice.loading&&!notice.ready&&
    !notice.title&&!notice.click.count&&notice.role==='dialog'&&notice.name==='software-title'&&
    notice.description==='software-help software-fallback'&&notice.describedBy==='software-fallback',
    {focus:notice.focus,button:notice.focused,description:notice.description});
  requireCheck('GPU requirement, setting, restart and freeze warning are explicit',
    notice.message==='GPU acceleration required'&&notice.action==='Try anyway'&&
    /software rendering/i.test(notice.help)&&/graphics acceleration when available/i.test(notice.help)&&
    /restart the browser and reopen the game/i.test(notice.help)&&
    /tab may freeze for several minutes, even on Low/i.test(notice.fallback),
    {message:notice.message,help:notice.help,fallback:notice.fallback,action:notice.action});
  requireCheck('no model or surface requests before consent',
    before.heavy===0&&notice.preflight===0&&notice.loaded===0,before);
  const guards=report.guards=[];
  const gestures=['Enter','Space','Tab'];
  for(const [index,code] of gestures.entries()) {
    await page.keyboard.press(code);
    // Wait for two paint opportunities to catch deferred activation,
    // handoff, focus traps and accidental simulator entry. Observe only.
    await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve(true)))));
    const seen=await page.evaluate(()=>window.__stockNotice());
    const record={code,seen,heavy:report.network.heavy};
    guards.push(record);
    requireCheck(code+' on GPU instructions does not start the renderer',
      !record.heavy&&!seen.preflight&&!seen.ready&&!seen.faults&&!seen.early&&!seen.loading&&
      seen.busy==='false'&&seen.visible&&seen.instructionVisible&&!seen.loaded&&!seen.click.count&&
      seen.keyboard.length===index+1&&seen.keyboard.every((k,i)=>k.trusted&&k.code===gestures[i]&&
        k.target==='software-notice'&&!k.repeat)&&
      (code==='Tab'?seen.focused&&!seen.instructionFocus:!seen.focused&&seen.instructionFocus),
      {focus:seen.focus,keyboard:seen.keyboard,heavy:record.heavy,actions:seen.click.count});
  }
  await page.screenshot({path:join(folder,'00-tab.png'),timeout:15000});
  await checkpoint();
  const began=elapsed();
  await control.click({timeout:10000});
  await control.waitFor({state:'hidden',timeout:5000});
  await page.waitForFunction(()=>window.__kiln?.flags?.quality==='low'||window.__kiln?.phase==='failed',
    null,{polling:120,timeout:15000});
  const accept=report.accepted=await page.evaluate(()=>window.__stockNotice());
  requireCheck('trusted Try anyway click hands control to the Low loader',
    accept.click.trusted&&accept.click.count===1&&accept.low&&!accept.forced&&
    !accept.visible&&accept.preflight===0&&accept.phase!=='failed'&&
    (accept.ready||accept.busy==='true'&&accept.loading),accept);
  await page.waitForFunction(()=>{
    const n=window.__stockNotice();
    return n.faults||n.ready||n.phase==='failed'||n.loaded>0&&n.announced>0&&n.setup>0;
  },null,{polling:250,timeout:45000});
  const flow=report.loading=await page.evaluate(()=>window.__stockNotice());
  requireCheck('the real packaged-byte counter advances',flow.loaded>0&&flow.setup>0&&
    flow.done<=flow.announced&&flow.announced>0&&report.network.heavy>0,
    {loaded:flow.loaded,setup:flow.setup,announced:flow.announced,requests:report.network.heavy});
  await page.screenshot({path:join(folder,'01-loading.png'),timeout:15000});
  await checkpoint();
  // Stop after proving the consent boundary. Do not register an alive
  // loading screen as a boot, graph compilation, title or playability pass.
  const latest=report.end=await page.evaluate(()=>window.__stockNotice());
  report.afterClick=elapsed()-began;
  requireCheck('unforced Low loader remains observable at the handoff',
    latest.click.trusted&&latest.click.count===1&&!latest.visible&&!latest.instructionVisible&&
    latest.phase!=='failed'&&latest.low&&!latest.forced&&!latest.faults&&!latest.early&&
    latest.loaded>=flow.loaded&&latest.loaded>0&&!latest.preflight&&
    report.progress.every(p=>!p.preflight&&!p.faults&&!p.early),latest);
  requireCheck('no higher-tier headers observed before stopping',
    report.network.wrong===0&&report.network.heavy>0,report.network);
  report.stage='Try anyway delegated to Low; no software title or gameplay test';
} catch(error) {
  report.issues.push(clean(error.message));
} finally {
  if(observer) {
    report.observer=Object.fromEntries(Object.entries(observer).map(([kind,items])=>[kind,items.map(clean)]));
    report.network.failed=observer.failedRequests.length;
    check('browser, document and requests clean until the end of observation',
      !report.crashes&&Object.values(report.observer).every(items=>!items.length),report.observer);
  }
  if(session)await session.browser.close().catch(()=>{report.issues.push('Browser did not close cleanly');});
  await server.close();
  report.elapsed=elapsed();
  report.ok=!report.issues.length;
  await writeFile(join(folder,'report.json'),JSON.stringify(report,null,2)+'\n',{flag:'wx'});
  console.log('Software notice',report.ok?'passed':'failed',report.stage??'incomplete',
    report.checks.length,'checks',report.issues);
  if(!report.ok)process.exitCode=1;
}
