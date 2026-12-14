/** Original kit for the tide basin's merchant residences. A bay occupies
 * 7.8 × 4.2 metres and has a separate concrete structural core. A shared
 * recessed frame carries four independently lit rooms, a shallow balcony
 * and one service leaf. The shop floors below key into the same column grid.
 */
import { Press,Skin,type Point } from './fabricator';
import { Print } from '../lighting/letterpress';
import { lightbox } from './signs';
import { livedIn,lineDry } from './tenants';
import { arcadeShade,awningFall } from './rain-seams';
import { amber,cyan,pink,white } from './blueprint';
import { aqua,black,bolt,bolts,coal,copper,display,enamel,fan,gantry,handwheel,hatch,hot,iron,
  lamp,mustard,orchid,oxide,pair,pi,plaster,quarter,railRun,riser,rust,seam,sodium,steel,turn,union,
  wax,wireFence,zinc } from './hardware';

export const bayWidth=7.8, bayHeight=4.2;
const hues=[0x6a6c6c,0x576973,0x7a695b,0x384b53,0x514351] as const;
const beam=0x2c353b;

function shelf(b:Press,x:number,y:number,z:number,w:number,d:number) {
  b.coat(steel,Skin.Rust).box(x,y,z,w,.087,d,.018);
  b.coat(iron,Skin.Rust).box(x,y-.084,z+d*.44,w+.08,.145,.111,.013);
  for (const k of pair) {
    b.coat(iron).link([x+k*w*.36,y-.63,z-d*.47],[x+k*w*.36,y-.1,z+d*.46],.071,.085,0,.009);
    b.coat(iron).box(x+k*w*.36,y-.38,z-d*.48,.12,.719,.079,.016);
  }
}

function duct(b:Press,x:number,y:number,z:number,w:number,h:number) {
  b.coat(enamel,Skin.Panel).box(x,y,z,w,h,w*.83,.063);
  for (let dy=-h/2+.061;dy<h*.5;dy+=1.3) {
    b.coat(iron).box(x,y+dy,z,w+.117,.121,w*.84+.123,.018);
    b.coat(steel).box(x,y+dy+.039,z,w+.138,.021,w*.84+.139,.009);
    if (!b.lod) for (const j of pair) bolt(b,x+j*w*.36,y+dy,z+w*.42+.068,.016);
  }
}

/** Each sash has a return into a habitable opening. The same aperture
 * becomes a ray entry into the furnished atlas at the far transition. */
function fenestration(b:Press,x:number,y:number,z:number,w:number,h:number,id:number,power:number) {
  const r=w/2,q=h/2;
  if(b.lod) {
    b.coat(0x081520,Skin.Rubber).box(x,y,z-.022,w+.067,h+.073,.124,.026);
    b.coat(0x2a485b,Skin.Room,power,id).panel(x,y,z+.044,w-.072,h-.082);
  } else {
    b.glaze(x,y,z+.044,w-.043,h-.056);
    for(const a of pair) {
      b.coat(coal,Skin.Rubber).box(x+a*(r-.011),y,z-.061,.081,h+.117,.228,.012);
      b.coat(iron,Skin.Rust).box(x,y+a*q,z-.123,w,.096,.331,.009);
    }
  }
  b.coat(steel).box(x,y-q-.042,z+.155,w+.229,.115,.43,.017);
  b.coat(enamel).box(x,y+q+.047,z+.09,w+.225,.147,.286,.025);
  for (const k of pair) {
    b.coat(iron).box(x+k*r,y,z+.112,.087,h,.211,.018);
    b.coat(zinc).box(x+k*(r-.059),y,z+.117,.017,h-.122,.051,.006);
    b.coat(coal).box(x,y+k*(q-.061),z+.091,w-.091,.063,.102,.021);
  }
  if(id%3!==0) b.coat(iron).box(x-r*.21,y,z+.115,.048,h-.034,.143,.007);
  b.coat(steel).box(x,y+q*(id%4===2?.692:.49),z+.123,w-.074,.057,.164,.009);
  if (b.lod) return;
  bolts(b,x,y,z+.222,r,q-.084,.013);
  if (id%3===1 || id%7===0) {
    const count=id%7===0?8+id%9:2+id%4;
    for (let l=0;l<count;l++) {
      b.local(x,y+q-.12-l*.081,z+.258,0,()=>{
        b.coat(id%7===0?0x41484e:steel,Skin.Rust).box(0,0,0,w-.21,.043,.127,.009);
      },.53);
    }
  } else {
    for (let i=0;i<3;i++) {
      b.coat((id+i)%2===0?steel:oxide).box(x+(.16*i-.13)*w,y-q+.095,z+.233,.149,.181,.16,.012);
    }
  }
  if (id%5===0) {
    b.coat(steel).box(x,y+q+.16,z+.39,w+.219,.053,.705,.019);
    for (const k of pair) b.coat(steel).link([x+k*r,y+q+.649,z+.11],[x+k*r,y+q+.174,z+.685],.032,.032,8);
  }
}

