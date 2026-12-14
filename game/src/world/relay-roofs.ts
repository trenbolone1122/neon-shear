/**
 * Relay Roofs, the city's listening deck. Three light-coloured enamel
 * satellite receivers mark the successive platforms, then a working
 * farm on the southern roof. The quiet blue light inside the aperture
 * and the little copper pulse downstairs are the fixed orientation
 * cues. The burst of coral above the station signals a new route.
 */
import {at,type District,type Section} from './blueprint';
import {receiver} from './relay-array';
import {blade,overhead,panel,ring,stack} from './landing';
import {flyGallery,coolers} from './saffron-kit';
import {Street} from './street-life';
import {fixture} from './fixtures';
import {bundle,layConduit} from './suspension';
import {coal,copper,iron,oxide,pair,quarter,steel} from './hardware';
import {cabin,rail,sign,tower} from './airwell';
import {nameplate,slipTower} from './armature';
import {relayBay} from './switchboard';
import {vessel} from './pressure';

const signal=0x5ee7ff,tone=0xffaa51,sunrise=0xff445f;

/** Two parallel braided lines carry power and phase reference between
 * the heads. The upper tube rides bare steel rods and the lower one
 * enters the corner via a 45 degree split elbow. */
function trunk(w:District,q:Section,x:number,y:number,a:number,b:number) {
  const side=Math.sign(x),n=Math.ceil((b-a)/2.276);
  for(let j=0;j<3;j++) {
    const r=j===0?.273:j===1?.142:.093;
    const l=x+j*.074*side,h=y+j*.407;
    layConduit(w,q,[at(q,l,h-4.799,a),at(q,l,h-.496,a),at(q,l,h,a+.487),
      at(q,l,h,b-.476),at(q,l,h-.438,b),at(q,l,h-3.596,b)],
      r,j===0?iron:j===1?oxide:copper,n);
  }
}

/** The west side is occupied on the floor above the railway. The
 * east side has exposed winches and the first cherry tree. Keep 2 m
 * free around its lower spray for a cut and the detached blossoms. */
function listeningDeck(w:District,q:Section) {
  const a=new Street(w,q);
  for(let j=0;j<3;j++) {
    const z=4.357+j*7.796;
    stack(w,q,-1,z,9.873,j===1?4:j===2?1:3,6-j,8+j);
    if(j!==1)flyGallery(w,q,-9.083,5.311,z,-1,j/2);
    stack(w,q,1,z,18.943,-1,6+j,16+j,true,-10.514);
  }
  blade(w,q,-7.738,5.775,6.489,-1,7);
  panel(w,q,-7.108,8.791,17.76,6,.727);
  ring(w,q,-8.044,4.682,13.771,1,1.043);
  receiver(w,q,11.969,8.624,20.883,-.789,2);
  receiver(w,q,-10.277,19.876,23.843,.367,1);
  overhead(w,q,11.832,-2.093,13.284,quarter,2);
  overhead(w,q,-1.731,13.597,18.497,.061,3);
  flyGallery(w,q,10.168,-.661,5.96,1,0);
  coolers(w,q,11.461,-1.906,10.813,1,3,-quarter);
  blade(w,q,10.438,5.236,5.619,1,8);
  trunk(w,q,8.936,1.416,3.277,24.583);
  trunk(w,q,-8.627,10.156,1.723,25.676);
  for(const d of pair) {
    bundle(w,q,[d*8.813,9.794,.122],[d*9.253,12.977,18.238],3.647,5,.071,.167);
    bundle(w,q,[d*8.769,11.988,18.491],[d*11.981,13.956,29.417],2.888,4,.083,.129);
  }
  bundle(w,q,[-8.681,9.893,6.137],[10.241,12.014,15.962],2.631,6,.093,.121);
  bundle(w,q,[-9.316,12.84,18.682],[11.331,13.466,18.171],1.736,4,.065,.16);
  a.post(-6.776,4.644,1,quarter);
  a.service(-6.981,6.968,1,1.107);
  a.cart(-6.447,9.374,1,.313);
  a.bin(-6.889,12.031,0,quarter);
  a.sacks(-6.111,13.482,4);
  a.machine(-6.974,16.893,0,quarter);
  a.machine(-6.979,18.71,1,quarter);
  a.trunk(-6.179,20.851,3,.483);
  a.covered(6.384,4.791,0,.037);
  a.barrel(6.238,6.711,1,.261);
  a.barrel(5.321,6.496,0,-.331);
  a.bench(6.439,17.416,1,-quarter);
  a.post(6.464,19.518,0,-quarter);
  a.trunk(6.488,21.149,0,.117);
  fixture(w,q.id,'powerLead',-6.28,8.045,1,quarter);
  fixture(w,q.id,'steamRiser',-6.972,15.029,1,quarter);
  fixture(w,q.id,'tubeRail',6.987,8.722,1,-quarter);
  fixture(w,q.id,'junction',6.984,22.591,0,-quarter);
  fixture(w,q.id,'neonStand',-5.996,2.647,1,.693);
  w.spill(q,-5.131,3.077,3.168,tone,69,11.646);
  w.spill(q,6.171,3.781,6.419,signal,74,11.786);
  w.spill(q,5.453,4.027,18.871,sunrise,88,13.833);
}

