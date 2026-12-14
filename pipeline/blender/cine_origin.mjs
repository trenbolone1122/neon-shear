/** Release identity for route evidence, score checks, film and review.
 *
 * Packaging and receipt each read every physical byte. This smaller gate
 * is intentionally repeated per launch. A renamed directory, an edited
 * source script or a repeat build using a different entry cannot silently
 * share a release ledger. Content-named art is checked again by the cold
 * package and receipt audits, not re-read in each charged GPU lease.
 */
import {createHash} from 'node:crypto';
import {createReadStream} from 'node:fs';
import {readFile,lstat,readdir} from 'node:fs/promises';
import {resolve,relative,join} from 'node:path';
const sha=data=>createHash('sha256').update(data).digest('hex');
const must=(condition,description)=>{if(!condition)throw Error(description);};

async function physical(path,row) {
  const attrs=await lstat(path);
  must(attrs.isFile()&&!attrs.isSymbolicLink()&&attrs.size===row.bytes,
    'Release provenance: missing or changed '+row.file);
  const digest=createHash('sha256');
  for await(const block of createReadStream(path))digest.update(block);
  must(digest.digest('hex')===row.sha256,'Release provenance: different bytes in '+row.file);
}
function allowed(value) {
  return /^[a-zA-Z0-9_./+-]+$/.test(value)&&
    value.split('/').every(key=>key&&key[0]!=='.');
}
export function checkLedger(input,kind) {
  must(input?.kind===kind&&Array.isArray(input.items)&&input.items.length===input.files&&
    input.files>0&&input.digest===sha(JSON.stringify(input.items)),
    'Release provenance: broken '+kind+' ledger');
  const rows=new Map();
  let bytes=0;
  for(const row of input.items) {
    must(allowed(row.file)&&!rows.has(row.file)&&/^[a-f0-9]{64}$/.test(row.sha256)&&
      Number.isSafeInteger(row.bytes)&&row.bytes>=0,'Release provenance: unusable '+kind+' row');
    rows.set(row.file,row);
    bytes+=row.bytes;
  }
  must(bytes===input.bytes,'Release provenance: wrong '+kind+' byte count');
  return rows;
}
async function inventory(root,dir=root,items=[]) {
  for(const entry of await readdir(dir,{withFileTypes:true})) {
    const abs=join(dir,entry.name);
    if(entry.isFile())items.push(relative(root,abs));
    else if(entry.isDirectory())await inventory(root,abs,items);
    else throw Error('Release provenance: unexpected link in dist');
  }
  return items.sort();
}
export async function releaseIdentity() {
  must(resolve('.')==='/workspace/rig','Read the active recording release on the private worker');
  const snapshots=resolve('out/staging/rig_animator/release');
  const dist=resolve('game/dist');
  const ledger=async name=>JSON.parse(await readFile(join(snapshots,name+'.json'),'utf8'));
  const [master,source,recipe]=await Promise.all(['master','source','recipe'].map(ledger));
  const delivered=checkLedger(master,'master');
  const controls=checkLedger(recipe,'recipe');
  checkLedger(source,'source');
  const contents=await inventory(dist);
  must(contents.length===delivered.size&&contents.every(key=>delivered.has(key)),
    'Release provenance: static file set changed');
  let verified=0;
  for(const row of delivered.values()) {
    if(/\.[a-f0-9]{24}\.p[0-9]+$/.test(row.file))continue;
    await physical(join(dist,row.file),row);
    verified++;
  }
  must(verified+master.taggedParts===master.files&&delivered.has('index.html')&&
    delivered.has('chunks.json'),'Release provenance: incomplete game shell');
  const slate='out/staging/rig_animator/slates/all.json';
  const card='out/staging/rig_animator/route/card.json';
  must(controls.has(slate)&&controls.has(card)&&controls.has('pipeline/blender/cine_origin.mjs'),
    'Release provenance: missing camera or evidence scripts');
  let recipes=0;
  for(const row of controls.values()) {
    if(!row.file.startsWith('pipeline/')&&!row.file.startsWith('refs/kiln/cli/')&&
      row.file!==card&&row.file!==slate)continue;
    await physical(resolve(row.file),row);
    recipes++;
  }
  return {master:master.digest,source:source.digest,recipe:recipe.digest,
    page:delivered.get('index.html').sha256,index:delivered.get('chunks.json').sha256,
    slate:controls.get(slate).sha256,card:controls.get(card).sha256,
    files:master.files,bytes:master.bytes,parts:master.taggedParts,
    relativeNames:contents.length,checkedShell:verified,checkedControls:recipes};
}
