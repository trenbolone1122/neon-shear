/**
 * Habitable openings. The pane plane is local z=0, +Z is outside. These
 * are three-dimensional sets, not cards: the floor, soffit and returns go
 * all the way to the back wall. Furniture has independent depths. At the
 * street the player can see around objects while passing the mullions.
 */
import { Rng } from 'kiln-engine/core';
import { Press,Skin,type Point } from './fabricator';
import { Print } from '../lighting/letterpress';
import { black,coal,copper,enamel,iron,oxide,pair,pi,quarter,seam,steel,turn,wax,zinc } from './hardware';

type InteriorLight={ light:number; wood:number; back:number; accent:number; power:number };
const lights:InteriorLight[]=[
  {light:0xffbd78,wood:0x884333,back:0xbd7b51,accent:0x65cbff,power:.689},
  {light:0xffdfad,wood:0x8b724e,back:0xd6b278,accent:0xff6721,power:.781},
  {light:0xa8f5ff,wood:0x445568,back:0x74a1ac,accent:0x78bfff,power:.716},
  {light:0xffae65,wood:0x8f4b29,back:0x987157,accent:0xff622e,power:.476},
  {light:0x5ebcff,wood:0x364b56,back:0x3c596e,accent:0x57ffd1,power:.411},
  {light:0xff7ebb,wood:0x476036,back:0x7e487c,accent:0x69ffbf,power:.722},
  {light:0xef9538,wood:0x745840,back:0x866341,accent:0xff3d11,power:.286},
  {light:0xff411c,wood:0x654538,back:0xaa442b,accent:0xff3028,power:.366},
  {light:0xb3f2ff,wood:0x496268,back:0x87a3a0,accent:0x42ffb9,power:.401},
  {light:0xffd795,wood:0x864229,back:0xcb956e,accent:0xff376b,power:.577},
  {light:0xff9855,wood:0x602f22,back:0xb45531,accent:0xff396e,power:.981},
  {light:0x6effef,wood:0x456b70,back:0x609c9b,accent:0x75a2ff,power:.369},
];
const dyes=[0x405574,0xc58d65,0xb85d3b,0x956339,0x596961,0x606b7b,0x334579,0x824e31,0x463845,0x8c5474];
const binding=[0xb98954,0xa76c4c,0x716c53,0x548d85,0x4d5d6a,0x756f5d,0xb6adb6,0x79814b,0x58352c];
const made=[0x92432a,0x72553b,0x70443b,0x4a7045,0x40797d,0x858e84];

function soft(b:Press,color:number,power:number) {
  return b.coat(color,Skin.Indoor,power);
}
function tube(b:Press,x:number,y:number,z:number,w:number,t:InteriorLight) {
  b.coat(seam).box(x,y,z,w+.078,.102,.199,.021);
  for(const i of pair) {
    const zz=z+i*.059;
    b.light(t.light,2.89*t.power).link([x-w/2,y-.059,zz],[x+w/2,y-.059,zz],.039,.039,10);
    b.coat(iron).box(x+i*(w*.5-.037),y-.023,z,.04,.127,.224);
  }
}
function pendant(b:Press,x:number,h:number,height:number,z:number,size:number,t:InteriorLight) {
  b.coat(black,Skin.Rubber).drum(x,h-height*.5,z,.012,height,7);
  b.coat(steel).drum(x,h-.03,z,.088,.061,12);
  b.coat(t.wood,Skin.Rust).lathe(x,h-height,z,[
    [0,.124],[.039,.126],[.049,.04],[size*.71,-.012],[size,-.119],
    [size,-.137],[size-.016,-.139],[size*.61,-.033],[.041,.018],[0,.018],
  ],19);
  b.light(t.light,3.74*t.power).lathe(x,h-height,z,[
    [0,-.206],[.039,-.19],[.064,-.153],[.05,-.087],[.021,-.078],[0,-.078],
  ],14);
  b.light(t.light,1.32*t.power).ring(x,h-height-.139,z,size-.039,size,.012,20);
}
/** Delicate leaves are genuinely folded around a midrib. Blades in the
 * window cast different silhouettes when seen along and across the street. */
