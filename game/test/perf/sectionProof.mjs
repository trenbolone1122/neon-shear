// Independent full-resolution cross-check. One role at a time so the
// audit does not hold six decoded copies of the input in a CI process.
// This is a pure CPU test. Do not compare its Node times to native RAF.
import {readFile,writeFile,mkdir} from 'node:fs/promises';
import path from 'node:path';
import {createRequire} from 'node:module';
import {createHash} from 'node:crypto';
import {fileURLToPath} from 'node:url';
import {opening,resting} from './sectionPoses.mjs';
const check=process.argv[2]==='--check';
const here=fileURLToPath(new URL('../../',import.meta.url));
const root=check?here:path.resolve(process.env.GAME||here);
const round=x=>+x.toFixed(3);
function distribution(values) {
  const sorted=values.slice().sort((a,b)=>a-b),n=sorted.length;
  const q=f=>round(sorted[Math.ceil(f*n)-1]);
  return {avg:round(sorted.reduce((a,b)=>a+b,0)/n),p50:q(.5),p95:q(.95),p99:q(.99),max:q(1)};
}
const req=createRequire(path.join(root,'package.json'));
const {createServer}=await import(req.resolve('vite'));
const {GLTFLoader}=await import(req.resolve('three/addons/loaders/GLTFLoader.js'));
const {MeshoptDecoder}=await import(req.resolve('three/addons/libs/meshopt_decoder.module.js'));
const {Vector3,BufferAttribute,Quaternion,Matrix4}=await import(req.resolve('three/webgpu'));
function referencePoses(rig,spec) {
  const rotation=rows=>new Quaternion().setFromRotationMatrix(new Matrix4().set(
    rows[0],rows[1],rows[2],rows[3],rows[4],rows[5],rows[6],rows[7],
    rows[8],rows[9],rows[10],rows[11],0,0,0,1)).normalize();
  const root=rows=>new Vector3(rows[3],rows[7],rows[11]);
  const fromRoot=root(resting.root),toRoot=root(opening.root);
  const bones=spec.joints.map(({name,p},id)=>({
    id,root:name==='root',position:new Vector3().fromArray(p),
    q0:name in opening?rotation(resting[name]):new Quaternion(),
    q1:name in opening?rotation(opening[name]):new Quaternion(),
  }));
  return t=>{
    for(const bone of bones) {
      const frame=rig.origins[bone.id];
      if(bone.root)frame.p.lerpVectors(fromRoot,toRoot,t);
      else frame.p.copy(bone.position);
      frame.q.slerpQuaternions(bone.q0,bone.q1,t);
    }
  };
}
const dest=check?null:path.resolve(process.argv[2]||'out/progress/perf_optimizer/section');
const steps=check?38:Number(process.argv[3]??38);
const server=await createServer({root,configFile:false,logLevel:'error',appType:'custom',
  optimizeDeps:{noDiscovery:true},server:{middlewareMode:true,hmr:false,ws:false,watch:null}});
const bytes=view=>Buffer.from(view.buffer,view.byteOffset,view.byteLength);
const read=name=>readFile(path.join(root,'public/assets/enemies',name));
const points=['segments','triangles','islands','clipped','tested','overflow',
  'openBands','area','stitches','largestStitch','sides'];
