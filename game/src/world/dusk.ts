/**
 * Dusk Array · music in a city of pumps.
 *
 * From the porcelain roof garden the route sinks into two technical
 * rooms, then comes up under a control bridge in an outdoor hall.
 * A bank of amplifiers silhouettes the balcony, three ranks of tuneable
 * crystals project the district's mark above the gate and a foreman's
 * line etched down the ground travels towards the luminous wave.
 *
 * Below the two following flumes the second half of that pattern is
 * exposed in cross section. Hold the head above the open side of the
 * two air gaps, not in the space swept by a person riding the wall.
 */
import {at,type District,type Section} from './blueprint';
import {blade,overhead,panel,ring,stack} from './landing';
import {cabinet,spectrumBank} from './resonator';
import {rib,shutter,tunnelRoof} from './service-tunnels';
import {Street} from './street-life';
import {fixture} from './fixtures';
import {coolers,flyGallery} from './saffron-kit';
import {relayBay} from './switchboard';
import {layConduit,bundle} from './suspension';
import {copper,iron,oxide,pair,pi,quarter,steel} from './hardware';
import {nameplate,slipTower} from './armature';
import {cabin,rail,sign,tower} from './airwell';
import {installStrip} from './circuit-lane';

const pink=0xff286b,blue=0x5c9bff,mauve=0xa76aff,warm=0xff9942;
const rightWave=[1,2,2,3,4,3,2,1,2,1,3,2] as const;
const leftWave=[2,3,1,2,3,3,2,4,2,1,2,1] as const;
const half=[1,2,3,3,2,1] as const;
const eastern=[1,1,2,2,3,2] as const;
const song=[
  1,1,2,1,2,3, 4,3,2,1,2,2, 3,4,5,4,4,3,
  2,1,2,2,1,2, 3,3,2,1,1,1,
] as const;

/** Three returns share long plated sweeps around the studio.
 * An offset coordinates the external tray with the landing below
 * the flume; the descending sides always break clear of the lane.
 */
function trunk(w:District,q:Section,x:number,y:number,start:number,end:number,drop:number) {
  const n=Math.ceil((end-start)/2.73);
  for(let i=0;i<2;i++) {
    const h=y+i*.426,l=x+Math.sign(x)*i*.097;
    layConduit(w,q,[at(q,l,h-drop,start),at(q,l,h-.364,start),at(q,l,h,start+.362),
      at(q,l,h,end-.367),at(q,l,h-.356,end),at(q,l,h-drop+.107,end)],
      i?.103:.266,i?copper:iron,n);
  }
}

/** Equipment tunnel under the second terrace. A run of amplifiers
 * occupies alternating bays; the next opening in the wall holds
 * the stacked mains contacts, not another copy of a display.
 */
function studio(w:District,q:Section) {
  const a=new Street(w,q),h=q.width/2;
  const stations=[2.814,8.592,14.371,20.15,25.929];
  tunnelRoof(w,q,2,[2.717,9.181,15.793,22.623,27.646]);
  for(const d of pair) {
    const east=d>0;
    const u=h-.287;
    for(let i=0;i<stations.length;i++) {
      const s=stations[i];
      const kind=east?[1,3,2,1,0][i]:[2,1,0,1,2][i];
      const x=d*(u-.511);
      if(kind===0)shutter(w,q,d,u,s,2);
      if(kind===1) {
        cabinet(w,q,x,0,s-1.261,+east,-d*quarter);
        cabinet(w,q,x,0,s+1.261,+!east,-d*quarter);
      }
      if(kind===2)relayBay(w,q,d,u,s,east?1:2);
      if(kind===3) {
        cabinet(w,q,x,.067,s-.93,+east,-d*quarter);
        a.machine(x+.142,s+1.643,0,-d*quarter);
      }
      if(i!==stations.length-1)rib(w,q,d,u,s+2.889,2);
      if(i%2===+east) {
        const y=5.218;
        spectrumBank(w,q,d*(h-.71),y,s,-d*quarter,[0,0,0,0,0,0],+east);
        bundle(w,q,[d*(h-1.786),5.679,s-1.176],[x,5.258,s+1.271],.321,3,.047,.183);
      }
    }
    trunk(w,q,d*(h-.478),4.797,.298,q.length-.129,1.152);
  }
  // A private control strip crosses the west bank at one point only.
  installStrip(w,q,-3.496,1.381,27.871,1);
  a.cart(-4.143,3.113,0,-.239);
  a.barrel(-4.411,5.181,0,-.028);
  a.trunk(4.001,8.725,3,.331);
  a.service(4.102,10.337,1,-1.338);
  a.sacks(4.012,12.171,3);
  a.bench(-4.461,14.92,0,quarter);
  a.trunk(-4.317,16.932,1,.061);
  a.bin(4.254,18.086,0,-quarter);
  a.barrel(4.191,19.931,1,.572);
  a.barrel(3.342,19.712,0,-.283);
  a.covered(-4.011,24.863,0,.003);
  a.service(-4.391,26.551,0,1.398);
  fixture(w,q.id,'powerLead',4.115,9.263,1,-quarter);
  fixture(w,q.id,'neonStand',-4.14,10.351,0,.87);
  fixture(w,q.id,'bottleRack',-4.607,13.113,0,.171);
  fixture(w,q.id,'tubeRail',4.388,23.196,0,-quarter);
  fixture(w,q.id,'junction',4.461,26.863,1,-quarter);
  w.emitter(q,'steam',4.711,.353,6.276,0x9572d9,1.173);
}

