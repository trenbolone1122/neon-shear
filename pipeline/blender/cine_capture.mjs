/** Native frame-stepped 1080p60 recording. Run only on the authorized
 * capture worker under private_gate.sh. Source tapes are validated by
 * cine_list.mjs. A proofs run is NOT footage and has no encoder.
 *
 *   node pipeline/blender/cine_capture.mjs trial speed
 *   node pipeline/blender/cine_capture.mjs placements blocking proofs
 *   node pipeline/blender/cine_capture.mjs contact all proofs
 *   node pipeline/blender/cine_capture.mjs print all
 */
import {mkdir,open,readFile,writeFile} from 'node:fs/promises';
import {join,resolve} from 'node:path';
import {performance} from 'node:perf_hooks';
import {createHash} from 'node:crypto';
import {openBooth} from './cine_booth.mjs';
import {startServer} from '../../refs/kiln/cli/lib/serve.mjs';
import {armRecorder} from './graph_recorder.mjs';
import {inputPort} from './district_input.mjs';
import {createPress,picture,fps,clean} from './cine_press.mjs';
import {signPainter} from './cine_sign.mjs';
import {printAudio} from './cine_mix.mjs';
import {tally} from './cine_tally.mjs';
import {releaseIdentity} from './cine_origin.mjs';

const [job,scope='speed',style='full',queue='serial']=process.argv.slice(2);
if (![job,scope].every(x=>x&&/^[a-zA-Z0-9-]{1,46}$/.test(x))||
  !['full','proofs'].includes(style)||!['serial','overlap'].includes(queue)) throw new Error('Bad job, edit, queue or mode');
const proof=style==='proofs';
const root=resolve('game');
const where=resolve('out/progress/rig_animator',job);
const listFile=resolve('out/staging/rig_animator/slates',scope+'.json');
const edit=JSON.parse(await readFile(listFile,'utf8'));
if (edit.fps!==fps||edit.rate!==fps*2||edit.scope!==scope) throw new Error('Wrong film clock');
const folders=await mkdir(where,{recursive:true});
if (!folders) throw new Error('Give this take an unused name. Prior evidence stays intact.');
const fingerprint=async file=>createHash('sha256').update(await readFile(file)).digest('hex');
const report={job,scope,full:!proof,ok:false,stopped:'pending',started:Date.now(),frames:edit.frames,
  ...picture,fps,rate:edit.rate,sourceTicks:edit.sourceTicks,videoTicks:edit.ticks,
  inputs:{page:await fingerprint(join(root,'dist/index.html')),
    chunks:await fingerprint(join(root,'dist/chunks.json')),slate:await fingerprint(listFile)},
  takes:[],warnings:[],problems:[],issues:{},proofs:[],framesTaken:0};
if(scope==='all') {
  const release=report.release=await releaseIdentity();
  if(release.slate!==report.inputs.slate||release.page!==report.inputs.page||
     release.index!==report.inputs.chunks)throw Error('Capture is not the sealed edit and game');
}
const sessionStart=performance.now();
const elapsed=()=>Math.round(performance.now()-sessionStart);
const save=async()=>writeFile(join(where,'record.json'),JSON.stringify(report,null,2)+'\n');
const warn=reason=>{report.warnings.push(reason);console.log('Review:',reason);};
const issue=reason=>{report.problems.push(reason);console.log('Failure:',reason);};
const expect=(ok,reason)=>{if(!ok)throw new Error(reason);};
let game,port,press;
const journal=[];
const server=await startServer({dir:join(root,'dist')});
const fmt=(x,n=4)=>String(x).padStart(n,'0');

/** Store only the state needed to line up the edit and detect stale
 * input. The browser's full roster and all resident prop bits never
 * leave the page per frame. Independent input and campaign suites test
 * unedited play without the station calls used in film production. */
