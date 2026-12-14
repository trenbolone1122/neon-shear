/**
 * Flux Foundry · rolling line, pour floor and return stage.
 *
 * Opposite the yellow-white hot path is a water-cooled blue path.
 * Seen up close they separate from one another and turn into a
 * header and a pair of warm risers. The excess pressure is relieved
 * above the roof of the works. Only at the exposed pour floor can
 * the whole path of the hot bar be read as one machine.
 *
 * q60: keep the relief line AND the two lateral crossovers usable.
 * q62, q69: the north wall turns the sight line, not the player.
 * q65: all service lines behind the continuous wall stay out of
 * either guide wing. Never put feet on the wall-run take-off.
 */
import {at,type District,type Section} from './blueprint';
import {blade,locate,overhead,panel,part,relative,ring,setPiece,stack} from './landing';
import {anneal,pourPlant,furnace,exhaust} from './smelter';
import {tunnelRoof,shutter,rib} from './service-tunnels';
import {relayBay} from './switchboard';
import {copper,iron,oxide,pair,pi,quarter,steel} from './hardware';
import {nameplate,slipTower} from './armature';
import {coolers,flyGallery} from './saffron-kit';
import {rail,sign} from './airwell';
import {bundle,layConduit} from './suspension';
import {fixture} from './fixtures';
import {Street} from './street-life';
import {installStrip} from './circuit-lane';

const amber=0xff972c,ice=0x79d4ff,hot=0xff4713,pale=0xffca88;

/** Follows the slope when a and b have different heights. Each
 * pipe is brought back into the wall separately: the taper of the
 * header is real even when looking along the narrow axis. */
function feeds(w:District,q:Section,d:number,r:number,s0:number,s1:number,a:number,b=a) {
  for(let i=0;i<3;i++) {
    const x=d*(r-i*.431),rad=[.287,.146,.106][i],t=s0+.399*i,z=s1-.399*i;
    const l=a-.318*i+.399*i*(b-a)/(s1-s0),h=b-.318*i-.399*i*(b-a)/(s1-s0);
    layConduit(w,q,[at(q,d*(r+1.87),l-.923,t-.121),at(q,x+d*.593,l-.621,t-.121),
      at(q,x,l-.127,t+.267),at(q,x,l,t+1.011),at(q,x,h,z-1.086),
      at(q,x,h-.167,z-.432),at(q,x+d*.633,h-.816,z),
      at(q,d*(r+1.672),h-1.382,z)],rad,[oxide,iron,copper][i],Math.ceil((s1-s0)/2.865));
  }
}

/** Stock in from the outer dock. One spare shutter bay either side
 * of the gate leaves the actual corners unobstructed. The annular
 * transfer line is visible from both hall entries. */
