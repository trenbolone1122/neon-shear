/**
 * Optional code-only cut, not a general purpose incremental build.
 * The original release is never edited. The only permissible source
 * difference is literal camera-grid data inside the medium/low entries
 * of pictures. A geometry policy, simulation or common camera change
 * requires another full release, not an incremental exception.
 *
 * All 3 ledgers refer to the exact build, never to file timestamps.
 * The code-only Vite build deliberately has no public input, so even
 * approved assets cannot be silently re-encoded. Every physical chunk
 * gets its own byte comparison, including shared mip tails.
 */
import {createHash} from 'node:crypto';
import {createReadStream} from 'node:fs';
import {lstat,mkdir,readdir,readFile,rename,link,writeFile} from 'node:fs/promises';
import {resolve,join,dirname,basename,relative} from 'node:path';
import {createRequire} from 'node:module';
import {pathToFileURL} from 'node:url';
import {isDeepStrictEqual} from 'node:util';
import {verifyManifest,partPath} from '../../refs/kiln/cli/lib/split.mjs';

const ts=createRequire(resolve('game/package.json'))('typescript');
const table='game/src/perf/picture.ts';
const low=['medium','low'];
const exists=path=>lstat(path).then(()=>true,e=>{
  if(e.code!=='ENOENT')throw e;
  return false;
});
const json=async path=>JSON.parse(await readFile(path,'utf8'));
const hex=data=>createHash('sha256').update(data).digest('hex');
async function hash(path) {
  const h=createHash('sha256');
  for await (const b of createReadStream(path)) h.update(b);
  return h.digest('hex');
}
function must(ok,message) {
  if (!ok)throw Error(message);
}
function safe(item) {
  must(/^[A-Za-z0-9_.+\/-]+$/.test(item)&&
    item.split('/').every(p=>p.length>0&&p[0]!=='.'),'Bad release-relative name');
  return item;
}
async function readLedger(folder,kind) {
  const file=await json(join(folder,kind+'.json'));
  must(file.kind===kind&&file.digest===hex(JSON.stringify(file.items)),
    'Unverified '+kind+' ledger');
  must(file.items.length===file.files&&file.items.reduce((n,r)=>n+r.bytes,0)===file.bytes,
    'Wrong '+kind+' summary');
  const rows=new Map();
  for(const row of file.items) {
    safe(row.file);
    must(!rows.has(row.file)&&Number.isSafeInteger(row.bytes)&&row.bytes>=0&&
      /^[a-f0-9]{64}$/.test(row.sha256),'Invalid '+kind+' row');
    rows.set(row.file,row);
  }
  return {...file,rows};
}
async function matches(root,row) {
  const path=join(root,safe(row.file));
  const stat=await lstat(path);
  must(stat.isFile()&&!stat.isSymbolicLink()&&stat.size===row.bytes&&
    await hash(path)===row.sha256,'Wrong bytes: '+row.file);
}
async function walk(dir,at=dir,files=[]) {
  for(const item of await readdir(at,{withFileTypes:true})) {
    const full=join(at,item.name);
    safe(relative(dir,full));
    if(item.isDirectory()) await walk(dir,full,files);
    else if(item.isFile()) files.push(relative(dir,full));
    else throw Error('Unexpected link or device file in build');
  }
  return files.sort();
}
function assigned(node,name) {
  return ts.isPropertyAssignment(node)&&ts.isIdentifier(node.name)&&node.name.text===name;
}
function readValues(node,insideFog=false) {
  must(ts.isObjectLiteralExpression(node),'Expected a table literal');
  const result={};
  const allowed=insideFog?['width','height','layers']:
    ['surfaceSize','sun','work','fog','world','mirror','detail','ao','taps','field','veil','adaptive'];
  const entries=[...node.properties];
  if (!insideFog) {
    const first=entries.shift();
    must(first&&ts.isSpreadAssignment(first)&&ts.isIdentifier(first.expression)&&
      first.expression.text==='cameraOriginal','Camera inheritance changed');
  }
  for(const field of entries) {
    must(ts.isPropertyAssignment(field)&&ts.isIdentifier(field.name),
      'Nonliteral property or extra spread in a tier');
    const name=field.name.text,v=field.initializer;
    must(allowed.includes(name)&&!Object.hasOwn(result,name),'Unknown or repeated display setting');
    if (name==='fog') result[name]=readValues(v,true);
    else if(name==='adaptive') {
      must(v.kind===ts.SyntaxKind.TrueKeyword||v.kind===ts.SyntaxKind.FalseKeyword,
        'Adaptive setting is not a boolean literal');
      result[name]=v.kind===ts.SyntaxKind.TrueKeyword;
    } else {
      must(ts.isNumericLiteral(v)&&Number.isFinite(Number(v.text))&&Number(v.text)>=0,
        'Display value is not a nonnegative numeric literal: '+name);
      result[name]=Number(v.text);
    }
  }
  if(insideFog)must(allowed.every(k=>Number.isInteger(result[k])&&result[k]>0),'Invalid fog volume');
  return result;
}
function parseTable(source) {
  const ast=ts.createSourceFile('picture.ts',source,ts.ScriptTarget.ESNext,true,ts.ScriptKind.TS);
  must(!ast.parseDiagnostics.length,'Cannot parse quality table');
  const declarations=ast.statements.filter(d=>ts.isVariableStatement(d))
    .flatMap(d=>[...d.declarationList.declarations])
    .filter(d=>ts.isIdentifier(d.name)&&d.name.text==='pictures');
  must(declarations.length===1&&declarations[0].initializer,'No unique pictures definition');
  let root=declarations[0].initializer;
  while(ts.isAsExpression(root)||ts.isSatisfiesExpression(root)||ts.isParenthesizedExpression(root))
    root=root.expression;
  must(ts.isObjectLiteralExpression(root)&&root.properties.length===4,'Wrong quality table shape');
  for(const name of ['high','ultra']) {
    const ref=root.properties.find(item=>assigned(item,name))?.initializer;
    must(ref&&ts.isIdentifier(ref)&&ref.text==='cameraOriginal','Native graph changed');
  }
  const edits=[],settings={};
  for(const name of low) {
    const entry=root.properties.filter(o=>assigned(o,name));
    must(entry.length===1,'Expected exactly one '+name+' definition');
    const node=entry[0].initializer;
    const values=readValues(node);
    must(values.surfaceSize===(name==='medium'?2048:1024),'Laminate source changed');
    settings[name]=values;
    edits.push({start:node.getStart(ast),end:node.end,name});
  }
  // Remove precisely the two AST initializer extents, not arbitrary
  // text between "medium" and "low". Compare everything else verbatim.
  let remainder=source;
  for(const cut of edits.sort((a,b)=>b.start-a.start)) {
    remainder=remainder.slice(0,cut.start)+'<'+cut.name+'>'+remainder.slice(cut.end);
  }
  return {settings,remainder};
}
export function inspectChange(before,after) {
  const a=parseTable(before),b=parseTable(after);
  must(a.remainder===b.remainder,'Changed code outside the two lower-tier entries');
  const fields=[];
  for(const name of low) {
    const old=a.settings[name],next=b.settings[name];
    for(const property of new Set([...Object.keys(old),...Object.keys(next)])) {
      if(!isDeepStrictEqual(old[property],next[property]))fields.push(name+'.'+property);
    }
  }
  must(fields.length,'No lower-tier change to ship');
  return {file:table,fields,before:a.settings,after:b.settings,common:hex(a.remainder)};
}

