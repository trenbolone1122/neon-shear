/**
 * Single implementation of the native camera plan, hold, draw and
 * lossless readback. It writes nothing. Live receipts and comparisons
 * belong exclusively to cine_eyes; the historical equipment rehearsal
 * has no release identity, no negative and no ability to issue either.
 */
import {createHash} from 'node:crypto';
import {readFile} from 'node:fs/promises';
import sharp from 'sharp';
import {checkExpect} from '../../refs/kiln/cli/lib/shots.mjs';
import {checkLedger} from './cine_origin.mjs';
import {commandProof} from './district_browser.mjs';
import {picture} from './cine_press.mjs';

const sha=data=>createHash('sha256').update(data).digest('hex');
const json=async path=>JSON.parse(await readFile(path,'utf8'));
const must=(test,why)=>{if(!test)throw Error(why);};
const {width,height}=picture;
const pixels=width*height;
export const query='?manual&autostart&mute&nohud&seed=sluice&quality=ultra&scale=1&streaming=resident';
const cameras=[
  ['start','00-ready'],['fight','11-customs'],['court','33-lift-court'],
  ['surf','10-bank'],['plaza','20-customs-square'],['crowd','12-crowd'],['study','01-study'],
];
sharp.concurrency(1);
sharp.cache(false);

export async function plan(recipeDigest) {
  const file='out/staging/rig_animator/release/recipe.json';
  const ledger=await json(file);
  const rows=checkLedger(ledger,'recipe');
  must(ledger.digest===recipeDigest,'Unsealed shot list');
  const controls={};
  const data=await Promise.all(['perf-lock','perf-world','world-districts'].map(async name=>{
    const key='game/shots/'+name+'.json';
    const bytes=await readFile(key);
    const tag=sha(bytes);
    must(rows.get(key)?.sha256===tag,'Changed input: '+name);
    controls[name]=tag;
    const item=JSON.parse(bytes.toString('utf8'));
    must(item.width===width&&item.height===height&&item.shots.length,'No native camera: '+name);
    return item.shots;
  }));
  const [actor,world,district]=data;
  const prepared=[];
  for(const [name,key] of cameras) {
    const shot=[...actor,...world].filter(s=>s.name===key);
    must(shot.length===1,'Fixed camera is missing or ambiguous: '+key);
    prepared.push({name,scope:'control',shot:shot[0]});
  }
  must(district.length===12,'Twelve district views expected');
  for(const [n,shot] of district.entries()) {
    const calls=shot.calls.filter(c=>c[0]==='world.aim');
    must(shot.name.startsWith('d'+String(n).padStart(2,'0')+'-')&&
      /^[a-z0-9-]+$/.test(shot.name)&&calls.length===1&&calls[0].length===9,
      'Bad approved district composition');
    // scout.cut is an inspector-only hook. In the real entry use its
    // normal view reset, the approved lens, and exactly the listed draws.
    prepared.push({name:shot.name,scope:'district',shot:{name:shot.name,
      calls,advance:shot.advance,snap:shot.snap}});
  }
  return {prepared,controls,recipe:sha(JSON.stringify({query,width,height,prepared}))};
}

export async function hold(game) {
  must(game.ok,'Boot failed');
  const platform=await commandProof(game.browser);
  must(platform.designated&&platform.angle&&!platform.software&&platform.features.includes('Vulkan'),
    'Not the assigned hardware');
  const s=await game.api.state();
  must(s.render?.backend==='webgpu'&&s.render?.quality?.tier==='ultra'&&!s.render.adaptive&&
    s.manual&&!s.paused&&!s.frame&&!s.step&&s.modules.ui.screen==='run',
    'The manual hold must start at frame and tick zero');
  const stream=await game.api.call('enemies.streaming');
  const kits=s.modules.enemies.streaming.profiles;
  const boot={ms:game.bootMs,backend:s.render.backend,step:s.step,frame:s.frame,
    manual:s.manual,tier:s.render.quality.tier,resident:stream?.progressive===false&&
      !stream.pending.length&&kits.length===6&&kits.every(row=>row.mask===15&&row.combat)};
  must(boot.resident,'Streaming unsettled at frame zero');
  return {platform,boot};
}

