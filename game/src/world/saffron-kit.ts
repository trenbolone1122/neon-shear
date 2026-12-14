/**
 * Saffron Arcade. The glazed tiles, ash-grey porcelain shoes, bent
 * aluminium cowls and black-violet pan enamel are shared by the old
 * pedestrian concourse and the newer food hall above the floodlocks.
 * Every assembly has a reference origin at its fastener or its floor.
 */
import { type District,type Frame,type Section,at } from './blueprint';
import { Press,Skin,type Point } from './fabricator';
import { Print } from '../lighting/letterpress';
import { black,bolt,bolts,coal,copper,display,enamel,fan,gantry,grate,hatch,hot,iron,lamp,
  mustard,oxide,pair,plaster,quarter,railRun,riser,rust,seam,sodium,steel,turn,wax,zinc } from './hardware';
import { locate,part,persistentPart,relative,setPiece } from './landing';
import { glassWord,lightbox,transformer } from './signs';
import { layConduit } from './suspension';

const pink=0xff265e,ice=0xa4eaff,coral=0xff5433,plum=0x66415e,carbon=0x1b1927;
const enamelWhite=0xb3b0a8,night=0x302838,cloud=0xd4deff;
const cove=[cloud,0xffbd82,0xaafff8,0xff6e47,0x8da5ff,0xff89b5];

/**
 * 1.80 x 1.34 m compression column. White practicals are bolted inside
 * the protective steel channel, paired with two suspended downleads.
 * Arrow paint at the channel's edge points to the gap between supports.
 */
export function enamelPier(b:Press,k:number) {
  const side=k%2?1:-1,tint=k>1?0x737476:0x979395,trim=k>1?plum:oxide;
  b.coat(steel,Skin.Rust).box(0,3.155,0,1.644,6.31,.984,.114);
  for (const sign of pair) {
    b.coat(tint,Skin.Ceramic).box(sign*.708,3.126,-.048,.384,6.246,1.108,.076);
    b.coat(coal).box(sign*.816,.399,-.028,.18,.799,1.102,.036);
    b.coat(iron).box(sign*.847,5.379,-.053,.124,.982,1.194,.031);
    b.coat(mustard,Skin.Mark).box(sign*.857,1.316,.071,.108,.096,.863,.017);
    for (let j=0;j<6;j++) {
      const y=.627+j*.979;
      b.coat(tint,Skin.Pavement,0,j*3,.878+.013*j).box(sign*.529,y,.422,.709,.967,.451,.043);
      b.coat(steel,Skin.Rust).box(sign*.764,y,-.547,.242,.963,.187,.017);
      if (!b.lod) {
        bolt(b,sign*.839,y-.404,.648,.027);
        bolt(b,sign*.839,y+.404,.648,.027);
        b.coat(rust,Skin.Streak).panel(sign*.433,y,.649,.566,.951);
      }
    }
  }
  b.coat(iron,Skin.Rubber).box(0,3.148,.497,.545,6.221,.255,.036);
  b.coat(black,Skin.Slats).box(0,3.171,.619,.429,6.203,.086,.013);
  b.coat(trim,Skin.Panel).box(0,4.592,.677,.351,2.853,.049,.014);
  b.coat(steel,Skin.Serrated).box(0,1.932,.688,.163,2.433,.052,.016);
  b.coat(mustard,Skin.Mark).box(0,3.399,.713,.113,.027,.023,.008);
  for (const s of pair) {
    b.coat(iron,Skin.Rust).box(s*.284,3.118,.655,.077,6.232,.142,.014);
    const x=s*.281;
    b.coat(steel).link([x,1.139,.768],[x,2.773,.768],.124,.124,17);
    for (const y of [1.273,2.651]) {
      b.coat(coal).box(x,y,.728,.224,.198,.246,.023);
      b.coat(trim,Skin.Rust).box(x,y,.854,.218,.094,.043,.014);
      bolt(b,x+.073,y,.877,.017);bolt(b,x-.073,y,.877,.017);
    }
    b.light(k>1?0xb9e4ff:0xffecd6,6.504).link([x,1.375,.824],[x,2.549,.824],.087,.087,18,.017);
    if (!b.lod) {
      for (let j=0;j<9;j++)
        b.coat(iron).box(x,1.396+.141*j,.842,.124,.009,.09,.002);
      b.coat(copper).conduit([[x,2.753,.821],[x,2.852,.819],[s*.119,3.019,.748],
        [s*.119,5.881,.748],[s*.391,6.098,.684]],.022,.061,9,4);
    }
  }
  for (const y of [.192,.67,3.097,5.704,6.111]) {
    const w=y<1?1.818:1.787;
    b.coat(y<1?iron:trim,Skin.Rust).box(0,y,0,w,y<1?.289:.108,1.385,.031);
    b.coat(y<1?trim:steel).box(0,y+.059,0,w+.025,.042,1.449,.009);
    for(const j of pair) bolt(b,.742*j,y,.696,.029);
  }
  b.coat(steel,Skin.Panel).box(0,5.981,.571,1.68,.521,.361,.024);
  b.coat(seam,Skin.Slats).box(0,5.981,.741,1.011,.328,.084,.011);
  b.coat(wax,Skin.Decal,.077,Print.Grid).panel(.666,5.979,.756,.252,.258);
  b.coat(wax,Skin.Decal,.037,Print.Barcode).panel(side*.556,1.017,.652,.489,.142);
  for (let j=0;j<3;j++) {
    const x=-side*.599,y=2.104+j*.536;
    for(const sign of pair)
      b.coat(mustard,Skin.Mark,.41).link([x+side*.113,y+sign*.162,.657],[x-side*.096,y,.657],.069,.022);
  }
}