function ingotHall(w:District,q:Section) {
  const r=q.width*.5-.244,slide=q.id===56,out=q.id===63;
  const a=new Street(w,q);
  const row=slide?[2.98,8.723,20.577,25.512]:out?[3.12,8.831,14.542,20.253,25.964]:
    [3.099,8.787,14.475,20.163,25.851];
  tunnelRoof(w,q,1,slide?[2.936,8.624,13.26,18.984,24.374]:
    out?[2.73,8.47,14.216,19.947,25.971]:[2.581,8.269,13.957,19.645,25.333,30.136]);
  for(const d of pair) {
    const right=d>0;
    const order=slide?(right?[2,0,1,3]:[3,1,0,2]):out?(right?[1,3,0,2,1]:[0,1,2,0,3]):
      right?[0,1,2,0,3]:[1,0,3,1,0];
    for(let j=0;j<row.length;j++) {
      const s=row[j];
      if(j>0&&(!slide||j===1))rib(w,q,d,r,s-2.849,1);
      switch(order[j]) {
        case 0:anneal(w,q,locate(q,d*r,0,s,-d*quarter));break;
        case 1:shutter(w,q,d,r,s,1);break;
        case 2:relayBay(w,q,d,r,s,1);break;
        case 3:relayBay(w,q,d,r,s,0);break;
      }
    }
    if(slide) {
      rib(w,q,d,r,11.878,1);
      rib(w,q,d,r,17.749,1);
    }else {
      rib(w,q,d,r,28.796,1);
      if(!out) {
        const x=d*(r-.494);
        layConduit(w,q,[at(q,x,0,30.273),at(q,x,4.766,30.273),at(q,x,5.321,30.621),
          at(q,x,5.321,32.72)],.448,oxide,3);
        layConduit(w,q,[at(q,x-d*.629,.057,30.476),at(q,x-d*.629,4.675,30.476),
          at(q,x,5.17,31.327)],.201,steel,2);
      }
    }
    feeds(w,q,d,r-.117,.194,q.length-.246,5.354);
  }
  installStrip(w,q,slide?2.015:out?-3.472:4.312,.578,q.length-.374,1);
  if(slide) {
    a.trunk(-2.693,6.283,2,.174);
    a.barrel(-2.875,7.414,1,.287);
    a.sacks(2.696,4.219,4);
    a.barrel(2.821,19.188,0,.637);
    fixture(w,q.id,'powerLead',2.764,18.092,1,-quarter);
    fixture(w,q.id,'steamRiser',-2.176,24.394,0,quarter);
    fixture(w,q.id,'tubeRail',2.642,23.284,1,-quarter);
  }else if(!out) {
    a.cart(-4.879,3.685,0,.162);
    a.trunk(-4.621,5.421,1,.394);
    a.sacks(-4.767,6.586,4);
    a.covered(4.703,9.371,1,-.242);
    a.barrel(4.957,7.789,1,.279);
    a.machine(-5.091,15.497,0,quarter);
    a.barrel(-4.593,17.061,0,.213);
    a.trunk(4.471,20.104,3,.296);
    a.trunk(4.686,21.388,1,-.146);
    a.bin(-4.871,23.718,0,quarter);
    a.cart(4.789,27.171,1,-.391);
    a.sacks(4.632,28.551,3);
    fixture(w,q.id,'neonStand',4.469,4.843,1,-1.082);
    fixture(w,q.id,'junction',-4.267,10.941,0,quarter);
    fixture(w,q.id,'relayDrone',4.772,13.879,0,-1.122);
    fixture(w,q.id,'tubeRail',-4.734,21.117,1,quarter);
    fixture(w,q.id,'steamRiser',-4.632,28.186,1,quarter);
  }else {
    a.trunk(3.682,3.288,3,.614);
    a.cart(3.913,5.249,0,-.736);
    a.bin(-3.941,7.261,0,quarter);
    a.sacks(-3.833,8.426,4);
    a.barrel(3.699,12.627,1,.619);
    a.covered(3.512,14.368,0,-.242);
    a.machine(4.262,18.869,1,-quarter);
    a.barrel(3.671,20.271,0,.627);
    a.trunk(-3.474,19.819,1,.184);
    a.trunk(-3.659,21.033,3,-.197);
    a.sacks(3.826,25.518,3);
    fixture(w,q.id,'powerLead',-3.762,4.593,1,quarter);
    fixture(w,q.id,'steamRiser',3.872,10.841,1,-quarter);
    fixture(w,q.id,'junction',-3.631,17.847,0,quarter);
    fixture(w,q.id,'neonStand',-3.739,26.739,1,.763);
  }
}

/** A single rising header forks through two relief valves into
 * the pipes feeding both nozzles. Towers of stacked refractory
 * shields wrap the central cauldron; the two chimneys sit on the
 * flat top flange. Keep the electrotype out in front, NOT printed
 * directly on the furnace: it should shift against the exhausts. */
