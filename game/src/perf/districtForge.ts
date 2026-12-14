import type {GameContext} from 'kiln-engine';
import type {District} from '../world/blueprint';
import DistrictWorker from './districtWorker?worker&inline';
import type {Shipment,Work} from './districtWorker';
import {newForge,receive,alloyBuffers,type Forged} from './forged';
import {elapsedMs} from './elapsed';

type Context=GameContext<any,any,any>;
type Job={seed:number;output:Promise<Forged|undefined>;cancel():void};
const jobs=new WeakMap<Context,Job>();
export function beginDistrict(ctx:Context):void {
  if(jobs.has(ctx)||typeof Worker==='undefined')return;
  if(new URLSearchParams(location.search).get('forge')==='local')return;
  const seed=ctx.rng.fork('world').seed;
  const memory=(navigator as Navigator&{deviceMemory?:number}).deviceMemory??8;
  const threads=navigator.hardwareConcurrency||2;
  const lanes=memory<=4||threads<4?1:threads>=8?3:2;
  const start=elapsedMs();
  const group=new Set<Worker>();
  let deliver!:(value:Forged|undefined)=>void;
  const output=new Promise<Forged|undefined>(resolve=>{deliver=resolve;});
  let finished=false;
  const data=newForge();
  const close=(ok:boolean)=>{
    if(finished)return;
    finished=true;
    clearTimeout(limit);
    for(const worker of group)worker.terminate();
    group.clear();
    if(!ok) {
      data.sites.clear();data.masters.clear();data.alloy=undefined;
      ctx.log.warn('world','District prefetch unavailable; using local recipes');
    } else ctx.log.info('world','Received '+data.sites.size+' sites and '+data.masters.size+
      ' masters on '+lanes+' lanes in '+Math.round(elapsedMs()-start)+' ms');
    deliver(ok?data:undefined);
  };
  const limit=setTimeout(()=>close(false),90000); // kiln-allow: boot-only worker watchdog before fixed loop starts
  const job={seed,output,cancel:()=>close(false)};
  jobs.set(ctx,job);
  // Do not retain the job or transferred memory on the scope after the
  // consumer takes ownership. A failed boot still terminates every lane.
  ctx.scope.add(()=>release(ctx),'district / build workers');
  try {
    for(let lane=0;lane<lanes;lane++) {
      const worker=new DistrictWorker({name:'District press '+(lane+1)});
      group.add(worker);
      let sites=0,masters=0;
      worker.onerror=e=>{e.preventDefault();close(false);};
      worker.onmessageerror=()=>close(false);
      worker.onmessage=({data:part}:MessageEvent<Shipment>)=>{
        if(finished||!group.has(worker))return;
        try {
          switch(part.type) {
            case 'site':
              if(data.sites.has(part.id)||part.pieces.some(p=>p.section!==part.id))
                throw Error('Invalid district shipment');
              data.sites.set(part.id,part.pieces.map(({part,...misc})=>({...misc,part:receive(part)})));
              sites++;
              break;
            case 'master':
              if(data.masters.has(part.key))throw Error('Duplicate district master');
              data.masters.set(part.key,receive(part.part));masters++;
              break;
            case 'alloy':
              if(data.alloy||lane||part.packet.n!==2048)throw Error('Invalid district materials');
              alloyBuffers(part.packet);
              data.alloy=part.packet;
              break;
            case 'complete':
              if(sites!==part.sites||masters!==part.masters)throw Error('Short district shipment');
              worker.terminate();group.delete(worker);
              if(!group.size)close(!!data.alloy);
              break;
            default:close(false);
          }
        } catch {close(false);}
      };
      worker.postMessage({seed,lane,lanes} satisfies Work);
    }
  } catch {close(false);}
}
function release(ctx:Context) {
  const job=jobs.get(ctx);
  jobs.delete(ctx);
  job?.cancel();
}
/** No frame may ever depend on a worker message. Publish only when all
 * distant architecture and all casts have exactly the normal residency. */
export async function takeDistrict(ctx:Context,city:District):Promise<Forged|undefined> {
  const job=jobs.get(ctx);
  if(!job)return;
  if(job.seed!==city.seed){release(ctx);return;}
  const result=await job.output;
  jobs.delete(ctx);
  if(result?.sites.size!==city.sections.length||city.sections.some(s=>!result.sites.has(s.id)))return;
  return result;
}
