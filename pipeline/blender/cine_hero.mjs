/** Before the RC: compare the approved in-game first-person art with
 * a private repack. This is not a claim that earlier UASTC baking is a
 * lossless representation of the original paintings. The test domain
 * is each *existing* GPU block, mesh, socket and animation binding.
 *
 * Stage candidate GLBs, after any outer transfer codec is unwrapped,
 * under out/staging/rig_animator/models/<set>/. On success a private,
 * hard-linked copy of the historical test harness points only its two
 * viewmodel entries at the candidates. Do not modify a published build.
 */
import {readFile,writeFile,mkdir,readdir,link,lstat,stat} from 'node:fs/promises';
import {join,dirname,resolve,relative} from 'node:path';
import {createHash} from 'node:crypto';
import {isDeepStrictEqual} from 'node:util';
import {ZSTDDecoder} from '../../game/node_modules/three/examples/jsm/libs/zstddec.module.js';
import {MeshoptDecoder} from '../../game/node_modules/three/examples/jsm/libs/meshopt_decoder.module.js';
import {verifyManifest,partPath} from '../../refs/kiln/cli/lib/split.mjs';

const [set]=process.argv.slice(2);
if (resolve('.')!=='/workspace/rig'||!set||!/^[a-z0-9-]{1,44}$/.test(set))
  throw new Error('Run on private worker with the repack set name');
const area=resolve('out/staging/rig_animator/models',set);
const receipt=resolve('out/progress/rig_animator','hero-'+set);
const source=resolve('game/public/assets/viewmodel');
const release=resolve('game/dist');
const plate=join(area,'private-fixture');
const actors=['arms.glb','nightglass.glb'];
const stats={set,ok:false,step:'initial',issues:[],models:[]};
const verdict=async()=>writeFile(join(receipt,'hero.json'),JSON.stringify(stats,null,2)+'\n');
const digest=bytes=>createHash('sha256').update(bytes).digest('hex');
const sum=object=>digest(JSON.stringify(object));
const assert=(ok,what)=>{if(!ok)throw new Error(what);};
const decoder=new ZSTDDecoder();
const u64=(b,offset)=>Number(b.readBigUInt64LE(offset));
const slice=(data,start,size)=>{
  assert(Number.isSafeInteger(start)&&Number.isSafeInteger(size)&&size>0&&start>=0&&
    start+size<=data.byteLength,'Outside GLB range');
  return data.subarray(start,start+size);
};
const printable=what=>String(what).split('\n')[0].replace(/[a-zA-Z0-9+/=_-]{40,}/g,'[identifier]').slice(0,180);

