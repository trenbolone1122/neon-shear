/**
 * From the lower turbine courtyard to the open relay roofs. Station
 * lengths, runs and turns come from the route. In the through station
 * the roofs are 10.50 m high, the side +X is open to the two trains.
 * Beyond that, the stacked sidings turn through two 90 degree bends.
 */
import {at,type District,type Section} from './blueprint';
import {coal,copper,enamel,iron,oxide,pair,quarter,steel} from './hardware';
import {blade,locate,overhead,panel,part,pumping,ring,setPiece,stack} from './landing';
import {carriage,timetable,timepiece} from './red-line';
import {fitPlenum} from './concourse';
import {fitRoofBeam,flyGallery,kitchen,pierPair} from './saffron-kit';
import {cabin,rail,sign,tower} from './airwell';
import {bundle,layConduit} from './suspension';
import {Street} from './street-life';
import {fixture} from './fixtures';
import {vessel} from './pressure';
import {coolers} from './saffron-kit';
import {nameplate} from './armature';

const red=0xff3727,azure=0x4dbdff,cream=0xffc589,white=0xe2fbff;

function parallel(w:District,q:Section,x:number,y:number,a:number,b:number,c:number,r:number) {
  layConduit(w,q,[at(q,x,y,a),at(q,x,y,b)],r,c,Math.max(2,Math.floor((b-a)/2.344)));
}