export async function expose(page,item) {
  const {png,summary,matches}=await page.evaluate(async scene=>{
    const k=window.__kiln;
    await k.view(null);
    if(!scene.calls?.some(([key])=>key==='ui.restart'))await k.call('ui.restart');
    for(const [name,...args] of scene.calls??[]) {
      const answer=await k.call(name,...args);
      if(answer===false)throw Error('Camera command was refused: '+name);
    }
    if(scene.input)await k.input(scene.input);
    if(scene.script)await k.play(scene.script);
    await k.advance(scene.advance??1);
    await k.snap(scene.snap??2);
    const before=k.state();
    k.lastFrame='';
    k.grab=true;
    try {await k.snap(1);}
    finally {k.grab=false;}
    const s=k.state(),p=s.modules.player,e=s.modules.enemies,w=s.modules.world;
    if(!s.manual||s.paused||s.step!==before.step||s.frame!==before.frame+1||
       s.time!==before.time||s.errors||s.render.gpuErrors||k.errors.length||
       s.modules.ui.screen!=='run'||s.modules.ui.graphics.tier!=='ultra'||
       s.render.adaptive||s.render.backend!=='webgpu'||s.render.renderScale!==1||
       s.render.pixelRatio!==1||!w.validation?.valid||w.vertexBufferIssues)
      throw Error('Graphics or clock drift in '+scene.name);
    const image=k.lastFrame;
    k.lastFrame='';
    const keys=Object.keys(scene.expect??{});
    const matches=Object.fromEntries(keys.map(key=>[key,key.split('.').reduce((q,v)=>q?.[v],s)]));
    return {png:image,matches,summary:{frame:s.frame,step:s.step,time:s.time,
      width:s.render.width,height:s.render.height,active:e.active,encounter:e.encounter,
      position:p.position,yaw:p.yaw,pitch:p.pitch,player:p.state,motion:p.motion.clip,
      arms:p.viewmodel.arms,prop:p.viewmodel.prop,bones:p.viewmodel.bones}};
  },item.shot);
  const trial={};
  for(const [key,value] of Object.entries(matches)) {
    const bits=key.split('.');
    const field=bits.pop();
    const owner=bits.reduce((q,v)=>q[v]??={},trial);
    owner[field]=value;
  }
  const mismatch=checkExpect(trial,item.shot.expect);
  must(!mismatch.length,'Optical control pose changed in '+item.name+': '+mismatch.join('; '));
  must(summary.width===width&&summary.height===height&&summary.arms===4026172&&
    summary.prop===2135656&&summary.bones===64,'Native dimensions or master topology changed');
  const prefix='data:image/png;base64,';
  must(png?.startsWith(prefix),'Missing lossless readback');
  const encoded=Buffer.from(png.slice(prefix.length),'base64');
  const raw=await decode(encoded);
  return {encoded,raw,summary,matches};
}

export async function decode(encoded) {
  const {data,info}=await sharp(encoded).ensureAlpha().raw().toBuffer({resolveWithObject:true});
  must(info.width===width&&info.height===height&&info.channels===4&&data.length===pixels*4,
    'Wrong drawing buffer size');
  // A clear image hashing identically would be a very poor control.
  // Inspect actual RGBA, including the visibility channel, without
  // writing a color transform or resampling the release.
  let nonblack=0,visible=0,minimum=255,maximum=0;
  for(let i=0;i<data.length;i+=4) {
    const top=Math.max(data[i],data[i+1],data[i+2]);
    if(data[i+3]>0)visible++;
    if(top>4)nonblack++;
    minimum=Math.min(minimum,top);maximum=Math.max(maximum,top);
  }
  must(visible>pixels*.98&&nonblack>pixels*.3&&maximum-minimum>=64,
    'Empty, occluded or low-information drawing buffer');
  return data;
}
