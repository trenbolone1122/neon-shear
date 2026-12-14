/**
 * Fittings at the covered end of the wharf. The canvas is supported at
 * actual eyelets so the two ends read differently in silhouette. Each
 * variant is indexed by its trade rather than by a random colour seed.
 */
import { Rng } from 'kiln-engine/core';
import { Press,Skin,type Point } from './fabricator';
import { Print } from '../lighting/letterpress';
import { amber,cyan,pink,white } from './blueprint';
import { aqua,black,bolt,bolts,coal,copper,display,enamel,fan,gantry,grate,handwheel,hatch,hot,iron,
  lamp,mustard,oxide,pair,pi,plaster,quarter,railRun,riser,rust,seam,sodium,steel,turn,union,
  wax,wireFence,zinc } from './hardware';
import { glassWord,lightbox,transformer } from './signs';
import { boothRoof,pitchedRoof,roofTail,tentRoof } from './rain-seams';

/** Pitched, sagging membrane. A stretched tarpaulin has two high ridges,
 * uneven hems and smaller, oblique creases emanating from every eyelet. */
function canvas(b:Press,w:number,d:number,c:number,pitch:number,hem:number,sag:number) {
  const s=b.lod?18:64,n=b.lod?6:27;
  const point=(u:number,v:number):Point=>pitchedRoof(w,d,pitch,sag,u,v);
  for (let i=0;i<s;i++) {
    const u=i/s,t=(i+1)/s;
    for (let j=0;j<n;j++) {
      const a=point(u,j/n),b0=point(t,j/n),d0=point(u,(j+1)/n),e=point(t,(j+1)/n);
      b.coat(c,Skin.Carbon).quad(a,d0,e,b0);
      b.coat(c,Skin.Rubber,0,0,.71).quad(a,b0,e,d0);
    }
    const l=point(u,1),r=point(t,1);
    const a=roofTail(l,u,hem),k=roofTail(r,t,hem);
    b.coat(c,Skin.Carbon).quad(a,k,r,l); b.quad(l,r,k,a);
    b.coat(steel).link(a,k,.017,.017,b.lod?0:6);
    if (i%8===0 && !b.lod) {
      b.coat(oxide).link(a,l,.024,.024,6);
      b.local(l[0],l[1]-.061,l[2]+.017,0,()=>{
        b.coat(steel).ring(0,0,0,.014,.031,.017,14);
      },quarter);
      b.coat(black,Skin.Rubber).cable(l,[l[0],pitch+.12,d*.5],.108,.013,12,8);
    }
  }
  for (const sign of pair) {
    const y=sign>0?pitch:0,z=sign*d*.5;
    b.coat(iron).link([-w/2-.13,y+.111,z],[w/2+.13,y+.111,z],.099,.099,16);
    b.coat(coal).cable([-w/2,y,z],[w/2,y,z],.11,.017,28,9);
    if (!b.lod) for (let j=0;j<n;j++) {
      b.coat(steel).link(point(sign>0?1:0,j/n),point(sign>0?1:0,(j+1)/n),.026,.026,9);
    }
  }
}

/** A slightly crushed ribbed-paper lantern with brass poles. */
function lantern(b:Press,x:number,y:number,z:number,size:number,col:number) {
  b.local(x,y,z,0,()=>{
    const profile:[number,number][]=[];
    const rows=b.lod?6:22;
    for (let i=0;i<=rows;i++) {
      const t=i/rows,s=Math.sin(t*pi);
      const r=size*(.315+.657*s**.376+.022*(i%2));
      profile.push([r,size*(t-.5)*2.872]);
    }
    b.coat(col,Skin.Tube,1.392).lathe(0,0,0,profile,32);
    if (!b.lod) {
      for (let i=2;i<rows;i+=2) {
        const [r,y]=profile[i];
        b.coat(0x6b3429,Skin.Panel,.107).ring(0,y,0,r-.009,r+.013,.009,24);
      }
    }
    for (const s of pair) {
      b.coat(black,Skin.Rubber).drum(0,s*size*1.395,0,size*.671,size*.351,26,.017);
      b.coat(copper).drum(0,s*size*1.553,0,size*.546,.049,21,.007);
    }
    b.coat(steel).link([0,1.49*size,0],[0,2.924*size,0],.029,.029,11);
    b.coat(iron).cable([-.073,1.748*size,0],[.053,2.984*size,.014],.147,.013,9,8);
    b.light(0xffd687,2.365).drum(0,-size*1.671,0,.286*size,.064,18,.011);
    if (!b.lod) for (let j=0;j<7;j++) {
      const a=j/7*turn;
      b.coat(oxide,Skin.Carbon).link([.059*Math.cos(a),-size*1.668,.059*Math.sin(a)],
        [.046*Math.cos(a+.792),-size*2.047,.046*Math.sin(a+.611)],.011,.011,6);
    }
  });
}

