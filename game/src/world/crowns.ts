/**
 * Two power districts share a bus voltage. The machinery, its scale and
 * how it is approached are deliberately different. In the east the old
 * passive collectors straddle a broken elevated railway. You move through
 * their shadows on three consecutive hoist wires, see daylight through
 * their cores and descend into a yellow maintenance circle. In the west
 * a sealed, counter-rotating machine fills the end of a compression hall.
 *
 * Stations (s) are measured forward from a section's own floor datum. No
 * floor anchor follows the height of the previous section. Important in
 * particular at the lip of a grapple or on a steep inclined transfer.
 */
import {at,type District,type Section} from './blueprint';
import {blade,locate,overhead,panel,part,setPiece,stack} from './landing';
import {cabin,rail,sign,tower} from './airwell';
import {coolers,flyGallery} from './saffron-kit';
import {inclineRail} from './circuit-lane';
import {fixture} from './fixtures';
import {Street} from './street-life';
import {vessel} from './pressure';
import {slipTower,nameplate} from './armature';
import {halo,machine} from './induction';
import {relayBay,switchRoom} from './switchboard';
import {bundle,layConduit} from './suspension';
import {iron,copper,oxide,pair,quarter,steel} from './hardware';

const sun=0xff9c34,haze=0xffd9a1,mint=0x62ffd2,flare=0xff3d1d,arc=0x53dbff,bone=0xcadaff;

/** Two hollow steel box beams with a copper return above. This is also
 * the return path for the cold water: real doglegs at the service ends
 * carry it back below the floor. Clamp count tracks the run in metres. */
function bus(w:District,q:Section,x:number,y:number,from:number,to:number,offset=0) {
  const n=Math.ceil((to-from)/2.76),side=Math.sign(x);
  for(const j of [-1,0,1]) {
    const r=j>0?.146:j?.327:.394;
    const a=x+side*j*.059,h=y+j*.792;
    const p=(lift:number,s:number)=>at(q,a,h+lift,s);
    layConduit(w,q,[p(-4.722,from),p(-.673,from),p(0,from+.629),
      p(offset,to-.731),p(offset-.614,to),p(offset-7.411,to)],r,j>0?copper:j?steel:oxide,n);
  }
}

/** Air gap beneath a grappling wire. The top of a mast is attached to
 * a collector, the next cross-rail or the diagonal load cables. Nothing
 * crosses the line from take-off to the traveller or the landing ledge. */
function pickup(w:District,q:Section,k:number) {
  const base=q.rise,far=q.length+2;
  const handed=k===1?-1:1,active=k===0;
  if(active)halo(w,q,0,13.66,20.61,0,0);
  // Cross rails live behind the front datum of the landing. Register
  // each strut and bellied service line independently; no broad closed
  // box that would appear solid in the gaps between the return legs.
  for(const d of [0,1]) {
    const z=far-.892+d*1.738;
    const h=base-(d===0?3.216:9.739);
    layConduit(w,q,[at(q,-10.386,h,z),at(q,10.386,h,z)],d?.396:.558,steel,10);
    for(let i=0;i<6;i++) {
      const x=(i-3)*3.162;
      layConduit(w,q,[at(q,x,h,z),at(q,x+1.581,h+1.841,z),at(q,x+3.162,h,z)],
        .187,i%3===1?oxide:iron,3);
    }
  }
  bundle(w,q,[-9.389,base-1.027,far-1.363],[7.937,base-1.076,far-1.557],4.322,5,.093,.099);
  for(const side of pair) {
    const outer=side===handed;
    const x=active?15.311:outer?12.311:13.976;
    const s=active?20.634:far+(outer?.436:-.639);
    // For the final two bays a six-metre pilot light on each side
    // progressively reveals the next jump, not a floating direction UI.
    const foot=base-(active?9.69:outer?11.926:7.894);
    slipTower(w,q,side*x,foot,s,0,-side*(outer?.318:.749));
    overhead(w,q,side*x,foot-.351,s,quarter,0);
    for(const d of pair) {
      const p=far+d*.617;
      layConduit(w,q,[at(q,side*9.528,base-9.404,p),at(q,side*(x+.541),foot-.093,s+1.612*d)],
        .594,iron,3);
      layConduit(w,q,[at(q,side*9.437,base-3.106,p),at(q,side*(x-.983),foot+.043,s+1.411*d)],
        .377,oxide,3);
      const t=side*(9.489+.394*d);
      layConduit(w,q,[at(q,t,base-9.353,p),at(q,t,base-9.716,far+.774),
        at(q,t*.83,base-9.713,far+1.584),at(q,t*.349,base-1.317,far+3.819)],
        .419,steel,4);
    }
    const shoulder=(active?23.746:base+(outer?14.079:15.46));
    layConduit(w,q,[at(q,side*9.483,base+8.68,far),at(q,side*(x-1.321),base+8.68,s)],.333,steel,3);
    layConduit(w,q,[at(q,side*9.532,base+.316,far),at(q,side*(x-1.123),base-.796,s)],.574,iron,3);
    bundle(w,q,[side*9.464,base+9.413,far-.14],[side*(x-.967),shoulder,s-.363],.85,4,.074,.167);
    const distant=outer?22.896:25.411;
    tower(w,q,side*distant,base-(outer?8.917:3.4),outer?7.393:11.966,(q.id+k)%3,-side*quarter);
    if(outer) {
      sign(w,q,side*(distant-6.168),base+5.753,7.422,k===2?0:2,-side*1.101);
      vessel(w,q,side*14.427,base-11.793,7.359,side,1);
      overhead(w,q,side*14.923,base-12.149,8.69,quarter,0);
    } else {
      blade(w,q,side*(distant-7.172),base+3.481,9.71,side,k===1?6:8);
      coolers(w,q,side*14.237,base-12.023,10.449,0,2,quarter);
      overhead(w,q,side*14.737,base-12.268,10.392,quarter,0);
    }
    if(k===2) {
      // Seen in reverse from the hall: set the return one bay back and
      // point the low, illuminated balcony at the tea-break station.
      stack(w,q,side,far-3.582,22.843,-1,6,47+side,true,base-7.722);
      flyGallery(w,q,side*20.872,base-2.217,far-3.582,side,1);
      panel(w,q,side*18.442,base+6.168,far-3.426,outer?4:6,-side*2.117);
      bundle(w,q,[side*21.918,base+10.223,far-3.879],[side*x,base+7.816,s],2.643,4,.087,.166);
    }
    // Pressurized conduits follow the shaft, no cable draped across
    // the player's marker even on the highest arc of the final jump.
    bundle(w,q,[side*(distant-4.21),base+12.128,10.277],[side*x,shoulder,s-.949],
      3.634,5,.133,.22);
    bundle(w,q,[side*(distant-4.216),base-6.7,9.986],[side*9.464,base-1.839,far],
      3.139,4,.082,.183);
    w.spill(q,side*7.191,base+3.689,far-1.192,outer?sun:mint,137,16.5);
    w.emitter(q,outer?'steam':'rainSheet',side*10.219,base-.94,far-2.331,outer?haze:bone,2.47);
  }
  if(k===1) {
    // The freight carrier and its rail are above, never in front of,
    // the target reticle. Its basket hangs from the actual lower flange.
    rail(w,q,0,base+17.911,far-.776,1,.031);
    cabin(w,q,-6.232,base+12.092,far-.918,1,.031);
    bundle(w,q,[-12.111,base+17.651,far-1.117],[13.831,base+16.977,far+.164],2.639,4,.063,.189);
  } else {
    rail(w,q,0,-5.881,far-.978,1,0);
    cabin(w,q,k===2?5.741:-5.921,-11.736,far-.957,k?0:1,0);
    // Tie the low relay under the taxi rail. The two old endpoints
    // followed the rising landing (+6/7 m), leaving the high-tension
    // strands inside the 3 m recovery throat for some random bellies.
    // Anchor both to the departure datum, so even a taut cable cannot
    // encroach on that throat, and keep the entire visible/solid loom.
    bundle(w,q,[-18.974,-4.614,8.497],[15.938,-5.134,8.681],3.794,5,.093,.309);
  }
}