function airlock(w:District,q:Section) {
  const a=new Street(w,q),h=q.width/2;
  tunnelRoof(w,q,2,[2.136,9.753,14.316,17.499,24.483]);
  const changing=q.length*.56;
  for(const d of pair) {
    const east=d>0;
    const x=d*(h-.852);
    shutter(w,q,d,h-.296,2.724,2);
    relayBay(w,q,d,h-.267,8.367,east?1:2);
    cabinet(w,q,x,0,12.674,+east,-d*quarter);
    cabinet(w,q,x,0,19.147,+!east,-d*quarter);
    if(east)shutter(w,q,d,h-.288,23.549,2);
    else relayBay(w,q,d,h-.327,23.631,0);
    for(const s of [5.545,11.187,20.76,26.483])rib(w,q,d,h-.282,s,2);
    trunk(w,q,d*(h-.461),4.976,.276,changing-1.533,1.486);
    trunk(w,q,d*(h-.461),4.976,changing+1.61,q.length-.388,1.751);
    const c=east?pink:blue;
    w.spill(q,d*2.473,2.554,changing-2.293,c,39.666,8.92);
    w.spill(q,d*2.336,1.724,changing+2.216,c,32.761,8.214);
  }
  a.trunk(2.521,4.713,3,.354);
  a.barrel(2.638,3.584,0,.061);
  a.sacks(-2.686,8.117,3);
  a.barrel(2.713,24.371,1,1.121);
  fixture(w,q.id,'neonStand',-2.411,10.53,1,1.101);
  fixture(w,q.id,'powerLead',2.686,8.744,0,-quarter);
  fixture(w,q.id,'tubeRail',-2.706,24.181,0,quarter);
}

/** The sound bridge. Common service rail takes the weight of five
 * housings; two stayed yokes hold up the thirteen-metre front sign.
 * The rear wave is higher and to one side, leaving a legible valley
 * above the S. Do not move it into the threshold of the next sluice.
 */
