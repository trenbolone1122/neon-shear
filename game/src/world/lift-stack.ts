/**
 * LIFT STACK · five floors of the same machine.
 *
 * The grounded landing halls, the maintenance bridges and the outside
 * wells use the same car. At first only the closed ward doors show
 * through the walls. In the well the very same doors hang from a pair
 * of bright ropes. On the other side of the last corridor the lifting
 * engines and the faces behind the grilles are revealed in full.
 *
 * The main axis changes side twice. Through both approach rails leave a
 * sufficiently generous opening to launch straight down the middle and
 * to see the hook UNINTERRUPTED both from the break in the striped floor
 * and from the preceding bridge. In the final hall all drive apparatus
 * lives to the sides of the encounter or above its clearance volume.
 */
import {at,type District,type Section} from './blueprint';
import {blade,locate,overhead,panel,part,relative,ring,setPiece,stack} from './landing';
import {carAt,traction} from './counterweight';
import {tunnelRoof,shutter,rib} from './service-tunnels';
import {relayBay} from './switchboard';
import {copper,iron,oxide,pair,pi,quarter,steel} from './hardware';
import {nameplate,slipTower} from './armature';
import {coolers,flyGallery} from './saffron-kit';
import {rail,sign,tower} from './airwell';
import {bundle,layConduit} from './suspension';
import {fixture} from './fixtures';
import {Street} from './street-life';
import {installStrip} from './circuit-lane';

const amber=0xff9f38,ice=0x70dbff,gold=0xffda86;

/** A high range of incoming steam. Feed and return part company at
 * the bleed valve, so the turn-back is on the wall rather than a
 * long, cut end standing out towards the exit. */
function headReturn(w:District,q:Section,d:number,r:number,y:number,s0:number,s1:number) {
  for(let i=0;i<3;i++) {
    const x=d*(r-.286*i),h=y-i*.197;
    const a=s0+.187*i,b=s1-.187*i;
    layConduit(w,q,[at(q,d*(r+.727),h-1.933,a),at(q,x,h-.381,a),
      at(q,x,h,a+.391),at(q,x,h,b-.318),at(q,x,h-.361,b),
      at(q,d*(r+.719),h-1.141,b)],i===0?.192:i===1?.127:.073,i===0?oxide:i===1?iron:copper,
      Math.ceil((s1-s0)/3.712));
  }
}

/** A car that is docked in its well. The shell goes into the shaft
 * behind the landing facade; its front sill and scissor leaf are
 * proud of it. The two steel bars are fixed into the bearing wall. */
function berth(w:District,q:Section,d:number,s:number,k:number) {
  const r=q.width/2;
  const p=carAt(w,q,locate(q,d*(r+1.14),.011,s,-d*quarter),k);
  for(const j of pair) {
    layConduit(w,q,[at(p,j*2.034,.023,-1.512),at(p,j*2.034,.023,-1.878),
      at(p,j*2.034,4.371,-1.878),at(p,j*2.034,4.461,-1.427)],.091,oxide,2);
  }
  w.spill(q,d*(r-1.377),1.91,s,k?ice:amber,33.946,7.271);
}

/** Each bay has a use and a sub-datum. Never put a sharp edge of
 * a door or a cable into the 2.7 metre long crouch gate itself.
 * The upper hall first receives an open-air grapple: the bulkhead
 * starts at the ninth metre, the overheads a metre after that. */
