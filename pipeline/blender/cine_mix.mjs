/** Clock-preserving editorial assembly of a single game recording.
 * The only fades inside the movie are very short cut de-clicks at
 * skips/resets; no added music, cue replacement or generated hits.
 * Keep the dry, uncut Web Audio print with the technical evidence.
 */
import {join} from 'node:path';
import {readFile,writeFile,stat} from 'node:fs/promises';
import {spawnSync} from 'node:child_process';
import {clean,picture,fps} from './cine_press.mjs';

const channels=2;
const size=2;
const frameBytes=channels*size;
const targetRate=48000;
const precise=x=>Math.round(x*1e7)/1e7;
const decibels=x=>x?Math.round(200*Math.log10(Math.abs(x)))/10:null;
function run(cmd,args) {
  const p=spawnSync('nice',['-n','15',cmd,...args],{encoding:'utf8',maxBuffer:2<<20});
  if (p.error||p.status!==0) {
    const reason=String(p.stderr||p.error||'').trim().split('\n').slice(-4).map(clean).join(' / ');
    throw new Error(cmd+': '+reason);
  }
  return p.stdout;
}
function envelope(x) {
  const t=Math.max(0,Math.min(1,x));
  return t*t*(3-2*t);
}
function cutMix(raw,edit,mix) {
  const stride=mix.stride;
  if (mix.hz!==stride*edit.rate||mix.steps!==edit.sourceTicks||mix.samples!==edit.sourceTicks*stride||
      raw.length!==frameBytes*stride*edit.sourceTicks) throw new Error('Audio source not locked to film');
  const samples=edit.ticks*stride;
  const program=Buffer.alloc(samples*frameBytes);
  const cuts=[];
  let head=0,source=0;
  let sum=0,peak=0,side=0,clips=0;
  for (const [i,shot] of edit.shots.entries()) {
    if (shot.start*stride!==head||shot.source*stride!==source) throw new Error('Gap before '+shot.tag);
    const incoming=i===0||shot.reset||shot.head;
    const next=edit.shots[i+1];
    const outgoing=!!(next&&(next.reset||next.head));
    const first=source+shot.head*stride;
    const length=shot.length*stride;
    const fadeIn=incoming?Math.min(length>>2,Math.round(.006*mix.hz)):0;
    const fadeOut=!next?Math.min(length>>1,Math.round((shot.credit?1.185:.19)*mix.hz)):
      outgoing?Math.min(length>>2,Math.round(.011*mix.hz)):0;
    let energy=0,level=0;
    for(let n=0;n<length;n++) {
      const gain=n<fadeIn?envelope(n/fadeIn):
        n>=length-fadeOut?envelope((length-n-1)/fadeOut):1;
      const src=frameBytes*(first+n);
      const dst=frameBytes*(head+n);
      const l=Math.round(raw.readInt16LE(src)*gain);
      const r=Math.round(raw.readInt16LE(src+size)*gain);
      program.writeInt16LE(l,dst);
      program.writeInt16LE(r,dst+size);
      const loud=Math.max(Math.abs(l),Math.abs(r));
      if (loud>=32767) clips++;
      level=Math.max(level,loud);
      energy+=l*l+r*r;
      side+=(l-r)**2;
    }
    level/=32768;
    sum+=energy;
    peak=Math.max(peak,level);
    cuts.push({tag:shot.tag,from:first,to:first+length,start:head,end:head+length,fadeIn,fadeOut,
      dBFS:decibels(level),rmsDB:decibels(Math.sqrt(energy/(length*channels))/32768)});
    head+=length;
    source=first+length;
  }
  if (source!==mix.samples||head!==samples||clips) throw new Error('Clock or overload error in stereo print');
  const rms=Math.sqrt(sum/(samples*channels))/32768;
  const width=Math.sqrt(side/samples)/32768;
  if (peak<.005||rms<.0005||width<.00001) throw new Error('Insufficient game audio');
  return {program,record:{samples,cuts,clips,peak:precise(peak),peakDB:decibels(peak),
    rms:precise(rms),rmsDB:decibels(rms),width:precise(width)}};
}
export async function printAudio(folder,edit,mix) {
  const original=await readFile(join(folder,'source.s16'));
  const {program,record}=cutMix(original,edit,mix);
  const tape=join(folder,'edit.s16');
  const output=join(folder,'master.mp4');
  const video=join(folder,'negative.mp4');
  await writeFile(tape,program,{flag:'wx'});
  // Static linked gain only, headroom for the lossy decoder and
  // resampler. Preserve moment-to-moment dynamics and stereo phase.
  const gain=Math.min(.837/record.peak,.103/record.rms,2.45);
  const samples=edit.ticks*targetRate/edit.rate;
  const seconds=edit.frames/fps;
  if (!Number.isInteger(samples)||samples!==seconds*targetRate) throw new Error('Unsplittable output time');
  const filter=['aresample=48000:filter_size=64:phase_shift=10:cutoff=0.953',
    'atrim=end_sample='+samples,'asetpts=PTS-STARTPTS','volume='+gain.toFixed(8)+':precision=double'];
  // This worker's NVENC build signals the matrix but can leave the
  // matching primaries and transfer UNKNOWN. Write the VUI on the
  // already BT.709-converted negative, not a second-generation encode.
  const colour='h264_metadata=video_full_range_flag=0:colour_primaries=1:transfer_characteristics=1:matrix_coefficients=1';
  run('ffmpeg',['-hide_banner','-loglevel','error','-nostdin','-n','-threads','2','-filter_threads','2',
    '-i',video,'-f','s16le','-ac','2','-ar',String(mix.hz),'-i',tape,'-map','0:v:0','-map','1:a:0',
    '-map_metadata','-1','-c:v','copy','-bsf:v',colour,'-color_primaries','bt709','-color_trc','bt709',
    '-colorspace','bt709','-color_range','tv','-video_track_timescale','60000','-af',filter.join(','),
    '-c:a','aac','-b:a','320k','-ar',String(targetRate),'-ac','2','-movflags','+faststart',output]);
  const probe=JSON.parse(run('ffprobe',['-v','error','-show_entries',
    'stream=index,codec_type,codec_name,profile,width,height,pix_fmt,color_space,color_transfer,color_primaries,color_range,r_frame_rate,avg_frame_rate,time_base,start_time,duration,duration_ts,nb_frames,sample_rate,channels,channel_layout,bit_rate',
    '-of','json',output]));
  const [v,a]=probe.streams;
  await writeFile(join(folder,'probe.json'),JSON.stringify(probe,null,2)+'\n',{flag:'wx'});
  if (probe.streams.length!==2||v.codec_name!=='h264'||v.width!==picture.width||v.height!==picture.height||
      v.pix_fmt!=='yuv420p'||v.color_range!=='tv'||v.color_space!=='bt709'||v.color_transfer!=='bt709'||v.color_primaries!=='bt709'||
      v.avg_frame_rate!==fps+'/1'||v.r_frame_rate!==fps+'/1'||Number(v.nb_frames)!==edit.frames||
      Number(v.start_time)!==0||Math.abs(Number(v.duration)-seconds)>1e-5||
      a.codec_name!=='aac'||Number(a.sample_rate)!==targetRate||a.channels!==2||Number(a.start_time)!==0||
      Math.abs(Number(a.duration)-seconds)>1/targetRate) throw new Error('Container timing or format failed');
  return {...record,gain:precise(gain),gainDB:decibels(gain),seconds,streams:probe.streams,
    bytes:(await stat(output)).size};
}