function pot(b:Press,x:number,y:number,z:number,r:number,open:boolean) {
  b.local(x,y,z,0,()=>{
    b.coat(iron,Skin.Rust).drum(0,.048,0,r*1.029,.094,28,.019);
    b.light(0xff8327,2.109).ring(0,.105,0,.68*r,r*.889,.053,34);
    b.coat(steel,Skin.Rust).lathe(0,.119,0,[[0,0],[.772*r,.009],[.963*r,.057],[r,.156],
      [r,.983*r],[r*1.074,1.037*r],[1.039*r,1.111*r],[.959*r,1.117*r],[.894*r,.947*r],[.822*r,.317*r],[0,.233*r]],40);
    const crown=.12+r*1.109;
    if (open) {
      b.coat(0x8a4114,Skin.Glass,.148).drum(0,crown-.069,0,r*.916,.027,34);
      if (!b.lod) for (let i=0;i<21;i++) {
        const a=i*3.937,t=r*(.194+.533*i/21);
        b.coat(i%4===0?0x8c9b33:i%3?0xdbc185:0xc05421,Skin.Ceramic,.026)
          .drum(t*Math.cos(a),crown-.053+.006*Math.cos(a),t*Math.sin(a),.028,.024,12,.004);
      }
      b.coat(wax).link([-.167,crown-.077,0],[-.227,crown+.284,-.072],.027,.027,11);
    } else {
      b.coat(zinc).lathe(0,crown,0,[[0,-.013],[1.058*r,-.015],[1.072*r,.019],[.921*r,.033],
        [.688*r,.069],[.37*r,.092],[0,.102]],36);
      b.coat(black,Skin.Rubber).drum(0,crown+.133,0,.061,.084,18,.013);
    }
    for (const sign of pair) {
      b.coat(black,Skin.Rubber).conduit([[sign*r*.918,crown-.078,-.064],[sign*(r+.106),crown-.06,-.064],
        [sign*(r+.106),crown-.06,.084],[sign*r*.913,crown-.078,.084]],.018,.039,10,5);
    }
  });
}
function boxes(b:Press,x:number,y:number,z:number,k:number) {
  const rng=new Rng(638779+k);
  const colors=k%2?[0xf6dac6,0xdab580,0xc68338,0xffb267]:[0xff964a,0xc9772c,0xd68138,0xb2a438];
  b.coat(copper,Skin.Panel).box(x,y+.071,z,.637,.143,.581,.021);
  b.coat(enamel).box(x,y+.142,z,.661,.039,.606,.008);
  b.coat(coal,Skin.Rubber).box(x,y+.159,z,.598,.033,.551,.009);
  const rows=b.lod?1:3;
  for (let u=0;u<rows;u++) {
    const n=4-u,step=.138;
    for (let j=0;j<n;j++) for (let i=0;i<n;i++) {
      const a=x+(i-(n-1)*.5)*step+rng.range(-.008,.008),c=z+(j-(n-1)*.5)*step+rng.range(-.006,.006);
      const h=y+u*.101+.211;
      b.coat(rng.pick(colors),Skin.Ceramic,.02).lathe(a,h,c,
        [[0,-.058],[.046,-.053],[.066,-.012],[.062,.027],[.042,.059],[.019,.069],[0,.064]],b.lod?7:12);
      if (!b.lod) b.coat(k%2?rust:0x526524,Skin.Carbon).link([a,h+.063,c],[a+.012,h+.081,c+.01],.008,.008,6);
    }
  }
  for (const s of pair) b.coat(iron).box(x+s*.313,y+.115,z,.037,.163,.583,.011);
}