function castingHead(w:District,q:Section) {
  furnace(w,q,0,14.316,36.194);
  rail(w,q,0,11.436,32.733,0,0);
  overhead(w,q,0,14.997,38.492,0,2);
  overhead(w,q,0,22.796,37.923,0,1);
  nameplate(w,q,0,9.037,30.417,5);
  // A separate, inhabited reverse of the header. The small two-unit
  // clearance board is tucked inside the sign frame on a bolted
  // plenum, looking back into the operational half of the building.
  panel(w,q,.142,8.738,31.811,7,pi);
  for(const d of pair) {
    const u=d*9.686;
    pourPlant(w,q,u,0,35.486,-d*.071);
    exhaust(w,q,d*3.092,22.81,36.142);
    slipTower(w,q,d*15.36,-2.884,37.589,1,-d*.46);
    // A thick unbroken throat ties the hot end of the trough to
    // the distributor. Cooler returns above it are individually
    // tangent at each turn, not a diagonal stretched to the ladle.
    layConduit(w,q,[at(q,d*1.927,16.011,36.117),at(q,d*3.967,16.166,36.117),
      at(q,d*5.097,16.631,36.117),at(q,d*7.748,16.631,36.117),
      at(q,d*9.157,16.332,35.496),at(q,u,15.689,35.496),
      at(q,u,14.861,35.496)],.847,oxide,6);
    layConduit(w,q,[at(q,d*6.197,20.237,35.693),at(q,d*8.436,20.237,35.693),
      at(q,d*10.579,18.879,35.693),at(q,d*11.108,17.619,35.693),
      at(q,d*11.108,14.687,35.693)],.379,steel,5);
    layConduit(w,q,[at(q,d*5.586,21.642,36.97),at(q,d*9.713,21.642,36.97),
      at(q,d*12.631,18.248,36.97),at(q,d*14.153,18.248,36.97)],.621,iron,4);
    layConduit(w,q,[at(q,d*3.081,26.034,36.476),at(q,d*4.209,24.214,37.136),
      at(q,d*7.106,24.214,37.136),at(q,d*11.463,20.416,37.136),
      at(q,d*14.872,20.416,37.136)],.237,oxide,5);
    for(let j=0;j<2;j++) {
      const x=d*(4.131+.492*j),y=14.351-.367*j;
      layConduit(w,q,[at(q,x,11.623,32.819),at(q,x,13.411,33.326),
        at(q,x,y,34.453),at(q,x,14.971,38.693)],.236-j*.074,j?copper:iron,3);
    }
    // Fasteners for the heat shield and rear track. No vertical
    // post in the middle of the through opening below the type.
    layConduit(w,q,[at(q,d*13.147,11.526,32.717),at(q,d*13.149,11.528,35.942),
      at(q,d*13.847,11.842,37.469),at(q,d*15.299,11.842,37.469)],.492,iron,3);
    layConduit(w,q,[at(q,d*11.984,7.218,37.221),at(q,d*13.017,8.441,36.374),
      at(q,d*13.017,10.146,33.114),at(q,d*13.017,11.39,32.91)],.293,oxide,3);
    bundle(w,q,[d*7.41,16.917,35.763],[d*14.71,16.787,37.291],3.673,5,.067,.124);
    bundle(w,q,[d*6.33,20.271,36.911],[d*14.011,22.071,37.229],3.436,5,.063,.151);
    w.emitter(q,'steam',d*11.442,.232,31.862,d<0?amber:ice,1.176);
    w.spill(q,u*.872,4.424,30.103,d<0?amber:hot,76.179,12.247);
  }
  bundle(w,q,[-6.014,14.483,38.129],[6.227,14.512,38.427],3.66,5,.067,.151);
  w.spill(q,0,8.479,24.881,hot,38.467,15.414);
}

/** Cross-port of the pump hall. Before z=8 there is NO obstacle
 * crossing the relief road. A pair of dark knuckles closes the
 * view overhead further on; the hot face stays framed below them. */
function pumpHall(w:District,q:Section,d:number) {
  const right=d>0;
  for(let i=0;i<6;i++) {
    const s=3.676+i*7.793;
    const r=right&&i===0?22.62:i>2?(i===4?19.733:17.939):14.868;
    const lower=i>2||i===0&&right?-1:[3,1,0,4,3,0][i];
    stack(w,q,d,s,r,lower,8+(i+d+1)%3,226+i+2*d,true,lower<0?-5.117:0);
    if(i!==4)flyGallery(w,q,d*(r-2.163),i%2===0?4.974:9.265,s,d,+(i%2===+right));
    if(i===2||i===5) {
      const u=d*(r-2.76);
      blade(w,q,u,8.461,s+1.647,d,right?2:3);
      layConduit(w,q,[at(q,u+d*.391,-9.666,s-3.277),at(q,u+d*.391,8.391,s-3.277),
        at(q,u+d*1.113,9.175,s-3.277),at(q,u+d*2.834,9.175,s-3.277)],.393,oxide,5);
    }
  }
  for(const i of [0,1,2,3,4]) {
    if(i===0&&right)continue;
    const z=4.04+i*5.775;
    if(i===4) {
      overhead(w,q,d*14.119,6.166,27.318,quarter,0);
      sign(w,q,d*13.843,12.027,28.911,right?0:2,-d*.777);
      continue;
    }
    if(i===1||i===3&&right)anneal(w,q,locate(q,d*12.719,.017,z,-d*quarter));
    else if(i===0||i===2&&right)shutter(w,q,d,12.61,z,1);
    else relayBay(w,q,d,12.645,z,+right);
    rib(w,q,d,12.593,z+2.814,1);
  }
  for(const s of [26.445,43.312]) {
    const x=d*(s>40?12.82:12.372);
    coolers(w,q,x,-4.516,s,+right,2,-d*quarter);
    feeds(w,q,d,14.336,s-3.44,s+3.391,5.031);
  }
  feeds(w,q,d,12.894,right?8.023:.117,23.997,5.978);
  feeds(w,q,d,13.477,.417,25.911,12.163);
  // The vertical pump return sits at 12.47 m. Carry the two headers
  // out past that face on cantilevers so the entire strip of type is
  // in front of it, even on the oblique sightline from the jump lip.
  panel(w,q,d*10.214,9.633,right?18.361:18.183,right?6:3,-d*.846);
  ring(w,q,d*13.997,6.078,40.748,+right,-d*.436);
  for(let j=0;j<2;j++) {
    const x=d*(11.972-j*.478),s=8.576+j*.793;
    layConduit(w,q,[at(q,x,-.869,s),at(q,x,3.111-j,s),
      at(q,d*(8.867-j*.327),6.478-j,s),at(q,d*(8.867-j*.327),11.382,s),
      at(q,x,14.673,s+3.196)],j?.251:.442,j?oxide:iron,5);
  }
  layConduit(w,q,[at(q,d*12.027,6.127,10.643),at(q,d*10.788,5.216,11.493),
    at(q,d*10.791,4.612,14.333),at(q,d*12.773,4.612,15.716)],.289,iron,3);
  bundle(w,q,[d*8.793,10.503,8.883],[d*12.841,13.078,18.072],1.014,6,.083,.168);
  bundle(w,q,[d*12.914,11.734,20.27],[d*13.437,10.549,32.579],3.731,5,.091,.179);
  w.emitter(q,'steam',d*10.378,.041,13.245,right?ice:pale,1.379);
  w.spill(q,d*8.333,3.177,14.367,right?ice:amber,51.119,11.324);
}