try {
  const {Joints}=await server.ssrLoadModule('/src/enemies/joints.ts');
  const {roleNames,buildIslands,validate,SECTION_BLOCK}=await server.ssrLoadModule('/src/enemies/data.ts');
  const {Sections,pullPlane,SECTION_CAPACITY}=await server.ssrLoadModule('/src/combat/section.ts');
  const {prepareSectionBatch,withSectionBatch}=await server.ssrLoadModule('/src/perf/sectionBatch.ts');
  const {MotionBank,LocalPose,Travel,released}=await server.ssrLoadModule('/src/enemies/capture.ts');
  // Exercise the production constructor and its normal data path. The
  // only replacement is a file reader for the asset manager's HTTP GET.
  // Never read a stale trial build from the reporting directory.
  const binary=await readFile(path.join(root,'src/perf/section-kernel.wasm'));
  const assets={async bytes(url) {
    if(!url.includes('section-kernel.wasm')) throw Error('Unexpected kernel URL');
    return binary;
  }};
  const digest=createHash('sha256').update(binary).digest('hex');
  const loader=new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
  if (dest) await mkdir(dest,{recursive:true});
  const mandatory=['blade','gunner','leaper','sniper','shield','brute'];
  if(check&&mandatory.some(role=>!roleNames.includes(role))) throw Error('One or more roles are missing');
  const report=[];
  async function audit(role) {
    const spec=JSON.parse(await read(role+'.json'));
    const file=await read(spec.meshes[0].name);
    const glb=await loader.parseAsync(file.buffer.slice(file.byteOffset,file.byteOffset+file.byteLength),'');
    const geo=glb.scene.children[0].geometry,attr=geo.getAttribute('position');
    const raw=new Float32Array(3*attr.count);
    for (let i=0;i<attr.count;i++) {
      raw[i*3]=attr.getX(i)*1.25;
      raw[i*3+1]=attr.getY(i)*1.25+1;
      raw[i*3+2]=attr.getZ(i)*1.25;
    }
    geo.setAttribute('position',new BufferAttribute(raw,3));
    const original=buildIslands(raw,geo.index.array,geo.getAttribute('_kit').array,
      glb.parser.json.meshes[0].extras.spans,spec.joints.length,spec.materials);
    const kit={spec,islands:original,index:validate(spec,role),geometry:[geo]};
    const reference=new Sections();
    const start=performance.now();
    const batch=await prepareSectionBatch(assets,[kit],1,SECTION_CAPACITY,SECTION_BLOCK);
    if(!batch) throw Error('Unexpected JS fallback at load: '+role);
    const trial=withSectionBatch(batch,()=>new Sections());
    if (trial.positions.buffer!==kit.islands.p.buffer||trial.details.buffer!==trial.positions.buffer||
        trial.point.array!==trial.positions||trial.slice.array!==trial.details||
        batch.take(trial.capacity)) throw Error('Surface reservation: '+role);
    const invoke=batch.intersect;
    let native=0;
    batch.intersect=function(...args) {
      const n=invoke.apply(this,args);
      if(n===undefined) throw Error('Silent fallback during a cut: '+role);
      native++;
      return n;
    };
    const prepareMs=performance.now()-start;
    if (geo.index.array!==kit.islands.indices||geo.attributes.position.array!==kit.islands.p)
      throw Error('Geometry no longer aliases the survey');
    for(const key of Object.keys(original)) {
      if(!bytes(original[key]).equals(bytes(kit.islands[key]))) throw Error('Moved bytes changed '+role+'/'+key);
    }
    const rig=new Joints(),heading=3.3;
    rig.setup(kit,new Vector3(1.1,0,-27.14),Math.PI+heading);
    const setReference=referencePoses(rig,spec);
    const anchor=new Vector3(),normal=new Vector3(),up=new Vector3(0,1,0);
    const planes=Array.from({length:rig.count},()=>({x:0,y:0,z:0,w:0}));
    const candidates=spec.joints.filter(j=>j.hurt!=null);
    const cuts=[
      ['waist',[0,.236,.109],[.384,.881,.223]],
      ['waist',[0,.163,.071],[.67,.768,.348]],
      ['waist',[0,.188,.025],[.156,.996,.172]],
      ['head',[.019,.115,.073],[-.81,.61,.21]],
      ['core',[0,.023,-.07],[-.424,.85,-.386]],
      ['root',[-.026,-.022,.052],[-.131,.852,.462]],
    ];
    for(let j=0;j<steps;j++) {
      const joint=candidates[(j*43+1)%candidates.length];
      cuts.push([joint.name,joint.hurt.slice(0,3),[Math.sin(j*.442),Math.cos(j*.31),Math.sin(j*.884)]]);
    }
    // Retain all 44 original poses. When a motion bank is actually
    // released, also slice real interpolated poses between capture keys.
    // There is no optional skip for a missing declared bank or track.
    const baseline=cuts.length;
    if (released.includes(role)) {
      const manifest=JSON.parse(await read(role+'.motion.json'));
      kit.motion=new MotionBank(spec,manifest,await read(role+'.motion.bin'));
      const names=['walk','run','turnL90','attackA','stagger','parry'];
      for(let i=0;i<names.length;i++) {
        const clip=kit.motion.get(names[i]);
        const frame=Math.floor(clip.duration*60*(.31+i*.063));
        const t=Math.min((frame+.375)/60,.97*clip.duration);
        if(!(t>0&&t<clip.duration)) throw Error('No interior sample for '+role+'/'+names[i]);
        cuts.push([...cuts[i],{clip,t}]);
      }
    }
    const pose=new LocalPose(rig.count),travel=new Travel();
    const referenceDigest=createHash('sha256'),trialDigest=createHash('sha256');
    const signs=[new Uint32Array(rig.count*2),new Uint32Array(rig.count*2)];
    const execute=mode=>{
      const cut=mode?trial:reference;
      cut.clear();
      const at=performance.now();
      for(let i=0;i<rig.count;i++) {
        const before=native;
        const n=cut.add(mode?kit.islands:original,i,planes[i],i,i+32);
        if (native-before!==mode) throw Error('Incorrect dispatch: '+role+'/'+i);
        signs[mode][2*i]=n;
        signs[mode][2*i+1]=cut.sides;
      }
      return +(performance.now()-at).toFixed(5);
    };
    const samples=[];
    let totalBytes=0;
    for (let j=0;j<cuts.length;j++) {
      const [joint,offset,axis,capture]=cuts[j];
      setReference(j<6?0:Math.abs(Math.sin(j*.554)));
      if (capture) {
        capture.clip.sample(capture.t,pose);
        pose.apply(rig);
        capture.clip.travel(capture.t,travel);
        rig.foot.set(1.1+travel.x*rig.size,0,-27.14+travel.z*rig.size);
        rig.yaw=Math.PI+heading+travel.yaw;
      }
      rig.build();
      rig.point(joint,anchor,...offset);
      normal.fromArray(axis).normalize().applyAxisAngle(up,heading);
      for(let i=0;i<rig.count;i++) pullPlane(rig.origins[i].skin,anchor,normal,planes[i]);
      const first=execute(j&1),second=execute(1-(j&1));
      for (const key of points) if(!Object.is(reference[key],trial[key]))
        throw Error([role,j,joint,key,reference[key],trial[key]].join(' '));
      if (!bytes(signs[0]).equals(bytes(signs[1]))) throw Error('Per-joint signs changed');
      for (const [key,n] of [['positions',18*trial.triangles],['details',24*trial.triangles],['groups',8]]) {
        const a=bytes(reference[key].subarray(0,n)),b=bytes(trial[key].subarray(0,n));
        if (!a.equals(b)) {
          const byte=a.findIndex((v,i)=>v!==b[i]);
          throw Error([role,j,joint,key,'different byte',byte].join(' '));
        }
        referenceDigest.update(a);trialDigest.update(b);totalBytes+=a.length;
      }
      samples.push({j,joint,motion:capture?.clip.name,time:capture?.t,
        referenceMs:j&1?second:first,trialMs:j&1?first:second,
        triangles:trial.triangles,segments:trial.segments,tested:trial.tested,open:trial.openBands,
        overflow:trial.overflow,stitches:trial.stitches});
    }
    const result={role,prepareMs,arenaBytes:batch.bytes,streamBytes:batch.dataBytes,
      equalBytes:totalBytes,referenceDigest:referenceDigest.digest('hex'),trialDigest:trialDigest.digest('hex'),
      cuts:samples.length,baseline,motion:samples.length-baseline,native,
      coldMs:[samples[0].referenceMs,samples[0].trialMs],
      reference:distribution(samples.map(q=>q.referenceMs)),trial:distribution(samples.map(q=>q.trialMs)),
      open:samples.reduce((a,v)=>a+v.open,0),overflow:samples.reduce((a,v)=>a+v.overflow,0)};
    if (result.native!==result.cuts*rig.count||result.referenceDigest!==result.trialDigest||
        result.overflow||result.open||!samples.some(s=>s.triangles>0)||
        (check&&(baseline!==44||result.motion!==(released.includes(role)?6:0)))) {
      throw Error('Section verification failed for '+role+': '+JSON.stringify(result));
    }
    if (dest) {
      await writeFile(path.join(dest,role+'.json'),JSON.stringify({digest,result,samples},null,2));
      console.log(role,result.cuts,'cuts, bytes',totalBytes,'cold',result.coldMs,'avg',result.reference.avg,result.trial.avg);
    }
    reference.dispose();trial.dispose();geo.dispose();
    return result;
  }
  for(const role of (!check&&process.argv.length>4?process.argv.slice(4):roleNames)) {
    if (!roleNames.includes(role)) throw Error('Unknown role');
    report.push(await audit(role));
    globalThis.gc?.();
  }
  if (dest) await writeFile(path.join(dest,'proof.json'),JSON.stringify({digest,steps,report},null,2));
  else console.log(JSON.stringify({digest,steps,report,released}));
} finally {await server.close();}
