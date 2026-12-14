import type {District,Section} from '../world/blueprint';
import {Press} from '../world/fabricator';
import {sectionBase} from '../world/structure';
import {buildStreet,isQuay} from '../world/paving';
import {concourse,floorKit} from '../world/concourse';
import {cables} from '../world/suspension';
import {inductionWeb} from '../world/gate-kit';
import {finish,type Shape} from './forged';

/** One authoritative recipe shared by the worker and the fallback path.
 * This must remain in the original installation order: it is also the
 * capture order of emitting triangles in the sparse radiance field. */
export function pressSite(city:District,site:Section):Shape[] {
  const result:Shape[]=[];
  function submit(press:Press,name:string,reflect:boolean,shadow:boolean,y=0) {
    if(!press.count)return;
    result.push({name,section:site.id,reflect,shadow,y,part:finish(press)});
  }
  const batch=new Press();
  sectionBase(city,site,batch);
  cables(city,site,batch);
  submit(batch,site.name,false,true);
  for(const o of site.solids)if(o.feature==='ward') {
    const weave=new Press();
    inductionWeb(weave,o);
    submit(weave,site.name+' / induction span '+o.id,false,false);
  }
  if(isQuay(site)||floorKit(site)>=0) {
    const deck=new Press(),trim=new Press();
    if(isQuay(site))buildStreet(city,site,deck,trim);
    else concourse(city,site,deck,trim);
    submit(deck,site.name+' / water',true,false,site.origin.y);
    submit(trim,site.name+' / storm drains',false,true);
  }
  return result;
}