function pourFloor(w:District,q:Section) {
  const a=new Street(w,q);
  castingHead(w,q);
  for(const d of pair)pumpHall(w,q,d);
  overhead(w,q,0,11.719,8.831,0,3);
  panel(w,q,10.376,12.351,9.918,6,pi);
  for(const d of pair) {
    w.spill(q,d*7.717,3.216,26.023,amber,98.224,13.318);
    // The headers are tied to a bracket on each end post of the
    // original receiving throat, rather than floating on the back.
    layConduit(w,q,[at(q,d*11.893,4.573,14.483),at(q,d*12.471,5.726,14.483),
      at(q,d*12.471,8.822,14.483),at(q,d*12.812,9.313,14.483)],.378,iron,4);
    overhead(w,q,d*13.461,8.537,20.148,quarter,0);
    bundle(w,q,[d*12.993,14.174,29.772],[d*9.02,11.443,10.613],.796,5,.072,.147);
  }
  bundle(w,q,[-11.731,14.573,11.541],[11.742,14.812,11.638],3.368,4,.071,.117);
  w.spot(q,-10.384,7.469,16.049,-5.457,.123,11.446,0xff871f,1149,.569,23,.161);
  installStrip(w,q,-6.318,.723,44.378,1);
  installStrip(w,q,6.863,.723,44.378,0);
  a.trunk(-9.337,2.684,2,.348);
  a.covered(-9.263,4.673,0,.151);
  a.barrel(-8.138,5.411,1,.246);
  a.sacks(-8.769,6.657,4);
  a.machine(9.823,9.964,1,-quarter);
  a.barrel(9.691,11.327,0,.128);
  a.cart(-8.744,12.667,0,.347);
  a.trunk(-8.283,14.314,1,.227);
  a.barrel(-9.139,14.791,1,.762);
  a.barrel(-9.224,15.616,0,.311);
  a.trunk(9.427,16.983,3,.451);
  a.sacks(9.177,18.084,3);
  a.bin(-9.669,19.697,0,quarter);
  a.machine(-9.873,21.363,0,quarter);
  a.covered(9.911,22.491,1,-.794);
  a.cart(9.428,24.733,0,.421);
  a.trunk(-9.77,24.435,2,.046);
  a.trunk(-9.718,25.794,3,-.269);
  a.sacks(-10.123,27.139,4);
  a.machine(10.312,30.424,0,-quarter);
  a.barrel(9.136,30.492,1,.782);
  a.cart(-9.443,30.366,1,-.412);
  a.barrel(-9.838,31.941,1,.396);
  a.machine(-9.723,40.447,1,quarter);
  a.covered(9.982,41.114,0,.098);
  a.sacks(9.887,43.337,3);
  fixture(w,q.id,'steamRiser',-8.417,9.417,1,quarter);
  fixture(w,q.id,'neonStand',8.782,13.611,1,-1.051);
  fixture(w,q.id,'junction',8.193,19.088,1,-quarter);
  fixture(w,q.id,'tubeRail',-8.841,22.907,0,quarter);
  fixture(w,q.id,'powerLead',-8.568,27.849,1,quarter);
  fixture(w,q.id,'steamRiser',8.347,27.731,1,-quarter);
  fixture(w,q.id,'relayDrone',8.179,31.868,0,-1.046);
  fixture(w,q.id,'tubeRail',-8.377,39.195,1,quarter);
  fixture(w,q.id,'junction',8.711,43.039,0,-quarter);
}

