/**
 * Parametric fabric is shared by the press and the drainage survey.
 * Author in the bay's own local +Z (out from the wall); only at the
 * outlet do we convert to the route's forward-station convention. Thus
 * turning a tent also turns its runoff line and the sheet underneath it.
 */
import { type District,type Frame,type Section,at,localStation,localX,V } from './blueprint';
import type { Point } from './fabricator';
const pi=Math.PI;
export const arcadeShade={x:-.327,height:3.067,z:.464,width:4.609,depth:1.384,hem:.174,folds:13};

export function awningFall(u:number,v:number) {
  return -.37*v+.054*Math.cos(2*pi*arcadeShade.folds*u)*v-.147*Math.sin(u*pi)*(.73+Math.sin(v*pi));
}

export const boothRoof={width:4.738,depth:2.087,height:3.091,z:.038,pitch:-.178,hem:.328,sag:.132};
export const tentRoof={width:6.687,depth:3.941,height:3.701,z:0,pitch:-.558,hem:.418,sag:.494};
export function pitchedRoof(w:number,d:number,pitch:number,sag:number,u:number,v:number):Point {
  const high=Math.sin(u*pi),low=Math.sin(v*pi);
  const room=(.164+.837*high)*(.37+.67*low);
  const wave=.041*Math.sin(22*pi*u+v*2.134)+.013*Math.sin(51.7*pi*u-6.42*v);
  const lifted=.073*Math.sin(4*pi*v+.597)*high+.031*Math.sin(5*pi*u+v*13.74);
  const seam=.077*(1-low)*Math.cos(u*pi*7.02+.369);
  const height=v*pitch-sag*room+seam+wave*(1-.4*v)+lifted*room;
  return [(u-.5)*(w-.163*low),height,d*(v-.5)+.072*high*Math.sin(u*13+v*2)];
}
export function roofTail(p:Point,u:number,hem:number):Point {
  return [p[0],p[1]-hem+.042*Math.sin(u*22.89),p[2]+.044*Math.cos(u*31.27)];
}

function edge(w:District,q:Section,base:Frame,local:Point,kind:'rainSheet'|'drip',tint:number,width:number) {
  // The folded cloth and zinc seam have a finite thickness. Start a bead
  // one radius outside the hem, not halfway through its collision shape.
  const [x,y,z]=local;
  const p=at(base,x,y-.012,-z-.012);
  w.emitter(q,kind,localX(q,p.x,p.z),p.y-q.origin.y,localStation(q,p.x,p.z),
    tint,width,V(base.s,0,base.c));
}

export function arcadeDrainage(w:District,q:Section,base:Frame,tint:number,phase:number) {
  const roof=arcadeShade;
  // The ends are tensioned. Vary the overloaded fold with the service
  // bay; neighbours never share a clock or an identical leak pattern.
  const trough=(i:number):Point=>{
    const u=(i+.5)/roof.folds;
    return [roof.x+(u-.5)*roof.width,roof.height+awningFall(u,1)-roof.hem,
      roof.z+roof.depth-.004];
  };
  const heavy=5+phase%3;
  for(const i of [1+phase%2,4,heavy,9,11-(phase%2)]) {
    edge(w,q,base,trough(i),'drip',tint,i===heavy?1.119:.778+.127*(i%3));
  }
  edge(w,q,base,trough(heavy),'rainSheet',tint,.369);
}

export function canvasDrainage(w:District,q:Section,base:Frame,wide:boolean,tint:number) {
  const roof=wide?tentRoof:boothRoof;
  const tail=(i:number):Point=>{
    const u=i/64;
    const pos=pitchedRoof(roof.width,roof.depth,roof.pitch,roof.sag,u,1);
    const lip=roofTail(pos,u,roof.hem);
    return [lip[0],lip[1]+roof.height,lip[2]+roof.z];
  };
  // Search discrete vertices of the exact stitched hem. One broad sheet
  // at its lowest point, single drops at smaller deadfalls to either side.
  let deepest=1,last=-8;
  for(let i=2;i<63;i++) {
    const point=tail(i);
    if(point[1]<tail(deepest)[1]) deepest=i;
    if(i-last<6||point[1]>=tail(i-1)[1]||point[1]>=tail(i+1)[1]) continue;
    edge(w,q,base,point,'drip',tint,wide?1.06:.761);
    last=i;
  }
  edge(w,q,base,tail(deepest),'rainSheet',tint,wide?.736:.418);
}