export function pierPair(w:District,q:Section,s:number,offset:number,tone=0,y=0) {
  for (const j of pair) {
    const x=offset*j;
    const p=setPiece(w,q,locate(q,x,y,s),'enamelPier',tone*2+(j>0?1:0),enamelWhite,
      [0,3.153,-.014,1.808,6.307,1.341]);
    part(w,p,[0,1.983,.777,.818,1.691,.226]);
    w.light(q,x-j*.423,y+1.945,s-1.433,tone?0xbdd5ff:0xffefe3,29.7,6.838);
  }
}

/** Glazed front unit with a recessed workshop window below the menu rail.
 * A full-depth cast counter, glass return, rollers, cloth valance, kettle,
 * porcelain bowls and paired lightboxes silhouette separately up close. */
const kitchenWords=[0,34,69,74,14,41];
const menuWords=[28,62,91,93,27,63];
const roomColors=[0xe25252,0x22918e,0x704d8a,0x9c4538,0xb69b4d,0x3a6a6b];
export function galley(b:Press,k:number) {
  const lit=cove[k],paint=roomColors[k];
  b.coat(carbon,Skin.Panel).box(0,2.041,-.368,5.978,4.081,.507,.059);
  b.coat(steel,Skin.Slats).box(0,3.047,-.066,5.85,1.605,.203,.019);
  b.coat(iron,Skin.Rust).box(0,.144,-.051,5.994,.288,.788,.043);
  b.coat(enamel,Skin.Ceramic).box(0,.709,-.112,5.911,.837,.709,.023);
  for(let n=-3;n<4;n++) {
    b.coat(k%2?paint:oxide,Skin.Panel,0,n+3,.931).box(n*.794,.674,.241,.773,.817,.176,.039);
    b.coat(iron,Skin.Rust).box(n*.794,.694,.33,.558,.328,.026,.009);
    b.coat(black,Skin.Slats).panel(n*.794,.688,.345,.512,.278,false);
  }
  b.coat(0xbcb1aa,Skin.Ceramic).box(.022,1.141,.442,5.563,.174,1.089,.039);
  b.coat(paint,Skin.Rust).box(.042,1.139,.981,5.55,.099,.094,.014);
  b.light(lit,1.184).box(.034,1.089,.961,5.419,.029,.029,.007);
  b.coat(steel,Skin.Slats).box(-.193,1.857,-.052,5.113,1.447,.184,.016);
  for (let n=0;n<3;n++) {
    const x=(n-1)*1.68-.071;
    b.coat(black,Skin.Glass).box(x,1.889,.047,1.613,1.316,.121,.028);
    b.coat(lit,Skin.Room,.725,k*3+n).panel(x,1.887,.114,1.515,1.214);
    b.coat(steel).box(x,1.447,.148,1.593,.017,.163,.005);
    if(b.lod) continue;
    for(let p=-2;p<=2;p++) {
      b.coat((p+n)%2?iron:paint,Skin.Ceramic).drum(x+p*.286,1.567,.153,.083,.204,13,.021);
      b.coat(wax,Skin.Ceramic).drum(x+p*.286,1.676,.153,.088,.018,13,.004);
    }
  }
  for(const s of pair) {
    b.coat(steel,Skin.Rust).box(s*2.749,2.088,.112,.449,4.167,.765,.051);
    b.coat(iron,Skin.Slats).box(s*2.741,1.999,.497,.366,3.561,.134,.013);
    b.light(lit,2.362).box(s*2.731,2.039,.576,.039,2.913,.049,.016);
    b.coat(coal,Skin.Rubber).box(s*2.742,.269,.439,.494,.533,.359,.031);
    hatch(b,s*2.759,1.164,.59,.405,.649,enamel,Print.Serial);
    for(const y of [.213,1.751,3.436]) bolts(b,s*2.744,y,.581,.121,.094,.019);
  }
  b.coat(paint,Skin.Panel).box(0,2.725,.408,5.519,.359,1.424,.038);
  b.coat(seam,Skin.Rubber).box(0,2.711,1.127,5.492,.171,.107,.024);
  b.coat(enamel).box(0,3.445,.152,5.524,1.033,.654,.024);
  lightbox(b,kitchenWords[k],-.649,3.491,.463,3.738,1.007,lit,3.607,k%2===1);
  lightbox(b,menuWords[k],1.937,3.508,.462,1.271,.682,0xffcc76,2.769);
  lamp(b,-1.113,2.485,.962,2.212,k%2?ice:0xffdcac,2.976,true);
  lamp(b,1.192,2.485,.962,2.127,k%2?ice:0xffdcac,2.249,true);
  if(k!==3&&k!==4) for(let j=0;j<6;j++) {
    const x=(j-2.5)*.769;
    b.local(x,2.499,.821,0,()=>{
      b.coat(j%2?paint:plum,Skin.Carbon).box(0,-.217,0,.746,.449,.038,.012);
      b.coat(wax,Skin.Mark).box(0,-.398,.021,.728,.021,.009,.003);
      b.coat(wax,Skin.Decal,.197,j%2?Print.Rook:Print.Triad).panel(0,-.223,.023,.531,.227);
    },.058*Math.sin(j*2.1+k),.017*Math.sin(j*3.8+k));
  }
  b.coat(oxide,Skin.Rust).box(2.143,1.389,.539,.435,.331,.471,.064);
  b.coat(steel).box(2.135,1.554,.549,.479,.071,.492,.023);
  b.coat(0x9eeaff,Skin.Glass).panel(2.12,1.436,.781,.352,.121);
  if (!b.lod) {
    for(let i=0;i<5;i++) {
      const x=-1.921+i*.612,z=.503+.124*Math.sin(i+k),count=1+(i+k)%3;
      for (let j=0;j<count;j++) b.coat(j%2?0x586573:wax,Skin.Ceramic)
        .lathe(x,1.227+.053*j,z,[[0,0],[.077,0],[.079,.021],[.118,.048],[.149,.127],
          [.15,.14],[.137,.139],[.124,.103],[.081,.041],[.063,.022],[0,.022]],21);
    }
    b.coat(enamelWhite,Skin.Ceramic).lathe(1.325,1.221,.541,[[0,.005],[.148,.005],[.19,.055],
      [.211,.197],[.183,.303],[.149,.323],[.126,.337],[.132,.37],[0,.37]],28);
    b.coat(iron).drum(1.325,1.621,.541,.062,.052,16,.014);
    b.coat(zinc).conduit([[1.168,1.397,.547],[1.015,1.589,.534],[.948,1.611,.541]],.053,.061,13,5);
    b.coat(copper).conduit([[1.151,1.537,.541],[1.122,1.823,.539],[1.532,1.836,.54],[1.525,1.516,.541]],.029,.092,11,4);
    b.coat(wax,Skin.Decal,.049,Print.Catalogue).panel(.012,.709,.347,.667,.303);
    b.coat(black,Skin.Rubber).cable([-2.492,3.997,.314],[.061,3.993,.311],.196,.023,19,11);
  }
}