/** Between the two coatings halls the service tower is open. The
 * feed lines above the slope climb together, then elbow back up into
 * the annealing plant. On the return, the low gantry changes side to
 * expose the blue exhaust and orange clearance paint on the right. */
function grade(w:District,q:Section) {
  const upper=q.id===67,n=q.length,side=upper?1:-1;
  for(const d of pair) {
    const near=side===d;
    const base=near?9.827:13.843;
    for(let i=0;i<4;i++) {
      const s=3.611+i*7.781,h=q.rise*s/n;
      const r=base+(i===1&&!near?2.761:0);
      stack(w,q,d,s,r,-1,8+(i%2),221+q.id+3*d+i,true,h-11.276);
      if(i===0||i===2) {
        flyGallery(w,q,d*(r-1.993),h+4.213,s,d,+upper);
        layConduit(w,q,[at(q,d*(r-2.493),h-15,s-1.959),at(q,d*(r-2.493),h+7.719,s-1.959),
          at(q,d*(r-1.357),h+8.971,s-1.959),at(q,d*r,h+8.971,s-1.959)],.491,iron,6);
      }
      if(i===1||i===3) {
        const angle=-d*(i===1?.916:quarter);
        anneal(w,q,locate(q,d*(r-1.874),h-1.192,s,angle));
        coolers(w,q,d*(r-2.166),h-5.652,s,+upper,1,angle);
        if(i===1&&near)blade(w,q,d*(r-2.624),h+7.047,s+1.344,d,upper?2:3);
      }
    }
    feeds(w,q,d,near?6.938:8.011,.663,n-.773,3.743,3.743+q.rise);
    feeds(w,q,d,base-1.748,.783,n-.781,9.123,9.123+q.rise);
    for(let j=0;j<3;j++) {
      const s=(j+.5)*n/3,h=s*q.rise/n;
      bundle(w,q,[d*(base-1.884),h+4.963,s-3.872],[d*(base-1.521),h+8.134,s+3.811],
        2.077,4,.069,.176);
      w.spill(q,d*4.156,h+2.873,s,near?amber:ice,35.337,9.182);
    }
    if(!near) {
      sign(w,q,d*8.47,8.933,12.615,upper?0:2,-d*.776);
      panel(w,q,d*9.197,12.859,n-6.369,upper?3:6,-d*.833);
    }
  }
  const z=upper?8.743:n-10.627;
  overhead(w,q,0,9.964+z*q.rise/n,z,0,1);
  bundle(w,q,[-9.472,12.119+z*q.rise/n,z+1.732],[10.927,11.377+z*q.rise/n,z+2.733],2.379,5,.063,.112);
}

/** The approach splits around a maintenance trench. Stop before
 * s=15 on the east bank. The return is on a setback continuous wall
 * fifteen metres beyond the edge of the central service walk. */
