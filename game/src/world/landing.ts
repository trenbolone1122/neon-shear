/** The low water line. A placement declares a pivot, an asset key and its
 * heavy solids in one operation. Nested pieces that protrude from a building
 * have a second hull under the SAME identity, not a generated collider from
 * whichever LOD happened to be present on first load. */
import { District,V,amber,at,cyan,frame,pink,white,type Frame,type Placement,type Section } from './blueprint';
import type { SurfaceKind,SurfaceMaterial } from '../shared/contracts';
import { proportions } from './signs';
import { bundle } from './suspension';
import { arcadeDrainage } from './rain-seams';

export type Shape=[x:number,y:number,z:number,w:number,h:number,d:number];
const half=Math.PI/2;
export function setPiece(world:District,q:Section,where:Frame,type:string,variant:number,tone:number,
  hull:Shape,kind:SurfaceKind='wall',material:SurfaceMaterial='metal',cylinder=false) {
  const [x,y,z,w,h,d]=hull;
  const solid=world.add(q,'prop',at(where,x,y,-z),V(w,h,d),kind,material,tone,where.yaw,variant);
  if (cylinder) solid.shape='drum';
  const placed:Placement={...where,type,ownerId:solid.id,variation:variant,tint:tone,section:q.id};
  world.props.push(placed);
  if(kind==='breakable') world.breakableProps.set(solid.id,placed);
  return placed;
}
export function part(world:District,p:Placement,dims:Shape,kind:SurfaceKind='wall') {
  const surface=world.solids[p.ownerId-1].surface;
  return solidPart(world,p,dims,surface.kind==='breakable'?'breakable':kind,
    surface.kind==='breakable'?surface.material:'metal');
}
/** A bolted base or cabinet wall can remain after a detachable head or
 * pane has been cut. These colliders are NOT in the detachable hit group. */
export function persistentPart(world:District,p:Placement,dims:Shape,kind:SurfaceKind='wall',material:SurfaceMaterial='metal') {
  return solidPart(world,p,dims,kind,material);
}
function solidPart(world:District,p:Placement,dims:Shape,kind:SurfaceKind,material:SurfaceMaterial) {
  const [x,y,z,w,h,d]=dims;
  return world.add(world.sections[p.section],'prop',at(p,x,y,-z),V(w,h,d),kind,material,p.tint,p.yaw,p.variation,p.ownerId);
}
export const locate=(q:Section,x:number,y:number,s:number,rotation=0)=>frame(at(q,x,y,s),q.yaw+rotation);
export function relative(p:Frame,x:number,y:number,z:number,rotation=0) {
  return frame(at(p,x,y,-z),p.yaw+rotation);
}
function emitter(w:District,q:Section,x:number,y:number,s:number,rgb:number,power:number,r=13) {
  w.light(q,x,y,s,rgb,power,r);
}

/** Interval from the nearest lip to deep into the service court. Positive
 * side is the sea side of the quay, and breaks early for the relief route. */
export function stack(w:District,q:Section,side:number,s:number,x:number,store:number,floors:number,phase:number,roof=true,datum=0) {
  const site=locate(q,x*side,datum,s,-side*half);
  const foundation=4.2*floors;
  const ground=store>=0;
  const backstage=ground?5.3:7.9;
  w.add(q,'facade',at(site,0,(foundation-47)/2,backstage/2+.1),V(7.745,foundation+47,backstage),'wall','concrete',0x47535f,site.yaw,phase);
  if (ground) {
    const version=(store===0||store===3)?store+5*((phase+q.id)%3):store;
    const p=setPiece(w,q,site,'arcade',version,0x354955,[0,2.1,-.016,7.76,4.2,.94]);
    part(w,p,[-2.917,2.1,.57,.697,4.2,.389],'pipe');
    if (store===0||store===3) {
      part(w,p,[-.346,1.136,.637,4.02,.184,.752]);
      part(w,p,[-.321,2.761,1.136,4.611,.53,1.39]);
      arcadeDrainage(w,q,p,store===0?0xff9264:0x82eeff,phase);
    }
    const color=[0xff7848,0xd5f5ff,0xff256d,0x39edff,0x4cffe1][store];
    emitter(w,q,side*(x-1.504),datum+2.681,s,color,store===1?20:31,10.9);
  }
  for (let floor=ground?1:0;floor<floors;floor++) {
    const base=floor*4.2;
    const n=(phase*2+floor*3+(floor===2?1:0))%5;
    const version=n===2?n:n+5*((phase+floor+q.id+(side>0?1:0))%3);
    const p=setPiece(w,q,relative(site,0,base,0),'upper',version,0x5d6a6f,[0,2.1,-.058,7.79,4.2,.964]);
    if (n===2) {
      part(w,p,[-2.403,2.1,.737,1.354,4.2,1.014],'pipe');
    } else if (n%2===0) {
      part(w,p,[-.331,.468,.742,5.601,.184,1.134]);
      part(w,p,[-.331,1.031,1.23,5.48,1.076,.108],'rail');
    } else if (floor<5) {
      setPiece(w,q,relative(site,1.79,base+.601,.714),'compressor',floor%2,0x758487,[0,.44,0,1.468,.876,.682]);
    }
  }
  if (roof) setPiece(w,q,relative(site,0,foundation,0),'roofline',phase%2,0x5a6171,[0,.22,-1.526,7.794,.442,4.2]);
}