/** Compressor with a separate axial fan, coolant service ports and drain line. */
export function condenser(b:Press,id:number) {
  b.coat(id%2===0?0x919494:0x5d696e,Skin.Panel).box(0,.445,0,1.47,.831,.613,.068);
  b.coat(iron).box(0,.059,0,1.56,.079,.723,.014);
  fan(b,-.248,.458,.327,.338,0x778487);
  b.coat(black).box(.397,.481,.319,.418,.491,.05,.017);
  for (let j=0;j<9;j++) b.coat(steel).box(.401,.298+j*.048,.352,.359,.021,.064,.006);
  b.coat(0xece3bc,Skin.Decal,.02,Print.Barcode).panel(.376,.164,.309,.36,.103);
  if (b.lod) return;
  bolts(b,0,.436,.309,.658,.331,.014);
  for (let i=0;i<2;i++) {
    const y=i*.18+.207;
    b.coat(copper).conduit([[.697,y,.106],[.849,y,.106],[.849,.128,-.153],[.51,.128,-.399]],.026,.081,14,5);
    b.coat(zinc).link([.73,y,.108],[.779,y,.108],.087,.087,12);
  }
}

/** Cedar shutters and windows fill the setback above trading level; dark
 * skins expose chipped edges under angled lamps rather than solid black. */