function installReader() {
  const k=window.__kiln;
  let seen=null;
  const select=(m,keys)=>keys.map(key=>m[key]??0);
  const fields=['enemy:alert','enemy:windup','enemy:fire','enemy:nearMiss','enemy:impact',
    'enemy:hit','enemy:land','enemy:strike','player:deflect','enemy:cut','enemy:killed',
    'world:break','world:gate','encounter:start','encounter:clear'];
  let cursor=0;
  window.__resetMeter=()=>{
    const s=k.state().modules;
    seen={effects:{...s.vfx.calls},bus:{...s.vfx.hooks},counts:{...s.player.audio.counts},
      surface:{...s.vfx.discharge?.materials},launched:s.vfx.launched,
      kills:s.enemies.kills,returns:s.player.returns};
    cursor=0;
    return {step:k.state().step,age:s.player.time,cp:s.player.checkpoint,
      scripted:s.input.scripted,mode:s.input.mode,hud:s.ui.visible,screen:s.ui.screen,
      position:s.player.position,yaw:s.player.yaw,pitch:s.player.pitch};
  };
  window.__expose=async(settings)=>{
    const {draw,camera,credit,sparse}=settings;
    if (camera&&!await k.call(camera[0],...camera.slice(1))) throw new Error('Unregistered lens');
    let state;
    if (draw&&credit===null) {
      state=await k.advance(1000/120);
      await window.__readFilm();
    } else await k.stepOnly(1);
    await window.__mixClock.advance();
    cursor++;
    if (draw&&credit!==null) window.__writeSign(credit[0],credit[1]);
    if (sparse) return undefined;
    state??=k.state();
    const m=state.modules;
    const {player:p,enemies:e,ui,vfx:v,world:w,input}=m;
    const cues=[],events=[],fx=[],surface=[];
    const count=(table,prior,keys,out)=>{
      for (const name of keys) {
        const n=table[name]??0,old=prior[name]??0;
        if (n>old) out.push([name,n-old]);
        prior[name]=n;
      }
    };
    const a=p.audio,body=p.movement;
    count(a.counts,seen.counts,Object.keys(a.counts),cues);
    count(v.hooks,seen.bus,fields,events);
    count(v.calls,seen.effects,Object.keys(v.calls),fx);
    const emitted=v.discharge;
    const surfaces=emitted?.materials??{};
    count(surfaces,seen.surface,Object.keys(surfaces),surface);
    const discharge=surface.length||events.some(e=>e[0]==='enemy:strike')?
      {pads:emitted?.contacts??[],fragments:v.launched-seen.launched,
        pools:emitted?.pools,pits:emitted?.pits,slams:emitted?.slams}:null;
    seen.launched=v.launched;
    const kills=e.kills>seen.kills?e.kills-seen.kills:0;
    const returned=p.returns>seen.returns?p.returns-seen.returns:0;
    const lastCut=(kills||events.some(q=>q[0]==='enemy:cut'))?e.lastCut:null;
    seen.kills=e.kills;seen.returns=p.returns;
    const spot=v.petals?.live??0;
    const observed=w.gates?.find(g=>g.encounter===e.lastCleared);
    return {step:state.step,at:cursor,seconds:p.time,motion:p.motion.clip,mode:p.state,
      state:ui.screen,script:input.scripted,errors:state.errors,alive:p.alive,
      fall:p.deaths,eye:[p.eye.x,p.eye.y,p.eye.z],yaw:p.yaw,pitch:p.pitch,
      area:ui.route.section,hud:ui.visible,hit:ui.confirm,notice:ui.feedback,
      counts:[e.kills,p.returns,p.guards,e.contacts,e.armourBroken,e.cleared,e.lastCleared],
      fx,cues,events,kills,returned,lastCut,petals:spot,gate:observed?.state,
      surface,discharge,pending:a.mix.falls?.pending??0,dropped:v.dropped,
      wave:ui.wave?.visible?[ui.wave.actor??-1,!!ui.wave.intercept]:null,
      crossing:[body.kicks,body.wall.entries,body.surf.entries,body.dash.count,body.hook.count],
      mix:select(a.mix,['discharges','nearMisses','impacts','strikes','armPasses','locks','lifts','exits']),
      graph:[a.voices,a.voiced,a.score.stems,a.pendingDecode],active:e.encounter};
  };
}

function lens(shot,i) {
  if (!shot.camera) return null;
  const {call,start,end}=shot.camera;
  const f=Math.min(1,Math.max(0,i/Math.max(1,shot.length-2)));
  return [call,...start.map((x,j)=>x+(end[j]-x)*f)];
}
function witness(shot) {
  const frames=shot.frames;
  const chosen=new Set([1,frames]);
  const add=t=>chosen.add(Math.min(frames,Math.max(1,Math.round(t))));
  for (const f of [.138,.33,.5,.673,.854]) add(frames*f);
  if (shot.length>=480) for (let i=22;i<frames;i+=29) add(i);
  if (shot.title) return new Set([1]);
  for (const e of shot.expect?.events??[]) {
    const pos=Math.ceil((e.tick-shot.head)/2);
    add(pos-1);add(pos+2);
  }
  const kick=shot.expect?.kick;
  if (kick>0) add((kick-shot.head)/2);
  return chosen;
}