/** Metering stands inside the arrival quadrants, before the first
 * transverse patrol lane. A twelve-metre central crossing is kept
 * continuously free for the approach, including the forward-left
 * sight ray from the end of the previous hall. */
function metering(w:District,q:Section,west:boolean) {
  const a=new Street(w,q);
  for(const d of pair) {
    const hot=(d<0)===west;
    const x=d*(west?8.622:7.823);
    const s=hot?7.126:5.983;
    const yaw=-d*(hot?.673:.427);
    a.service(x,s,+hot,yaw);
    a.cart(x+d*1.719,s+.383,+!hot,.216*d);
    a.pole(x-.918*d,s-.967,+hot);
    a.pole(x-.984*d,s+1.266,+!hot);
    a.trunk(x+d*1.044,s+1.972,hot?3:2,-d*.239);
    a.barrel(x+d*2.387,s+2.117,+hot,-d*1.152);
    fixture(w,q.id,'powerLead',x+.179*d,s+1.218,+hot,-d*.183);
    if(west) {
      a.post(x+d*3.341,s-.432,+hot,-d*1.871);
      a.covered(x+d*4.837,s-.739,+hot,.174*d);
      a.barrel(x+d*4.571,s+.571,+!hot,.068);
      fixture(w,q.id,'tubeRail',x+3.267*d,s-1.96,+hot,-d*.216);
    }
    w.spill(q,x-.861*d,2.629,s+.163,hot?sun:mint,41.84,9.514);
  }
}

/** Exchange platform between each pair of hoists. Shopfronts are
 * stepped back, then brought close to make the final leap feel longer.
 * The mast of the previous hoist occupies station 2, not this canopy. */