function landings(w:District,q:Section) {
  const a=new Street(w,q),slide=q.id===38,upper=q.id===43;
  const r=q.width/2,sill=r-.247;
  const centres=slide?[2.941,8.776,18.753]:upper?[3.124,8.817,14.51,20.203]:[2.971,8.631,14.291,19.951];
  const roof=upper?[9.818,15.581,21.327,24.913]:slide?[2.245,8.641,17.78,22.298]:[2.787,8.631,14.281,20.107];
  tunnelRoof(w,q,0,roof,upper?8.02:0);
  for(const d of pair) {
    const right=d>0;
    const modes=slide?(right?[2,1,0]:[1,0,3]):upper?(right?[1,4,0,2]:[3,0,1,1]):
      right?[2,0,4,1]:[0,1,3,0];
    for(let j=0;j<centres.length;j++) {
      const z=centres[j];
      switch(modes[j]) {
        case 0:berth(w,q,d,z,+(j%2===+right));break;
        case 1:shutter(w,q,d,sill,z,0);break;
        case 2:relayBay(w,q,d,sill,z,0);break;
        case 3:relayBay(w,q,d,sill,z,1);break;
        case 4:relayBay(w,q,d,sill,z,2);break;
      }
      if(j>0&&(!slide||j!==2))rib(w,q,d,sill,z-2.814,0);
    }
    if(slide) {
      for(const s of [11.637,15.917,21.614])rib(w,q,d,sill,s,0);
      headReturn(w,q,d,r-.574,4.287,.132,11.263);
      headReturn(w,q,d,r-.531,4.237,15.617,23.924);
    } else {
      headReturn(w,q,d,r-.671,4.324,upper?8.114:.152,q.length-.196);
      if(upper) {
        rib(w,q,d,sill,23.014,0);
        stack(w,q,d,3.918,r+1.078,-1,6,67+3*d,true,5.139);
        headReturn(w,q,d,r-.421,4.726,.107,7.871);
        bundle(w,q,[d*(r+.163),8.472,.134],[d*(r-.184),6.148,8.336],1.512,4,.063,.146);
      }
    }
  }
  installStrip(w,q,upper?4.137:slide?2.126:2.752,.426,q.length-.271,0);
  if(slide) {
    a.trunk(-2.717,4.271,3,.221);
    a.barrel(-2.788,5.341,1,.631);
    a.sacks(2.627,9.186,3);
    a.barrel(2.641,19.113,0,.087);
    fixture(w,q.id,'tubeRail',-2.741,17.736,1,quarter);
    fixture(w,q.id,'powerLead',2.777,21.627,0,-quarter);
  } else if(upper) {
    a.cart(-4.464,10.309,0,.534);
    a.trunk(-4.766,11.927,1,-.247);
    a.machine(5.194,13.677,1,-quarter);
    a.barrel(4.823,15.096,1,.412);
    a.sacks(5.029,17.011,4);
    a.bin(-5.151,20.154,0,quarter);
    a.trunk(-4.786,19.144,2,.096);
    a.machine(5.821,24.349,0,-quarter);
    fixture(w,q.id,'relayDrone',-5.383,16.681,0,quarter);
    fixture(w,q.id,'junction',5.214,5.643,0,-quarter);
    fixture(w,q.id,'neonStand',4.481,23.376,1,-.873);
  } else {
    a.cart(-2.942,5.283,1,.063);
    a.barrel(-3.127,7.299,0,.364);
    a.sacks(-2.997,8.327,2);
    a.trunk(2.966,11.511,1,.437);
    a.trunk(2.962,12.934,3,.247);
    a.barrel(-3.126,17.972,1,.181);
    fixture(w,q.id,'tubeRail',3.011,18.361,0,-quarter);
    fixture(w,q.id,'steamRiser',-3.076,14.718,1,quarter);
    fixture(w,q.id,'junction',2.964,4.277,1,-quarter);
  }
}

/** Bridge before each ascent. The recessed track on the far side,
 * the blue cradles and the crossing stay in the reverse view tell
 * us how far we have climbed. At no point does the rail replace the
 * real grapple truss standing two metres into the next section. */
