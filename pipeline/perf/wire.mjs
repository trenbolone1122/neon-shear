// Measure the effects of a general-purpose layer without making packaging
// or rendering decisions. Cache only VERIFIED envelopes. The publish step
// can consume them after the source, repacked meshes and static manifest
// are checked against the release. Names exclude absolute sandbox paths.
import fs from 'node:fs';
import path from 'node:path';
import {pathToFileURL} from 'node:url';
import {createHash} from 'node:crypto';
import {gzipSync,gunzipSync,brotliCompressSync,brotliDecompressSync,constants as C} from 'node:zlib';
import {performance} from 'node:perf_hooks';
import assert from 'node:assert/strict';
export const digest=data=>createHash('sha256').update(data).digest('hex');
const maxBytes=192*1024*1024;
const magic=Buffer.from('NSP1');

export function envelope(source,gzip) {
  // The fixed header is included in compressed wire bytes. Never gamble
  // on a server-side transform, or compare a raw un-hashed .gz length
  // with an authenticated restore. Little-endian throughout.
  assert.ok(source.length<=maxBytes&&source.length>0);
  const header=Buffer.alloc(48);
  magic.copy(header,0);
  header.writeUInt32LE(gzip.length,4);
  header.writeUInt32LE(source.length,8);
  header.writeUInt32LE(1,12);
  createHash('sha256').update(source).digest().copy(header,16);
  return Buffer.concat([header,gzip]);
}
export function verifyEnvelope(wire,original) {
  assert.ok(wire.subarray(0,4).equals(magic));
  assert.equal(wire.readUInt32LE(4),wire.length-48);
  const length=wire.readUInt32LE(8);
  assert.ok(length>0&&length<=maxBytes);
  assert.equal(length,original.length);
  assert.equal(wire.readUInt32LE(12),1);
  assert.equal(wire.readUInt32LE(wire.length-4),length);
  const restored=gunzipSync(wire.subarray(48),{maxOutputLength:length});
  assert.ok(restored.equals(original));
  assert.equal(digest(restored),wire.subarray(16,48).toString('hex'));
  return true;
}
export function atomic(file,bytes) {
  fs.mkdirSync(path.dirname(file),{recursive:true});
  fs.writeFileSync(file+'.assembling',bytes);
  fs.renameSync(file+'.assembling',file);
}
const write=(file,value)=>atomic(file,JSON.stringify(value,null,2)+'\n');
export function* enumerate(folder,dir='') {
  for(const entry of fs.readdirSync(path.join(folder,dir),{withFileTypes:true}).sort((a,b)=>a.name.localeCompare(b.name))) {
    const item=dir?dir+'/'+entry.name:entry.name;
    if(entry.isDirectory())yield* enumerate(folder,item);
    else if(entry.isFile())yield item;
    else throw Error('Unexpected symbolic link: '+item);
  }
}
export function kind(name) {
  const actor=name.match(/^enemies\/[a-z]+\.([012])\.glb$/);
  if(actor)return 'enemy L'+actor[1];
  if(name.endsWith('.motion.bin')||name==='viewmodel/motion.bin')return 'motion';
  if(name.endsWith('.far.bin'))return 'far';
  if(name.endsWith('.hdr'))return 'HDR';
  if(name.endsWith('.json'))return name==='chunks.json'?'index':'metadata';
  if(name.endsWith('.glb'))return name.split('/').pop().replace('.glb','');
  if(/\.(js|mjs)$/.test(name))return 'code';
  if(name.endsWith('.wasm'))return 'WASM';
  if(/\.(css|html|svg)$/.test(name))return 'shell';
  if(name.endsWith('.ktx2'))return 'GPU blocks';
  if(name.includes('/hero/')&&name.endsWith('.png'))return 'laminates';
  if(name.endsWith('.png'))return 'other PNG';
  return 'other';
}
export const managed=name=>/^(?:enemies|viewmodel)\/[a-z0-9_.-]+\.(?:bin|json|glb|hdr)$/i.test(name);

/** Re-use only if the source and its exact physical representation still
 * match. Capturing the byte count after repacking distinguishes mesh codec
 * savings from the effect of DEFLATE. Files for direct browser consumers
 * are measured here too but must not be given a Kiln-only envelope. */
