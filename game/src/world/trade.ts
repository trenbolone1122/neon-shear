/**
 * The pedestrian trades. These fixtures can be lifted off the street;
 * the shop shell, support under a counter and the load rail above a
 * lantern cannot. Coordinate +Z is the customer side of each object.
 * Every normal and ruined pair shares its exact foot and orientation.
 */
import {Rng} from 'kiln-engine/core';
import {Press,Skin,type Point} from './fabricator';
import {Print} from '../lighting/letterpress';
import {black,bolt,bolts,coal,copper,display,enamel,iron,mustard,oxide,pair,pi,
  plaster,quarter,rust,seam,steel,turn,wax,zinc} from './hardware';
import {glassWord} from './signs';
import {fragments,leads} from './salvage';

function base(b:Press,w:number,d:number,tint:number) {
  b.coat(iron,Skin.Rust).box(0,.093,0,w,.114,d,.036);
  b.coat(tint,Skin.Panel).box(0,.163,0,w*.89,.071,d*.916,.019);
  for(const s of pair)for(const a of pair) {
    const x=w*.393*s,z=d*.358*a;
    b.coat(coal,Skin.Rubber).drum(x,.039,z,.054,.078,14,.017);
    bolt(b,x,.201,z,.022,true);
  }
}

/** A folding milk tea / noodle sign. Vertical glass is raised on wire
 * stand-offs and reads from the reverse as well as the front. */
function neonStand(b:Press,k:number,dead=false) {
  const tone=k?0xff612d:0xff68ad;
  base(b,.896,.712,k?oxide:enamel);
  for(const side of pair) {
    const x=side*.318;
    b.coat(steel,Skin.Rust).box(x,.22,0,.13,.141,.322,.017);
    b.coat(coal).box(x,.282,0,.109,.093,.146,.018);
    if(dead)continue;
    for(const a of pair) {
      b.coat(steel).link([x,.201,.208*a],[x,.698,.018*a],.053,.053,0,.008);
      bolt(b,x,.227,.157*a,.024);
    }
  }
  if(dead) {
    leads(b,0,.179,0,5,158+k);
    fragments(b,k,tone,.703,.801);
    return;
  }
  b.coat(iron,Skin.Rust).box(0,1.093,0,.806,1.571,.186,.083);
  b.coat(coal).box(0,1.113,0,.721,1.481,.221,.047);
  for(const s of pair) {
    b.local(0,0,0,s<0?pi:0,()=>{
      b.coat(0x1f242b,Skin.Glass).box(0,1.119,.106,.659,1.42,.073,.034);
      glassWord(b,k?68:39,0,1.212,.213,.497,tone,4.561);
      b.coat(plaster,Skin.Decal,.298,k?Print.Noodle:Print.Market).panel(0,.564,.147,.503,.179);
      b.light(tone,2.59).conduit([[-.321,.561,.164],[-.321,.417,.164],
        [.321,.417,.164],[.321,.561,.164]],.013,.049,11,5);
      bolts(b,0,1.08,.158,.32,.562,.015);
    });
    b.coat(zinc).box(s*.382,1.137,0,.037,1.266,.207,.013);
    b.light(tone,3.011).box(s*.401,1.266,.014,.014,.847,.037,.006);
  }
  b.coat(steel).conduit([[-.121,1.855,0],[-.121,1.984,0],[.121,1.984,0],[.121,1.855,0]],.014,.038,9,5);
  b.coat(coal,Skin.Rubber).cable([.301,.451,.088],[.372,.169,.073],.068,.017,9,6);
}

/** Roadside garden light. Six bronze fins, enamelled drip cap and
 * sliding stippled lenses. The column survives loss of the head. */