function gantries(w:District,q:Section) {
  const high=q.id===41;
  const n=q.length,across=high?1:-1;
  for(const d of pair) {
    const far=d===across,u=d*(far?12.117:9.867);
    const base=high?-10.289:-8.294;
    for(let i=0;i<3;i++) {
      const s=4.167+i*7.798;
      const start=base+(i===1?1.237:0);
      const x=Math.abs(u)+(i===1?2.181:0);
      stack(w,q,d,s,x,-1,8+(i%2),171+q.id*3+i+6*d,true,start);
      if(i===1||i===2)flyGallery(w,q,d*(x-2.123),i===1?3.768:5.554,s,d,+far);
      if(i!==2) {
        const x1=x-2.514;
        layConduit(w,q,[at(q,d*x1,base-12,s+2.267),at(q,d*x1,4.773,s+2.267),
          at(q,d*x1,8.722,s+2.267),at(q,d*(x1+.811),9.473,s+2.267),
          at(q,d*(x1+4.438),9.473,s+2.267)],.367,iron,7);
        layConduit(w,q,[at(q,d*(x1+.614),9.376,s+2.97),at(q,d*x1,8.968,s+2.97),
          at(q,d*x1,base-12,s+2.97)],.151,oxide,6);
      }
    }
    if(far) {
      sign(w,q,d*8.472,4.186,8.391,high?0:2,-d*.624);
      coolers(w,q,d*7.734,-8.541,17.964,+high,2,quarter);
    } else {
      panel(w,q,d*7.362,5.763,15.164,high?6:7,-d*1.037);
      relayBay(w,q,d,7.519,18.699,+high,-.519);
      overhead(w,q,d*7.551,-1.074,16.619,quarter,0);
    }
    bundle(w,q,[d*(Math.abs(u)-1.798),10.194,4.923],[d*(Math.abs(u)-1.215),13.053,n-.727],
      high?2.611:3.237,5,.091,.162);
    w.spill(q,d*3.847,2.419,high?15.113:13.314,far?amber:ice,46.151,10.711);
  }
  // Incoming yoke must stay open over the first eight metres.
  const start=high?11.758:6.914;
  rail(w,q,0,high?14.676:11.957,start,2,high?.053:-.061);
  for(const d of pair) {
    const upper=high?14.811:12.064;
    layConduit(w,q,[at(q,d*8.319,upper,start),at(q,d*5.347,upper-3.352,start+.077),
      at(q,d*5.347,-8.537,start+.077)],.343,iron,7);
    layConduit(w,q,[at(q,d*8.718,upper,start-.814),at(q,d*5.916,upper-3.249,start-.698),
      at(q,d*5.916,-8.116,start-.698)],.242,oxide,6);
  }
  if(!high)bundle(w,q,[-9.863,12.814,6.658],[9.787,13.817,6.153],2.669,5,.068,.144);
  const a=new Street(w,q);
  a.trunk(-across*2.714,high?13.212:7.337,2,.161);
  a.barrel(across*2.821,high?16.626:13.218,+high,.134);
  fixture(w,q.id,'junction',across*2.753,high?9.922:5.619,0,-across*quarter);
  fixture(w,q.id,'tubeRail',-across*2.872,n-5.797,0,across*quarter);
}

/** The machine on the near side faces the player at a three-quarter
 * angle. Its car reaches down below the deck; the far train crosses
 * the eye higher up. The high amber ring at the far end is always
 * the gameplay target, never a captive light inside an art fixture. */