/** The unboarded side is exposed. This is important from the camera
 * on the wall itself: a receiver is visible over the peeling galleries
 * as it leans, and then the rail from the side rather than head-on.
 * No clamp or cable crosses the live 3.70 m wall contact corridor.
 */
function aperture(w:District,q:Section,k:number) {
  const d=-q.side,n=q.length;
  const s=k?n*.466:n*.622;
  const h=k?9.873:6.497;
  receiver(w,q,d*h,k?3.772:5.424,s,-d*(k?1.102:.942),k);
  const back=d*(h+6.27);
  tower(w,q,back,-11.424,s+2.694,k+1,-d*1.479);
  blade(w,q,d*(h+1.838),11.461,s+3.676,d,k?6:7);
  overhead(w,q,d*(h+1.906),-5.241,s,quarter,1);
  for(let i=0;i<3;i++) {
    const z=2.473+i*7.812,x=10.806+(i?0:1.411);
    stack(w,q,-d,z,x,-1,9-i,132+k+i,true,-15.862);
    if(i<2)flyGallery(w,q,-d*(x-1.554),-1.473+i*4.212,z,-d,(i+k)%2);
    if(i===1)panel(w,q,-d*7.331,8.827,z,k?2:5,d*.958);
    const y=-7.144+i*.831;
    layConduit(w,q,[at(q,-d*9.828,y,z),at(q,-d*(4.778+.145*i),y,z),
      at(q,-d*4.317,y+.583,z),at(q,-d*4.317,5.514,z),
      at(q,-d*4.89,6.119,z),at(q,-d*9.462,6.18,z)],
      i===1?.246:.164,i===0?iron:i===1?copper:oxide,6);
  }
  for(const side of pair) {
    const a=side*(side===d?h+1.321:5.641),b=side*(side===d?h+2.034:5.961);
    trunk(w,q,a,-3.278,-1.476,n+1.348);
    bundle(w,q,[a,10.619,.456],[b,12.932,n],1.873,5,.086,.137);
    bundle(w,q,[a,-3.976,.276],[b,-3.131,n-.143],2.871,4,.149,.167);
  }
  bundle(w,q,[-d*7.131,13.914,5.591],[d*11.799,17.169,n-3.873],3.976,5,.129,.157);
  overhead(w,q,-d*.716,13.761,k?2.111:n-1.661,.121*d,1);
  w.emitter(q,'steam',d*(h-.972),-4.681,s+.839,k?0xffccac:0x91bbeb,2.14);
  w.spill(q,d*(h-3.149),4.316,s-2.411,k?tone:signal,107,13.576);
  w.spill(q,-d*4.287,-2.971,s+3.671,k?signal:sunrise,78,11.711);
}

