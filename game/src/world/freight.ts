/**
 * Hand-sized to forklift-sized. Each recipe has one stable pivot at the
 * ground under its centre. Cold work, stamped steel, tied cord, rubber
 * seal and cast feet use different layers even in a single instance.
 */
import { Rng } from 'kiln-engine/core';
import { Press,Skin,type Point } from './fabricator';
import { Print } from '../lighting/letterpress';
import { amber,cyan,pink,white } from './blueprint';
import { aqua,black,bolt,bolts,coal,copper,display,enamel,fan,gantry,grate,handwheel,hatch,hot,iron,
  lamp,mustard,oxide,pair,pi,plaster,quarter,railRun,riser,rust,seam,sodium,steel,turn,union,
  wax,wireFence,zinc } from './hardware';
import { glassWord,lightbox,transformer } from './signs';

const colors=[0xb96734,0x3a5d65,0xa7a798,0xa5462c] as const;
const band=[0xf6a52a,0x93c5cc,0xca3836,0xb9a784] as const;
export function cask(b:Press,k:number) {
  const n=44;
  const col=colors[k%4];
  // Bottom lip, recessed barrel, two rolled strengthening beads, screw lid.
  b.coat(col,Skin.Panel).lathe(0,0,0,[
    [0,.018],[.283,.018],[.322,.023],[.343,.037],[.344,.068],[.322,.083],
    [.319,.291],[.336,.305],[.337,.34],[.319,.352],[.319,.629],
    [.338,.642],[.339,.674],[.318,.692],[.318,.868],[.343,.892],
    [.343,.913],[.339,.924],[.32,.934],[.298,.926],[.292,.898],[0,.898],
  ],n);
  for (let i=0;i<4;i++) {
    const y=[.057,.319,.659,.906][i];
    b.coat(i===1?band[k%4]:iron,i===1?Skin.Panel:Skin.Rust).ring(0,y,0,.332,.347,.031,n);
    if (!b.lod) b.coat(zinc).ring(0,y+.018,0,.323,.345,.008,n);
  }
  b.coat(seam,Skin.Rubber).ring(0,.899,0,.243,.26,.022,n);
  b.coat(steel).drum(-.179,.922,.068,.058,.048,24,.008);
  b.coat(iron).drum(-.179,.951,.068,.04,.024,8,.006);
  b.coat(black).drum(.177,.905,-.086,.028,.013,16);
  b.coat(0xdad1b9,Skin.Decal,0,k%2?Print.Barcode:Print.Grid).patch(.023,.902,-.009,.185,.142);
  // Fit a torn wrap around the cylinder; stencil curvature follows the drum.
  const pieces=b.lod?6:20;
  for (let j=0;j<pieces;j++) {
    const u=(j+.5)/pieces,a=(u-.5)*1.626;
    const paint=j%7===0?0x283239:band[k%4];
    b.local(.32*Math.sin(a),.491,.32*Math.cos(a),a,()=>{
      b.coat(paint,Skin.Panel,0,1,.83).panel(0,0,.001,.515/pieces,.153);
      if (b.lod || j===pieces-1) return;
      b.coat(black).panel(0,-.044,.003,.43/pieces,.024);
      b.coat(black).panel(0,.038,.003,.431/pieces,.013);
    });
  }
  b.coat(seam).box(.008,.496,.323,.258,.172,.018,.006);
  b.coat(wax,Skin.Decal,.045,k%2?Print.Serial:Print.Danger).panel(.008,.498,.335,.248,.156);
}

function latch(b:Press,x:number,y:number,z:number) {
  b.coat(black,Skin.Rubber).box(x,y,z,.166,.252,.05,.014);
  b.coat(steel).box(x,y+.018,z+.039,.114,.183,.059,.013);
  b.coat(coal).box(x,y+.039,z+.068,.082,.068,.019,.006);
  b.coat(zinc).link([x-.068,y-.068,z+.065],[x+.068,y-.068,z+.065],.032,.032,13);
  if (!b.lod) bolt(b,x,y+.043,z+.081,.013);
}
function handle(b:Press,x:number,y:number,z:number) {
  b.coat(coal,Skin.Rubber).box(x,y,z,.416,.177,.068,.031);
  b.coat(steel).conduit([[x-.167,y-.037,z],[x-.167,y+.024,z+.126],[x+.167,y+.024,z+.126],[x+.167,y-.037,z]],
    .017,.049,12,6);
  b.coat(black,Skin.Rubber).link([x-.099,y+.024,z+.126],[x+.099,y+.024,z+.126],.056,.056,16);
  if (!b.lod) for (const s of pair) bolt(b,x+s*.168,y-.017,z+.039,.014);
}
/** Snap-locked transit case. Two orientations of extruded strap channels,
 * stackable feet and an inlaid foil serial. The fractured hull below is
 * a second mesh, not scaled-down unbroken geometry. */
