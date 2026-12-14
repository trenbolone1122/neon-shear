/** Bind the two native, untouched Kiln CLI reports to the same master
 * as the browser and film. Never place a bootstrap script in game/dist.
 * The beginning and end of each call use separate immutable receipts. */
import {readFile,writeFile} from 'node:fs/promises';
import {resolve,join} from 'node:path';
import {createHash} from 'node:crypto';
import {isDeepStrictEqual} from 'node:util';
import {releaseIdentity} from './cine_origin.mjs';

const [phase,name,id]=process.argv.slice(2);
if(!['begin','end'].includes(phase)||!['probe','shoot'].includes(name)||
   !id||!/^[a-z0-9-]{1,48}$/.test(id)||resolve('.')!=='/workspace/rig')
  throw Error('Use a fresh private CLI evidence folder');
const folder=resolve('out/progress/rig_animator',id);
const first=join(folder,'start.json');
const current={name,id,release:await releaseIdentity()};
if(phase==='begin') {
  await writeFile(first,JSON.stringify(current,null,2)+'\n',{flag:'wx'});
} else {
  const prior=JSON.parse(await readFile(first,'utf8'));
  if(!isDeepStrictEqual(prior,current))throw Error('Distribution changed during CLI test');
  const buffer=await readFile(join(folder,name+'.json'));
  const result=JSON.parse(buffer.toString('utf8'));
  if(!result.ok)throw Error('CLI check failed');
  const sha256=createHash('sha256').update(buffer).digest('hex');
  await writeFile(join(folder,'finish.json'),JSON.stringify({...current,
    ok:true,bytes:buffer.length,sha256},null,2)+'\n',{flag:'wx'});
}