function stage(w:District,q:Section) {
  const y=12.493,s=31.431;
  overhead(w,q,0,y-.379,s+1.166,0,2);
  spectrumBank(w,q,0,y,s,0,song,0);
  spectrumBank(w,q,-7.994,15.693,s+4.618,.141,leftWave,2);
  spectrumBank(w,q,8.744,14.773,s+4.839,-.226,rightWave,1);
  nameplate(w,q,0,y-2.829,s-1.936,6);
  for(const d of pair) {
    const x=d*4.827;
    const a=d*12.866;
    layConduit(w,q,[at(q,x,y-.453,s-1.49),at(q,x,y-.453,s+1.212)],.238,steel,3);
    layConduit(w,q,[at(q,x,y-.503,s-1.43),at(q,x,y+.746,s+.429)],.136,oxide,2);
    layConduit(w,q,[at(q,d*3.02,y+.136,s+1.371),at(q,d*3.02,y+2.521,s+4.809),
      at(q,a,y+2.572,s+4.827)],.273,iron,5);
    slipTower(w,q,d*13.292,-3.736,s+1.051,1,-d*.369);
    overhead(w,q,d*13.897,-2.532,s+1.027,quarter,0);
    for(const z of [s-1.717,s+1.826]) {
      const end=(z<s?13.216:16.027);
      layConduit(w,q,[at(q,d*12.411,11.483,z),at(q,d*end,5.122,z),at(q,d*end,-2.926,z)],
        .477,iron,7);
      layConduit(w,q,[at(q,d*end,7.368,z),at(q,d*end,9.353,z+.981),
        at(q,d*end,11.071,s+.484),at(q,d*16.117,14.391,s+.722)],.351,d>0?steel:oxide,5);
    }
    bundle(w,q,[a,11.421,s+1.027],[x,11.639,s-.419],1.176,5,.062,.112);
    bundle(w,q,[d*16.619,20.281,s+.423],[d*10.331,12.341,s+2.018],1.634,5,.103,.187);
    w.spill(q,d*6.492,8.047,s-4.016,d<0?pink:mauve,91.6,15.931);
  }
  rail(w,q,.332,10.859,8.179,0,.024);
  const car=cabin(w,q,-10.167,5.131,7.927,0,.024);
  for(const d of pair) {
    layConduit(w,q,[at(car,d*.616,1.796,-.041),at(car,d*.616,4.181,-.041),
      at(car,d*.812,5.831,-.041)],.171,iron,4);
    layConduit(w,q,[at(car,d*1.133,1.679,.87),at(car,d*.716,3.971,.062)],.107,steel,3);
    layConduit(w,q,[at(car,d*.474,4.421,0),at(car,d*.474,4.421,1.051),
      at(car,d*.474,5.972,1.051)],.113,oxide,3);
  }
  // In reverse there is a working bank too: fuses and a six-cell
  // passive filter are easier to see than another street name.
  spectrumBank(w,q,1.873,10.837,9.56,pi,rightWave,2);
  for(const d of pair) {
    const x=d*13.763;
    layConduit(w,q,[at(q,x,5.561,6.321),at(q,x,10.842,8.173),
      at(q,d*16.41,10.842,8.173)],.536,steel,4);
    bundle(w,q,[x,10.836,8.418],[d*3.716,9.471,9.377],1.174,4,.097,.166);
    bundle(w,q,[d*13.831,11.831,7.141],[d*16.319,17.419,23.831],2.871,5,.107,.221);
    // The dark, sloped bearer is a frame at the entrance and a
    // legible brace when looking back into the rear of the bridge.
    const shoulder=d*7.937;
    layConduit(w,q,[at(q,d*12.471,1.386,6.37),at(q,shoulder,5.773,7.121),
      at(q,d*6.269,9.887,8.232)],.463,iron,5);
    layConduit(w,q,[at(q,d*12.243,-.017,6.367),at(q,shoulder,4.472,7.119),
      at(q,d*5.672,9.891,8.234)],.342,oxide,4);
    layConduit(w,q,[at(q,d*6.974,6.312,7.471),at(q,d*11.809,9.447,8.014)],
      .231,steel,3);
    bundle(w,q,[d*9.772,6.737,7.141],[d*3.491,9.468,7.863],1.576,5,.099,.197);
  }
}

/** The short bars are at eye height, at the edge of the lane. Keep
 * the pressure head and taller rented rooms behind them, so walking
 * close to a cabinet reveals the room beyond rather than the street. */
