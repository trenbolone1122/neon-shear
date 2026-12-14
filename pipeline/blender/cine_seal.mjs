/** Cold audit of the actual packaged first-person models.
 *
 * This file deliberately imports neither the packer nor the browser
 * transport implementation. Follow the public manifest and check every
 * transmitted part, length and tag. If the 48-byte NSP1 envelope is
 * present, verify its internal digest as well as the preflight reference
 * measured before the packer first saw the file. Do NOT rely on an
 * equivalence flag or an expected byte count supplied by the packer.
 *
 * Executed only by cine_build on the capture worker. No unwrapped
 * models, decompressor buffers or new payloads are written to storage.
 */
import {readFile,writeFile,stat} from 'node:fs/promises';
import {resolve,join,dirname,basename} from 'node:path';
import {gunzipSync} from 'node:zlib';
import {createHash} from 'node:crypto';
const [tier,set,id]=process.argv.slice(2);
const levels=['ultra','high','medium','low'];
const must=(condition,label)=>{ if(!condition)throw Error(label); };
must(resolve('.')==='/workspace/rig','Run on recording worker only');
must(levels.includes(tier)&&['all','actors','original'].includes(set),'Require explicit approved packaging');
must(id&&/^[a-z0-9-]{1,34}$/.test(id),'Invalid proof ID');
const master=resolve('game/dist');
const root=resolve('out/progress/rig_animator');
const proofs=join(root,'wiring',id);
const pack=join(proofs,'package.json');
const save=join(proofs,'reassembled.json');
const candidate=set==='all'?'z19-clock':'control2-clock';
const ref=join(root,'hero-'+candidate);
const json=async f=>JSON.parse(await readFile(f,'utf8'));
const sha=b=>createHash('sha256').update(b).digest('hex');
const checkLevel=['webp',...['4096','2048','1024'].slice(0,levels.indexOf(tier))].join(';');
const report={ok:false,tier,set,id,candidate,marker:checkLevel,hero:[],issues:[]};
if(await stat(save).catch(()=>false))throw Error('Protect prior reassembly evidence');

async function assembled(name,record) {
  must(record?.parts?.length>0&&record.bytes>0,'Missing actor parts: '+name);
  let bytes=0;
  const segments=[];
  for (const [i,file] of record.parts.entries()) {
    must(file===basename(file)&&file.startsWith(basename(name)+'.'),'Invalid part stem');
    const match=file.match(/\.([0-9a-f]{24})\.p(\d+)$/);
    must(match&&String(i)===match[2],'Damaged physical part order');
    const part=await readFile(join(master,dirname(name),file));
    must(part.length>0&&part.length<=8388608,'Out of bounds part size');
    must(sha(part).slice(0,24)===match[1],'Damaged part fingerprint');
    bytes+=part.length;
    must(bytes<=record.bytes,'Actor exceeds logical length');
    segments.push(part);
  }
  must(bytes===record.bytes,'Actor is incomplete');
  return Buffer.concat(segments,bytes);
}

function decode(packet,expected) {
  must(expected>0&&expected<201326592,'Implausible source size');
  const magic=packet.toString('ascii',0,4);
  let body;
  if(magic==='NSP1') {
    must(packet.length>48&&packet.readUInt32LE(4)===packet.length-48,'Bad wire payload size');
    must(packet.readUInt32LE(8)===expected,'Incorrect unwrapped size');
    must(packet.readUInt32LE(12)===1,'Unimplemented payload version');
    must(packet[48]===31&&packet[49]===139,'Expected gzip stream');
    body=gunzipSync(packet.subarray(48),{maxOutputLength:expected});
    must(sha(body)===packet.subarray(16,48).toString('hex'),'Header digest mismatch');
  } else {
    must(magic==='glTF','Unexpected transport');
    body=packet;
  }
  must(body.length===expected&&body.readUInt32LE(8)===expected,'GLB header length mismatch');
  must(body.toString('ascii',0,4)==='glTF'&&body.readUInt32LE(4)===2,'Expected binary glTF 2');
  return {magic,body};
}

