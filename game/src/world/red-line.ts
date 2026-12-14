/**
 * Service on the upper circle stopped when the lower pair of locks
 * flooded. Two trains and an empty piece of guideway are still lit.
 * Geometry is in carriage space: local X along the rails, +Z the public
 * face. Floor height is the zero of the adjoining platform; a radius of
 * 15 cm under the sill is NOT an access passage in the collision shell.
 */
import type {District,Section} from './blueprint';
import {Press,Skin} from './fabricator';
import {Print} from '../lighting/letterpress';
import {black,bolt,bolts,coal,copper,display,enamel,fan,gantry,hatch,iron,lamp,
  mustard,oxide,pair,pi,quarter,railRun,rust,seam,steel,turn,wax,zinc} from './hardware';
import {lightbox} from './signs';
import {locate,part,setPiece} from './landing';

const cream=0xb9b5a7,ocean=0x265466,orange=0xd14d21,lacquer=0x962431,marine=0x223548;
const tomato=0xff3727,azure=0x51dbff,milk=0xffe7be,moon=0xcaffef;

/** The interior lighting field is parameterised in metres from the
 * vestibule. The passenger compartment is NOT a reflection card.
 * Seats, grab handles and map racks occlude one another in parallax. */
function saloon(b:Press,k:number) {
  const tint=k?ocean:lacquer,paper=k?moon:milk;
  b.local(0,.112,1.533,0,()=>{
    b.interior(14.545,2.924,3.12,k?2:5,()=>{
      b.coat(cream,Skin.Indoor).box(0,1.432,-3.064,14.546,2.913,.091);
      b.coat(steel,Skin.Indoor).box(0,-.057,-1.518,14.513,.114,3.178);
      b.coat(wax,Skin.Indoor).box(0,2.861,-1.518,14.491,.123,3.146,.017);
      for(let j=-4;j<=4;j++) {
        const x=j*1.581;
        if(j===-3||j===0||j===3) {
          b.coat(enamel,Skin.Indoor).box(x,1.367,-2.963,1.543,2.741,.119,.013);
          for(const s of pair) {
            b.coat(black,Skin.Indoor).box(x+s*.364,1.551,-2.867,.477,1.447,.084,.029);
            b.coat(0x214154,Skin.Glass,.326).panel(x+s*.361,1.576,-2.821,.443,1.348);
            b.coat(seam,Skin.Indoor).box(x+s*.029,1.341,-2.844,.028,2.587,.059);
          }
          b.light(paper,1.837).box(x,2.647,-2.329,1.439,.057,.336,.019);
        } else {
          b.coat(0x2d4659,Skin.Indoor).box(x,1.776,-2.929,1.528,1.118,.146,.031);
          b.coat(0x83ccc4,Skin.Display,.375,j===2?Print.Relay:Print.Triad)
            .panel(x+.111,1.793,-2.838,1.172,.646);
          b.coat(steel,Skin.Indoor).box(x,.249,-2.671,1.579,.446,.658,.039);
          for(const s of pair) {
            const a=x+s*.388;
            b.coat(tint,Skin.Indoor).box(a,.512,-2.652,.758,.148,.674,.027);
            b.local(a,.876,-2.846,0,()=>{
              b.coat(tint,Skin.Indoor).box(0,0,0,.746,.651,.143,.063);
              b.coat(cream,Skin.Indoor).box(0,.216,.016,.447,.128,.149,.036);
            },-.146);
          }
        }
        if(!b.lod||j%2===0) {
          b.coat(zinc,Skin.Indoor).drum(x-.746,1.392,-2.081,.033,2.789,13);
          b.coat(mustard,Skin.Indoor).box(x-.746,2.271,-2.082,.074,.099,.149,.014);
        }
        if(b.lod)continue;
        for(const s of pair) {
          const px=x+.313*s;
          b.coat(zinc,Skin.Indoor).box(px,2.266,-1.196,.066,.431,.027,.007);
          b.local(px,2.076,-1.192,0,()=>{
            b.coat(mustard,Skin.Indoor).ring(0,0,0,.076,.098,.023,14);
          },quarter);
        }
        b.coat(0x82a7b1,Skin.Indoor).box(x,2.58,-1.783,1.566,.081,.664,.014);
      }
      for(const side of pair) {
        b.coat(wax,Skin.Indoor).box(side*7.183,1.309,-1.517,.119,2.833,3.126,.041);
        b.coat(tint,Skin.Indoor).box(side*7.073,1.655,-1.619,.113,1.643,1.023,.031);
      }
    });
  });
}

