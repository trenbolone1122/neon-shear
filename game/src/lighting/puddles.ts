/**
 * The gameplay query for settled petals and shoe contacts uses level zero
 * of the *same* two linear RGBA maps as the renderer. Neither a new noise
 * seed nor a colour readback is involved. Negative addresses wrap exactly
 * like RepeatWrapping and UV 0 is the seam, not the first texel centre.
 */
import { type District, type Section, type Solid, bank, bankOffset, localStation, localX } from '../world/blueprint';
import { floorKit,gutter,interiors } from '../world/concourse';
import { Skin } from '../world/fabricator';
import { isQuay,isOutfall } from '../world/paving';
import { isTransfer,brinkDepth,cassetteDepth } from '../world/transfer';

type Page={data:ArrayLike<number>;width:number;height:number};
type Fields={fields:{image:unknown};drops:{image:unknown}};
const smooth=(lo:number,hi:number,v:number)=>{
  const x=Math.max(0,Math.min(1,(v-lo)/(hi-lo)));
  return x*x*(3-2*x);
};
export function sampleByte(page:Page,u:number,v:number,lane:number) {
  const {width:w,height:h,data}=page;
  const x=(u-Math.floor(u))*w-.5,y=(v-Math.floor(v))*h-.5;
  const a=Math.floor(x),b=Math.floor(y),dx=x-a,dy=y-b;
  const x0=4*(a<0?w-1:a)+lane,x1=4*(a===w-1?0:a+1)+lane;
  const y0=4*w*(b<0?h-1:b),y1=4*w*(b===h-1?0:b+1);
  const bottom=data[x0+y0]*(1-dx)+data[x1+y0]*dx;
  const top=data[x0+y1]*(1-dx)+data[x1+y1]*dx;
  return (bottom*(1-dy)+top*dy)/255;
}

export function moisture(fields:Page,drops:Page,x:number,z:number,skin:Skin) {
  if(skin===Skin.Runoff) return .99;
  const macroR=sampleByte(fields,x*.061+.74,z*.061+.43,0);
  const macroB=sampleByte(fields,x*.061+.74,z*.061+.43,2);
  const metroR=sampleByte(fields,x*.29,z*.32,0);
  const metroB=sampleByte(fields,x*.29,z*.32,2);
  const metroA=sampleByte(fields,x*.29,z*.32,3);
  const structureR=sampleByte(fields,x*.815+.4,z*.813+.3,0);
  const structureB=sampleByte(fields,x*.815+.4,z*.813+.3,2);
  const wear=sampleByte(drops,x*1.36,z*1.36,3);
  const dirt=smooth(.47,.91,macroB*.48+metroR*.39+structureB*.26);
  const field=macroR*.416+metroA*.315+metroB*.113+structureR*.119+structureB*.091+wear*.048-dirt*.097;
  if(skin===Skin.Asphalt||skin===Skin.Road) return smooth(.471,.607,field);
  const pool=smooth(.455,.57,field);
  if(skin===Skin.Pavement) return pool;
  if(skin===Skin.Bank) return pool*.78+.142;
  return pool*.46;
}
type Floor={site:Section;kit:number;material:Skin;centre:number;
  siding?:Solid;cassettes?:Uint8Array;left?:number;right?:number};
const cell=(x:number,z:number)=>Math.floor(x/16)*32768+Math.floor(z/16);
/** The tread variations are drawn on a single runner collider. Resolve
 * once, by their actual placements, not by rerolling the seed per query.
 * A vent, a steel grating and a bank plate share a height but not a film. */