function observe(log,frame,shot,visible) {
  const {at,seconds,step,state,errors,script,alive,fall,eye,yaw,pitch,hud,motion,mode,
    area,events,cues,fx,kills,returned,lastCut,counts,crossing,mix,graph,hit,notice,gate,petals,
    pending,dropped,surface,discharge,wave}=frame;
  const time=at-shot.head;
  const mark=shot.start+time;
  const advanced=state==='title'?0:at;
  if (step-log.start.step!==advanced||Math.abs((seconds-log.start.age)*120-advanced)>.041)
    throw new Error(shot.tag+' cadence error at '+at+' (simulation '+(step-log.start.step)+')');
  if (errors||script||state!==(shot.title?'title':'run'))
    throw new Error(shot.tag+' screen, input or engine fault at '+at);
  if (!alive||fall) throw new Error(shot.tag+' lost the route at '+at);
  if (shot.hud&&!hud) throw new Error(shot.tag+' missing visor at '+at);
  if (graph[3]!==0) throw new Error('Hidden decoder work at '+at);
  if (events.length||cues.length||fx.length||kills||returned) {
    journal.push({shot:shot.tag,at,mark:visible?mark:null,events,cues,fx,kills,returned,lastCut,
      status:[...counts],hud:[hit,notice],gate,surface,discharge,pending});
  }
  log.tail={at,seconds,step,motion,mode,eye,yaw,pitch,area,counts,crossing,mix,graph,gate,pending,dropped};
  if (!visible) return;
  const latest=log.waveChanges.at(-1)?.wave??null;
  if (wave?.[0]!==latest?.[0]||wave?.[1]!==latest?.[1]) log.waveChanges.push({time,wave,pending});
  if (!log.sections.includes(area)) log.sections.push(area);
  log.maxPetals=Math.max(log.maxPetals,petals);
  log.voices=Math.max(log.voices,graph[0]);
  log.stems=Math.max(log.stems,graph[2]);
  const motionRow=log.motions[motion]??={first:time,last:time,reports:0};
  motionRow.last=time;
  motionRow.reports++;
  if (kills) log.kills.push([time,kills,counts[0],lastCut]);
  if (returned) log.returns.push(time);
  for (const [name,n] of events) log.events[name]=(log.events[name]??0)+n;
  for (const [name,n] of fx) log.fx[name]=(log.fx[name]??0)+n;
  for (const [name,n] of cues) log.cues[name]=(log.cues[name]??0)+n;
  if (shot.hud&&hit) log.confirm[hit]??=time;
  if (shot.hud&&notice) log.notices[notice]??=time;
}

function verify(log,shot) {
  for (const name of shot.expect?.motion??[]) if (!log.motions[name]) issue(shot.tag+' lacks '+name);
  const check=shot.expect;
  if (check?.end) {
    const drift=Math.hypot(...log.tail.eye.map((v,j)=>v-check.end.eye[j]));
    log.drift=drift;
    if (drift>.025) issue(shot.tag+' end drift '+drift.toFixed(3)+' m');
    if (check.kick>0&&log.tail.crossing[0]<1) issue(shot.tag+' lost wall kick');
  }
  if (check?.clear!==undefined&&log.tail.counts[6]!==check.clear) issue(shot.tag+' missed clear');
  if (check?.defenders?.length!==undefined&&check.defenders.length!==log.kills.reduce((n,c)=>n+c[1],0))
    issue(shot.tag+' defeat count mismatch');
  if (check?.events) {
    const expected=check.events;
    const events=journal.filter(row=>row.shot===shot.tag&&row.mark!==null);
    for (const cue of expected) {
      const name=cue.name;
      const seen=events.find(e=>e.at===cue.tick&&e.events.some(a=>a[0]===name));
      if (!seen) {
        log.unmatched.push([cue.tick,name]);
        continue;
      }
      log.aligned++;
    }
    if (log.unmatched.length) warn(shot.tag+' verify event hooks '+JSON.stringify(log.unmatched));
  }
}

async function pullPCM(mix,page) {
  const destination=join(where,'source.s16');
  const output=await open(destination,'wx');
  try {
    for (let p=0;p<mix.bytes;) {
      const b=Buffer.from(await page.evaluate(p=>window.__mixBytes(p,786432),p),'base64');
      if (!b.length) throw new Error('Missing PCM at '+p);
      await output.writeFile(b);
      p+=b.length;
    }
  } finally {await output.close();}
}

