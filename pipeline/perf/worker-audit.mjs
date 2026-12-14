// page.addInitScript(installWorkerAudit), before navigation. This records
// acknowledgements and counters only. It never evaluates/rewrites the
// worker source, retains response payloads or serializes a fetched URL.
export function installWorkerAudit(){
  if(window.__workerAudit)return;
  const audit={origin:self.origin==='null'?'opaque':'document',secure:isSecureContext,
    gpu:!!navigator.gpu,adapters:[],mainInflates:0,mainWebp:0,mainBitmap:0,workers:[],contexts:[]};
  window.__workerAudit=audit;
  const mark=()=>Math.round(performance.now());
  for(const type of ['webglcontextlost','webglcontextrestored']) {
    document.addEventListener(type,event=>{
      audit.contexts.push({at:mark(),type,game:event.target?.id==='game'});
    },{capture:true});
  }
  const prototype=window.GPU?.prototype;
  if(prototype?.requestAdapter) {
    const request=prototype.requestAdapter;
    prototype.requestAdapter=function(...args) {
      const row={at:mark(),available:null,described:false,fallback:false};
      audit.adapters.push(row);
      const result=Reflect.apply(request,this,args);
      result.then(adapter=>{
        row.available=!!adapter;
        row.described=!!adapter?.info?.description;
        row.fallback=adapter?.info?.isFallbackAdapter===true;
      },()=>{row.failed=true;});
      return result;
    };
  }
  if(window.DecompressionStream)window.DecompressionStream=new Proxy(window.DecompressionStream,{
    construct(t,args,s){
      if(args[0]==='gzip')audit.mainInflates++;
      return Reflect.construct(t,args,s);
    }
  });
  if(window.createImageBitmap) {
    const bitmap=window.createImageBitmap;
    window.createImageBitmap=function(...args){
      audit.mainBitmap++;
      if(args[0]?.type==='image/webp')audit.mainWebp++;
      return Reflect.apply(bitmap,this,args);
    };
  }
  if(!window.Worker)return;
  window.Worker=new Proxy(window.Worker,{
    construct(t,args,s) {
      const requested=String(args[1]?.name??'');
      const family=/^Warden fabrication$/.test(requested)?'chassis':
        /^Warden . material arrays$/.test(requested)?'material':
        /^District press [1-9]$/.test(requested)?'district':
        requested==='Unpack immutable game assets'?'inflate':'other';
      const row={family,start:mark(),blob:String(args[0]).startsWith('blob:'),
        module:args[1]?.type==='module',sent:0,messages:0,failed:0,signals:{},
        decodedBytes:0,restored:0,late:0,relative:0,stopped:0};
      audit.workers.push(row);
      let worker;
      try {worker=Reflect.construct(t,args,s);}
      catch(error){row.failed++;row.rejected=true;throw error;}
      const submit=worker.postMessage;
      worker.postMessage=function(...values) {
        row.sent++;
        if(family==='chassis'&&!values[0]?.initial) {
          row.late++;
          if(!/^https?:\/\//.test(values[0]?.base))row.relative++;
        }
        return Reflect.apply(submit,this,values);
      };
      const terminate=worker.terminate;
      worker.terminate=function(...values){
        row.stopped=mark();
        return Reflect.apply(terminate,this,values);
      };
      const count=s=>row.signals[s]=(row.signals[s]??0)+1;
      worker.addEventListener('error',()=>{row.failed++;count('error');});
      worker.addEventListener('messageerror',()=>{row.failed++;count('messageerror');});
      worker.addEventListener('message',event=>{
        const r=event.data;
        row.messages++;
        if(r?.error||r?.type==='failed'||r?.ready===false){row.failed++;count('failure');return;}
        if(family==='inflate'&&r?.data?.byteLength) {
          row.restored+=r.data.byteLength;count('restored');
        } else if(family==='chassis'&&r?.shell) {
          row.decodedBytes+=r.wireBytes??0;count('shell');
        } else if(family==='material'&&r?.pixels?.byteLength) {
          row.decodedBytes+=r.pixels.byteLength;count('surface');
        } else if(family==='district'&&['alloy','master','site','complete'].includes(r?.type))count(r.type);
        else if(r?.ready===true)count('ready');
        else if(r?.type==='transcode')count('transcode');
        else count('other');
      });
      return worker;
    }
  });
}

export function workerSummary(audit){
  const {workers,...head}=audit;
  const groups={};
  for(const row of workers) {
    const group=groups[row.family]??={n:0,blobs:0,failed:0,sent:0,messages:0,late:0,relative:0,decodedBytes:0,restored:0,signals:{}};
    group.n++;if(row.blob)group.blobs++;
    for(const field of ['failed','sent','messages','late','relative','decodedBytes','restored'])
      group[field]+=row[field];
    for(const [key,n] of Object.entries(row.signals))group.signals[key]=(group.signals[key]??0)+n;
  }
  return {...head,groups};
}
