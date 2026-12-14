/**
 * Service routes and street trades. Never attach the loom of a broken
 * lamp to the trim of an unrelated model, or allow a decorative prop
 * to inherit the condition of an adjacent breakable. Cuboids below are
 * measured in each of the two paired model's shared local coordinates.
 */
import {at,type District,type Frame,type Section,type Placement} from './blueprint';
import {locate,part,persistentPart,relative,setPiece,type Shape} from './landing';
import {quarter} from './hardware';
import type {SurfaceMaterial} from '../shared/contracts';

type Fitting={
  shape:Shape;
  trim:number;
  material:SurfaceMaterial;
  fixed?:Shape[];
  parts?:Shape[];
  drum?:boolean;
  power?:[cool:number,warm:number,x:number,y:number,z:number,watts:number,radius:number];
};
const footprints={
  neonStand:{shape:[0,1.091,0,.809,1.569,.432],trim:0x7198a3,material:'neon',
    fixed:[[0,.138,0,.897,.276,.713]],
    power:[0xff68ad,0xff612d,0,1.142,.271,10.4,4.18]},
  gardenLantern:{shape:[0,1.378,0,.758,.936,.758],trim:0x685a51,material:'glass',drum:true,
    fixed:[[0,.141,0,.609,.282,.609],[0,.561,0,.349,.787,.349]],
    power:[0xff698c,0xffac6d,0,1.164,.278,12.32,5.13]},
  counterGlass:{shape:[0,.345,0,1.528,.652,.092],trim:0x87abab,material:'glass'},
  dropLamp:{shape:[0,.015,0,.42,.461,.42],trim:0x86898b,material:'glass',drum:true,
    fixed:[[0,.542,0,.038,.546,.038]],
    power:[0xbaf6ff,0xff9456,0,-.114,0,6.8,3.149]},
  bottleRack:{shape:[0,.26,0,1.004,.521,.68],trim:0x335869,material:'glass'},
  grocer:{shape:[0,.168,0,1.168,.336,.798],trim:0x975c44,material:'plastic'},
  flowerPot:{shape:[0,.243,0,.639,.487,.639],trim:0x7c5851,material:'plastic',drum:true},
  tubeRail:{shape:[0,.931,0,2.338,.262,.182],trim:0x9cb0ba,material:'neon',
    fixed:[[-1.213,.557,0,.194,1.114,.233],[1.213,.557,0,.194,1.114,.233],
      [-1.213,.074,0,.337,.148,.392],[1.213,.074,0,.337,.148,.392]],
    power:[0x80d8ff,0xff5131,0,.969,.148,11.9,4.83]},
  junction:{shape:[0,.863,.372,1.014,1.124,.167],trim:0x8a5333,material:'energy',
    fixed:[[0,.721,0,1.144,1.442,.582],[0,.071,0,1.192,.142,.698]]},
  powerLead:{shape:[0,.456,.018,.656,.912,.84],trim:0x264356,material:'energy'},
  relayDrone:{shape:[0,.546,0,1.009,.814,.773],trim:0x996632,material:'metal',
    fixed:[[0,.079,0,.986,.158,.788]]},
  steamRiser:{shape:[0,.976,0,.556,1.372,.556],trim:0x996139,material:'metal',
    parts:[[0,.912,.393,.494,.49,.374]],fixed:[[0,.16,0,.739,.32,.751]]},
} satisfies Record<string,Fitting>;
export type Fixture=keyof typeof footprints;
function bolt(w:District,q:Section,f:Frame,name:Fixture,k:number) {
  const v:Fitting=footprints[name];
  const p=setPiece(w,q,f,name,k,v.trim,v.shape,'breakable',v.material,v.drum);
  if(v.fixed)for(const shape of v.fixed) {
    const o=persistentPart(w,p,shape);
    if(v.drum)o.shape='drum';
  }
  if(v.parts)for(const shape of v.parts)part(w,p,shape);
  if(v.power) {
    const [cool,warm,x,y,z,strength,range]=v.power;
    w.lamps.push({section:q.id,ownerId:p.ownerId,position:at(p,x,y,-z),tint:k?warm:cool,strength,range});
  }
  return p;
}
export function fixture(w:District,id:number,name:Fixture,x:number,s:number,k=0,yaw=0) {
  const q=w.sections[id];
  return bolt(w,q,locate(q,x,0,s,yaw),name,k);
}

function stall(w:District,q:Section,shop:Placement) {
  const k=shop.variation;
  // Customer leans over the food, not a wall of invisible glass over
  // the whole counter. Preserve an open hand-off hatch in the middle.
  bolt(w,q,relative(shop,k?-.81:.823,1.11,.67),'counterGlass',k);
  bolt(w,q,relative(shop,k?.878:-.878,2.039,.613),'dropLamp',k);
}

export function trades(w:District) {
  for(const p of w.props.filter(p=>p.type==='hawker'))stall(w,w.sections[p.section],p);
  const add=(q:number,name:Fixture,x:number,s:number,k=0,yaw=(x>0?-1:1)*quarter)=>
    fixture(w,q,name,x,s,k,yaw);
  add(0,'neonStand',-4.537,8.368,0,.546);
  add(0,'neonStand',-4.813,32.241,1,.814);
  add(0,'bottleRack',-4.968,27.796,0,.054);
  add(0,'grocer',-4.407,34.092,0,-.139);
  add(0,'powerLead',5.223,10.174);
  add(0,'junction',6.168,20.861);
  add(0,'tubeRail',4.238,22.13);
  add(2,'neonStand',-5.576,14.573,1,1.16);
  add(2,'bottleRack',-6.431,13.573,1,-.067);
  add(2,'grocer',-5.561,18.358,1,.064);
  add(2,'flowerPot',6.336,9.853);
  add(2,'gardenLantern',8.141,6.468,1);
  add(4,'relayDrone',4.141,4.732,0,-.741);
  add(8,'bottleRack',-4.057,8.871);
  add(8,'neonStand',-4.773,10.193,1,.718);
  add(8,'grocer',4.878,9.361);
  add(8,'flowerPot',4.054,13.311,1);
  add(14,'steamRiser',-5.729,4.644);
  add(14,'steamRiser',-5.731,5.662,1);
  add(14,'tubeRail',-5.688,8.519,1);
  add(14,'powerLead',5.963,8.616,1);
  add(14,'junction',5.927,6.39,1);
  add(16,'relayDrone',-6.243,12.197,1,1.058);
  for(const section of [22,30,36,76,79,81,83,85]) {
    for(const tree of w.props.filter(p=>p.type==='cherry'&&p.section===section)) {
      const k=tree.variation;
      const q=w.sections[section];
      bolt(w,q,relative(tree,-1.817,0,.634,.163),'gardenLantern',k%2);
      bolt(w,q,relative(tree,1.337,0,.991,-.197),'flowerPot',k%2);
      if(k!==1)bolt(w,q,relative(tree,1.913,0,.419,.641),'flowerPot',1-k%2);
    }
  }
}