export function upperBay(b:Press,index:number) {
  const k=index%5,tenant=Math.floor(index/5);
  const paint=hues[k%hues.length];
  const h=bayHeight,w=bayWidth;
  const open=!b.lod&&k!==2;
  if(!open) b.coat(paint,Skin.Facade).box(0,h*.5,-.22,w-.036,h-.027,.57,.081);
  else {
    b.coat(paint,Skin.Facade).box(0,.682,-.218,w-.032,1.369,.571,.052);
    b.coat(paint,Skin.Facade).box(0,3.709,-.218,w-.032,.971,.571,.052);
    for(const side of pair) b.coat(beam,Skin.Rust).box(side*3.643,2.294,-.567,.49,1.911,1.283);
  }
  b.coat(iron).box(.07,.137,.117,w-.09,.293,.417,.04);
  b.coat(beam,Skin.Rust).box(0,h-.195,.097,w,.31,.416,.061);
  b.coat(steel).box(0,h-.044,.273,w,.081,.197,.021);
  for (const s of pair) {
    const x=s*(w/2-.16);
    b.coat(beam,Skin.Rust).box(x,h/2,.145,.278,h,.48,.041);
    b.coat(steel).box(x,h/2,.366,.172,h-.23,.123,.027);
    for (const y of [.39,2.51,3.91]) b.coat(iron).box(x,y,.219,.378,.187,.526,.027);
  }
  if (k===2) {
    duct(b,-2.409,h*.5,.508,1.34,h);
    fan(b,.4,2.093,.253,1.627,0x475359);
    riser(b,2.611,0,.573,h,.284,0x837164);
    if (!b.lod) {
      riser(b,3.235,0,.423,h,.154,steel);
      b.coat(mustard,Skin.Decal,.031,Print.Vent).panel(-2.409,1.099,1.067,1.14,.61);
    }
  } else {
    const variant=k===1 || k===4;
    const n=variant?3:4;
    const dx=variant?1.57:1.68;
    if(open) {
      const start=-2.534,span=variant?dx*3:dx*2;
      const choices=[0,2,4,1,6,5,10,11,3,8,7,9];
      const count=variant?1:2;
      for(let i=0;i<count;i++) {
        const code=choices[(k*5+i+tenant*4)%12]+tenant*12;
        const center=start+dx*(variant?1:i*2+.5);
        livedIn(b,center,.551,.164,span-.09,3.031,2.5,code);
      }
      if(variant) b.coat(paint,Skin.Facade).box(2.443,2.146,-.073,2.121,3.841,.471);
    }
    for (let i=0;i<n;i++) {
      const x=-2.534+i*dx;
      if(open) {
        b.coat(paint,Skin.Facade).box(x,.866,.097,dx-.041,1.116,.323,.048);
        b.coat(paint,Skin.Facade).box(x,3.507,.097,dx-.041,.592,.323,.041);
        for(const j of pair) b.coat(paint,Skin.Facade).box(x+j*(dx*.5-.058),2.304,.097,.093,1.884,.322,.014);
      } else b.coat(paint,Skin.Facade).box(x,2,.097,dx-.041,3.57,.323,.049);
      b.coat(steel,Skin.Rust).box(x,.751,.311,dx-.046,.766,.14,.031);
      fenestration(b,x,2.326,.231,dx-.216,1.737,index*7+i+1,k===3?.72:1.83);
    }
    if (variant) {
      b.coat(0x596467,Skin.Rust).box(2.521,2.001,.238,1.791,3.46,.451,.062);
      hatch(b,2.29,2.061,.468,1.01,2.084,rust,Print.Serial);
      if (!b.lod) riser(b,3.164,0,.709,4.2,.152,enamel,2.7);
    }
    if (!(k%2)) {
      shelf(b,-.336,.514,.73,5.617,1.14);
      railRun(b,-.326,.509,1.243,5.48,k===4?plaster:rust);
      for (const j of pair) {
        b.coat(iron).link([-.32+j*2.736,1.573,.253],[-.32+j*2.736,1.573,1.24],.052,.052,16);
      }
      if (!b.lod) {
        const awning=k===0;
        if(tenant===1||k===4&&tenant===2) {
          for(const side of pair) b.coat(iron).box(-.326+side*2.393,1.553,1.104,.057,2.113,.069);
          lineDry(b,-.326,2.586,1.11,4.794,index+17);
        }
        if (awning) for (let l=0;l<9;l++) b.coat(iron).box(-2.49+l*.541,1.048,1.247,.017,.983,.026,.004);
        for (let m=0;m<3;m++) b.coat(coal,Skin.Rubber).cable([-3.43,.376-.038*m,.62],[2.87,.33,.51],.23+.11*m,.018,19,9);
      }
    }
    if (k===1||k===3) shelf(b,1.898,.538,.762,2.52,1.035);
    if (!b.lod && k%3===0) {
      lamp(b,1.64,3.691,.647,1.514,k===0?sodium:white,3.7,true);
      for (let m=0;m<3;m++) b.coat(m===2?copper:steel).link([-3.768,3.65+m*.097,.32],[3.762,3.65+m*.097,.32],.079,.079,14);
    }
  }
  if (b.lod) return;
  // Mineral trails start at actual returns and ferrules, independently
  // of the wall's repeating ceramic grain. Give the duct inspector a
  // visible plate where an ordinary tenancy has an address and a meter.
  const identity=index*113+37;
  for(const s of pair) {
    const x=s*(bayWidth*.5-.127);
    for(let j=0;j<3;j++) {
      const h=.87+((identity+j+s*3)%6)*.051;
      b.coat(j===0?0x2e211e:0x20252a,Skin.Streak,0,identity+j+s*29)
        .panel(x-.064*s,.879+j*1.17,.436,.162,h);
    }
    b.coat(0x30251d,Skin.Streak,0,identity+5*s)
      .panel(s*2.731,3.987,.323,1.853,.219);
  }
  if(k!==2) {
    const n=k===1||k===4?3:4,dx=n===3?1.57:1.68;
    for(let j=0;j<n;j++) {
      const x=-2.534+dx*j,t=identity+13*j;
      const drain=(t%2?1:-1)*dx*.279;
      b.coat(0x281b16,Skin.Streak,0,t).panel(x+drain,.782,.392,.409,.69);
      b.coat(0x222527,Skin.Streak,0,t+5).panel(x-drain*.7,.841,.39,.613,.463);
      b.coat(0x372727,Skin.Streak,0,t+41).panel(x-drain,3.528,.274,.689,.465);
      b.coat(iron,Skin.Rust).box(x-drain,.986,.426,.187,.127,.098,.014);
      b.coat(black,Skin.Rubber).box(x-drain,.96,.481,.127,.029,.038);
      if(j!==(tenant+k)%n)continue;
      b.coat(0xa4a393,Skin.Panel).box(x,.745,.409,.612,.288,.046,.018);
      b.coat(0x102630,Skin.Decal,.029,tenant%2===1?Print.Serial:Print.Barcode).panel(x,.752,.44,.543,.216);
      for(const side of pair)bolt(b,x+side*.263,.736,.444,.016);
    }
    b.coat(0xbebab3,Skin.Decal,.059,Print.Service).panel(-2.116,3.525,.276,1.041,.378);
  } else {
    b.coat(0x3e302a,Skin.Streak,0,identity).panel(1.151,.477,.073,.862,.714);
    b.coat(0x30221b,Skin.Streak,0,identity+34).panel(-1.272,1.219,.072,.841,1.752);
    b.coat(wax,Skin.Decal,.153,Print.Grid).panel(1.67,3.401,.074,.794,.581);
  }
  const left=-3.413;
  for (let i=0;i<4;i++) {
    const p:Point[]=[[left+i*.08,.333,.443],[left+i*.08,3.571-i*.068,.443],[-1.59,3.571-i*.068,.443],
      [-1.59,3.49-i*.068,.994]];
    b.coat(i===1?copper:coal,Skin.Rubber).conduit(p,.031,.128,12,5);
  }
  for (const s of pair) bolts(b,s*3.714,2.083,.439,.071,1.722,.024);
}

