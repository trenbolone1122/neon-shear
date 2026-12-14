// Post-seal immutable release assembly. This transaction never writes in
// the input dist, public/, or the signed staging tree. The target must be
// a *new* folder. On failure no rename occurs. A failed .assembling folder
// is evidence and must be removed by its owner, never a fresh invocation.
//
// Run in game/ after a single normal production build and content.mjs:
// node --expose-gc ../pipeline/perf/pack.mjs <sealed> <target> <stage>
//   <external-receipt.json> <ultra|high|medium|low> <all|actors|original>
//
// "low" here means include all approved tiers through low. Ultra ALWAYS
// retains the exact 4K signal. No debug page or capture code is injected.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {atomic,compress,digest,enumerate,kind,managed,totals,verifiedModel,verifyEnvelope} from './wire.mjs';
const [input,target,staged,summary,through,models]=process.argv.slice(2);
assert.ok(input&&target&&staged&&summary&&through&&models,'Missing release assembly parameters');
const tiers=['ultra','high','medium','low'];
assert.ok(tiers.includes(through),'Specify lowest approved texture tier');
assert.ok(['all','actors','original'].includes(models),'Specify approved mesh set explicitly');
const edges=[4096,2048,1024].slice(0,tiers.indexOf(through));
const marker=['webp',...edges].join(';');
const from=path.resolve(input),to=path.resolve(target),stage=path.resolve(staged);
const root=to+'.assembling',proof=path.resolve(summary),publicRoot=path.resolve('public');
const inside=(a,b)=>a===b||a.startsWith(b+path.sep);
for(const name of [root,to,proof]) {
  assert.ok(!fs.existsSync(name),'Refusing to overwrite '+name);
  for(const directory of [from,stage,publicRoot])assert.ok(!inside(name,directory));
}
assert.ok(!inside(proof,to)&&!inside(proof,root)&&!inside(to,from)&&!inside(from,to));
assert.match(proof,/\.json$/);
const manifest='chunks.json';
const read=(base,key)=>fs.readFileSync(path.join(base,key));
const parse=(base,key)=>JSON.parse(read(base,key));
const hash=(base,key)=>digest(read(base,key));
const inputIndex=parse(from,manifest);
const imageProof=parse(stage,'webp/receipt.json');
assert.equal(imageProof.mode,'webp');
assert.equal(imageProof.maps.length,12);
const materialsDirectory=path.resolve(stage,'../laminate-results');
const arrays=edges.length?parse(stage,'repacked/arrays-receipts.json'):[];
const approved=edges.length?parse(materialsDirectory,'manifest.json'):undefined;
const names=Array.from(enumerate(from));
const inventory=base=>{
  const items=Array.from(enumerate(base)).map(item=>({item,bytes:fs.statSync(path.join(base,item)).size}));
  return {count:items.length,bytes:items.reduce((s,row)=>s+row.bytes,0)};
};
const report={revision:'NSP1-locked-base-v1',through,models,marker,rows:[],headers:[],
  before:inventory(from),originalIndex:digest(read(from,manifest))};
const tag=/\.([a-f0-9]{24})\.p(\d+)$/;
const safeRelative=k=>/^[a-zA-Z0-9_./-]+$/.test(k)&&!k.startsWith('/')&&!k.split('/').some(s=>!s||s==='.'||s==='..');
const checked=(folder,logical,parts,bytes)=>{
  assert.ok(safeRelative(logical),'Invalid logical path '+logical);
  assert.ok(Array.isArray(parts)&&parts.length>0);
  const buffers=parts.map((name,index)=>{
    assert.equal(path.basename(name),name);
    const found=name.match(tag);
    assert.ok(found&&Number(found[2])===index,'Invalid physical part order '+name);
    const result=read(folder,path.join(path.dirname(logical),name));
    assert.equal(digest(result).slice(0,24),found[1],'Incorrect part hash '+name);
    assert.ok(result.length>0&&result.length<=(folder===from?9:8)*1024*1024);
    return result;
  });
  const data=Buffer.concat(buffers);
  assert.equal(data.length,bytes,'Incorrect logical length '+logical);
  return data;
};