function landing(w:District,q:Section,k:number) {
  const h=q.width*.5,u=q.length,front=k===0?4.387:6.582;
  const hand=k===1?1:-1;
  for(const side of pair) {
    const near=side===hand;
    const datum=near?-.739:-5.83;
    const line=h+(near?6.044:11.563);
    for(let j=0;j<2;j++) {
      const s=front+4.022+j*7.887;
      stack(w,q,side,s,line+j*(near?.116:2.061),-1,(near?6:5)+((j+k)%2),q.id+side+j*3,true,datum);
      if(j===0)flyGallery(w,q,side*(line-2.242),datum+1.136,s,side,k%2);
    }
    if(near) {
      blade(w,q,side*(line-2.541),7.461,front+7.291,side,[7,3,8][k]);
      vessel(w,q,side*(line-3.437),-4.371,front+12.461,side,k%2);
      bus(w,q,side*(line-3.303),-2.116,front-.312,u-1.143);
    } else {
      bus(w,q,side*(line-3.713),2.753,front+.164,u-1.355);
      panel(w,q,side*(line-3.671),8.673,front+10.654,k===1?5:6,-side*1.174);
      blade(w,q,side*(line-5.321),5.031,front+5.644,side,k===0?6:8);
      coolers(w,q,side*(line-6.029),-5.193,u-4.746,1,2,quarter);
    }
    overhead(w,q,side*(line-3.767),-5.761,front+8.364,quarter,0);
    w.spill(q,side*(h-1.491),3.564,front+6.247,near?sun:arc,62,12.897);
    bundle(w,q,[side*(line-1.04),10.614,front+4.473],[side*(line-1.071),6.346,front+13.749],
      2.144,3,.057,.171);
  }
  const y=k===1?15.633:13.064;
  overhead(w,q,hand*.619,y,front+4.21,hand*.079,2);
  if(!k)nameplate(w,q,0,y-2.218,front+3.261,0,hand*.076);
  bundle(w,q,[hand*(h+4.159),y+.204,front+4.307],[-hand*(h+8.63),y+3.376,front+15.968],
    2.846,6,.091,.156);
  const a=new Street(w,q),x=h-1.387;
  if(k===0) {
    a.covered(x,5.496,0,1.392);
    a.post(-x,3.941,1,.74);
    a.trunk(-x,6.291,1,.048);
    a.service(-x,13.167,0,1.35);
    a.barrel(-x+.193,18.771,1,.145);
    fixture(w,q.id,'powerLead',-x,14.53,0,quarter);
    fixture(w,q.id,'tubeRail',x+.563,11.988,0,-quarter);
    fixture(w,q.id,'steamRiser',x+.296,19.733,1,-quarter);
  } else if(k===1) {
    a.bin(-x,6.147,0,quarter);
    a.sacks(-x,8.166,3);
    a.service(x,7.647,1,-1.218);
    a.cart(x,10.213,0,-.307);
    a.trunk(x-.308,12.681,2,.116);
    a.post(-x,17.64,0,1.437);
    fixture(w,q.id,'junction',x+.353,15.744,1,-quarter);
    fixture(w,q.id,'tubeRail',-x-.33,13.621,1,quarter);
  } else {
    a.post(x,4.412,0,-1.341);
    a.cart(-x,7.446,1,.326);
    a.machine(-x,13.861,1,quarter);
    a.machine(-x,15.613,0,quarter);
    a.trunk(x,10.653,3,-.139);
    a.barrel(x+.194,11.972,1,-.313);
    fixture(w,q.id,'relayDrone',x-.573,16.221,1,-1.027);
    fixture(w,q.id,'tubeRail',x+.547,7.484,1,-quarter);
    fixture(w,q.id,'steamRiser',-x+.159,18.487,0,quarter);
  }
}

/** Machine support. The two high-pressure mains bridge the short gap
 * between a bearing saddle and the transformer, one on either side of
 * the race. Lines to the rear never pass through a rotating surface. */
function yoke(w:District,q:Section,dyn:boolean) {
  const k=+dyn,x=dyn?19.339:15.192,y=dyn?18.97:24.37,s=dyn?55.57:38.88;
  const seat=dyn?16.376:12.414;
  machine(w,q,0,y,s,k);
  for(const side of pair) {
    const level=dyn?-1.461:-.137;
    slipTower(w,q,side*x,level,s,k,-side*.083);
    // Actual service shelf underneath each piling.
    overhead(w,q,side*x,level-.309,s,quarter,0);
    for(const a of pair) {
      const height=y+a*(dyn?3.719:2.629);
      const start=at(q,side*(seat-.176),height,s+.886);
      const end=at(q,side*(x-.785),height,s+.884);
      layConduit(w,q,[start,end],.852,a===1?steel:oxide,3);
      layConduit(w,q,[at(q,side*seat,height,s-1.079),at(q,side*(x-1.195),height-.143,s-1.094)],.594,copper,2);
    }
    const back=dyn?25.521:21.667;
    const base=dyn?-6.671:1.482;
    for(let j=0;j<2;j++)stack(w,q,side,s+1.381+7.84*j,back+.149*j,-1,7+j,110+side+3*j,true,base);
    bundle(w,q,[side*(back-1.216),base+23.57,s+7.149],
      [side*x,level+(dyn?24.573:27.184),s-.351],3.932,6,.139,.258);
    bundle(w,q,[side*x,level+9.184,s+.117],[side*(back-1.108),base+18.031,s+8.646],
      4.917,4,.112,.14);
    layConduit(w,q,[at(q,side*(back-2.337),base+6.233,s+5.479),
      at(q,side*(x+1.253),base+6.182,s+5.608),at(q,side*(x+.41),base+6.137,s+4.938),
      at(q,side*x,base+4.444,s)],.866,steel,4);
    if(dyn) {
      vessel(w,q,side*13.824,-2.867,52.992,side,1);
      coolers(w,q,side*8.907,-2.779,54.727,0,1);
    } else {
      w.spill(q,side*10.839,10.413,37.882,mint,96,19.768);
    }
  }
  if(dyn) {
    // The overhaul rail doubles as a physical cradle for the lower
    // collar. The operator's station sits on the outer apron below it.
    rail(w,q,0,.196,s+.622,1,0);
    overhead(w,q,0,-3.543,53.917,0,2);
    // The gate below has no moving leaf. Carry the title from a
    // separate transverse service hatch so its leads are real struts.
    overhead(w,q,0,11.748,51.719,0,1);
    nameplate(w,q,0,8.771,49.365,1);
    for(const side of pair) {
      const x=side*9.277;
      layConduit(w,q,[at(q,x,-2.596,53.648),at(q,x,5.116,53.648),
        at(q,x,10.229,51.928),at(q,x,11.921,51.928)],.501,oxide,6);
      layConduit(w,q,[at(q,side*9.636,6.383,53.716),at(q,side*12.623,8.444,53.716)],.394,steel,3);
      bundle(w,q,[side*4.151,7.106,48.818],[side*8.636,11.794,51.436],1.674,4,.067,.153);
    }
    pumpingHouse(w,q);
  } else {
    // Sky through the aperture, not a tower filling up the centre.
    overhead(w,q,0,11.372,39.921,0,2);
    nameplate(w,q,0,8.346,38.774,0);
  }
}

function pumpingHouse(w:District,q:Section) {
  const s=q.length+11.292;
  for(const side of pair) {
    tower(w,q,side*13.974,3.253,s,side>0?0:2,-side*.427);
    sign(w,q,side*9.173,8.221,s-5.719,side>0?0:2,side*.049);
    bus(w,q,side*7.946,3.627,55.464,s);
  }
  rail(w,q,0,39.237,59.144,1,0);
  bundle(w,q,[-15.137,39.934,59.987],[15.632,39.619,59.957],1.969,6,.126,.211);
}