function scanner(w:District,q:Section) {
  const h=q.width*.5,n=q.length;
  for(const side of pair) {
    const east=side>0;
    const x=side*(east?8.67:9.216);
    // A low open screen and a full-height receiver at opposite ends.
    slipTower(w,q,x,-9.572,east?4.783:22.119,east?1:0,-side*1.143);
    receiver(w,q,x,east?6.571:9.145,east?21.263:6.633,-side*1.174,east?1:2);
    trunk(w,q,side*6.118,.279,-1.147,n+.952);
    overhead(w,q,x,-2.223,n*.5,quarter,2);
    flyGallery(w,q,side*(east?8.673:7.161),.643,east?12.854:13.732,side,+east);
    blade(w,q,side*6.237,6.19,13.366,side,east?3:8);
    for(let i=0;i<3;i++) {
      const s=4.33+i*7.84;
      stack(w,q,side,s,15.343+(i===2?.726:0),-1,5+(east?2:0),27+i+side,true,east?-8.33:-4.733);
      const a=side*(h+.651),y=-3.571;
      layConduit(w,q,[at(q,a,-1.056,s-1.14),at(q,a,y,s),
        at(q,a,-1.05,s+1.144)],.238,i===0?iron:steel,3);
      layConduit(w,q,[at(q,a,y,s),at(q,side*11.312,y-3.412,s)],.397,iron,4);
      w.spill(q,side*(h-.624),-.566,s,east?signal:tone,48.579,9.467);
    }
    bundle(w,q,[x,10.848,3.071],[x+side*1.691,11.229,23.511],2.391,5,.091,.119);
    bundle(w,q,[side*6.327,-1.264,-.877],[side*6.361,-1.172,n+1.128],3.114,5,.132,.286);
  }
  overhead(w,q,-.731,10.834,13.679,-.106,1);
  panel(w,q,.19,8.589,12.112,5,-.113);
  bundle(w,q,[9.173,10.638,13.461],[-8.687,10.473,10.631],2.091,5,.069,.184);
  const a=new Street(w,q);
  a.post(-4.214,4.672,1,1.03);
  a.service(4.226,5.768,1,-1.43);
  a.trunk(3.799,8.579,1,.264);
  a.covered(-4.077,9.46,0,-.132);
  a.barrel(-4.147,10.774,0,.311);
  a.cart(4.02,15.071,1,-.154);
  a.trunk(4.182,16.773,2,.397);
  a.bin(-4.247,18.457,1,quarter);
  a.sacks(-4.22,20.241,3);
  fixture(w,q.id,'tubeRail',-4.584,7.171,0,quarter);
  fixture(w,q.id,'powerLead',4.365,7.217,0,-quarter);
  fixture(w,q.id,'steamRiser',-4.227,14.786,1,quarter);
  fixture(w,q.id,'junction',4.174,21.368,1,-quarter);
  fixture(w,q.id,'relayDrone',-4.041,22.379,0,.729);
}

/** The relief catwalk starts to the left at station 19. No surface
 * wire, terminal or stair touches the western 8.75 metres after 15.
 * The larger open broadcaster feeds the crystal floor of the dashed
 * siding from two levels below; the grating leg mounts to its mast.
 */