function trim(b:Press,k:number) {
  const hue=k?ocean:lacquer,key=k?azure:tomato;
  b.coat(iron,Skin.Rust).box(0,-.216,0,14.813,.436,3.393,.081);
  b.coat(cream,Skin.Panel).box(0,2.913,.021,14.772,.683,3.477,.093);
  b.coat(steel,Skin.Panel).box(0,3.306,0,14.241,.324,3.182,.107);
  for(const s of pair) {
    const z=s*1.696;
    b.coat(cream,Skin.Panel).box(0,.471,z,14.776,.877,.094,.044);
    b.coat(hue,Skin.Panel).box(0,.382,z+s*.038,14.821,.397,.123,.027);
    b.coat(hue,Skin.Panel).box(0,2.838,z+s*.006,14.743,.319,.148,.024);
    b.coat(black,Skin.Rubber).box(0,2.574,z,14.767,.156,.221,.046);
    b.coat(steel,Skin.Rust).box(0,.937,z,14.685,.143,.211,.017);
    b.coat(zinc,Skin.Serrated).box(0,.088,z,14.764,.081,.239,.009);
    b.light(key,2.711).box(0,.647,z+s*.093,14.729,.054,.062,.009);
    b.light(k?moon:milk,2.544).box(0,2.583,z+s*.103,14.691,.041,.074,.014);
    for(let j=-4;j<=4;j++) {
      const x=j*1.581;
      const door=j===-3||j===0||j===3;
      b.coat(steel,Skin.Rust).box(x-.79,1.441,z,.139,2.876,.148,.023);
      if(s<0)continue; // rear door skins are already in the lit room
      if(door) {
        for(const h of pair) {
          const a=x+.381*h;
          b.coat(iron,Skin.Carbon).box(a,.469,z+.112,.751,.921,.164,.013);
          b.coat(cream,Skin.Panel).box(a,.468,z+.134,.689,.873,.167,.032);
          b.coat(hue,Skin.Panel).box(a,.369,z+.212,.689,.329,.049,.011);
          b.coat(steel,Skin.Rust).box(a,2.183,z+.084,.764,.637,.197,.021);
          b.coat(coal,Skin.Rubber).box(a+h*.32,1.408,z+.103,.108,1.083,.144,.018);
          b.coat(black,Skin.Rubber).box(a-h*.298,1.403,z+.121,.141,1.074,.163,.021);
          b.coat(mustard,Skin.Mark).panel(a-h*.318,1.301,z+.21,.027,.603);
          b.coat(mustard,Skin.Caution).panel(a-h*.311,1.716,z+.209,.117,.133,false);
          b.coat(steel,Skin.Rust).box(a,1.925,z+.169,.551,.203,.098,.008);
          b.coat(wax,Skin.Decal,.121,Print.Arrows).panel(a,1.93,z+.226,.416,.113);
          b.coat(0x493636,Skin.Streak,0,139+j+h).panel(a,.199,z+.239,.714,.414);
          b.coat(0xffe6b1,Skin.Decal,.061,Print.Danger).panel(a,.764,z+.222,.459,.187);
          b.glaze(a,1.341,z+.088,.539,1.09);
          if(!b.lod)bolts(b,a,2.225,z+.187,.329,.206,.017);
        }
        b.coat(black,Skin.Rubber).box(x,1.374,z+.163,.039,2.617,.141);
        lightbox(b,j?55:87,x,2.238,z+.183,1.281,.429,k?moon:milk,2.368,true);
        b.light(k?0x49ffb1:0xf55e39,2.33).box(x,3.069,z+.079,.678,.058,.096,.013);
        b.coat(zinc,Skin.Serrated).box(x,.023,z+.156,1.549,.058,.429,.016);
        b.coat(mustard,Skin.Caution).patch(x,.058,z+.298,1.487,.103,false);
      } else {
        for(const h of pair) {
          b.coat(hue,Skin.Rust).box(x+h*.723,1.744,z,.126,1.516,.154,.027);
          b.coat(black,Skin.Rubber).box(x+h*.648,1.723,z+.008,.043,1.511,.179,.014);
        }
        b.glaze(x,1.746,z+.039,1.39,1.514);
        b.coat(zinc,Skin.Panel).box(x,2.257,z+.048,1.361,.042,.094,.011);
        b.coat(black,Skin.Rubber).box(x,1.035,z+.041,1.331,.071,.132,.014);
        if(j===2||j===-1) {
          b.coat(wax,Skin.Decal,.154,k?Print.Relay:Print.Line).panel(x,.387,z+.102,1.194,.364);
        } else {
          b.coat(hue,Skin.Streak,0,j+7).panel(x,.537,z+.104,1.462,.809);
          hatch(b,x,2.937,z+.081,1.176,.402,steel,j>1?Print.Barcode:Print.Grid);
        }
      }
      if(!b.lod)for(const h of pair)bolt(b,x+h*.598,.161,z+.128,.018);
    }
    b.coat(steel,Skin.Rust).box(0,-.298,z-.009*s,14.714,.188,.288,.052);
    for(let i=0;i<4;i++) {
      const x=(i-1.5)*3.393;
      b.coat(iron,Skin.Slats).box(x,-.469,z*.844,3.063,.339,.527,.031);
      b.coat(copper,Skin.Rust).link([x-1.733,-.674,z*.889],[x+1.715,-.674,z*.889],.098,.098,12);
      b.coat(steel,Skin.Panel).box(x,3.479,z*.639,2.634,.167,.474,.037);
      if(b.lod)continue;
      for(let j=0;j<11;j++)
        b.coat(iron,Skin.Rust).box(x+(j-5)*.186,3.586,z*.639,.141,.062,.389,.012);
    }
  }
}

