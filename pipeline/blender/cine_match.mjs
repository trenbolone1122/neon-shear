/** Independent browser parity test. Use only the paired historical
 * harnesses; the game, lighting and camera are intentionally unchanged.
 * The separate decoded-mesh and texture comparison is authoritative for
 * asset equivalence. This check asks whether the installed browser also
 * resolves the same animation, sockets, materials and final pixels. */
import {readFile,writeFile,mkdir,stat} from 'node:fs/promises';
import {resolve,join} from 'node:path';
import {isDeepStrictEqual} from 'node:util';
import sharp from 'sharp';
import {clean} from './cine_press.mjs';

const [candidate,control='control2']=process.argv.slice(2);
if (resolve('.')!=='/workspace/rig'||candidate===control||
    ![candidate,control].every(v=>v&&/^[a-z0-9-]{1,44}$/.test(v))) throw new Error('Invalid comparison pair');
sharp.concurrency(1);
const root=resolve('out/progress/rig_animator');
const folder=id=>join(root,'hero-'+id);
const result=join(folder(candidate),'comparison');
if(await stat(result).catch(()=>false)) throw new Error('Retain earlier comparison');
await mkdir(result);
const read=async(id,file)=>JSON.parse(await readFile(join(folder(id),file+'.json'),'utf8'));
const record={candidate,control,ok:false,checks:[],issues:[],notes:[],shots:[]};
const save=()=>writeFile(join(result,'match.json'),JSON.stringify(record,null,2)+'\n');
const round=x=>Math.round(x*1e7)/1e7;
const compare=(label,pass,details)=>{
  record.checks.push({label,pass:!!pass,details});
  if (!pass) record.issues.push(label);
};
const W=1920,H=1080;
const rgb={width:W,height:H,channels:3};
const sizes={
  ready:[[28,649,567,415],[1176,514,702,542],[333,452,788,326]],
  inspectStudy:[[121,622,665,442],[1152,342,714,598],[85,358,1064,282]],
  inspectFlourish:[[192,718,577,342],[919,403,621,576],[397,218,690,445]],
  inspectOrbit:[[245,795,549,272],[1094,652,686,408],[391,387,784,426]],
};
const labels=['left','right','edge'];
async function survey(id,name) {
  const path=join(folder(id),name+'.png');
  const {data,info}=await sharp(path).removeAlpha().raw().toBuffer({resolveWithObject:true});
  if(info.width!==W||info.height!==H||info.channels!==3||data.byteLength!==W*H*3)
    throw new Error('Different capture geometry: '+name);
  return data;
}
function delta(a,b,rect,difference) {
  const [x,y,w,h]=rect;
  const n=w*h;
  let changed=0,max=0,sum=0,power=0,big=0;
  const levels=new Uint32Array(256);
  for(let yy=y;yy<y+h;yy++)for(let xx=x;xx<x+w;xx++) {
    const p=(xx+yy*W)*3;
    let error=0;
    for(let c=0;c<3;c++) {
      const amount=Math.abs(a[p+c]-b[p+c]);
      error=Math.max(error,amount);
      sum+=amount;power+=amount*amount;
      if(difference)difference[p+c]=Math.min(255,amount*12);
    }
    changed+=Number(error>0);
    big+=Number(error>4);
    max=Math.max(max,error);
    levels[error]++;
  }
  let percentile=0,accounted=levels[0];
  while(accounted<n*.999&&percentile<255)accounted+=levels[++percentile];
  const noise=Math.sqrt(power/(3*n));
  return {rect,pixels:n,changed,identical:n===n-changed,large:big,peak:max,p999:percentile,
    error:round(sum/(3*n)),rms:round(noise),psnr:noise?round(20*Math.log10(255/noise)):null};
}
async function comparePhoto(name) {
  const a=await survey(control,name),b=await survey(candidate,name);
  const d=Buffer.alloc(a.length);
  const full=delta(a,b,[0,0,W,H],d);
  const crops=Object.fromEntries(sizes[name].map((rectangle,i)=>[labels[i],delta(a,b,rectangle)]));
  const metrics=[full,...Object.values(crops)];
  record.shots.push({name,full,crops});
  // Never conflate a perceptual match with a byte match. Require
  // explicit human review even if only one GPU rounding bit changed.
  if(!full.identical)record.notes.push(name+': '+full.changed+' pixels differ; view 12x delta');
  compare(name+' / close render under unchanged harness',
    metrics.every(m=>m.error<.09&&m.rms<1.81&&m.p999<=8),
    {mean:full.error,peak:full.peak,changed:full.changed});
  console.log(name,full.changed,'changed pixels, maximum',full.peak,'mean',full.error);
  // A lossless three-column review panel: unmodified baseline,
  // candidate, then 12x absolute per-channel difference. The ledger
  // gives the exact source rectangles; the wider comparison is resized
  // for review only, never an input to the comparison metrics.
  const sources=[a,b,d];
  const composite=[];
  let top=0;
  for(const [row,rect] of [[0,[0,0,W,H]],...sizes[name].map((r,i)=>[i+1,r])]) {
    const [left,y,width,height]=rect;
    const destWidth=550;
    const destHeight=Math.round(destWidth*height/width);
    for(let i=0;i<sources.length;i++) {
      const input=await sharp(sources[i],{raw:rgb}).extract({left,top:y,width,height})
        .resize(destWidth,destHeight,{kernel:'lanczos3'}).png().toBuffer();
      composite.push({input,left:i*(destWidth+2),top});
    }
    top+=destHeight+(row===3?0:2);
  }
  await sharp({create:{width:1654,height:top,channels:3,background:'#314454'}})
    .composite(composite).png({compressionLevel:3}).toFile(join(result,name+'.png'));
}
try {
  const ref=await read(control,'hero'),src=await read(candidate,'hero');
  const old=await read(control,'playback'),next=await read(candidate,'playback');
  compare('Both isolated fixtures verified',ref.ok&&src.ok&&old.ok&&next.ok);
  compare('Control is the original public art',ref.models.length===2&&
    ref.models.every(m=>m.approved===m.candidate));
  compare('Repacked inputs match the same reference',src.models.length===2&&src.models.every((m,i)=>{
    const first=ref.models[i];
    return m.actor===first.actor&&m.approved===first.approved&&m.topology===first.topology&&
      m.texels===first.texels&&m.layout&&m.samples&&m.indicesAndAttributes&&
      isDeepStrictEqual(m.materials,first.materials)&&isDeepStrictEqual(m.sockets,first.sockets);
  }));
  compare('No frame staging or untrusted controls',old.controls.untrusted===0&&next.controls.untrusted===0&&
    old.poses.every(p=>!p.scripted)&&next.poses.every(p=>!p.scripted));
  compare('Same seed, same F-key choices and sequence',isDeepStrictEqual(old.draws,next.draws),next.draws);
  compare('Ready and all three variants photographed',isDeepStrictEqual(old.photos,next.photos)&&
    isDeepStrictEqual(Object.keys(sizes).sort(),next.photos.slice().sort()));
  const changed=[];
  for(let i=0;i<old.poses.length;i++) {
    const a=old.poses[i],b=next.poses[i];
    if (!b) {changed.push({i,missing:true});continue;}
    const fields=Object.keys(a).filter(k=>!isDeepStrictEqual(a[k],b[k]));
    if(fields.length)changed.push({i,label:a.label,fields});
  }
  compare('Identical observed animation, socket, focus, weather and projection samples',
    old.poses.length===next.poses.length&&changed.length===0,{samples:old.poses.length,changed});
  if(old.clock==='clock'||next.clock==='clock') {
    compare('Both runs manual since frame zero, same exposure indices',
      [old,next].every(r=>r.clock==='clock'&&r.boot.frame===0&&r.boot.step===0&&r.boot.manual&&
        r.exposures?.length===4&&r.exposures.every(e=>e.manual&&!e.paused&&e.step>0&&e.frame>0))&&
        isDeepStrictEqual(old.exposures,next.exposures),{original:old.exposures,repacked:next.exposures});
  }
  for(const name of Object.keys(sizes)) {
    await comparePhoto(name);
    await save();
  }
  record.allPixelsEqual=record.shots.every(s=>s.full.identical);
  record.ok=record.issues.length===0;
} catch(e) {
  record.issues.push(clean(e.message));
} finally {
  await save();
  console.log('Paired browser comparison',record.ok,'checks',record.checks.length,
    'issues',record.issues.length,'notes',record.notes.length);
  if(!record.ok)process.exitCode=1;
}