function platform(w:District,q:Section,outer:boolean) {
  const n=q.length,h=q.width*.5,a=new Street(w,q),k=outer?1:0;
  const near=outer?11.096:10.126;
  const col=outer?azure:red;
  const end=outer?n-8:n;
  carriage(w,q,h+2.121,0,near,-quarter,k);
  carriage(w,q,h+2.121,0,near+18.69,-quarter,1-k,!outer);
  if(!outer)carriage(w,q,h+2.121,0,near+2*18.69,-quarter,0,false);
  for(const x of [h+2.12,h+3.359])parallel(w,q,x,5.197,.037,n,oxide,.047);
  parallel(w,q,h+2.117,6.698,0,n,steel,.157);
  for(let i=0;i<3;i++) {
    const s=(outer?6.56:8.909)+i*10.711;
    rail(w,q,h+1.173,8.207,s,k,.018);
    const p=setPiece(w,q,locate(q,h+4.884,0,s),'enamelPier',i%4,enamel,[0,3.153,0,1.813,6.298,1.376]);
    part(w,p,[0,2.101,.749,.864,1.777,.312]);
    w.light(q,h+1.863,4.092,s-.388,col,53,8.773);
    w.emitter(q,'steam',h+4.823,.214,s+1.336,0xcdddf1,1.482);
    // Flats and service ducts beyond the line. The third storey is
    // uninterrupted so its windows are visible over the pantographs.
    stack(w,q,1,s,19.872,-1,5+(i*2+k)%4,7+i+k,true,-5.6);
    bundle(w,q,[h+5.046,7.189,s],[h+5.297,7.806,s+10.711],.971,4,.053);
  }
  blade(w,q,h+4.461,6.164,outer?22.428:24.318,1,outer?12:13);
  sign(w,q,h+7.185,10.176,outer?16.167:33.711,k,-.421);
  // Vary the fascia and storefront heights instead of repeating one
  // station tile forever. The wall is the far limit of a covered shop.
  for(let i=0;i<6;i++) {
    const s=4.01+i*6.123;
    const door=(i+2*k)%3;
    if(door===2)flyGallery(w,q,-h+.296,0,s,-1,(i+k)%2);
    else kitchen(w,q,-h+.496,s,-1,(i+k+3)%6);
    flyGallery(w,q,-h+.361,4.572,s,-1,(i+1+k)%2);
    if(i===1||i===4) {
      blade(w,q,-h+2.221,6.747,s+1.326,-1,i===1?12:14);
    }
    fitPlenum(w,q,s,10.019,i%2===k?1:2);
    fitRoofBeam(w,q,s+2.181,9.171,k);
    const end=i===5?n:s+6.111;
    bundle(w,q,[-h+.958,9.269,s],[-h+2.674,9.383,end],.811+.158*(i%3),4,.041);
    if(!(i%2)) {
      bundle(w,q,[-h+1.316,9.159,s],[h+3.998,8.475,s+3.729],1.664,5,.044);
      w.spot(q,-h+2.524,8.728,s+2.069,-3.857,0,s-1.187,
        i===2?cream:outer?azure:white,1552,.441,21,.128);
    }
  }
  for(const side of pair) {
    for(let i=0;i<4;i++) {
      parallel(w,q,side*(h-1.266-.531*i),9.34+.127*(i%2),.387,n-.382,i===0?oxide:i===2?steel:iron,.146+.018*i);
    }
    parallel(w,q,side*(h-1.02),8.231,.482,n-.623,copper,.109);
  }
  // The inset 10.5 m spanning roof catches water from the upper ledges.
  // The blue rail rakes the ceiling; orange light leaks through below it.
  for(const s of [3.383,16.124,29.461]) {
    pierPair(w,q,s,h-2.168,k);
    fitRoofBeam(w,q,s,6.457,k);
    a.pole(h-1.581,s+.779,k);
    a.pole(-h+2.672,s-.976,1-k);
    w.spill(q,h-2.464,8.426,s,k?cream:azure,52,10.121);
  }
  timetable(w,q,-.502,5.918,11.477,0,k);
  timetable(w,q,1.139,5.817,outer?25.794:32.716,0,1-k);
  panel(w,q,-h+2.997,6.623,22.324,k?0:7,.719);
  ring(w,q,h-2.347,5.234,19.623,k,-.427);
  for(const s of [5.476,8.569,12.113,18.427,22.236,26.692,32.113,35.318]) {
    if(s>end-1.791)continue;
    const x=h-1.377;
    if(s<15||s>34)a.bench(x,s,s<12?1:0,-quarter);
    else if(s<22)a.cart(x,s,0,-quarter+.611);
    else if(s<24)a.bin(x,s,k,-quarter);
    else a.border(x,s,k,-quarter);
  }
  a.machine(-h+1.343,6.587,1,quarter);
  a.machine(-h+1.349,8.267,0,quarter);
  a.bin(-h+1.599,9.769,k,quarter);a.sacks(-h+2.348,10.947,3);
  a.post(-h+2.241,13.524,k,quarter);
  a.cart(-h+1.686,18.984,k,quarter+.351);
  a.trunk(-h+1.891,20.369,2,.12);
  a.covered(-h+1.97,22.836,0,.051);
  a.service(-h+1.844,25.771,k,quarter);
  a.bench(-h+1.898,32.027,0,quarter);
  a.barrel(-h+2.874,34.02,1,.101);
  a.barrel(-h+1.981,33.827,0,-.487);
  a.sacks(-h+1.629,35.848,3);
  fixture(w,q.id,'junction',-h+1.566,27.311,k,quarter);
  fixture(w,q.id,'grocer',-h+2.133,11.886,k,.361);
  fixture(w,q.id,'powerLead',-h+2.101,24.444,1-k,-.728);
  fixture(w,q.id,'neonStand',h-2.584,9.931,k,-.913);
  if(!outer) {
    a.bench(h-1.934,38.124,1,-quarter);
    fixture(w,q.id,'tubeRail',h-.916,39.26,0,-quarter);
    a.post(-h+1.69,38.879,k,quarter);
    for(const d of pair) {
      w.spill(q,d*3.991,2.463,-1.41,d<0?azure:cream,66,8.24);
      a.pole(d*5.276,1.436,k);
      fixture(w,q.id,'junction',d*6.336,1.243,1-k,d*.52);
    }
  }
  w.spot(q,h-2.126,8.491,11.94,-1.351,.314,5.24,k?cream:azure,2131,.372,29,.127);
  w.spot(q,h-.735,8.184,23.739,.414,.076,14.56,col,2431,.461,24,.188);
  w.spot(q,-5.457,6.463,n-1.027,1.198,.316,n-10.738,k?azure:cream,1683,.422,23,.157);
}