export function carryCase(b:Press,k:number) {
  const c=colors[k%4],h=.737;
  b.coat(black,Skin.Rubber).box(0,.361,0,1.053,.562,.797,.078);
  b.coat(c,Skin.Panel).box(0,.347,0,1.117,.518,.841,.071);
  b.coat(iron,Skin.Rust).box(0,.127,0,1.121,.16,.871,.042);
  b.coat(coal,Skin.Rubber).box(0,.574,0,1.127,.071,.87,.021);
  b.coat(c,Skin.Panel).box(0,.656,0,1.137,.121,.875,.047);
  b.coat(steel).box(0,.707,0,.511,.037,.432,.018);
  b.coat(seam).box(0,.728,0,.428,.017,.364,.008);
  b.coat(wax,Skin.Decal,.02,Print.Serial).patch(0,.738,0,.337,.254);
  for (const sign of pair) {
    const x=.413*sign;
    b.coat(iron).box(x,.379,0,.161,.692,.899,.042);
    b.coat(steel,Skin.Rust).box(x,.69,0,.149,.117,.915,.025);
    b.coat(band[k%4],Skin.Panel).box(x,.746,0,.082,.023,.663,.011);
    b.coat(seam,Skin.Rubber).box(x,.173,0,.071,.32,.912,.021);
    for (const s of pair) {
      b.coat(iron,Skin.Rust).box(.478*sign,.073,.358*s,.208,.146,.184,.033);
      b.coat(black,Skin.Rubber).box(.479*sign,.034,.358*s,.195,.068,.174,.024);
      b.coat(zinc).box(.481*sign,.146,.365*s,.189,.024,.196,.009);
      if (b.lod) continue;
      bolt(b,.41*sign,h+.021,s*.284,.019,true);
    }
    b.local(sign*.556,0,0,sign*quarter,()=>{
      b.coat(0x263640).box(0,.347,0,.589,.297,.038,.017);
      handle(b,0,.361,.039);
      b.coat(0xdecdae,Skin.Decal,.02,Print.Grid).panel(0,.647,.013,.344,.069);
      if (!b.lod) bolts(b,0,.351,.022,.24,.118,.019);
    });
    b.local(0,0,sign*.425,sign>0?0:pi,()=>{
      b.coat(seam).box(0,.365,.016,.552,.294,.041,.026);
      b.coat(c,Skin.Panel).box(0,.364,.037,.491,.248,.032,.023);
      b.coat(wax,Skin.Decal,.015,k%2?Print.Barcode:Print.Triad).panel(0,.361,.057,.422,.197);
      for (const j of pair) latch(b,j*.422,.49,.059);
      if (b.lod) return;
      for (const s of pair) {
        b.coat(steel).box(.297*s,.362,.031,.031,.387,.063,.011);
        bolt(b,.287*s,.199,.064,.012);
      }
    });
  }
}
export function splinters(b:Press,k:number) {
  // Debris is below caster clearance. Every triangle is prepared before
  // warm-up, so a hit cannot allocate or push new geometry to the renderer.
  const rng=new Rng(212+k);
  for (let j=0;j<21;j++) {
    const size=rng.range(.061,.214);
    const r=rng.range(.111,.829),a=rng.range(0,turn);
    b.local(Math.cos(a)*r,.013,Math.sin(a)*r,rng.range(-pi,pi),()=>{
      b.coat(j%4?colors[k%4]:steel,Skin.Rust).billet([[-size*.581,-size*.382],[.061,-size*.471],
        [size*.643,.031],[size*.219,size*.524],[-size*.232,.068]],0,.017,.004);
      if (j%4===0) b.coat(iron).box(.028,0,.019,size*.84,.032,.024,.004);
    },-quarter+rng.range(-.042,.042));
  }
}