export function compress(name,source,options={}) {
  const {cache='',brotli=false}=options;
  const sha=digest(source),file=cache&&path.join(cache,sha+'.nsp');
  const group=kind(name),eligible=managed(name);
  const row={name,group,eligible,raw:source.length,sha};
  const started=performance.now();
  let packed;
  if(file&&fs.existsSync(file)) {
    packed=fs.readFileSync(file);
    row.cache=true;
  } else {
    const compressed=gzipSync(source,{level:9,memLevel:9});
    packed=envelope(source,compressed);
  }
  row.gzip=packed.length-48;
  row.envelope=packed.length;
  row.compressMs=performance.now()-started;
  const at=performance.now();
  row.exact=verifyEnvelope(packed,source);
  row.localVerifyMs=performance.now()-at;
  if(brotli) {
    const br=brotliCompressSync(source,{params:{[C.BROTLI_PARAM_QUALITY]:6,
      [C.BROTLI_PARAM_SIZE_HINT]:source.length}});
    const test=brotliDecompressSync(br,{maxOutputLength:source.length});
    assert.ok(test.equals(source));
    row.brotli=br.length;
  }
  // Don't insert an extra CPU pass for a container with no wire benefit.
  const use=eligible&&packed.length<source.length;
  row.selected=use?'verified-gzip':'plain';
  row.wire=use?packed.length:source.length;
  row.wireSha=use?digest(packed):sha;
  if(use&&file&&!row.cache&&!options.readonly) {
    atomic(file,packed);
    assert.equal(digest(fs.readFileSync(file)),row.wireSha);
  }
  return {row,wire:use?packed:source};
}
export function totals(rows) {
  const groups={};
  for(const r of rows) {
    const g=groups[r.group]??={count:0,original:0,assembled:0,gzip:0,wire:0,changed:0,exact:0};
    g.count++;
    g.original+=r.original??r.raw;
    g.assembled+=r.raw;
    g.gzip+=r.gzip;
    g.wire+=r.wire;
    if(typeof r.brotli==='number')g.brotli=(g.brotli??0)+r.brotli;
    g.changed+=Number((r.original??r.raw)!==r.wire);
    g.exact+=Number(r.exact);
  }
  return groups;
}
export function verifiedModel(directory,name,original) {
  assert.ok(managed(name)&&name.endsWith('.glb'));
  const file=path.join(directory,name);
  const proof=JSON.parse(fs.readFileSync(file+'.json'));
  assert.equal(proof.file,name);
  assert.equal(proof.before,digest(original));
  assert.equal(proof.verified,true);
  assert.equal(proof.bytes,original.length);
  const candidate=fs.readFileSync(file);
  assert.equal(proof.after,digest(candidate));
  assert.equal(proof.output,candidate.length);
  if(name.startsWith('enemies/'))assert.equal(original.length,candidate.length);
  return {data:candidate,report:proof};
}

if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href) {
  const [destination,mode='control',privateBuild,models]=process.argv.slice(2);
  assert.ok(destination,'Destination folder required');
  assert.ok(['control','packed','small','shell','prepared'].includes(mode));
  const root=path.resolve('public/assets'),out=path.resolve(destination);
  assert.ok(out!==root&&!out.startsWith(root+path.sep));
  if(mode==='packed'||mode==='prepared')assert.ok(models);
  const files=[];
  if(mode!=='shell')for(const name of enumerate(root)) {
    if(!name.startsWith('enemies/')&&!name.startsWith('viewmodel/'))continue;
    if(mode==='small'&&name.endsWith('.glb'))continue;
    if(mode==='prepared'&&!name.endsWith('.glb'))continue;
    if(name.endsWith('.ktx2'))continue; // private comparison assets
    files.push({name,folder:root});
  }
  if(privateBuild&&mode!=='prepared') {
    const dir=path.resolve(privateBuild);
    for(const name of enumerate(dir)) {
      if(name.startsWith('assets/enemies/')||name.startsWith('assets/viewmodel/'))continue;
      if(!/\.(html|js|mjs|css|svg|wasm|json)$/.test(name)||name==='enemies.html')continue;
      files.push({name,folder:dir});
    }
  }
  files.sort((a,b)=>Number(a.name.endsWith('.glb'))-Number(b.name.endsWith('.glb')));
  const rows=[];
  const report={mode,stamp:new Date().toISOString(),rows};
  for(const {name,folder} of files) {
    const original=fs.readFileSync(path.join(folder,name));
    const cooked=(mode==='packed'||mode==='prepared')&&name.endsWith('.glb')
      ?verifiedModel(models,name,original):undefined;
    const source=cooked?.data??original;
    const {row}=compress(name,source,{cache:path.join(out,'cache'),brotli:(!name.endsWith('.glb')||
      process.env.BROTLI_GLBS==='1')&&(!name.endsWith('.png')||process.env.BROTLI_PNG==='1')});
    if(cooked) {
      row.restored=cooked.report.restored;
      row.compact=cooked.report.compact;
      row.rawSha=cooked.report.before;
    }
    row.original=original.length;
    rows.push(row);
    console.log(row.name,row.original,'→',row.raw,'→',row.wire,'verified');
    write(path.join(out,mode+'-pending.json'),report);
    globalThis.gc?.();
  }
  report.groups=totals(rows);
  write(path.join(out,mode+'.json'),report);
  fs.unlinkSync(path.join(out,mode+'-pending.json'));
  console.log('Completed',mode,rows.length,'files');
}