function bridge(w:District) {
  const q=w.sections[20],a=new Street(w,q);
  tower(w,q,-14.048,-3.673,7.864,1,quarter);
  tower(w,q,21.836,-9.421,15.392,0,-quarter);
  blade(w,q,-6.497,4.691,9.729,-1,12);
  rail(w,q,1.362,13.345,6.81,1,.127);
  cabin(w,q,6.577,7.079,6.146,0,.127);
  rail(w,q,-.57,-5.231,21.691,1,-.417);
  rail(w,q,-.186,18.717,22.553,1,.038);
  parallel(w,q,-4.018,-.821,.274,26.872,oxide,.421);
  parallel(w,q,4.081,-.966,.241,26.734,steel,.389);
  bundle(w,q,[-10.631,10.116,8.703],[15.361,15.821,14.517],4.026,6,.079);
  bundle(w,q,[-4.926,-1.531,6.311],[14.441,-2.027,21.332],6.411,5,.088);
  bundle(w,q,[2.817,16.841,22.217],[2.871,17.696,46.498],3.737,5,.056);
  a.post(-2.794,3.277,1,quarter);a.bin(2.892,5.167,1,-quarter);
  a.sacks(2.839,6.536,3);a.trunk(-2.709,19.066,1,.412);
  a.pole(-2.989,21.024,1);a.pole(-2.883,22.672,1);
  fixture(w,q.id,'junction',2.726,18.937,0,-quarter);
  fixture(w,q.id,'powerLead',2.611,20.351,0,.13);
  w.spot(q,-8.137,9.136,11.431,1.727,.141,2.491,azure,2411,.417,32,.179);
  w.spot(q,9.611,9.898,23.547,-3.217,-2.147,18.963,cream,2012,.473,29,.204);
  const hook=w.sections[21],d=w.sections[22],b=new Street(w,d);
  tower(w,hook,17.616,4.613,11.061,1,-quarter);
  tower(w,hook,-21.144,-5.519,6.767,0,quarter);
  sign(w,hook,11.992,6.519,12.136,1,-.217);
  overhead(w,hook,.073,-7.613,7.167,.148,2);
  rail(w,hook,-.611,20.292,15.429,1,-.228);
  cabin(w,hook,-11.441,11.384,11.726,1,.431);
  bundle(w,hook,[-13.671,16.032,6.126],[14.233,22.129,17.319],1.763,5,.087);
  bundle(w,hook,[13.831,-1.899,10.684],[-14.287,1.349,9.443],6.471,6,.103);
  w.spot(hook,-11.881,13.161,12.323,3.138,-4.381,7.817,0x50ecff,4528,.399,42,.366);
  w.spot(hook,11.272,16.228,21.018,-7.119,4.128,16.002,0xffba57,3722,.462,36,.238);
  for(const s of pair) {
    stack(w,d,s,5.39,11.773,-1,5+s,s+3,true,-9.112);
    stack(w,d,s,13.184,10.441,s===1?3:4,5,4+s);
    blade(w,d,s*8.881,6.611,s===1?7.193:16.065,s,s===1?13:8);
  }
  bundle(w,d,[-11.32,10.463,5.294],[12.611,10.871,18.731],1.781,6,.059);
  overhead(w,d,.146,12.361,14.964,-.179,1);
  b.post(-6.137,6.286,1,quarter);b.trunk(-5.174,7.723,1,.087);
  b.service(-6.116,16.832,0,quarter);b.machine(6.112,11.232,1,-quarter);
  b.bench(6.298,13.726,1,-quarter);b.bin(6.374,15.461,0,-quarter);
  b.sacks(5.984,17.246,4);b.cart(6.107,5.544,1,-.349);
  w.spot(d,7.29,9.768,16.329,-4.289,1.468,9.277,cream,1877,.411,22,.148);
}