export function kitchen(w:District,q:Section,x:number,s:number,side:number,k:number,base=0) {
  const site=locate(q,x,base,s,-side*quarter);
  const p=setPiece(w,q,site,'galley',k,roomColors[k],[0,2.05,-.277,5.986,4.098,.689]);
  part(w,p,[0,.517,.184,5.971,1.034,.363]);
  part(w,p,[0,1.134,.548,5.584,.182,.936]);
  part(w,p,[0,2.686,.593,5.501,.458,1.148]);
  part(w,p,[0,3.4,.381,5.628,1.113,.722],'sign');
  for (const j of pair) part(w,p,[j*2.749,2.061,.309,.462,4.114,.562]);
  w.light(q,x-side*1.261,base+2.257,s,cove[k],32,7.86);
  return p;
}

/**
 * Nine-panel fabric lantern. The subtle bulge in the membrane is
 * revolved on each wire rib. Ceramic socket and an actual brass tassel
 * at the end; emissive body has no depth-sorting alpha faces.
 */
export function paperLight(b:Press,k:number) {
  const c=[0xff7636,0xff1754,0x7debff,0xffcb59][k];
  const r=.379;
  const shape:[number,number][]=[];
  for(let j=0;j<=24;j++) {
    const t=j/24,y=(t-.5)*1.031;
    const radius=r*(.627+.373*Math.sin(Math.PI*t)**.614)+.009*(j%2);
    shape.push([radius,y]);
    if(!(j%2)) b.coat(j===0||j===24?coal:oxide).ring(0,y,0,radius-.008,radius+.006,j%24===0?.089:.014,b.lod?16:36);
  }
  b.coat(c,Skin.Carbon,1.633,k,.935).lathe(0,0,0,shape,b.lod?16:36);
  for (const sign of pair) {
    b.coat(iron,Skin.Rust).drum(0,sign*.562,0,.251,.098,28,.021);
    b.coat(steel).drum(0,sign*.627,0,.119,.048,24,.009);
    b.light(c,3.419).ring(0,sign*.603,0,.178,.218,.031,32);
  }
  b.coat(iron).drum(0,1.113,0,.028,1.04,11);
  b.coat(zinc).drum(0,1.613,0,.069,.122,12,.014);
  if(!b.lod) {
    for(let j=0;j<6;j++) {
      const a=j*turn/6;
      b.local(0,0,0,a,()=>{
        const points:Point[]=shape.filter((_,i)=>i%2===0).map(([rr,y])=>[0,y,rr+.006]);
        b.coat(oxide,Skin.Carbon).tube(points,.006,6);
      });
    }
    for(let j=0;j<9;j++) {
      const a=j*turn/9;
      b.coat(j%2?oxide:copper,Skin.Carbon).link([.025*Math.cos(a),-.661,.025*Math.sin(a)],
        [.071*Math.cos(a),-.938+.023*Math.sin(5.1*j),.082*Math.sin(a)],.026,.016,6);
    }
  }
}