function cups(b:Press,x:number,y:number,z:number) {
  for (let i=0;i<4;i++) {
    const y0=y+i*.027;
    b.coat(i%2?0xd7c59c:0xe7d1ba,Skin.Ceramic).lathe(x,y0,z,[[.048,0],[.063,.012],[.095,.041],
      [.144,.126],[.147,.137],[.129,.134],[.09,.068],[.073,.058],[0,.046]],24);
    b.coat(rust).ring(x,y0+.109,z,.132,.14,.01,24);
  }
  if (b.lod) return;
  for (let j=0;j<14;j++) {
    const col=j%3?copper:mustard;
    b.coat(col,Skin.Carbon).link([x+.031*Math.sin(j),y+.146,z+.009*j-.067],
      [x+.067*Math.sin(j+.23),y+.365+.051*Math.cos(j*.181),z+.013*j-.085],.009,.009,6);
  }
}

export function hawker(b:Press,k:number) {
  const color=k?0x942e22:0x19586a,spot=k?0xff7935:0x74ffff;
  const w=4.032;
  b.coat(iron,Skin.Rust).box(0,.217,0,w,.22,1.226,.084);
  b.coat(color,Skin.Panel).box(0,.654,0,w-.027,.861,1.182,.084);
  b.coat(steel).box(0,1.043,.035,w+.137,.113,1.404,.037);
  b.coat(iron,Skin.Rust).box(0,1.096,.035,w+.072,.031,1.326,.009);
  b.coat(zinc).box(0,1.012,.735,w-.013,.084,.04,.011);
  for (let i=0;i<4;i++) {
    const a=(i-1.5)*.982;
    hatch(b,a,.603,.59,.881,.584,i%3?color:steel,i===1?Print.Serial:-1,i===2);
    if (!b.lod) {
      b.coat(black,Skin.Rubber).box(a,.677,.706,.314,.097,.076,.018);
      b.coat(zinc).conduit([[a-.125,.651,.745],[a-.135,.707,.786],[a+.135,.707,.786],[a+.133,.666,.744]],.014,.042,10,5);
    }
  }
  for (const side of pair) {
    const x=side*1.898;
    for (const s of pair) {
      const z=s*.472;
      b.coat(iron).box(x,.149,z,.196,.291,.194,.022);
      b.coat(black,Skin.Rubber).drum(x,.036,z,.137,.073,24,.017);
      b.coat(steel).drum(x,2.115,z,.058,2.268,18,.014);
      for (const y of [1.213,2.644,3.106]) union(b,x,y,z,.071,false);
    }
    b.coat(iron,Skin.Rust).link([x,2.846,-.919],[x,3.044,1.074],.108,.108,16);
    b.coat(steel).link([x,2.597,.461],[x,3.134,.965],.067,.067,12);
    b.coat(iron).box(x,1.438,-.584,.122,.714,.148,.021);
    b.local(side*2.032,.662,0,side*quarter,()=>{
      hatch(b,0,0,0,.927,.611,iron,-1,true);
      b.coat(steel).box(0,.431,.051,1.159,.163,.074,.012);
    });
    lantern(b,x,.006+2.331,.798,.229,k?0xff381c:0xf87547);
  }
  // A shadowed back wall and actual glassless shelf. Tin jars, trays and
  // printed menus are modelled on different planes at eye height.
  b.coat(iron,Skin.Rust).box(0,1.888,-.561,3.877,1.827,.097,.016);
  b.coat(steel).box(0,1.886,-.343,3.827,.064,.431,.011);
  b.coat(steel).box(0,2.411,-.338,3.827,.046,.433,.011);
  for (let j=0;j<16;j++) {
    const x=(j-7.5)*.209;
    if (j>=4&&j<=9) continue;
    const h=[.316,.274,.352,.226][(j+k)%4];
    const rgb=[wax,0xb45837,0x163342,mustard,0x789182][(j+k)%5];
    b.coat(rgb,Skin.Glass,.056).drum(x,1.921+h*.5,-.261,.081,h,18,.017);
    b.coat(steel).drum(x,1.909+h,-.261,.085,.052,16,.011);
    if (!b.lod) b.coat(wax,Skin.Decal,.191,Print.Triad).panel(x,1.893+h*.522,-.178,.123,.123);
  }
  display(b,-.283,2.14,-.319,1.17,.404,Print.Catalogue,0xffddb1,1.62);
  b.local(0,boothRoof.height,boothRoof.z,0,()=>canvas(b,boothRoof.width,boothRoof.depth,color,
    boothRoof.pitch,boothRoof.hem,boothRoof.sag));
  b.coat(iron).box(0,2.761,.227,4.322,.497,.271,.037);
  for (const j of pair) {
    b.coat(steel).link([j*.714,2.811,.34],[j*.714,2.619,1.104],.054,.041,10);
    b.coat(iron).box(j*.714,2.645,1.138,.103,.276,.151,.012);
  }
  lightbox(b,k?34:68,0,2.623,1.169,1.774,.511,spot,2.942,k===0);
  lamp(b,.021,2.519,.014,2.618,k?0xffbe7b:0xffd99c,5.11,true);
  lamp(b,.281,.987,.693,2.054,spot,1.717,true);
  if (!k) {
    pot(b,-1.121,1.107,.224,.338,true);
    pot(b,-.206,1.106,.201,.292,false);
    cups(b,.611,1.111,.38); cups(b,.948,1.111,.311);
    boxes(b,1.417,1.111,.145,0);
  } else {
    pot(b,1.239,1.114,.173,.351,false);
    boxes(b,.259,1.111,.267,1);boxes(b,-.497,1.115,.193,1);
    boxes(b,-1.216,1.111,.137,1);
  }
  if (!b.lod) {
    for (let j=-3;j<=3;j++) {
      b.coat(j%2?0xa9682e:0x816031,Skin.Decal,.327,Print.Barcode).panel(j*.47,1.021,.764,.313,.092);
    }
    b.coat(black,Skin.Rubber).cable([-1.719,2.332,.683],[1.714,2.48,.521],.219,.019,24,8);
    b.coat(iron).box(1.711,2.166,-.009,.27,.619,.361,.037);
    fan(b,1.697,2.173,.189,.132);
  }
}