function corner(w:District,q:Section,k:number) {
  const h=q.width*.5,n=q.length,a=new Street(w,q);
  carriage(w,q,-2.061,0,n+2.39,0,k);
  carriage(w,q,16.632,0,n+2.39,0,1-k,false);
  for(let i=0;i<3;i++)stack(w,q,-1,4.567+i*7.802,h+1.327,(k+i)%5,4+i,3+i+4*k);
  tower(w,q,-h-5.611,4.617,n+6.616,k,.441);
  tower(w,q,6.896,1.291,n+14.667,k,0);
  rail(w,q,0,14.209,n-4.116,1,.067);
  cabin(w,q,5.217,7.662,n-4.421,1-k,.067);
  sign(w,q,8.674,10.554,n+7.861,k?2:1,.293);
  blade(w,q,-h+1.178,5.632,8.891,-1,12);
  blade(w,q,-h+2.616,7.037,21.166,-1,13);
  timetable(w,q,-2.937,5.861,h-2.057,.091,k);
  // On the second bend the destination board hangs perpendicular to
  // this bridge. Seat its toe further back on the western return; the
  // original east end physically cut the top of the A in RELAY.
  overhead(w,q,k?-5.313:-1.972,9.378,h-2.071,.087,2);
  const out0=h-8.497,out1=h+8.497;
  overhead(w,q,h-.327,10.662,h,quarter,1);
  if(k)nameplate(w,q,h-2.06,8.253,h,3,-quarter);
  for(const s of [out0,out1]) {
    const p=setPiece(w,q,locate(q,h-.414,0,s,-quarter),'enamelPier',k+1,enamel,[0,3.158,0,1.811,6.314,1.382]);
    part(w,p,[0,2.101,.749,.864,1.777,.312]);
    layConduit(w,q,[at(q,h-.374,6.139,s),at(q,h-.374,10.364,s)],.477,steel,2);
    layConduit(w,q,[at(q,h-.376,7.53,s),at(q,h-.376,10.336,s===out0?s+2.451:s-2.451)],.249,oxide,3);
  }
  bundle(w,q,[-h-.714,11.334,4.129],[h-.392,10.447,out1],2.793,6,.061);
  bundle(w,q,[-h-.912,7.831,22.991],[h-.372,9.313,out1],2.814,5,.042);
  parallel(w,q,-h+.144,6.227,1,n-.316,steel,.249);
  for(let i=0;i<3;i++) {
    a.bench(-h+1.186,6.7+i*4.049,(i+k)%2,quarter);
    a.pole(-h+2.887,6.591+i*4.063,k);
    a.border(-7.526+i*5.517,n-1.081,k);
    a.bin(-5.273+i*5.568,n-2.922,k,0);
  }
  a.awning(-h+3.244,21.013,quarter,k);
  const stall=a.vendor(-h+3.135,21.263,k,quarter);
  a.stool(stall,1.173,1.473);a.stool(stall,-1.04,1.377);
  a.machine(h-1.341,3.984,1,-quarter);
  a.service(h-1.387,5.786,0,-quarter);
  a.cart(7.698,n-5.477,1,-.52);
  a.covered(-5.517,n-6.163,0,.14);a.sacks(-6.781,n-4.688,5);
  fixture(w,q.id,'powerLead',-4.121,n-4.489,1,.143);
  fixture(w,q.id,'neonStand',-h+5.781,17.771,0,.312);
  w.spot(q,-9.691,9.151,10.403,1.743,.182,4.734,k?cream:azure,2121,.433,28,.16);
  w.spot(q,7.694,11.828,n-5.542,-4.418,.068,18.047,k?azure:red,3321,.461,31,.214);
}