export function blade(w:District,q:Section,x:number,y:number,s:number,side:number,k:number) {
  const {color:rgb,w:width,h}=proportions(k);
  const p=setPiece(w,q,locate(q,x,y,s,-side*.174),'vertical',k,rgb,[0,0,.053,width,h,.529],'sign','neon');
  for (const sign of [-1,1]) {
    setPiece(w,q,relative(p,side*1.498,sign*h*.323,-.496),'anchor',0,0x25313a,[0,0,0,3.016,.672,.546]);
  }
  emitter(w,q,x-side*.049,y-.622,s-.085,rgb,35,10);
  w.emitter(q,'neonFlicker',x,y,s-.23,rgb,1.21);
}
export function panel(w:District,q:Section,x:number,y:number,s:number,k:number,yaw:number) {
  const big=k===0, tint=big?0xff3477:k===1||k===4||k===6?0xff9c48:k===3?0xff2211:0x4afffc;
  const p=setPiece(w,q,locate(q,x,y,s,yaw),'hoarding',k,tint,[0,0,-.147,big?8.014:5.314,big?4.3:3.118,.793],'sign','neon');
  const anchor=x>0?1:-1;
  if (q.id!==2 || k!==0) {
    for (const side of [-1,1]) {
      setPiece(w,q,relative(p,anchor*3.341,side*(big?1.763:1.108),-.862),'anchor',2,0x41485c,[0,0,0,8.342,.667,.532]);
    }
  }
  emitter(w,q,x,y*.81,s-1.032,tint,big?102:63,18);
  w.emitter(q,'hologram',x,y,s-.45,tint,1.9);
}
export function ring(w:District,q:Section,x:number,y:number,s:number,k:number,yaw:number) {
  const tint=k===0?0xff2b13:cyan;
  const p=setPiece(w,q,locate(q,x,y,s,yaw),'tidal',k,tint,[0,0,.011,2.669,2.668,.639],'sign','neon');
  part(w,p,[0,1.662,-.211,.47,1.01,.496]);
  setPiece(w,q,relative(p,x>0?2.344:-2.344,1.885,-.39),'anchor',1,0x3e4956,[0,0,0,5.049,.724,.57]);
  emitter(w,q,x-.465,y-.952,s+.218,tint,112,13);
}

export function overhead(w:District,q:Section,x:number,y:number,s:number,yaw:number,k:number) {
  const width=[15.38,20.789,29.73,25.747][k];
  const p=setPiece(w,q,locate(q,x,y,s,yaw),'gallery',k,0x44505c,[0,-.331,0,width,.92,2.154]);
  part(w,p,[0,1.251,1.074,width,2.479,.128],'rail');
  part(w,p,[0,.611,-1.061,width,1.191,.119],'rail');
}

export function pumping(w:District,q:Section,x:number,y:number,s:number,k:number) {
  const p=setPiece(w,q,locate(q,x,y,s),'intake',k,0x445368,[0,1.36,-2.81,23.92,16.31,1.546]);
  for (const sign of [-1,1]) part(w,p,[sign*9.464,1.227,-.338,5.117,15.988,4.109]);
  for (const h of [-6.659,7.084]) part(w,p,[0,h,.031,23.527,.893,4.985]);
  part(w,p,[0,9.622,0,25.064,2.74,.873],'pipe');
  setPiece(w,q,relative(p,0,0,-.124),'turbine',k,0x455765,[0,0,0,11.521,11.521,1.287]);
  emitter(w,q,x,y-2.677,s-2.513,k===0?0xe3f5ff:cyan,223,18.96);
  w.emitter(q,'fan',x,y,s-.851,white,3.817);
}

