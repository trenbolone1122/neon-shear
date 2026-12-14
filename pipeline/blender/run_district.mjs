/** Acceptance run on the private GPU worker:
 *   node pipeline/blender/run_district.mjs district-input webgpu
 * Requires the ordinary production build under game/dist and the immutable
 * geometry card emitted by rehearse_district.mjs. The clock is driven at
 * exactly 120 Hz. This is a rule and integration check, NOT an FPS test. */
import {readFile,mkdir,writeFile} from 'node:fs/promises';
import {resolve,join} from 'node:path';
import {courseTarget,openCourse} from './district_browser.mjs';
import {previewServer,restrictions} from './district_host.mjs';
import {ProofReel,lookTest} from './frame_reel.mjs';
import {startServer} from '../../refs/kiln/cli/lib/serve.mjs';
import {CourseDriver} from './district_driver.mjs';
import {gatePlane} from './door_register.mjs';
import {viewport,inputPort,readDistrict} from './district_input.mjs';
import {releaseIdentity} from './cine_origin.mjs';
import {inspectCadence} from './inspect_cadence.mjs';

const root=resolve('game');
const id=process.argv[2]??'district-input';
if(resolve('.')!=='/workspace/rig'||!/^[a-z0-9-]{1,48}$/.test(id))throw Error('Invalid private evidence path');
const folder=resolve('out/progress/rig_animator',id);
const target=courseTarget(process.argv[3]??'webgpu');
const scope=process.argv[4]??'district';
if(!['district','passage','sample'].includes(scope)||scope!=='district'&&!target.frame)
  throw Error('Choose the complete district, a sandbox passage or an unrecorded sample');
const passage=scope!=='district';
// The complete, direct hardware launches are full-size. Use the earlier
// audited iframe dimensions for the crossing and its physical controls.
const picture=target.frame?viewport:{width:1920,height:1080};
const card=JSON.parse(await readFile('out/staging/rig_animator/route/card.json','utf8'));
const driver=new CourseDriver(card,{guardChallenge:target.frame});
const release=await releaseIdentity();
await mkdir(folder);
const server=target.frame?await previewServer(join(root,'dist'),viewport,target.search):
  await startServer({dir:join(root,'dist')});
const record={ok:false,target,scope,picture,release,course:card.seed,
  checks:[],problems:[],captures:[],updates:[],draws:0};
const coverage={clips:{},events:{},effects:{},states:{},zones:{},voices:0,wet:0,water:0,
  petals:0,beds:[0,0,0],wind:0,line:0,hold:0,grind:0};
record.coverage=coverage;
const tape=[];
const clean=x=>String(x).split('\n')[0].replace(/(?:https?|data|blob):\S+/g,'[resource]')
  .replace(/(?:bearer|password|secret|api[-_ ]?key|token)\s*[:=]?\s*\S+/gi,'[redacted]')
  .replace(/[a-z0-9/_+=.-]{32,}/gi,'[opaque]').slice(0,340);