function balcony(w:District,q:Section,d:number) {
  const east=d>0;
  for(let i=0;i<5;i++) {
    const z=4.327+7.773*i;
    const riser=i===3||i===4;
    const x=riser?18.87:east?14.551:14.831;
    const lower=east?[3,4,2,1,-1][i]:[2,0,4,-1,3][i];
    stack(w,q,d,z,x,lower,6+(i%3),102+3*d+i,true,lower<0?-3.911:0);
    if(i!==1)flyGallery(w,q,d*(x-1.936),4.609+(i%2)*3.813,z,d,(i+Number(east))%2);
    if(i===0||i===2) {
      const u=(east?11.172:11.164);
      cabinet(w,q,d*u,0,z-1.143,+east,-d*1.184);
      cabinet(w,q,d*u,0,z+1.462,+!east,-d*quarter);
      const turn=d*(x-2.413);
      layConduit(w,q,[at(q,d*u,4.283,z-.939),at(q,turn,4.624,z-.631),
        at(q,turn,4.763,z+1.263)],.139,steel,3);
    }
    if(i===1) {
      // A narrow colonnade around a low amplifier. Light is allowed
      // past it, but the frame itself remains almost black.
      ring(w,q,d*12.336,6.241,z,east?1:0,-d*.772);
      spectrumBank(w,q,d*12.388,9.861,z,-d*quarter,eastern,+east);
    }
    if(i===3) {
      relayBay(w,q,d,14.031,z,east?1:2);
      panel(w,q,d*12.473,7.172,z,east?0:2,-d*1.141);
    }
    if(i===4) {
      blade(w,q,d*12.216,10.827,z+.711,d,east?13:9);
    }
    if(i<3)w.spill(q,d*9.301,2.913,z,east?pink:blue,61.743,9.824);
  }
  blade(w,q,d*12.063,7.364,east?4.294:18.987,d,east?11:8);
  panel(w,q,d*13.219,10.764,east?17.969:4.008,east?7:0,-d*.737);
  trunk(w,q,d*13.011,-.741,.866,29.443,4.037);
  trunk(w,q,d*13.841,4.358,.866,24.292,1.731);
  for(const z of [3.174,11.917,18.677,25.761]) {
    const x=d*12.969,v=d*16.919;
    layConduit(w,q,[at(q,d*10.734,-1.826,z),at(q,x,-1.826,z),at(q,v,-4.213,z)],
      .367,east?iron:oxide,4);
  }
  bundle(w,q,[d*13.876,8.874,4.632],[d*11.721,11.213,18.663],1.737,5,.066,.123);
  bundle(w,q,[d*14.961,12.123,17.242],[d*14.169,13.491,32.641],3.138,6,.089,.163);
  w.emitter(q,'steam',d*12.812,-1.526,east?17.097:24.798,east?0xff88b3:0x9683d4,2.314);
}

function auditorium(w:District,q:Section) {
  stage(w,q);
  for(const d of pair) {
    balcony(w,q,d);
    installStrip(w,q,d*6.969,.542,30.671,+(d<0));
  }
  const a=new Street(w,q);
  a.trunk(-8.91,3.751,1,-.094);
  a.cart(-9.571,6.018,1,-.162);
  a.service(-10.511,8.413,0,1.321);
  a.machine(-10.548,11.426,1,quarter);
  a.machine(-10.559,13.216,0,quarter);
  a.bin(-10.433,15.909,1,quarter);
  a.sacks(-9.414,17.483,3);
  a.trunk(-9.737,19.719,3,.091);
  a.barrel(-10.584,22.726,0,.391);
  a.barrel(-9.783,22.473,1,.697);
  a.post(-10.742,25.313,1,quarter);
  a.bench(-10.471,27.421,1,quarter);
  a.covered(-9.859,30.069,1,-.021);
  a.trunk(-10.177,31.671,2,.421);
  a.service(-10.429,33.776,1,1.256);
  a.post(9.711,4.357,0,-quarter);
  a.bench(10.717,8.504,0,-quarter);
  a.bin(10.585,11.883,0,-quarter);
  a.sacks(10.341,13.614,5);
  a.cart(10.121,15.776,0,.247);
  a.barrel(9.511,18.118,0,.321);
  a.service(9.467,20.511,1,-1.331);
  a.machine(10.786,23.944,1,-quarter);
  a.bench(10.437,27.113,1,-quarter);
  a.post(10.863,29.739,0,-quarter);
  a.cart(10.131,32.983,1,.161);
  fixture(w,q.id,'neonStand',-9.737,10.127,0,1.034);
  fixture(w,q.id,'bottleRack',-9.412,13.284,1,.23);
  fixture(w,q.id,'relayDrone',-9.391,24.79,1,-.213);
  fixture(w,q.id,'steamRiser',-10.416,32.673,0,quarter);
  fixture(w,q.id,'tubeRail',9.154,8.128,0,-quarter);
  fixture(w,q.id,'grocer',9.636,12.329,1,.183);
  fixture(w,q.id,'powerLead',9.419,19.428,1,-quarter);
  fixture(w,q.id,'neonStand',9.241,24.174,1,-1.113);
  fixture(w,q.id,'junction',10.773,31.194,0,-quarter);
}

/** Tuners below the spillway. Here the tall screen, not a housing
 * block, receives the spray and reads against the far end of the
 * second chute. Wear and dirt follow the water along the drain. */