function texture(name,b) {
  const magic=[171,75,84,88,32,50,48,187,13,10,26,10];
  assert(magic.every((q,i)=>b[i]===q),'KTX2 image missing');
  const read=i=>b.readUInt32LE(i);
  const width=read(20),height=read(24),mips=read(40),mode=read(44);
  assert(read(12)===0&&read(16)===1&&!read(28)&&!read(32)&&read(36)===1,'Unexpected Basis texture type');
  assert(mips===Math.floor(Math.log2(Math.max(width,height)))+1,'Incomplete mip chain');
  assert(mode===0||mode===2,'Unexpected KTX compression scheme');
  const dfd=slice(b,read(48),read(52));
  assert(dfd[12]===166,'Expected a UASTC texture descriptor');
  const transfer=dfd[14];
  // KVD can carry orientation, swizzle and alpha convention. A change
  // to any of those is not equivalent even with identical block bytes.
  const metadata=read(60)?digest(slice(b,read(56),read(60))):null;
  const superdata=u64(b,72)?digest(slice(b,u64(b,64),u64(b,72))):null;
  const levels=[];
  for (let i=0;i<mips;i++) {
    const o=80+i*24,start=u64(b,o),size=u64(b,o+8),plain=u64(b,o+16);
    const w=Math.max(1,width>>i),h=Math.max(1,height>>i);
    assert(plain===Math.ceil(w/4)*Math.ceil(h/4)*16,'Invalid block footprint for '+name+' level '+i);
    const coded=slice(b,start,size);
    const bytes=mode===2?decoder.decode(coded,plain):coded;
    assert(bytes.byteLength===plain,'Short UASTC chain');
    levels.push({width:w,height:h,bytes:plain,digest:digest(bytes)});
  }
  return {name,width,height,mips,transfer,dfd:digest(dfd),metadata,superdata,levels};
}
function meshView(view,binary) {
  const ext=view.extensions?.EXT_meshopt_compression;
  if (!ext) {
    assert(view.buffer===0,'Uncompressed buffer points at fallback');
    return digest(slice(binary,view.byteOffset??0,view.byteLength));
  }
  assert(ext.buffer===0&&view.byteLength===ext.count*ext.byteStride,'Meshopt storage changed');
  const source=slice(binary,ext.byteOffset??0,ext.byteLength);
  const out=new Uint8Array(view.byteLength);
  MeshoptDecoder.decodeGltfBuffer(out,ext.count,ext.byteStride,source,ext.mode,ext.filter??'NONE');
  return digest(out);
}
async function survey(path,actor) {
  const linkInfo=await lstat(path);
  assert(linkInfo.isFile()&&!linkInfo.isSymbolicLink(),'Only plain GLB files are accepted');
  const bytes=await readFile(path);
  assert(bytes.toString('ascii',0,4)==='glTF'&&bytes.readUInt32LE(4)===2&&
    bytes.readUInt32LE(8)===bytes.byteLength,'GLB header');
  const offset=20+bytes.readUInt32LE(12);
  assert(bytes.readUInt32LE(16)===0x4e4f534a&&bytes.readUInt32LE(offset+4)===0x004e4942,
    'Missing JSON or binary section');
  const doc=JSON.parse(bytes.toString('utf8',20,offset));
  const data=slice(bytes,offset+8,bytes.readUInt32LE(offset));
  assert(data.length>=doc.buffers[0].byteLength&&data.length-doc.buffers[0].byteLength<4,'GLB alignment');
  assert(doc.extensionsRequired?.includes('EXT_meshopt_compression')&&
    doc.extensionsRequired.includes('KHR_texture_basisu')&&!doc.extensionsRequired.includes('KHR_mesh_quantization'),
    'Decoder extension contract');
  const maps=new Map(doc.images.map(i=>[i.bufferView,i]));
  const image=[],geometry=[];
  for (const [i,v] of doc.bufferViews.entries()) {
    const map=maps.get(i);
    if (map) {
      assert(map.mimeType==='image/ktx2'&&v.buffer===0,'Image changed container');
      image.push(texture(map.name,slice(data,v.byteOffset??0,v.byteLength)));
    } else {
      geometry.push({id:i,bytes:v.byteLength,stride:v.byteStride??0,target:v.target??0,digest:meshView(v,data)});
    }
  }
  const {buffers,bufferViews,asset,...layout}=doc;
  // The exporter name and internal offsets have no runtime identity.
  // Everything in the remaining glTF graph, including every accessor,
  // scene, winding, material/texture relationship, factor and skin, does.
  const primitives=doc.meshes.flatMap(m=>m.primitives);
  const count=primitives.reduce((n,p)=>n+doc.accessors[p.indices].count/3,0);
  const joints=doc.skins?.flatMap(s=>s.joints.map(i=>doc.nodes[i].name))??[];
  const sockets=doc.nodes.filter(n=>/^VM/.test(n.name??'')).map(n=>n.name);
  if (actor==='arms.glb') assert(count===4026172&&joints.length===64&&sockets.includes('VMRightGrip'),
    'Missing rig, palm or topology');
  if (actor==='nightglass.glb') assert(count===2135656,'Prop topology');
  return {bytes:bytes.length,digest:digest(bytes),layout,image,geometry,
    summary:{actor,count,primitives:primitives.length,joints:joints.length,sockets,
      maps:doc.images.length,levels:image.reduce((n,t)=>n+t.mips,0),
      materials:doc.materials.map(m=>m.name),meshViews:geometry.length,
      decodedBytes:geometry.reduce((n,m)=>n+m.bytes,0),topology:sum(geometry),texels:sum(image)}};
}
async function mount() {
  const index=JSON.parse(await readFile(join(release,'chunks.json'),'utf8'));
  // The historical study can have unreferenced, whole actor files
  // beside earlier split entries. Kiln always resolves a manifest
  // entry through its parts. Never propagate a stale whole-file
  // fallback to this test, or suppress any manifest-verifier errors.
  const replaced=new Set(['chunks.json',...Object.keys(index.files)]);
  const omitted=[];
  const assets=actors.map(p=>'assets/viewmodel/'+p);
  for (const path of assets) {
    replaced.add(path);
    for (const part of index.files[path]?.parts??[]) replaced.add(partPath(path,part));
  }
  async function mirror(dir) {
    const dest=join(plate,relative(release,dir));
    await mkdir(dest,{recursive:true});
    for (const e of await readdir(dir,{withFileTypes:true})) {
      const src=join(dir,e.name);
      const key=relative(release,src);
      if (replaced.has(key)) {
        if (Object.hasOwn(index.files,key)) {
          assert(e.isFile(),'Unexpected split fallback type');
          omitted.push({key,bytes:(await stat(src)).size});
        }
        continue;
      }
      if (e.isDirectory()) await mirror(src);
      else {
        assert(e.isFile(),'Unexpected non-file in historical fixture');
        await link(src,join(dest,e.name));
      }
    }
  }
  assert(!await stat(plate).catch(()=>false),'Use a fresh private fixture');
  await mirror(release);
  for (let idx=0;idx<actors.length;idx++) {
    const data=await readFile(join(area,actors[idx]));
    assert(digest(data)===stats.models[idx].candidate,'Candidate changed during test');
    const parts=[];
    for (let i=0,n=0;i<data.byteLength;i+=8388608,n++) {
      const piece=data.subarray(i,Math.min(data.length,i+8388608));
      const part=actors[idx]+'.'+digest(piece).slice(0,24)+'.p'+n;
      parts.push(part);
      await writeFile(join(plate,dirname(assets[idx]),part),piece,{flag:'wx'});
    }
    index.files[assets[idx]]={parts,bytes:data.length};
  }
  await writeFile(join(plate,'chunks.json'),JSON.stringify(index,null,2)+'\n',{flag:'wx'});
  const verified=verifyManifest(plate);
  assert(verified.problems.length===0,'Private split manifest: '+verified.problems.slice(0,2).join('; '));
  return {checked:verified.files,actors,omitted};
}
try {
  await mkdir(receipt,{recursive:true});
  await Promise.all([decoder.init(),MeshoptDecoder.ready]);
  for (const actor of actors) {
    stats.step=actor;
    const original=await survey(join(source,actor),actor);
    const candidate=await survey(join(area,actor),actor);
    const record={...original.summary,before:original.bytes,after:candidate.bytes,
      approved:original.digest,candidate:candidate.digest,layout:isDeepStrictEqual(original.layout,candidate.layout),
      samples:isDeepStrictEqual(original.image,candidate.image),indicesAndAttributes:isDeepStrictEqual(original.geometry,candidate.geometry),
      textures:original.image.map(t=>({name:t.name,width:t.width,height:t.height,transfer:t.transfer,
        mips:t.mips,levels:t.levels.map(l=>l.digest)}))};
    stats.models.push(record);
    console.log(actor,record.count,'triangles,',record.levels,'mip levels,',record.meshViews,'views, matches',
      record.layout,record.samples,record.indicesAndAttributes);
    await verdict();
    assert(record.layout&&record.samples&&record.indicesAndAttributes,'Candidate does not match '+actor);
  }
  stats.step='mount';
  stats.fixture=await mount();
  stats.step='verified';
  stats.ok=true;
} catch(error) {
  stats.issues.push(printable(error.message));
  process.exitCode=1;
} finally {
  await verdict();
  console.log('Hero verification',stats.ok,stats.step);
}