function split(w:District,q:Section,gap:Section) {
  const a=new Street(w,q);
  for(const d of pair) {
    const right=d>0;
    for(let i=0;i<3;i++) {
      const s=3.873+i*7.779,x=right&&i===2?22.629:10.423;
      stack(w,q,d,s,x,i===2&&right?-1:(i*3+1)%5,8+i,256+i+3*d,true,i===2&&right?-7.662:0);
      if(i!==2) {
        if((i===0)===right)anneal(w,q,locate(q,d*8.471,.004,s,-d*quarter));
        else relayBay(w,q,d,8.421,s,+right);
        flyGallery(w,q,d*8.187,5.277,s,d,+right);
      }
    }
    if(!right) {
      rib(w,q,d,8.398,14.441,1);
      shutter(w,q,d,8.136,18.914,1);
      panel(w,q,-8.162,7.716,17.813,3,1.117);
      blade(w,q,-7.962,7.134,6.123,-1,3);
    }else {
      panel(w,q,8.219,7.927,9.617,6,-1.02);
      blade(w,q,7.918,6.411,4.143,1,2);
      sign(w,q,19.764,5.443,19.736,2,-1.299);
    }
    const stop=right?14.318:22.757;
    feeds(w,q,d,8.774,.283,stop,5.746);
    bundle(w,q,[d*8.977,8.224,.522],[d*9.021,9.381,stop],3.621,5,.073,.139);
    const x=right?22.663:11.247;
    stack(w,gap,d,3.421,x,-1,9,243+d,true,-6.34);
    flyGallery(w,gap,d*(x-1.884),4.346,3.419,d,+right);
    exhaust(w,gap,d*(x-2.217),-7.172,3.414);
    for(let i=0;i<2;i++) {
      const u=d*(x-2.536-i*.793);
      layConduit(w,gap,[at(gap,u,-16.847,2.064),at(gap,u,6.142+i*.737,2.064),
        at(gap,u+d*.797,7.219+i*.737,2.064),at(gap,u+d*4.226,7.219+i*.737,2.064)],.33-.082*i,
        i?oxide:iron,7);
    }
    feeds(w,gap,d,x-1.017,-2.932,10.319,8.921);
    bundle(w,gap,[d*(x-1.641),8.886,-3.026],[d*(x-.886),10.771,10.576],3.276,6,.07,.142);
    w.emitter(gap,'steam',d*(x-3.361),.933,1.592,right?ice:amber,1.163);
  }
  installStrip(w,q,-4.611,.257,22.284,1);
  overhead(w,q,1.897,11.385,7.376,0,1);
  overhead(w,gap,4.731,12.766,3.364,0,2);
  bundle(w,gap,[-9.827,14.442,2.993],[20.819,14.614,2.286],4.534,6,.076,.164);
  a.cart(-5.874,4.384,1,.22);
  a.trunk(-5.796,5.773,2,.078);
  a.covered(5.736,5.722,1,.051);
  a.sacks(5.694,7.478,4);
  a.machine(-6.287,9.677,1,quarter);
  a.barrel(-5.941,11.223,0,.317);
  a.bin(5.877,11.849,0,-quarter);
  a.trunk(-5.971,18.426,3,.341);
  a.barrel(-6.163,19.746,1,.231);
  fixture(w,q.id,'tubeRail',5.982,9.243,1,-quarter);
  fixture(w,q.id,'neonStand',-5.627,14.482,1,1.13);
  fixture(w,q.id,'powerLead',-5.818,21.274,0,quarter);
  w.spill(gap,15.692,3.584,5.313,amber,38.626,9.753);
}

/** The outside of each elbow is a quench tower. The slot in the
 * ceiling behind it gives a direct view up between the three stacks.
 * The entrance to the next hall is recessed between a pair of
 * enamel feet, rather than merely marked by a gap in the rail. */