function canopy(b:Press,x:number,y:number,z:number,w:number,d:number,tint:number) {
  // Twelve-fold stretched zinc fabric; the skirt has its own gravity-loaded
  // profile. Both sides are explicit so it reads from a rooftop or underneath.
  const n=b.lod?12:52,k=b.lod?2:7;
  const point=(i:number,j:number):Point=>{
    const u=i/n,v=j/k;
    return [x+(u-.5)*w,y+awningFall(u,v),z+v*d];
  };
  for (let i=0;i<n;i++) {
    b.coat(i%13===0?0x85746b:tint,Skin.Carbon);
    for (let j=0;j<k;j++) {
      const a=point(i,j),c=point(i+1,j),e=point(i,j+1),f=point(i+1,j+1);
      b.quad(a,e,f,c);b.quad(c,f,e,a);
    }
    const a=point(i,k),c=point(i+1,k);
    const e:Point=[a[0],a[1]-arcadeShade.hem,a[2]-.004],f:Point=[c[0],c[1]-arcadeShade.hem,c[2]-.004];
    b.quad(a,e,f,c);b.quad(c,f,e,a);
    b.coat(wax,Skin.Rust).link(e,f,.024,.018);
  }
  b.coat(iron).link([x-w/2,y-.544,z+d],[x+w/2,y-.544,z+d],.054,.054,20);
  for (const s of pair) {
    b.coat(iron).link([x+s*w*.458,y-.127,z],[x+s*w*.458,y-.559,z+d],.061,.065,18);
    b.coat(iron).link([x+s*w*.458,y-.127,z],[x+s*w*.458,y-.903,z],.121,.149,0,.016);
    b.coat(zinc).link([x+s*w*.458,y-1.023,z],[x+s*w*.458,y-.565,z+d*.896],.044,.044,16);
  }
}