/** Hanging row, terminal shackle depth 1.61 m below its load rail. */
export function row(w:District,q:Section,x:number,y:number,s:number,n:number,angle:number,phase:number,pitch=1.682) {
  const origin=locate(q,x,y,s,angle);
  const half=(n-1)*pitch*.5;
  for(let j=0;j<n;j++) {
    const u=-half+pitch*j,k=(j+phase)%4;
    const p=setPiece(w,q,relative(origin,u,0,0),'paperLight',k,pink,[0,0,0,.798,1.316,.798],'breakable','neon',true);
    persistentPart(w,p,[0,1.119,0,.059,1.113,.059],'pipe');
    if(j%3===1) w.lamps.push({section:q.id,position:at(origin,u,-.389,0),strength:18.7,range:5.908,tint:k===2?ice:coral,ownerId:p.ownerId});
  }
  layConduit(w,q,[at(origin,-half-1.189,1.612,0),at(origin,half+1.189,1.612,0)],.078,iron,6);
}

/**
 * Backlit rooftop condensate cooler with alternating flutes. The rear
 * return and catwalk throw a regular silhouette against the exhaust fog.
 */
export function condenserStack(b:Press,k:number) {
  const glow=k?0xff7b44:0x4cecff;
  const cuts=b.lod?28:64;
  b.coat(iron,Skin.Rust).box(0,.178,0,3.826,.358,3.826,.057);
  b.coat(steel).lathe(0,0,0,[[0,.268],[1.81,.268],[1.81,.534],[1.501,.735],
    [1.491,1.146],[1.538,1.214],[1.534,1.312],[1.302,1.721],[1.263,7.111],[1.464,7.233],
    [1.472,7.676],[1.331,7.791],[1.311,8.053],[.962,8.172],[.761,8.172],[.741,7.373],[0,7.373]],cuts);
  b.coat(glow,Skin.Glass,1.17,k).drum(0,4.421,0,1.341,5.653,cuts,.071);
  for(let j=0;j<6;j++) {
    const y=1.699+j*1.065;
    b.light(glow,j===1||j===4?4.591:2.893).ring(0,y,0,1.293,1.38,.051,cuts);
    b.coat(steel,Skin.Rust).ring(0,y-.133,0,1.314,1.435,.172,cuts);
    if(!b.lod) b.coat(iron).ring(0,y-.044,0,1.333,1.387,.032,cuts);
  }
  for(let j=0;j<12;j++) {
    b.local(0,0,0,j*turn/12,()=>{
      b.coat(iron).box(0,4.338,1.381,j%3===1?.176:.059,5.992,.137,.012);
      if(j%3!==1) return;
      b.coat(oxide,Skin.Rust).link([0,.427,1.577],[0,7.343,1.569],.192,.192,16);
      b.coat(steel).conduit([[0,7.182,1.57],[0,7.534,1.578],[0,7.674,1.011]],.096,.193,16,5);
      b.coat(steel).box(0,6.911,1.419,.349,.441,.428,.034);
      b.coat(wax,Skin.Decal,.072,Print.Grid).panel(0,6.903,1.639,.281,.288);
      if(!b.lod) for(let i=0;i<7;i++) {
        b.coat(zinc).drum(0,1+i*.868,1.577,.135,.079,18,.017);
        b.coat(black).drum(0,1.051+i*.868,1.577,.116,.039,18,.008);
      }
    });
  }
  b.coat(iron,Skin.Serrated).ring(0,7.932,0,1.261,1.536,.189,cuts);
  b.coat(enamel).ring(0,8.147,0,.746,1.071,.133,cuts);
  b.light(hot,3.611).drum(.813,8.367,.04,.067,.254,16,.026);
}
export function coolers(w:District,q:Section,x:number,y:number,s:number,k=0,n=2,angle=0) {
  const base=locate(q,x,y,s,angle);
  for(let j=0;j<n;j++) {
    const p=setPiece(w,q,relative(base,(j-(n-1)*.5)*3.902,0,0),'condenserStack',k,steel,[0,.181,0,3.833,.366,3.833]);
    part(w,p,[0,4.218,0,3.181,7.993,3.181],'pipe').shape='drum';
    w.emitter(q,'steam',x+(j-(n-1)*.5)*3.902*Math.cos(angle),y+8.055,
      s+(j-(n-1)*.5)*3.902*Math.sin(angle),k?0xffb87f:ice,1.982);
  }
  w.light(q,x,y+3.623,s-2.134,k?0xff8156:0x36edff,91,15.2);
}