async function checkActor(fixture,rows,index) {
  const name='viewmodel/'+fixture.actor;
  const key='assets/'+name;
  const file=index.files[key];
  must(fixture.layout&&fixture.indicesAndAttributes&&fixture.samples,'Preflight data incomplete');
  must(fixture.count===(fixture.actor==='arms.glb'?4026172:2135656),'Different production topology');
  const wire=await assembled(key,file);
  const {magic,body}=decode(wire,fixture.after);
  const wireSha=sha(wire),originalSha=sha(body);
  must(originalSha===fixture.candidate,'Reassembled viewmodel differs from approved fixture');
  must(fixture.approved===sha(await readFile(join('game/public',key))),'Public art changed since sign-off');
  const matches=rows.filter(r=>r.name===name);
  must(matches.length===1,'Missing or duplicate assembly receipt');
  const [row]=matches;
  must(row.original===fixture.before&&row.rawSha===fixture.approved,'Assembly reference diverged');
  must(row.wireSha===wireSha&&row.wire===wire.length&&row.sha===originalSha,'Wire receipt failed independent check');
  must(row.exact&&row.repacked===(set==='all'),'Unexpected viewmodel conversion');
  must(row.selected===(magic==='NSP1'?'verified-gzip':'plain'),'Wrong delivery mode');
  return {file:key,transport:magic,parts:file.parts.length,transferred:wire.length,
    restored:body.length,triangles:fixture.count,materialCount:fixture.materials.length,
    textureLevels:fixture.levels,meshViews:fixture.meshViews,preflight:true,
    sameDigest:true,partTags:true,receipt:true};
}

try {
  const [fixture,playback,receipt,manifest,html]=await Promise.all([
    json(join(ref,'hero.json')),json(join(ref,'playback.json')),json(pack),
    readFile(join(master,'chunks.json')),readFile(join(master,'index.html'),'utf8'),
  ]);
  must(fixture.ok&&fixture.models.length===2,'Incomplete model proof');
  must(playback.ok&&playback.clock==='clock'&&playback.photos.length===4&&
    playback.controls.untrusted===0&&playback.poses.length>6,'Missing fixed-clock camera evidence');
  if (set==='all') {
    const parity=await json(join(ref,'comparison/match.json'));
    must(parity.ok&&parity.candidate===candidate&&parity.control==='control2-clock'&&
      parity.shots.length===4,'Missing paired comparison');
    report.parity={checks:parity.checks.length,identical:parity.allPixelsEqual,notes:parity.notes};
  }
  const index=JSON.parse(manifest.toString('utf8'));
  must(sha(manifest)===receipt.index.sha256,'Assembly manifest changed');
  must(receipt.verified&&receipt.models===set&&receipt.through===tier&&receipt.marker===checkLevel,
    'Incorrect packaging prescription');
  const marks=Array.from(html.matchAll(/<meta name="shear-surfaces" content="([^"]+)">/g));
  must(marks.length===1&&marks[0][1]===checkLevel,'Entry point does not advertise exactly the approved tiers');
  const expected=new Set(fixture.models.map(row=>row.actor));
  must(expected.size===2&&expected.has('arms.glb')&&expected.has('nightglass.glb'),'Unrecognised fixture');
  for(const actor of fixture.models) {
    report.hero.push(await checkActor(actor,receipt.rows,index));
    globalThis.gc?.();
  }
  report.ok=true;
} catch(error) {
  report.issues.push(String(error.message).split('\n')[0].slice(0,180));
  process.exitCode=1;
} finally {
  await writeFile(save,JSON.stringify(report,null,2)+'\n',{flag:'wx'});
  console.log('Cold reassembly',report.ok,'actors',report.hero.length,'issues',report.issues.length);
}