/** A true 3-D frontage on either wall. The canopy and lower service
 * pits sit inboard, the lamp masts on the deck itself. The apron leaves
 * clear lateral space for sight lines to every spawn and patrol route.
 * Crossings over this platform would cut the machine silhouette in two,
 * so rails, channels and cables all run parallel to the long side. */
function rim(w:District,q:Section,side:number,dyn:boolean) {
  const k=+dyn,h=q.width*.5,main=dyn?flare:sun,fill=dyn?arc:mint;
  const out=dyn?7.71:6.38,station=dyn?5.809:4.971;
  const rows=dyn?6:5;
  const phase=(side>0?2:0)+3*k;
  const high=side>0===dyn;
  for(let i=0;i<rows;i++) {
    const s=station+i*7.812;
    // A tall illuminated skyline interrupted by the unlit service
    // geometry of the cooling towers. Shift the face at each setback.
    const depth=out+[.213,1.769,1.741,.183,2.897,.464][(i+phase)%6];
    const n=high?[6,8,5,9,7,6]:[5,4,7,5,6,8];
    const datum=high?-3.362:-1.617;
    stack(w,q,side,s,h+depth,-1,n[i],phase+93+17*i,true,datum);
    if((i+k)%3===1) {
      flyGallery(w,q,side*(h+depth-1.172),datum+5.521,s,side,1);
      flyGallery(w,q,side*(h+depth-1.358),datum+9.493,s,side,0);
      blade(w,q,side*(h+depth-4.251),datum+7.32,s+3.281,side,dyn?6:7);
    }
    if(i===1||i===3||i===5) {
      bundle(w,q,[side*(h+1.532),7.917,s-3.692],[side*(h+depth-.923),datum+13.916,s+.064],
        1.739,5,.094,.167);
      bundle(w,q,[side*(h+depth-.623),datum+16.457,s-5.513],
        [side*(h+depth-1.271),datum+13.743,s+3.386],1.627,4,.087,.133);
    }
  }
  const machineEnd=dyn?46.648:35.539;
  const e=dyn?41.763:31.968;
  // Collector return and ground rail. Nothing passes through the
  // walkable slab or a tree's root volume, even in the western corner.
  bus(w,q,side*(h+.961),-.41,1.677,machineEnd);
  bus(w,q,side*(h+4.661),7.799,1.594,machineEnd);
  bus(w,q,side*(h+4.273),14.143,1.441,e,-2.294*side);
  overhead(w,q,side*(h+2.281),-1.341,11.278,quarter,1);
  overhead(w,q,side*(h+2.266),-1.36,32.135,quarter,1);
  rail(w,q,side*(h+3.652),9.624,18.757,0,quarter);
  rail(w,q,side*(h+3.667),9.601,42.012,2,quarter);
  cabin(w,q,side*(h+3.584),3.701,side>0?15.991:9.237,k,-side*quarter);
  const z=high?23.676:18.926,x=h+1.317;
  slipTower(w,q,side*x,-1.061,z,k,-side*1.189);
  blade(w,q,side*(x-2.857),13.827,z-1.582,side,side>0?8:7);
  vessel(w,q,side*(h+1.714),-.519,high?12.417:24.872,side,k);
  vessel(w,q,side*(h+1.714),-.531,dyn?36.164:30.411,side,1-k);
  if(dyn) {
    slipTower(w,q,side*(h+1.926),-1.138,43.872,k,-side*1.211);
    coolers(w,q,side*(h+1.626),-.228,30.789,side>0?0:1,1,quarter);
    panel(w,q,side*(h-1.082),8.491,41.293,side>0?2:3,-side*.869);
    bundle(w,q,[side*(h+1.893),20.597,43.766],[side*19.647,23.291,55.264],
      4.731,5,.164,.244);
  } else {
    panel(w,q,side*(h-.527),9.327,28.459,side>0?4:5,-side*1.3);
    bundle(w,q,[side*14.175,25.091,38.631],[side*x,21.788,z-.746],
      4.276,6,.147,.231);
  }
  for(const a of pair) {
    // Lateral droppers in a group of two behind the working rim.
    const x1=side*x+a*.54;
    layConduit(w,q,[at(q,x1,18.874,z+.332),at(q,x1,18.857,z+2.453),
      at(q,x1,18.181,z+3.177),at(q,x1,8.963,z+3.256),
      at(q,x1,8.293,z+3.879),at(q,side*(h+4.69),8.113,z+3.919)],
      .173,a<0?copper:oxide,5);
    w.lamps.push({section:q.id,position:at(q,side*(h-1.619),5.426,z+3.676*a),
      tint:a>0?fill:main,strength:73.247,range:13.784,diffuseOnly:true});
  }
  w.emitter(q,'steam',side*(h+1.991),1.943,6.332,high?bone:haze,2.131);
  w.emitter(q,'rainSheet',side*h,8.218,16.982,high?bone:fill,2.716);
  w.spill(q,side*(h-3.619),4.627,6.634,high?fill:main,89,14.521);
  w.spill(q,side*(h-2.401),3.712,e,high?main:fill,108,14.162);
}

/** North apron, a tool locker under a steam main, and the attendant's
 * break area by the west tree. This is not random scatter: a loaded
 * dolly is always parked near an open locker and the service leads
 * have a wall socket. Broken bases keep their fixed collision parts. */