function transferSkin(floor:Floor,u:number,s:number) {
  const {site:q,cassettes}=floor;
  const fromExit=q.length-s-brinkDepth;
  if(!cassettes||fromExit<0)return Skin.Panel;
  const column=Math.floor((u+q.width*.5)*.5),row=Math.floor(fromExit/cassetteDepth);
  const k=cassettes[row*q.width*.5+column];
  if(k===undefined||k===255)return Skin.Panel;
  const x=u+q.width*.5-(2*column+1),z=fromExit-(row+.5)*cassetteDepth;
  if(Math.abs(x)>.9455||Math.abs(z)>cassetteDepth*.5-.047)return Skin.Panel;
  if(k===2)return x<.274?Skin.Grate:Skin.Rust;
  if(k===4)return z<-.22?Skin.Grate:Skin.Panel;
  if(k===3)return Skin.Serrated;
  if(k===5&&(Math.abs(Math.abs(x)-.749)<.102||
    Math.abs(x)<.507&&Math.abs(z+.574)<.081))return Skin.Panel;
  return Skin.Bank;
}
export function groundMask(city:District,pack:Fields) {
  const fields=pack.fields.image as Page,drops=pack.drops.image as Page;
  const grid=new Map<number,Floor[]>();
  function register(entry:Floor,cx:number,cz:number,hx:number,hz:number) {
    for(let ix=Math.floor((cx-hx)/16);ix<=Math.floor((cx+hx)/16);ix++) {
      for(let iz=Math.floor((cz-hz)/16);iz<=Math.floor((cz+hz)/16);iz++) {
        const key=ix*32768+iz;
        let list=grid.get(key);
        if(!list) grid.set(key,list=[]);
        list.push(entry);
      }
    }
  }
  for(const q of city.sections) {
    // The relief lanes run OUTSIDE the full width and across either
    // seam of a gap section, which itself has no floor. Index each
    // individual piece in its own frame, never bridge the relief jump.
    for(const o of q.solids)if(o.feature==='siding') {
      register({site:q,kit:-1,material:Skin.Grate,centre:0,siding:o},
        o.origin.x,o.origin.z,(Math.abs(o.c)*o.size.x+Math.abs(o.s)*o.size.z)*.5,
        (Math.abs(o.s)*o.size.x+Math.abs(o.c)*o.size.z)*.5);
    }
    const surface=q.solids.find(s=>s.feature==='surface'||s.feature==='bank'||s.feature==='riser');
    if(!surface) continue;
    const kit=floorKit(q);
    const material=kit>=0?interiors[kit].skin:isQuay(q)?Skin.Pavement:isTransfer(q)?Skin.Bank:
      surface.surface.kind==='grate'||surface.feature==='riser'?Skin.Grate:
      q.district===0?Skin.Road:Skin.Panel;
    const entry:Floor={site:q,kit,material,centre:gutter(q)};
    const half=q.type==='surf'?bank.span+bank.throat*.5+Math.abs(q.curve):q.width*.5;
    if(isTransfer(q)) {
      const n=Math.floor((q.length-brinkDepth)/cassetteDepth),cols=q.width*.5;
      const types=new Uint8Array(cols*n);types.fill(255);
      for(const p of city.props) {
        if(p.section!==q.id||p.type!=='tread')continue;
        const col=Math.floor((localX(q,p.origin.x,p.origin.z)+half)*.5);
        const row=Math.floor((q.length-brinkDepth-localStation(q,p.origin.x,p.origin.z))/cassetteDepth);
        types[row*cols+col]=p.variation;
      }
      entry.cassettes=types;
    }
    if(kit>=0) {
      const fascia=(width:number)=>{
        const n=Math.max(1,Math.round(width/(kit===0?1.31:1.914)));
        const dx=width/n;
        return Math.max(0,Math.min(n,Math.ceil(.96/dx-.5)))*dx;
      };
      entry.left=-half+fascia(half+entry.centre-1.087);
      entry.right=half-fascia(half-entry.centre-1.087);
    }
    register(entry,q.origin.x-q.s*q.length*.5,q.origin.z-q.c*q.length*.5,
      Math.abs(q.c)*half+Math.abs(q.s)*q.length*.5,Math.abs(q.s)*half+Math.abs(q.c)*q.length*.5);
  }
  function skin(x:number,z:number):Skin|undefined {
    const entries=grid.get(cell(x,z));
    if(!entries) return;
    for(let i=0;i<entries.length;i++) {
      const {site:q,kit,material,centre,siding}=entries[i];
      if(siding) {
        if(Math.abs(localX(siding,x,z))<=siding.size.x*.5&&
          Math.abs(localStation(siding,x,z))<=siding.size.z*.5)return Skin.Grate;
        continue;
      }
      const s=localStation(q,x,z);
      if(s<0||s>q.length) continue;
      const u=localX(q,x,z),h=q.width*.5;
      if(q.type==='surf') {
        const t=s/q.length*bank.cuts,j=Math.min(bank.cuts-1,Math.floor(t)),a=t-j;
        const dx=Math.abs(u-bankOffset(q,j/bank.cuts)*(1-a)-bankOffset(q,(j+1)/bank.cuts)*a);
        if(dx>bank.span+bank.throat*.5) continue;
        if(!isOutfall(q)) return Skin.Panel;
        return dx<bank.throat*.5?Skin.Runoff:Skin.Bank;
      }
      if(Math.abs(u)>h) continue;
      if(entries[i].cassettes)return transferSkin(entries[i],u,s);
      if(q.id===0) {
        if(Math.abs(u-1.38)<.365) return Skin.Grate;
        if(u>=-4.22&&u<=4.47) return Skin.Asphalt;
      }
      if(q.id===0&&(Math.abs(u+4.291)<.071||Math.abs(u-4.541)<.071))return Skin.Panel;
      if(q.id===2&&(Math.abs(u+2.72)<.435||Math.abs(u+5.591)<.071||
        Math.abs(u-3.881)<.071)) return Skin.Grate;
      if(kit>=0) {
        if(Math.abs(u-centre)<1.087) return Skin.Grate;
        const end=q.length%2*.5;
        if(Math.abs(u-centre)<=1.4935&&s>=end&&s<=q.length-end)return Skin.Serrated;
        if(u<entries[i].left!||u>entries[i].right!) return Skin.Panel;
      }
      return material;
    }
  }
  return (x:number,z:number)=>{
    if(!Number.isFinite(x)||!Number.isFinite(z)) return 0;
    const surface=skin(x,z);
    return surface===undefined?0:moisture(fields,drops,x,z,surface);
  };
}