function kiosk(w:District,q:Section,x:number,s:number,side:number,k:number) {
  const p=setPiece(w,q,locate(q,x,0,s,-side*half),'inspection',k,0x25313f,[0,1.969,.173,5.59,3.939,3.249]);
  part(w,p,[0,4.772,.37,5.469,1.826,3.141]);
  part(w,p,[0,5.687,.431,5.916,.218,3.747]);
  part(w,p,[0,6.432,2.21,5.616,1.239,.098],'rail');
  part(w,p,[-.728,6.466,-.481,2.93,1.269,1.482]);
}
function rigLanding(w:District) {
  const p=w.sections[0],m=w.sections[2],s=w.sections[46];
  pumping(w,p,.682,11.68,41.743,0);
  overhead(w,p,-.669,13.685,19.818,.113,0);
  overhead(w,p,.721,18.51,30.167,-.141,1);
  overhead(w,p,-1.721,9.19,3.577,.086,1);
  kiosk(w,p,-6.187,22.02,-1,0);
  const suspended=setPiece(w,p,locate(p,5.724,7.241,16.01,-half),'lookout',0,0x647582,[0,-.047,0,6.41,.167,1.77]);
  part(w,suspended,[0,1.277,.84,6.42,2.485,.111],'rail');
  setPiece(w,p,locate(p,7.027,7.041,16.021,-half),'lookout',0,0x647582,[0,-.047,0,6.41,.167,1.77]);
  bundle(w,p,[-7.921,10.021,12.234],[7.966,12.781,21.668],2.217,7,.067);
  bundle(w,p,[-6.871,9.566,21.249],[7.169,9.186,26.657],2.058,6,.044);
  bundle(w,p,[-5.721,9.226,20.141],[-6.946,6.995,34.68],1.725,5,.067);
  bundle(w,p,[6.996,9.081,13.852],[6.447,8.24,29.221],2.508,6,.083);
  bundle(w,p,[-8.931,14.21,32.17],[9.936,12.176,37.143],2.239,5,.067);
  bundle(w,p,[-6.774,11.801,31.43],[-6.601,9.232,43.14],2.484,3,.043);
  bundle(w,p,[-8.51,6.762,36.59],[12.717,9.419,48.702],1.422,3,.029);
  bundle(w,p,[-7.927,4.623,4.338],[-7.209,4.891,16.26],.561,5,.029);
  bundle(w,p,[7.823,5.261,3.017],[7.848,5.589,15.769],.974,4,.031);
  const tower=setPiece(w,m,locate(m,5.957,0,28.53,-.2389),'newsstand',0,0x2c3541,[0,4.803,.121,6.547,9.664,4.598]);
  part(w,tower,[0,9.617,0,6.741,.424,5.13]);
  part(w,tower,[0,10.823,-.364,5.059,2.136,1.356],'pipe');
  emitter(w,m,5.901,2.821,25.446,0xfa2452,62,11);
  overhead(w,m,-.736,19.51,22.51,-.22,3);
  overhead(w,m,-.578,12.788,37.24,.028,1);
  overhead(w,m,-.874,8.78,45.342,-.238,1);
  bundle(w,m,[-8.405,7.429,12.976],[4.158,10.422,26.08],2.273,4,.058);
  bundle(w,m,[5.196,10.954,26.238],[14.614,10.97,7.892],2.94,6,.092);
  bundle(w,m,[-9.514,9.799,10.684],[11.301,14.908,13.683],3.538,4,.062);
  bundle(w,m,[-9.181,10.179,31.133],[7.679,15.561,36.539],3.139,3,.045);
  bundle(w,m,[-8.981,6.039,24.211],[-6.701,7.241,13.63],1.241,5,.059);
  bundle(w,m,[3.548,15.704,27.471],[-9.881,13.367,34.885],1.679,4,.057);
  bundle(w,m,[-10.482,12.052,23.306],[15.348,18.192,4.332],2.156,4,.081);
  overhead(w,s,1.039,10.78,4.021,-.156,2);
  overhead(w,s,1.382,2.899,34.296,.093,2);
  overhead(w,s,-.251,12.664,39.974,.104,3);
  bundle(w,s,[-11.772,7.469,5.328],[14.885,13.623,15.869],2.228,6,.097);
  bundle(w,s,[-10.933,7.674,5.144],[13.988,9.31,23.942],3.102,10,.069);
  bundle(w,s,[-11.873,4.28,31.124],[15.112,5.514,37.414],1.664,7,.049);
}