/** Rolled and spot-welded waste container with a partly open split lid,
 * rubber castors, drop handle and a bent side panel. */
export function skip(b:Press,k:number) {
  const body=k?0x395160:0x425b56;
  for (const a of pair) for (const c of pair) {
    const x=.887*a,z=.419*c;
    b.coat(iron).box(x,.161,z,.223,.176,.161,.024);
    b.local(x,.097,z,0,()=>{
      b.coat(black,Skin.Rubber).drum(0,0,0,.099,.091,18,.017);
      b.coat(steel).drum(0,0,0,.063,.119,14,.011);
    },quarter);
  }
  b.coat(iron,Skin.Rust).box(0,.279,0,1.952,.173,.977,.029);
  b.coat(body,Skin.Panel).box(0,.65,0,2.134,.769,1.077,.071);
  for (const s of pair) {
    b.coat(steel,Skin.Rust).box(0,.351,.533*s,2.221,.143,.112,.017);
    b.coat(iron).box(s*1.038,.714,0,.182,.913,1.213,.037);
    b.local(s*1.044,0,0,s*quarter,()=>{
      b.coat(body,Skin.Panel).box(0,.695,.083,.947,.727,.052,.015);
      handle(b,0,.863,.149);
      b.coat(wax,Skin.Decal,.018,Print.Vent).panel(0,.531,.111,.652,.237);
      if (!b.lod) bolts(b,0,.692,.112,.406,.289,.024);
    });
    b.local(0,0,.524*s,s===1?0:pi,()=>{
      for (let j=-2;j<=2;j++) {
        b.coat(enamel).box(.403*j,.667,.047,.057,.569,.111,.017);
        b.coat(iron).box(.403*j,.722,.102,.022,.391,.034,.007);
      }
      b.coat(0xa5824f,Skin.Rust).box(-.447,.773,.109,.648,.35,.019,.007);
      b.coat(wax,Skin.Decal,.021,Print.Grid).panel(-.447,.774,.125,.592,.287);
      b.coat(wax,Skin.Decal,.026,Print.Barcode).panel(.601,.734,.024,.291,.21);
      if (!b.lod) {
        latch(b,.252,1.009,.092);
        latch(b,-.753,1.009,.09);
      }
    });
    // The hinge is the frame of rotation, not the centre of the flap.
    b.local(.536*s,1.12,-.55,0,()=>{
      b.coat(coal,Skin.Rubber).box(0,.017,.536,1.05,.127,1.082,.049);
      b.coat(body,Skin.Panel).box(0,.052,.526,.944,.11,.973,.026);
      for (let j=-2;j<=2;j++) b.coat(enamel).box(.178*j,.119,.469,.101,.057,.717,.023);
      b.coat(steel).link([-.428,0,0],[.444,0,0],.097,.097,18);
      b.coat(iron).box(0,.087,.945,.372,.11,.174,.026);
    },s<0&&k?-.245:0);
  }
  b.coat(black,Skin.Rubber).box(0,1.048,0,1.91,.063,1.067,.057);
  b.coat(steel,Skin.Rust).box(0,1.034,0,2.318,.116,1.229,.027);
}

/** A wrinkled cinch sack. Irregular low-frequency bumps are anchored at
 * the filled belly; fine pleats converge on a twisted tie instead of a
 * generic sphere. The underside is slightly compressed against the floor. */