function inlet(w:District,q:Section,k:number) {
  const a=new Street(w,q),n=q.length;
  const d=k?-1:1;
  const signSide=-d*(k?8.434:8.098);
  panel(w,q,signSide,8.915,k?10.693:16.289,k?0:2,d*.938);
  blade(w,q,d*8.538,6.556,k?18.677:4.276,d,k?8:13);
  for(const side of pair) {
    const left=side===d;
    const x=side*(left?12.337:9.977);
    for(let i=0;i<4;i++) {
      const s=3.493+i*7.813;
      const style=left&&i===1?-1:(2+i+(k?2:0)+Number(left))%5;
      stack(w,q,side,s,Math.abs(x)+(i===3?1.371:0),style,6+i%3,
        q.id+i+13*side,true,style<0?-6.782:0);
      if(i===0||i===2)flyGallery(w,q,x-side*1.096,4.321+(i===0?0:3.794),s,side,+left);
      if(i===2)relayBay(w,q,side,Math.abs(x)-1.096,s,left?1:2);
      if(i===1&&!left)coolers(w,q,x-side*.856,.276,s,+!!k,2,-side*quarter);
      if(i<3)w.spill(q,side*6.171,3.679,s,left?pink:blue,37.723,9.617);
    }
    trunk(w,q,side*8.553,1.312,.521,n-.921,3.959);
    bundle(w,q,[x,10.591,3.711],[x-side*1.381,9.692,n-.139],2.396,5,.077,.132);
  }
  spectrumBank(w,q,d*9.642,3.872,12.307,-d*1.216,k?rightWave:leftWave,k?1:0);
  overhead(w,q,d*10.712,3.641,12.472,quarter,0);
  cabinet(w,q,d*6.336,0,12.566,+!k,-d*quarter);
  overhead(w,q,0,11.241,k?21.647:6.323,-d*.073,1);
  bundle(w,q,[-10.149,11.224,5.977],[10.241,12.463,8.641],2.47,5,.058,.133);
  bundle(w,q,[-10.646,12.784,21.449],[10.861,11.738,18.673],2.817,7,.073,.121);
  installStrip(w,q,-4.332,1.571,n-1.736,+!!k);
  a.covered(-d*5.667,3.886,0,.021);
  a.trunk(-d*6.067,5.388,2,.216);
  a.post(-d*6.214,7.631,1,d*quarter);
  a.machine(-d*6.306,11.834,1,d*quarter);
  a.machine(-d*6.289,13.744,0,d*quarter);
  a.bin(-d*6.017,17.529,1,d*quarter);
  a.sacks(-d*5.894,19.314,4);
  a.trunk(-d*5.976,22.659,1,-.114);
  a.service(d*5.946,4.856,1,-d*1.171);
  a.barrel(d*6.017,6.692,0,.211);
  a.cart(d*6.131,8.491,1,.071);
  a.bench(d*5.962,16.211,0,-d*quarter);
  a.post(d*6.227,19.812,0,-d*quarter);
  a.trunk(d*6.121,21.389,0,.279);
  fixture(w,q.id,'junction',-d*6.153,9.851,0,d*quarter);
  fixture(w,q.id,'neonStand',-d*5.991,15.253,1,d*1.034);
  fixture(w,q.id,'powerLead',d*6.126,3.673,0,-d*quarter);
  fixture(w,q.id,'relayDrone',d*6.127,18.249,0,-.273);
  fixture(w,q.id,'tubeRail',d*6.471,23.111,1,-d*quarter);
}

/** Each wall run passes a window into a different level of the
 * spectrum. Here the lowest emitters are below launch, enclosed by
 * an open walkway and the rail of the opposite tuning station. */
