import {forgeAlloys} from '../lighting/foundry';
import {makeDistrict} from '../world/district';
import {groupMasters,masterKey,masterLevels,masterStates,pressMaster} from '../world/repertoire';
import {alloyBuffers,cast,type Casting,type Cut,type Lamina} from './forged';
import {pressSite} from './makePress';

export type Work={seed:number;lane:number;lanes:number};
export type Shipment=
  |{type:'site';id:number;pieces:Cut[]}
  |{type:'master';key:string;part:Casting}
  |{type:'alloy';packet:Lamina}
  |{type:'complete';sites:number;masters:number}
  |{type:'failed'};
const thread=self as unknown as {postMessage(v:Shipment,transfer?:Transferable[]):void;
  onmessage:(e:MessageEvent<Work>)=>void};

thread.onmessage=({data:{seed,lane,lanes}})=>{
  try {
    const city=makeDistrict(seed),groups=groupMasters(city);
    let ordinal=0,sites=0,masters=0;
    // Each lane visits the same immutable recipe list, but constructs
    // disjoint geometry. Lane zero spends part of its budget on the four
    // material stacks; reserve a smaller share of polygons for that lane.
    const cycle=lanes===1?[0]:lanes===2?[1,0,1,1]:[1,2,0,1,2,1,2];
    const mine=()=>cycle[ordinal++%cycle.length]===lane;
    const front=(id:number)=>city.sections[id].district<2;
    for(const early of [true,false]) {
      for(const site of city.sections) {
        if(front(site.id)!==early||!mine())continue;
        const transfers:Transferable[]=[];
        const pieces=pressSite(city,site).map(({part,...record})=>({...record,part:cast(part,transfers)}));
        thread.postMessage({type:'site',id:site.id,pieces},transfers);
        sites++;
      }
      for(const [name,placements] of groups) {
        if(placements.some(p=>front(p.section))!==early)continue;
        const item=placements[0];
        for(let state=0;state<masterStates(city,item);state++) {
          for(let lod=0;lod<masterLevels(item,state);lod++) {
            if(!mine())continue;
            const key=masterKey(name,state,lod);
            const transfers:Transferable[]=[];
            const part=cast(pressMaster(item,state,lod),transfers);
            thread.postMessage({type:'master',key,part},transfers);
            masters++;
          }
        }
      }
      if(early&&lane===0) {
        const packet=forgeAlloys(seed);
        thread.postMessage({type:'alloy',packet},alloyBuffers(packet));
      }
    }
    thread.postMessage({type:'complete',sites,masters});
  } catch {
    // Never publish partial state. A missing or invalid shipment causes
    // the coordinator to abandon the entire prefetch and use local recipes.
    thread.postMessage({type:'failed'});
  }
};