/** Cantilevered hot-pink market marquee. Curved bumper trim and return
 * feeds are separated from the actual bent lettering on both faces. */
export function arcadeMarquee(b:Press,k:number) {
  const c=k?0xf83a76:0x51edff,word=k?16:85;
  b.coat(night,Skin.Panel).box(0,0,0,6.766,1.793,.618,.174);
  b.coat(steel,Skin.Rust).box(0,0,.311,6.638,1.697,.136,.046);
  b.coat(black,Skin.Slats).box(0,0,.376,6.497,1.59,.089,.043);
  for(const s of pair) {
    b.coat(s>0?iron:steel).box(0,s*.864,-.014,6.969,.071,.917,.018);
    b.light(c,2.32).box(0,s*.782,.448,6.379,.028,.032,.008);
    b.coat(plum,Skin.Rust).box(s*3.284,0,.331,.223,1.472,.249,.034);
    b.light(c,5.631).box(s*3.267,0,.478,.056,1.266,.063,.021);
    for(let j=0;j<3;j++) {
      const x=s*(2.347+j*.273);
      for(const a of pair) b.light(0xffb277,j===2?4.346:2.734).link([x-s*.193,.024,.508],[x,a*.327,.508],.037,.037,11);
    }
    if (b.lod) continue;
    b.local(s*2.271,.011,-.422,Math.PI,()=>transformer(b,0,0,.014));
    b.coat(coal,Skin.Rubber).cable([s*3.037,.857,.031],[s*2.014,.251,-.414],.927,.043,19,9);
    bolts(b,s*3.284,0,.46,.073,.639,.023);
  }
  glassWord(b,word,0,0,.541,k?1.326:1.183,c,5.477,false);
}
export function marquee(w:District,q:Section,x:number,y:number,s:number,k:number,angle=0) {
  const site=locate(q,x,y,s,angle);
  const sign=setPiece(w,q,site,'arcadeMarquee',k,k?pink:ice,[0,0,.041,6.864,1.813,1.009],'sign','neon');
  for (const side of pair) {
    const p=relative(sign,side*2.721,.11,-.412);
    layConduit(w,q,[at(p,0,.746,0),at(p,0,1.76,.22),at(p,0,1.86,1.171)],.088,steel,2);
  }
  w.light(q,x,y-.863,s-.889,k?pink:ice,84,11.76);
  w.emitter(q,'neonFlicker',x,y,s-.761,k?pink:ice,1.523);
}

