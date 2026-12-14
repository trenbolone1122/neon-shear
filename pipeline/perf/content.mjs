// Static game payloads consumed only through Kiln's Assets. These use
// one content-named part below its ordinary split threshold. Do not
// rename browser-loaded files, entrypoints, the icon, shell or manifest.
// A temporarily missing mutable index would otherwise change the game
// paths, so only rewrite a finished, unpublished build with that index.
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import {pathToFileURL} from 'node:url';
const dirs=['assets/enemies','assets/viewmodel'];
const tagged=/\.([a-f0-9]{24})\.p(\d+)$/;
const id=bytes=>crypto.createHash('sha256').update(bytes).digest('hex').slice(0,24);
function* scan(root,rel) {
  for(const item of fs.readdirSync(path.join(root,rel),{withFileTypes:true})) {
    const name=rel+'/'+item.name;
    if(item.isDirectory())yield* scan(root,name);
    else if(item.isFile())yield name;
    else throw Error('Unrecognised payload path '+name);
  }
}
export function seal(root) {
  if(!path.isAbsolute(root))throw Error('A resolved game output folder is required');
  const dest=path.join(root,'chunks.json');
  if(!fs.statSync(dest).isFile()||!fs.statSync(path.join(root,'index.html')).isFile())
    throw Error('Missing game entrypoint or chunk index');
  const index=JSON.parse(fs.readFileSync(dest,'utf8'));
  const names=new Set();
  let bytes=0,large=0,files=0;
  for(const [relative,object] of Object.entries(index.files)) {
    if(!dirs.some(dir=>relative.startsWith(dir+'/')))continue;
    if(!object.parts?.length||!Number.isSafeInteger(object.bytes)||object.bytes<=0)
      throw Error('Empty payload '+relative);
    let actual=0;
    for(let i=0;i<object.parts.length;i++) {
      const part=object.parts[i],mark=part.match(tagged);
      const key=path.posix.dirname(relative)+'/'+part;
      if(!mark||+mark[2]!==i||path.posix.basename(part)!==part||names.has(key))
        throw Error('Unexpected part name '+key);
      const p=path.join(root,key),length=fs.statSync(p).size;
      if(length<=0||length>9*1024*1024)throw Error('Oversized part '+key);
      actual+=length;names.add(key);
    }
    if(actual!==object.bytes)throw Error('Payload lengths changed: '+relative);
    large++;bytes+=actual;
  }
  const change=[];
  for(const folder of dirs)for(const key of scan(root,folder)) {
    if(names.has(key))continue;
    if(Object.hasOwn(index.files,key)||tagged.test(key)||!/(?:\.json|\.bin|\.png|\.webp|\.ktx2|\.hdr|\.glb)$/i.test(key))
      throw Error('Unrecognised, duplicate or unowned payload '+key);
    const source=path.join(root,key);
    const size=fs.statSync(source).size;
    if(size<=0||size>9*1024*1024)throw Error('Expected a positive unsplit file '+key);
    const name=path.basename(key)+'.'+id(fs.readFileSync(source))+'.p0';
    const target=path.join(path.dirname(source),name);
    if(fs.existsSync(target))throw Error('Existing target '+name);
    change.push({source,target});
    index.files[key]={bytes:size,parts:[name]};
    files++;bytes+=size;
  }
  if(files) {
    const tmp=dest+'.assembling';
    fs.writeFileSync(tmp,JSON.stringify(index,null,2)+'\n',{flag:'wx'});
    const moved=[];
    try {
      for(const action of change) {
        fs.renameSync(action.source,action.target);moved.push(action);
      }
      fs.renameSync(tmp,dest);
    } catch(e) {
      for(const action of moved.reverse())fs.renameSync(action.target,action.source);
      if(fs.existsSync(tmp))fs.unlinkSync(tmp);
      throw e;
    }
  }
  return {existing:large,added:files,logical:large+files,bytes};
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href) {
  const dir=process.argv[2];
  if(!dir)throw Error('Missing finished static build path');
  console.log('Immutable payloads:',seal(path.resolve(dir)));
}
