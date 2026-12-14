/** The private preflight cut is a low-resolution animatic of measured
 * frames, not a usable intermediate in the master. Every proof is taken
 * from the production viewport, stamped with the source frame and
 * retimed only for that preview. The master has one unique full-size
 * exposure per clock edge, including those not represented here. */
import {resolve,join} from 'node:path';
import {mkdir,readFile,writeFile} from 'node:fs/promises';
import {spawnSync} from 'node:child_process';
import sharp from 'sharp';
import {clean} from './cine_press.mjs';

const [job,operation='proof']=process.argv.slice(2);
if (!/^[a-zA-Z0-9-]{1,46}$/.test(job)||!['proof','film'].includes(operation))
  throw new Error('Bad plates or mode');
const folder=resolve('out/progress/rig_animator',job);
const record=JSON.parse(await readFile(join(folder,'record.json'),'utf8'));
const where=join(folder,'sheets');
await mkdir(where,{recursive:true});
const marks=record.proofs;
sharp.concurrency(1);
function invoke(command,args) {
  const r=spawnSync(command,args,{encoding:'utf8',maxBuffer:1<<20});
  if (r.status) throw new Error(command+' '+(r.stderr||r.error||'').toString().trim()
    .split('\n').slice(-4).map(clean).join(' '));
  return r.stdout;
}
function source(p) {
  if(!/^[0-9]{5}-[a-zA-Z0-9-]{1,60}$/.test(p.name)) throw new Error('Unknown still');
  return join(folder,p.name+'.jpg');
}
const width=432,height=243;
const columns=3,rows=4,perSheet=columns*rows;
async function album(group,photos) {
  if (!/^[a-zA-Z0-9-]{1,60}$/.test(group)) throw new Error('Unknown album');
  const count=Math.ceil(photos.length/perSheet);
  for (let i=0;i<count;i++) {
    const page=photos.slice(i*perSheet,(i+1)*perSheet);
    const composite=[];
    for (let j=0;j<page.length;j++) {
      const p=page[j];
      const left=(j%columns)*width,top=Math.floor(j/columns)*(height+24);
      const thumb=await sharp(source(p)).resize(width,height,{kernel:'lanczos3'}).toBuffer();
      const time=(p.index/record.fps).toFixed(2).padStart(5,'0');
      const stamp=p.tag+'   '+time+'s     f'+String(p.index).padStart(4,'0')+'   '+p.motion;
      const label=Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="432" height="24">'+
        '<text font-family="monospace" font-size="13" fill="#cccccc" x="10" y="16">'+
        stamp.replace(/[^a-zA-Z0-9 ._-]/g,'')+'</text></svg>');
      composite.push({input:thumb,left,top},{input:label,left,top:top+height});
    }
    const file=group+'-'+String(i+1).padStart(2,'0')+'.jpg';
    await sharp({create:{width:width*columns,height:(height+24)*Math.ceil(page.length/columns),
      channels:3,background:'#131921'}}).composite(composite).jpeg({quality:91,chromaSubsampling:'4:4:4'})
      .toFile(join(where,file));
  }
}
const clips=record.takes.map(t=>({tag:t.tag,pictures:marks.filter(p=>p.tag===t.tag)}));
const first=clips.filter(c=>c.pictures.length).map(c=>c.pictures[0]);
const middle=clips.filter(c=>c.pictures.length).map(c=>c.pictures[c.pictures.length>>1]);
await album('cuts',first);
await album('inside',middle);
for (const c of clips) await album(c.tag,c.pictures);
console.log('Inspection',first.length,'edits',marks.length,'registered pictures');
if (operation==='proof'&&!record.full&&record.stopped==='complete') {
  const list=['ffconcat version 1.0'];
  if (!marks.length||marks[0].index!==0) throw new Error('No opening frame');
  for (let i=0;i<marks.length;i++) {
    const p=marks[i],q=marks[i+1]?.index??record.frames;
    if (q<=p.index) throw new Error('Non-monotonic picture sequence');
    list.push('file '+p.name+'.jpg','option framerate '+record.fps,
      'duration '+((q-p.index)/record.fps).toFixed(8));
  }
  list.push('file '+marks.at(-1).name+'.jpg','option framerate '+record.fps,'');
  const manifest=join(folder,'proof.ffconcat');
  await writeFile(manifest,list.join('\n'));
  const movie=join(folder,'animatic.mp4');
  invoke('ffmpeg',['-nostdin','-hide_banner','-loglevel','error','-y','-threads','2','-filter_threads','2',
    '-f','concat','-safe','0','-i',manifest,'-an','-vf','fps=15,scale=768:432:flags=lanczos,format=yuv420p',
    '-t',String(record.frames/record.fps),'-c:v','h264_nvenc','-preset','p5','-cq','20','-b:v','0',
    '-movflags','+faststart',movie]);
  console.log(invoke('ffprobe',['-v','error','-show_entries','stream=width,height,nb_frames,duration',
    '-of','compact',movie]).trim());
}
