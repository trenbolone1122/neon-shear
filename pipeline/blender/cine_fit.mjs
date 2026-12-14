/** Viewmodel preflight before admitting a private lossless repack.
 * The mounted harness is deliberately not the release candidate. It
 * places the restored GLBs under the earlier tested renderer in order
 * to isolate the package change. Full browser input tests run again
 * later on the frozen release and its final delivery/decompression path.
 */
import {readFile,writeFile,stat,mkdir,copyFile} from 'node:fs/promises';
import {join,resolve} from 'node:path';
import {openGame} from '../../refs/kiln/cli/lib/shots.mjs';
import {startServer} from '../../refs/kiln/cli/lib/serve.mjs';
import {inputPort} from './district_input.mjs';
import {picture,clean} from './cine_press.mjs';
const [set,clock='title']=process.argv.slice(2);
if (resolve('.')!=='/workspace/rig'||!set||!/^[a-z0-9-]{1,38}$/.test(set)||
    !['title','clock'].includes(clock)) throw new Error('Invalid fixture');
const sync=clock==='clock';
const source=resolve('out/progress/rig_animator','hero-'+set);
const folder=source+(sync?'-clock':'');
const fixture=resolve('out/staging/rig_animator/models',set,'private-fixture');
const proof=JSON.parse(await readFile(join(source,'hero.json'),'utf8'));
if (!proof.ok||proof.set!==set) throw new Error('Verify both candidates and their GPU blocks first');
if (sync) {
  // The original trial and its comparison stay intact. Same private
  // files, different capture protocol: no automatic RAF before step 0.
  await mkdir(folder);
  await copyFile(join(source,'hero.json'),join(folder,'hero.json'));
}
const file=join(folder,'playback.json');
if (await stat(file).catch(()=>false)) throw new Error('Keep earlier evidence');
const result={ok:false,set,clock,reference:'isolated historical client; verified GLBs',
  problems:[],checks:[],requests:{},photos:[],exposures:[],draws:[],poses:[]};