function gardenLantern(b:Press,k:number,dead=false) {
  const tint=k?0xffac6d:0xff698c;
  const n=b.lod?16:42;
  b.coat(iron,Skin.Rust).lathe(0,0,0,[[0,0],[.289,0],[.314,.036],[.316,.114],
    [.257,.137],[.231,.218],[.173,.261],[.147,.347],[.124,.808],[.196,.855],
    [.198,.896],[.233,.949],[0,.954]],n);
  for(const y of [.097,.21,.333,.78,.882]) {
    const r=y<.1?.324:y<.223?.247:y>.8?.209:.155;
    b.coat(copper,Skin.Rust).ring(0,y,0,r-.031,r,.026,n);
  }
  if(dead) {
    b.coat(black).drum(0,.964,0,.133,.031,19);
    leads(b,0,.976,0,5,k);
    fragments(b,7+k,0xdfe0bc,.519,.567);
    return;
  }
  b.coat(oxide,Skin.Panel).drum(0,.956,0,.372,.088,6,.027);
  b.light(tint,2.237).drum(0,1.233,0,.287,.521,b.lod?12:28,.012);
  for(let i=0;i<6;i++) {
    const a=turn*i/6;
    b.local(0,0,0,a,()=>{
      b.coat(iron).box(0,1.235,.322,.046,.532,.053,.009);
      b.coat(copper).box(0,1.267,.352,.011,.397,.017,.004);
      b.coat(wax,Skin.Ceramic,.133).box(0,1.046,.327,.083,.084,.078,.014);
      if(!b.lod) bolt(b,0,1.047,.369,.013);
    });
  }
  for(let j=0;j<4;j++)b.coat(seam).ring(0,1.072+j*.105,0,.27,.313,.014,14);
  b.coat(iron,Skin.Rust).lathe(0,1.486,0,[[0,-.027],[.339,-.022],[.436,.018],
    [.446,.064],[.389,.061],[.257,.113],[.114,.199],[.091,.292],[0,.311]],12);
  b.coat(copper).ring(0,1.524,0,.419,.45,.016,12);
  b.coat(copper).drum(0,1.807,0,.043,.093,12,.014);
}

function counterGlass(b:Press,k:number,dead=false) {
  const tint=k?0xfbb480:0x82b1b6;
  b.coat(steel).box(0,.022,0,1.529,.044,.092,.009);
  for(const side of pair) {
    b.coat(iron).box(side*.698,.044,0,.113,.086,.112,.016);
    bolt(b,side*.686,.039,.057,.014);
    if(dead) continue;
    b.coat(iron).box(side*.721,.326,0,.033,.617,.061,.009);
    b.coat(zinc).box(side*.715,.336,.03,.021,.491,.012,.006);
  }
  if(dead) {
    for(let j=0;j<19;j++) {
      const x=(j-9)*.074,y=.061+.036*Math.sin(j*41.1);
      b.local(x,.028,0,0,()=>{
        b.coat(0x73b7c1,Skin.Glass).billet([[-.041,0],[.039,0],[.037,y],[.016,y*1.34],[-.029,y*.67]],0,.016,.002);
      });
    }
    fragments(b,11+k,tint,.663,.139,-.201,true,21);
    return;
  }
  b.glaze(0,.324,.007,1.42,.578);
  b.coat(steel).box(0,.64,0,1.521,.051,.091,.01);
  b.coat(black,Skin.Rubber).box(0,.618,.005,1.421,.023,.06,.008);
  b.coat(tint,Skin.Decal,.073,Print.Serial).panel(.477,.182,.021,.283,.112);
  for(let j=0;j<11;j++)b.coat(wax,Skin.Mark,.119).box((j-5)*.126,.529,.018,.079,.006,.003);
}

/** Metal tray of twelve returnable mineral-water bottles. Each bottle
 * is revolved all the way to its crown, not a cube with a label. */