const sourceParts=new Set(),shippedParts=new Set(),files={},mapped=new Map();
const limit=8*1024*1024;
function emit(logical,wire,segments,alias) {
  assert.ok(safeRelative(logical)&&!Object.hasOwn(files,logical));
  const cuts=[...new Set([0,...segments,wire.length])].sort((a,b)=>a-b);
  assert.equal(cuts[0],0);assert.equal(cuts.at(-1),wire.length);
  const parts=[];
  for(let i=1;i<cuts.length;i++) {
    for(let start=cuts[i-1];start<cuts[i];start+=limit) {
      const part=wire.subarray(start,Math.min(start+limit,cuts[i]));
      assert.ok(part.length>0);
      const hash=digest(part);
      // The first piece is the unique KTX2 directory. Only identical
      // mip data may alias the same physical path, even when a hash has
      // already been seen. Every path keeps a contiguous .pN ordinal.
      const stem=alias&&parts.length?alias:path.posix.basename(logical);
      const name=stem+'.'+hash.slice(0,24)+'.p'+parts.length;
      const key=path.posix.dirname(logical)+'/'+name;
      if(shippedParts.has(key)) {
        assert.ok(alias&&parts.length);
        assert.ok(read(root,key).equals(part));
      } else {
        assert.ok(!fs.existsSync(path.join(root,key)));
        atomic(path.join(root,key),part);
        shippedParts.add(key);
      }
      parts.push(name);
    }
  }
  assert.ok(checked(root,logical,parts,wire.length).equals(wire));
  files[logical]={bytes:wire.length,parts};
  mapped.set(logical,digest(wire));
}
function unchanged(name,b) {
  return {name,group:kind(name),selected:'plain',raw:b.length,original:b.length,wire:b.length,
    gzip:b.length,sha:digest(b),wireSha:digest(b),exact:true};
}
function replaceImage(name,old) {
  const individual=path.basename(name,'.png');
  assert.match(individual,/^(alloy|carbon|ceramic)\.(base|normal|orm|wear)$/);
  const item=imageProof.maps.find(r=>r.map===individual);
  assert.ok(item);
  assert.equal(item.settings.mode,'webp');assert.equal(item.settings.method,6);
  assert.equal(item.settings.exact,true);
  assert.equal(item.input.sha256,digest(old));assert.equal(item.input.bytes,old.length);
  assert.equal(item.input.pixels,item.output.pixels);assert.match(item.output.pixels,/^[a-f0-9]{64}$/);
  const result=read(stage,'webp/'+individual+'.webp');
  assert.equal(item.output.sha256,digest(result));assert.equal(item.output.bytes,result.length);
  assert.equal(result.toString('ascii',12,16),'VP8L');
  assert.ok(result.length<old.length);
  const destination=name.replace(/\.png$/,'.webp');
  const row={...unchanged(destination,result),group:'laminates',original:old.length,input:name,
    selected:'lossless-webp',rawSha:item.input.sha256,pixels:item.input.pixels};
  emit('assets/'+destination,result,[]);
  return row;
}
function replaceFile(name,original) {
  if(/^enemies\/hero\/.+\.png$/.test(name))return replaceImage(name,original);
  if(!managed(name)) {
    assert.match(name,/\.png$/);
    emit('assets/'+name,original,[]);
    return unchanged(name,original);
  }
  const repack=name.endsWith('.glb')&&(models==='all'||models==='actors'&&name.startsWith('enemies/'));
  const cooked=repack?verifiedModel(path.join(stage,'repacked'),name,original):undefined;
  const input=cooked?.data??original;
  const {row,wire}=compress(name,input,{cache:path.join(stage,'wire/cache'),readonly:true});
  if(cooked) {
    row.restored=cooked.report.restored;
    row.compact=cooked.report.compact;
    const mandatory=name.startsWith('enemies/');
    if(mandatory)assert.equal(row.selected,'verified-gzip','Padded actor requires compressed transport');
  }
  row.original=original.length;
  row.rawSha=digest(original);
  row.repacked=!!cooked;
  emit('assets/'+name,wire,[]);
  // Verify the *actual part sequence*, not just in-memory encoder output.
  const cookedFile=files['assets/'+name];
  const restored=checked(root,'assets/'+name,cookedFile.parts,cookedFile.bytes);
  if(row.selected==='verified-gzip')verifyEnvelope(restored,input);
  else assert.ok(restored.equals(input));
  return row;
}

