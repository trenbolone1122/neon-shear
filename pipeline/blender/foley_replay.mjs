/** Record 1080p player POV footage AND a clock-matched native game mix.
 * Run from the workspace root with an ordinary production game/dist.
 * node pipeline/blender/foley_replay.mjs <job> <takes.json> [K41-observe,...] [verify]
 * 'verify' skips all but the event keyframes; its output is not a movie.
 * 'sound' keeps the original stage and graph clocks, and writes a
 * separate 120 Hz event journal for verified replacement audio. */
import {mkdir,open,readFile,writeFile} from 'node:fs/promises';
import {resolve,join} from 'node:path';
import {spawnSync} from 'node:child_process';
import {openGame} from '../../refs/kiln/cli/lib/shots.mjs';
import {startServer} from '../../refs/kiln/cli/lib/serve.mjs';
import {armRecorder} from './graph_recorder.mjs';

const [job,path,include='all',mode='all']=process.argv.slice(2);
if (!/^[a-zA-Z0-9-]{1,64}$/.test(job)||!path) throw new Error('Expected job name, then path to JSON takes');
const soundOnly=mode==='sound';
const verify=mode==='verify'||soundOnly;
const direct=mode==='direct';
const root=resolve('game');
const folder=resolve('out/progress/rig_animator',job);
await mkdir(folder,{recursive:true});
const selected=new Set(include.split(','));
const takes=JSON.parse(await readFile(path,'utf8')).filter(t=>include==='all'||selected.has(t.code));
if (!takes.length||takes.some(t=>!Number.isInteger(t.span)||!/^[a-zA-Z0-9-]+$/.test(t.code)))
  throw new Error('Empty list or bad take');
const cut=t=>Math.ceil(t.span/4)*4;
const ticks=takes.reduce((n,t)=>n+cut(t),0);
const fps=30,width=1920,height=1080,quality='high';
const clean=x=>String(x).split('\n')[0].replace(/(?:https?|data|blob):\S+/g,'[resource]')
  .replace(/(?:bearer|password|secret|api[-_ ]?key|token)\s*[:=]?\s*\S+/gi,'[redacted]')
  .replace(/[a-z0-9/_+=.-]{32,}/gi,'[opaque]').slice(0,295);
const report={ok:false,width,height,quality,fps,ticks,verify,soundOnly,takes:[],issues:[],started:Date.now()};
const journal=[];
const save=async()=>writeFile(join(folder,'record.json'),JSON.stringify(report,null,2));
const issue=message=>{console.log('CHECK',message);report.issues.push(message);};
const server=await startServer({dir:join(root,'dist')});
/** Kiln's in-task copy can feed an ordinary canvas as well as encode
 * PNG. Compare every RGBA byte on the first frame before we commit to
 * the lower-latency copy. The mirror stays at the original canvas's DOM
 * position behind the actual HUD. No compositing approximations.
 * Chromium's ordinary screenshot path records both layers. */