/** The piloting cabin and the tail view from the connecting footbridge.
 * Both remain fully closed. Form the sweep with chamfered cheek rails
 * and inset equipment; do not plaster an image of a windscreen on a box. */
function prow(b:Press,k:number,side:number) {
  b.local(side*7.312,0,0,side*quarter,()=>{
    const tint=k?ocean:lacquer;
    b.coat(cream,Skin.Panel).box(0,1.524,.352,3.414,3.533,.857,.274);
    b.coat(tint,Skin.Panel).box(.012,.552,.571,3.511,1.415,.977,.237);
    b.coat(black,Skin.Carbon).box(0,2.066,.588,3.255,1.944,.627,.216);
    b.local(0,2.055,.911,0,()=>{
      b.coat(0x163446,Skin.Glass).box(0,0,0,2.907,1.443,.161,.077);
      b.coat(black,Skin.Rubber).box(0,0,.082,.076,1.442,.061,.011);
      for(const s of pair) {
        b.coat(0x31425b,Skin.Glass,.163).box(s*.751,.044,.062,1.344,1.322,.077,.027);
        b.coat(iron,Skin.Rust).link([s*.361,-.589,.126],[s*.83,.164,.133],.039,.031,10);
        b.coat(black,Skin.Rubber).link([s*.638,-.367,.132],[s*.93,.498,.132],.051,.036,8);
        b.coat(zinc,Skin.Panel).box(s*1.417,0,.086,.047,1.267,.063,.011);
      }
    },-.155);
    lightbox(b,side>0?87:55,0,3.083,.732,1.356,.361,k?azure:tomato,2.691,true);
    b.coat(coal,Skin.Rubber).box(0,.698,1.028,3.014,.429,.211,.081);
    b.coat(steel,Skin.Rust).box(0,.022,.879,3.317,.401,.761,.099);
    for(const s of pair) {
      const col=side>0?milk:tomato;
      b.light(col,4.291).box(s*1.049,.681,1.151,.703,.109,.112,.026);
      b.light(col,3.491).box(s*1.117,.858,1.141,.537,.058,.112,.027);
      b.coat(black,Skin.Rubber).box(s*1.196,-.009,1.139,.616,.256,.467,.041);
      b.coat(mustard,Skin.Caution).panel(s*1.186,.104,1.377,.489,.081,false);
      if(b.lod)continue;
      b.coat(enamel,Skin.Rust).box(s*.817,-.169,.967,.114,.753,.181,.024);
      b.coat(coal,Skin.Rubber).conduit([[s*.797,-.391,.966],[s*.697,-.544,1.339],
        [s*.563,-.514,1.478],[s*.246,-.243,1.409]],.044,.107,11,5);
      bolt(b,s*.977,.147,1.259,.041);bolt(b,s*1.298,.147,1.259,.041);
    }
    b.coat(black,Skin.Rubber).box(0,-.122,1.138,.848,.677,.524,.064);
    b.coat(steel,Skin.Rust).box(0,-.113,1.362,.591,.367,.716,.056);
    b.coat(oxide,Skin.Rust).box(0,-.099,1.629,.623,.474,.251,.042);
    b.coat(wax,Skin.Decal,.155,Print.Twelve).panel(0,.716,1.142,.823,.417);
  });
}