export function fitLanding(w:District) {
  const p=w.sections[0],m=w.sections[2],s=w.sections[46];
  // The street narrows at the tide counter, opens out again at customs.
  stack(w,p,-1,3.441,8.16,4,5,2);
  stack(w,p,-1,11.242,8.16,3,5,3);
  stack(w,p,-1,19.051,8.14,1,3,0);
  stack(w,p,-1,26.848,8.115,0,4,1);
  stack(w,p,-1,35.153,9.375,2,3,2);
  stack(w,p,1,6.413,8.73,0,4,3);
  stack(w,p,1,14.228,8.73,1,6,0);
  stack(w,p,1,22.037,8.109,4,5,4);
  stack(w,p,1,29.85,8.109,2,4,3);
  // Gantries sit on the far side of the maintenance route so the fork,
  // the skater and the centreline jump have independent clear volumes.
  stack(w,p,1,39.787,18.952,-1,8,4);
  stack(w,p,1,47.603,18.952,-1,6,1);
  stack(w,p,-1,43.14,12.714,-1,8,1);
  stack(w,p,-1,51.038,12.741,-1,8,3);
  blade(w,p,-6.131,4.471,17.349,-1,0);
  blade(w,p,6.21,5.238,22.352,1,1);
  blade(w,p,-6.871,5.401,31.018,-1,2);
  blade(w,p,7.412,5.168,33.187,1,3);
  panel(w,p,-4.332,8.052,25.643,2,.157);
  panel(w,p,5.611,5.937,35.414,1,-.249);
  emitter(w,p,1.428,8.002,33.795,0xbfdbff,320,25);
  emitter(w,p,-4.321,3.94,22.161,0xff4128,36,14);
  w.emitter(p,'steam',-4.282,.199,25.984,0x9fb8ce,2.5);
  w.emitter(p,'sparks',6.532,3.868,29.179,amber,.89);

  // An offset market island on the far bank of the customs channel.
  for (let j=0;j<5;j++) {
    const st=3.973+7.81*j;
    stack(w,m,-1,st,j===0?12.1:10.497,[4,0,3,4,1][j],[4,4,3,6,7][j],j+1);
    const gulf=j===0 || j===1;
    stack(w,m,1,st,gulf?18.811:j===4?11.719:10.588,gulf?-1:[1,4,1,0,2][j],[5,6,4,7,5][j],j+3);
  }
  ring(w,m,-6.517,4.947,13.722,0,.331);
  blade(w,m,8.097,5.121,20.031,1,4);
  blade(w,m,-7.513,5.614,27.755,-1,5);
  panel(w,m,4.861,6.53,25.108,0,-.239);
  panel(w,m,-5.817,8.888,34.529,1,.152);
  emitter(w,m,-5.3,3.41,13.014,0xff3a1b,112,16);
  emitter(w,m,2.76,5.17,24.217,0xf90665,118,17);
  for (const k of [-1,1]) emitter(w,m,k*8.11,1.97,30.844,k<0?0x6dffff:0xff375c,49,12);
  w.emitter(m,'steam',7.218,.092,21.036,0x6fbfff,2.7);
  w.emitter(m,'sparks',-9.176,2.712,32.012,0xff771e,1.2);

  // Banks are cut between vertical pump houses. Clear all bent edges,
  // including a player who reaches the highest corner of the throat.
  for (let j=0;j<6;j++) {
    const st=3.13+j*7.84;
    stack(w,s,-1,st,j===2?17.17:12.79,-1,4+j%3,j%5);
    stack(w,s,1,st,j===0?13.12:15.45,-1,5+j%2,j*3%5);
  }
  blade(w,s,-9.651,3.274,14.707,-1,6);
  blade(w,s,11.619,2.573,18.385,1,7);
  blade(w,s,-9.117,5.184,31.268,-1,8);
  panel(w,s,7.319,3.633,28.684,3,-.292);
  for (let j=0;j<5;j++) {
    const st=5+j*8;
    const down=-st*.21;
    emitter(w,s,-8.41,1.713+down,st,j%2?0xff7334:pink,47,12);
    emitter(w,s,10.296,1.3+down,st,j%2?cyan:0x9ce8ff,53,12);
  }
  rigLanding(w);
}