/** A lower and an upper travelling way frame the siding without
 * crossing the actual evasive route. The carriage's lower bed edge is
 * at +7.15 m. The alternate pedestrian bridge at X=13.50 is open from
 * the end of the station to the first seven metres of the new quay. */
function siding(w:District,q:Section) {
  const z=q.length*.501;
  carriage(w,q,-3.421,10.963,z,.016,0);
  carriage(w,q,15.266,10.963,z+.302,.016,1);
  carriage(w,q,-22.108,10.963,z-.302,.016,0,false);
  carriage(w,q,-7.507,-12.615,z-.441,-.121,1);
  carriage(w,q,11.032,-12.615,z-2.699,-.121,0,false);
  for(const d of pair) {
    // The outer balcony reaches 7.261 m in front of the shaft. Reserve
    // the full deck to x=15.50 PLUS room for an airborne capsule, not
    // just the midline of its 4.40 m jump. Move lamps and brackets too.
    const right=d>0,edge=right?24.578:13.694;
    tower(w,q,d*edge,-5.229,z,right?0:1,-d*quarter);
    sign(w,q,d*(edge-5.643),4.116,z+.934,right?2:1,-d*.581);
    blade(w,q,d*(edge-4.669),7.371,z-3.127,d,right?12:13);
    for(let line=0;line<4;line++) {
      const x=d*(edge-3.934-line*.326);
      layConduit(w,q,[at(q,x,-13.946,z+.39),at(q,x,8.137,z+.39),
        at(q,x-d*.471,8.574,z+.446),at(q,x-d*1.379,8.574,z+.451)],
        line===0?.259:.112,line===1?copper:line===3?steel:oxide,7);
    }
    bundle(w,q,[d*(edge-6.536),11.203,z+1.319],[d*4.883,8.519,q.length+3.614],
      1.857,5,.091,.168);
    w.emitter(q,'steam',d*(edge-6.267),-3.469,z-.917,right?cream:azure,3.289);
    w.spill(q,d*5.183,-4.612,z-1.341,right?red:azure,127,15.714);
  }
  for(const d of pair) {
    const s=q.length+.647+d*.219;
    layConduit(w,q,[at(q,-7.171,-3.421,s),at(q,7.187,-3.421,s)],.369,d<0?oxide:steel,7);
    for(let i=0;i<7;i++) {
      const x=2.016*(i-3);
      layConduit(w,q,[at(q,x-1.023,-1.27,s),at(q,x,-3.427,s),at(q,x+1.024,-1.27,s)],.164,i%2?steel:iron,2);
    }
    const x=d*6.491;
    layConduit(w,q,[at(q,x,-1.18,s),at(q,x,-13.442,s)],.563,steel,5);
    layConduit(w,q,[at(q,x,-3.438,s),at(q,x,-9.607,s+6.887)],.289,oxide,4);
    w.spill(q,x*.987,-1.756,s-1.932,d<0?red:azure,111,9.869);
    w.emitter(q,'steam',x,-4.159,s-.412,d<0?cream:azure,2.121);
  }
  for(const d of pair) {
    const z0=z+d*1.232;
    layConduit(w,q,[at(q,-14.279,15.973,z0-.229),at(q,23.674,15.973,z0+.377)],.057,copper,13);
  }
  bundle(w,q,[-9.893,-.792,z+.412],[16.662,-1.644,z+1.436],4.172,6,.097,.139);
  w.emitter(q,'rainSheet',7.391,9.676,z-2.613,0xd5d6ff,3.118);
  w.light(q,1.231,6.774,z+.417,red,129,16.426);
}

/** The cold-storage row receives the morning courier. On the station
 * side an early setback protects the four-metre branching bridge. */