export function localCar(b:Press,k:number) {
  saloon(b,k);trim(b,k);
  for(const side of pair) {
    prow(b,k,side);
    const x=side*4.476;
    b.coat(iron,Skin.Rust).box(x,-.716,0,3.57,.592,2.43,.092);
    b.coat(black,Skin.Serrated).box(x,-.687,1.113,3.317,.413,.317,.066);
    for(const s of pair) {
      b.local(x+s*.993,-.839,0,0,()=>{
        b.coat(black,Skin.Carbon).drum(0,0,0,.379,2.491,b.lod?12:29);
        for(const a of pair) {
          b.coat(steel,Skin.Rust).drum(0,a*1.239,0,.29,.19,b.lod?12:24,.028);
          b.coat(rust,Skin.Rust).drum(0,a*1.314,0,.154,.111,14,.013);
        }
      },quarter);
    }
    b.coat(enamel,Skin.Panel).box(x,3.627,0,3.519,.489,1.696,.046);
    for(const s of pair) {
      b.local(x+s*.871,3.886,0,0,()=>fan(b,0,0,0,.678,iron),-quarter);
      b.coat(iron,Skin.Rust).box(x+s*.967,3.587,.858,1.511,.443,.176,.039);
      b.coat(steel,Skin.Slats).panel(x+s*.967,3.589,.949,1.324,.332,false);
    }
  }
  b.coat(steel,Skin.Rust).box(0,3.558,0,1.789,.237,1.181,.037);
  for(const s of pair) {
    const z=.389*s;
    b.coat(oxide,Skin.Rust).link([-.796,3.661,z],[.773,4.384,z],.116,.116,12);
    b.coat(steel).link([.771,4.378,z],[.065,5.047,z],.097,.089,12);
    b.coat(steel).link([.787,3.673,z],[-.782,4.371,z],.109,.091,12);
    b.coat(oxide,Skin.Rust).link([-.774,4.373,z],[.067,5.037,z],.093,.113,12);
  }
  b.coat(coal,Skin.Carbon).box(.064,5.076,0,.389,.118,2.731,.047);
  b.coat(copper).box(.058,5.138,0,.313,.064,2.516,.014);
}

/** One open elevated trackway. A wider foot than crown leaves a
 * visible rebate for each rail even when viewed at the long station. */