function wells(w:District,q:Section) {
  const upper=q.id===42,d=upper?1:-1;
  const height=upper?13.317:14.717;
  traction(w,q,d*11.936,height,10.198,-d*.417,d,+upper,
    upper?-3.118:2.413,upper?4.093:1.223,3);
  tower(w,q,d*21.347,1.278,15.68,+upper,-d*.219);
  tower(w,q,-d*15.378,-3.179,9.794,+!upper,d*.244);
  sign(w,q,-d*9.283,upper?.417:2.927,10.833,upper?2:0,d*.412);
  slipTower(w,q,-d*11.847,-7.344,18.344,+upper,d*.063);
  overhead(w,q,-d*12.728,9.371,12.057,quarter,0);
  // The drive walk is at the BACK of the axle carrier. A long
  // gallery aligned with the lane would cut through the open spokes.
  overhead(w,q,d*12.431,height-1.667,15.218,-d*.417,0);
  for(const i of pair) {
    const x=d*11.936+i*2.837;
    layConduit(w,q,[at(q,x,height-1.531,12.891-d*i*1.231),
      at(q,x,height-1.531,15.319-d*i*1.231)],.273,iron,2);
  }
  // Counterweight throat. Both hanging ropes are legible against
  // this stationary contrasting steel and at least an arm's length
  // of clearance separates the inboard side from the grapple arc.
  const tx=d*7.976,ts=11.949;
  for(const i of pair) {
    const x=tx+i*1.261;
    const s=ts+.673-i*d*.558;
    layConduit(w,q,[at(q,x,-13.732,s),at(q,x,height-1.34,s),
      at(q,x,height-1.34,s+2.689)],.131,steel,6);
    layConduit(w,q,[at(q,x+i*.144,-13.743,s+.067),at(q,x+i*.144,height-1.637,s+.067),
      at(q,x+i*.144,height-1.637,s+2.418)],.061,oxide,3);
  }
  for(let j=0;j<5;j++) {
    const y=-11.559+5.216*j;
    layConduit(w,q,[at(q,tx-1.269,y,ts+.673+d*.558),at(q,tx-1.269,y,ts+1.718+d*.558),
      at(q,tx+1.269,y,ts+1.718-d*.558),at(q,tx+1.269,y,ts+.673-d*.558)],.18,iron,2);
  }
  // The two girt rails run below the gap and connect to the
  // foundations, never a false ledge across the aperture.
  for(const i of pair) {
    overhead(w,q,i*8.466,-8.447,9.408,quarter,1);
    for(let j=0;j<2;j++) {
      const x=i*(8.212+j*.519);
      layConduit(w,q,[at(q,x,-17.137,2.611),at(q,x,-9.653,2.612),
        at(q,x,-8.133,3.959),at(q,x,-8.133,17.334),
        at(q,x,-7.537,18.113),at(q,x,4.491,18.113)],j?.129:.374,j?oxide:iron,7);
    }
    const h=q.rise+9;
    const a=i*9.541;
    layConduit(w,q,[at(q,a,-12.543,21.614),at(q,a,h,21.614),
      at(q,a,2.29+h,21.614),at(q,a+i*1.177,3.123+h,21.614),
      at(q,a+i*4.291,3.123+h,21.614)],.383,steel,7);
    bundle(w,q,[a+i*4.634,h+5.137,4.216],[a,h+.337,20.576],2.275,4,.077,.192);
    w.emitter(q,'steam',i*8.637,-7.447,10.951,i<0?ice:gold,1.746);
  }
  w.spill(q,-d*6.112,2.267,11.386,upper?gold:ice,54.828,14.112);
}

/** Hall of paired drums. A narrow track behind the LIFT STACK board
 * carries both sets of fixing arms; midway up, another catwalk leads
 * past each motor. The left car is down at the inspection level. */
function windingEngines(w:District,q:Section) {
  const h=16.841,z=28.129;
  for(const d of pair) {
    const west=d<0;
    traction(w,q,d*6.491,h,z,0,d,+!west,west?2.781:7.789,west?12.893:10.814,3);
    for(const j of pair) {
      const x=d*6.491+j*3.12;
      layConduit(w,q,[at(q,x,h+2.421,z+2.511),at(q,x,h+5.711,z+2.511),
        at(q,x+d*3.486,h+9.146,z+2.511),at(q,x+d*7.717,h+9.146,z+2.511)],.293,iron,5);
      layConduit(w,q,[at(q,x,h-1.117,z+2.513),at(q,x,h-2.733,z+4.193),
        at(q,x,h-2.733,z+6.171)],.316,steel,3);
    }
    slipTower(w,q,d*14.913,2.135,z+4.463,0,-d*.166);
    overhead(w,q,d*14.189,10.452,23.833,quarter,1);
    bundle(w,q,[d*3.214,h+2.271,z+2.413],[d*13.647,22.237,32.486],4.271,6,.114,.176);
    bundle(w,q,[d*4.378,10.897,27.132],[d*13.739,12.231,24.149],1.742,5,.073,.135);
    w.emitter(q,'steam',d*9.976,.123,29.781,west?gold:ice,1.257);
    w.spill(q,d*6.338,6.002,z-5.837,west?amber:ice,53.414,12.676);
  }
  // Sight through the ring to a blue-lit interior rather than a
  // blank region of night sky. The front of the sign is a further
  // metre out so both end capitals survive a low side approach.
  overhead(w,q,0,14.094,34.131,0,2);
  overhead(w,q,0,25.915,30.511,0,2);
  rail(w,q,0,10.888,27.333,0,0);
  nameplate(w,q,0,8.361,24.94,4);
  for(const d of pair) {
    const x=d*4.263;
    layConduit(w,q,[at(q,x,10.681,27.317),at(q,x,10.681,26.179),
      at(q,x,10.224,25.351),at(q,x,8.393,25.351)],.219,steel,2);
    layConduit(w,q,[at(q,d*11.831,8.167,27.331),at(q,d*11.833,5.293,25.837),
      at(q,d*11.833,-.917,25.837)],.422,iron,4);
  }
}

