/**
 * Independent cross-release optical control. This is intentionally NOT
 * the live-control route, a profiler build or a test of display timing.
 * The production entry owns the drawing buffer. Its manual clock is set
 * before the first refresh, so even grain and history have a known age.
 *
 *   bash pipeline/blender/private_gate.sh eyes rc1-eyes
 *   bash pipeline/blender/private_gate.sh eyes rc2-eyes rc1-eyes
 *
 * A successful capture with changed pixels is a MEASUREMENT, never
 * permission to ship a changed picture. cine_review checks the baseline
 * and requires a producer's measured-image decision for any exception.
 */
import {createHash} from 'node:crypto';
import {mkdir,readFile,writeFile} from 'node:fs/promises';
import {join,resolve} from 'node:path';
import {isDeepStrictEqual} from 'node:util';
import sharp from 'sharp';
import {openGame} from '../../refs/kiln/cli/lib/shots.mjs';
import {startServer} from '../../refs/kiln/cli/lib/serve.mjs';
import {releaseIdentity} from './cine_origin.mjs';
import {query,plan,hold,expose,decode} from './cine_lens.mjs';
import {clean,picture} from './cine_press.mjs';

const [id,base]=process.argv.slice(2);
const valid=value=>value&&/^[a-z0-9-]{1,48}$/.test(value);
if(resolve('.')!=='/workspace/rig'||!valid(id)||base!==undefined&&(!valid(base)||id===base))
  throw Error('Use a new camera register on the private worker and an optional earlier register');
const root=resolve('game');
const proof=resolve('out/progress/rig_animator');
const output=join(proof,id);
const origin=base?join(proof,base):null;
const sha=data=>createHash('sha256').update(data).digest('hex');
const json=async path=>JSON.parse(await readFile(path,'utf8'));
const must=(test,why)=>{if(!test)throw Error(why);};
const {width,height}=picture;
const pixels=width*height;

async function difference(name,after,before) {
  const old=await readFile(join(origin,name+'.png'));
  must(sha(old)===before.file,'Stored reference was changed: '+name);
  const prior=await decode(old);
  must(sha(prior)===before.rgba,'Decoded reference changed: '+name);
  let left=width,right=-1,top=height,bottom=-1,changed=0,worst=0,sum=0,squared=0;
  const heat=Buffer.alloc(pixels*3);
  for(let i=0;i<pixels;i++) {
    let delta=0;
    for(let c=0;c<4;c++) {
      const error=Math.abs(after[4*i+c]-prior[4*i+c]);
      delta=Math.max(delta,error);
      sum+=error;squared+=error*error;
      if(c<3)heat[3*i+c]=Math.min(255,error*12);
    }
    if(!delta)continue;
    changed++;
    worst=Math.max(worst,delta);
    const x=i%width,y=Math.trunc(i/width);
    left=Math.min(left,x);right=Math.max(right,x);top=Math.min(top,y);bottom=Math.max(bottom,y);
  }
  if(changed)await sharp(heat,{raw:{width,height,channels:3}}).png()
    .toFile(join(output,name+'-delta12.png'));
  return {pixels,changed,worst,absolute:sum/(pixels*4),rms:Math.sqrt(squared/(pixels*4)),
    bounds:changed?[left,top,right,bottom]:null,previous:before.rgba};
}

const release=await releaseIdentity();
const {prepared,controls,recipe}=await plan(release.recipe);
const previous=origin?await json(join(origin,'eyes.json')):null;
if(previous)must(previous.ok&&previous.id===base&&previous.recipe===recipe&&
  isDeepStrictEqual(previous.controls,controls)&&previous.views.length===prepared.length&&
  previous.query===query,'Reference optical register does not match the fixed camera contract');
await mkdir(output);
const record={ok:false,id,base:base??null,release,reference:previous?.release??null,
  query,recipe,controls,width,height,tier:'ultra',views:[],issues:[],
  comparison:previous?{changed:0,pixels:0,views:0,exact:null}:null};
const server=await startServer({dir:join(root,'dist')});
const began=Date.now();
let game;
try {
  game=await openGame({root,url:server.url+query,width,height,timeout:270000,gpu:'vulkan'});
  const {platform,boot}=await hold(game);
  Object.assign(record,{platform,boot});
  if(previous)must(isDeepStrictEqual(platform,previous.platform),'Graphics process changed');
  for(const [i,item] of prepared.entries()) {
    const {name,scope}=item;
    const {encoded,raw,summary,matches}=await expose(game.page,item);
    await writeFile(join(output,name+'.png'),encoded,{flag:'wx'});
    const row={name,scope,key:item.shot.name,summary,matches,rgba:sha(raw),file:sha(encoded)};
    if(previous) {
      const paired=previous.views[i];
      must(paired.name===name&&paired.key===row.key&&isDeepStrictEqual(summary,paired.summary)&&
        isDeepStrictEqual(matches,paired.matches),'Scene, pose or exposure drift at '+name);
      const delta=row.delta=await difference(name,raw,paired);
      must((row.rgba===paired.rgba)===(delta.changed===0),'Digest and exhaustive comparison disagree');
      record.comparison.changed+=delta.changed;
      record.comparison.pixels+=pixels;
      record.comparison.views++;
    }
    record.views.push(row);
    console.log('Ultra',name,'tick',summary.step,'frame',summary.frame,
      previous?'changed '+row.delta.changed:'reference');
  }
  if(previous)record.comparison.exact=record.comparison.changed===0;
  must(new Set(record.views.map(v=>v.rgba)).size===prepared.length,'Repeated view in fixed sequence');
  record.observed={page:game.pageErrors.length,console:game.consoleErrors.length,
    requests:game.failedRequests.length,engine:(await game.api.errors()).length};
  must(Object.values(record.observed).every(n=>n===0),'Graphics or request errors');
  record.ok=true;
} catch(error) {
  record.issues.push(clean(error.message));
} finally {
  if(game)await game.close();
  await server.close();
  record.ms=Date.now()-began;
  await writeFile(join(output,'eyes.json'),JSON.stringify(record,null,2)+'\n',{flag:'wx'});
  console.log('Camera audit',record.ok,'views',record.views.length,record.comparison,record.issues);
  if(!record.ok)process.exitCode=1;
}