/** Small mechanical till stool with four different bar lengths and a
 * turned foot ring, rather than the same drum as the cargo containers. */
export function stool(b:Press,k:number) {
  const c=k?0xbb422f:0x367174;
  b.coat(black,Skin.Rubber).drum(0,.671,0,.249,.09,28,.027);
  b.coat(c,Skin.Ceramic).drum(0,.729,0,.237,.091,32,.039);
  b.coat(iron,Skin.Rust).drum(0,.599,0,.207,.077,24,.016);
  b.coat(steel).ring(0,.256,0,.211,.24,.029,32);
  for (let i=0;i<4;i++) {
    b.local(0,0,0,i*quarter,()=>{
      b.coat(steel).link([0,.041,.239],[0,.612,.159],.041,.041,12);
      b.coat(black,Skin.Rubber).drum(0,.039,.239,.034,.079,12,.009);
      if (!b.lod) bolt(b,0,.617,.209,.016);
    });
  }
}

/** A lot of cargo is not meant to fit in a shop. Rough cuts through
 * this load would catch a solid pallet as well as the wrapping. */
export function pallet(b:Press,k:number) {
  const rng=new Rng(8901+k);
  const tint=k?0x54363c:0x27394f;
  for (const s of pair) {
    b.coat(oxide,Skin.Rust).box(0,.081,s*.448,2.217,.161,.158,.014);
    b.coat(steel).box(0,.057,s*.449,2.251,.071,.207,.014);
  }
  b.coat(iron).box(0,.084,0,2.134,.164,.127,.019);
  for (let j=-4;j<=4;j++) {
    b.coat(j%3?copper:oxide,Skin.Panel).box(j*.241,.202,0,.208,.086,1.364,.021);
    for (const s of pair) bolt(b,j*.24,.246,s*.521,.016,true);
  }
  const n=b.lod?21:84;
  const m=b.lod?6:29;
  const h=k?1.324:1.065;
  const surface=(u:number,v:number):Point=>{
    const t=u*turn;
    // Squircular cross-section with flaps, and a hand-tied high side.
    const radius=Math.pow(Math.abs(Math.sin(t))**6+Math.abs(Math.cos(t))**6,-1/6);
    const peak=Math.max(.001,(v-.79)/.211);
    const area=radius*(1-peak**3);
    const fold=Math.sin(t*17+.713*Math.sin(t*13-2.48*v))*.042+.023*Math.sin(t*29-6.2*v);
    const lump=.098*Math.sin(t*3.0+v*5.621)*Math.sin(v*pi);
    const width=area*(1.014+fold+lump);
    const depth=area*(.569+fold+lump*.347);
    const roof=.24+h*(v<.8?v/.8*.907:.907+(v-.8)*.465);
    return [Math.cos(t)*width,roof+(.099*Math.sin(t*4.32)+.074*Math.sin(v*11+t*9))*(1-v)+.139*Math.cos(t)*area*v,
      Math.sin(t)*depth];
  };
  b.coat(tint,Skin.Carbon);
  for (let j=0;j<n;j++) for (let i=0;i<m;i++) {
    b.quad(surface(j/n,i/m),surface(j/n,(i+1)/m),surface((j+1)/n,(i+1)/m),surface((j+1)/n,i/m));
  }
  for (const s of pair) {
    const x=.694*s;
    b.coat(rng.pick([0x8c5d2c,0x514a4c,mustard]),Skin.Rubber).conduit([[x,.127,.557],[x,.211,.697],
      [x,h+.224+x*.137,.674],[x,h+.277+x*.104,.412],[x,h+.271+x*.109,-.481],
      [x,h+.134+x*.131,-.649],[x,.15,-.644]],.031,.164,12,8);
    b.coat(iron).box(x,.693,.689,.123,.241,.107,.018);
    b.coat(steel).box(x,.721,.747,.073,.149,.049,.013);
    for (const j of pair) bolt(b,x,.684+j*.086,.763,.016);
    if (!b.lod) {
      b.coat(black,Skin.Rubber).cable([x,1.026,.681],[x+.249,.248,.624],.173,.013,18,9);
      b.coat(0xd4c19c,Skin.Decal,.022,Print.Barcode).panel(x,.882,.734,.194,.122);
    }
  }
}