function fern(b:Press,g:Rng,x:number,y:number,z:number,h:number,light:number) {
  const pot=g.pick([0x714d35,0x4e726f,0x8e8851,0x794530,0xb87842]);
  const r=Math.min(.168,h*.223);
  soft(b,pot,light*.32).lathe(x,y,z,[[0,0],[r*.819,0],[r,r*1.36],[r*1.066,r*1.371],
    [r*1.066,r*1.56],[r*.914,r*1.56],[r*.89,r*1.29],[0,r*1.291]],14);
  b.coat(0x32201b,Skin.Tar).drum(x,y+r*1.354,z,r*.902,r*.069,12);
  for(let i=0;i<12;i++) {
    const angle=(i*.38197%1)*turn,s=Math.sin(angle),c=Math.cos(angle);
    const radius=g.range(.085,.291)*h,height=g.range(.543,1)*h;
    const root:Point=[x,y+r*1.3,z];
    const tip:Point=[x+radius*c,y+height,z+radius*s];
    const mid:Point=[x+radius*c*.69,y+height*.932,z+radius*s*.69];
    const leaf:Point=[x+radius*c*.22,y+height*.573,z+radius*s*.22];
    const side=.072*h;
    b.coat(0x456136).link(root,leaf,.008,.009,5);
    soft(b,g.pick([0x2b713b,0x407848,0x708839,0x254c2d,0x607931]),light*g.range(.186,.82));
    for(const k of pair) {
      const edge:Point=[mid[0]-s*side*k,mid[1]-.061*h,mid[2]+c*side*k];
      b.tri(leaf,edge,mid);b.tri(mid,edge,tip);
      b.tri(mid,edge,leaf);b.tri(tip,edge,mid);
    }
  }
}
function bottle(b:Press,g:Rng,x:number,y:number,z:number,h:number,lit:number) {
  const rad=h*g.range(.102,.214);
  soft(b,g.pick(made),lit).lathe(x,y,z,[
    [0,0],[rad,.012],[rad,.661*h],[rad*.441,h*.81],[rad*.441,h*.95],[0,h*.95],
  ],8);
  soft(b,g.pick(binding),lit*.831).drum(x,y+h*.403,z,rad*1.049,h*.294,8);
  soft(b,0xe2b881,lit).drum(x,y+h*.95,z,rad*.552,.018,8);
}
function paperbacks(b:Press,g:Rng,x:number,y:number,z:number,width:number,height:number,n:number,light:number) {
  const delta=width/n;
  for(let i=0;i<n;i++) {
    const h=g.range(height*.614,height),u=x-width*.5+delta*(i+.5);
    soft(b,g.pick(binding),light*g.range(.189,.732)).box(u,y+h*.5,z,delta-.003,h,g.range(.163,.21));
    if((i&1)===0) soft(b,0xe6cfab,light*.375).box(u,y+h*.7,z+.108,delta*.62,.015,.011);
  }
}
function rack(b:Press,g:Rng,x:number,z:number,w:number,y:number,rows:number,pitch:number,t:InteriorLight,bottles=false) {
  soft(b,0x361e16,t.power*.2).box(x,y+rows*pitch*.5,z-.173,w,rows*pitch+.041,.067);
  for(const s of pair) soft(b,t.wood,t.power*.4).box(x+s*(w*.5-.024),y+rows*pitch*.5,z,.069,rows*pitch+.066,.32);
  for(let i=0;i<=rows;i++) {
    const yt=y+pitch*i;
    soft(b,t.wood,t.power*.63).box(x,yt,z,w+.014,.039,.341);
    if(i===rows) break;
    if(bottles) {
      const n=Math.max(3,Math.floor(w/.171));
      for(let j=0;j<n;j++) if(g.chance(.81)) {
        bottle(b,g,x-w*.5+.112+j*(w-.19)/n,yt+.021,z+g.range(-.033,.087),g.range(.163,pitch-.066),t.power*.551);
      }
      b.light(t.light,t.power*1.361).box(x,yt+.022,z-.132,w-.09,.033,.064);
    } else paperbacks(b,g,x,yt+.021,z,w-.127,pitch-.064,Math.max(5,Math.round(w*10)),t.power);
  }
}
function caseOf(b:Press,g:Rng,x:number,y:number,z:number,width:number,h:number,d:number,power:number) {
  soft(b,g.pick([0x956337,0x795135,0x6c5132,0x625541]),power*.46).box(x,y+h*.5,z,width,h,d,.008);
  soft(b,0xbb9764,power*.51).box(x-width*.129,y+h*.5,z,width*.124,h+.003,d+.006);
  b.coat(wax,Skin.Decal,power*.131,Print.Barcode).panel(x+width*.247,y+h*.54,z+d*.5+.003,width*.246,h*.282);
}
function screen(b:Press,x:number,y:number,z:number,w:number,h:number,t:InteriorLight,k:number,stand=true) {
  b.coat(black,Skin.Carbon).box(x,y,z-.043,w+.046,h+.057,.081,.018);
  const program=[Print.Sound,Print.Relay,Print.Lift,Print.Customs,Print.Rook,Print.Clinic,Print.Fish,Print.Display];
  b.coat(k%2?t.accent:0xffe7db,Skin.Television,t.power*1.821,program[k%8]).panel(x,y,z,w,h);
  if(stand) {
    b.coat(iron).box(x,y-h*.5-.081,z-.046,.091,.196,.077);
    b.coat(seam).box(x,y-h*.5-.167,z-.034,w*.557,.027,.232,.009);
  }
  b.light(t.accent,1.47).box(x+w*.411,y-h*.5-.012,z,.024,.006,.005);
}
function table(b:Press,x:number,y:number,z:number,w:number,d:number,t:InteriorLight,solid=false) {
  soft(b,t.wood,t.power*.456).box(x,y-.038,z,w,.077,d,.018);
  soft(b,t.light,t.power*.123).box(x,y-.024,z+d*.5,.946*w,.009,.011);
  if(solid) {
    soft(b,t.wood,t.power*.293).box(x,(y-.081)*.5,z,w*.968,y-.081,d*.862,.033);
    const n=Math.round(w/.59);
    for(let i=0;i<n;i++) {
      const u=x+w*.947*((i+.5)/n-.5);
      soft(b,t.wood,t.power*.269).box(u,y*.526,z+d*.45,w*.947/n-.018,y-.172,.037);
      b.coat(copper).box(u,y-.196,z+d*.483,.212,.028,.037);
    }
  } else for(const a of pair) for(const s of pair) {
    b.coat(seam).box(x+a*(w*.5-.083),y*.5,z+s*(d*.5-.061),.049,y,.049);
  }
}
function chair(b:Press,x:number,z:number,t:InteriorLight,bar=false) {
  const h=bar?.819:.499;
  b.coat(iron).drum(x,h*.5,z,.039,h,11);
  b.coat(iron).drum(x,.031,z,.175,.054,13,.011);
  b.coat(black,Skin.Rubber).drum(x,h-.024,z,.219,.109,16,.016);
  soft(b,t.wood,t.power*.31).drum(x,h+.017,z,.227,.054,16,.012);
  if(bar) {
    b.coat(steel).ring(x,.283,z,.154,.171,.023,14);
    b.coat(steel).box(x,.282,z,.334,.019,.017);
  } else {
    b.coat(iron).box(x,h+.182,z+.176,.056,.411,.052);
    b.coat(0x1b2633,Skin.Rubber).box(x,h+.401,z+.181,.449,.443,.102,.037);
    b.coat(steel).box(x,h+.409,z+.239,.321,.021,.029);
  }
}
function drape(b:Press,x:number,h:number,w:number,z:number,t:InteriorLight,hand:number) {
  const color=hand<0?t.wood:0x856259;
  const cloth=(i:number,j:number):Point=>{
    const u=i/21,v=j/6;
    const gather=.119*Math.sin(pi*(v+.179));
    return [x+hand*w*u*(1-gather),h*(.088+v*.91)+Math.cos(23*u)*.019,
      z+.053*Math.sin(u*pi*8+.121*v)-.039*v+.047*Math.sin(v*pi)];
  };
  soft(b,color,t.power*.287).cloth(21,6,cloth,w,h).cloth(21,6,cloth,w,h,true);
  for(let j=0;j<7;j++) b.coat(steel).box(x+hand*j*w/6,h-.039,z,.041,.091,.047);
}
function fan(b:Press,x:number,h:number,z:number,r:number,t:InteriorLight) {
  b.coat(seam).drum(x,h-.143,z,.031,.286,9);
  soft(b,t.wood,t.power*.619).drum(x,h-.287,z,.116,.142,14);
  for(let j=0;j<4;j++) b.local(x,h-.289,z,j*pi*.5+.327,()=>{
    soft(b,t.wood,t.power*.413).box(r*.55,0,0,r-.092,.019,.128,.005);
  },.137);
}
function apartment(b:Press,g:Rng,w:number,h:number,d:number,t:InteriorLight) {
  const x=-w*.236,z=-d+.633;
  soft(b,t.wood,t.power*.413).box(x,.243,z,w*.492,.385,1.14,.028);
  soft(b,0xc69a74,t.power*.691).box(x,.498,z,w*.487,.227,1.13,.061);
  soft(b,t.wood,t.power*.54).box(x,.665,z-.491,w*.495,1.276,.109,.031);
  for(const s of pair) soft(b,0xd3b895,t.power*.536).box(x+s*w*.117,.681,z-.235,w*.182,.162,.317,.045);
  soft(b,0x7c4251,t.power*.649).box(x,.594,z+.261,w*.495,.133,.621,.024);
  for(let j=0;j<4;j++) soft(b,0xb68b73,t.power*.473).box(x,.661,z+.271+j*.049,w*.49,.005,.012);
  const wall=-d+.076;
  b.coat(seam).box(x,h*.647,wall,1.409,.88,.061);
  b.coat(0xce9272,Skin.Poster,t.power*.273,Print.Fish).panel(x,h*.647,wall+.036,1.331,.813);
  rack(b,g,w*.329,-d+.262,w*.277,.191,6,.33,t);
  table(b,w*.111,.773,-d+.611,.737,.559,t);
  screen(b,w*.111,1.161,-d+.671,.651,.411,t,5);
  pendant(b,-w*.42,h,.661,-d+.741,.207,t);
  fern(b,g,w*.381,0,-.61,1.127,t.power);
}
function kitchen(b:Press,g:Rng,w:number,h:number,d:number,t:InteriorLight) {
  table(b,-w*.109,.937,-d+.421,w*.737,.763,t,true);
  for(let j=0;j<4;j++) {
    const x=-w*.109+(j-1.5)*w*.183;
    const y=h-.561;
    soft(b,t.wood,t.power*.612).box(x,y,-d+.246,w*.183-.031,.873,.398,.023);
    soft(b,t.back,t.power*.481).box(x,y,-d+.457,w*.183-.091,.777,.034,.009);
    b.coat(copper).box(x+w*.051,y-.28,-d+.497,.111,.032,.041);
  }
  b.light(t.light,t.power*1.391).box(-w*.102,h-1.007,-d+.348,w*.731,.063,.123);
  soft(b,t.back,t.power*.61).box(w*.363,1.082,-d+.411,w*.198,2.131,.663,.036);
  b.coat(iron).box(w*.363,1.598,-d+.762,w*.19,.036,.027);
  b.coat(copper).box(w*.307,1.192,-d+.77,.038,.45,.061);
  const x=w*.016;
  b.coat(steel).conduit([[x,.944,-d+.317],[x,1.246,-d+.317],[x,1.246,-d+.506],[x,1.139,-d+.506]],
    .019,.046,10,3);
  b.coat(black).box(x,.944,-d+.541,.512,.019,.367,.008);
  for(let j=0;j<8;j++) bottle(b,g,-w*.383+.144*j,.951,-d+g.range(.391,.692),g.range(.193,.386),t.power*.763);
  soft(b,copper,t.power*.521).drum(-w*.229,1.062,-d+.566,.149,.191,17);
  b.coat(steel).ring(-w*.229,1.164,-d+.566,.138,.155,.025,17);
  table(b,w*.206,.794,-.52,1.147,.582,t);
  for(let j=0;j<7;j++) soft(b,wax,t.power*.569).drum(w*.173,.818+j*.018,-.531,.128,.021,16);
  fern(b,g,-w*.383,0,-.464,.926,t.power);
  tube(b,.041,h-.107,-d+.886,w*.56,t);
}
function office(b:Press,g:Rng,w:number,h:number,d:number,t:InteriorLight,index:number) {
  rack(b,g,w*.349,-d+.247,w*.258,.24,6,.344,t);
  const y=.842;
  table(b,-w*.136,y,-d+.715,w*.617,.811,t);
  for(const s of pair) {
    const x=-w*.139+s*.539;
    b.local(x,1.323,-d+.701,-s*.221,()=>screen(b,0,0,0,.972,.536,t,index+(s===1?1:2)));
    b.coat(seam).box(x,y+.028,-d+1.022,.461,.041,.172,.016);
    for(let j=0;j<3;j++) b.coat(iron).box(x,y+.051,-d+.974+j*.046,.413,.008,.018);
  }
  b.coat(0x3d4951).box(-w*.113,h*.72,-d+.051,w*.382,.744,.071);
  soft(b,0xbda994,t.power*.49).box(-w*.113,h*.72,-d+.092,w*.378,.68,.019);
  for(let j=0;j<9;j++) soft(b,g.pick(binding),t.power*.416)
    .box(-w*.114+g.range(-.521,.583),h*.724+g.range(-.21,.21),-d+.11,.141,.128,.006);
  chair(b,-w*.111,-d+1.412,t);
  fern(b,g,w*.362,0,-.623,1.544,t.power);
  // Side-wall dispatch display and ticket printer can be seen obliquely
  // from the stairs, where the desk itself passes behind the mullions.
  b.local(-w*.5+.189,1.773,-.874,quarter-.155,()=>{
    b.coat(seam,Skin.Rubber).box(0,0,-.094,.746,.436,.189);
    screen(b,0,0,0,1.272,.716,t,2,false);
    b.light(t.accent,1.933).box(.064,-.396,0,.933,.014,.012);
  });
  soft(b,t.wood,t.power*.616).box(-w*.34,.944,-.329,w*.282,.063,.497,.013);
  soft(b,steel,t.power*.498).box(-w*.335,1.128,-.347,.484,.302,.346,.027);
  b.coat(seam,Skin.Rubber).box(-w*.333,1.143,-.166,.419,.076,.019);
  for(let j=0;j<4;j++) soft(b,wax,t.power*.684).box(-w*.332+j*.003,1.153-j*.006,-.119,.293,.007,.109);
  b.light(t.accent,2.53).box(-w*.297,1.211,-.169,.089,.027,.021);
  b.coat(coal,Skin.Rubber).cable([-w*.383,1.283,-.392],[-w*.461,1.824,-.883],.297,.016,13,7);
  tube(b,-w*.143,h-.172,-d+.843,1.796,t);
  tube(b,w*.312,h-.131,-d+.96,.797,t);
}
function repair(b:Press,g:Rng,w:number,h:number,d:number,t:InteriorLight) {
  table(b,-.22,.914,-d+.636,w*.763,.843,t,true);
  soft(b,t.wood,t.power*.59).box(-.16,1.687,-d+.111,w*.689,1.391,.121);
  for(let i=0;i<8;i++) {
    const x=-.19+(i-3.5)*w*.077,y=g.range(1.671,2.001);
    b.coat(iron).link([x,y,-d+.202],[x-.096,y-.463,-d+.213],.048,.051,8);
    b.coat(g.pick(made)).link([x-.047,y-.25,-d+.207],[x-.096,y-.475,-d+.213],.077,.073,9);
    b.local(x,y,-d+.216,0,()=>b.coat(steel).ring(0,0,0,.042,.072,.041,10),quarter);
  }
  const x=w*.161;
  b.coat(steel).box(x,1.068,-d+.717,.614,.298,.352,.051);
  b.coat(iron).drum(x,1.57,-d+.631,.061,1.317,12);
  b.coat(oxide).box(x,2.07,-d+.793,.372,.307,.516,.036);
  b.coat(steel).drum(x,1.777,-d+.968,.047,.39,9);
  for(let j=0;j<3;j++) caseOf(b,g,.682-j*.711,0,-.431,.636,g.range(.33,.657),.597,t.power);
  pendant(b,-.92,h,.381,-d+.671,.323,t);
}
function servers(b:Press,g:Rng,w:number,h:number,d:number,t:InteriorLight) {
  for(let j=0;j<4;j++) {
    const x=(j-1.5)*w*.217,z=-d+.647+g.range(0,.412),width=w*.2;
    soft(b,iron,t.power*.29).box(x,h*.45,z,width,h*.879,.69,.032);
    for(let i=0;i<13;i++) {
      const y=.193+i*h*.061;
      b.coat(i%2?black:seam).box(x,y,z+.374,width-.082,h*.059,.072);
      b.coat(steel,Skin.Slats).panel(x+width*.089,y,z+.412,width*.592,h*.048);
      if(g.chance(.782)) b.light(g.chance(.72)?t.accent:0xff8011,g.range(.633,2.365))
        .box(x-width*.304,y,z+.416,.063,.013,.007);
    }
    b.coat(coal,Skin.Rubber).cable([x-.191,h-.087,-d+.481],[x+.19,h-.495,z+.388],.267,.024,15,7);
  }
  tube(b,-.143,h-.13,-.512,1.497,t);
}
function greenhouse(b:Press,g:Rng,w:number,h:number,d:number,t:InteriorLight) {
  for(let i=0;i<3;i++) {
    const y=.271+i*.753;
    b.coat(iron).box(0,y,-d+.687,w-.187,.082,.91,.026);
    for(let j=0;j<6;j++) {
      const x=(j-2.5)*w*.145;
      fern(b,g,x,y+.046,-d+g.range(.582,.962),g.range(.379,.65),t.power);
    }
    b.light(i===1?t.light:t.accent,t.power*1.537).box(0,y+.67,-d+.846,w-.081,.033,.166);
  }
  for(let j=-1;j<=1;j++) b.coat(enamel).box(j*w*.447,h*.5,-d+1.128,.073,h,.069);
  fern(b,g,-w*.287,0,-.453,1.46,t.power);
  drape(b,w*.49,h,.369,-.19,t,-1);
}
function storage(b:Press,g:Rng,w:number,h:number,d:number,t:InteriorLight) {
  for(let i=0;i<3;i++) {
    const y=.169+i*.774;
    b.coat(iron).box(0,y,-d+.603,w-.259,.091,.901);
    for(let j=0;j<5;j++) caseOf(b,g,w*.175*(j-2),y+.052,-d+.649,w*.161,g.range(.217,.619),.608,t.power);
  }
  for(let j=-1;j<=1;j++) b.coat(oxide).box(j*w*.454,h*.5,-d+1.084,.089,h,.079);
  caseOf(b,g,w*.213,0,-.624,.871,.622,.723,t.power);
  caseOf(b,g,w*.241,.622,-.677,.594,.53,.541,t.power);
  tube(b,0,h-.212,-d+.619,1.713,t);
}
function serviceWay(b:Press,w:number,h:number,d:number,t:InteriorLight,stairs:boolean) {
  soft(b,t.wood,t.power*.592).box(0,.619,-d+.043,w,1.212,.076);
  if(stairs) {
    const n=14;
    for(let j=0;j<n;j++) {
      const x=((j+.5)/n-.5)*w,y=j*h/n;
      soft(b,steel,t.power*.437).box(x,y,-d*.47,w/n+.01,.096,d*.517);
      b.coat(iron).box(x,y+h/n*.5,-d*.449,w/n,h/n,.108);
      b.coat(seam).box(x,y+.497,-d*.209,.029,1.02,.036);
      if(j%4===2) b.light(t.light,.729).box(x,y-.04,-d*.212,w/n,.021,.031);
    }
    b.coat(iron).link([-w*.5,.943,-d*.207],[w*.5,h+.943,-d*.207],.065,.065,9);
  } else {
    for(const j of pair) {
      const x=w*.253*j;
      b.coat(black).box(x,1.133,-d+.083,1.152,2.266,.103);
      soft(b,t.wood,t.power*.641).box(x,1.11,-d+.153,1.056,2.197,.086);
      b.coat(seam).box(x,1.618,-d+.208,.726,.539,.031);
      soft(b,t.back,t.power*.291).box(x,1.618,-d+.229,.678,.469,.023);
      b.coat(copper).box(x+.316,.943,-d+.24,.169,.036,.116);
      b.light(t.accent,1.137).box(x,2.423,-d+.123,.341,.106,.101);
    }
  }
  tube(b,-w*.19,h-.217,-d*.51,w*.436,t);
}
function store(b:Press,g:Rng,w:number,h:number,d:number,t:InteriorLight,bar:boolean) {
  for(const s of pair) rack(b,g,s*w*.226,-d+.279,w*.437,.46,5,.364,t,bar||s>0);
  table(b,0,1.119,-.915,w*.918,.64,t,true);
  for(let i=0;i<8;i++) {
    const x=(i-3.5)*w*.089;
    if(bar||i%3) bottle(b,g,x,1.121,-.89+g.range(-.19,.21),g.range(.141,.363),t.power);
  }
  if(bar) {
    for(let j=-1;j<=1;j++) {
      pendant(b,j*w*.312,h,j?.732:.587,-1.056,.226,t);
      chair(b,j*w*.296,-.319,t,true);
    }
    fan(b,.273,h,-d*.701,.46,t);
  } else {
    screen(b,w*.294,1.472,-.867,.55,.321,t,2);
    tube(b,.072,h-.167,-1.137,w*.661,t);
    fern(b,g,-w*.331,1.121,-.897,.668,t.power);
  }
}
function laundry(b:Press,g:Rng,w:number,h:number,d:number,t:InteriorLight) {
  for(let j=0;j<4;j++) for(let i=0;i<2;i++) {
    const x=w*.22*(j-1.5),y=.561+i*1.038,z=-d+.509;
    soft(b,0x7c9b9d,t.power*.561).box(x,y,z,w*.21,1.009,.731,.039);
    b.coat(iron).box(x,y+.314,z+.37,w*.179,.153,.026,.006);
    b.light(t.accent,.733).box(x-.126,y+.311,z+.392,.162,.044,.026);
    b.local(x,y-.092,z+.391,0,()=>{
      b.coat(steel).ring(0,0,0,.221,.299,.089,21);
      b.coat(black,Skin.Glass).drum(0,0,0,.244,.053,21);
      soft(b,0x438594,t.power*.372).ring(0,.031,0,.179,.209,.019,21);
    },quarter);
  }
  lineDry(b,0,h*.829,-.426,w*.794,g.int(1,9));
  tube(b,.341,h-.143,-d*.472,w*.461,t);
}
/** Sag is part of the rail height so clips and clothes meet at their
 * attachment points. Two sides of each folded garment use different dye. */