function feeder(w:District,q:Section) {
  const a=new Street(w,q);
  for(const side of pair) {
    const right=side>0,start=right?10.872:4.081;
    const x=right?11.57:9.298;
    const n=right?3:4;
    for(let i=0;i<n;i++) {
      const s=start+7.81*i,edge=x+(i===2?.253:0);
      stack(w,q,side,s,edge,i===0&&right?-1:(3*i+2+side)%5,4+(i+side+2)%4,i+26+side,true);
      if(i===1)flyGallery(w,q,side*(x-.927),4.373,s,side,+right);
      if(i===2) {
        blade(w,q,side*(x-1.727),6.521,s+1.362,side,right?14:13);
        coolers(w,q,side*(x-1.721),8.919,s-.318,+right,1,-side*quarter);
      }
    }
    for(const h of [4.134,9.761])parallel(w,q,side*(x-1.028),h,start-3.767,29.642,h>8?oxide:steel,.161);
    bundle(w,q,[side*(x-1.327),7.186,start],[side*(x-.361),8.236,26.414],2.371,5,.041,.141);
    w.spill(q,side*5.673,4.284,right?15.733:8.469,right?azure:red,71,10.874);
    w.emitter(q,'steam',side*7.241,.636,right?20.837:9.734,right?0xddeefa:cream,1.499);
  }
  rail(w,q,.373,13.767,10.313,1,-.042);
  cabin(w,q,6.761,7.937,10.044,1,-.042);
  overhead(w,q,-.617,10.244,21.369,.056,1);
  timetable(w,q,.163,7.119,21.317,.056,1);
  bundle(w,q,[-9.132,12.435,12.033],[11.69,10.827,22.484],3.117,7,.087,.161);
  panel(w,q,-7.96,7.119,10.731,7,.977);
  a.trunk(-6.198,1.549,3,.193);
  a.pole(-4.782,1.288,0);
  a.barrel(-7.129,2.422,1,.096);
  a.service(5.919,1.269,1,-.416);
  fixture(w,q.id,'powerLead',4.743,1.246,1,.074);
  fixture(w,q.id,'relayDrone',6.996,1.39,1,-.298);
  a.post(-6.233,3.824,1,1.039);
  a.cart(-6.179,6.273,1,.248);
  a.covered(-6.611,8.664,1,quarter);
  a.trunk(-6.22,10.762,0,-.079);
  a.bin(-6.492,13.441,0,quarter);
  a.sacks(-6.131,15.667,3);
  a.service(-6.117,19.629,0,1.046);
  a.bench(-6.393,22.316,1,quarter);
  a.machine(-6.411,25.423,1,quarter);
  a.machine(-6.445,27.109,0,quarter);
  fixture(w,q.id,'junction',-6.431,17.731,1,quarter);
  fixture(w,q.id,'powerLead',-5.616,18.478,1,-.221);
  fixture(w,q.id,'grocer',-5.344,8.516,1,.137);
  a.post(6.219,8.931,0,-quarter);
  a.service(6.331,11.167,1,-1.37);
  a.cart(6.442,13.442,0,-.459);
  a.cart(6.392,15.914,1,-.43);
  a.barrel(6.171,17.762,0,-.184);
  a.barrel(6.912,17.852,1,.251);
  a.awning(6.189,22.891,-quarter,1);
  const booth=a.vendor(6.317,22.911,1,-quarter);
  a.stool(booth,1.031,1.362);a.stool(booth,-.274,1.348);
  fixture(w,q.id,'neonStand',5.984,25.784,1,-1.042);
  fixture(w,q.id,'bottleRack',6.441,26.936,0,-.473);
  fixture(w,q.id,'tubeRail',6.983,19.476,1,-quarter);
}

/** The stopped car on the left is on the lower line. The elevated
 * right guideway uses the upper court's datum. Their traction leads
 * do NOT pitch with the footbridge. Dark pipes under the stairs do. */