export function trackBed(b:Press,k:number) {
  const color=k?azure:tomato;
  b.coat(iron,Skin.Rust).box(0,-2.128,0,18.683,.937,4.59,.051);
  gantry(b,0,-3.157,0,18.653,1.313,4.438,enamel,2.069);
  for(const s of pair) {
    const z=s*1.122;
    b.coat(iron,Skin.Rust).box(0,-1.457,z,18.687,.071,.321,.012);
    b.coat(steel,Skin.Rust).box(0,-1.348,z,18.687,.174,.103,.012);
    b.coat(zinc).box(0,-1.244,z,18.687,.073,.183,.017);
    b.coat(enamel,Skin.Rust).box(0,-1.419,s*2.261,18.657,.448,.157,.031);
    for(let j=0;j<9;j++) {
      const x=(j-4)*2.076;
      b.coat(iron,Skin.Panel).box(x,-2.039,s*2.161,2.059,.832,.31,.041);
      b.light(color,2.049).box(x,-2.209,s*2.321,1.677,.059,.048,.012);
      b.coat(oxide,Skin.Rust).box(x-.691,-1.726,s*2.279,.167,.917,.226,.026);
    }
  }
  for(let j=0;j<26;j++) {
    const x=(j-12.5)*.718;
    b.coat(j%3===1?enamel:steel,Skin.Rust).box(x,-1.607,0,.297,.226,3.279,.021);
    if(!b.lod)for(const s of pair) {
      b.coat(oxide,Skin.Rust).box(x,-1.442,s*1.296,.218,.099,.383,.016);
      bolt(b,x,-1.389,s*1.396,.051,true);
      b.coat(iron,Skin.Rust).box(x,-1.562,s*1.913,.154,.529,.218,.026);
    }
  }
}

export function carriage(w:District,q:Section,x:number,y:number,s:number,yaw:number,k:number,occupied=true) {
  const at=locate(q,x,y,s,yaw);
  const t=setPiece(w,q,at,'trackBed',k,iron,[0,-2.667,0,18.682,2.286,4.581]);
  for(const d of pair) {
    part(w,t,[0,-1.356,d*1.122,18.686,.318,.258],'rail');
    part(w,t,[0,-1.484,d*2.261,18.674,.619,.172],'rail');
  }
  if(!occupied)return;
  const c=setPiece(w,q,at,'localCar',k,k?ocean:lacquer,[0,1.452,0,14.753,3.852,3.699]);
  for(const j of pair) {
    part(w,c,[j*7.777,1.551,0,1.222,3.547,3.384]);
    part(w,c,[j*8.551,.278,0,.696,1.021,2.793]);
    part(w,c,[j*4.476,-.797,0,3.51,.828,2.817]);
    part(w,c,[j*4.476,3.731,0,3.556,.594,1.962]);
    part(w,c,[j*4.743,1.311,1.817,1.556,2.721,.322]);
  }
  part(w,c,[0,1.311,1.817,1.556,2.721,.322]);
  part(w,c,[0,4.123,0,1.781,1.529,.921],'pipe');
  part(w,c,[.041,5.046,0,.394,.206,2.741],'pipe');
  const f=Math.cos(yaw),g=Math.sin(yaw);
  for(const j of pair) {
    w.light(q,x+g*2.071+f*4.321,y+2.523,s-f*2.071+g*4.321,k?azure:tomato,39,9.11);
    w.spill(q,x+g*1.492+f*8.383*j,y+.793,s-f*1.492+g*8.383*j,j===1?milk:tomato,33,8.949);
  }
}

/** Split-flap sign body suspended from the long chrome rafters. */
export function departures(b:Press,k:number) {
  const ink=k?azure:tomato;
  b.coat(steel,Skin.Rust).box(0,.031,0,7.191,1.587,.621,.094);
  b.coat(iron,Skin.Rubber).box(0,0,0,7.107,1.492,.775,.093);
  for(const s of pair) {
    const x=s*2.681;
    b.coat(iron,Skin.Rust).drum(x,1.886,0,.116,2.47,17);
    b.coat(zinc).drum(x,2.109,0,.131,.592,17);
    b.coat(oxide,Skin.Rust).box(x,3.171,0,.628,.188,.673,.032);
    b.coat(iron,Skin.Rust).link([x,.894,0],[s*2.029,1.041,0],.162,.156,12);
    b.coat(black,Skin.Rubber).cable([x,2.733,.029],[s*1.196,.764,.227],.216,.041,13,10);
    b.local(0,.018,s*.371,s>0?0:pi,()=>{
      b.coat(coal,Skin.Slats).box(0,0,.041,6.91,1.287,.143,.022);
      b.light(ink,2.977).box(0,-.598,.117,6.759,.049,.063,.011);
      lightbox(b,k?87:55,-2.489,.026,.124,1.499,.817,k?moon:milk,2.953,true);
      display(b,-.209,.017,.114,2.332,.964,k?Print.Freight:Print.Line,ink,2.177);
      display(b,2.191,.029,.126,1.868,.871,Print.Arrows,k?azure:milk,2.588);
      if(!b.lod)for(const d of pair) {
        b.coat(zinc).box(d*3.502,0,.083,.157,1.332,.216,.029);
        bolts(b,d*3.498,0,.191,.037,.593,.017);
      }
    });
  }
  lamp(b,0,-.799,.073,2.613,k?moon:milk,3.427,true);
}
export function timetable(w:District,q:Section,x:number,y:number,s:number,yaw:number,k:number) {
  const p=setPiece(w,q,locate(q,x,y,s,yaw),'departures',k,iron,[0,0,0,7.266,1.723,1.339],'sign','neon');
  for(const d of pair)part(w,p,[d*2.681,1.998,0,.286,2.536,.287],'pipe');
  w.light(q,x,y-.718,s-.689,k?azure:tomato,51,10.941);
}