function crossover(w:District,q:Section,k:number) {
  const d=-q.side,n=q.length,x=d*(k?7.621:6.857);
  const height=k?-8.119:-6.673;
  const s=k?12.813:9.133;
  spectrumBank(w,q,x,height,s,-d*(k?1.313:1.193),k?leftWave:rightWave,k?2:0);
  overhead(w,q,x+d*.631,height-.272,s,quarter,0);
  overhead(w,q,d*10.671,5.441,s+1.317,quarter,1);
  panel(w,q,d*8.614,8.417,s+3.573,k?0:2,-d*1.141);
  for(const z of [.39,n-.131]) {
    slipTower(w,q,d*(k?11.916:10.927),-8.473,z,+!!k,-d*1.179);
    const a=d*5.128;
    layConduit(w,q,[at(q,a,-8.813,z),at(q,d*7.233,-5.317,z),at(q,d*13.167,-5.317,z)],
      .373,oxide,4);
    layConduit(w,q,[at(q,a,-9.151,z),at(q,a,-1.17,z),at(q,a+d*.412,-.735,z),
      at(q,d*9.884,-.735,z)],.438,iron,5);
  }
  for(let i=0;i<3;i++) {
    const z=3.214+7.843*i;
    stack(w,q,-d,z,9.188,-1,8-i,116+i+k,true,-10.714);
    if(i!==1)flyGallery(w,q,-d*7.011,3.817+i*.493,z,-d,(k+i)%2);
    if(i!==0)stack(w,q,d,z,13.999,-1,7+i,202+i+k,true,-7.773);
    const a=-d*4.286;
    layConduit(w,q,[at(q,-d*8.182,-6.411,z),at(q,a-d*.493,-6.411,z),
      at(q,a,-5.931,z),at(q,a,6.272,z),at(q,a-d*.426,6.722,z),
      at(q,-d*9.438,6.722,z)],i===1?.316:.227,i===2?iron:i===1?oxide:steel,6);
  }
  trunk(w,q,-d*5.034,-4.128,-.712,n+.831,3.921);
  trunk(w,q,x+d*.358,6.116,.842,n-.849,4.122);
  overhead(w,q,d*1.286,12.68,k?15.742:6.711,-.171*d,1);
  for(const side of pair) {
    const h=side===d?9.341:5.713;
    bundle(w,q,[side*h,12.717,-1.341],[side*(h+.978),11.336,n+1.123],3.364,4,.072,.146);
    bundle(w,q,[side*h,-3.941,.719],[side*(h+.417),-4.583,n-.423],2.014,3,.127,.248);
  }
  bundle(w,q,[-d*7.872,11.786,5.519],[d*9.831,12.501,11.537],2.763,6,.096,.183);
  w.emitter(q,'steam',d*6.493,height+1.652,s+.973,k?0x6a96ff:0xff477e,2.337);
  w.spill(q,d*4.424,1.177,s,k?blue:pink,81.396,14.196);
}

function pit(w:District,q:Section) {
  const a=new Street(w,q);
  for(const d of pair) {
    const east=d>0;
    const x=d*(east?9.181:10.619);
    for(let i=0;i<3;i++) {
      const s=3.797+i*7.792;
      stack(w,q,d,s,Math.abs(x)+2.431,-1,7+i,153+i+3*d,true,-9.783);
      if(i!==1)flyGallery(w,q,x-d*1.134,.36,s,d,+east);
      if(i===1) {
        relayBay(w,q,d,Math.abs(x)-.623,s,east?1:0);
        flyGallery(w,q,x-d*1.012,4.669,s,d,+!east);
      }
    }
    blade(w,q,x-d*2.133,6.816,east?5.196:18.363,d,east?12:8);
    trunk(w,q,d*5.857,-.192,-.403,q.length+.337,4.326);
    overhead(w,q,x,-1.681,11.982,quarter,1);
    bundle(w,q,[d*7.076,10.343,.217],[d*8.723,11.316,q.length-.116],3.721,5,.117,.181);
    bundle(w,q,[d*5.113,-1.527,.243],[d*5.656,-1.663,q.length-.073],2.247,4,.083,.171);
    w.spill(q,d*4.173,3.815,east?7.522:15.776,east?pink:mauve,58,8.723);
  }
  // A musical tooth line hangs above, never into the active arc of
  // the board. Its crossbar doubles as a viewing booth in reverse.
  overhead(w,q,-.128,12.216,12.731,.026,1);
  spectrumBank(w,q,0,11.537,11.612,.026,[1,2,1,1,2,1,1,2,1,1,2,1],1,true);
  for(const x of [-4.686,-1.692,1.692,4.686]) {
    layConduit(w,q,[at(q,x,11.542,11.612+x*.026),at(q,x,11.548,12.496),
      at(q,x,12.219,12.823)],.127,steel,2);
  }
  bundle(w,q,[-9.623,11.726,12.787],[8.893,11.427,13.361],3.347,6,.077,.117);
  panel(w,q,-7.091,6.941,7.496,2,.862);
  a.trunk(-3.69,3.362,0,-.273);
  a.cart(-3.822,6.081,1,.139);
  a.bin(3.986,5.073,0,-quarter);
  a.barrel(3.894,6.983,1,.116);
  a.service(3.824,10.759,1,-1.317);
  a.bench(-3.871,12.229,0,quarter);
  a.post(3.931,15.471,1,-quarter);
  a.trunk(3.274,17.214,3,.027);
  a.sacks(-3.776,18.789,3);
  fixture(w,q.id,'junction',-3.763,8.419,0,quarter);
  fixture(w,q.id,'tubeRail',-4.214,15.832,0,quarter);
  fixture(w,q.id,'powerLead',3.611,11.984,1,-quarter);
  fixture(w,q.id,'steamRiser',3.979,19.678,0,-quarter);
}