export function lineDry(b:Press,x:number,y:number,z:number,w:number,k:number) {
  const g=new Rng(221+k).fork('wash');
  const curve=(u:number)=>y-.133*4*u*(1-u);
  b.coat(coal,Skin.Rubber).cable([x-w*.5,y,z],[x+w*.5,y,z],.133,.012,13,7);
  const n=Math.max(2,Math.floor(w/.731));
  for(let j=0;j<n;j++) {
    const center=(j+.5)/n;
    const width=g.range(.46,.879)*w/n;
    const h=g.range(.462,1.073);
    const form=(i:number,v:number):Point=>{
      const u=i/9,t=v/5,l=center+(u-.5)*width/w;
      return [x+(l-.5)*w+t*.101,curve(l)-h*t+Math.sin(u*11)*.023*t,
        z+Math.sin(u*pi*6+t*.89)*(.017+.038*t)-t*t*.098];
    };
    const c=g.pick(dyes);
    b.coat(c,Skin.Carbon,.079).cloth(9,5,form,width,h).cloth(9,5,form,width,h,true);
    for(const i of [1,8]) {
      const pt=form(i,0);
      b.coat(0xa77852,Skin.Rust).box(pt[0],pt[1],z,.029,.092,.043);
    }
  }
}
export function livedIn(b:Press,x:number,y:number,z:number,w:number,h:number,d:number,code:number) {
  const type=code%12,s=lights[type],g=new Rng(17471+code).fork('fixtures');
  const factor=code%5===0&&type!==10?.374:code%3===0?.741:1;
  const t={...s,power:s.power*factor};
  b.local(x,y,z,0,()=>b.interior(w,h,d,type,()=>{
    soft(b,t.back,t.power*.67).box(0,h*.5,-d-.071,w+.09,h+.043,.136);
    soft(b,t.wood,t.power*.31).box(0,-.043,-d*.5,w+.09,.089,d+.033);
    soft(b,t.back,t.power*.45).box(0,h+.038,-d*.5,w+.09,.081,d+.031);
    for(const sign of pair) {
      soft(b,t.back,t.power*.417).box(sign*(w*.5+.041),h*.5,-d*.5,.089,h,d+.031);
      soft(b,t.wood,t.power*.218).box(0,h*.5+sign*(h*.5-.079),-d+.024,w,.156,.063);
    }
    for(let u=-w*.5+.514;u<w*.5-.07;u+=.584) soft(b,t.wood,t.power*.223).box(u,h*.5,-d+.008,.014,h,.032);
    if(type===0) apartment(b,g,w,h,d,t);
    if(type===1) kitchen(b,g,w,h,d,t);
    if(type===2) office(b,g,w,h,d,t,code);
    if(type===3) repair(b,g,w,h,d,t);
    if(type===4) servers(b,g,w,h,d,t);
    if(type===5) greenhouse(b,g,w,h,d,t);
    if(type===6) storage(b,g,w,h,d,t);
    if(type===7||type===8) serviceWay(b,w,h,d,t,type===7);
    if(type===9||type===10) store(b,g,w,h,d,t,type===10);
    if(type===11) laundry(b,g,w,h,d,t);
    if([0,1,2,8].includes(type)) {
      drape(b,w*.493,h,g.range(.321,.781),-.239,t,-1);
      if(type===0) drape(b,-w*.489,h,.312,-.154,t,1);
    }
    for(let j=0;j<(type===3||type===4?4:1);j++) {
      const p=-d+.213+j*.114;
      b.coat(j%2?iron:copper).link([-w*.5,h-.143,p],[w*.5,h-.143,p],.076,.076,9);
    }
  }));
}