function bottleRack(b:Press,k:number,dead=false) {
  const tint=k?0x205257:0x515b32;
  b.coat(iron,Skin.Rust).box(0,.026,0,.971,.052,.669,.021);
  if(dead) {
    fragments(b,78+k,tint,.784,.719,.142,true,43,.041);
    for(let i=0;i<3;i++)b.coat(tint,Skin.Glass).ring(-.324+.291*i,.066,.196*(i-1),.077,.091,.037,16);
    return;
  }
  for(const s of pair) {
    for(const a of pair)b.coat(steel).box(.457*s,.157,.299*a,.051,.309,.053,.008);
    b.coat(oxide,Skin.Panel).box(0,.161,s*.312,.961,.167,.037,.007);
    b.coat(steel).box(0,.244,s*.316,.965,.036,.044,.007);
    b.coat(enamel,Skin.Panel).box(.462*s,.163,0,.036,.187,.622,.008);
    b.coat(zinc).conduit([[s*.476,.243,-.161],[s*.476,.336,-.161],[s*.476,.336,.161],[s*.476,.243,.161]],.017,.041,8,5);
  }
  b.coat(wax,Skin.Decal,.087,Print.Shipment).panel(0,.157,.335,.622,.167);
  for(let j=0;j<3;j++)for(let i=0;i<4;i++) {
    const x=(i-1.5)*.213,z=(j-1)*.192;
    const h=(i*7+j*3)%5*.009;
    b.coat(i%3?tint:0x643823,Skin.Glass,.079).lathe(x,.058,z,[
      [0,0],[.076,0],[.083,.019],[.086,.233],[.079,.29],[.059,.318],
      [.033,.351],[.032,.427+h],[.039,.438+h],[0,.44+h]],b.lod?8:21);
    b.coat((i+j)%2?copper:zinc).drum(x,.497+h,z,.041,.021,14,.004);
    b.coat((i+j)%3?wax:mustard,Skin.Panel).ring(x,.242,z,.079,.089,.097,14);
    if(!b.lod)b.coat(black,Skin.Decal,.076,Print.Triad).panel(x,.242,z+.091,.08,.076);
  }
}

/** Produce tray with folded canvas liners, printed end panels and
 * imperfect stacked pears. The seam and little stem catch a separate
 * highlight as you run past. */
function grocer(b:Press,k:number,dead=false) {
  const rng=new Rng(372+k),colors=k?[0x90b455,0xd8c569,0x7d9638]:[0xf99235,0xdea435,0xdf5e31];
  if(dead) {
    fragments(b,k,oxide,.817,.751,0,false,23,.008);
    for(let j=0;j<22;j++) {
      const x=rng.range(-.695,.72),z=rng.range(-.668,.617);
      b.coat(rng.pick(colors),Skin.Ceramic).drum(x,.038,z,.054,.052,10,.021);
      b.coat(wax,Skin.Ceramic).drum(x,.062,z,.045,.009,9);
    }
    return;
  }
  b.coat(oxide,Skin.Rust).box(0,.046,0,1.162,.093,.794,.017);
  for(const s of pair) {
    for(const a of pair)b.coat(steel).box(.553*s,.184,a*.362,.047,.364,.048,.011);
    b.coat(copper,Skin.Panel).box(0,.17,.376*s,1.128,.198,.036,.009);
    b.coat(oxide,Skin.Panel).box(.556*s,.168,0,.042,.217,.742,.009);
    b.coat(iron).box(0,.262,.38*s,1.151,.043,.043,.011);
    b.coat(iron).box(s*.559,.26,0,.048,.048,.792,.011);
  }
  b.coat(0xdfceaa,Skin.Decal,.076,Print.Barcode).panel(.219,.162,.399,.468,.152);
  b.coat(0xc48c46,Skin.Carbon).cloth(16,10,(i,j)=>{
    const u=i/16,v=j/10;
    return [(u-.5)*1.071,.089+.197*Math.pow(Math.max(Math.abs(2*u-1),Math.abs(2*v-1)),5)+.017*Math.sin(u*23+v*21),
      (v-.5)*.723];
  },1.072,.723,true);
  for(let j=0;j<4;j++)for(let i=0;i<6;i++) {
    const x=.168*(i-2.5)+rng.range(-.016,.016),z=.168*(j-1.5)+rng.range(-.012,.012);
    const y=.169+rng.range(0,.073);
    b.coat(rng.pick(colors),Skin.Ceramic,.017).lathe(x,y,z,[
      [0,-.079],[.048,-.068],[.079,-.032],[.083,.014],[.061,.071],[.029,.088],[0,.083]],b.lod?8:13);
    if(!b.lod)b.coat(oxide).link([x,y+.071,z],[x-.013,y+.113,z+.009],.008,.004,5);
  }
}

/** Recessed emergency work light under the lip of a food cart. The
 * metal mounting plate is exactly .812 m above the local origin. */