async function primeMirror(page) {
  return page.evaluate(()=>{
    const k=window.__kiln,game=document.querySelector('canvas#game');
    if (!game||game.width!==innerWidth||game.height!==innerHeight) return {active:false,reason:'size'};
    const rect=game.getBoundingClientRect(),css=getComputedStyle(game);
    const copy=document.createElement('canvas');
    copy.width=game.width;copy.height=game.height;
    copy.setAttribute('aria-hidden','true');
    copy.dataset.kilnCapture='direct';
    Object.assign(copy.style,{position:'fixed',pointerEvents:'none',margin:'0',padding:'0',border:'0',
      maxWidth:'none',maxHeight:'none',display:'none',width:rect.width+'px',height:rect.height+'px',
      left:rect.left+'px',top:rect.top+'px',zIndex:css.zIndex,visibility:css.visibility,
      opacity:css.opacity,imageRendering:css.imageRendering});
    game.after(copy);
    k.grab2d=copy;
    window.__verifyMirror=async()=>{
      const result={active:false,pixels:copy.width*copy.height,diff:0,hud:false,energy:0};
      try {
        const check=new Image();
        check.src=k.lastFrame;
        await check.decode();
        const ref=document.createElement('canvas');
        ref.width=copy.width;ref.height=copy.height;
        const canvas=ref.getContext('2d');
        canvas.drawImage(check,0,0);
        const reference=canvas.getImageData(0,0,ref.width,ref.height).data;
        const current=copy.getContext('2d').getImageData(0,0,copy.width,copy.height).data;
        for (let i=0;i<current.length;i++) {
          if (reference[i]!==current[i]) result.diff++;
          if ((i&3)!==3) result.energy+=current[i];
        }
        const hud=document.getElementById('visor');
        const timer=document.getElementById('clock');
        copy.style.display='block';
        const above=Number.parseFloat(getComputedStyle(hud).zIndex)||0;
        const below=Number.parseFloat(css.zIndex)||0;
        result.hud=!hud.hidden&&timer.getBoundingClientRect().width>1&&above>=below&&
          !!(copy.compareDocumentPosition(hud)&Node.DOCUMENT_POSITION_FOLLOWING);
        if (result.diff===0&&result.energy>result.pixels*3&&result.hud) {
          k.grab=false;
          k.presentReadback=()=>{};
          result.active=true;
        }
      } finally {
        if (!result.active) {
          k.grab2d=null;
          copy.remove();
        }
      }
      return result;
    };
    return {active:false,pending:true};
  });
}
let game;
try {
  game=await openGame({url:server.url+'?manual&seed=sluice&quality=high&scale=1',
    root,width,height,timeout:240000,gpu:'vulkan'});
  if (!game.ok) throw new Error('Game phase: '+game.phase);
  const {page,api}=game;
  report.boot=game.bootMs;
  report.engine=game.info.version;
  const opened=await api.state();
  report.render=opened.render;
  if (opened.render.backend!=='webgpu') throw new Error('Not on native WebGPU');
  console.log('Ready in',game.bootMs,'ms');
  await page.evaluate(armRecorder,ticks);
  await page.keyboard.press('Control');
  const sound=await page.evaluate(()=>window.__kiln.state().modules.player.audio);
  report.unlocked={state:sound.state,bank:sound.sounds,muted:sound.muted,rate:sound.sampleRate};
  if (sound.state!=='running'||sound.muted||sound.sampleRate!==61440) throw new Error('No mix unlocked');
  if (!soundOnly) await api.enableReadback();
  if (direct) report.mirror=await primeMirror(page);
  let offset=0;
  for (const take of takes) {
    const current=join(folder,take.code);
    const log={code:take.code,stage:take.stage,inputs:take.inputs,id:take.id,encounter:take.encounter,
      expected:take.history,span:cut(take),offset,frames:[],screens:[],actual:[],start:Date.now()};
    report.takes.push(log);
    await mkdir(current,{recursive:true});
    // A normal restart resets the HUD, director, weather, smoke, player,
    // gates, clock and cues together. Do not inject attacks or verdicts.
    await api.call('ui.restart');
    await api.call('ui.hud',[true]);
    if (!await api.call('player.place',take.stage)) throw new Error('Seat rejected');
    const opening=(await api.state()).modules;
    const base=opening.player.audio.counts;
    const changes=[];
    if (soundOnly) {
      // These are observed game stats after the real update. Do not
      // replace a game event handler or synthesize a cue in the observer.
      await page.evaluate(()=>{
        const m=window.__kiln.state().modules;
        let prior=m.player.audio.counts,contracts=m.vfx.hooks,slots=0;
        window.__audioEvents=state=>{
          const {player:p,vfx}=state.modules;
          const next=p.audio.counts,bus=vfx.hooks;
          const events=[];
          slots++;
          for (const name of Object.keys(next)) {
            const delta=next[name]-(prior[name]??0);
            if (delta>0) events.push([slots,'cue',name,delta]);
          }
          for (const name of Object.keys(bus)) {
            const delta=bus[name]-(contracts[name]??0);
            if (delta>0) events.push([slots,'event',name,delta]);
          }
          prior=next;contracts=bus;
          return events;
        };
      });
    }
    log.base={ring:base['warning/guard']??0,ground:base['warning/wave']??0};
    await api.play(take.inputs.map(e=>({...e,at:e.at/120})));
    const important=new Set([4,cut(take)]);
    for (const event of take.history) {
      if (event[2]===take.id||event[1]==='player:death') important.add(Math.ceil(event[0]/4)*4);
    }
    console.log('Start',take.code,cut(take),'ticks');
    let previous;
    for (let upto=4;upto<=log.span;upto+=4) {
      const draw=!verify||important.has(upto);
      const frame=await page.evaluate(async ({render,listen})=>{
        const k=window.__kiln;
        const changes=[];
        let s;
        for (let i=0;i<4;i++) {
          if (i===3&&render) s=await k.advance(1000/120);
          else await k.stepOnly(1);
          if (listen) changes.push(...window.__audioEvents(s??k.state()));
          await window.__mixClock.advance();
        }
        let mirror;
        if (render&&window.__verifyMirror) {
          mirror=await window.__verifyMirror();
          delete window.__verifyMirror;
        }
        if (render&&!listen) await k.presentReadback();
        s??=k.state();
        const {player:p,ui,enemies:e,vfx}=s.modules;
        const a=p.audio;
        const r=a.mix;
        const wave=ui.wave;
        return {mirror,changes,step:s.step,time:p.time,errors:s.errors,alive:p.alive,returns:p.returns,
          deaths:p.deaths,respawns:p.respawns,kills:ui.killed,windups:e.windups,
          moving:p.motion.clip,hud:ui.visible,warning:ui.warning,arrow:ui.threat,
          injury:ui.combat.hit.visible,source:ui.combat.hit.from,
          wave:wave?.visible,arms:wave?.intercept,confirm:ui.confirm,
          shots:r.discharges,passes:r.nearMisses,hits:r.incoming,contact:r.strikes,
          ring:a.counts['warning/guard'],ground:a.counts['warning/wave'],sight:r.sight,
          wind:r.windup,active:e.encounter,voices:a.voices,voiced:a.voiced,
          signals:vfx?.hooks,mode:p.state,screen:ui.screen};
      },{render:draw,listen:soundOnly});
      if (soundOnly) changes.push(...frame.changes);
      delete frame.changes;
      if (frame.mirror) {
        report.mirror=frame.mirror;
        console.log('Mirror',JSON.stringify(frame.mirror));
      }
      frame.ring-=log.base.ring;
      frame.ground-=log.base.ground;
      if (frame.errors||frame.screen!=='run'||!frame.hud||
          Math.abs(frame.time*120-upto)>.03) throw new Error('Drift/screen error at '+upto);
      for (const key of ['returns','deaths','respawns','kills','shots','passes','hits','contact','ring','ground']) {
        const prior=previous?.[key]??0;
        if (frame[key]>prior) log.actual.push([upto,key,frame[key]]);
      }
      if (draw&&!soundOnly) {
        const file=String(upto/4-1).padStart(4,'0')+'.jpg';
        await page.screenshot({path:join(current,file),type:'jpeg',quality:98,timeout:30000});
        log.screens.push([upto,file]);
      }
      if (upto%60===0) console.log(take.code,'at',upto,'of',log.span,'after',Date.now()-log.start,'ms');
      previous=frame;
      log.frames.push(frame);
    }
    const state=(await api.state()).modules;
    log.final={audio:state.player.audio,ui:state.ui.combat,player:state.player.life,
      guard:state.player.guards,returns:state.player.returns,enemy:state.enemies.units.find(u=>u.id===take.id),
      calls:state.vfx?.calls};
    log.elapsed=Date.now()-log.start;
    if (soundOnly) {
      const timeline={code:take.code,id:take.id,offset,span:log.span,hz:120,changes};
      journal.push(timeline);
      await writeFile(join(folder,'events.json'),JSON.stringify(journal,null,2));
      if (take.code.startsWith('K11-')) {
        const heel=changes.find(c=>c[1]==='event'&&c[2]==='enemy:land');
        if (!heel||!['impact','sole/metal'].every(cue=>changes.some(c=>
          c[0]===heel[0]&&c[1]==='cue'&&c[2]===cue))) issue(take.code+' missing heel pair');
      }
      if (take.code.startsWith('K77-')) {
        const crest=changes.find(c=>c[1]==='cue'&&c[2]==='whoosh'&&changes.some(t=>
          t[0]===c[0]&&t[1]==='cue'&&t[2]==='warning/guard'));
        if (!crest||!state.player.audio.mix.armPasses) issue(take.code+' missing arm approach');
      }
    }
    const actual=log.actual.map(e=>e[1]);
    if (take.pass==='hit'&&(!actual.includes('deaths')||!actual.includes('hits')||
        !log.frames.some(f=>f.injury&&f.source===take.id))) issue(take.code+' no expected hit');
    if (take.pass==='parry'&&(!actual.includes('returns')||!log.frames.some(f=>f.confirm==='return')))
      issue(take.code+' no expected parry');
    if (take.history.some(e=>e[1]==='enemy:nearMiss'&&e[2]===take.id)&&!actual.includes('passes'))
      issue(take.code+' no expected pass');
    if (!log.frames.some(f=>f.ground>0||f.ring>0)) issue(take.code+' no warning cue');
    console.log('End',log.code,log.elapsed,'ms',JSON.stringify(log.actual));
    offset+=log.span;
    await save();
  }
  const mix=report.mix=await page.evaluate(()=>window.__mixClock.finish());
  if (!mix.native||mix.delayed||mix.rms<.002||mix.side<.00001) issue('Unexpected PCM properties');
  const pcm=join(folder,'engine.s16');
  const file=await open(pcm,'w');
  try {
    for (let position=0;position<mix.bytes;) {
      const bytes=Buffer.from(await page.evaluate(pos=>window.__mixBytes(pos,786432),position),'base64');
      if (!bytes.length) throw new Error('Short PCM at '+position);
      await file.writeFile(bytes);
      position+=bytes.length;
    }
  } finally {await file.close();}
  if (!verify) {
    for (const log of report.takes) {
      const from=log.offset*mix.stride,end=from+log.span*mix.stride;
      const target=join(folder,log.code+'.mp4');
      const ret=spawnSync('ffmpeg',['-hide_banner','-loglevel','error','-y','-framerate',String(fps),
        '-i',join(folder,log.code,'%04d.jpg'),'-f','s16le','-ar',String(mix.hz),'-ac','2','-i',pcm,
        '-map','0:v','-map','1:a','-af','atrim=start_sample='+from+':end_sample='+end+
          ',asetpts=PTS-STARTPTS,aresample=48000',
        '-c:v','libx264','-threads','8','-crf','15','-preset','fast','-pix_fmt','yuv420p',
        '-c:a','aac','-b:a','256k','-movflags','+faststart',target],{encoding:'utf8'});
      if (ret.status) issue(log.code+' ffmpeg: '+clean(ret.stderr));
    }
  }
  console.log('Engine PCM',mix.hz,mix.rms.toFixed(5),'RMS',mix.maxError.toPrecision(2),'samples max error');
} catch (e) {
  issue(clean(e?.message??e));
} finally {
  if (game) {
    report.browser={page:game.pageErrors.map(clean),console:game.consoleErrors.map(clean),
      request:game.failedRequests.map(clean),engine:(await game.api.errors().catch(()=>[])).map(clean)};
    if (Object.values(report.browser).some(list=>list.length)) issue('Browser, engine or request errors');
    await game.close();
  }
  await server.close();
  report.elapsed=Date.now()-report.started;
  report.ok=!report.issues.length;
  await save();
  if (!report.ok) process.exitCode=1;
  console.log('Recorded in',report.elapsed,'ms');
}
