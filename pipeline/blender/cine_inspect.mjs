/** Independent delivered-file check, performed on the capture machine.
 * Read the muxed H.264/AAC, not the encoder's RGBA/PCM witnesses.
 * Verify presentation order from packets, decode all pictures while
 * sampling actual cut frames, and compare decoded stereo transients
 * with the edited Web Audio print in the 120 Hz simulation clock.
 */
import {readFile,writeFile,mkdir,stat} from 'node:fs/promises';
import {createReadStream} from 'node:fs';
import {join,resolve} from 'node:path';
import {createHash} from 'node:crypto';
import {spawnSync} from 'node:child_process';
import sharp from 'sharp';
import {tally} from './cine_tally.mjs';
import {clean} from './cine_press.mjs';
import {releaseIdentity} from './cine_origin.mjs';
import {isDeepStrictEqual} from 'node:util';

const [job]=process.argv.slice(2);
if (!job||!/^[a-zA-Z0-9-]{1,46}$/.test(job)) throw new Error('Use the take directory name');
const root=resolve('out/progress/rig_animator',job);
const movie=join(root,'master.mp4');
const json=async file=>JSON.parse(await readFile(file,'utf8'));
const report=await json(join(root,'record.json'));
const inspect=join(root,'decoded');
await mkdir(inspect,{recursive:true});
if (report.job!==job||!report.full||!report.scope||!/^[a-z0-9-]+$/.test(report.scope))
  throw new Error('Insist on a complete print');