function separator(w:District) {
  const q=w.sections[34],gap=w.sections[35],n=gap.length,a=new Street(w,q);
  stack(w,q,-1,4.201,9.661,1,6,81);
  stack(w,q,-1,11.993,9.974,4,5,82);
  blade(w,q,-8.09,6.921,11.911,-1,8);
  panel(w,q,-7.319,9.872,6.813,2,.873);
  for(let j=0;j<3;j++) {
    const s=4.347+j*7.841;
    stack(w,q,1,s,13.62,-1,6+j,87+j,true,-3.191);
    if(j!==1)flyGallery(w,q,9.629,5.491,s,1,j/2);
    relayBay(w,q,1,9.367,s,j);
  }
  receiver(w,q,9.928,12.733,12.708,-.973,0);
  overhead(w,q,1.313,11.989,5.731,-.119,1);
  overhead(w,q,-4.622,15.711,20.491,.201,2);
  sign(w,q,13.459,10.36,20.829,1,-.727);
  trunk(w,q,8.826,4.066,.813,23.861);
  bundle(w,q,[8.073,11.696,5.774],[-10.551,14.217,8.971],2.938,6,.119,.137);
  bundle(w,q,[9.513,12.613,19.453],[-19.674,13.823,21.699],3.614,7,.099,.176);
  a.post(-6.512,4.647,1,quarter);
  a.bench(-6.731,7.197,0,quarter);
  a.bin(-6.591,10.011,0,quarter);
  a.sacks(-6.313,11.214,3);
  a.machine(-6.468,13.526,1,quarter);
  a.covered(6.501,4.896,1,-.014);
  a.barrel(6.679,6.777,1,.463);
  a.service(6.657,9.247,0,-1.342);
  a.cart(6.74,12.419,0,-.286);
  a.trunk(6.117,14.476,0,.443);
  a.post(6.44,17.917,0,-quarter);
  fixture(w,q.id,'powerLead',6.714,10.573,0,-quarter);
  fixture(w,q.id,'tubeRail',6.924,20.331,1,-quarter);
  fixture(w,q.id,'junction',-6.62,5.638,1,quarter);
  fixture(w,q.id,'bottleRack',6.591,16.089,0,-.313);
  receiver(w,gap,-24.094,5.161,n*.58,1.072,1);
  receiver(w,gap,13.913,16.161,n*.73,-.741,2);
  for(const side of pair) {
    const west=side<0;
    const x=side*(west?24.864:10.486);
    for(let i=0;i<2;i++) {
      stack(w,gap,side,2.661+7.833*i,Math.abs(x)+6.731,-1,7+i,107+i+side,true,-9.232);
      const s=i?n+2.042:-2.427;
      slipTower(w,gap,x,-14.332,s,+west,-side*1.142);
      overhead(w,gap,x,-2.978,s,0,0);
      bundle(w,gap,[x,-1.769,s],[side*6.691,-1.319,s],1.611,4,.168,.217);
    }
    trunk(w,gap,x-side*.536,-5.237,-4.114,n+4.587);
    bundle(w,gap,[x,10.431,-2.111],[x,11.438,n+1.917],2.136,5,.13,.154);
    for(const i of [-1,0,1]) {
      const u=side*(4.279+.671*i),a=-1.316;
      layConduit(w,gap,[at(gap,u,a,-1.141),at(gap,u,a,.667),at(gap,u,-2.214,1.352),
        at(gap,u,-6.817,1.412),at(gap,u,-7.217,1.911),at(gap,u,-7.217,n-2.174),
        at(gap,u,-6.838,n-1.692),at(gap,u,-1.862,n-1.671),at(gap,u,a,n-1.224),
        at(gap,u,a,n+1.716)],i===0?.311:.221,i<0?iron:i?copper:steel,7);
    }
    w.emitter(gap,'steam',side*6.157,-5.631,n*.531,west?0xbde6ff:0xffcfc6,2.096);
    w.spill(gap,side*5.777,-1.439,n*.674,west?signal:sunrise,123,15.277);
  }
  rail(w,gap,-6.71,16.499,6.071,1,.031);
  cabin(w,gap,-3.871,10.139,5.882,0,.029);
  bundle(w,gap,[-23.184,15.367,6.355],[10.336,15.234,5.757],3.241,5,.142,.178);
}