function funicular(w:District,q:Section) {
  carriage(w,q,-9.691,-.383,10.361,quarter,1);
  carriage(w,q,-9.691,-.383,29.051,quarter,0,false);
  carriage(w,q,9.179,7.887,.271,-quarter,1,false);
  carriage(w,q,9.179,7.887,18.962,-quarter,0);
  for(const side of pair) {
    const right=side>0,x=right?12.369:13.361,h=right?12.967:4.695;
    parallel(w,q,side*(x-3.591),h,.179,31.639,copper,.052);
    parallel(w,q,side*(x-3.102),h+1.721,.192,31.673,steel,.163);
    for(let i=0;i<4;i++) {
      const s=3.476+i*7.807;
      stack(w,q,side,s,x+1.633+(i%2)*.196,-1,7-(i+side+1)%3,32+i+side,true,-4.772+2.132*i);
      if(i%2===0) {
        flyGallery(w,q,side*x,h+1.609,s,side,i/2);
        rail(w,q,0,h+11.218,s,1,.043*side);
      }
    }
    blade(w,q,side*(x-2.112),h+3.117,right?19.842:8.361,side,right?13:12);
    bundle(w,q,[side*x,h+4.326,4.271],[side*x,h+6.017,24.284],2.892,5,.063,.172);
    for(let i=0;i<3;i++) {
      const u=side*(6.314+.435*i);
      layConduit(w,q,[at(q,u,-1.671,.038),at(q,u,q.rise-1.671,q.length-.017)],
        i===1?.237:.145,i===2?steel:oxide,13);
    }
    w.spill(q,side*5.241,right?9.224:3.148,right?21.349:8.873,right?red:azure,116,15.329);
    w.emitter(q,'rainSheet',side*5.879,right?12.352:7.821,right?18.677:9.641,0xc9ebff,2.773);
  }
  sign(w,q,-10.119,11.694,21.236,0,1.173);
  panel(w,q,10.628,11.12,5.134,2,-1.119);
  overhead(w,q,.84,15.631,24.714,-.091,3);
  timetable(w,q,1.387,12.136,24.492,-.091,0);
  bundle(w,q,[11.186,12.669,10.783],[-12.668,14.371,16.381],3.192,6,.088,.129);
}

/** An open terminal with a clock running on the reserve circuit. The
 * floor on the west side is a parcels stand. The glazed saloon on the
 * east side looks across the open combat lane towards the ticket bays. */
