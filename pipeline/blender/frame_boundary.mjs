/**
 * Browser-only boundary diagnostic. Not game evidence.
 *
 * A borderless canvas, the preview iframe sandbox and a strip of parent
 * document at the right. Record only native targeting of known CSS
 * coordinates, not device IDs, document URLs, cookies, or external data.
 * Replay both ordinary and isolated variants to distinguish missing DOM
 * notifications from game handlers. One launch, no synthetic events.
 */
import {createServer} from 'node:http';
import {writeFile,mkdir} from 'node:fs/promises';
import {resolve,join} from 'node:path';
import {loadPlaywright,findChrome,gpuArgs} from '../../refs/kiln/cli/lib/browser.mjs';
import {restrictions} from './district_host.mjs';
import assert from 'node:assert/strict';

assert.equal(resolve('.'),'/workspace/rig');
const id=process.argv[2];
assert.match(id??'',/^[a-z0-9-]{2,30}$/);
const folder=resolve('out/progress/rig_animator',id);
await mkdir(folder);
const css='<!doctype html><html><head><meta charset="utf-8">'+
  '<link rel="icon" href="data:,"><style>html,body,iframe,canvas{display:block;margin:0;'+
  'padding:0;border:none;overflow:hidden}canvas{position:absolute;inset:0;width:100%;height:100%;'+
  'touch-action:none;cursor:none}button{position:absolute;top:0;right:0;width:56px;height:100%;}'+
  '</style></head><body>';
const modes=['embedded','strip','sibling','ordinary'];
const fixture=createServer((req,res)=>{
  const typ=req.url.slice(1);
  let html=css;
  if(typ==='surface')html+='<canvas id="surface" tabindex="-1"></canvas>';
  else if(modes.includes(typ)){
    const lock=typ==='ordinary'?'':' sandbox="'+restrictions+'"';
    html+='<iframe name="district" width="1408" height="792"'+lock+' src="/surface"></iframe>';
    if(typ==='strip')html+='<button id="return">Outer</button>';
    if(typ==='sibling')html+='<iframe name="lobby" style="position:absolute;top:0;right:0" '+
      'width="56" height="792" src="/surface"></iframe>';
  } else return res.writeHead(404).end();
  res.writeHead(200,{'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store',
    'Access-Control-Allow-Origin':'*'});
  res.end(html+'</body></html>');
});
await new Promise((ok,fail)=>{fixture.once('error',fail);fixture.listen(0,'127.0.0.1',ok);});
const base='http://127.0.0.1:'+fixture.address().port+'/';
const pw=loadPlaywright(resolve('game'));
const browser=await pw.chromium.launch({
  executablePath:findChrome(),headless:false,
  ignoreDefaultArgs:['--disable-gpu','--headless','--enable-unsafe-swiftshader',
    '--use-angle=swiftshader','--use-angle=swiftshader-webgl'],
  args:['--headless=new','--no-sandbox','--disable-setuid-sandbox','--disable-dev-shm-usage',
    '--enable-automation','--mute-audio','--window-size=1464,792',...gpuArgs('vulkan')],
});
const report=[];
function inspect(){
  const record=[];
  window.recorded=record;
  for(const type of ['mouseenter','mouseleave','mouseover','mouseout','mousemove','pointermove',
    'pointerover','pointerout','pointerleave','pointerenter','focus','blur']){
    window.addEventListener(type,e=>{
      const obj=n=>n===window?'window':n?.id||n?.nodeName||null;
      record.push({type,target:obj(e.target),peer:obj(e.relatedTarget),trusted:e.isTrusted,
        x:e.clientX,y:e.clientY,dx:e.movementX,dy:e.movementY,keys:e.buttons});
    },{capture:true,passive:true});
  }
}
const wait=()=>new Promise(ok=>requestAnimationFrame(()=>requestAnimationFrame(()=>ok())));
const measure=()=>({
  viewport:[innerWidth,innerHeight],opaque:self.origin==='null',pointer:document.pointerLockElement!==null,
  active:document.activeElement.id||document.activeElement.nodeName,focused:document.hasFocus(),
  hovered:[...document.querySelectorAll(':hover')].map(e=>e.id||e.nodeName),
  events:window.recorded.splice(0),
});
try{
  for(const mode of modes) {
    const context=await browser.newContext({viewport:{width:1464,height:792},deviceScaleFactor:1});
    const page=await context.newPage();
    await page.addInitScript(inspect);
    await page.goto(base+mode,{waitUntil:'load'});
    const child=page.frame('district');
    assert.ok(child);
    await page.mouse.click(247,430);
    await page.mouse.move(703,430,{steps:4});
    await page.mouse.move(1407,430,{steps:6});
    await page.mouse.move(1402,430);
    await child.evaluate(wait);
    const before=await child.evaluate(measure);
    await page.evaluate(measure);
    await page.mouse.move(1432,430);
    await page.mouse.move(1454,432);
    await child.evaluate(wait);
    const outside=await child.evaluate(measure);
    const parent=await page.evaluate(measure);
    await page.mouse.move(704,396);
    await child.evaluate(wait);
    const returned=await child.evaluate(measure);
    const outer=await page.evaluate(measure);
    const compress=s=>s.events.filter(e=>e.target==='surface')
      .map(e=>e.type+'('+e.x+','+e.y+':'+e.dx+','+e.dy+')');
    const trace={mode,before,outside,parent,returned,outer};
    report.push(trace);
    console.log(mode,'outer',parent.hovered,'child',outside.hovered,
      'leave',compress(outside),'enter',compress(returned));
    await context.close();
  }
} finally {
  await browser.close();
  await new Promise(ok=>fixture.close(ok));
  await writeFile(join(folder,'events.json'),JSON.stringify(report,null,2)+'\n',{flag:'wx'});
}
