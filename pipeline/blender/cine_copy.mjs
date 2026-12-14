/** Content comparison for the private recording master. The workload
 * never builds a second "nearly identical" copy for the film. Hash the
 * reviewed input, prepare a byte-identical source tree on the worker,
 * build there once, check that build and use the identical output here.
 *
 * Run only from the workspace root. Example:
 *  node pipeline/blender/cine_copy.mjs index recipe
 *  node pipeline/blender/cine_copy.mjs index source
 *  node pipeline/blender/cine_copy.mjs reuse source
 *  node pipeline/blender/cine_copy.mjs compare source
 *  node pipeline/blender/cine_copy.mjs compare recipe
 *  node pipeline/blender/cine_copy.mjs index master
 *  node pipeline/blender/cine_copy.mjs compare master
 */
import {createHash} from 'node:crypto';
import {createReadStream} from 'node:fs';
import {stat,lstat,readdir,readFile,writeFile,mkdir,rename,open,rm} from 'node:fs/promises';
import {resolve,join,relative,dirname,basename} from 'node:path';
import {partPath,verifyManifest} from '../../refs/kiln/cli/lib/split.mjs';

const [op,kind='source',rel]=process.argv.slice(2);
const workspace=resolve('.');
const worker=workspace==='/workspace/rig';
if (!worker&&workspace!=='/home/user/workspace') throw new Error('Outside the assigned project');
if (!['index','reuse','compare'].includes(op)||!['source','master','recipe'].includes(kind))
  throw new Error('Use index, reuse or compare followed by recipe, source or master');
if (op==='reuse'&&kind!=='source') throw new Error('Only old public assets can be reused');
if (rel&&rel!=='staged') throw new Error('Unknown mirror root');
const staging=resolve('out/staging/rig_animator/release');
const evidence=resolve('out/progress/rig_animator/wiring');
const base=kind==='recipe'?workspace:kind==='source'?resolve('game/public'):
  rel==='staged'?join(staging,'dist'):resolve('game/dist');