export function tent(b:Press,k:number) {
  const color=k?0x773e31:0x373b60;
  const {width,depth:d,height}=tentRoof;
  for (const a of pair) for (const s of pair) {
    const x=a*width*.5,z=s*d*.5,h=height-(s>0?.558:0);
    b.coat(iron).box(x,.112,z,.448,.223,.484,.046);
    b.coat(steel).drum(x,h*.5,z,.079,h+.084,16,.016);
    for (const y of [.441,h-.211,h+.107]) union(b,x,y,z,.091,false);
    b.coat(iron,Skin.Rust).link([x,h-.076,z],[x,h-.613,z-s*.115],.127,.127,13);
    b.coat(iron,Skin.Rust).link([x,h-.698,z],[x-a*.853,h+.076,z],.048,.048,11);
    for (const j of pair) bolt(b,x+.171*j,.227,z,.027,true);
  }
  b.local(0,height,tentRoof.z,0,()=>canvas(b,width,d,color,tentRoof.pitch,tentRoof.hem,tentRoof.sag));
  for (const s of pair) {
    b.coat(steel).link([s*width*.5,height,-d*.5],[s*width*.5,height-.55,d*.5],.084,.084,17);
    b.coat(black,Skin.Carbon).cable([s*width*.5,height,-d*.5],[s*width*.5,height-.554,d*.5],.486,.035,24,12);
  }
  b.coat(black,Skin.Rubber).cable([-width*.5,3.146,d*.5],[width*.5,3.16,d*.5],.326,.027,31,11);
  for (let i=0;i<6;i++) {
    const x=(i-2.5)*1.167;
    const dip=.326*(1-Math.pow(2*x/width,2));
    if (i===0||i===5) lantern(b,x,2.809-dip,d*.5,.145,k?0xffbf55:0xff7126);
    else {
      b.coat(iron).drum(x,3.068-dip,d*.5,.067,.151,18,.011);
      b.light(k?0xffbe93:0xe6fcff,5.82).drum(x,2.944-dip,d*.5,.07,.14,20,.027);
    }
  }
}