/** Cabinet rows and loading bays alternate, with deep fluted piers
 * wherever the carriers need their full travel behind the hall. */
function machineRow(w:District,q:Section,d:number) {
  const right=d>0;
  for(let i=0;i<5;i++) {
    const z=4.022+7.789*i,x=i===3?18.613:i===4?19.774:(right?13.377:13.614);
    const store=right?[1,4,0,-1,3][i]:[3,1,2,-1,1][i];
    stack(w,q,d,z,x,store,8+(i%2),183+i+3*d,true,i<3?0:-4.237);
    if(i!==3)flyGallery(w,q,d*(x-1.759),i===1?8.629:5.214,z,d,+(i%2===+right));
    if(i===0||i===2) {
      const u=d*(x-1.961);
      headReturn(w,q,d,x-1.319,4.717,z-3.686,z+3.612);
      if(i===0)blade(w,q,u,8.241,z+2.614,d,right?2:3);
      else ring(w,q,u,7.341,z+.191,right?1:0,-d*.629);
    }
  }
  for(const i of [0,1,3]) {
    const z=4.279+i*5.403;
    if(i===0&&right||i===3&&!right)shutter(w,q,d,10.877,z,0);
    else relayBay(w,q,d,10.761,z,(i+Number(right))%3);
    rib(w,q,d,10.869,z+2.702,0);
  }
  panel(w,q,d*11.557,7.867,right?15.148:12.317,right?7:6,-d*1.048);
  sign(w,q,d*11.871,12.996,35.461,right?2:0,-d*.669);
  overhead(w,q,d*13.931,4.103,31.111,quarter,0);
  headReturn(w,q,d,11.373,11.291,4.881,22.551);
  coolers(w,q,d*14.352,-4.263,34.117,+right,2,quarter);
  bundle(w,q,[d*11.645,9.252,7.572],[d*12.798,14.744,21.147],4.127,5,.095,.171);
  // A black steel haunch cuts the upper near corners, but nothing
  // crosses the silhouette of the wheels or the loading gauge.
  layConduit(w,q,[at(q,d*10.792,-.481,5.166),at(q,d*10.792,3.139,5.166),
    at(q,d*7.281,6.992,6.116),at(q,d*7.281,10.942,6.116)],.341,iron,5);
  layConduit(w,q,[at(q,d*10.696,1.294,5.861),at(q,d*6.743,6.076,6.816),
    at(q,d*6.743,9.417,6.816)],.247,oxide,4);
  bundle(w,q,[d*6.711,8.873,6.877],[d*14.181,8.781,12.687],1.814,5,.076,.143);
}

/** Rear of the release shaft. The body of the previous corridor is
 * only six metres high. Terrace modules run across its roof in three
 * separate stacks; suit the return sightline and the light arriving
 * from the east, without a facade across the entry itself. */