function hollowApron(w:District,q:Section) {
  const a=new Street(w,q),id=q.id;
  a.covered(-13.847,5.843,1,1.47);
  a.cart(-12.375,5.281,0,-.341);
  a.post(-15.526,8.457,1,1.47);
  a.trunk(-14.624,10.238,2,.019);
  a.barrel(-15.773,10.532,1,.097);
  a.service(-15.691,14.492,1,1.59);
  a.pole(-13.376,13.893,0);
  a.pole(-13.326,16.233,1);
  fixture(w,id,'junction',-15.844,12.989,0,quarter);
  fixture(w,id,'powerLead',-14.548,14.089,1,.329);
  fixture(w,id,'steamRiser',-15.679,21.037,0,quarter);
  fixture(w,id,'steamRiser',-15.684,22.067,1,quarter);
  fixture(w,id,'tubeRail',-14.266,23.512,1,quarter);
  a.machine(-15.594,27.126,0,quarter);
  a.machine(-15.593,28.854,1,quarter);
  a.bench(-15.748,31.648,1,quarter);
  a.sacks(-15.006,33.584,3);
  a.bench(-11.121,40.421,0,.094);
  fixture(w,id,'flowerPot',-12.93,40.527,1,.177);
  fixture(w,id,'neonStand',-9.547,40.033,1,.344);
  a.post(14.716,5.321,0,-1.321);
  a.machine(15.628,7.267,1,-quarter);
  a.covered(15.292,9.727,0,1.563);
  a.cart(13.77,9.747,1,-.119);
  a.service(15.571,16.612,0,-1.264);
  a.service(15.532,18.131,1,-1.294);
  a.barrel(15.493,20.479,0,.031);
  a.barrel(14.622,20.411,1,.684);
  a.trunk(13.131,19.537,3,.593);
  a.bin(15.392,26.38,1,-quarter);
  a.sacks(15.311,28.385,4);
  a.trunk(14.479,31.171,0,.194);
  a.post(15.561,33.408,1,-1.527);
  a.cart(12.478,38.273,1,.312);
  fixture(w,id,'relayDrone',12.334,12.241,0,-1.079);
  fixture(w,id,'tubeRail',14.197,14.145,0,-quarter);
  fixture(w,id,'junction',15.934,22.247,1,-quarter);
  fixture(w,id,'powerLead',14.976,22.414,0,-.169);
  fixture(w,id,'steamRiser',14.937,29.802,0,-quarter);
  fixture(w,id,'tubeRail',14.431,35.273,1,-quarter);
}

/** The dynamo side landings can be used as firing or fighting lanes.
 * Guardrails bracket the active stations instead of forming a second
 * continuous wall one metre in from the edge of the play volume. */
function dynamoApron(w:District,q:Section) {
  const a=new Street(w,q),id=q.id;
  a.post(-17.693,4.437,0,1.439);
  a.service(-19.684,6.501,1,1.438);
  a.cart(-17.742,6.812,1,.283);
  a.covered(-20.074,9.352,1,.127);
  a.barrel(-18.374,9.736,1,.044);
  a.barrel(-18.074,8.932,0,.054);
  a.bin(-20.473,13.739,0,quarter);
  a.trunk(-19.181,13.318,2,-.36);
  a.machine(-20.146,16.69,0,quarter);
  a.border(-17.679,17.872,0,quarter);
  a.post(-20.561,22.493,1,1.351);
  a.covered(-20.407,26.527,0,1.626);
  a.cart(-18.642,26.372,0,.447);
  a.service(-20.736,31.562,1,quarter);
  a.bin(-20.369,33.767,1,quarter);
  a.sacks(-20.014,35.804,4);
  a.barrel(-20.671,38.262,0,.298);
  a.trunk(-19.328,38.439,1,-.166);
  a.post(-17.375,39.684,0,quarter);
  a.border(-18.91,43.407,1,quarter);
  a.machine(-20.726,44.352,0,quarter);
  a.machine(-20.719,46.091,1,quarter);
  fixture(w,id,'tubeRail',-18.523,11.427,1,quarter);
  fixture(w,id,'junction',-20.667,18.373,0,quarter);
  fixture(w,id,'powerLead',-19.664,18.663,1,.154);
  fixture(w,id,'steamRiser',-20.741,20.749,0,quarter);
  fixture(w,id,'tubeRail',-18.736,23.362,0,quarter);
  fixture(w,id,'relayDrone',-18.528,30.428,1,1.116);
  fixture(w,id,'steamRiser',-20.417,41.519,0,quarter);
  fixture(w,id,'steamRiser',-20.466,42.541,1,quarter);
  a.covered(19.163,3.879,0,.051);
  a.cart(17.537,5.817,1,.431);
  a.trunk(20.119,6.664,0,.116);
  a.post(20.688,8.271,1,-quarter);
  a.barrel(19.917,9.363,1,-.381);
  a.barrel(19.772,10.137,1,-1.114);
  a.trunk(18.499,10.034,3,.082);
  a.machine(20.632,13.652,1,-quarter);
  a.machine(20.671,15.386,0,-quarter);
  a.border(18.712,14.71,1,quarter);
  a.service(20.057,18.686,0,-1.373);
  a.service(20.036,20.579,1,-1.366);
  a.cart(18.198,20.184,0,.193);
  a.border(19.114,24.174,0,quarter);
  a.bin(20.727,27.492,1,-quarter);
  a.sacks(20.383,29.641,4);
  a.post(20.619,33.433,0,-quarter);
  a.covered(20.117,36.332,1,1.334);
  a.trunk(18.479,36.136,1,.416);
  a.cart(20.126,40.073,0,-.43);
  a.trunk(18.361,40.573,3,-.099);
  a.barrel(19.571,44.191,0,.165);
  a.barrel(20.041,44.931,1,-.346);
  fixture(w,id,'powerLead',20.744,5.756,1,-1.643);
  fixture(w,id,'steamRiser',20.813,11.517,1,-quarter);
  fixture(w,id,'junction',20.651,17.313,0,-quarter);
  fixture(w,id,'powerLead',20.168,22.374,1,-2.17);
  fixture(w,id,'relayDrone',18.563,31.481,0,-1.581);
  fixture(w,id,'tubeRail',19.242,32.37,1,-quarter);
  fixture(w,id,'steamRiser',18.552,42.732,0,-quarter);
  fixture(w,id,'tubeRail',17.916,45.367,0,-quarter);
}