export function sack(b:Press,k:number) {
  const n=b.lod?16:40,rows=b.lod?8:22;
  const r=[.352,.273,.412][k],h=[.632,.434,.752][k];
  const color=[0x182029,0x202126,0x182d34][k];
  const sample=(i:number,j:number):Point=>{
    const v=j/rows,t=i/n*turn+.893*k;
    const a=t+.41*v*v;
    const wrinkle=Math.sin(t*11-v*4.23+k*.9)*.049+.036*Math.sin(t*17.013+v*7.11);
    const lobe=.063*Math.sin(t*3+v*2.41)+.08*Math.sin(t*5.02+v*8.32);
    const spread=Math.max(.043,Math.sin(Math.pow((v+.097)/1.097,.821)*pi));
    const w=r*spread**.472*(1+lobe+wrinkle*(v+.31))+.012;
    const y=Math.max(.006,h*v+.051*Math.sin(t*3+v*8.48)*Math.sin(v*pi));
    return [w*Math.cos(a)+.092*v*v,y,w*Math.sin(a)*.831-.078*v];
  };
  b.coat(color,Skin.Rubber);
  for (let i=0;i<n;i++) for (let j=0;j<rows;j++) {
    b.quad(sample(i,j),sample(i,j+1),sample(i+1,j+1),sample(i+1,j));
  }
  const x=.092,z=-.078;
  b.coat(color,Skin.Rubber).lathe(x,h-.014,z,[[.082,-.019],[.048,.021],[.031,.063],[.084,.102],[.073,.11],[0,.093]],17);
  b.coat(k===1?copper:steel).drum(x,h+.017,z,.059,.023,15);
  if (!b.lod) for (const a of pair) {
    b.coat(color,Skin.Rubber).conduit([[x,h+.021,z],[x+.12*a,h+.134,z-.04],[x-.048*a,h+.146,z+.042],[x,h+.036,z]],
      .016,.071,9,5);
    b.coat(black,Skin.Rubber).cable([x,h+.043,z],[x+.115*a,h-.051,z+.019],.039,.009,9,6);
  }
}

export function bollard(b:Press,k:number) {
  const c=[mustard,iron,rust][k];
  const glass=k===0?amber:k===1?cyan:hot;
  b.coat(iron,Skin.Rust).box(0,.063,0,.389,.126,.389,.024);
  b.coat(enamel).drum(0,.142,0,.184,.126,24,.023);
  b.coat(black,Skin.Rubber).drum(0,.231,0,.142,.077,24,.018);
  b.coat(c,Skin.Panel).lathe(0,0,0,[[.127,.235],[.138,.276],[.138,.773],[.12,.826],[.116,.942],[.078,.977],[0,.977]],32);
  for (let j=0;j<3;j++) b.coat(iron,Skin.Rust).drum(0,.389+.137*j,0,.144,.042,28,.009);
  b.coat(black).drum(0,.815,0,.147,.177,28,.031);
  b.light(glass,2.77).drum(0,.819,0,.148,.093,32,.013);
  b.coat(steel).drum(0,.916,0,.15,.081,32,.022);
  for (const a of pair) for (const s of pair) bolt(b,.138*a,.126,.14*s,.021,true);
}

/** Double pipe street bench. Profiles are separate so shadows and reflections
 * pass through the seat, and the backrest is fixed to the two rear uprights. */
export function bench(b:Press,k:number) {
  const col=k?0x674537:0x586365;
  for (const s of pair) {
    const x=s*.833;
    b.coat(black,Skin.Rubber).box(x,.046,0,.149,.091,.517,.021);
    b.coat(iron,Skin.Rust).conduit([[x,.029,.216],[x,.412,.216],[x,.412,-.166],[x,.021,-.197]],.043,.094,15,7);
    b.coat(iron,Skin.Rust).conduit([[x,.367,-.17],[x,.613,-.213],[x,.935,-.297]],.038,.095,14,6);
    b.coat(steel).conduit([[x,.417,-.193],[x,.692,-.201],[x,.692,.185],[x,.451,.192]],.023,.061,13,6);
    for (const j of pair) bolt(b,x,.092,.167*j,.022,true);
  }
  for (let i=0;i<4;i++) {
    const z=(i-1.5)*.145;
    b.coat(i===1?enamel:col,Skin.Rust).box(0,.474,z,2.114,.066,.125,.017);
    if (!b.lod) for (const s of pair) bolt(b,s*.831,.509,z,.015,true);
  }
  for (let j=0;j<3;j++) {
    const y=.638+j*.148;
    b.coat(col,Skin.Panel).box(0,y,-.202-.033*j,2.117,.127,.061,.018);
    if (!b.lod) for (const a of pair) bolt(b,a*.837,y,-.171-.033*j,.014);
  }
}