/** Six-metre flying return above the galley. It is wide enough to
 * accommodate maintenance traffic behind the safety rail. The cable
 * catenary is below a solid pan, never in the on-foot path. */
export function galleryReturn(b:Press,k:number) {
  const led=k?0xffab63:ice;
  b.coat(iron,Skin.Panel).box(0,1.853,-.296,5.993,3.722,.587,.037);
  for (let j=0;j<4;j++) {
    const x=(j-1.5)*1.488;
    b.coat(j===1?steel:plaster,Skin.Ceramic).box(x,1.925,.066,1.461,3.156,.171,.044);
    b.coat(black,Skin.Glass).box(x,2.038,.142,1.324,1.932,.127,.038);
    b.coat(k?0xffdec1:0xc1e5ff,Skin.Room,.731,k*7+j).panel(x,2.044,.211,1.231,1.822);
    for (const s of pair) {
      b.coat(steel,Skin.Rust).box(x+s*.649,2.097,.211,.089,1.954,.129,.017);
      b.coat(enamel).box(x,2.038+s*.88,.237,1.291,.101,.187,.019);
    }
    b.coat(iron).box(x,2.497,.222,1.311,.049,.083,.009);
  }
  b.coat(iron,Skin.Rust).box(0,.201,.818,5.997,.411,1.936,.067);
  b.coat(steel,Skin.Serrated).box(0,.401,.819,5.987,.092,1.943,.026);
  b.light(led,1.411).box(0,.231,1.792,5.916,.036,.038,.013);
  railRun(b,0,.433,1.674,5.966,k?mustard:steel,1.177);
  for (const s of pair) {
    b.coat(enamel,Skin.Panel).box(s*2.891,1.856,.222,.201,3.742,.729,.033);
    riser(b,s*2.715,.442,.476,3.231,.091,copper,1.342);
    b.coat(steel,Skin.Rust).link([s*2.894,3.12,.347],[s*2.894,3.453,1.331],.151,.176,0,.016);
    if(!b.lod) {
      b.coat(coal,Skin.Rubber).cable([s*2.947,-.061,.438],[s*.441,-.078,.445],.217,.051,16,9);
      b.coat(iron).link([s*2.669,.014,1.672],[s*2.669,-.197,1.394],.114,.104);
    }
  }
  b.coat(iron,Skin.Panel).box(0,3.549,.652,5.995,.317,1.813,.037);
  b.coat(enamel,Skin.Rust).box(0,3.699,.698,5.987,.062,1.879,.015);
  lamp(b,.182,3.341,.958,2.753,k?0xffaf69:0xa5c8ff,2.477,true);
  if (k) {
    b.coat(iron,Skin.Rust).box(-1.218,.879,.609,1.799,.893,.81,.047);
    fan(b,-1.662,.92,1.016,.367);
    fan(b,-.819,.92,1.016,.367);
  } else {
    lightbox(b,61,-1.313,1.497,.561,2.497,.726,0x67ffce,2.37,true);
  }
}
export function flyGallery(w:District,q:Section,x:number,y:number,s:number,side:number,k:number) {
  const p=setPiece(w,q,locate(q,x,y,s,-side*quarter),'galleryReturn',k,iron,[0,1.863,-.178,5.998,3.731,.796]);
  part(w,p,[0,.207,1.024,5.991,.429,1.524]);
  part(w,p,[0,1.022,1.674,5.991,1.184,.114],'rail');
  part(w,p,[0,3.529,.91,5.998,.414,1.326]);
  if(k) part(w,p,[-1.211,.879,.612,1.821,.894,.829]);
}