/** Clear all sixteen metres of air above the hook until the head.
 * The mast and lit scales read on either side of it. The lower bridge
 * is a dead service run seven metres down, not the next playable lip. */
function crown(w:District,q:Section) {
  const s=q.length+2,y=q.rise;
  rail(w,q,0,23.624,13.419,0,-.097);
  cabin(w,q,7.138,17.724,12.717,1,-.097);
  overhead(w,q,0,-7.851,11.403,-.093,1);
  for(const d of pair) {
    const east=d>0;
    const x=d*10.463;
    const h=east?-4.121:-2.379;
    spectrumBank(w,q,x,h,east?8.746:10.893,-d*1.038,east?leftWave:rightWave,+east);
    for(const j of pair) {
      const u=x+j*2.814;
      const z=(east?8.746:10.893)-j*4.812*d;
      layConduit(w,q,[at(q,u,h-1.043,z),at(q,u,h+12.363,z),at(q,u+d*.537,h+12.94,z),
        at(q,u+d*4.119,h+12.94,z)],.341,iron,6);
      layConduit(w,q,[at(q,u+d*.616,h-.872,z),at(q,u+d*.616,h+12.44,z),
        at(q,u+d*1.041,h+12.84,z),at(q,u+d*4.237,h+12.84,z)],.229,steel,4);
      for(let i=0;i<4;i++) {
        const y=h+.88+3.276*i;
        layConduit(w,q,[at(q,u,y,z),at(q,u+d*.571,y+.491,z),at(q,u+d*2.861,y+.691,z)],.189,oxide,2);
      }
    }
    overhead(w,q,x+d*.467,h-.423,east?8.746:10.893,quarter,0);
    tower(w,q,d*18.794,-3.72,east?8.351:12.389,+east,-d*1.437);
    sign(w,q,d*12.136,east?14.621:12.477,east?4.119:17.313,east?1:0,-d*.762);
    for(const t of [-1,1]) {
      const z=s+t*.317;
      layConduit(w,q,[at(q,d*9.488,y+8.883,z),at(q,d*12.376,y+8.883,z),
        at(q,d*13.346,y+9.831,z),at(q,d*13.346,y+12.316,z)],t<0?.306:.158,t<0?iron:copper,3);
      layConduit(w,q,[at(q,d*9.446,y-8.473,z),at(q,d*9.446,y-11.536,z),
        at(q,d*14.817,y-13.13,z-4.722)],.431,iron,4);
    }
    trunk(w,q,d*8.612,-3.264,.841,s-.691,4.151);
    bundle(w,q,[d*8.931,11.76,-.69],[d*9.437,y+8.571,s],3.416,4,.063,.174);
    bundle(w,q,[d*9.417,-3.316,.364],[d*8.564,-1.671,s-1.394],4.376,4,.161,.149);
    w.spill(q,d*8.937,6.831,10.291,east?blue:pink,76,12.621);
    w.emitter(q,'steam',d*6.771,-4.916,east?12.111:7.917,east?0x5abafd:0xfe7797,2.466);
  }
  bundle(w,q,[-13.817,19.176,12.616],[12.183,22.654,14.677],2.016,5,.153,.241);
  bundle(w,q,[-9.996,-2.472,11.386],[11.531,-1.811,10.286],3.761,5,.138,.224);
}

export function duskArray(w:District) {
  studio(w,w.sections[86]);
  airlock(w,w.sections[87]);
  auditorium(w,w.sections[88]);
  // Sites 89–91 are the paired pressure run. Their channels are
  // supplied by pressureExchange and share no deck batch with this one.
  inlet(w,w.sections[92],0);
  crossover(w,w.sections[93],0);
  pit(w,w.sections[94]);
  crossover(w,w.sections[95],1);
  inlet(w,w.sections[96],1);
  crown(w,w.sections[97]);
}