export function signalPost(b:Press,k:number) {
  const c=k===0?0x526a6b:0x67483d;
  b.coat(iron,Skin.Rust).box(0,.122,0,.888,.243,.907,.063);
  b.coat(c,Skin.Panel).lathe(0,0,0,[[.371,.24],[.398,.314],[.398,.571],[.286,.722],[.267,1.264],
    [.233,1.344],[.201,1.974],[.173,2.122],[.168,6.951],[.121,7.163],[0,7.163]],36);
  for (let j=0;j<7;j++) {
    const y=[.447,.619,1.37,1.936,2.438,6.4,7.051][j];
    union(b,0,y,0,j<2?.364:j<4?.239:.174,false);
  }
  for (const a of pair) for (const c of pair) bolt(b,.331*a,.242,.333*c,.042,true);
  b.coat(iron).conduit([[0,6.862,0],[0,7.392,0],[0,7.392,1.513],[0,7.013,1.732]],.099,.379,20,11);
  b.coat(steel).link([0,6.081,0],[0,7.363,1.061],.069,.069,18);
  lamp(b,0,6.943,1.713,1.642,k===0?white:0xffad56,5.96,true);
  b.coat(coal,Skin.Carbon).cable([0,7.33,.127],[0,7.02,1.723],.416,.036,27,13);
  b.coat(steel).box(0,3.824,.204,.346,2.611,.268,.036);
  b.coat(black).box(0,3.821,.345,.283,2.469,.124,.018);
  b.light(k===0?0xffdec7:0xff7156,4.38).box(0,3.839,.417,.182,2.337,.053,.022);
  for (let i=0;i<6;i++) b.coat(iron).box(0,2.792+i*.412,.449,.319,.045,.058,.008);
  if (!b.lod) {
    b.coat(iron).box(0,1.625,.266,.52,.867,.337,.036);
    hatch(b,0,1.652,.441,.421,.728,c,Print.Danger,false);
    for (const s of pair) {
      b.coat(s===1?coal:copper,Skin.Rubber).conduit([[s*.222,.314,.116],[s*.192,1.235,.381],[s*.192,1.857,.381],
        [s*.144,2.077,.217],[s*.113,6.132,.149]],.024,.163,11,6);
    }
  }
}

export function chargePedestal(b:Press) {
  b.coat(iron).box(0,.119,0,.862,.241,.764,.048);
  b.coat(steel,Skin.Rust).box(0,.511,0,.586,.888,.499,.085);
  hatch(b,0,.547,.261,.47,.579,enamel,Print.Serial);
  b.coat(iron).drum(0,.971,0,.272,.263,32,.029);
  for (const s of pair)for (const a of pair) bolt(b,s*.319,.246,a*.298,.031,true);
}

export function chargePort(b:Press,k:number) {
  const tone=k?0xff984d:0x62f3ff;
  chargePedestal(b);
  b.coat(plaster,Skin.Panel).lathe(0,0,0,[[.238,.973],[.316,1.072],[.452,1.147],[.543,1.425],
    [.586,1.631],[.597,1.891],[.572,2.013],[.449,2.136],[.301,2.184],[0,2.192]],56);
  b.local(0,1.676,.371,0,()=>{
    b.coat(iron,Skin.Rust).drum(0,.017,0,.492,.712,54,.033);
    b.coat(plaster,Skin.Panel).ring(0,.206,0,.43,.569,.408,54);
    b.coat(black,Skin.Glass).drum(0,.42,0,.427,.099,52,.037);
    b.coat(steel).ring(0,.467,0,.365,.445,.037,56);
    b.light(tone,3.223).ring(0,.492,0,.373,.409,.031,54);
    b.coat(0x182d3a,Skin.Glass,.138).drum(0,.49,0,.36,.058,52,.017);
  },quarter-.324);
  b.local(0,1.856,.885,0,()=>{
    b.coat(tone,Skin.Display,2.456,Print.Display).panel(0,0,0,.522,.326);
  },-.324);
  for (const s of pair) {
    b.coat(iron,Skin.Rust).box(s*.482,1.632,.109,.211,.772,.22,.045);
    b.coat(coal,Skin.Carbon).conduit([[s*.491,1.519,.107],[s*.651,1.437,.158],[s*.69,.488,.142],
      [s*.578,.255,.326],[s*.386,.318,.329],[s*.349,.761,.164]],.044,.235,15,12);
    b.coat(steel).drum(s*.541,1.319,.173,.072,.131,18,.013);
  }
}