export function checkRecipe(oldFiles,newFiles) {
  must(oldFiles.size===newFiles.size,'A source file was added or removed');
  const changed=[];
  for(const [key,row] of oldFiles) {
    const next=newFiles.get(key);
    must(next,'A source path was replaced: '+key);
    if(!isDeepStrictEqual(row,next)) changed.push(key);
  }
  must(changed.length===1&&changed[0]===table,'Unexpected source diff: '+changed.join(', '));
  return changed;
}

function printable(name) {
  return ['chunks.json','mark.svg'].includes(name)||
    /^assets\/(?:viewmodel|enemies)\/.+\.[a-f0-9]{24}\.p[0-9]+$/.test(name);
}
function codeName(file) {
  // Match exactly the Vite output format, retaining extension and the
  // entire logical name. Eight-character hashes may contain '-' or '_'.
  const match=/^(assets\/[^/]+)-[a-z0-9_-]{8}([.][a-z0-9]+)$/i.exec(file);
  must(match,'Unknown Vite artifact: '+file);
  return match[1]+match[2];
}
export function compareShell(oldFiles,nextFiles) {
  const heads=[oldFiles,nextFiles].map(available=>{
    const out=new Map();
    for(const row of available) {
      if(printable(row.file)||row.file==='index.html')continue;
      const key=codeName(row.file);
      must(!out.has(key),'Vite name collision: '+key);
      out.set(key,row);
    }
    return out;
  });
  const [before,after]=heads;
  must(before.size===after.size&&before.size>0,'Vite shell membership changed');
  const changed=[];
  for(const [key,row] of before) {
    const next=after.get(key);
    must(next,'Vite shell is missing '+key);
    if(isDeepStrictEqual(row,next))continue;
    must(key.endsWith('.js')&&row.file!==next.file&&row.sha256!==next.sha256,
      'A non-script asset changed or a mutable script name was reused: '+row.file);
    changed.push({key,before:row.file,after:next.file,old:row.bytes,bytes:next.bytes});
  }
  must(changed.some(e=>e.key==='assets/index.js'),'No new production script');
  return changed;
}
export function shellHtml(base,current,marker,changed) {
  must(/^webp(?:;4096(?:;2048(?:;1024)?)?)?$/.test(marker),'Unknown surface marker');
  const element='<meta name="shear-surfaces" content="'+marker+'">';
  must(base.split('shear-surfaces').length===2&&base.includes(element),
    'Original surface selection not intact');
  must(!current.includes('shear-surfaces')&&current.split('</head>').length===2,
    'Not an ordinary, unpatched build');
  const patched=current.replace('</head>',element+'\n</head>');
  let normalized=patched;
  for(const row of changed) normalized=normalized.replaceAll(row.after,row.before);
  must(normalized===base,'HTML changed beyond the regenerated code references');
  return patched;
}
async function fingerprintSet(root,names) {
  const items=[];
  for(const file of names) {
    const path=join(root,safe(file)),stat=await lstat(path);
    must(stat.isFile()&&!stat.isSymbolicLink()&&stat.size>0,'Empty shell asset');
    items.push({file,bytes:stat.size,sha256:await hash(path)});
  }
  return items;
}
async function writeOnce(path,record) {
  await writeFile(path,JSON.stringify(record,null,2)+'\n',{flag:'wx'});
}
async function prepare(base,id) {
  const stage=resolve('out/staging/rig_animator/release');
  const prev=join(stage,base),candidate=join(stage,id);
  const past=join(stage,'previous-'+id);
  const log=resolve('out/progress/rig_animator/wiring');
  const evidence=join(log,id);
  const [original,current,publicBefore,publicAfter,master,receipt]=await Promise.all([
    readLedger(prev,'recipe'),readLedger(candidate,'recipe'),readLedger(prev,'source'),
    readLedger(candidate,'source'),readLedger(prev,'master'),json(join(log,base,'package.json')),
  ]);
  must(publicBefore.digest===publicAfter.digest,'Public asset set is not identical');
  checkRecipe(original.rows,current.rows);
  await matches(past,original.rows.get(table));
  await matches(resolve('.'),current.rows.get(table));
  const adjustment=inspectChange(await readFile(join(past,table),'utf8'),await readFile(table,'utf8'));
  const root=resolve('game/dist');
  must(receipt.verified&&receipt.models==='all'&&receipt.through==='low'&&
    receipt.after.count===master.files&&receipt.after.bytes===master.bytes,
    'Not the accepted complete release');
  must(receipt.index.sha256===master.rows.get('chunks.json')?.sha256,'Manifest identity mismatch');
  must(receipt.headers.length===1&&receipt.headers[0].after===master.rows.get('index.html')?.sha256,
    'Published header receipt mismatch');
  const actual=await walk(root);
  must(isDeepStrictEqual(actual,[...master.rows.keys()].sort()),'Previous release inventory drifted');
  for(const row of master.items)await matches(root,row);
  const eligibility={ok:true,base,id,adjustment,source:publicAfter.digest,
    recipes:[original.digest,current.digest],baseDigest:master.digest};
  await writeOnce(join(evidence,'eligibility.json'),eligibility);
  console.log('Permitted lower-tier changes:',adjustment.fields.join(', '));
  return {stage,prev,candidate,past,log,evidence,master,receipt,root};
}
async function buildCode(folder) {
  const game=resolve('game');
  must(!await exists(folder),'Preserve the previous code-only build');
  const started=Date.now();
  const cwd=process.cwd();
  try {
    process.chdir(game);
    // Vite 8 does not accept --no-copyPublicDir on its CLI. Use the
    // installed official API with the ordinary pinned kiln() preset.
    const {build}=await import(pathToFileURL(join(game,'node_modules/vite/dist/node/index.js')).href);
    await build({root:game,mode:'production',configFile:join(game,'vite.config.ts'),
      logLevel:'warn',build:{outDir:folder,copyPublicDir:false,emptyOutDir:false}});
  } finally {process.chdir(cwd);}
  const names=await walk(folder);
  must(isDeepStrictEqual(await json(join(folder,'chunks.json')),{files:{}}),
    'Vite tried to generate new payloads');
  must(names.includes('index.html')&&names.every(f=>f==='index.html'||f==='chunks.json'||
    /^assets\/[^/]+$/.test(f)),'Unexpected public data in code-only build');
  return {ok:true,mode:'vite-code-only',ms:Date.now()-started,publicCopied:false,files:names.length,
    items:await fingerprintSet(folder,names)};
}
async function assemble(base,id) {
  must(resolve('.')==='/workspace/rig','Run release assembly on the private worker');
  must([base,id].every(k=>k&&/^[a-z0-9-]{1,34}$/.test(k))&&base!==id,'Two distinct IDs required');
  const {candidate,evidence,master,receipt,root}=await prepare(base,id);
  const folder=join(candidate,'rebuilt-code');
  const code=await buildCode(folder);
  await writeOnce(join(evidence,'build.json'),code);
  const changed=compareShell(master.items,code.items);
  const original=await readFile(join(root,'index.html'),'utf8');
  const fresh=await readFile(join(folder,'index.html'),'utf8');
  const html=shellHtml(original,fresh,receipt.marker,changed);
  const target=resolve('game/dist-'+id),pending=target+'.assembling';
  must(!await exists(target)&&!await exists(pending),'Protect prior build output');
  await mkdir(pending);
  const index=await json(join(root,'chunks.json'));
  const names=new Set(['mark.svg','chunks.json']);
  for(const [logical,compiled] of Object.entries(index.files)) {
    safe(logical);
    for(const [i,name] of compiled.parts.entries()) {
      must(name===basename(name)&&name.endsWith('.p'+i),'Unowned part');
      const path=safe(partPath(logical,name));
      must(printable(path)&&master.rows.has(path),'Missing sealed chunk');
      names.add(path);
    }
  }
  const immutable=master.items.filter(row=>printable(row.file));
  must(names.size===immutable.length&&immutable.every(r=>names.has(r.file))&&
    names.size===receipt.index.physicalParts+2,'Incomplete immutable set');
  // Two read-only snapshots can point to the exact same immutable inode.
  // Never run a transform, Vite, a writer or a writable pack on either.
  for(const {file} of immutable) {
    const path=join(pending,file);
    await mkdir(dirname(path),{recursive:true});
    await link(join(root,file),path);
  }
  for(const {file} of code.items) {
    if(file==='index.html'||file==='chunks.json')continue;
    const path=join(pending,file);
    await mkdir(dirname(path),{recursive:true});
    await link(join(folder,file),path);
  }
  await writeFile(join(pending,'index.html'),html,{flag:'wx'});
  const audit=verifyManifest(pending);
  must(audit.files===receipt.index.logical&&audit.problems.length===0,'Merged chunk verification failed');
  const final=await fingerprintSet(pending,await walk(pending));
  const MapFinal=new Map(final.map(row=>[row.file,row]));
  for(const row of immutable)
    must(isDeepStrictEqual(MapFinal.get(row.file),row),'Shipped bytes differ: '+row.file);
  for(const row of code.items) {
    if(row.file==='index.html'||row.file==='chunks.json')continue;
    must(isDeepStrictEqual(MapFinal.get(row.file),row),'Rebuilt code drift: '+row.file);
  }
  must(final.length===master.files,'Unexpected output count');
  const bytes=final.reduce((n,row)=>n+row.bytes,0);
  const immutableBytes=immutable.reduce((n,row)=>n+row.bytes,0);
  const delta=bytes-master.bytes;
  const next={...receipt,revision:'NSP1-confirmed-lower-tier-recut-v1',
    previous:{id:base,master:master.digest,index:receipt.index.sha256},
    before:{count:receipt.before.count,bytes:receipt.before.bytes+delta},
    after:{count:final.length,bytes},headers:[{name:'index.html',marker:receipt.marker,
      before:hex(fresh),after:hex(html)}]};
  await writeOnce(join(evidence,'package.json'),next);
  const comparison={ok:true,base,id,files:final.length,bytes,delta,immutableFiles:immutable.length,
    immutableBytes,physicalParts:immutable.length-2,unchangedMarker:receipt.marker,
    namedScripts:changed,manifest:receipt.index.sha256,output:hex(JSON.stringify(final))};
  await writeOnce(join(evidence,'reuse.json'),comparison);
  await rename(pending,target);
  console.log('Identical non-code bytes:',immutableBytes,'files:',immutable.length,
    'script changes:',changed.length,'total bytes:',bytes);
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href) {
  await assemble(process.argv[2],process.argv[3]);
}