/** The terminal array. The rear oscillator is anchored to the next
 * hall's roof, its two subsidiary heads are carried by the left and
 * right bridges. The lower gallery has to sit above the security net
 * and must not cast a fake obstacle behind the shutter when it lifts.
 * An entirely separate side porch holds the test receiver: the feed
 * horn can be examined from the deck under the western cherry tree.
 */
function skyGarden(w:District,q:Section) {
  const a=new Street(w,q),n=q.length;
  const high=23.373;
  receiver(w,q,0,high,n+.946,.084,1);
  overhead(w,q,0,14.356,n+.991,0,2);
  nameplate(w,q,0,12.583,n-4.994,3,-.019);
  rail(w,q,-.146,19.746,n+5.226,1,0);
  cabin(w,q,5.278,13.297,n+5.26,1,0);
  for(const side of pair) {
    const east=side>0;
    const rear=n+(east?1.419:3.809);
    const post=side*3.068;
    layConduit(w,q,[at(q,post,14.914,n-3.97),at(q,post,14.914,n-.584),
      at(q,post,14.114,n+.297)],.244,iron,3);
    layConduit(w,q,[at(q,post,14.913,n-3.363),at(q,post*1.062,17.373,n+.177)],.127,steel,2);
    const x=side*(east?11.164:12.131);
    receiver(w,q,x,east?14.179:17.613,rear,-side*.563,east?1:2);
    const h=side*(east?18.716:19.831);
    tower(w,q,h+side*3.13,1.773,rear+7.96,+east,-side*1.337);
    slipTower(w,q,side*8.849,-3.336,n+3.338,1,-side*.271);
    const z=side<0?16.589:36.476;
    receiver(w,q,side*14.007,east?10.792:7.791,z,-side*1.076,east?0:1);
    overhead(w,q,side*15.916,-1.876,z,quarter,1);
    for(let i=0;i<5;i++) {
      const s=5.963+i*7.84;
      const threshold=!east&&i===0;
      const active=(!east&&i>2)||(east&&i<3);
      const pad=threshold?5.67:0;
      const v=Math.abs(h)+pad+(i===4?1.433:0);
      const y=active?0:-7.233;
      stack(w,q,side,s,v,active?(3+i+Number(east))%5:-1,6+i%3,86+side+i,true,y);
      if(active) {
        flyGallery(w,q,side*(v-2.979),4.642+((i+1)%2)*3.469,s,side,(i+1)%2);
        if(east&&i!==1)relayBay(w,q,side,v-2.129,s,(i+2)%4);
        if(!east&&i===3)coolers(w,q,side*(v-1.947),.362,s,1,2,-side*quarter);
      }
      if(threshold) {
        flyGallery(w,q,side*(v-1.587),3.796,s,side,1);
        panel(w,q,side*(v-3.68),9.126,s,5,-side*1.06);
      }
      const out=side*(v-1.373);
      bundle(w,q,[out,10.681,s-2.838],[out-side*.787,9.639,s+3.619],1.631,4,.072,.139);
      if(!threshold)w.spill(q,side*12.578,i%2?3.347:5.226,s,i%2?signal:east?sunrise:tone,57,11.113);
    }
    const s=east?11.476:29.476;
    vessel(w,q,side*15.811,-2.481,s,side,+east);
    panel(w,q,side*14.617,9.076,s+2.914,east?4:7,-side*1.156);
    blade(w,q,side*14.139,7.817,east?21.746:37.546,side,east?3:7);
    sign(w,q,side*17.421,11.827,east?5.641:21.861,east?2:0,-side*.917);
    // Support shelves for galleries and return tanks. They start after
    // both the bypass landing and the western lower branches.
    for(const y of [-3.682,10.517]) {
      trunk(w,q,side*(y<0?14.781:16.392),y,east?.551:10.181,n-.42);
    }
    for(const z of [12.633,23.477,34.331,42.873]) {
      const x=side*15.427;
      layConduit(w,q,[at(q,side*12.873,-1.314,z),at(q,x,-4.197,z),at(q,h,-4.287,z)],
        .252,steel,3);
      layConduit(w,q,[at(q,side*13.386,-1.031,z),at(q,h,-1.137,z)],.364,iron,2);
    }
    bundle(w,q,[x,14.178,rear],[side*2.386,20.371,n+2.17],2.573,5,.121,.177);
    bundle(w,q,[side*16.184,14.624,26.077],[x,13.81,rear-.684],3.593,6,.108,.163);
    bundle(w,q,[h,16.994,5.263],[side*15.198,15.593,23.719],2.871,5,.116,.177);
    w.emitter(q,'steam',side*13.894,-.513,s+.48,east?0xffc3ad:0xadccff,1.87);
  }
  // Preserve a clear central sky over the receivers and let one
  // hanging service run cross in front of them in the near foreground.
  overhead(w,q,.23,13.873,10.277,.045,2);
  bundle(w,q,[-14.919,13.692,10.452],[15.263,13.277,9.87],2.289,6,.112,.147);
  bundle(w,q,[-17.154,20.627,25.732],[16.547,19.369,19.244],3.693,5,.149,.215);
  bundle(w,q,[-15.865,12.459,11.131],[-8.661,12.849,9.781],2.673,5,.136,.112);
  for(const side of pair) {
    const s=side>0?10.776:9.879;
    const x=side*15.692;
    for(const j of pair) {
      layConduit(w,q,[at(q,x+side*2.224,7.362,s+j*.551),at(q,side*10.713,13.662,s+j*.551)],
        j===1?.251:.419,j===1?oxide:steel,3);
    }
  }
  a.machine(12.286,4.111,1,-quarter);
  a.machine(12.316,5.978,0,-quarter);
  a.bin(12.462,8.131,1,-quarter);
  a.sacks(11.877,9.308,4);
  a.post(11.766,12.864,0,-quarter);
  a.bench(12.716,16.848,0,-quarter);
  a.bench(12.716,20.224,1,-quarter);
  a.cart(11.623,22.483,1,.217);
  a.service(12.179,30.873,1,-1.297);
  a.trunk(11.617,32.619,0,-.471);
  a.bin(11.979,38.177,0,-quarter);
  a.cart(11.834,39.722,1,.342);
  a.bench(-12.261,12.176,1,quarter);
  a.service(-11.832,15.464,1,1.317);
  a.cart(-11.691,17.774,0,-.326);
  a.trunk(-10.733,18.948,2,.416);
  a.covered(-11.747,21.251,1,.061);
  a.barrel(-11.583,22.813,0,.048);
  a.barrel(-12.493,23.053,1,-.621);
  a.post(-11.741,25.782,1,quarter);
  a.bench(-11.947,28.932,0,quarter);
  a.trunk(-12.48,37.491,3,.371);
  a.bench(-12.324,39.757,1,quarter);
  fixture(w,q.id,'powerLead',11.944,29.976,0,-quarter);
  fixture(w,q.id,'tubeRail',12.997,24.371,1,-quarter);
  fixture(w,q.id,'neonStand',11.446,14.142,1,-2.118);
  fixture(w,q.id,'steamRiser',12.218,34.124,0,-quarter);
  fixture(w,q.id,'junction',-12.073,14.361,1,quarter);
  fixture(w,q.id,'powerLead',-11.848,16.399,1,quarter);
  fixture(w,q.id,'relayDrone',-11.227,24.372,0,-.883);
  fixture(w,q.id,'tubeRail',-12.486,30.977,0,quarter);
}

export function relayRoofs(w:District) {
  listeningDeck(w,w.sections[30]);
  aperture(w,w.sections[31],0);
  scanner(w,w.sections[32]);
  aperture(w,w.sections[33],1);
  separator(w);
  skyGarden(w,w.sections[36]);
}