let session,port,feed,reel;
function check(label,pass,value) {
  record.checks.push({label,pass:!!pass,value});
  if (!pass) {
    record.problems.push(label);
    console.log('Failed:',label);
  }
}
function auditWorkers(info,tier) {
  const {groups}=info;
  check('no worker fallback, rejected job, or relative URL from a late chassis',
    Object.values(groups).every(g=>g.failed===0&&g.relative===0)&&info.mainInflates===0,info);
  check('every site arrived on a district worker',groups.district?.signals.site===card.sections.length&&
    groups.district.signals.complete===groups.district.n,groups.district);
  check('lossless payloads decompressed off the main thread',
    groups.inflate?.restored>0&&groups.inflate?.signals.restored>0,groups.inflate);
  // canStage() requires WebGPU's queue and its explicit buffer upload
  // hooks. WebGL2 intentionally admits the original masters in full
  // before the title. Requiring a progressive fabricator in both modes
  // would both reject valid GL and miss an accidental GL partial load.
  const first=record.boot?.first;
  if(first?.renderer==='webgl2') {
    const kits=first.actorProfiles??[];
    const kinds=new Set(kits.map(row=>row.role));
    check('WebGL2 six complete resident actor kits at title, no streaming fabricator',
      !groups.chassis&&kits.length===6&&
      ['blade','gunner','leaper','sniper','shield','brute'].every(name=>kinds.has(name))&&
      kits.every(row=>row.mask===15&&row.combat),kits);
  } else {
    check('WebGPU progressive chassis fabrication acknowledged',
      groups.chassis?.signals.shell>0,groups.chassis);
  }
  if(tier==='ultra') check('lossless material workers delivered all four arrays',
    groups.material?.signals.surface===4&&info.mainWebp===0,groups.material);
  if(target.frame) {
    check('opaque origin acquired by Chrome, all workers fully inline',
      info.origin==='opaque'&&info.secure&&Object.values(groups).every(g=>g.blobs===g.n),info.origin);
    check('the actual asset host accepted opaque CORS requests',
      server.stats.opaque>10&&server.stats.parts>10&&server.stats.failures===0,server.stats);
  }
}
// These are observations of the real modules after a batch of fixed
// steps, not invented marker times. The exact authored timeline gets
// its own single-step test. Retain the first sampled contact separately
// in case the first clip sample only catches the anticipation.
function observe(feed) {
  const {evidence:v,ui,player:p,step}=feed;
  const at={step,seconds:p.time,batch:tape.length,section:ui.route.section,mode:p.state};
  const clip=coverage.clips[v.motion]??={...at,clip:v.motion,samples:0,
    activeBatches:0,keys:tape.at(-1)?.slice(3)??[],latestCue:v.lastCue,source:v.lastSource,
    hud:{cross:ui.cross,prompt:ui.prompt,energy:ui.energy,display:ui.display,warning:ui.warning}};
  clip.samples++;
  if (v.active) {
    clip.activeBatches++;
    clip.contact??={...at,swing:v.id,trail:v.trail};
  }
  coverage.states[p.state]??=at;
  const district=ui.route.district??ui.route.name;
  if (district) coverage.zones[district]??=at;
  for (const [k,n] of Object.entries(v.bus)) if (n>0) coverage.events[k]??={...at,count:n};
  for (const [k,n] of Object.entries(v.fx)) if (n>0) coverage.effects[k]??={...at,count:n};
  coverage.voices=Math.max(coverage.voices,v.channels);
  coverage.wet=Math.max(coverage.wet,v.film);
  coverage.water=Math.max(coverage.water,v.reach);
  coverage.petals=Math.max(coverage.petals,v.petals);
  for (const k of ['wind','line','hold','grind']) coverage[k]=Math.max(coverage[k],v[k]);
  for (let s=0;s<3;s++) if (v.beds[s]>=0) coverage.beds[s]++;
}
try {
  session=await openCourse({url:server.url,mode:target.mode,root,timeout:270000,...picture});
  record.boot={launch:session.launch,ready:session.ok,ms:session.bootMs,software:session.software??false};
  if (!session.ok) throw new Error('Boot phase: '+session.phase);
  const {page,api}=session;
  const first=await api.state();
  const arrival=await page.evaluate(()=>{
    const k=window.__kiln;
    const blocked=[];
    // Read accessors only. Never write data, open a database, request
    // persistence, or weaken the document's storage permissions.
    for(const key of ['localStorage','sessionStorage']) {
      try {void window[key].length;}
      catch(e){if(e?.name==='SecurityError')blocked.push(key);}
    }
    return {search:location.search,externalClock:!!k.flags.manual,forceWebGL:!!k.flags.webgl,
      stockAPI:'gpu' in navigator,insideFrame:window.parent!==window,
      opaque:self.origin==='null',blocked,screen:[innerWidth,innerHeight],secure:isSecureContext,
      isolated:crossOriginIsolated,sharedMemory:'SharedArrayBuffer' in window,
      adapterLabel:!!document.querySelector('#graphics-adapter')?.textContent,
      title:document.getElementById('front')?.getClientRects().length>0,
      message:document.querySelector('#graphics-status')?.textContent,
      fatal:!!document.querySelector('#kiln-fatal:not([hidden])'),
      visibleError:/webgpu (?:not|is|unavailable|disabled)|unsupported|graphics error/i.test(document.body.innerText),
      focus:document.activeElement?.id};
  });
  const renderer=first.render?.backend;
  const graphics=first.modules.ui.graphics;
  Object.assign(record.boot,{arrival,first:{renderer,frame:first.frame,tick:first.step,
    screen:first.modules.ui.screen,paused:first.paused,graphics,render:first.render,
    actorProfiles:first.modules.enemies.streaming.profiles}});
  check('booted directly into the title before any external clock step',
    !arrival.externalClock&&arrival.search===target.search&&first.modules.ui.screen==='title'&&
    first.paused&&arrival.title&&!arrival.fatal&&!arrival.visibleError,arrival);
  check('browser and location match the selected environment',
    arrival.insideFrame===target.frame&&arrival.forceWebGL===(target.expected==='webgl2')&&
    session.launch.switches.includes('--enable-unsafe-webgpu')&&
    (renderer==='webgl2'?session.launch.direct:session.launch.features.includes('Vulkan')),
    session.launch);
  check('designated hardware on the requested graphics API',
    renderer===target.expected&&session.launch.designated&&session.launch.angle&&
    !session.launch.software&&!record.boot.software,renderer);
  check('native rendering dimensions on arrival',first.render?.width===picture.width&&
    first.render?.height===picture.height&&arrival.screen[0]===picture.width&&
    arrival.screen[1]===picture.height,arrival.screen);
  if(target.frame) {
    record.restrictions=restrictions;
    check('genuine opaque-origin network frame, no storage, no cross-origin isolation',
      arrival.opaque&&arrival.secure&&!arrival.isolated&&!arrival.sharedMemory&&
      arrival.blocked.length===2&&arrival.screen[0]===viewport.width&&arrival.screen[1]===viewport.height,
      arrival);
  }
  const display=renderer==='webgpu'?'WebGPU':'WebGL2';
  const tier=graphics.tier;
  check('active renderer and installed automatic tier appear together',
    graphics.backend===renderer&&graphics.requested==='auto'&&!graphics.pending&&
    first.render?.quality?.tier===tier&&arrival.message?.startsWith(tier[0].toUpperCase()+
      tier.slice(1)+' active · '+display),[graphics,arrival.message]);
  console.log('Launch',target.mode,renderer,tier,session.bootMs,'ms');
  // No manual boot flags. Only after the normal title check do we take
  // ownership of the test clock. A zero-step park prevents the next
  // compositor callback from interleaving with a same-task readback.
  await page.evaluate(()=>window.__kiln.stepOnly(0));
  const opened=await api.state();
  const world=opened.modules.world;
  check('clock parked without advancing simulation',
    opened.manual&&opened.step===first.step&&opened.time===first.time,opened.step);
  check('ordinary title',opened.modules.ui.screen==='title'&&opened.paused,opened.modules.ui.screen);
  check('course card matches production seed',world.seed===card.seed&&world.sections===card.sections.length&&
    world.checkpoints===card.gates&&world.encounterCount===card.arenas&&world.spawnCount===card.opponents,
    [world.seed,world.sections,world.checkpoints,world.encounterCount,world.spawnCount]);
  const capture=async name=>{
    const readback=await api.captureReadback();
    if(readback.width!==picture.width||readback.height!==picture.height||readback.backend!==renderer)
      throw Error('Drawing buffer resized or switched renderer at '+name);
    await page.screenshot({path:join(folder,name+'.png')});
    await page.evaluate(()=>{
      window.__kiln.grab=false;
      window.__kiln.lastFrame='';
      document.querySelectorAll('[data-kiln-capture]').forEach(el=>el.remove());
    });
    const details=await page.evaluate(()=>{
      const {ui,player:p,vfx}=window.__kiln.state().modules;
      const ids=['clock','kills','perf','exit-state','district-name','gate-name','mode',
        'velocity','result','injury','sector','pace','visor','confirm','cross','danger','ripple',
        'charge','energy','ability','now','directive','active-key','instruction','anchor','distance'];
      const controls={};
      for (const id of ids) {
        const el=document.getElementById(id);
        if (!el) continue;
        const visible=el.getClientRects().length>0&&getComputedStyle(el).visibility!=='hidden';
        controls[id]={visible,text:visible?el.textContent.trim().slice(0,140):''};
      }
      return {controls,screen:ui.screen,clip:p.motion.clip,alive:p.alive,
        route:ui.route,combat:ui.combat,trail:p.camera.trail,
        edge:vfx.rain?.wetEdge??0,petals:vfx.petals.live,fx:vfx.calls};
    });
    record.captures.push({name,step:feed?.step??opened.step,
      type:display+' same-task drawing buffer and DOM',readback,...details});
    record.draws++;
  };
  await capture('00-title');
  const measured=await api.state();
  check('renderer stable on first measured draw',measured.render?.backend===renderer&&
    measured.render?.gpuErrors===0&&measured.step===opened.step&&measured.frame===opened.frame+1,
    {backend:measured.render?.backend,frame:measured.frame,gpu:measured.render?.gpuErrors});
  if (record.problems.length) throw new Error('Boot contract failed');
  await api.advance(16.667);
  port=await inputPort(page,picture);
  await port.enter();
  feed=await readDistrict(page);
  check('Enter district starts at origin',feed.ui.screen==='run'&&feed.player.checkpoint===0&&
    feed.player.attacks===0&&feed.mode===port.mode,feed.player.position);
  check('embedded test reached native sandbox before look',!target.frame||
    port.mode==='free'&&feed.refused&&feed.opaque&&feed.free.active&&feed.free.cursorHidden,
    {mode:port.mode,refused:feed.refused,opaque:feed.opaque,free:feed.free});
  if(scope==='passage') {
    reel=new ProofReel(folder,page,api);
    await reel.start();
  }
  if(port.mode==='free') {
    // Do this in one live run with the very same body and game clock.
    // No teleport back, replacement camera, keyboard steering, reload or
    // forced animation. Keep the entire initial gesture on the input tape.
    const gesture=async(ticks,keys,dx=0,dy=0,part='')=>{
      await port.send({keys,dx,dy});
      tape.push([ticks,dx,dy,...keys]);
      feed=reel?await reel.advance(feed,ticks,part):await readDistrict(page,ticks);
      if(feed.scripted||feed.paused||feed.errors||feed.mode!=='free'||!feed.refused)
        throw Error('Denied mouse lost real input at '+feed.step);
      return feed.player;
    };
    record.free=await lookTest(port,gesture,()=>feed,check);
    console.log('Free look',JSON.stringify(record.free));
    const chosen=await gesture(16,['KeyF']);
    if(!chosen.inspect?.active||chosen.inspect.variant!==chosen.motion.clip)
      throw Error('Free mouse did not play the inspection');
    const rest=Math.ceil(120*(chosen.inspect.duration-chosen.inspect.seconds));
    const half=Math.round(rest*.51);
    // Expose the central hand study in the short diagnostic clip.
    // The complete F press still plays to completion on the same clock.
    const wing=Math.min(128,half,rest-half);
    if(half>wing)await gesture(half-wing,[]);
    const observed=await gesture(wing,[],0,0,'inspection');
    await capture('11-free-study');
    const pose=(await api.state()).modules;
    await gesture(wing,[],0,0,'inspection');
    const complete=await gesture(rest-half-wing+18,[]);
    check('refused capture still displays and completes F inspection',
      observed.inspect.active&&!complete.inspect.active&&complete.inspect.reason==='complete'&&
      pose.player.camera.iris>.01&&pose.ui.clean&&pose.player.camera.trail.inspect,
      {chosen:chosen.inspect.variant,focus:pose.player.camera.iris,complete:complete.inspect});
    Object.assign(record.free,{study:chosen.inspect.variant,runTick:feed.step});
    record.inspection={variant:chosen.inspect.variant,foreground:pose.player.viewmodel.visible,
      leftRight:pose.player.viewmodel.arms,prop:pose.player.viewmodel.prop,
      focus:pose.player.camera.iris,gripError:pose.player.viewmodel.bindError};
    check('full-detail foreground alive inside the frame',record.inspection.foreground&&
      record.inspection.leftRight===4026172&&record.inspection.prop===2135656&&
      record.inspection.gripError<.00002,record.inspection);
  }
  const start=Date.now();
  const seen=new Set();
  let mark=-1,prior=-1,priorArena=-1,nextDraw=0,lastReturns=0,lastGuard=false;
  const returnCheck='live player:deflect raises the returned-shot count, HUD witness and VFX ring';
  // Start with actual counters after the mouse and inspection sequence.
  // A later sample may contain more than one impulse; the projectile
  // tally is independent, while these four bus witnesses must agree.
  const returnWitness=m=>({tick:m.step,player:m.player.returns,hud:m.ui.deflections,
    event:m.evidence.bus['player:deflect'],ring:m.evidence.fx.deflectRing,
    flight:m.enemies.projectiles.parries});
  let previous=returnWitness(feed);
  while (feed.ui.screen==='run') {
    observe(feed);
    const {player:p,ui,enemies,step}=feed;
    if (feed.scripted||feed.mode!==port.mode||feed.paused||feed.errors)
      throw new Error('Lost live input at tick '+step);
    if (!Number.isFinite(p.speed)||!Number.isFinite(p.position.y))
      throw new Error('Invalid player state at tick '+step);
    const section=ui.route.section;
    const fresh=prior!==section;
    if (fresh||priorArena!==enemies.cleared) {
      record.updates.push({section,time:p.time,tick:step,cleared:enemies.cleared,
        gates:p.checkpoint,killed:ui.killed,falls:p.deaths,elapsedMs:Date.now()-start});
      console.log('district',section,'gate',p.checkpoint,'time',p.time.toFixed(2),
        'cleared',enemies.cleared,'kills',ui.killed,'elapsed',Math.round((Date.now()-start)/1000));
      prior=section;
      priorArena=enemies.cleared;
    }
    let shot='';
    if (p.state==='wallrun'&&p.motion.clip==='wallL'&&p.motion.progress>.3) shot='02-wall';
    if (p.state==='surf'&&p.motion.clip.startsWith('surf')) shot='03-bank';
    if (p.state==='grapple'&&p.motion.clip==='grappleReel') shot='04-line';
    if (section>=50&&section<60&&p.blade.active) shot='05-mid';
    if (section===card.sections.length-1&&p.blade.active) shot='06-dynamo';
    const door=feed.world.gates.find(g=>g.section===section);
    if (door&&door.encounter<3&&p.alive) {
      const plane=gatePlane(door,p.position);
      const facing=-Math.sin(p.yaw)*door.forward.x-Math.cos(p.yaw)*door.forward.z;
      if (plane.along<-3.5&&facing>.81) {
        if (door.state==='locked') shot='08-locked';
        if (door.state==='opening'&&door.lift>.45&&door.lift<3.9) shot='09-rising';
        if (door.state==='open') shot='10-open';
      }
    }
    if(port.mode==='free') {
      if (p.state==='dash'&&!seen.has('12-free-dash')) shot='12-free-dash';
      if (p.blade.active&&p.attacks>0&&!seen.has('13-free-action'))shot='13-free-action';
      const active=p.guards>0&&p.motion.clip==='deflect';
      if(active&&!seen.has('14-free-guard'))shot='14-free-guard';
      const current=returnWitness(feed);
      if(p.returns>lastReturns&&(active||lastGuard)&&!p.blade.active&&!record.parry&&
          current.flight>previous.flight) {
        record.parry={step,guards:p.guards,returned:p.returns,section,
          projectiles:enemies.projectiles.parries,alive:p.alive,motion:p.motion.clip,
          before:previous,after:current};
        shot='15-free-parry';
        console.log('Real deflection',JSON.stringify(record.parry));
      }
      lastGuard=active;
      lastReturns=p.returns;
      previous=current;
    }
    if (!seen.has('01-start')) shot='01-start';
    if (shot&&!seen.has(shot)) {
      await capture(shot);
      seen.add(shot);
    } else if (fresh||step>=nextDraw) {
      await api.snap(1);
      record.draws++;
      nextDraw=step+187;
    }
    const action=driver.update(feed);
    // This is a finite, specifically labelled EXCERPT, not a claim
    // that the rest of the city has been completed. The final release
    // gets a separate end-to-end run in each browser configuration.
    if(passage&&section>=14&&record.parry&&driver.modes.has('wallrun')&&driver.modes.has('surf'))break;
    if(passage&&section>19)throw Error('The guarded passage did not reach every objective');
    if (driver.stuck>10||p.time>460||p.deaths>16) throw new Error('Route stalled at '+section);
    if (driver.accidents.filter(d=>d.section===section).length>5)
      throw new Error('Same gate failed six times at section '+section);
    await port.send(action);
    tape.push([action.ticks,action.dx,action.dy,...action.keys]);
    feed=reel?await reel.advance(feed,action.ticks,reel.select(feed,action)):
      await readDistrict(page,action.ticks);
    if (feed.ui.screen==='run'&&feed.step-step!==action.ticks)
      throw new Error('Simulation cadence changed at tick '+step);
    if (feed.player.time-mark>=10) {
      mark=feed.player.time;
      await writeFile(join(folder,'checkpoint.json'),JSON.stringify({mark,step:feed.step,
        section:feed.ui.route.section,clears:feed.enemies.cleared,summary:driver.report()}));
    }
  }
  await port.release();
  await capture(passage?'16-passage':'07-result');
  const final=await api.state();
  const {player:p,enemies:e,ui,vfx,post,world:w}=final.modules;
  record.result=await page.locator('#result').textContent();
  record.summary={tick:final.step,elapsedMs:Date.now()-start,seconds:p.time,
    gate:p.checkpoint,sections:driver.visited.size,distinctGates:driver.gates.size,
    alive:p.alive,deaths:p.deaths,rebuilds:p.respawns,attacks:p.attacks,returns:p.returns,
    cuts:e.contacts,cleared:e.cleared,killed:ui.killed,windups:e.windups,shields:e.armourBroken,
    screen:ui.screen,blade:p.blade,move:p.movement,audio:p.audio,events:vfx.hooks,
    calls:vfx.calls,props:vfx.props,peaks:vfx.screenPeaks,post,
    rain:vfx.rain,petals:vfx.petals,fixtures:vfx.fixtures,
    cities:w.districts,branches:w.forks,physics:{steps:w.steps,rays:w.rays,
      navSearches:w.navSearches,expanded:w.navExpanded,colliders:w.colliders,broken:w.broken}};
  check('same active graphics graph at the end of the run',
    final.render?.backend===renderer&&ui.graphics.backend===renderer&&ui.graphics.tier===tier&&
    !ui.graphics.pending,ui.graphics);
  check('no graphics errors or unexpected target resize',
    final.render?.gpuErrors===0&&final.render?.width===picture.width&&final.render?.height===picture.height,
    {errors:final.render?.gpuErrors,width:final.render?.width,height:final.render?.height});
  record.optics=p.camera.clearance;
  check('no scripted actions',!final.modules.input.scripted,final.modules.input.scripted);
  const doors=driver.doors.state(),n=card.arenas-1;
  check('no simulation faults',final.errors===0,final.errors);
  if (target.frame) {
    const {before,after}=record.parry??{};
    const delta=after?.player-before?.player;
    check(returnCheck,before&&after&&before.tick<after.tick&&after.flight>before.flight&&
      delta>0&&['event','hud','ring'].every(k=>after[k]-before[k]===delta)&&
      p.returns>=after.player&&p.returns===vfx.hooks['player:deflect']&&
      p.returns===ui.deflections&&p.returns===vfx.calls.deflectRing,
      {before,after,final:{player:p.returns,hud:ui.deflections,
        event:vfx.hooks['player:deflect'],ring:vfx.calls.deflectRing}});
  }
  if(passage) {
    check('still playing after a real landing on the far deck',
      ui.screen==='run'&&!final.paused&&p.alive&&ui.route.section>=14&&p.movement.surf.entries>0,ui.route);
    check('all three initial rooms cleared, physical gates crossed normally',
      e.cleared>=3&&ui.killed>=8&&[0,1,2].every(i=>driver.victories.has(i)&&doors.rows[i].crossed)&&
      doors.errors.length===0,[e.cleared,ui.killed,doors.crossed,doors.errors]);
    check('confirmed first wall, dash and bank on the live player',
      ['skate','air','wallrun','slide','dash','surf'].every(s=>driver.modes.has(s))&&
      p.movement.wall.entries>=1&&p.movement.dash.count>=1&&p.movement.surf.entries>=1,
      [...driver.modes]);
    check('deliberate right-click guard returned an incoming threat',
      record.parry?.alive&&record.parry?.guards>0&&record.parry?.returned>0&&
      record.parry?.projectiles>0&&vfx.hooks['player:deflect']>0,record.parry);
    if(reel) {
      record.reel=await reel.develop();
      check('one consecutive composed picture at the fixed sample interval in every excerpt',
        record.reel.parry.length>0&&['wharf','inspection','edge','dash','bank'].every(
          part=>record.reel.counts[part]>0)&&record.reel.identicalNeighbours===0,record.reel);
    }
  } else {
  check('ordinary result panel',ui.screen==='finish'&&ui.clear&&e.finished&&final.paused,record.result);
  check('every section',driver.visited.size===card.sections.length,driver.visited.size);
  check('all arenas cleared',e.cleared===card.arenas&&driver.victories.size===card.arenas,e.cleared);
  check('all distinct opponents',ui.killed===card.opponents,ui.killed);
  check('all live traversal states',['skate','air','wallrun','slide','dash','surf','grapple']
    .every(s=>driver.modes.has(s)),[...driver.modes]);
  check('last checkpoint',p.checkpoint===card.gates-1,p.checkpoint);
  const counts=p.audio.counts;
  const mix=p.audio.mix;
  const finish=final.modules.world.finale;
  check('actuated gate traversal',doors.locked===n&&doors.lifted===n&&doors.parked===n&&
    doors.crossed===n&&doors.errors.length===0,
    {locked:doors.locked,lift:doors.lifted,park:doors.parked,cross:doors.crossed,errors:doors.errors});
  check('exit warnings and casualties',doors.notified===n&&ui.combat.clears===card.arenas&&
    ui.combat.opening.length===n&&ui.combat.open.length===n&&ui.combat.relocks===0&&
    doors.observations>0,[doors.notified,doors.observations,ui.combat]);
  check('exit audio',mix.locks>=n&&mix.lifts===n&&mix.exits===n&&
    counts['exit/stop']===mix.locks+mix.exits&&counts['exit/raise']===n,
    [mix.locks,mix.lifts,mix.exits,counts['exit/stop'],counts['exit/raise']]);
  check('one physical exit signal per announced interlock phase',
    vfx.hooks['world:gate']===mix.locks+mix.lifts+mix.exits&&
    mix.locks===vfx.hooks['encounter:start']-1,
    [vfx.hooks['world:gate'],mix.locks+mix.lifts+mix.exits,mix.locks,vfx.hooks['encounter:start']]);
  check('wet receiver, moving foreground and collision queries',
    coverage.water>0&&coverage.wet>0&&vfx.rain?.garmentFrames>12&&w.steps>0&&w.rays>0,
    [coverage.wet,coverage.water,vfx.rain?.garmentFrames,w.steps,w.rays]);
  check('all four moving sound layers heard by the mixer and bounded voice count',
    ['line','wind','hold','grind'].every(k=>coverage[k]>0)&&coverage.voices>0&&coverage.voices<=44,
    [coverage.line,coverage.wind,coverage.hold,coverage.grind,coverage.voices]);
  check('no final gate; annunciator changes state',finish?.state==='open'&&!finish.colliderEnabled&&
    final.modules.world.gates.length===n,finish);
  }
} catch (error) {
  record.problems.push(clean(error.message));
} finally {
  if (session) {
    if (port) {
      await writeFile(join(folder,'physical.json'),JSON.stringify(port.track));
      record.inputs=await port.counts().catch(()=>null);
      const counts=record.inputs;
      check('trusted keyboard and mouse',counts&&counts.untrusted===0&&counts.primary>1&&
        counts.look>0&&counts.keyDown>0&&(counts.locks>0||counts.mode==='free'&&counts.bareTurns>0),counts);
      if(target.frame||port.mode==='free') {
        check('no capture or middle button: free mouse, inspect, dash, guard and primary attack available',
          counts?.mode==='free'&&counts.locks===0&&counts.entry.some(step=>step.refused)&&
          counts.middle===0&&counts.bareTurns>1&&counts.inspect>0&&counts.dash>0&&
          counts.guard>0&&record.free?.study&&record.summary?.attacks>0&&
          ['11-free-study','12-free-dash','13-free-action','14-free-guard','15-free-parry'].every(id=>
            record.captures.some(c=>c.name===id)),counts);
      }
    }
    if(session.audit) {
      record.workers=await session.audit().catch(()=>null);
      if(record.workers)auditWorkers(record.workers,record.boot?.first?.graphics?.tier);
      else check('worker audit is readable',false);
    }
    if(server.stats)record.host=server.stats;
    // Keep the completed run, count, controller tape and ending separate.
    // The regular Play Again button starts the entirely live observation.
    if(target.mode==='webgpu'&&!record.problems.length&&record.summary?.screen==='finish') {
      try {
        record.cadence=await inspectCadence(session.page,'again');
        check('native full-size inspection legs observed after finish',record.cadence.complete,
          {worst:record.cadence.worst,intervals:record.cadence.intervals,histogram:record.cadence.histogram});
      } catch(error) {record.problems.push(clean(error.message));}
    }
    record.browser={page:session.pageErrors.map(clean),console:session.consoleErrors.map(clean),
      requests:session.failedRequests.map(clean),engine:(await session.api.errors().catch(()=>[])).map(clean)};
    record.sandboxDenials=session.denials;
    check('no blocked pointer-lock requests, even in the opaque preview',!session.denials.length&&
      (!target.frame||record.inputs?.refused===0),record.sandboxDenials);
    check('clean browser and asset requests',Object.values(record.browser).every(list=>!list.length));
    await session.close();
  }
  await server.close();
  record.ok=record.problems.length===0;
  record.trace=driver.report();
  record.last=feed;
  record.actions=tape.length;
  await writeFile(join(folder,'report.json'),JSON.stringify(record,null,2));
  await writeFile(join(folder,'events.json'),JSON.stringify(tape));
  console.log(record.ok?'Route passed':'Route failed',record.problems,'events',tape.length);
  if (!record.ok) process.exitCode=1;
}