/** Roller gates alternate with occupied stalls. Perforated shutters, concrete
 * threshold, machine enclosures and bowed awnings break up the pedestrian line. */
export function arcade(b:Press,index:number) {
  const k=index%5;
  const w=bayWidth,open=k===0||k===3;
  const tint=[0x982f35,0x476175,0xa26b3f,0x306b6a,0x674840][k%5];
  if(!open||b.lod) b.coat(0x444953,Skin.Pavement).box(0,2.113,-.31,w-.031,4.22,.713,.077);
  else {
    b.coat(0x444953,Skin.Pavement).box(0,.601,-.31,w-.031,1.196,.713,.057);
    b.coat(0x444953,Skin.Pavement).box(0,3.49,-.31,w-.031,1.441,.713,.057);
    b.coat(0x444953,Skin.Facade).box(-3.113,1.967,-.31,1.54,1.601,.716,.047);
    b.coat(0x444953,Skin.Facade).box(2.729,1.967,-.31,2.219,1.601,.716,.047);
  }
  b.coat(iron,Skin.Panel).box(0,.141,.129,w,.267,.518,.049);
  b.coat(iron).box(0,3.97,.16,w,.435,.697,.046);
  for (const s of pair) {
    const x=s*3.645;
    b.coat(steel,Skin.Rust).box(x,2.095,.195,.357,4.19,.667,.044);
    for (const y of [.322,1.225,3.528,3.92]) b.coat(iron).box(x,y,.232,.49,.209,.757,.047);
    b.coat(iron,Skin.Rust).box(s*2.048-.365,1.69,.211,.229,3.42,.54,.051);
    b.coat(steel).box(s*2.048-.365,1.691,.433,.139,3.193,.192,.026);
    b.coat(black,Skin.Rubber).box(s*2.048-.365,1.69,.538,.092,2.976,.041,.014);
    if (!b.lod) {
      for (const y of [.463,1.89,2.92,3.77]) bolt(b,x,y,.589,.027);
      b.coat(rust,Skin.Rust).box(s*2.049-.366,.359,.395,.345,.629,.403,.039);
    }
  }
  if(!open||b.lod) b.coat(0x121a23).box(-.35,1.521,.052,4.07,3.045,.211,.042);
  if (open) {
    if(!b.lod) {
      const tenant=k===0?[1,9,3]:[10,9,1];
      livedIn(b,-.349,.237,.096,3.995,2.774,2.793,tenant[Math.floor(index/5)%3]+12);
    }
    for (let i=0;i<3;i++) fenestration(b,-1.65+i*1.291,1.965,.145,1.205,1.58,7+index+i,2.36);
    b.coat(tint,Skin.Panel).box(-.341,.671,.248,3.856,.733,.365,.035);
    b.coat(steel).box(-.341,1.113,.516,4.019,.153,.924,.042);
    b.coat(iron).box(-.341,1.212,.536,4.06,.063,.985,.014);
    for (let i=0;i<3;i++) hatch(b,-1.631+i*1.27,.656,.431,1.19,.582,enamel,i===1?Print.Vent:-1);
    if (!b.lod) {
      for (let i=0;i<6;i++) {
        const a=-1.48+i*.17;
        b.coat(i%2?0x945131:0xb3bdb2,Skin.Ceramic).lathe(a,1.239,.62,[[.058,0],[.06,.142],[.045,.161],[.022,.178],[.023,.226],[0,.226]],18);
        b.coat(wax,Skin.Panel).drum(a,1.347,.62,.061,.069,20);
      }
      display(b,.742,1.727,.514,.694,.93,Print.Catalogue,0xffcf90,1.29);
      lamp(b,-.7,2.74,.541,2.24,0xffb665,4.9,true);
    }
  } else {
    b.coat(steel,Skin.Rust).box(-.35,1.456,.215,3.831,2.92,.183,.019);
    const count=b.lod?7:24;
    for (let i=0;i<count;i++) {
      const l=2.88/count;
      b.coat(i%12===0?0x8d603c:i%9===0?0x51595c:0x464f56,Skin.Rust)
        .box(-.35,.03+l*(i+.5),.311,3.831,l-.008,.096,.015);
    }
    b.coat(0x95aaa5,Skin.Decal,.021,k===1?Print.Twelve:k===4?Print.Clinic:Print.Triad)
      .panel(-.59,1.674,.367,k===4?1.389:2.519,k===4?.693:1.274);
    for (const s of pair) b.coat(iron).box(-.353+s*1.746,1.526,.394,.073,2.894,.08,.018);
    b.coat(mustard,Skin.Caution).box(-.35,.187,.385,3.774,.245,.064,.017);
    b.coat(steel).link([-2.36,2.861,.388],[1.701,2.861,.388],.269,.269,32);
  }
  b.coat(iron,Skin.Panel).box(2.596,1.966,.191,1.642,3.571,.389,.062);
  hatch(b,2.6,1.502,.411,1.21,2.25,enamel,k%2===0?Print.Grid:Print.Danger);
  hatch(b,2.638,3.183,.413,1.29,.658,steel,-1,true);
  b.coat(coal).box(-2.917,1.755,.172,.722,3.07,.368,.066);
  riser(b,-3.107,0,.533,4.16,.113,k%2?rust:steel,1.528);
  riser(b,-2.76,0,.519,4.16,.094,copper,1.43);
  const print=[Print.Noodle,Print.Ferry,Print.Sound,Print.Tide,Print.Clinic][k%5];
  if (k===0||k===4) {
    lightbox(b,k===0?0:12,-.389,3.36,.453,3.892,1.038,k===0?0xff7638:0x62ffcf,2.168,k===0);
  } else {
    display(b,-.388,3.304,.473,3.961,.893,print,k===1?0xb8dde9:k===2?pink:cyan,1.73);
  }
  if (open) {
    const {x,height,z,width,depth}=arcadeShade;
    canopy(b,x,height,z,width,depth,tint);
  }
  if (b.lod) return;
  if (k===1) lamp(b,2.601,2.868,.532,1.247,white,5.4,true);
  if (!open) {
    handwheel(b,-2.757,1.28,.865,.169);
    b.local(2.465,1.612,.512,0,()=>{
      b.coat(zinc,Skin.Poster,.023,k===4?Print.Fish:k===2?Print.Relay:Print.Rook).panel(0,0,0,.463,.782);
    },0,-.113);
    b.local(2.728,1.213,.517,0,()=>{
      b.coat(wax,Skin.Poster,.028,k===4?Print.Grid:k===2?Print.Poster:Print.Customs).panel(0,0,0,.486,.416);
    },0,.19);
  }
  for (let j=0;j<5;j++) {
    const a=-2.52+j*.043;
    b.coat(j===2?copper:black,Skin.Rubber).conduit([[a,2.87,.463],[a,3.935,.567],[3.465,3.935-j*.057,.581],
      [3.465,1.128,.581]],.021,.12,12,6);
    if (j<3) b.coat(coal,Skin.Rubber).cable([a,3.95,.561],[3.278,3.85,.676],.391+j*.139,.013,24,9);
  }
}

