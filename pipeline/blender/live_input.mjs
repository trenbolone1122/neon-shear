/**
 * Interactive boundary test for the game build, not the isolated atelier.
 * Invoked from the workspace root with node pipeline/blender/live_input.mjs
 * on the private capture host. Real keydown/keyup and button clicks exercise
 * the DOM and the audio-unlock gesture; exact simulation time comes only
 * from the Kiln harness. This utility does not alter the app to pass a test.
 */
import {mkdir,writeFile} from 'node:fs/promises';
import {resolve,join} from 'node:path';
import {openGame} from '../../refs/kiln/cli/lib/shots.mjs';
import {startServer} from '../../refs/kiln/cli/lib/serve.mjs';
import {releaseIdentity} from './cine_origin.mjs';
import {inspectCadence} from './inspect_cadence.mjs';

const root=resolve('game');
const id=process.argv[2];
if(resolve('.')!=='/workspace/rig'||!id||!/^rc2-inputs[0-9]*$/.test(id))
  throw Error('Require an unused RC2 input evidence ID');
const folder=resolve('out/progress/rig_animator',id);
const release=await releaseIdentity();
await mkdir(folder);
const server=await startServer({dir:join(root,'dist')});
const report={ok:false,browser:'Kiln / Vulkan',release,checks:[],captures:[],frames:[],problems:[],
  fixed:[],installs:[]};
let session;
function verify(name,condition,value) {
  report.checks.push({name,ok:!!condition,value});
  console.log(condition?'ok':'fail',name);
  if (!condition) report.problems.push(name);
}