/** In-tray freight dolly: rusty flat deck, wheel rims, locking tow bar. */
export function dolly(b:Press,k:number) {
  const c=k?0x76969b:0x864a25;
  b.coat(iron,Skin.Rust).box(0,.206,0,1.289,.175,1.911,.046);
  b.coat(c,Skin.Panel).box(0,.302,0,1.241,.051,1.853,.019);
  b.coat(iron).box(0,.813,-.873,1.238,.411,.093,.017);
  b.coat(steel).conduit([[-.513,.209,-.864],[-.513,1.283,-.976],[.529,1.283,-.976],[.529,.196,-.869]],.039,.161,15,8);
  b.coat(black,Skin.Rubber).link([-.318,1.284,-.975],[.312,1.284,-.975],.093,.093,17);
  b.coat(wax,Skin.Decal,.041,Print.Shipment).panel(0,.806,-.821,.819,.369);
  for (const s of pair) for (const a of pair) {
    b.local(.521*s,.101,a*.729,0,()=>{
      b.coat(black,Skin.Rubber).drum(0,0,0,.114,.126,22,.014);
      b.coat(steel).drum(0,0,0,.071,.152,22,.009);
      b.coat(iron).drum(0,0,0,.056,.177,14,.011);
    },0,quarter);
    b.coat(steel).box(.549*s,.154,a*.737,.178,.159,.146,.019);
    bolt(b,.537*s,.331,.855*a,.025,true);
  }
  for (let j=-3;j<=3;j++) {
    b.coat(steel).box(0,.334,j*.224,1.218,.016,.026,.004);
    b.coat(iron,Skin.Rust).box(j*.132,.856,-.891,.061,.712,.045,.012);
  }
  b.coat(mustard,Skin.Caution).box(0,.211,.96,1.062,.107,.018,.006);
}

/** Damaged labels and papers are below pedestrian sole height. Their
 * corners are individually bent toward and away from the water. */
export function gutterLitter(b:Press,k:number) {
  const rng=new Rng(8296+k*29);
  const n=12+k*4;
  for (let j=0;j<n;j++) {
    const r=rng.range(.031,.966),a=rng.range(0,turn);
    b.local(r*Math.cos(a),.019+.003*(j%5),r*Math.sin(a),rng.range(-pi,pi),()=>{
      const w=rng.range(.037,.211),h=w*rng.range(.41,1.441);
      if (j%6===3) {
        b.local(0,.017,0,0,()=>{
          b.coat(j%3?0xb9a269:0x95473a,Skin.Panel,.02).drum(0,0,0,.032,.162,13,.009);
          b.coat(steel).drum(0,.083,0,.026,.013,13,.005);
          b.coat(black).drum(.009,.092,0,.009,.008,9);
        },quarter);
        return;
      }
      const col=rng.pick([0x605854,0x8b8d79,0xa59377,0xa6a391,0xd7c9ac,0x483a31]);
      const a:Point=[-w/2,0,h/2],q:Point=[w/2,.001,h/2],r:Point=[w/2,.004,-h/2],s:Point=[-w/2,.001,-h/2];
      b.coat(col,Skin.Carbon).quad(a,q,r,s,true);
      if (!b.lod) {
        const id=rng.pick([Print.Barcode,Print.Triad,Print.Grid,Print.Danger,Print.Twelve]);
        b.coat(rng.pick([0x121619,0x442222,0x351922,0x742217]),Skin.Decal,0,id)
          .patch(0,.007,0,w*.841,h*.721);
        b.coat(col,Skin.Carbon).tri(s,r,[-w*.541,.023,-h*.621]);
      }
    });
  }
}