function headhouse(w:District,q:Section) {
  const a=new Street(w,q);
  carriage(w,q,14.296,0,9.891,-quarter,0);
  carriage(w,q,14.296,0,28.582,-quarter,1);
  for(const side of pair) {
    const right=side>0;
    const x=right?18.457:12.947;
    for(let i=0;i<5;i++) {
      const s=3.917+7.798*i;
      stack(w,q,side,s,x+(i===3?1.382:0),right?-1:(i+3)%5,4+(i%3),39+side+i,true,right?-3.727:0);
      if(i===1||i===3)flyGallery(w,q,side*(x-1.172),4.257,s,side,(i-1)/2);
      if(i===1||i===2) {
        bundle(w,q,[side*(x-.681),9.303,s-3.537],[side*(x-1.711),10.851,s+5.917],2.169,5,.068);
      }
      if(!right&&i===3)blade(w,q,-10.291,6.382,s+1.996,-1,12);
      if(right&&i===2)blade(w,q,14.471,8.812,s-3.144,1,14);
    }
    parallel(w,q,side*(x-1.447),9.631,.287,38.736,steel,.281);
    parallel(w,q,side*(x-1.416),9.094,.222,38.667,oxide,.168);
    w.spill(q,side*10,3.731,13.061,right?red:azure,89,13.786);
    w.spill(q,side*9.863,4.243,24.958,right?azure:cream,77,12.996);
  }
  parallel(w,q,14.316,5.136,.037,38.779,copper,.071);
  parallel(w,q,14.256,6.632,.098,38.748,steel,.114);
  for(const s of [5.438,13.846,23.294,33.733]) {
    overhead(w,q,2.363,13.969,s,0,2);
    for(const side of pair) {
      const x=side===1?16.764:-11.661;
      layConduit(w,q,[at(q,x,.022,s),at(q,x,13.864,s)],.377,steel,5);
      layConduit(w,q,[at(q,x,10.421,s),at(q,x-side*3.976,13.799,s)],.191,iron,2);
    }
    if(s===13.846||s===23.294)continue;
    bundle(w,q,[-11.134,12.543,s],[15.868,13.977,s-.892],2.198,5,.053,.17);
  }
  timepiece(w,q,.065,8.897,13.846,0);
  timepiece(w,q,-1.673,8.897,33.733,1);
  nameplate(w,q,8.943,9.621,15.118,2,.023);
  timetable(w,q,5.248,6.451,23.294,.026,0);
  layConduit(w,q,[at(q,2.554,9.541,23.298),at(q,2.554,13.784,23.298)],.136,iron,2);
  layConduit(w,q,[at(q,7.948,9.541,23.298),at(q,7.948,13.784,23.298)],.136,iron,2);
  tower(w,q,-19.564,-5.221,31.367,2,quarter);
  vessel(w,q,-14.333,-.377,33.512,-1,1);
  ring(w,q,-10.917,5.864,11.827,1,.813);
  panel(w,q,15.812,8.343,29.244,7,-1.233);
  a.post(-9.629,4.067,1,quarter);
  a.cart(-9.72,6.513,1,-.322);
  a.cart(-9.411,8.937,0,-.377);
  a.trunk(-10.867,9.331,1,-.783);
  a.covered(-10.113,11.864,1,.021);
  a.covered(-10.321,13.429,0,.019);
  a.bin(-10.627,16.688,1,quarter);
  a.sacks(-10.041,18.523,4);
  a.machine(-10.686,20.781,1,quarter);
  a.machine(-10.714,22.509,0,quarter);
  a.service(-10.526,25.127,0,1.349);
  a.barrel(-10.421,27.694,1,.069);
  a.barrel(-9.573,27.894,0,.176);
  a.cart(-10.577,31.614,1,.404);
  fixture(w,q.id,'neonStand',-8.661,14.914,0,1.079);
  fixture(w,q.id,'bottleRack',-9.979,24.231,1,.038);
  fixture(w,q.id,'powerLead',-9.727,26.283,0,-1.361);
  fixture(w,q.id,'junction',-10.477,29.687,0,quarter);
  fixture(w,q.id,'tubeRail',-8.681,32.577,0,quarter);
  a.service(10.186,3.779,1,-.892);
  a.post(10.699,6.166,0,-quarter);
  a.bench(10.862,8.651,1,-quarter);
  a.bench(10.827,12.436,0,-quarter);
  a.bench(10.733,17.437,0,-quarter);
  a.bin(10.738,20.937,0,-quarter);
  a.sacks(10.362,22.874,4);
  a.bench(10.557,26.569,1,-quarter);
  a.cart(10.461,30.867,1,.133);
  a.trunk(10.231,33.481,3,.127);
  fixture(w,q.id,'tubeRail',10.032,15.071,1,-quarter);
  fixture(w,q.id,'relayDrone',10.148,18.921,0,-1.047);
  fixture(w,q.id,'neonStand',10.791,24.759,1,-1.138);
  fixture(w,q.id,'grocer',10.504,28.463,1,-.234);
}

export function railhead(w:District) {
  platform(w,w.sections[19],false);
  bridge(w);
  corner(w,w.sections[23],0);
  platform(w,w.sections[24],true);
  siding(w,w.sections[25]);
  feeder(w,w.sections[26]);
  funicular(w,w.sections[27]);
  headhouse(w,w.sections[28]);
  corner(w,w.sections[29],1);
}