/**
 * Rings are walked as a real hollow annulus. Individual radial segments
 * of the load-bearing timer collar have independent convex hulls, not a
 * cylinder that would silently block the opening in the middle.
 */
export function kitchenClock(b:Press,k:number) {
  const n=24,r=3.376,c=k?0xf56332:pink;
  b.coat(steel,Skin.Rust).ring(0,.127,0,r-.277,r+.281,.746,b.lod?48:96);
  b.coat(night,Skin.Panel).ring(0,.122,0,r+.122,r+.308,.514,b.lod?48:96);
  for(const sign of pair) {
    b.light(c,3.761).ring(0,sign*.343+.121,0,r+.299,r+.351,.052,b.lod?48:96);
    b.coat(iron,Skin.Serrated).ring(0,sign*.389+.121,0,r-.326,r+.346,.071,b.lod?48:96);
    b.light(k?ice:0xffc694,4.023).ring(0,-.309,0,r+sign*.175-.028,r+sign*.175+.028,.051,b.lod?48:96);
  }
  for(let i=0;i<n;i++) {
    b.local(0,0,0,i*turn/n,()=>{
      b.coat(iron).box(.021,.139,r+.315,.069,.822,.157,.022);
      b.coat(steel,Skin.Rust).box(.021,-.297,r,.156,.149,.722,.024);
      b.coat(copper).box(.012,.472,r,.223,.236,.712,.047);
      if(!(i%3)) {
        b.coat(zinc).box(0,-.433,r,.264,.158,.343,.049);
        b.light(c,4.963).box(.017,-.516,r,.221,.036,.284,.006);
        b.coat(iron).drum(0,.668,r,.111,.321,14,.031);
      }
      if (b.lod) return;
      b.coat(0xbfa69b,Skin.Decal,.104,Print.Grid).panel(.45,.111,r+.297,.386,.331);
      bolt(b,.022,.261,r+.399,.018);bolt(b,.022,.011,r+.399,.018);
    });
  }
  // The inner glass bead forms an uninterrupted reflected oval when
  // seen through the wet floor, even at the far end of the market.
  b.light(0xffbf7b,2.439).ring(0,-.04,0,r-.341,r-.257,.117,96);
}
export function chandelier(w:District,q:Section,y:number,s:number,k:number) {
  const n=24,rad=3.383;
  const site=locate(q,0,y,s);
  const a=setPiece(w,q,site,'kitchenClock',k,pink,[0,.043,rad,.904,1.009,.761]);
  for (let j=0;j<n;j++) {
    const r=turn*j/n,x=rad*Math.sin(r),z=rad*Math.cos(r);
    if(j) w.add(q,'prop',at(site,x,.043,-z),{x:.901,y:1.01,z:.761},'wall','metal',iron,site.yaw+r,0,a.ownerId);
    if (j%6===0) {
      layConduit(w,q,[at(site,x,.439,-z),at(site,x*.86,13.984-y,-z*.86)],.044,steel,3);
      w.light(q,x,y-.672,s-z,k?coral:pink,38,10.78);
    }
  }
}