/** Terminal roof elements, visible through the gaps between the narrow bays. */
export function coping(b:Press,k:number) {
  b.coat(iron,Skin.Rust).box(0,.216,-1.535,7.834,.452,4.19,.081);
  b.coat(steel).box(0,.376,.597,7.914,.141,.237,.022);
  railRun(b,0,.466,.28,7.56,steel,1.113);
  if (k%2===0) {
    const h=3.43;
    for (const s of pair) for (const j of pair) {
      b.coat(iron).box(s*.947,.913,j*.946-1.577,.141,1.665,.154,.023);
      b.coat(steel).link([s*.945,.32,j*.955-1.577],[-s*.946,1.2,j*.955-1.577],.063,.088);
    }
    b.coat(rust,Skin.Rust).lathe(0,1.276,-1.612,[[.62,0],[1.24,.121],[1.37,.289],[1.37,h-.43],
      [1.32,h-.281],[.438,h+.098],[.34,h+.193],[0,h+.193]],48);
    for (let y=.281;y<h-.1;y+=.762) b.coat(steel).ring(0,y+1.267,-1.612,1.309,1.429,.109,48);
    b.coat(iron).drum(0,5.314,-1.614,.223,.967,32,.032);
    riser(b,1.871,.12,.287,5.18,.118,copper);
  } else {
    for (let i=0;i<4;i++) {
      const x=-2.732+i*1.673,y=1.431+((i+1)%3)*.637;
      b.coat(iron).drum(x,y/2+.309,-.683,.494,y,32,.034);
      union(b,x,y+.213,-.683,.494,false);
      b.coat(black).drum(x,y+.368,-.682,.422,.022,32);
      b.light(hot,3.7).ring(x,y+.394,-.682,.398,.491,.061,32);
    }
  }
  const x=2.864;
  b.coat(steel).drum(x,4.033,-.949,.068,7.88,24,.016);
  b.coat(iron).drum(x,6.975,-.949,.037,5.255,16);
  for (let i=0;i<5;i++) b.coat(steel).link([x-.977+i*.054,6.218+i*.26,-.949],[x+.977-i*.054,6.218+i*.26,-.949],.032,.032,12);
  b.light(0xff2812,10).drum(x,9.68,-.949,.073,.135,20,.014);
}