async function present(shot,page,api) {
  const started=performance.now();
  const log={tag:shot.tag,clock:shot.start,source:shot.source,length:shot.length,head:shot.head,
    frames:shot.frames,hud:!!shot.hud,origin:shot.origin,where:shot.stage??shot.cp,
    sections:[],maxPetals:0,stems:0,voices:0,motions:{},events:{},fx:{},cues:{},kills:[],returns:[],
    confirm:{},notices:{},waveChanges:[],aligned:0,unmatched:[],startFrame:press.frame,controls:shot.tape.length};
  report.takes.push(log);
  if (shot.entry) await port.enter(true);
  if (shot.reset) {
    await port.send({keys:[],dx:0,dy:0});
    expect(await api.call('ui.restart'),'Restart denied at '+shot.tag);
  }
  if (!shot.title) {
    const visor=await api.call('ui.hud',[!!shot.hud]);
    expect(visor===!!shot.hud,'HUD change rejected at '+shot.tag);
    if (shot.cp!==undefined) expect(await api.call('world.teleport',[shot.cp]),'Unregistered checkpoint');
    if (shot.stage) expect(await api.call('player.place',shot.stage),'Bad stage');
    if (shot.park!==undefined) {
      // The player remains upright on a real platform during an
      // environment pan. Do not play the respawn/rebuild effect twelve
      // times, and never put the avatar at the moving lens in midair.
      const cp=(await api.call('world.stations'))[shot.park];
      expect(!!cp&&cp.id===shot.park,'Bad observer mark');
      const mark=cp.position;
      const stand=[mark.x,mark.y,mark.z,cp.yaw,0];
      expect(await api.call('player.place',stand),'Bad observation platform');
      log.park={id:cp.id,stand};
    }
  }
  if (shot.camera) {
    await api.view(null);
    const [name,...args]=lens(shot,0);
    expect(await api.call(name,args),'Bad lens');
  }
  log.start=await page.evaluate(()=>window.__resetMeter());
  const print=witness(shot);
  const length=shot.head+shot.length;
  const since=Date.now();
  console.log('Roll',shot.tag,'at',shot.start/2,'head',shot.head,'frames',shot.frames);
  let row=0,due=0;
  for (let tick=0;tick<length;tick++) {
    if (tick===due) {
      const [count,dx,dy,...keys]=shot.tape[row++];
      if (!shot.title) await port.send({keys,dx,dy});
      due+=count;
    }
    const second=(tick&1)===1;
    const on=tick>=shot.head;
    const index=Math.floor((tick-shot.head)/2);
    const marked=on&&second&&print.has(index+1);
    const send=on&&second&&(!proof||marked);
    // Preroll is simulated and mixed, not photographed. In a sampled
    // proof the picture still gets redraws between transfer markers.
    const draw=send||second&&!shot.credit&&((!on&&tick%18===17)||(on&&proof&&index%12===0));
    const frame=await page.evaluate(settings=>window.__expose(settings),{
      draw,camera:second?lens(shot,tick-shot.head-1):null,
      credit:shot.credit?[index,shot.frames]:null,sparse:!second&&!shot.expect?.events,
    });
    if (!frame) continue;
    observe(log,frame,shot,on);
    if (!second) continue;
    if (send) {
      const dom=!!(shot.title||shot.hud);
      const name=marked?fmt(shot.start/2+index,5)+'-'+shot.tag:null;
      await press.take({dom,credit:!!shot.credit,tag:shot.tag,name});
      if (name) report.proofs.push({name,tag:shot.tag,tick:tick+1,motion:frame.motion,area:frame.area,
        index:shot.start/2+index,dom,at:frame.seconds,petals:frame.petals,notice:frame.notice});
    }
    if (on&&index%120===119) console.log(shot.tag,index+1,'of',shot.frames,Date.now()-since,'ms');
  }
  expect(due===length&&row===shot.tape.length,'Edit ended off tape');
  // Every cut is an encoder fence, even for a short proof section.
  await press.collect();
  log.emitted=press.frame-log.startFrame;
  if (!proof) expect(log.emitted===shot.frames,'Missing final pictures at '+shot.tag);
  log.elapsedMs=Math.round(performance.now()-started);
  verify(log,shot);
  report.framesTaken=press.frame;
  report.scan=press.state();
  console.log('Cut',shot.tag,log.elapsedMs,'ms','HUD',log.hud,'hits',log.kills.length,'returns',log.returns.length);
  await save();
  await writeFile(join(where,'events.json'),JSON.stringify(journal));
}