try {
  // No forced scale: measure the real drawing buffer, dormant preference
  // and renderer policy separately. Buttons and ordinary page reloads
  // install the other three tiers after the initial High session.
  session=await openGame({url:server.url+'?seed=sluice&quality=high',
    gpu:'vulkan',width:1408,height:792,timeout:240000,root});
  report.boot={ok:session.ok,phase:session.phase,ms:session.bootMs};
  if (!session.ok) throw new Error('Application not ready');
  const {api,page}=session;
  report.backend=(await api.state()).render?.backend;
  verify('native WebGPU',report.backend==='webgpu',report.backend);
  // An error count without context cannot tell a boot fault from a
  // denied gesture or a bad draw. Keep only local diagnostic text with
  // locations, opaque identifiers and long strings stripped.
  const clean=message=>String(message).split('\n')[0]
    .replace(/(?:https?|blob|data):\S+/g,'[resource]')
    .replace(/(?:bearer|password|secret|api[-_ ]?key|token)\s*[:=]?\s*\S+/gi,'[redacted]')
    .replace(/[a-z0-9/_+=.-]{32,}/gi,'[opaque]').slice(0,320);
  report.errorsByStage=session.consoleErrors.map(message=>({stage:'boot',message:clean(message)}));
  page.on('console',event=>{
    if (event.type()==='error') report.errorsByStage.push({
      stage:report.frames.at(-1)?.name??'ready',message:clean(event.text()),
    });
  });
  // A passive level meter for this game's terminal Web Audio node only.
  // Attach a parallel analysis branch before the gesture creates the
  // graph. Leave the original destination, scheduling, gain, context and
  // browser mute settings unchanged. No output samples are retained.
  await page.evaluate(()=>{
    const make=AudioContext.prototype.createWaveShaper;
    AudioContext.prototype.createWaveShaper=function(...args) {
      const node=make.apply(this,args);
      AudioContext.prototype.createWaveShaper=make;
      const meter=this.createAnalyser();
      meter.fftSize=2048;
      node.connect(meter);
      const windowed=new Float32Array(meter.fftSize);
      window.__districtLevel=()=>{
        meter.getFloatTimeDomainData(windowed);
        let sum=0,peak=0;
        for (const v of windowed) {sum+=v*v;peak=Math.max(peak,Math.abs(v));}
        return {rms:Math.sqrt(sum/windowed.length),peak,rate:this.sampleRate,at:this.currentTime};
      };
      return node;
    };
  });
  const listen=async(name,audible)=>{
    const since=await page.evaluate(()=>window.__districtLevel?.().at??0);
    const reading=await page.waitForFunction(({since,audible})=>{
      const levels=window.__districtLevel?.();
      if (!levels||levels.at-since<.17) return false;
      if (audible?levels.rms>.0001:levels.rms<.00001) return levels;
      return false;
    },{since,audible},{timeout:4200,polling:41}).then(v=>v.jsonValue()).catch(()=>null);
    verify(name,!!reading&&Number.isFinite(reading.rms)&&reading.peak<=1.08,
      reading??await page.evaluate(()=>window.__districtLevel?.()));
  };
  const click=id=>page.locator('#'+id).click({timeout:15000});
  const focus=()=>page.evaluate(()=>document.activeElement?.id);
  const press=key=>page.keyboard.press(key);
  const down=key=>page.keyboard.down(key);
  const up=key=>page.keyboard.up(key);
  const state=async(name,ms=0)=>{
    const s=await api.advance(ms),m=s.modules,p=m.player,a=p.audio;
    const frame={name,tick:s.step,seconds:p.time,screen:m.ui.screen,focus:await focus(),
      mode:m.input.mode,control:m.ui.prompt,clip:p.motion.clip,position:p.position,speed:p.speed,
      crouched:p.movement.crouched,attacks:p.attacks,slow:p.slowMo,pause:s.paused,
      audio:a.state,master:a.master,effects:a.mix.effects,music:a.mix.music,
      rain:a.mix.atmosphere,sources:a.weather.sources,voices:a.voices,sounds:a.sounds,
      pending:a.pendingDecode,cues:a.events,voiced:a.voiced,stems:a.score.stems,
      muted:a.muted,menuMute:a.mix.screenMuted,last:a.last,
      iris:p.camera.iris,vignette:m.post.screen.vignette,focusTrack:p.viewmodel.focus,
      speedLines:m.post.screen.speedLines,pressure:m.post.screen.slowMoTint,
      wetUnderfoot:a.mix.wet,material:a.mix.surface,footfalls:a.mix.footfalls,
      fx:m.vfx.calls,hooks:m.vfx.hooks,ground:m.world.broken,prop:p.blade.propCuts,
      particles:m.vfx.particles,counts:a.counts,
      rainFilm:m.vfx.rain?{edge:m.vfx.rain.wetEdge,hand:m.vfx.rain.wetHand,
        coats:m.vfx.rain.coats,frames:m.vfx.rain.garmentFrames,
        intensity:m.vfx.rain.intensity,thrown:m.vfx.rain.thrown}:null,
      petals:{live:m.vfx.petals.live,drawn:m.vfx.petals.drawn,born:m.vfx.petals.born,
        targets:m.vfx.petals.targets,impulses:m.vfx.petals.impulses},
      graphics:m.ui.graphics,
      settings:{...m.input.aim,fov:p.camera.baseFov,motion:p.camera.movementGain,
        quality:m.ui.graphics?.selected,
        bloom:m.post.bloom,postGain:m.post.motion,
        autoScale:await page.locator('#kiln-set-autoScale').isChecked({timeout:4000}),
        hints:m.ui.hints,telemetry:m.ui.telemetry,
        volume:a.master,effects:a.mix.effects,music:a.mix.music,atmosphere:a.mix.atmosphere}};
    report.frames.push(frame);
    return m;
  };
  const fixedState=()=>page.evaluate(()=>{
    const k=window.__kiln,s=k.state(),v=s.render,g=s.modules.ui.graphics;
    const el=document.getElementById('kiln-set-autoScale');
    const row=el.closest('[data-fixed-resolution]');
    const explain=document.getElementById(el.getAttribute('aria-describedby'));
    const canvas=document.getElementById('game');
    const large=x=>!!x?.getClientRects().length&&x.getBoundingClientRect().width>0;
    return {
      active:document.activeElement?.id,screen:s.modules.ui.screen,manual:s.manual,paused:s.paused,
      tier:g.tier,requested:g.requested,selected:g.selected,pending:g.pending,
      checked:el.checked,type:el.type,disabled:el.disabled,exposed:large(el)&&large(row)&&large(explain),
      label:el.labels?.length===1?el.labels[0].textContent:null,note:explain?.textContent,
      scale:v.renderScale,ratio:v.pixelRatio,buffer:[canvas.width,canvas.height],
      viewport:[v.width,v.height],policy:v.adaptive,queued:v.pendingScale,
      backend:v.backend,gpu:v.gpuErrors,errors:s.errors,scripted:s.modules.input.scripted,
      forced:new URL(location.href).searchParams.has('scale'),clock:s.step,frame:s.frame,
    };
  });
  const stable=v=>v.backend==='webgpu'&&!v.scripted&&!v.forced&&!v.gpu&&!v.errors&&
    v.screen==='options'&&v.paused&&v.note==='Fixed by quality setting'&&
    v.label==='Adaptive resolution'&&v.disabled&&v.exposed&&v.type==='checkbox'&&v.checked&&
    !v.policy&&v.queued===null&&v.scale===1&&v.ratio===1&&
    v.buffer[0]===1408&&v.buffer[1]===792&&v.viewport.every((a,i)=>a===v.buffer[i]);
  const inspectFixed=async tier=>{
    const box=page.locator('#kiln-set-autoScale');
    const selector=page.locator('#kiln-set-quality');
    const before=await fixedState();
    // Test the same keyboard walk as a player, not focus() on the
    // disabled control. With no pending change, the hidden Keep/Apply
    // pair is also skipped. ArrowUp must return by the inverse path.
    await selector.focus();
    await press('ArrowDown');
    const forward=await focus();
    await press('ArrowUp');
    const reverse=await focus();
    await box.scrollIntoViewIfNeeded({timeout:6000});
    const rect=await box.boundingBox();
    if(!rect||rect.width<5||rect.height<5)throw Error('No visible resolution row');
    const x=rect.x+rect.width/2,y=rect.y+rect.height/2;
    const target=await page.evaluate(({x,y})=>document.elementFromPoint(x,y)?.id,{x,y});
    await page.screenshot({path:join(folder,'fixed-'+tier+'.png'),timeout:15000});
    // Playwright correctly refuses locator.click on a disabled input.
    // A normal mouse gesture at its verified spot can still reveal a
    // hidden label forwarding the click or a live command underneath.
    await page.mouse.click(x,y);
    const pointer=await fixedState();
    const text=page.locator('label[for=kiln-set-autoScale]');
    await text.scrollIntoViewIfNeeded({timeout:6000});
    const label=await text.boundingBox();
    if(!label)throw Error('Missing resolution label');
    await page.mouse.click(label.x+label.width/2,label.y+label.height/2);
    const after=await fixedState();
    const log={tier,before,forward,reverse,target,pointer,after};
    report.fixed.push(log);
    verify(tier+' / fixed resolution row, physical pointer and two-way keyboard skip',
      forward==='kiln-set-hints'&&reverse==='kiln-set-quality'&&target==='kiln-set-autoScale'&&
      [before,pointer,after].every(v=>stable(v)&&v.tier===tier&&!v.pending&&v.active!==target&&
        v.requested===(tier==='high'?'auto':tier)&&v.selected===v.requested&&
        v.clock===before.clock&&v.manual===before.manual),log);
  };
  const shot=async name=>{
    await api.enableReadback();
    await api.snap(1);
    await api.presentReadback();
    await page.screenshot({path:join(folder,name+'.png')});
    // The mirror is a capture utility only. Do not pollute menu tests or
    // continue copying GPU images on every subsequent manual input frame.
    await page.evaluate(()=>{
      window.__kiln.grab=false;
      document.querySelectorAll('[data-kiln-capture]').forEach(el=>el.remove());
    });
    report.captures.push(name);
  };
  // Allow native paused RAF callbacks to complete the first pair's
  // actual admission before the input suite parks the application's
  // clock. A call to advance(), even at the title, switches to manual.
  // Never clear the disabled attribute or simulate a ready signal.
  const readyTitle=async tier=>{
    const handle=await page.waitForFunction(()=>{
      const start=document.getElementById('start');
      if (!start?.getClientRects().length||start.disabled||start.matches(':disabled')) return null;
      const s=window.__kiln.state();
      return {tier:s.modules.ui.graphics.tier,entry:s.modules.ui.entry,
        screen:s.modules.ui.screen,paused:s.paused,manual:s.manual,step:s.step,
        active:document.activeElement?.id,label:start.getAttribute('aria-describedby')};
    },null,{polling:'raf',timeout:68000});
    const current=await handle.jsonValue();
    (report.titles??=[]).push(current);
    verify(tier+' / ready entry before manual stepping or input',
      current.tier===tier&&current.active==='start'&&current.screen==='title'&&current.paused&&
      !current.manual&&current.step===0&&current.entry.enabled&&
      ['resident','staged'].includes(current.entry.reason)&&
      current.entry.armed===current.entry.total&&current.entry.total===2,current);
  };
  await readyTitle('high');
  let m=await state('opening',101);
  verify('default boot stops at the title',m.ui.screen==='title'&&m.ui.paused,m.ui.screen);
  verify('Enter has a focused destination',await focus()==='start',await focus());
  verify('audio waits for interaction',m.player.audio.state==='locked',m.player.audio.state);
  await press('ArrowDown');
  verify('menu navigation',await focus()==='open-options',await focus());
  if (await focus()==='open-options') await press('Enter'); else await click('open-options');
  await page.waitForFunction(()=>window.__kiln.state().modules.player.audio.state!=='locked',
    null,{timeout:5000});
  m=await state('preferences');
  verify('keyboard opens preferences',m.ui.screen==='options'&&m.ui.settings==='tune',m.ui.screen);
  verify('Web Audio unlock',m.player.audio.state==='running',m.player.audio.state);
  verify('complete sample bank',m.player.audio.pendingDecode===0&&m.player.audio.sounds===56,
    [m.player.audio.sounds,m.player.audio.pendingDecode]);
  const installed=m.ui.graphics;
  await inspectFixed('high');
  const label=await page.locator('#graphics-status').textContent();
  const textureText=await page.locator('#graphics-textures').textContent();
  const release=await page.evaluate(()=>document.querySelector('meta[name="shear-surfaces"]')?.content??null);
  const formats=(await api.call('enemies.surfaces'))?.channels?.map(c=>c.format)??[];
  report.installed={label,details:textureText,release,formats};
  verify('quality display reports the installed graph and boot selection',
    installed?.tier==='high'&&installed.requested==='auto'&&!installed.pending&&
    installed.backend===report.backend&&label.startsWith('High active · WebGPU'),installed);
  verify('textures follow the shipped release, not an assumed transcode target',
    textureText.includes(release?.includes(';4096')?'High: 4K compressed':'High: 4K lossless')&&
    textureText.includes('Full-detail arms and katana at every tier.')&&
    textureText.includes('BC7')===(formats.length===4&&formats.every(f=>f===36492)),textureText);
  await page.locator('#kiln-set-bloom').focus();
  await press('ArrowDown');
  verify('keyboard reaches the quality selector',await focus()==='kiln-set-quality',await focus());
  await press('ArrowRight');
  m=await state('queue ultra');
  const queued=m.ui.graphics;
  const msg=await page.locator('#graphics-status').textContent();
  verify('tier change warns before restarting; no resources change during the run',
    queued?.selected==='ultra'&&queued.pending&&queued.tier===installed.tier&&
    msg.includes('High active · WebGPU')&&msg.includes('Ultra: 4K lossless')&&
    msg.includes('Restarting ends your current run')&&await page.locator('#quality-apply').isVisible(),
    {queued,msg});
  await shot('00-pending-quality');
  await press('ArrowDown');
  verify('undo precedes the destructive action',await focus()==='quality-keep',await focus());
  await press('Enter');
  m=await state('keep current');
  verify('undo restores the boot request, not the effective tier',
    m.ui.graphics?.selected==='auto'&&!m.ui.graphics?.pending&&
    await focus()==='kiln-set-quality'&&!(await page.locator('#quality-apply').isVisible()),m.ui.graphics);
  await page.locator('#kiln-set-effects').focus();
  await press('ArrowLeft');
  await press('ArrowLeft');
  await page.locator('#kiln-set-music').focus();
  await press('ArrowRight');
  m=await state('gains');
  verify('independent effects and music buses',Math.abs(m.player.audio.mix.effects-.89)<.001&&
    Math.abs(m.player.audio.mix.music-.45)<.001&&Math.abs(m.player.audio.master-.75)<.001,m.player.audio.mix);
  const defaults={sensitivity:1,turnRate:202,invert:false,fov:69,motion:1,postGain:1,bloom:.38,
    quality:'auto',autoScale:true,hints:true,telemetry:false,volume:.75,effects:.91,atmosphere:.68,music:.44};
  const adjusted={sensitivity:1.05,turnRate:204,invert:true,fov:70,motion:.95,postGain:.95,bloom:.37,
    quality:'low',autoScale:true,hints:false,telemetry:true,volume:.74,effects:.89,atmosphere:.67,music:.45};
  const compare=want=>{
    const found=report.frames.at(-1).settings;
    const mismatches=Object.keys(want).filter(k=>typeof want[k]!=='number'?
      want[k]!==found[k]:!Number.isFinite(found[k])||Math.abs(found[k]-want[k])>.00001);
    return {matched:!mismatches.length,found,mismatches};
  };
  for (const id of ['sensitivity','turnRate','fov','motion','bloom','volume','atmosphere']) {
    await page.locator('#kiln-set-'+id).focus();
    await press(adjusted[id]>defaults[id]?'ArrowRight':'ArrowLeft');
  }
  for (const id of ['invert','hints','telemetry']) await click('kiln-set-'+id);
  await page.locator('#kiln-set-quality').focus();
  await press('ArrowLeft');
  m=await state('adjust all controls',25);
  const pendingResolution=await fixedState();
  const moved=compare(adjusted);
  verify('thirteen editable settings reach consumers without enabling the fixed governor',
    moved.matched&&m.ui.graphics?.pending&&m.ui.graphics?.tier===installed.tier&&
    stable(pendingResolution)&&pendingResolution.selected==='low'&&pendingResolution.tier==='high',
    {moved,pendingResolution});
  await click('restore-defaults');
  m=await state('restore all controls',25);
  const restored=compare(defaults);
  const resetResolution=await fixedState();
  verify('restore only selectable settings and leave fixed resolution unchanged',
    restored.matched&&!m.ui.graphics?.pending&&stable(resetResolution)&&
    resetResolution.tier==='high'&&!resetResolution.pending,{restored,resetResolution});
  await click('keys-page');
  await click('bind-inspect-bindings');
  await press('Escape');
  m=await state('cancel');
  verify('cancel capture does not close preferences',m.ui.screen==='options'&&!m.ui.listening&&
    m.input.bindings.inspect.bindings[0]==='KeyF',m.ui.screen);
  await click('bind-inspect-bindings');
  await press('v');
  m=await state('key');
  verify('key capture keeps controller binding',m.input.bindings.inspect.bindings[0]==='KeyV'&&
    m.input.bindings.inspect.bindings[1]==='Pad3',m.input.bindings.inspect.bindings);
  await click('bind-inspect-bindings');
  await press('p');
  m=await state('reserved');
  verify('P remains reserved for pause',m.input.bindings.inspect.bindings[0]==='KeyV'&&
    m.ui.screen==='options',m.input.bindings.inspect.bindings);
  await shot('01-rebound');
  await press('Escape');
  m=await state('title');
  verify('Escape returns to title',m.ui.screen==='title'&&await focus()==='start',m.ui.screen);
  await page.mouse.click(1370,633);
  verify('empty part of title does not trigger play',(await state('click outside')).ui.screen==='title');
  await press('Enter');
  m=await state('entered',1110);
  verify('Enter starts play without striking',m.ui.screen==='run'&&m.player.attacks===0,m.input.mode);
  verify('prompt uses rebound action',m.ui.prompt==='V',m.ui.prompt);
  verify('all score stems start',m.player.audio.score.stems===3&&m.player.audio.voiced>0&&
    m.player.audio.weather.sources>=2,m.player.audio);
  await listen('non-silent mixed PCM reaches the game output',true);
  await down('f');await state('old binding',65);await up('f');
  m=await state('old binding up',17);
  verify('old key inactive',!m.player.inspect.active,m.player.motion.clip);
  await down('v');await state('replacement down',50);await up('v');
  m=await state('replacement up',1725);
  verify('new key plays inspection with synchronized trace',m.player.inspect.active&&
    m.player.audio.counts.trace>0,m.player.audio.counts.trace);
  verify('inspection aperture reaches the screen',m.player.camera.iris>.01&&
    m.post.screen.vignette+.00001>=m.player.camera.iris,
    [m.player.camera.iris,m.post.screen.vignette,m.player.viewmodel.focus]);
  await down('Space');await state('jump',50);await up('Space');
  m=await state('cancelled inspection',110);
  verify('jump preempts inspection',m.player.state==='air'&&m.player.inspect.reason==='jump',
    [m.player.state,m.player.inspect.reason]);
  verify('interruption releases the inspection aperture',m.player.camera.iris===0,m.player.camera.iris);
  await down('Shift');m=await state('aim',126);
  verify('dash held changes pressure layer',m.player.slowMo<.3&&m.player.audio.weather.pressure>.05,
    [m.player.slowMo,m.player.audio.weather.pressure]);
  await up('Shift');m=await state('dash',114);
  verify('release launches dash with one boost',m.player.state==='dash'&&m.player.audio.counts.boost===1,
    [m.player.state,m.player.audio.counts.boost]);
  await down('w');m=await state('move',822);await up('w');
  verify('forward gives skate and wind',m.player.speed>14&&m.player.audio.weather.flow>.025&&
    m.player.audio.mix.footfalls>0,[m.player.speed,m.player.audio.weather.flow,m.player.audio.mix.footfalls]);
  report.firstPier={rain:m.vfx.rain,petals:m.vfx.petals,fixtures:m.vfx.fixtures,
    world:{seed:m.world.seed,sections:m.world.sections,breakables:m.world.breakables},
    post:m.post,material:m.player.audio.mix.surface,wet:m.player.audio.mix.wet};
  await press('p');
  m=await state('pause',250);
  const frozen=m.player.time;
  await down('w');await down('j');m=await state('blocked',667);await up('w');await up('j');
  verify('pause holds input and mix',m.ui.screen==='pause'&&m.player.time===frozen&&
    m.player.attacks===0&&m.player.audio.mix.screenMuted,[frozen,m.player.time,m.ui.screen]);
  await listen('pause ramps the output to silence',false);
  await click('open-settings');await click('keys-page');await click('restore-defaults');
  await click('close-options');
  await click('resume');
  m=await state('resume',50);
  verify('resume does not inherit input',m.ui.screen==='run'&&m.player.attacks===0&&
    !m.player.audio.mix.screenMuted&&m.input.bindings.inspect.bindings[0]==='KeyF',
    [m.ui.screen,m.player.attacks,m.input.mode]);
  await listen('resume restores PCM from the running graph',true);
  await down('j');m=await state('first contact',175);await up('j');
  verify('keyboard attack and trail registration',m.player.blade.active&&
    m.player.camera.trail.peakNdc<.00001,m.player.camera.trail);
  await state('recover',547);
  await down('q');m=await state('parry',114);await up('q');
  verify('guard key',m.player.deflecting,m.player.motion.clip);
  await press('p');await state('hold for restart',50);
  await click('start-over');m=await state('restart',904);
  verify('restart clears score state and restarts each stem once',m.player.attacks===0&&
    m.player.checkpoint===0&&m.player.audio.score.stems===3&&m.player.audio.score.starts===6,
    m.player.audio.score);
  verify('restart restores the original inspection choice and prompt',
    m.player.inspect.count===0&&m.player.inspect.variant===null&&m.ui.prompt==='F',
    [m.player.inspect.count,m.player.inspect.variant,m.ui.prompt]);
  await shot('02-ready');
  await page.waitForFunction(()=>window.__kiln.state().modules.input.mode==='locked',
    null,{timeout:2400}).catch(()=>null);
  const preLook=m.player.yaw;
  await page.mouse.move(765,395);
  await page.mouse.move(781,398);
  m=await state('mouse turn',34);
  const deltas=[m.player.yaw-preLook,m.player.pitch];
  verify('captured mouse motion turns the live camera',m.input.mode==='locked'&&
    deltas.every(Number.isFinite)&&Math.abs(deltas[0])+Math.abs(deltas[1])>.002,deltas);
  await page.mouse.down({button:'left'});m=await state('mouse contact',175);
  await page.mouse.up({button:'left'});
  verify('mouse strike and no ghost input',m.player.attacks===1&&m.player.blade.active,
    [m.player.motion.clip,m.player.attacks]);
  await state('mouse release',600);
  await page.mouse.down({button:'right'});m=await state('mouse guard',116);
  await page.mouse.up({button:'right'});
  verify('right button guards without a second strike',m.player.deflecting&&
    m.player.motion.clip==='deflect'&&m.player.attacks===1,[m.player.motion.clip,m.player.attacks]);
  // Draw the production inspection lottery with ordinary F key events.
  // Keep every roll, even a non-rare repeat. Never force an animation,
  // change the seed, or invoke the harness input/script command.
  const seen=new Set();
  report.choices=[];
  await state('guard recovery',603);
  for (let draw=1;draw<=48&&seen.size<3;draw++) {
    await down('f');
    m=await state('F / '+draw,137);
    await up('f');
    const inspect=m.player.inspect;
    if (!inspect.active||inspect.variant!==m.player.motion.clip) {
      throw new Error('F key did not enter inspection on draw '+draw);
    }
    seen.add(inspect.variant);
    const left=Math.max(0,inspect.duration-inspect.seconds);
    const middle=Math.max(1,Math.round(left*62));
    await page.evaluate(t=>window.__kiln.stepOnly(t),middle);
    m=await state('F detail / '+draw,36);
    const trail=m.player.camera.trail;
    report.choices.push({draw,variant:inspect.variant,duration:inspect.duration,focus:m.player.viewmodel.focus,
      iris:m.player.camera.iris,vignette:m.post.screen.vignette,
      sockets:trail.inspect&&trail.sequence===-1&&trail.inspectFrames>0,
      clean:m.ui.clean,scripted:m.input.scripted});
    await page.evaluate(t=>window.__kiln.stepOnly(t),Math.ceil(left*120)-middle+12);
    m=await state('F complete / '+draw,34);
    if (m.player.inspect.active||m.player.inspect.reason!=='complete') {
      throw new Error('Missing end transition on inspection '+draw);
    }
  }
  verify('F alone reaches all three inspections including the rare orbit',
    ['inspectStudy','inspectFlourish','inspectOrbit'].every(name=>seen.has(name)),report.choices);
  verify('inspection presents cleanly with live sockets and no combat trail',
    report.choices.every(c=>c.sockets&&c.clean&&!c.scripted),report.choices.length);
  verify('all three distinct focus curves feed the inspection vignette',
    report.choices.every(c=>c.iris>.01&&c.vignette+.00001>=c.iris&&
      Math.abs(c.iris-.117*c.focus)<.0001),report.choices);
  const films=report.frames.flatMap(f=>f.rainFilm?[f.rainFilm]:[]);
  const wet=films.filter(f=>f.intensity>0&&f.edge>0&&f.hand>0&&f.coats.blade>0&&f.coats.gauntlet>0);
  verify('weather reaches both foreground materials on real samples',
    wet.some(f=>f.frames>10),{wet:wet.length,seen:films.length,latest:wet.at(-1)});
  // A route run has no reason to stop at the first pier to cycle the
  // six standstill secondary actions, or deliberately drop into a gap.
  // Try them through ordinary key events now. The clock/observer can
  // sample a window; it cannot start an action, move the camera or body,
  // summon a threat, or force a recovery. A binding error is a failure.
  report.alternates=[];
  const steps=ticks=>page.evaluate(n=>window.__kiln.stepOnly(n),ticks);
  const strike=async(code,clip,delay=20)=>{
    await down(code);
    const q=await state('contact / '+clip,1000*delay/120);
    await up(code);
    const {blade:b,motion:deck,camera}=q.player;
    const row={clip:deck.clip,expected:clip,beat:b.swingId,active:b.active,trigger:code,
      tick:report.frames.at(-1).tick,registered:camera.trail.sequence,
      scripted:q.input.scripted,screen:q.ui.screen,state:q.player.state};
    report.alternates.push(row);
    verify('live selection / '+clip,!row.scripted&&row.screen==='run'&&row.active&&row.beat>0&&
      row.registered===row.beat&&row.clip===clip,row);
  };
  for (const name of ['thrust','thrustLow','quickPoint','thrustHigh','doublePoint','followPoint']) {
    await strike('r',name);
    await steps(93);
  }
  await down('Space');await steps(9);await up('Space');
  await strike('r','vaultPoint',23);
  await steps(105);
  await down('Space');await steps(62);await up('Space');
  await strike('j','plunge',32);
  await steps(103);
  await down('w');await steps(63);
  await down('c');await steps(8);
  await strike('j','slideCut',22);
  await up('w');await up('c');await steps(88);
  await down('Shift');await steps(12);await up('Shift');
  await strike('j','dashCut',16);
  await steps(94);
  await press('p');m=await state('open gate menu',40);
  const gate=m.player.checkpoint,restores=m.player.respawns;
  await click('resume-gate');m=await state('gate retry',50);
  verify('pause menu replays the current gate',m.player.checkpoint===gate&&
    m.player.respawns===restores+1&&m.ui.screen==='run'&&m.player.motion.clip==='respawn',
    [gate,m.player.respawns,m.player.motion.clip]);
  await steps(55);
  await down('Backspace');m=await state('physical retry',40);await up('Backspace');
  verify('Backspace uses the same recovery',m.player.respawns===restores+2&&
    m.player.checkpoint===gate&&m.player.motion.clip==='respawn',m.player.respawns);
  await steps(75);
  // The first street case is to the left, dry enough to read against
  // the pavement. Use arrow look (not a camera warp) and start at the
  // actual gate so editor commands cannot manufacture a world:break.
  // Retain the original 57-step approach to check both impacts. The
  // 54-step approach starts a fresh run with exactly the same aim, turn,
  // rest and stroke. Verify per-material dispatch, not just two totals.
  const details=q=>({clip:q.player.motion.clip,steps:q.world.steps,
    pose:[q.player.position.x,q.player.position.z,q.player.yaw,q.player.pitch],
    cut:q.player.blade.propCuts,broken:q.world.broken,cases:q.vfx.props.carryCase??0,
    sacks:q.vfx.props.sack??0,props:q.vfx.props,breaks:q.vfx.hooks['world:break'],
    panels:q.player.audio.counts.panel,trail:q.vfx.calls.bladeTrail,
    sparks:q.vfx.calls.bladeSparks,smoke:q.vfx.calls.debrisSmoke,events:q.vfx.hooks,
    scripted:q.input.scripted,solid:q.player.blade.solidContacts});
  const street=async(count,label,expected)=>{
    await press('p');await state(label+' menu',42);
    await click('start-over');await steps(105);
    await down('ArrowLeft');await down('ArrowDown');await steps(17);
    await up('ArrowDown');await steps(8);await up('ArrowLeft');
    await down('w');await steps(count);await up('w');await steps(55);
    const before=details(await state(label+' / approach',1000/120));
    await shot('03-'+label+'-case');
    // Instrumentation only. The 731 ms / 48 kHz / mono sample is unique
    // to the panel cue in this release. Count actual successful starts,
    // not only the play requests that can be limited by the 50 ms gate.
    // Do not retain sample data or change arguments, gain or timing.
    await page.evaluate(()=>{
      const prototype=AudioBufferSourceNode.prototype;
      const original=prototype.start;
      const starts=[];
      prototype.start=function(...args){
        const result=original.apply(this,args),b=this.buffer;
        if (b?.sampleRate===48000&&b.length===35088&&b.numberOfChannels===1) {
          starts.push({length:b.length,channels:b.numberOfChannels,rate:b.sampleRate,
            playback:this.playbackRate.value,running:this.context.state==='running',loop:this.loop});
        }
        return result;
      };
      window.__panelWitness=()=>{
        prototype.start=original;
        delete window.__panelWitness;
        return starts;
      };
    });
    await down('j');await steps(19);await up('j');
    const contact=details(await state(label+' / contact',1000*6/120));
    await shot('04-'+label+'-contact');
    const after=details(await state(label+' / fragments',1000*16/120));
    await shot('05-'+label+'-fragments');
    const starts=await page.evaluate(()=>window.__panelWitness());
    const row={count,label,before,contact,after,starts};
    // The game clears per-run physics and visual ledgers on restart;
    // the session sound request counter is intentionally cumulative.
    const blank=['cut','broken','cases','sacks','solid','breaks','trail','smoke','sparks'];
    const units=['cut','broken','solid','panels','smoke','breaks'];
    const perfect=q=>!q.scripted&&q.clip==='slashL'&&q.cases===1&&q.sacks===expected-1&&
      units.every(k=>q[k]-before[k]===expected)&&q.trail>before.trail&&q.sparks>before.sparks&&
      Object.values(q.props).reduce((a,b)=>a+b,0)===expected;
    verify(label+' / clean restart, physical stroke and distinct prop event paths',
      !before.scripted&&blank.every(k=>before[k]===0)&&before.panels>=0&&
      contact.steps-before.steps===25&&after.steps-contact.steps===16&&
      perfect(contact)&&perfect(after),row);
    verify(label+' / real panel voice starts on the running graph',
      starts.length>=1&&starts.length<=expected&&starts.every(s=>s.running&&!s.loop&&
        s.playback>0&&s.length===35088&&s.rate===48000&&s.channels===1),starts);
    return row;
  };
  report.pairContact=await street(57,'case-and-sack',2);
  report.caseContact=await street(54,'street',1);
  const {before:pre,contact:strikeFrame,after:post}=report.caseContact;
  verify('ordinary W, arrows and J break one street case',
    !pre.scripted&&!post.scripted&&pre.broken===0&&post.broken===1&&post.cut===1&&
    strikeFrame.clip==='slashL',report.caseContact);
  verify('shared world break reaches the sound and material particle paths',
    post.cases===pre.cases+1&&post.panels===pre.panels+1&&post.trail>pre.trail&&
    post.sparks>pre.sparks&&post.smoke>pre.smoke,report.caseContact);
  // Start again, hold forward and do not press jump. The first pier
  // ends in open air. Observe fixed state often enough to catch death
  // before the 35-step rebuild, even if the display is very slow.
  await press('p');await state('return to origin menu',42);
  await click('start-over');m=await state('enter unassisted',37);
  verify('full restart restores the production prop and clears the effect ledger',
    m.world.broken===0&&m.player.blade.propCuts===0&&!(m.vfx.props.carryCase>0),
    [m.world.broken,m.player.blade.propCuts,m.vfx.props]);
  await down('w');
  let lost;
  for (let n=0;n<90;n++) {
    await steps(8);
    lost=await page.evaluate(()=>{
      const p=window.__kiln.state().modules.player;
      return {state:p.state,clip:p.motion.clip,cause:p.life.cause,time:p.time,
        alive:p.alive,deaths:p.deaths,gate:p.checkpoint};
    });
    if (!lost.alive) break;
  }
  await up('w');
  m=await state('void / dropped',9);
  verify('missing a jump produces a real void death',!lost.alive&&lost.deaths===1&&
    lost.cause==='void'&&lost.clip==='death'&&m.player.audio.counts.crash>0,lost);
  m=await state('void / rebuild',294);
  verify('the automatic rebuild preserves the gate and input',m.player.alive&&
    m.player.respawns===1&&m.player.motion.clip==='respawn'&&m.player.checkpoint===lost.gate&&
    m.player.audio.counts.reload>0&&!m.input.scripted,m.player.life);
  verify('bounded mix',report.frames.every(f=>f.voices<=44),Math.max(...report.frames.map(f=>f.voices)));
  report.finalSound=m.player.audio;
  report.errors=await api.errors();
  // Use the regular menu twice. A second load in this exact browser
  // checks the preset is durable, removes only the test URL's forced
  // tier and observes payload counters on the same cached release.
  await press('p');
  await state('pause to restart graphics',42);
  await click('open-settings');
  await page.locator('#kiln-set-quality').selectOption('medium');
  m=await state('prepare medium');
  verify('native selection also queues instead of destroying the run',
    m.ui.screen==='options'&&m.ui.graphics?.pending&&m.ui.graphics?.selected==='medium'&&
    m.ui.graphics?.tier===installed.tier,m.ui.graphics);
  await page.addInitScript(()=>{
    performance.setResourceTimingBufferSize(4096);
    const points=[];
    window.__assetMeter=points;
    const tracker=new MutationObserver(()=>{
      const box=document.querySelector('#kiln-boot');
      if (!box) return;
      const line=box.querySelector('[data-assets]');
      const bar=box.querySelector('[role=progressbar]');
      if (!line||!bar) return;
      const sample={
        setup:Number(bar.getAttribute('aria-valuenow')),
        phase:box.querySelector('[data-label]')?.textContent,
        loaded:Number(line.dataset.bytes??0),registered:Number(line.dataset.registered??-1),
        done:Number(line.dataset.complete??0),total:Number(line.dataset.announced??0),
        text:box.querySelector('[data-loaded]')?.textContent??'',
        files:box.querySelector('[data-files]')?.textContent??'',
      };
      const prior=points.at(-1);
      if (prior&&Object.keys(sample).every(k=>prior[k]===sample[k])) return;
      points.push(sample);
      if (sample.setup===100) tracker.disconnect();
    });
    tracker.observe(document,{childList:true,subtree:true,attributes:true,
      attributeFilter:['data-bytes','data-complete','data-announced','aria-valuenow']});
  });
  await Promise.all([
    page.waitForURL(u=>!u.searchParams.has('quality')&&u.searchParams.get('seed')==='sluice',
      {waitUntil:'domcontentloaded',timeout:240000}),
    click('quality-apply'),
  ]);
  await page.waitForFunction(()=>window.__kiln?.ready||window.__kiln?.phase==='failed',
    null,{timeout:240000,polling:100});
  const reload=await api.state();
  const next=reload.modules.ui;
  const meter=await page.evaluate(()=>{
    const points=window.__assetMeter;
    const entries=performance.getEntriesByType('resource').filter(r=>r.initiatorType==='fetch');
    const manifest=entries.filter(r=>new URL(r.name).pathname.endsWith('/chunks.json'));
    const parts=entries.filter(r=>/\.[0-9a-f]{24}\.p\d+$/.test(new URL(r.name).pathname));
    const main=entries.filter(r=>new URL(r.name).pathname.includes('/assets/viewmodel/'));
    return {points,manifestRequests:manifest.length,parts:parts.length,
      cached:parts.filter(r=>!r.transferSize&&r.decodedBodySize>0).length,
      viewmodelBytes:main.reduce((n,r)=>n+r.decodedBodySize,0),
      partsBytes:parts.reduce((n,r)=>n+r.decodedBodySize,0)};
  });
  report.boot.repeat={...meter,graphics:next.graphics,storage:reload.storage};
  const points=meter.points,last=points.at(-1);
  verify('explicit restart boots the selected tier and returns to the title',
    next.screen==='title'&&next.graphics?.tier==='medium'&&next.graphics?.requested==='medium'&&
    !next.graphics?.pending&&next.graphics.backend===reload.render?.backend&&
    (await page.locator('#graphics-status').textContent()).startsWith('Medium active · WebGPU')&&
    reload.storage==='persistent',next.graphics);
  verify('measured file counters and ARIA phases reach a ready screen',
    points.length>10&&points.some(p=>p.done<p.total&&p.loaded>0)&&last?.setup===100&&
    last.done>0&&last.loaded>0&&points.every((p,i)=>{
      if (i>0&&p.setup<points[i-1].setup) return false;
      if (p.done>p.total||p.registered>=0&&p.loaded>p.registered) return false;
      if (!p.total) return true;
      const expected=p.loaded.toLocaleString('en-US')+(p.loaded===1?' byte':' bytes')+' loaded';
      return p.text===expected&&p.files===p.done+' / '+p.total+(p.total===1?' file':' files');
    }),{updates:points.length,last});
  verify('the second boot consults the manifest and accounts for the real model payload',
    meter.manifestRequests===1&&meter.parts>0&&meter.viewmodelBytes>0&&last?.loaded>=meter.viewmodelBytes,
    {requests:meter.manifestRequests,parts:meter.parts,cached:meter.cached,modelBytes:meter.viewmodelBytes});
  await click('open-options');
  await inspectFixed('medium');
  await click('close-options');
  const returned=await api.state();
  verify('Medium returns to title with fixed buffer and native clock',
    returned.modules.ui.screen==='title'&&returned.paused&&!returned.manual&&!returned.render.adaptive&&
    returned.render.renderScale===1&&returned.render.pendingScale===null,
    [returned.modules.ui.screen,returned.paused,returned.manual,returned.render.adaptive]);
  await readyTitle('medium');
  report.cadence=await inspectCadence(page,'start');
  verify('native Medium inspection legs observed after reload',report.cadence.complete,
    {worst:report.cadence.worst,intervals:report.cadence.intervals,histogram:report.cadence.histogram});
  report.errors.push(...await api.errors());
  // Use the actual Apply & restart flow twice more. No developer URL,
  // command, storage mutation, direct click dispatch or graph override.
  // Wait until all pending actor uploads finish on each native visit,
  // so the next navigation cannot masquerade as a failed model request.
  const settle=()=>page.waitForFunction(()=>{
    const list=window.__kiln?.state?.().modules.enemies?.streaming?.profiles;
    return list?.length===6&&list.every(p=>p.combat&&p.mask===15);
  },null,{polling:420,timeout:120000});
  await settle();
  await press('p');
  await click('open-settings');
  for(const tier of ['low','ultra']) {
    const starts=Date.now();
    const from=(await api.state()).modules.ui.graphics.tier;
    await page.locator('#kiln-set-quality').selectOption(tier);
    const pending=await fixedState();
    await Promise.all([
      page.waitForEvent('domcontentloaded',{timeout:240000}),
      click('quality-apply'),
    ]);
    await page.waitForFunction(()=>window.__kiln?.ready||window.__kiln?.phase==='failed',
      null,{timeout:240000,polling:160});
    const loaded=await api.state();
    const installed=loaded.modules.ui.graphics;
    const log={from,tier,ms:Date.now()-starts,pending,installed,screen:loaded.modules.ui.screen,
      paused:loaded.paused,manual:loaded.manual,storage:loaded.storage,scale:loaded.render.renderScale,
      adaptive:loaded.render.adaptive};
    report.installs.push(log);
    verify(tier+' / normal saved restart installs only the requested tier',
      stable(pending)&&pending.pending&&pending.tier===from&&pending.selected===tier&&
      from!==tier&&installed.tier===tier&&installed.requested===tier&&!installed.pending&&
      log.screen==='title'&&log.paused&&!log.manual&&log.storage==='persistent'&&
      log.scale===1&&!log.adaptive,log);
    await click('open-options');
    await inspectFixed(tier);
    await settle();
    report.errors.push(...await api.errors());
  }
  report.resources={page:session.pageErrors.length,console:session.consoleErrors.length,
    failed:session.failedRequests.length};
  verify('no browser or asset failures',report.errors.length===0&&
    Object.values(report.resources).every(n=>n===0),report.resources);
} catch(error) {
  report.problems.push(String(error.message).split('\n')[0].replace(/(?:https?|data):\S+/g,'[resource]'));
} finally {
  await session?.close();
  await server.close();
  report.ok=report.problems.length===0;
  await writeFile(join(folder,'report.json'),JSON.stringify(report,null,2));
  console.log('Input checks:',report.checks.length,report.ok?'OK':report.problems.join(' / '));
  if (!report.ok) process.exitCode=1;
}