/** Reusable steel rib hung from the high ceiling. The laminated corner
 * knee is a true sloped box, flanges and bolt patterns attached to it. */
export function roofKnee(b:Press,k:number) {
  const color=k?oxide:enamel;
  b.coat(iron,Skin.Rust).box(0,1.724,0,.921,3.559,1.053,.067);
  b.coat(steel).box(1.927,3.187,0,4.798,.663,1.037,.061);
  b.coat(color,Skin.Panel).link([.021,.626,0],[3.332,3.132,0],.436,.723,0,.073);
  for(const side of pair) {
    b.coat(steel,Skin.Rust).link([.123,.492,side*.429],[3.317,2.976,side*.429],.201,.156,0,.025);
    b.coat(steel,Skin.Rust).link([.056,.995,side*.419],[3.12,3.284,side*.419],.194,.157,0,.025);
    b.local(0,0,side*.574,side<0?Math.PI:0,()=>{
      b.coat(color,Skin.Rust).box(0,1.728,.03,.671,3.496,.178,.034);
      for(const y of [.433,1.518,2.684]) bolts(b,0,y,.129,.236,.253,.047);
    });
    const led=k?0xff591e:0x69deff;
    b.light(led,1.29).link([.234,.771,side*.468],[3.127,2.967,side*.468],.041,.029,8);
  }
  b.coat(iron,Skin.Panel).box(2.642,2.849,.013,1.799,.296,1.124,.035);
  lamp(b,3.513,2.728,.061,1.457,0xfbddac,4.97,true);
  if(b.lod) return;
  for(let i=0;i<5;i++) {
    const x=.579+i*.373;
    b.coat(color,Skin.Rust).box(x,1.918+i*.142,.033,.127,1.919-i*.29,.579,.014);
  }
}

export function canopyRib(w:District,q:Section,s:number,k:number) {
  for (const side of pair) {
    const r=locate(q,side*10.963,10.443,s,side>0?Math.PI:0);
    const p=setPiece(w,q,r,'roofKnee',k,iron,[0,1.727,0,.938,3.566,1.277]);
    part(w,p,[2.02,3.156,0,4.638,.716,1.076]);
    for(let i=0;i<5;i++) part(w,p,[.548+i*.625,.997+i*.477,0,.734,.926,1.008]);
  }
  fitRoofBeam(w,q,s,13.684,k);
}
export function roofBeam(b:Press,k:number) {
  gantry(b,0,0,0,14.256,.581,.617,k?oxide:steel,1.003);
  for (const s of pair) {
    b.coat(enamel,Skin.Rust).box(0,.297,s*.33,14.36,.134,.214,.021);
    b.coat(iron,Skin.Panel).box(0,-.284,s*.33,14.36,.145,.224,.027);
    b.coat(copper,Skin.Rust).link([-6.768,.033,s*.518],[6.768,.033,s*.518],.19,.19,19);
    lamp(b,s*5.473,-.394,-.021,1.843,k?0xffce7e:0xffdbba,3.692,true);
    for(let j=-4;j<=4;j++) {
      const x=j*1.462;
      b.coat(steel).link([x-.059,.033,s*.518],[x+.059,.033,s*.518],.226,.226,19);
      b.coat(iron,Skin.Rust).box(x,.002,s*.447,.072,.716,.159,.013);
    }
  }
}
export function fitRoofBeam(w:District,q:Section,s:number,y:number,k:number) {
  setPiece(w,q,locate(q,0,y,s),'roofBeam',k,iron,[0,-.061,0,14.354,.956,1.246]);
}