try {
  report.stopped='booting';
  await save();
  game=await openBooth({url:server.url+'?seed=sluice&quality=ultra&scale=1&streaming=resident',
    root,...picture,timeout:270000,pageDigest:report.inputs.page});
  expect(game.ok,'Game phase '+game.phase);
  const {page,api}=game;
  await page.evaluate(()=>window.__kiln.stepOnly(0));
  await page.evaluate(async()=>{await document.fonts.ready;});
  report.booth={start:await game.examine()};
  expect(report.booth.start.isolated,'Recording booth was not isolated before the first exposure');
  const opened=await api.state();
  report.boot={elapsed:game.bootMs,engine:game.info.version,render:opened.render,
    quality:opened.modules.ui.graphics,screen:opened.modules.ui.screen,step:opened.step};
  expect(opened.modules.ui.screen==='title'&&opened.paused,'Expected ordinary paused title');
  expect(opened.render.backend==='webgpu','Only WebGPU negatives accepted');
  expect(!opened.render.adaptive,'Adaptive scale during capture');
  if (opened.modules.ui.graphics) expect(opened.modules.ui.graphics.tier==='ultra','Not Ultra');
  console.log('Ready after',game.bootMs,'ms');
  report.stopped='calibrating';
  await save();
  port=await inputPort(page,picture);
  await page.evaluate(armRecorder,edit.sourceTicks);
  await page.keyboard.press('Control');
  const a=(await api.state()).modules.player.audio;
  report.unlock={state:a.state,sounds:a.sounds,muted:a.muted,hz:a.sampleRate};
  expect(a.state==='running'&&!a.muted&&a.sampleRate===61440,'Native sound could not start');
  press=await createPress(page,where,server.url,edit.frames,16,proof,queue==='overlap',game.setEncoder);
  report.calibration=press.calibration;
  console.log('Transport',JSON.stringify(press.calibration.transport),'changed',press.calibration.changed);
  await page.evaluate(installReader);
  await page.evaluate(signPainter);
  report.stopped='recording';
  await save();
  const first=elapsed();
  for (const shot of edit.shots) await present(shot,page,api);
  report.pictureMs=elapsed()-first;
  const mix=report.mix=await page.evaluate(()=>window.__mixClock.finish());
  report.density=press.state();
  expect(!report.density.outstanding&&report.density.frames===report.density.acknowledged,
    'Unacknowledged frame after the final fence');
  await writeFile(join(where,'exposure.json'),JSON.stringify(press.density));
  const note=await press.close();
  if (note) report.encoder=note;
  const delivery=tally(edit,journal,report.takes);
  await writeFile(join(where,'delivery.json'),JSON.stringify(delivery,null,2)+'\n');
  const {stages,...totals}=delivery;
  report.contacts={...totals,takes:stages.length};
  if (!delivery.ok) warn('Inspect delivery.json: '+delivery.issues.length+' event mismatches');
  if (!mix.native||mix.delayed||mix.rms<.002||mix.side<.00001||mix.steps!==edit.sourceTicks)
    issue('PCM did not pass');
  await port.release();
  const input=report.controls=await port.counts();
  if (input.untrusted||!input.look||!input.keyDown) issue('Unexpected input path');
  report.stopped='sound';
  if (!proof) {
    await pullPCM(mix,page);
    report.print=await printAudio(where,edit,mix);
  }
  report.booth.end=await game.examine();
  expect(report.booth.end.isolated&&report.booth.end.traffic.encoder===report.density.clock.raw.frames,
    'Unexpected activity or transfer count in recording session');
  report.stopped='complete';
} catch (error) {
  issue(clean(error?.message??error));
} finally {
  if (press) {
    report.scan=press.state();
    await press.close().catch(e=>issue(clean(e.message)));
  }
  if (game) {
    report.issues={page:game.pageErrors.map(clean),console:game.consoleErrors.map(clean),
      requests:game.failedRequests.map(clean),engine:(await game.api.errors().catch(()=>[])).map(clean)};
    if (Object.values(report.issues).some(rows=>rows.length)) issue('Browser errors');
    await game.close();
  }
  await server.close();
  report.elapsedMs=elapsed();
  report.ok=!report.problems.length;
  await save();
  if (!report.ok) process.exitCode=1;
  console.log('Finish',report.stopped,report.framesTaken,'pictures in',report.elapsedMs,'ms; ok',report.ok);
}