const check=(label,pass,detail)=>{
  result.checks.push({label,pass:!!pass,detail});
  if (!pass) result.problems.push(label);
};
const save=()=>writeFile(file,JSON.stringify(result,null,2)+'\n');
let game,port;
const server=await startServer({dir:fixture,onRequest:e=>{
  const base=e.url?.match(/^\/assets\/viewmodel\/(arms\.glb|nightglass\.glb)\.[0-9a-f]{24}\.p\d+$/)?.[1];
  if (!base) return;
  const row=result.requests[base]??={count:0,bytes:0,errors:0};
  row.count++;row.bytes+=e.bytes;
  if (e.status!==200) row.errors++;
}});
try {
  await save();
  // A live title correctly holds gameplay while the post signal's time
  // still advances on wall-clock refreshes. That changes the grain and
  // temporal light history by an arbitrary number of frames before a
  // CDP observer can step(0). Kiln's own manual flag is handled inside
  // boot, before any such refresh. It omits the menu; the F key still
  // enters the real keyboard binding. No game state or shader is patched.
  game=await openGame({url:server.url+'?seed=sluice&quality=ultra&scale=1&streaming=resident'+(sync?'&manual':''),
    root:resolve('game'),...picture,gpu:'vulkan',timeout:270000});
  if (!game.ok) throw new Error('Game stopped at '+game.phase);
  const {page,api}=game;
  const get=()=>page.evaluate(()=>window.__kiln.state().modules);
  const tick=async n=>page.evaluate(count=>window.__kiln.stepOnly(count),n);
  const shoot=async tag=>{
    if (!/^[a-zA-Z0-9-]+$/.test(tag)) throw new Error('Bad frame label');
    if (!await api.enableReadback()) throw new Error('No WebGPU drawing-buffer mirror');
    await api.snap(2);
    await api.presentReadback();
    await page.screenshot({path:join(folder,tag+'.png')});
    await page.evaluate(()=>{
      window.__kiln.grab=false;
      window.__kiln.lastFrame='';
      document.querySelectorAll('[data-kiln-capture]').forEach(e=>e.remove());
    });
    const s=await api.state();
    result.exposures.push({tag,step:s.step,frame:s.frame,manual:s.manual,paused:s.paused});
    result.photos.push(tag);
  };
  if(!sync)await tick(0);
  const start=await api.state();
  result.boot={ms:game.bootMs,render:start.render,version:game.info.version,
    manual:start.manual,step:start.step,frame:start.frame,screen:start.modules.ui.screen};
  check('1080p resident native WebGPU',start.render?.backend==='webgpu'&&start.render?.renderScale===1&&
    start.render?.width===1920&&start.render?.height===1080&&!start.render?.adaptive);
  if(sync) check('Resident clock held before first refresh',start.modules.ui.screen==='run'&&
    !start.paused&&start.manual&&start.frame===0&&start.step===0);
  else check('First title',start.modules.ui.screen==='title'&&start.paused);
  for (const spec of proof.models) {
    const req=result.requests[spec.actor];
    check('Restored '+spec.actor+' bytes',req&&req.bytes===spec.after&&req.errors===0,[req,spec.after]);
  }
  port=await inputPort(page,picture);
  if(!sync)await port.enter(true);
  const sample=async(label,direct=false)=>{
    const m=await get(),p=m.player,v=p.viewmodel;
    const distance=Math.hypot(...v.cameraTip.map((x,i)=>x-v.cameraBase[i]));
    const pose={label,mode:p.motion.clip,active:p.inspect.active,variant:p.inspect.variant,sec:p.inspect.seconds,
      grip:v.grip,focus:v.focus,drift:v.bindError,rotationError:v.sampledGripError,propDepth:v.propDepth,
      correction:v.nearCorrection,gap:v.freeDistance,worldLength:distance,radiance:v.hdrEdge,
      cameraVignette:p.camera.iris,weather:m.vfx.rain?.garmentFrames,trail:p.camera.trail,
      scripted:m.input.scripted,screen:m.ui.screen,clean:m.ui.clean};
    result.poses.push(pose);
    check(label+' / complete model',v.arms===4026172&&v.prop===2135656&&v.bones===64&&v.visible&&
      p.motion.librarySize===49&&!m.input.scripted&&m.ui.screen==='run');
    check(label+' / socket fit',v.bindError<.00002&&Number.isFinite(v.sampledGripError)&&
      (!direct||v.sampledGripError<.0003)&&Number.isFinite(distance)&&distance>.5,
      [v.bindError,v.sampledGripError,distance]);
    return {m,p,v};
  };
  await api.advance(1000);
  await sample('ready',true);
  await shoot('ready');
  const seen=new Set();
  for (let i=0;i<48&&seen.size<3;i++) {
    await page.keyboard.down('f');
    await api.advance(137);
    await page.keyboard.up('f');
    const {p}=await sample('draw '+(i+1));
    const variant=p.inspect.variant;
    if (!p.inspect.active||p.motion.clip!==variant||!variant) throw new Error('Inspection did not start');
    const remaining=p.inspect.duration-p.inspect.seconds;
    const stride=Math.max(1,Math.round(remaining*62));
    await tick(stride);
    await api.advance(36);
    const key=await sample('detail '+(i+1),true);
    const trace=key.p.camera.trail;
    check('Detail '+(i+1)+' / uninterrupted inspection',key.m.ui.clean&&key.p.inspect.active&&
      trace.inspect&&trace.sequence===-1&&trace.inspectFrames>0&&key.v.focus>0&&
      key.p.camera.iris>.01&&Math.abs(key.p.camera.iris-.117*key.v.focus)<.0001);
    if (!seen.has(variant)) await shoot(variant);
    seen.add(variant);
    result.draws.push(variant);
    await tick(Math.ceil(120*remaining)-stride+12);
    await api.advance(34);
    const done=await get();
    check('Detail '+(i+1)+' / normal recovery',!done.player.inspect.active&&
      done.player.inspect.reason==='complete',done.player.inspect.reason);
    console.log('F',i+1,variant,'distinct',seen.size,'drift',key.v.bindError);
    await save();
  }
  check('Three inspection clips via only F key',
    ['inspectStudy','inspectOrbit','inspectFlourish'].every(k=>seen.has(k)),result.draws);
  const wet=(await get()).vfx.rain;
  result.rain=wet;
  check('Wet foreground material responses',wet?.garmentFrames>0);
  await port.release();
  result.controls=await port.counts();
  check('Trusted browser input',result.controls.untrusted===0&&result.controls.keyDown>=result.draws.length);
} catch(error) {
  result.problems.push(clean(error.message));
} finally {
  if (game) {
    const errors=[...game.consoleErrors,...game.pageErrors,...game.failedRequests,
      ...await game.api.errors().catch(()=>['Unavailable engine state'])].map(clean);
    check('No execution errors',errors.length===0,errors);
    await game.close();
  }
  await server.close();
  result.ok=!result.problems.length;
  await save();
  console.log('Viewmodel fixture',result.ok,result.problems.length,'problems');
  if (!result.ok) process.exitCode=1;
}