// Fail before creating the target if a sealed original has a different
// part layout, a stale tag, or no registered immutable part ownership.
for(const [logical,entry] of Object.entries(inputIndex.files)) {
  assert.ok(safeRelative(logical));
  assert.ok(/^assets\/(enemies|viewmodel)\//.test(logical),'Unexpected split file '+logical);
  for(const part of entry.parts) {
    assert.equal(path.basename(part),part);
    const physical=path.posix.dirname(logical)+'/'+part;
    assert.ok(!sourceParts.has(physical)&&names.includes(physical));
    sourceParts.add(physical);
  }
}
const pngCount=Object.keys(inputIndex.files).filter(k=>/^assets\/enemies\/hero\/.+\.png$/.test(k)).length;
assert.equal(pngCount,12,'Run content.mjs on the complete original assets before packing');
fs.mkdirSync(root,{recursive:true});
for(const name of names) {
  if(name===manifest||sourceParts.has(name))continue;
  assert.ok(!/^assets\/(enemies|viewmodel)\//.test(name),'Unindexed game data '+name);
  const data=read(from,name);
  if(name.endsWith('.html')) {
    const initial=data.toString('utf8');
    assert.ok(!initial.includes('shear-surfaces')&&initial.split('</head>').length===2);
    const patched=Buffer.from(initial.replace('</head>','<meta name="shear-surfaces" content="'+marker+'">\n</head>'));
    atomic(path.join(root,name),patched);
    report.headers.push({name,marker,before:digest(data),after:digest(patched)});
  } else {
    atomic(path.join(root,name),data);
    assert.equal(hash(root,name),digest(data));
  }
}
assert.ok(report.headers.some(h=>h.name==='index.html'));
for(const key of Object.keys(inputIndex.files).sort()) {
  const entry=inputIndex.files[key];
  const input=checked(from,key,entry.parts,entry.bytes);
  assert.equal(hash(publicRoot,key),digest(input),'Stale build differs from the frozen public asset '+key);
  const row=replaceFile(key.slice('assets/'.length),input);
  report.rows.push(row);
  console.log('Verified',row.name,row.original,'->',row.wire);
  globalThis.gc?.();
}

for(const pass of ['base','normal','orm','wear']) {
  if(!edges.length)break;
  const expected=approved.channels.find(r=>r.pass===pass);
  for(const input of expected.inputs) {
    const item=imageProof.maps.find(r=>r.map+'.png'===input.name);
    assert.equal(input.digest,item.input.sha256,'Compressed surface generation disagrees with the Ultra source');
  }
  // The start of the mip tail relative to each file's unique header is
  // invariant. Its end defines a shared boundary and therefore a set of
  // reusable file chunks, not range requests or redundant 4K downloads.
  const levels=edges.map(size=>{
    const record=arrays.find(v=>v.file===pass+'.'+size+'.ktx2');
    assert.ok(record?.verified&&record.zlevel>=19);
    assert.equal(record.before,expected.outputs[size].digest);
    assert.equal(record.raw,expected.outputs[size].gpuBytes);
    assert.equal(record.width,size);assert.equal(record.layers,3);
    return record;
  });
  for(const entry of levels) {
    const data=read(stage,'repacked/arrays/'+entry.file);
    assert.equal(data.length,entry.output);assert.equal(digest(data),entry.after);
    const boundaries=[entry.prefix,...levels.filter(t=>t.width<entry.width)
      .map(t=>entry.prefix+t.output-t.prefix)];
    const name='enemies/hero/'+entry.file;
    emit('assets/'+name,data,boundaries,pass+'.mips.ktx2');
    const row={...unchanged(name,data),original:0,selected:'approved-ktx2-zstd',
      source:entry.before,decodedBlocks:entry.raw,resolution:entry.width};
    report.rows.push(row);
  }
}
const indexData=Buffer.from(JSON.stringify({files})+'\n');
atomic(path.join(root,manifest),indexData);
const index=parse(root,manifest);
let references=0,bytes=0,largestPart=0;
for(const [key,entry] of Object.entries(index.files)) {
  const restored=checked(root,key,entry.parts,entry.bytes);
  assert.equal(digest(restored),mapped.get(key));
  bytes+=entry.bytes;references+=entry.parts.length;
  globalThis.gc?.();
}
let physical=0;
for(const part of shippedParts) {
  const size=fs.statSync(path.join(root,part)).size;
  physical+=size;largestPart=Math.max(largestPart,size);
}
report.groups=totals(report.rows);
report.after=inventory(root);
report.index={logical:Object.keys(index.files).length,references,physicalParts:shippedParts.size,
  bytes,physical,shared:bytes-physical,largestPart,sha256:digest(indexData)};
report.saved=report.before.bytes-report.after.bytes;
report.losslessOnly=report.rows.filter(r=>!r.resolution).reduce((s,row)=>s+row.wire,0);
report.originalPublic=report.rows.reduce((s,row)=>s+row.original,0);
assert.equal(report.rows.length,report.index.logical);
assert.ok(report.index.largestPart<=limit&&report.originalPublic>report.losslessOnly);
assert.ok(report.after.bytes>=report.index.physical);
report.verified=true;
atomic(proof,JSON.stringify(report,null,2)+'\n');
fs.renameSync(root,to);
console.log('Immutable release',JSON.stringify({marker,before:report.before,after:report.after,
  public:report.originalPublic,exact:report.losslessOnly,saved:report.saved,index:report.index}));