const slate=resolve('out/staging/rig_animator/slates',report.scope+'.json');
const edit=await json(slate);
const issues=[],warnings=[];
const checks=[];
const test=(what,condition,details)=>{
  checks.push({what,passed:!!condition,details});
  if (!condition) issues.push(what);
};
const result={job,ok:false,frames:edit.frames,checks,issues,warnings};
const decibels=x=>x?Math.round(200*Math.log10(x))/10:null;
const r7=x=>Math.round(x*1e7)/1e7;
const save=()=>writeFile(join(inspect,'inspection.json'),JSON.stringify(result,null,2)+'\n');
async function fingerprint(path) {
  const digest=createHash('sha256');
  for await (const slice of createReadStream(path)) digest.update(slice);
  return digest.digest('hex');
}
function run(program,args,capacity=3<<20) {
  const call=spawnSync(program,args,{maxBuffer:capacity});
  if (call.status!==0||call.error) {
    const why=(call.stderr?.toString('utf8')||call.error?.message||'').trim();
    throw new Error(program+' failed, '+clean(why));
  }
  return call.stdout;
}
function probe(args) {
  return JSON.parse(run('ffprobe',['-v','error',...args,'-of','json',movie]).toString('utf8'));
}
function clock() {
  const streams=probe(['-show_entries',
    'stream=index,codec_name,codec_type,profile,color_range,color_space,color_primaries,color_transfer,pix_fmt,width,height,avg_frame_rate,r_frame_rate,nb_frames,channels,sample_rate,start_time,time_base,duration_ts,bit_rate']).streams;
  const [video,audio]=streams;
  result.streams=streams;
  test('Only picture and sound',streams.length===2,streams.map(s=>s.codec_type));
  test('Native 1080p60 H.264 High',video.codec_name==='h264'&&video.profile==='High'&&
    video.width===1920&&video.height===1080&&video.r_frame_rate==='60/1'&&
    video.avg_frame_rate==='60/1'&&video.pix_fmt==='yuv420p');
  test('Limited range BT.709 signaling',video.color_space==='bt709'&&video.color_transfer==='bt709'&&
    video.color_primaries==='bt709'&&video.color_range==='tv');
  test('Video begins and ends at the two script edges',video.time_base==='1/60000'&&
    +video.start_time===0&&+video.nb_frames===edit.frames&&video.duration_ts===edit.frames*1000);
  test('48 kHz stereo with exact program length',audio.codec_name==='aac'&&audio.channels===2&&
    +audio.sample_rate===48000&&audio.time_base==='1/48000'&&+audio.start_time===0&&
    audio.duration_ts===edit.frames*800);
  const packets=probe(['-select_streams','v:0','-show_packets','-show_entries','packet=pts,dts,duration,size,flags']).packets;
  const pts=new Set(packets.map(p=>p.pts));
  const wrong=packets.findIndex((p,i)=>p.duration!==1000||+p.size<1||
    p.pts%1000!==0||p.pts<0||p.pts>=(edit.frames*1000)||i>0&&p.dts!==packets[i-1].dts+1000);
  test('Exactly one payload per presentation timestamp; decode time monotonic',
    packets.length===edit.frames&&pts.size===edit.frames&&wrong<0,
    {packets:packets.length,unique:pts.size,invalid:wrong,randomAccess:packets.filter(p=>p.flags.includes('K')).length});
}
function timing(reference,test) {
  function coefficient(offset) {
    let a=0,b=0,aa=0,bb=0,ab=0,n=0;
    const last=Math.min(test.length,reference.length+offset);
    for (let i=Math.max(0,offset);i<last;i++) {
      const x=reference[i-offset],y=test[i];
      a+=x;b+=y;aa+=x*x;bb+=y*y;ab+=x*y;n++;
    }
    return (n*ab-a*b)/Math.max(1e-12,Math.sqrt((n*aa-a*a)*(n*bb-b*b)));
  }
  const scores=Array.from({length:13},(_,n)=>coefficient(n-6));
  return {lagTicks:scores.indexOf(Math.max(...scores))-6,coefficient:r7(scores[6]),
    before:r7(scores[5]),after:r7(scores[7])};
}
async function listen() {
  const raw=await readFile(join(root,'edit.s16'));
  const decoded=run('ffmpeg',['-hide_banner','-nostdin','-v','error','-xerror','-threads','2',
    '-i',movie,'-map','0:a:0','-vn','-ac','2','-ar','48000','-f','f32le','pipe:1'],
    edit.frames*800*8+(1<<20));
  const n=decoded.length/8;
  const length=edit.frames*800;
  // MP4 declares the exact edit even when the last raw AAC frame
  // contains decoder padding. Never count that padding as film time.
  test('AAC decodes to full edit with less than one frame of extra padding',
    n>=length&&n<length+1024&&Number.isInteger(n),{target:length,decoded:n,padding:n-length});
  if (n<length||raw.length!==edit.ticks*512*4) throw new Error('PCM length mismatch');
  const left=[],right=[],printL=[],printR=[];
  let total=0,side=0,peak=0,quiet=0,longest=0,clipped=0;
  for (let t=0;t<edit.ticks;t++) {
    let a=0,b=0,p=0,q=0;
    for (let i=t*400;i<(t+1)*400;i++) {
      const l=decoded.readFloatLE(i*8),r=decoded.readFloatLE(i*8+4);
      if (!Number.isFinite(l+r)) throw new Error('Invalid PCM');
      a+=l*l;b+=r*r;side+=(l-r)**2;
      const top=Math.max(Math.abs(l),Math.abs(r));
      peak=Math.max(peak,top);
      if (top>=1) clipped++;
    }
    for (let i=t*512;i<(t+1)*512;i++) {
      p+=raw.readInt16LE(4*i)**2;
      q+=raw.readInt16LE(4*i+2)**2;
    }
    total+=a+b;
    left.push(Math.sqrt(a/400));right.push(Math.sqrt(b/400));
    printL.push(Math.sqrt(p/512)/32768);printR.push(Math.sqrt(q/512)/32768);
    if (a+b<.00001) quiet++;else quiet=0;
    longest=Math.max(quiet,longest);
  }
  const a=timing(printL,left),b=timing(printR,right);
  const cuts=edit.shots.map(shot=>{
    let energy=0,width=0;
    for (let t=shot.start;t<shot.start+shot.length;t++) {
      energy+=left[t]**2+right[t]**2;
      width+=Math.abs(left[t]-right[t]);
    }
    return {tag:shot.tag,rmsDB:decibels(Math.sqrt(energy/(2*shot.length))),
      meanDifference:r7(width/shot.length)};
  });
  const rms=Math.sqrt(total/(length*2));
  const both=Math.sqrt(side/length);
  result.audio={left:a,right:b,peak:r7(peak),peakDB:decibels(peak),clipped,
    rms:r7(rms),rmsDB:decibels(rms),side:r7(both),longestQuietTicks:longest,cuts};
  test('No integral simulation-step delay or advance in either decoded channel',
    a.coefficient>.975&&b.coefficient>.975&&a.lagTicks===0&&b.lagTicks===0,{a,b});
  test('Finite unclipped stereo',rms>.003&&both>.00008&&peak<=1&&clipped===0);
  test('Non-silent gameplay on every cut',cuts.filter((c,i)=>!edit.shots[i].title&&
    !edit.shots[i].credit).every(c=>c.rmsDB!==null&&c.rmsDB> -57));
}
const W=640,H=360,bytes=W*H*3;
async function screen() {
  sharp.concurrency(1);
  const refs=new Map(report.proofs.map(item=>[item.index,item]));
  const requested=new Set([0,edit.frames-1]);
  for (const shot of edit.shots) {
    const first=shot.start/2;
    requested.add(first);
    const inside=report.proofs.filter(p=>p.tag===shot.tag);
    if (!inside.length) throw new Error('Missing cut witness for '+shot.tag);
    const middle=first+shot.frames/2;
    inside.sort((a,b)=>Math.abs(a.index-middle)-Math.abs(b.index-middle));
    requested.add(inside[0].index);
  }
  const samples=[...requested].sort((a,b)=>a-b);
  const expression=samples.map(n=>'eq(n\\,'+n+')').join('+');
  const filter='select='+expression+',scale='+W+':'+H+
    ':in_range=tv:out_range=pc:in_color_matrix=bt709:flags=lanczos+accurate_rnd,format=rgb24';
  console.log('Decoding from first through last picture; sampling',samples.length,'frames');
  // The selection reaches the last frame, forcing a true decode over
  // the entire result rather than stopping after the last scene change.
  const data=run('ffmpeg',['-hide_banner','-v','error','-nostdin','-xerror','-threads','2',
    '-filter_threads','2','-i',movie,'-map','0:v:0','-an','-vf',filter,'-fps_mode','passthrough',
    '-pix_fmt','rgb24','-f','rawvideo','pipe:1'],samples.length*bytes+(1<<20));
  if (data.length!==samples.length*bytes) throw new Error('Incomplete frame sampling');
  const decoded=[];
  const proofs=[];
  for (const [i,index] of samples.entries()) {
    const p=refs.get(index);
    if (!p||!/^[0-9]{5}-[a-zA-Z0-9-]{1,60}$/.test(p.name)) throw new Error('Unknown witness at '+index);
    const pixels=data.subarray(bytes*i,bytes*(i+1));
    const ref=await sharp(join(root,p.name+'.jpg')).removeAlpha().resize(W,H).raw().toBuffer();
    if (ref.byteLength!==bytes) throw new Error('Wrong witness dimensions');
    let sum=0,change=0,squared=0;
    for (let k=0;k<bytes;k++) {
      const difference=ref[k]-pixels[k];
      change+=Math.abs(difference);squared+=difference*difference;sum+=pixels[k];
    }
    const mean=r7(sum/bytes);
    const rms=Math.sqrt(squared/bytes);
    const delta=r7(change/bytes);
    const tag=p.tag;
    const psnr=decibels(255/Math.max(.0001,rms));
    proofs.push({index,tag,delta,psnr,mean});
    if (delta>=9||psnr<24||mean<1.9&&tag!=='signature') warnings.push('Review decoded frame '+index);
    const thumb=await sharp(pixels,{raw:{width:W,height:H,channels:3}}).resize(512,288).png().toBuffer();
    const description=tag+' / f'+index+' / '+(index/60).toFixed(2)+' s';
    const title=Buffer.from('<svg width="512" height="25" xmlns="http://www.w3.org/2000/svg">'+
      '<text font-family="monospace" fill="#e2ecf2" font-size="14" x="12" y="18">'+
      description.replace(/[^a-zA-Z0-9./ -]/g,'')+'</text></svg>');
    decoded.push([thumb,title]);
  }
  result.decoded=proofs;
  for (let start=0;start<decoded.length;start+=9) {
    const group=decoded.slice(start,start+9);
    const composite=[];
    for (const [j,[picture,label]] of group.entries()) {
      const left=(j%3)*512,top=Math.floor(j/3)*313;
      composite.push({input:picture,left,top},{input:label,left,top:top+288});
    }
    const filename='cuts-'+String(1+start/9).padStart(2,'0')+'.jpg';
    await sharp({create:{width:1536,height:Math.ceil(group.length/3)*313,channels:3,background:'#11191e'}})
      .composite(composite).jpeg({quality:94,chromaSubsampling:'4:4:4'}).toFile(join(inspect,filename));
  }
  test('All decoded cut witnesses agree with the photographed scenes',
    proofs.every(p=>p.delta<12&&p.psnr>21),{cuts:edit.shots.length,witnesses:proofs.length,
      largestMeanChannelDelta:Math.max(...proofs.map(p=>p.delta))});
}
try {
  result.bytes=(await stat(movie)).size;
  test('Capture complete',report.ok&&report.stopped==='complete'&&report.framesTaken===edit.frames);
  if ('acknowledged' in report.scan) {
    test('Every exposure acknowledged once, no pending submission',
      report.scan.acknowledged===edit.frames&&!report.scan.outstanding&&
      report.scan.clock.collect.frames===edit.frames&&report.scan.clock.latch.frames===edit.frames&&
      report.scan.clock.raw.frames+report.scan.clock.dom.frames===edit.frames);
  }
  test('Recorded shot list, game shell and content index unchanged',
    report.inputs.slate===await fingerprint(slate)&&
    report.inputs.page===await fingerprint('game/dist/index.html')&&
    report.inputs.chunks===await fingerprint('game/dist/chunks.json'));
  if(report.scope==='all') {
    result.release=await releaseIdentity();
    test('Sealed release and the master recorded in the studio have identical identifiers',
      isDeepStrictEqual(report.release,result.release));
    const chamber=report.booth;
    test('No external request, permission, cookie or persistent game write during recording',
      [chamber?.start,chamber?.end].every(x=>x?.isolated&&x.documentVerified&&
        x.storage==='memory'&&x.blocked===4&&x.noMic&&x.noCamera&&
        x.microphone==='denied'&&x.camera==='denied'&&x.violations===0&&
        !x.cookies&&!x.workers&&!x.traffic.other&&!x.traffic.denied&&!x.traffic.sockets&&
        !x.platform.software&&x.platform.designated)&&
        chamber.start.traffic.encoder===0&&chamber.end.traffic.encoder===report.scan.clock.raw.frames);
  }
  test('Unscaled WebGPU surface matches renderer PNG',
    report.calibration.changed===0&&report.calibration.worst===0&&
    report.calibration.bytes===1920*1080*4&&report.calibration.dpr===1);
  test('Game audio clock',report.mix.native&&report.mix.delayed===0&&report.mix.steps===edit.sourceTicks);
  test('Authentic browser keyboard and mouse input only',report.controls.untrusted===0&&
    report.controls.keyDown>0&&report.controls.look>0);
  const delivery=tally(edit,await json(join(root,'events.json')),report.takes);
  test('Event and contact reconciliation',delivery.ok,{total:delivery.alignments,
    aligned:delivery.onClock,issues:delivery.issues,actorChecks:delivery.targetChecks,counts:delivery.counts});
  const last=edit.shots.find(s=>s.credit)?.start/2;
  const repetitions=report.scan.equal.filter(n=>n<last);
  const blanks=report.scan.dark.filter(n=>n<last);
  test('No repeated or unlit picture within gameplay',!blanks.length&&!repetitions.length,{blanks,repetitions});
  clock();
  await listen();
  await save();
  await screen();
  result.sha256=await fingerprint(movie);
  result.ok=!issues.length;
} catch (error) {
  issues.push(clean(error.message));
} finally {
  await save();
  console.log('Inspection',result.ok,'checks',checks.length,'issues',issues.length,'notes',warnings.length);
  if (!result.ok) process.exitCode=1;
}