function dropLamp(b:Press,k:number,dead=false) {
  const n=b.lod?16:28;
  b.coat(iron).drum(0,.797,0,.092,.036,18,.006);
  b.coat(coal,Skin.Rubber).drum(0,.526,0,.019,.546,10);
  b.coat(iron).drum(0,.288,0,.065,.083,18,.011);
  if(dead) {leads(b,0,.266,0,4,k,-1);return;}
  b.coat(iron,Skin.Rust).lathe(0,0,0,[[0,.317],[.056,.317],[.087,.262],[.12,.238],
    [.219,.211],[.228,.179],[.219,.16],[.212,.18],[.161,.184],[.093,.201],[0,.201]],n);
  b.light(k?0xff9456:0xbaf6ff,3.032).lathe(0,.006,0,[[0,-.191],[.061,-.167],[.084,-.096],
    [.091,.139],[.067,.211],[0,.211]],n);
  for(const y of [-.149,.042,.179]) b.coat(oxide).ring(0,y,0,.112,.128,.02,n);
  for(let j=0;j<8;j++) {
    const a=turn*j/8;
    b.local(0,0,0,a,()=>b.coat(steel).conduit([[0,.21,.121],[0,-.163,.121],
      [0,-.208,.076],[0,-.208,0]],.009,.031,8,3));
  }
}

/** A ceramic street pot with individual long leaves and anemones.
 * Petal orientations follow the tip of each curved, wired stem. */
function flowerPot(b:Press,k:number,dead=false) {
  const body=k?0x6a4841:0x315365,n=b.lod?18:37;
  if(dead) {
    fragments(b,237+k,body,.553,.566,0,false,24);
    b.coat(oxide,Skin.Rust).drum(0,.031,0,.236,.051,17,.015);
    for(let i=0;i<6;i++)b.coat(i%2?0x465a34:0xc3747f).link([0,.042,0],[.47*Math.cos(i),.031,.48*Math.sin(i)],.016,.042);
    return;
  }
  b.coat(body,Skin.Ceramic).lathe(0,0,0,[[0,0],[.219,0],[.228,.025],[.263,.097],
    [.295,.367],[.318,.391],[.323,.453],[.316,.477],[.273,.475],[.259,.354],[0,.301]],n);
  b.coat(copper).ring(0,.398,0,.29,.326,.021,n);
  b.coat(oxide,Skin.Rust).drum(0,.441,0,.269,.027,23,.01);
  for(let i=0;i<18;i++) {
    const a=2.39996*i,r=.133+.143*Math.sin(i*.617),h=.589+.42*(i%7)/7;
    const x=Math.cos(a)*r,z=Math.sin(a)*r;
    const p:Point=[x,h,z];
    b.coat(0x354622,Skin.Carbon).link([x*.52,.439,z*.52],p,.008,.005,5);
    b.local(x*.691,.548,z*.689,a,()=>{
      b.coat(i%3?0x426145:0x819565,Skin.Carbon).quad([0,0,0],[.147,.061,-.042],
        [.288,.029,0],[.116,.083,.037]);
      b.quad([0,0,0],[.116,.083,.037],[.288,.029,0],[.147,.061,-.042]);
    });
    if(i%3===0)continue;
    b.local(x,h,z,a,()=>{
      b.coat(0xd9b246,Skin.Ceramic).drum(0,.002,0,.021,.024,8,.005);
      for(let j=0;j<6;j++)b.local(0,0,0,j*pi/3,()=>{
        b.coat(i%3===1?0xff7c98:0xfce2cf,Skin.Petal,.147,k);
        b.quad([0,.002,0],[.043,.014,-.03],[.069,.029,0],[.041,.018,.028]);
        b.quad([0,.002,0],[.041,.018,.028],[.069,.029,0],[.043,.014,-.03]);
      });
    },.61*Math.cos(i*.914),.467*Math.sin(a));
  }
}

export const trade:Record<string,(b:Press,k:number)=>void>={};
for(const [name,make] of Object.entries({neonStand,gardenLantern,counterGlass,bottleRack,grocer,dropLamp,flowerPot})) {
  trade[name]=make;
  trade[name+'-broken']=(b,k)=>make(b,k,true);
}