/** The old railway still carries its enamel minute dial. The locked
 * hands are first departure time. The thin, swept inspection hand is
 * separately powered and is visible from BOTH platform directions.
 * Face zero is north. Rear movement rotates about its own normal.
 * A full back casting and the mounting bridge sit inside a solid main
 * cabinet; there isn't a flat circular billboard at the centre. */
function platformDial(b:Press,k:number) {
  const edge=k?tomato:azure,ink=k?milk:moon,clock=0x18252d;
  const n=b.lod?61:127;
  b.local(0,0,.019,0,()=>{
    b.coat(iron,Skin.Rust).drum(0,0,0,2.284,.264,n,.049);
    b.coat(copper,Skin.Rust).ring(0,.116,0,2.061,2.26,.259,n);
    b.coat(black,Skin.Rubber).ring(0,.159,0,1.946,2.117,.159,n);
    b.light(edge,2.973).ring(0,.232,0,2.134,2.214,.073,n);
    b.coat(enamel,Skin.Panel).drum(0,.121,0,1.997,.062,n);
    b.coat(clock,Skin.Serrated).drum(0,.154,0,1.923,.061,n);
    b.coat(black,Skin.Rubber).ring(0,.227,0,1.927,2.061,.099,n);
    b.light(ink,2.184).ring(0,.189,0,1.868,1.904,.043,n);
    b.coat(steel).ring(0,.209,0,1.362,1.41,.037,n);
    b.coat(0x0e141e,Skin.Carbon).drum(0,.17,0,1.341,.057,n,.013);
  },quarter);
  for(let i=0;i<60;i++) {
    const major=i%5===0,noon=i%15===0;
    b.local(0,0,0,0,()=>{
      const a=noon?.135:major?.092:.032;
      const h=noon?.396:major?.264:.129;
      if(major) {
        b.coat(copper,Skin.Rust).box(0,1.816-h*.5,.234,a+.027,h+.06,.077,.013);
        b.coat(iron,Skin.Rust).box(0,2.172,.271,.162,.197,.07,.013);
        bolt(b,0,2.172,.311,.038);
      }
      b.light(noon?edge:ink,major?3.214:1.737).box(0,1.816-h*.5,.273,a,h,.035,.006);
    },0,-i*turn/60);
  }
  b.local(0,0,0,0,()=>{
    b.coat(black,Skin.Rubber).box(0,.371,.282,.263,1.559,.087,.024);
    b.coat(copper).box(0,.371,.293,.171,1.519,.084,.021);
    b.light(ink,2.926).box(0,.444,.334,.126,1.292,.071,.019);
  },0,1.013);
  b.local(0,0,0,0,()=>{
    b.coat(black,Skin.Rubber).box(0,.603,.344,.211,1.984,.059,.021);
    b.coat(steel).box(0,.603,.377,.127,1.938,.054,.022);
    b.light(ink,3.149).box(0,.626,.416,.073,1.857,.048,.013);
  },0,-.419);
  b.local(0,0,.401,0,()=>{
    b.coat(copper).drum(0,0,0,.23,.147,24,.028);
    b.light(edge,2.842).ring(0,.079,0,.101,.17,.032,24);
    b.coat(steel).drum(0,.113,0,.084,.098,14,.013);
  },quarter);
  b.coat(ink,Skin.Decal,.183,Print.Line).panel(.052,-.863,.233,.967,.468);
}