/** A hanging disc of bent glass. Not a pre-rendered billboard: separate
 * tubes, clocked retainer rings, solder ties and backplate throw a real
 * reflection at grazing angles. */
export function tideBeacon(b:Press,variant:number) {
  const tone=variant===1?aqua:0xff0a13;
  const r=1.317;
  b.local(0,0,0,0,()=>{
    b.coat(0x231b20,Skin.Panel).drum(0,0,0,r,.273,84,.056);
    b.coat(black,Skin.Rubber).ring(0,.159,0,1.178,1.328,.108,84);
    b.coat(steel,Skin.Rust).ring(0,.178,0,1.284,1.349,.097,84);
    b.coat(iron).ring(0,.145,0,.789,1.15,.038,80);
    b.light(tone,5.2).ring(0,.20,0,1.319,1.345,.049,96);
  },quarter);
  for (let i=0;i<24;i++) {
    const a=i/24*turn;
    if (i%2===0) bolt(b,Math.cos(a)*1.249,Math.sin(a)*1.249,.216,.023);
    if (i%4!==0 || b.lod) continue;
    b.local(Math.cos(a)*1.263,Math.sin(a)*1.263,.127,0,()=>{
      b.coat(iron).box(0,0,0,.327,.093,.227,.019);
    },0,a);
  }
  for (let arc=0;arc<3;arc++) {
    const path:Point[]=[];
    for (let i=0;i<=31;i++) {
      const a=(i/31*.302+arc/3+.083)*turn;
      path.push([Math.cos(a)*1.096,Math.sin(a)*1.096,.253]);
    }
    b.light(tone,7.9).tube(path,.024,12);
  }
  for (let arc=0;arc<2;arc++) {
    const path:Point[]=[];
    for (let i=0;i<=33;i++) {
      const a=i*pi/33;
      path.push([Math.cos(a)*(.634-.204*arc),.125+Math.sin(a)*(.634-.204*arc),.26]);
    }
    b.light(arc?0xffd6b9:tone,7.3).tube(path,.035,16);
  }
  for (let i=0;i<3;i++) {
    const path:Point[]=[];
    for (let k=0;k<=42;k++) {
      const x=(k/42-.5)*(1.677-i*.206);
      path.push([x,-.093-i*.219+.075*Math.sin(x*9.18),.251]);
    }
    b.light(tone,6.1+i).tube(path,.032,14);
  }
  b.coat(zinc,Skin.Decal,.92,Print.Poster).panel(0,-.827,.254,.74,.213);
  for (const s of pair) {
    b.coat(iron).box(0,s*.687,-.236,2.014,.149,.161,.021);
    b.coat(coal).box(-.956,s*.687,-.227,.23,.23,.32,.034);
  }
  b.coat(iron).box(0,1.42,-.24,.298,1.22,.301,.04);
  b.coat(steel,Skin.Rust).box(0,1.773,-.249,.439,.482,.416,.054);
  b.coat(iron).box(0,2.044,-.247,.81,.163,.28,.029);
}