function quench(w:District,q:Section) {
  const last=q.id===69,a=new Street(w,q),h=q.width*.5,n=q.length;
  for(let i=0;i<4;i++) {
    const s=3.774+i*7.784;
    stack(w,q,1,s,h+1.742,(i*3+1)%5,6+i,275+i+q.id,true);
    flyGallery(w,q,h-.117,6.22,s,1,i%2);
    if(i===(last?0:1)||i===2)anneal(w,q,locate(q,h-.071,0,s,-quarter));
    else if(i!==3)relayBay(w,q,1,h-.018,s,+last);
  }
  for(const d of pair) {
    const r=h+7.73*d;
    const p=setPiece(w,q,locate(q,-h+.42,0,r,quarter),'enamelPier',last?3:2,steel,[0,3.158,0,1.811,6.314,1.382]);
    part(w,p,[0,2.101,.749,.864,1.777,.312]);
    layConduit(w,q,[at(q,-h+.368,6.173,r),at(q,-h+.368,10.492,r)],.387,oxide,3);
    layConduit(w,q,[at(q,-h+.613,6.091,r),at(q,-h+.613,7.644,r),
      at(q,-h+.613,9.696,r-d*1.941)],.231,steel,2);
    slipTower(w,q,d*11.869,-5.466,n+3.717,+last,-d*.477);
    sign(w,q,d*10.824,7.814,n+.115,d>0?0:2,-d*.341);
    layConduit(w,q,[at(q,d*4.527,11.114,n+5.327),at(q,d*7.682,11.114,n+5.327),
      at(q,d*9.776,13.224,n+5.327),at(q,d*11.926,13.224,n+5.327)],.391,iron,4);
  }
  overhead(w,q,-h+.472,10.617,h,quarter,1);
  if(last)nameplate(w,q,-h+1.477,8.411,h,0,quarter);
  overhead(w,q,0,6.299,n+3.794,0,3);
  rail(w,q,0,14.643,n+4.299,1,.053);
  for(let i=0;i<3;i++) {
    const x=5.784*(i-1);
    anneal(w,q,locate(q,x,0,n+1.342));
    exhaust(w,q,x,6.327,n+3.811);
    layConduit(w,q,[at(q,x,4.473,n+1.943),at(q,x,5.153,n+1.994),
      at(q,x,5.631,n+2.472),at(q,x,5.631,n+3.673),at(q,x,6.743,n+3.673)],.536,oxide,3);
  }
  panel(w,q,.033,8.682,n+1.193,last?6:3,0);
  if(!last) {
    // A lower frame over the second crossed way. Both arms sit
    // outside the turn itself and preserve the return to the portal.
    for(const d of pair) {
      const x=11.436*d;
      layConduit(w,q,[at(q,x,-.471,21.672),at(q,x,4.124,21.672),
        at(q,x*.752,7.24,21.672),at(q,x*.752,11.73,21.672)],.527,iron,6);
      layConduit(w,q,[at(q,x+d*.83,1.245,21.174),at(q,x+d*.83,4.471,21.174),
        at(q,x*.791,8.477,21.174),at(q,x*.791,11.548,21.174)],.263,oxide,4);
      w.spill(q,d*5.891,3.887,n-2.416,hot,79.283,11.384);
    }
    overhead(w,q,0,11.643,21.321,0,3);
    bundle(w,q,[-9.118,11.173,20.871],[8.881,11.448,20.751],1.761,4,.063,.129);
  }
  blade(w,q,h-1.416,9.874,17.432,1,last?2:3);
  feeds(w,q,1,h-.874,1.177,n-.447,5.613);
  bundle(w,q,[-h+.331,11.057,h+1.629],[h+.733,12.617,h-3.84],4.372,6,.069,.168);
  bundle(w,q,[-h+.339,10.327,h+6.448],[h-.329,8.389,n-2.773],3.774,4,.053,.115);
  installStrip(w,q,6.273,.367,n-.739,1);
  a.machine(h-3.377,4.778,1,-quarter);
  a.trunk(h-3.416,6.616,2,.288);
  a.cart(h-4.046,11.743,0,.432);
  a.barrel(h-4.497,13.138,1,.187);
  a.sacks(h-4.171,14.331,3);
  a.covered(h-4.437,n-7.863,0,.234);
  a.bin(h-4.442,n-5.653,1,-quarter);
  a.barrel(h-5.361,n-4.611,1,.913);
  a.machine(-8.471,n-2.337,0,.756);
  a.trunk(-6.651,n-2.318,1,.399);
  a.sacks(-5.467,n-2.427,4);
  a.cart(6.482,n-2.091,1,.636);
  a.barrel(-11.688,3.227,0,.076);
  a.trunk(-10.916,4.417,3,-.097);
  fixture(w,q.id,'junction',h-3.733,8.838,0,-quarter);
  fixture(w,q.id,'steamRiser',h-4.217,17.314,1,-quarter);
  fixture(w,q.id,'relayDrone',3.232,n-3.565,0,-.337);
  fixture(w,q.id,'neonStand',-9.731,n-5.967,1,1.146);
  w.emitter(q,'steam',-5.071,.421,n-1.413,pale,1.281);
  w.spill(q,-h+4.413,3.721,h,last?amber:ice,51.174,11.218);
}

/** The open service span is round the back of the hot side. A
 * luminous down-comer in the neighbouring well shows the vertical
 * scale past the rail. Its light stays to the right, away from the
 * continuous board used by the runner. */