export function platformClock(b:Press,k:number) {
  const edge=k?tomato:azure,head=k?lacquer:ocean;
  b.coat(iron,Skin.Rust).box(0,.039,0,5.032,5.049,.693,.147);
  b.coat(black,Skin.Rubber).box(0,.058,0,4.849,4.883,.813,.094);
  for(const s of pair) {
    b.coat(steel,Skin.Panel).box(0,s*2.513,0,5.214,.177,1.139,.042);
    b.coat(head,Skin.Rust).box(s*2.457,.024,0,.247,4.779,1.068,.031);
    b.coat(copper,Skin.Serrated).box(s*2.483,1.286,0,.254,.813,1.091,.032);
    b.coat(iron,Skin.Rust).drum(s*1.784,3.765,0,.179,2.592,19,.033);
    b.coat(oxide,Skin.Rust).drum(s*1.784,3.568,0,.241,1.227,19,.021);
    b.coat(iron,Skin.Rust).box(s*1.784,4.969,0,.791,.214,.916,.027);
    b.coat(steel).link([s*1.774,3.884,.027],[s*.89,2.613,.015],.199,.174,0,.021);
    b.coat(black,Skin.Rubber).cable([s*1.774,4.263,.089],[s*2.497,1.539,.047],.541,.067,19,10);
    for(const a of pair) {
      b.coat(zinc).drum(s*1.784,3.568+a*.502,0,.283,.108,20,.015);
      b.light(edge,2.046).drum(s*1.784,3.568+a*.401,0,.247,.062,18);
    }
    b.local(0,.018,s*.409,s>0?0:pi,()=>{
      platformDial(b,k);
      for(const d of pair) {
        const x=d*2.231;
        b.coat(head,Skin.Rust).box(x,0,.015,.329,4.817,.123,.027);
        for(const a of pair) {
          b.coat(enamel,Skin.Panel).box(x-d*.137,a*2.029,.082,.511,.484,.127,.033);
          b.coat(mustard,Skin.Caution).panel(x-d*.139,a*2.036,.151,.436,.213,false);
          if(!b.lod)bolts(b,x-d*.137,a*2.033,.151,.212,.187,.027);
        }
        b.light(edge,1.788).box(d*2.467,.009,.139,.044,3.857,.038,.009);
        b.coat(wax,Skin.Decal,.087,Print.Serial).panel(d*1.159,-2.227,.021,.779,.252);
      }
    });
  }
  lamp(b,0,-2.619,0,3.441,k?milk:moon,3.779,true);
}

export function minuteNeedle(b:Press,k:number) {
  const tint=k?tomato:azure;
  b.coat(black,Skin.Rubber).box(0,.54,0,.066,2.373,.044,.007);
  b.light(tint,3.711).box(0,.528,.028,.047,2.387,.034,.012);
  b.local(0,-.479,.029,0,()=>{
    b.coat(copper).drum(0,0,0,.134,.088,18,.011);
    b.light(tint,3.417).ring(0,.046,0,.043,.113,.024,18);
  },quarter);
  b.local(0,0,.036,0,()=>{
    b.coat(zinc).drum(0,0,0,.082,.092,14,.014);
    b.light(tint,3.844).drum(0,.052,0,.043,.021,14,.008);
  },quarter);
}

export function timepiece(w:District,q:Section,x:number,y:number,s:number,k:number) {
  const a=setPiece(w,q,locate(q,x,y,s),'platformClock',k,iron,[0,-.041,0,5.213,5.289,2.014]);
  for(const side of pair) {
    part(w,a,[side*1.782,3.879,0,.493,2.409,.491],'pipe').shape='drum';
    const hand=setPiece(w,q,locate(q,x,y+.018,s-side*.947,side>0?0:pi),'minuteNeedle',
      k,iron,[0,0,0,.143,.143,.143],'pipe');
    hand.axial=-turn/60;
    w.spill(q,x,y-1.69,s-side*1.779,k?tomato:azure,104,13.648);
  }
}