/** The last solar exchange platform is in the rain shadow of the
 * opened shutter. It should already pick up the warm colour of the
 * porcelain gardens on the opposite side of the inclined lift. */
function afterglow(w:District) {
  const q=w.sections[77],a=new Street(w,q);
  for(const side of pair) {
    const x=side<0?12.412:15.216;
    for(let i=0;i<2;i++) {
      stack(w,q,side,7.924+i*7.851,x+i*.773,-1,4+i+(side<0?2:0),i+17+side,true,-1.144);
    }
    bus(w,q,side*(x-2.514),-.044,.746,20.741);
    overhead(w,q,side*(x-2.314),-.667,10.431,quarter,1);
    bundle(w,q,[side*(x-2.461),9.36,3.19],[side*(x-.276),14.937,17.632],3.776,5,.063,.132);
    w.spill(q,side*5.912,3.868,7.334,side>0?mint:haze,59,12.91);
    w.emitter(q,'rainSheet',side*8.177,8.947,15.19,side<0?mint:haze,2.744);
  }
  overhead(w,q,0,9.641,7.134,.07,2);
  sign(w,q,-10.261,6.341,12.663,0,1.129);
  vessel(w,q,10.221,-.146,14.412,1,0);
  blade(w,q,9.177,5.426,7.34,1,3);
  bundle(w,q,[-10.967,9.374,6.518],[10.217,13.144,17.186],2.491,5,.066,.169);
  panel(w,q,9.668,8.587,16.254,4,-1.072);
  a.post(-6.113,4.217,1,1.247);
  a.cart(-5.933,7.104,1,.098);
  a.machine(-6.234,11.591,1,quarter);
  a.machine(-6.212,13.389,0,quarter);
  a.bench(-6.291,16.136,0,quarter);
  a.barrel(-5.623,18.767,1,.117);
  a.service(5.987,5.528,0,-1.229);
  a.bin(6.039,8.417,1,1.483);
  a.sacks(5.721,10.591,4);
  a.covered(6.027,14.121,0,1.294);
  a.trunk(5.492,16.026,1,.292);
  fixture(w,77,'neonStand',-5.506,10.031,0,1.017);
  fixture(w,77,'junction',6.179,3.892,0,-quarter);
  fixture(w,77,'tubeRail',6.25,18.439,0,-quarter);
  fixture(w,77,'steamRiser',-6.021,19.691,1,quarter);
}

/** Two grounded bus decks separated by an open fault. The broken bay
 * is a real air gap, not a texture. Conduit pairs carried under both
 * landings split to opposite walls; their visible ends terminate in
 * opposed transformer pedestals outside the dash corridor. */
function breakerRun(w:District,q:Section,receiving:boolean) {
  const a=new Street(w,q),h=q.width*.5,d=q.length;
  const hand=receiving?1:-1;
  const clear=receiving?.34:5.478;
  for(const side of pair) {
    const main=side===hand,x=h+(main?4.137:6.417);
    const base=main?-2.638:-5.992;
    const n=receiving?3:2;
    for(let j=0;j<n;j++) {
      const s=clear+4.071+j*7.828;
      stack(w,q,side,s,x,j===1&&main?1:-1,main?6+j%2:5+(j%2)*3,97+hand+j*2,true,base);
      if(j===0||j===2)flyGallery(w,q,side*(x-1.783),base+5.196,s,side,j===2?0:1);
    }
    const s=clear+(main?10.821:4.131);
    slipTower(w,q,side*(x-1.056),-3.167,s,1,-side*1.117);
    overhead(w,q,side*(x-.609),-3.416,clear+11.143,quarter,1);
    bus(w,q,side*(h+1.099),-.317,clear+.19,d-.644);
    bus(w,q,side*(x-2.55),10.131,clear+.721,d-.819,side*1.441);
    if(main) {
      blade(w,q,side*(x-3.629),5.174,s-1.141,side,receiving?3:6);
      vessel(w,q,side*(x-.919),-2.781,s+5.461,side,1);
      relayBay(w,q,side,h-.488,clear+4.031,receiving?0:1);
    } else {
      blade(w,q,side*(x-4.86),5.679,s-.912,side,7);
      panel(w,q,side*(x-3.709),8.346,s+7.857,receiving?2:3,-side*1.153);
      coolers(w,q,side*(x-3.771),-3.167,s+9.536,0,2,quarter);
    }
    bundle(w,q,[side*(x-.661),12.441,s-.517],[side*(x-.783),9.119,d-1.917],2.119,4,.114,.187);
    bundle(w,q,[side*(x-.253),8.177,clear+1.461],[side*(x-1.106),13.117,clear+10.727],2.741,5,.088,.17);
    w.emitter(q,'rainSheet',side*(h+.89),5.739,d*.471,main?arc:haze,2.429);
    w.spill(q,side*(h-1.217),3.849,d-.894,main?flare:arc,78,14.119);
  }
  const y=receiving?11.373:14.189;
  const center=clear+9.421;
  overhead(w,q,.281,y,center,-hand*.141,2);
  rail(w,q,.417,y+3.92,d-4.236,1,hand*.131);
  cabin(w,q,hand*7.662,y-1.941,d-3.336,receiving?1:0,hand*.131);
  bundle(w,q,[-h-2.923,y+1.826,center-1.429],[h+2.193,y-.471,center+3.479],
    2.813,6,.069,.167);
  if(receiving) {
    a.cart(-5.648,3.429,0,.06);
    a.post(-5.767,6.147,1,1.477);
    a.bin(-5.687,10.122,0,quarter);
    a.sacks(-5.416,12.354,4);
    a.service(-5.183,19.416,1,1.368);
    a.barrel(-5.839,22.782,0,-.174);
    a.barrel(-5.497,23.694,1,-.063);
    a.trunk(4.894,6.913,2,.173);
    a.post(5.783,9.444,0,-quarter);
    a.covered(5.43,15.287,1,1.149);
    a.machine(5.942,19.374,0,-quarter);
    a.bench(5.917,22.564,0,-quarter);
    fixture(w,q.id,'relayDrone',-5.441,16.833,1,.918);
    fixture(w,q.id,'tubeRail',5.761,12.069,1,-quarter);
    fixture(w,q.id,'powerLead',4.985,17.584,1,.481);
    fixture(w,q.id,'steamRiser',-5.921,7.788,0,quarter);
  } else {
    a.cart(-6.074,4.731,1,.294);
    a.post(-5.947,6.662,0,1.274);
    a.machine(-6.491,14.759,0,quarter);
    a.machine(-6.44,16.587,1,quarter);
    a.bin(-6.56,21.676,0,quarter);
    a.trunk(-5.978,23.771,1,.262);
    a.trunk(6.196,4.791,3,.044);
    a.covered(6.162,8.779,0,1.331);
    a.service(6.401,14.43,1,-1.211);
    a.service(6.337,16.481,0,-1.264);
    a.cart(6.313,20.381,1,-.193);
    a.barrel(6.144,22.191,1,1.778);
    fixture(w,q.id,'junction',5.827,10.991,0,-quarter);
    fixture(w,q.id,'powerLead',5.617,12.134,1,-.452);
    fixture(w,q.id,'steamRiser',-6.351,18.561,1,quarter);
    fixture(w,q.id,'tubeRail',-6.066,11.547,0,quarter);
  }
}