function returnLine(w:District,q:Section) {
  const gap=q.id===65,ledge=q.id===64,last=q.id===68;
  const a=new Street(w,q),n=q.length;
  for(const d of pair) {
    const right=d>0;
    const h=gap?(right?16.311:9.517):ledge?(right?11.866:9.591):
      (last===right?9.829:13.543);
    for(let i=0;i<3;i++) {
      const z=3.827+i*7.786,r=h+(i%2?.973:0);
      const open=gap||ledge;
      stack(w,q,d,z,r,open?-1:(i*3+1)%5,7+(i*3+q.id)%3,329+q.id+3*d+i,true,open?-9.76:0);
      flyGallery(w,q,d*(r-1.674),i===1?6.151:4.237,z,d,+(right===last));
      if(!gap||!right) {
        for(let j=0;j<2;j++) {
          const x=d*(r-1.966-.712*j),s=z-2.646-.458*j;
          layConduit(w,q,[at(q,x,open?-15.735:-2.173,s),at(q,x,9.133,s),
            at(q,x+d*.78,10.038,s),at(q,d*r,10.038,s)],j?.267:.441,j?oxide:iron,6);
        }
      }
      if(i===1&&!gap) {
        const x=d*(ledge?r-3.076:7.697);
        anneal(w,q,locate(q,x,ledge?-.901:.023,z,-d*quarter));
        if(ledge)coolers(w,q,x,-4.617,z,+last,1,-d*quarter);
      }
      if(i!==1&&(last||!ledge&&!gap&&right)) {
        if(i===2&&right)shutter(w,q,d,7.074,z,1);
        else relayBay(w,q,d,7.149,z,+(i!==0));
      }
    }
    if(!gap) {
      const angle=-d*.721;
      if(right===last)blade(w,q,d*(h-2.336),8.342,8.146,d,last?3:2);
      else panel(w,q,d*(h-2.624),7.476,12.346,last?6:3,angle);
      if(ledge&&right||!ledge&&!right)sign(w,q,d*(h-2.361),8.774,n-4.727,last?2:0,angle);
      if(last||right||ledge)feeds(w,q,d,ledge?h-1.441:7.473,.482,n-.438,5.161);
    }
    feeds(w,q,d,h-1.172,.354,n-.33,12.228);
    bundle(w,q,[d*(h-2.443),10.572,.738],[d*(h-1.619),11.621,n-.738],4.771,6,.069,.123);
    w.spill(q,d*3.649,3.783,n*.393,d>0?ice:amber,38.129,9.243);
  }
  if(gap) {
    pourPlant(w,q,9.193,-5.721,11.171,-1.383);
    slipTower(w,q,12.634,-11.322,16.234,1,-.796);
    for(const s of [9.977,12.251]) {
      layConduit(w,q,[at(q,9.203,8.886,s),at(q,9.203,11.494,s),at(q,10.214,12.321,s),
        at(q,14.274,12.321,s),at(q,15.216,11.641,s),at(q,16.681,11.641,s)],.401,oxide,4);
    }
    overhead(w,q,3.461,14.453,9.221,0,3);
    ring(w,q,10.827,4.527,17.317,0,-.711);
    w.spill(q,4.724,2.109,11.073,amber,54.617,10.463);
  }else if(ledge) {
    overhead(w,q,0,11.359,13.983,0,1);
    bundle(w,q,[-8.627,11.329,13.348],[10.674,10.083,14.832],2.326,5,.066,.172);
    a.trunk(-2.578,6.227,2,.263);
    a.barrel(2.881,16.589,0,.132);
    fixture(w,q.id,'powerLead',2.871,9.899,1,-quarter);
  }else {
    overhead(w,q,0,last?10.318:12.174,last?9.233:16.688,0,1);
    installStrip(w,q,last?4.039:-4.237,.437,n-.349,+last);
    a.covered(4.669,4.671,1,.067);
    a.trunk(4.628,6.177,0,.361);
    a.cart(-4.833,9.147,1,-.266);
    a.barrel(-4.642,10.673,0,.528);
    a.machine(4.847,13.871,+last,-quarter);
    a.sacks(4.629,15.751,4);
    a.bin(-4.894,17.875,0,quarter);
    a.trunk(-4.629,19.474,3,.451);
    a.barrel(4.916,21.198,1,.578);
    fixture(w,q.id,'junction',4.587,9.268,1,-quarter);
    fixture(w,q.id,'tubeRail',-4.571,13.768,1,quarter);
    fixture(w,q.id,'steamRiser',4.631,18.917,+last,-quarter);
    if(last)fixture(w,q.id,'neonStand',-4.743,5.867,1,1.053);
  }
}

export function fluxFoundry(w:District) {
  for(const i of [56,57,63])ingotHall(w,w.sections[i]);
  for(const i of [58,67])grade(w,w.sections[i]);
  split(w,w.sections[59],w.sections[60]);
  pourFloor(w,w.sections[61]);
  for(const i of [62,69])quench(w,w.sections[i]);
  for(const i of [64,65,66,68])returnLine(w,w.sections[i]);
}