export function hoarding(b:Press,k:number) {
  const m=k===0, w=m?7.65:4.983,h=m?3.763:2.553;
  gantry(b,0,h/2+.113,-.239,w+.494,.31,.63,steel,.768);
  gantry(b,0,-h/2-.118,-.232,w+.476,.36,.61,iron,.591);
  b.coat(iron,Skin.Panel).box(0,0,-.293,w+.102,h+.036,.427,.076);
  const art=[Print.Rook,Print.Wharfs,Print.Sound,Print.Vent,Print.Ignition,Print.Relay,Print.Launch,Print.Freight];
  const colour=[0xffffff,0xffcc95,0x83fdff,0xff2617,0xffb146,0x78eeff,0xffb86a,0x72fbd9];
  display(b,0,0,.085,w,h,art[k]??Print.Sound,colour[k]??0x83fdff,m?2.31:k===3?2.716:2.11);
  for (const s of pair) {
    const x=s*(w*.5+.159);
    b.coat(steel).box(x,0,-.033,.18,h+.654,.504,.041);
    b.light(m?pink:k===3?hot:k>3?colour[k]:cyan,3.8).box(x,.509,.235,.067,h*.51,.067,.016);
    b.coat(coal).box(x,-h*.369,.191,.278,h*.218,.329,.036);
    if (!b.lod) {
      lamp(b,x-s*.695,-h/2-.203,.16,1.168,m?orchid:white,3.1,true);
      bolts(b,x,0,.237,.063,h/2,.018);
      for (let l=0;l<4;l++) {
        b.coat(coal,Skin.Rubber).cable([x,-h*.5-.014,-.076],[x-s*2.671,-h*.5,-.025],.381+l*.188,.023,19,9);
      }
    }
  }
}

export function lookout(b:Press) {
  shelf(b,0,0,0,6.41,1.77);
  railRun(b,0,.014,.829,6.36,rust);
  wireFence(b,0,1.288,.841,6.412,2.487,.204);
  for (const s of pair) {
    const x=s*2.872;
    b.coat(enamel).box(x,1.613,.851,.12,3.199,.17,.028);
    lamp(b,x,3.062,.899,.9,white,4.32,true);
  }
}