const ledger=join(staging,kind+'.json');
const scan=join(staging,kind+'-delta.json');
const old=resolve('game/dist');
await mkdir(staging,{recursive:true});
const have=async path=>lstat(path).then(f=>!f.isSymbolicLink()&&f.isFile(),()=>false);
const inside=(dir,item)=>{
  if (!/^[A-Za-z0-9_./+-]+$/.test(item)||item.startsWith('/')||
      item.split('/').some(part=>part.startsWith('.')||!part)) throw new Error('Invalid asset name');
  const file=resolve(dir,item);
  if (!file.startsWith(dir+'/')) throw new Error('File outside approved tree');
  return file;
};
const sum=async path=>{
  const handle=createHash('sha256');
  for await (const chunk of createReadStream(path)) handle.update(chunk);
  return handle.digest('hex');
};
async function list(base,path=base,out=[],omitDir='') {
  for (const entry of await readdir(path,{withFileTypes:true})) {
    const abs=join(path,entry.name);
    if (entry.isDirectory()) {
      if (abs!==omitDir) await list(base,abs,out,omitDir);
    }
    else if (entry.isFile()) {
      const key=relative(base,abs);
      inside(base,key);
      out.push(key);
    } else throw new Error('Non-file in build');
  }
  return out.sort();
}
async function fileNames() {
  if (kind!=='recipe') return list(base);
  // Freeze a CLOSED set. Do not copy a complete shared working folder,
  // an unrelated private fixture or anyone else's run directory. Every
  // script that may run on the worker is in this manifest too, including
  // the receiver, capture, scoring, browser and film inspection tools.
  const files=['game/index.html','game/package.json','game/package-lock.json',
    'game/tsconfig.json','game/kiln.config.json','game/vite.config.ts',
    'out/staging/rig_animator/route/card.json','out/staging/rig_animator/slates/all.json'];
  for (const folder of ['src','test','shots','vendor'])
    await list(base,resolve('game',folder),files);
  await list(base,resolve('refs/kiln/cli'),files);
  if (worker) {
    // The worker gets an empty pipeline. Enumerate the actual result;
    // an EXTRA file (including any symlink) also fails comparison.
    await list(base,resolve('pipeline'),files,resolve('pipeline/blender/node_modules'));
  } else {
    files.push(...['content','pack','wire','worker-audit'].map(n=>'pipeline/perf/'+n+'.mjs'));
    const delivery=[
      'cine_booth','cine_capture','cine_copy','cine_delta','cine_eyes','cine_fit','cine_hero','cine_inspect','cine_lens','cine_list','cine_match','cine_mix',
      'cine_origin','cine_plates','cine_press','cine_seal','cine_sign','cine_stamp','cine_tally',
      'district_browser','district_driver','district_host','district_input','district_stock',
      'door_register','foley_replay','frame_boundary','frame_reel',
      'graph_recorder','live_input','run_district','inspect_cadence',
    ];
    const shell=['cine_build','cine_receive','cine_recut','cine_snapshot','private_gate'];
    files.push(...delivery.map(n=>'pipeline/blender/'+n+'.mjs'),
      ...shell.map(n=>'pipeline/blender/'+n+'.sh'),
      'pipeline/blender/package.json','pipeline/blender/package-lock.json');
  }
  if(new Set(files).size!==files.length)throw Error('Duplicate entry in release recipe');
  return files.sort();
}
async function inventory() {
  const files=await fileNames();
  const catalog=[];
  for (const file of files) {
    const path=inside(base,file);
    const bytes=(await stat(path)).size;
    const sha256=await sum(path);
    catalog.push({file,bytes,sha256});
  }
  return catalog;
}
const digest=items=>createHash('sha256').update(JSON.stringify(items)).digest('hex');
async function auditTree() {
  if (kind!=='master') return {};
  const audit=verifyManifest(base);
  if (audit.problems.length) throw new Error('Split verification: '+audit.problems.join('; '));
  const parts=JSON.parse(await readFile(join(base,'chunks.json'),'utf8'));
  let references=0,totalBytes=0,physicalBytes=0,largestPart=0;
  const unique=new Map();
  for (const [name,record] of Object.entries(parts.files)) {
    totalBytes+=record.bytes;
    for (const [i,p] of record.parts.entries()) {
      const match=basename(p).match(/\.[a-f0-9]{24}\.p(\d+)$/);
      if (!match||Number(match[1])!==i||p!==basename(p)) throw new Error('Unexpected part for '+name);
      references++;
      const file=partPath(name,p);
      if (unique.has(file)) {
        const owner=unique.get(file);
        // Only the independently checked mip tail of a release surface
        // may be shared. Headers and meshes are never interchangeable.
        if (i===0||owner===name||!name.endsWith('.ktx2')||!owner.endsWith('.ktx2')||
            !/^(?:base|normal|orm|wear)\.mips\.ktx2\./.test(p)) {
          throw new Error('Unexpected cross-file part alias for '+name);
        }
        continue;
      }
      const size=(await stat(inside(base,file))).size;
      if (size<1||size>8*1024*1024) throw new Error('Bad release chunk size for '+name);
      largestPart=Math.max(largestPart,size);
      physicalBytes+=size;
      unique.set(file,name);
    }
  }
  if (!unique.size) throw new Error('Empty release manifest');
  return {splitFiles:audit.files,taggedParts:unique.size,partReferences:references,
    physicalBytes,logicalBytes:totalBytes,sharedBytes:totalBytes-physicalBytes,largestPart};
}
function summarize(catalog) {
  return {kind,files:catalog.length,bytes:catalog.reduce((a,v)=>a+v.bytes,0)};
}
async function matches(path,row) {
  if (!await have(path)) return false;
  if ((await stat(path)).size!==row.bytes) return false;
  return await sum(path)===row.sha256;
}
async function reconstruct(dst,parts,row) {
  if (!parts.length) return false;
  let bytes=0;
  for (const part of parts) {
    if (!await have(part)) return false;
    bytes+=(await stat(part)).size;
  }
  if (bytes!==row.bytes) return false;
  const temp=join(staging,'working-'+process.pid+'.part');
  const out=await open(temp,'wx',0o644);
  const check=createHash('sha256');
  let ready=false;
  try {
    for (const part of parts) {
      for await (const payload of createReadStream(part)) {
        check.update(payload);
        await out.writeFile(payload);
      }
    }
    await out.sync();
    ready=check.digest('hex')===row.sha256;
  } finally {
    await out.close();
    if (!ready) await rm(temp,{force:true});
  }
  if (!ready) return false;
  await mkdir(dirname(dst),{recursive:true});
  await rename(temp,dst);
  return true;
}
if (op==='index') {
  if (worker!==(kind==='master')) throw new Error('Wrong side for indexing');
  const items=await inventory();
  const info={...summarize(items),...await auditTree()};
  await writeFile(ledger,JSON.stringify({...info,digest:digest(items),items},null,2)+'\n');
  console.log('Reviewed inputs',JSON.stringify(info));
} else {
  if (worker===(kind==='master')) throw new Error('Wrong side for comparison');
  const expected=JSON.parse(await readFile(ledger,'utf8'));
  const {items}=expected;
  if (expected.kind!==kind||digest(items)!==expected.digest) throw new Error('Damaged manifest');
  const copy=op==='reuse';
  let previous={};
  if (copy&&kind==='source') previous=JSON.parse(await readFile(join(old,'chunks.json'),'utf8')).files;
  if (copy&&kind==='master') throw new Error('Use the worker build directly; do not rebuild a local master');
  const missing=[],changed=[],reused=[];
  for (const row of items) {
    const target=inside(base,row.file);
    if (await matches(target,row)) continue;
    if (copy) {
      const prior=previous[row.file];
      const parts=prior?prior.parts.map(part=>inside(old,partPath(row.file,part))):[inside(old,row.file)];
      if (await reconstruct(target,parts,row)) {
        reused.push(row.file);
        continue;
      }
    }
    if (await have(target)) changed.push(row.file);
    else missing.push(row.file);
  }
  const names=new Set(items.map(i=>i.file));
  const unexpected=(await fileNames()).filter(path=>!names.has(path));
  const remaining=new Set([...missing,...changed]);
  const deltaBytes=items.filter(i=>remaining.has(i.file)).reduce((n,item)=>n+item.bytes,0);
  const ok=!remaining.size&&!unexpected.length;
  const result={...summarize(items),ok,recovered:reused.length,deltaBytes,missing,changed,unexpected};
  if (ok) Object.assign(result,await auditTree());
  console.log('Compared',JSON.stringify(result));
  await writeFile(scan,JSON.stringify(result,null,2)+'\n');
  if (ok) {
    await mkdir(evidence,{recursive:true});
    await writeFile(join(evidence,kind+'-verified.json'),JSON.stringify({...result,
      digest:expected.digest,algorithm:'SHA-256 of every file including immutable chunks'},null,2)+'\n');
  } else if (!copy) process.exitCode=1;
}