function weighHouse(w:District,q:Section) {
  for(let i=0;i<3;i++) {
    const x=(i-1)*7.798;
    const base=locate(q,x,6.149,-.626,pi);
    for(let j=0;j<6;j++) {
      const k=(3*j+2*i)%5;
      const variant=k===2?k:k+5*((i+j+2)%3);
      const p=setPiece(w,q,relative(base,0,j*4.2,0),'upper',variant,steel,[0,2.1,-.058,7.79,4.2,.964]);
      if(k===2)part(w,p,[-2.403,2.1,.737,1.354,4.2,1.014],'pipe');
      else if(k%2===0) {
        part(w,p,[-.331,.468,.742,5.601,.184,1.134]);
        part(w,p,[-.331,1.031,1.23,5.48,1.076,.108],'rail');
      } else {
        setPiece(w,q,relative(p,1.79,.601,.714),'compressor',j%2,steel,[0,.44,0,1.468,.876,1.049]);
      }
    }
    setPiece(w,q,relative(base,0,25.2,0),'roofline',i%2,iron,[0,.22,-1.526,7.794,.442,4.2]);
    if(i!==1) {
      const cx=Math.sign(x)*9.433;
      const pier=setPiece(w,q,locate(q,cx,0,-.482,pi),'enamelPier',1,steel,[0,3.158,0,1.811,6.314,1.382]);
      part(w,pier,[0,2.101,.749,.864,1.777,.312]);
      layConduit(w,q,[at(q,cx,.132,.728),at(q,cx,5.014,.728),
        at(q,cx,5.769,1.46),at(q,cx,5.769,5.077)],.413,oxide,5);
    }
  }
  panel(w,q,-.747,8.716,1.437,7,pi);
  overhead(w,q,0,10.97,10.566,0,3);
  for(const d of pair) {
    layConduit(w,q,[at(q,d*7.281,10.942,6.116),at(q,d*7.281,10.942,10.581),
      at(q,d*12.833,10.942,10.581)],.401,iron,4);
    layConduit(w,q,[at(q,d*6.743,9.417,6.816),at(q,d*6.743,9.417,9.314),
      at(q,d*6.743,10.461,10.264)],.219,steel,3);
    bundle(w,q,[d*4.626,10.77,10.655],[d*10.231,11.327,1.632],2.034,4,.061,.141);
  }
  bundle(w,q,[-10.196,13.71,9.736],[10.134,13.773,10.242],2.753,5,.071,.116);
  w.spill(q,-.727,7.876,3.114,ice,45.617,12.894);
}

function freightCourt(w:District,q:Section) {
  windingEngines(w,q);
  for(const d of pair)machineRow(w,q,d);
  weighHouse(w,q);
  const a=new Street(w,q);
  installStrip(w,q,-5.227,.367,37.313,0);
  installStrip(w,q,6.494,.367,37.313,1);
  a.covered(-7.611,4.536,0,.133);
  a.trunk(-7.831,6.014,3,.239);
  a.barrel(-6.993,6.373,1,.114);
  a.cart(8.376,7.441,1,.741);
  a.sacks(8.267,5.334,4);
  a.machine(8.943,12.674,0,-1.223);
  a.machine(8.831,14.229,1,-1.452);
  a.cart(-8.326,13.287,0,-.296);
  a.barrel(-8.184,14.984,0,.687);
  a.sacks(-8.392,16.211,4);
  a.bin(-8.222,20.183,1,quarter);
  a.barrel(8.627,19.975,1,.221);
  a.barrel(8.187,21.167,0,1.136);
  a.trunk(7.432,20.532,3,.364);
  a.covered(8.451,23.921,1,.121);
  a.machine(-8.991,32.924,1,1.298);
  a.trunk(-8.432,34.538,2,-.291);
  a.sacks(7.913,32.987,3);
  a.bin(8.831,35.371,0,-quarter);
  fixture(w,q.id,'relayDrone',-7.671,9.817,1,1.351);
  fixture(w,q.id,'neonStand',7.819,11.574,1,-.837);
  fixture(w,q.id,'powerLead',7.773,16.171,0,-quarter);
  fixture(w,q.id,'tubeRail',-7.771,23.661,1,quarter);
  fixture(w,q.id,'junction',7.776,27.533,0,-quarter);
  fixture(w,q.id,'steamRiser',-7.671,31.141,1,quarter);
  fixture(w,q.id,'tubeRail',7.831,30.181,0,-quarter);
  fixture(w,q.id,'junction',-7.207,35.119,1,quarter);
  w.spill(q,-6.377,3.264,11.039,amber,46.151,11.837);
  w.spill(q,6.733,3.717,10.127,ice,43.451,10.022);
}

export function liftStack(w:District) {
  for(const i of [37,38,43])landings(w,w.sections[i]);
  for(const i of [39,41])gantries(w,w.sections[i]);
  for(const i of [40,42])wells(w,w.sections[i]);
  freightCourt(w,w.sections[44]);
}