function splitConductor(w:District) {
  const q=w.sections[99],d=q.length;
  for(const side of pair) {
    const active=side>0;
    const x=active?10.192:11.078,z=active?4.179:7.656;
    slipTower(w,q,side*x,-10.848,z,1,-side*1.067);
    tower(w,q,side*20.181,-6.471,z,active?1:2,-side*1.428);
    overhead(w,q,side*x,-11.196,z,quarter,0);
    sign(w,q,side*13.841,5.201,z+1.214,active?2:0,-side*.944);
    bundle(w,q,[side*14.836,10.174,z-1.426],[side*(x-.821),12.692,z+1.022],
      2.371,4,.127,.153);
    for(const j of [-1,0,1]) {
      const a=side*(5.811+.442*j);
      layConduit(w,q,[at(q,a,-1.376,-1.892),at(q,a,-1.411,.991),at(q,a,-1.886,1.563),
        at(q,a,-5.777,1.616),at(q,a,-6.447,2.173),
        at(q,side*x,-7.113,z)],j===0?.161:.141,j===1?copper:j?steel:oxide,4);
      layConduit(w,q,[at(q,side*x,-4.693,z),at(q,a,-5.714,d-2.438),at(q,a,-5.231,d-1.919),
        at(q,a,-1.977,d-1.89),at(q,a,-1.399,d-1.113),
        at(q,a,-1.339,d+1.757)],j===0?.173:.13,j===1?steel:j?oxide:copper,4);
    }
    w.emitter(q,'steam',side*6.589,-4.635,z,active?arc:haze,2.183);
    w.spill(q,side*6.313,-2.458,z,active?flare:arc,162,14.414);
  }
  rail(w,q,0,-8.514,5.512,1,-.137);
  overhead(w,q,0,14.014,5.923,-.121,3);
  bundle(w,q,[-10.259,13.794,7.535],[9.569,13.614,3.691],4.163,8,.12,.217);
  bundle(w,q,[-10.443,-3.164,7.246],[10.277,-3.799,3.991],3.03,5,.139,.231);
}

/** The approach climbs over eight metres of switch gear. Each side
 * is stepped to line up with a different storey and different bay. */
function ascent(w:District) {
  const q=w.sections[101];
  for(const side of pair) {
    const main=side<0;
    for(let i=0;i<3;i++) {
      const s=4.67+i*7.807,y=q.rise*s/q.length;
      const x=main?12.056:13.491;
      stack(w,q,side,s,x+.231*i,-1,main?6-i:5+i,16+side+i,true,y-4.293);
      if(i!==1)flyGallery(w,q,side*(x-2.371),y+1.053,s,side,(i/2+(main?1:0))%2);
      else vessel(w,q,side*(x-3.811),y-5.031,s,side,main?1:0);
    }
    bus(w,q,side*6.587,-1.193,.212,q.length-.32,q.rise);
    bus(w,q,side*8.233,9.143,.218,q.length-.213,q.rise);
    for(let i=0;i<3;i++) {
      const j=1-i;
      layConduit(w,q,[at(q,side*(6.446+j*.376),-1.721,0),at(q,side*(6.446+j*.376),q.rise-1.721,q.length)],
        i===2?.196:.144,i===0?oxide:steel,10);
    }
    slipTower(w,q,side*9.449,-.763,main?6.884:23.389,1,-side*1.018);
    overhead(w,q,side*9.034,-1.154,14.66,quarter,2);
    bundle(w,q,[side*9.214,11.843,5.761],[side*9.026,18.453,23.397],3.077,6,.108,.18);
    w.emitter(q,'steam',side*6.481,4.901,12.748,main?haze:bone,1.617);
    w.spill(q,side*4.522,main?4.971:8.631,main?7.413:19.576,main?flare:arc,58,13.418);
  }
  blade(w,q,-7.263,6.198,9.179,-1,8);
  blade(w,q,7.491,10.831,21.443,1,6);
  overhead(w,q,0,12.946,7.532,.067,3);
  overhead(w,q,0,18.469,27.114,-.019,2);
  nameplate(w,q,0,15.537,24.819,1);
  bundle(w,q,[-11.156,14.734,6.741],[9.875,18.391,18.585],2.843,5,.118,.207);
  bundle(w,q,[10.244,18.619,26.814],[-9.376,18.271,27.373],1.612,4,.077,.156);
  panel(w,q,8.816,9.612,11.783,2,-1.214);
}