/** Intake vending unit. Clear product rows behind angled dividers, price
 * lights and a hood for each selection. No texture of another product. */
export function cooler(b:Press,k:number,ruined=false) {
  const c=k?0x99503a:0x446270;
  const tint=k?0xff7245:0x53e5ff;
  b.coat(iron,Skin.Rust).box(0,.116,0,1.596,.229,.856,.052);
  b.coat(c,Skin.Panel).box(0,1.182,0,1.568,2.101,.788,.067);
  b.coat(iron).box(-.167,1.347,.393,1.114,1.291,.161,.039);
  b.coat(black).box(-.161,1.363,.485,1.036,1.179,.092,.026);
  if(!ruined) b.glaze(-.16,1.363,.676,1.031,1.159);
  for (let i=0;i<4&&!ruined;i++) {
    const y=.882+i*.261;
    b.coat(iron).box(-.162,y-.041,.556,1.003,.078,.198,.014);
    b.light(tint,1.892).box(-.173,y-.021,.655,.949,.019,.019,.006);
    for (let j=0;j<6;j++) {
      const x=-.563+j*.159;
      const rgb=[0x9caab5,0xe86732,0x678f94,0x258a9c,0xeae2a9,0xb92b1a][(j*i+k+j)%6];
      b.coat(rgb,Skin.Panel,.193).drum(x,y+.087,.586,.052,.169,16,.011);
      b.coat(wax,Skin.Decal,.32,j%2?Print.Serial:Print.Triad).panel(x,y+.089,.641,.068,.101);
      if (b.lod) continue;
      b.coat(zinc).drum(x,y+.171,.586,.04,.017,14,.002);
      b.light(j===2?hot:aqua,2.094).box(x,y-.057,.671,.045,.018,.021,.006);
      b.coat(iron).box(x+.069,y+.069,.609,.013,.198,.083,.005);
    }
  }
  if(!ruined)lightbox(b,k?74:39,0,2.124,.439,1.302,.351,tint,2.784);
  b.coat(iron).box(-.134,.504,.412,1.033,.392,.187,.047);
  b.coat(black).box(-.132,.507,.509,.861,.255,.133,.043);
  b.coat(steel).box(-.128,.453,.574,.754,.104,.057,.022);
  hatch(b,.535,.657,.389,.331,.639,enamel,-1,true);
  if(!ruined)display(b,.54,1.603,.428,.246,.371,Print.Display,tint,2.162);
  b.coat(iron).box(.541,1.223,.418,.18,.241,.084,.029);
  if(!ruined)b.light(0xfcb059,2.113).box(.542,1.267,.47,.145,.029,.026,.006);
  b.coat(black).box(.534,1.138,.468,.159,.08,.03,.009);
  b.coat(steel).box(-.755,1.187,.413,.083,2.208,.121,.013);
  if (!b.lod) {
    for (const s of pair) b.local(s*.795,1.041,0,s*quarter,()=>{
      b.coat(steel).box(0,0,0,.651,1.669,.058,.017);
      b.coat(zinc,Skin.Poster,.03,k?Print.Rook:Print.Tide).panel(0,.295,.039,.556,.691);
      hatch(b,0,-.452,.032,.581,.547,enamel,Print.Grid,true);
    });
  }
}

export function barrier(b:Press,k:number) {
  const w=4.151;
  b.coat(iron).box(0,.09,0,w,.171,.387,.083);
  railRun(b,0,.116,0,w-.151,k?rust:mustard,1.196);
  for (const s of pair) {
    b.coat(iron,Skin.Rust).box(s*1.872,.189,0,.299,.364,.541,.041);
    b.coat(steel).box(s*1.867,.925,0,.146,.839,.168,.021);
    b.light(k?0x71ebff:amber,2.776).box(s*1.873,1.233,.098,.147,.073,.051,.018);
    for (const a of pair) bolt(b,s*1.873,.372,a*.188,.023,true);
  }
  if (k===0) {
    b.coat(iron).box(0,.874,0,1.417,.421,.132,.026);
    b.coat(mustard,Skin.Caution).box(0,.874,.083,1.313,.317,.048,.011);
  }
}