/** Turbine inlet. The transfer bridge casts a dark bar across the top
 * of the well. The sag and stay lengths are bounded by the sight line
 * between the threshold and the upper flange of the generator. Reach
 * and all floor hardware stop outside the actual fighting lane.
 */
function switchyard(w:District,q:Section) {
  const s=14.367,height=9.968;
  overhead(w,q,0,height,s,.008,2);
  for(const side of pair) {
    const x=side*14.47,a=side>0;
    slipTower(w,q,x,.019,s,1,-side*.34);
    // Lateral shoes and separate returns clear the aperture, including
    // the space above the cover stands used by the precision patrol.
    for(const d of pair) {
      const rear=s+d*.633;
      layConduit(w,q,[at(q,x-side*1.166,4.697,rear),at(q,side*8.753,height-.325,rear)],
        d>0?.529:.376,d>0?iron:steel,5);
      layConduit(w,q,[at(q,x-side*1.317,5.979,rear),at(q,side*10.029,height-.369,rear)],
        .179,d>0?steel:oxide,4);
      layConduit(w,q,[at(q,x+side*1.126,12.131,rear),at(q,side*21.22,11.984,rear)],.279,iron,3);
    }
    // A working bay beneath the operator's elbow is lit from within;
    // the heavy back and the folded drip rail remain dark silhouettes.
    const p=setPiece(w,q,locate(q,x-side*.553,2.887,s-2.134,-side*.113),
      'lookout',0,steel,[0,-.057,0,6.437,.193,1.773]);
    part(w,p,[0,1.277,.836,6.423,2.488,.134],'rail');
    for(const j of pair) {
      part(w,p,[j*2.872,1.613,.851,.12,3.199,.17],'rail');
      part(w,p,[j*2.872,3.062,.899,.906,.137,.147]);
      layConduit(w,q,[at(q,x+side*j*.718,.878,s-1.222),
        at(q,x+side*j*1.866,2.817,s-2.551)],.192,iron,2);
    }
    bundle(w,q,[x-side*1.134,height-.841,s+.243],[side*6.369,height-.719,s-.197],
      1.769,5,.081,.161);
    bundle(w,q,[x,17.019,s-.099],[side*23.868,20.679,a?29.772:24.467],3.483,6,.171,.166);
    bundle(w,q,[x,12.938,s-1.09],[side*10.173,16.123,-3.819],3.113,5,.128,.176);
    bundle(w,q,[x+side*1.418,6.577,s+1.319],[side*22.601,9.834,23.917],2.947,5,.121,.171);
    w.spill(q,x-side*1.993,5.828,s-2.872,a?flare:arc,36.74,9.913);
    // The reverse view shoulders the portal with control rooms, a lift
    // and accommodation on either side of the narrow switch hall.
    const stop=side*12.687;
    tower(w,q,stop,1.731,-6.012,a?0:2,Math.PI);
    for(let j=0;j<2;j++) {
      stack(w,q,side,-5.463-7.833*j,20.874,-1,7+j,146+3*j+side,true,-4.223);
      flyGallery(w,q,side*19.486,4.892+j*3.915,-5.251-7.83*j,side,j);
    }
    overhead(w,q,side*17.032,10.268,-.315,0,0);
    panel(w,q,side*12.043,7.93,1.011,a?5:4,Math.PI+side*.193);
    for(let i=0;i<3;i++) {
      const mid=side*(7.438+.571*i);
      layConduit(w,q,[at(q,mid,-1.736,.981),at(q,mid,6.531,.979),
        at(q,mid+side*.587,7.436,.962),at(q,mid+side*1.197,7.913,.354),
        at(q,mid+side*1.193,16.277,.302),at(q,mid+side*1.193,17.448,-.934)],
        i===0?.321:.163,i===0?iron:i===1?oxide:copper,8);
    }
    w.spill(q,side*6.319,4.631,1.726,a?arc:flare,66,12.476);
  }
  bundle(w,q,[-13.483,9.616,s-.539],[13.617,9.712,s-.82],.858,4,.088,.114);
  rail(w,q,0,16.257,-3.017,0,.021);
  cabin(w,q,3.753,10.321,-2.847,1,Math.PI);
  overhead(w,q,.174,7.727,-.248,Math.PI,1);
  bundle(w,q,[-9.582,15.798,-3.672],[8.117,14.647,-4.221],3.897,6,.114,.153);
  for(const d of pair) {
    layConduit(w,q,[at(q,d*6.893,4.714,.327),at(q,d*9.611,7.518,.322)],.233,steel,3);
    bundle(w,q,[d*6.849,7.369,-.163],[d*8.757,10.144,-.636],1.125,4,.061,.152);
  }
}

export function crowns(w:District) {
  // One sloping handrail recipe for every ramp; no handrail on a
  // jump lip, horizontal grate or the start of the next flat deck.
  for(const q of w.sections)if(q.type==='riser')inclineRail(w,q);
  for(let i=0;i<3;i++) {
    landing(w,w.sections[70+2*i],i);
    pickup(w,w.sections[71+2*i],i);
  }
  yoke(w,w.sections[76],false);
  yoke(w,w.sections[103],true);
  for(const side of pair) {
    rim(w,w.sections[76],side,false);
    rim(w,w.sections[103],side,true);
  }
  hollowApron(w,w.sections[76]);
  dynamoApron(w,w.sections[103]);
  metering(w,w.sections[76],false);
  metering(w,w.sections[103],true);
  switchyard(w,w.sections[103]);
  afterglow(w);
  breakerRun(w,w.sections[98],false);
  splitConductor(w);
  breakerRun(w,w.sections[100],true);
  ascent(w);
  switchRoom(w,w.sections[102]);
}
