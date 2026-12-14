/**
 * Above the intake the old pumping yard has become a public bath and
 * plant nursery. Water still carries down both sides of the walk. The
 * stone shoes, glazed eaves and copper downpipes make this leg of the
 * chase recognisable even when the trees are behind the player's back.
 *
 * Site space is measured toward the exit. Kit space uses the ordinary
 * +Z out of the facade convention. Each occupied face has a matching
 * compound solid down to its foundation; none is a camera-facing card.
 */
import {at, type District,type Section,type Placement} from './blueprint';
import {Press,Skin,type Point} from './fabricator';
import {Print} from '../lighting/letterpress';
import {black,bolt,bolts,coal,copper,display,enamel,hatch,iron,lamp,oxide,pair,quarter,
  railRun,riser,rust,seam,steel,turn,union,wax,zinc} from './hardware';
import {blade,locate,part,relative,setPiece,stack} from './landing';
import {lightbox} from './signs';
import {livedIn} from './tenants';
import {row} from './saffron-kit';
import {rail,tower} from './airwell';
import {bundle,layConduit} from './suspension';
import {Street} from './street-life';
import {fixture} from './fixtures';

const porcelain=0xa5c3c2,cobalt=0x254667,glaze=0x2f6372,teal=0x4ffdee;
const sap=0x9a332b,elm=0x5c312e,brass=0xbb7c3c,slate=0x172630,stone=0x70676a;
const peony=0xff589b,ivory=0xffcd90,blush=0xff9797;
const words=[9,14,18],beams=[0x611f23,0x235866,0x633041],wash=[ivory,teal,blush];

/** Tile locations are samples of a single eave. The shallow pitch near
 * the gutter and the high return at each corner continue through the
 * rafters, verge, end disks and actual rain chain fixing. */
function eave(u:number,v:number,offset=0):Point {
  const edge=u*u*u*u;
  const x=u*(3.727+.144*v);
  const y=5.812-.821*v-.24*Math.sin(v*Math.PI)+.356*edge*(.416+.584*v);
  return [x,y+offset,-.438+2.781*v];
}

function canopy(b:Press,k:number) {
  const cold=[0x2f4557,0x396764,0x463745][k];
  const n=b.lod===2?8:b.lod?16:32;
  const m=b.lod?4:8;
  for(let i=0;i<n;i++) {
    const a=2*i/n-1,c=2*(i+1)/n-1;
    for(let j=0;j<m;j++) {
      const u=j/m,v=(j+1)/m;
      const tint=(i+j*3)%7===0?0x546770:cold;
      b.coat(tint,Skin.Ceramic).quad(eave(a,u),eave(a,v),eave(c,v),eave(c,u));
      b.coat(i%3?elm:beams[k],Skin.Rust).quad(eave(a,u,-.176),
        eave(c,u,-.176),eave(c,v,-.176),eave(a,v,-.176));
      if(!b.lod) {
        b.coat(i%2?glaze:slate,Skin.Ceramic).link(eave(a,u,.031),eave(a,v,.031),.098,.098,9);
        if(j) b.coat(0x1f3444,Skin.Ceramic).link(eave(a,u,.012),eave(c,u,.012),.017,.017);
      }
    }
    b.coat(beams[k],Skin.Rust).quad(eave(a,1),eave(a,1,-.179),eave(c,1,-.179),eave(c,1));
    b.coat(oxide,Skin.Rust).link(eave(a,1,-.174),eave(c,1,-.174),.129,.115,8);
    b.coat(cobalt,Skin.Ceramic).link(eave(a,0,.091),eave(c,0,.091),.319,.319,10);
    b.light(wash[k],1.777).link(eave(a,.966,-.226),eave(c,.966,-.226),.037,.031);
    if(i%2===0 || !!b.lod) {
      const [x,y,z]=eave((a+c)*.5,1);
      if(!b.lod)b.local(x,y-.067,z+.022,0,()=>{
        b.coat(slate,Skin.Ceramic).drum(0,0,0,.132,.143,16);
        b.coat(brass).ring(0,.077,0,.089,.118,.021,15);
        b.coat(cobalt).drum(0,.087,0,.081,.019,13);
        b.coat(wax,Skin.Mark).drum(0,.104,0,.032,.017,5);
      },quarter);
      b.coat(elm,Skin.Rust).link(eave((a+c)*.5,0,-.253),eave((a+c)*.5,.981,-.299),.131,.12);
    }
  }
  for(const s of pair) {
    const profile:Point[]=[];
    for(let i=0;i<=m;i++)profile.push(eave(s,i/m,.097));
    b.coat(cobalt,Skin.Ceramic).tube(profile,.141,b.lod?7:15);
    b.coat(brass,Skin.Rust).tube(profile.map(([x,y,z])=>[x,y+.128,z]),.031,b.lod?6:10);
    const [x,y,z]=eave(s,1,.059);
    b.coat(oxide,Skin.Rust).link([x,y,z],[x+s*.02,y+.367,z+.157],.131,.131,10);
    b.coat(brass).drum(x+s*.02,y+.398,z+.137,.099,.123,11);
    for(let i=0;i<m;i++)b.coat(cobalt,Skin.Ceramic)
      .link(eave(s,i/m,-.084),eave(s,(i+1)/m,-.084),.203,.191);
    if(b.lod)continue;
    b.coat(iron,Skin.Rust).cable([s*3.481,4.342,.672],[s*3.471,5.077,2.181],.719,.036,15,8);
    b.coat(0x283136,Skin.Rubber).cable([s*3.44,4.411,.672],[s*3.471,5.077,2.181],.548,.023,17,6);
    // The slightly pitched conductor links this corner to a clay cistern.
    for(let j=0;j<18;j++) {
      const y0=4.892-j*.214;
      b.coat(j%2?brass:oxide,Skin.Rust).lathe(s*3.576,y0,1.839,[
        [.013,-.089],[.041,-.082],[.067,-.036],[.076,.04],[.067,.049],[.047,-.029],[.019,-.056]],10);
      b.coat(copper).drum(s*3.576,y0-.093,1.839,.01,.263,7);
    }
    b.coat(glaze,Skin.Ceramic).lathe(s*3.576,.33,1.839,[
      [0,0],[.17,0],[.221,.044],[.269,.281],[.253,.469],[.196,.531],[.206,.622],[.231,.643],
      [.231,.692],[.173,.692],[.168,.643],[.163,.539],[.208,.446],[.221,.244],[.111,.043],[0,.044]],24);
    b.coat(zinc,Skin.Ceramic).ring(s*3.576,.979,1.839,.194,.243,.053,20);
    b.coat(0x326571,Skin.Glass,.202).drum(s*3.576,.901,1.839,.164,.021,19);
  }
}

/** Screen slats mask the recessed return only. Through the wide central
 * aperture the theatre of each shop is real, lit interior geometry. */
function window(b:Press,x:number,y:number,w:number,k:number,side:number) {
  const h=2.677;
  const room=[9,5,7][k]+(side>0?12:0);
  if(!b.lod) {
    livedIn(b,x,y,.061,w,h,2.489,room);
    b.glaze(x,y+h*.5,.123,w-.009,h-.039);
  } else {
    b.coat(slate,Skin.Rubber).box(x,y+h*.5,-.113,w,h,.231);
    b.coat(cobalt,Skin.Room,.97,room).panel(x,y+h*.5,.114,w,h);
  }
  for(const s of pair) {
    b.coat(beams[k],Skin.Rust).box(x+s*w*.5,y+h*.5,.146,.141,h+.151,.241,.016);
    b.coat(oxide,Skin.Rust).box(x,y+h*(s<0?0:1),.137,w,.193,.237,.018);
  }
  const start=x-side*w*.5;
  const bars=b.lod===2?3:7;
  for(let j=0;j<bars;j++) {
    const a=start+side*(j+.5)*w/bars;
    b.coat(j===0?brass:elm).box(a,y+h-.257,.266,.039,.452,.057,.009);
    if(j>=3)continue;
    b.coat(elm,Skin.Rust).box(a,y+h*.481,.218,.059,h-.111,.057,.007);
    if(!b.lod) {
      for(let p=0;p<4;p++)b.coat(steel,Skin.Rust).box(a,y+.378+p*.393,.19,w/bars,.036,.047);
    }
  }
  b.coat(beams[k],Skin.Rust).box(x,y+h-.513,.239,w,.093,.124,.016);
  b.coat(steel,Skin.Ceramic).box(x,y-.048,.271,w+.171,.177,.376,.029);
  if(b.lod===2)return;
  // Enamel shutter slides over a small part of a different opening.
  const u=x+side*(w*.5-.239);
  b.coat(porcelain,Skin.Ceramic).box(u,y+h*.5,.312,.471,h-.082,.118,.012);
  b.coat(k===0?0x80352e:cobalt,Skin.Decal,.034,Print.Service).panel(u,y+.853,.381,.423,.257);
  b.coat(seam,Skin.Rubber).box(u-.127*side,y+1.211,.371,.092,.271,.014);
  if(!b.lod) {
    b.coat(brass).conduit([[u-.127*side,y+1.113,.382],[u-.127*side,y+1.113,.456],
      [u-.127*side,y+1.312,.456],[u-.127*side,y+1.312,.382]],.012,.033,9,4);
    b.coat(0x523729,Skin.Streak,0,k*21+side).panel(u,y+.633,.377,.383,.831);
  }
}

/** 7.8 m repeat, 6.3 m to the base of the upper tenement. */
export function bathPavilion(b:Press,k:number) {
  const tint=wash[k];
  const ceramic=[0xc6bab3,0xb4cacf,0xbbafaf][k];
  b.coat(stone,Skin.Facade).box(0,.119,.067,7.777,.243,4.031,.038);
  b.coat(black,Skin.Rubber).box(0,.265,.101,7.776,.091,4.011,.01);
  b.coat(ceramic,Skin.Ceramic).box(0,.319,.055,7.79,.093,4.12,.019);
  b.coat(cobalt,Skin.Facade).box(0,5.436,-.369,7.764,1.713,.997,.058);
  b.coat(beams[k],Skin.Rust).box(0,3.991,-.331,7.752,1.386,.991,.06);
  b.coat(ceramic,Skin.Ceramic).box(0,.551,-.177,7.721,.409,.678,.047);
  b.coat(black).box(0,2.075,-2.517,7.741,3.922,.314);
  for(const s of pair) {
    b.coat(iron,Skin.Facade).box(s*3.642,2.196,-1.166,.501,3.827,2.697,.038);
    window(b,s*1.743,.731,3.318,k,s);
    const x=s*3.326;
    b.coat(beams[k],Skin.Rust).drum(x,2.553,.677,.21,4.617,16);
    b.coat(oxide).drum(x,.672,.677,.297,.647,16);
    for(const v of [1.019,3.912,4.179,4.373]) {
      b.coat(brass,Skin.Rust).ring(x,v,.677,.199,.249,.079,16);
      b.coat(seam,Skin.Rubber).ring(x,v-.063,.677,.199,.232,.047,16);
    }
    for(let j=0;j<3;j++) {
      const y=4.29+j*.163;
      b.coat([elm,brass,beams[k]][j],Skin.Rust).box(x,y,.821,.617+j*.308,.161,1.129+j*.337,.029);
      b.coat(beams[k]).box(x,y+.049,.847,.419,.114,1.432+j*.398,.018);
    }
    b.coat(iron,Skin.Rust).link([x,3.293,.697],[x,4.662,1.873],.158,.149);
    b.coat(steel,Skin.Rust).box(s*3.592,.385,1.836,.549,.137,.551,.033);
    b.coat(cobalt,Skin.Ceramic).box(s*2.638,4.035,.29,1.491,1.041,.497,.048);
    b.coat(oxide,Skin.Rust).box(s*2.638,4.073,.562,1.347,.931,.089,.025);
    b.coat(brass,Skin.Decal,.098,k===2?Print.Grid:Print.Fish).panel(s*2.638,4.035,.62,1.199,.674);
    if(b.lod)continue;
    for(let i=0;i<7;i++) {
      const u=s*(.256+.472*i);
      const c=(i+k*3)%7;
      b.coat(c===2?glaze:c===5?cobalt:ceramic,Skin.Ceramic).box(u,.563,.224,.458,.287,.166,.018);
      if(c===2||c===5)b.coat(0x37221e,Skin.Streak,0,i+k).panel(u,.558,.314,.423,.287);
    }
    for(let j=0;j<2;j++) {
      const y=2.647+j*.144;
      b.coat(j===1?coal:copper,Skin.Rust).conduit([[x,.45,.809],[x,y,.809],[x-s*.607,y,.809],
        [x-s*.607,y+.63,.809]],.036,.113,9,4);
    }
    bolts(b,s*2.645,4.035,.632,.567,.368,.019);
  }
  lightbox(b,words[k],0,4.088,.427,3.669,1.187,tint,2.971,k===1);
  b.coat(steel,Skin.Rust).box(0,3.441,.648,7.392,.091,.178,.021);
  b.light(tint,1.979).box(0,3.398,.766,6.391,.031,.029);
  if(!b.lod) {
    lamp(b,1.361,3.278,.633,1.817,tint,2.911,true);
    b.coat(0x3b302b,Skin.Streak,0,93+k).panel(-1.112,5.021,.144,3.369,1.146);
    b.coat(0xbcac9c,Skin.Decal,.017,Print.Serial).panel(1.554,5.617,.149,1.382,.381);
    b.coat(black,Skin.Rubber).cable([-3.202,4.578,.553],[3.067,4.481,.497],.326,.036,16,8);
  }
  canopy(b,k);
}

/** Lacquered, double-return garden screen. Individual bars and a ring of
 * slotted metal align with the pickets of the parapet below, while a low
 * strip of reflected light reveals the lettered sill. */
export function reflectionScreen(b:Press,k:number) {
  const shade=beams[k],tint=wash[k];
  b.coat(stone,Skin.Facade).box(0,.164,0,4.202,.327,.679,.063);
  b.coat(cobalt,Skin.Ceramic).box(0,.332,0,4.147,.111,.719,.038);
  b.coat(oxide,Skin.Rust).box(0,1.641,0,4.179,.146,.339,.038);
  b.coat(iron,Skin.Rust).box(0,1.734,0,4.249,.097,.422,.022);
  b.light(tint,1.941).box(0,1.767,.218,3.416,.032,.043);
  for(const s of pair) {
    b.coat(shade,Skin.Rust).box(s*1.973,.984,0,.19,1.302,.272,.032);
    b.coat(brass).box(s*1.973,1.881,0,.148,.237,.149,.049);
    b.coat(glaze,Skin.Ceramic).box(s*1.779,.189,.352,.569,.253,.073,.018);
    b.coat(wax,Skin.Decal,.065,Print.Grid).panel(s*1.779,.192,.397,.41,.165);
    for(let j=0;j<7;j++) {
      const x=s*(.681+j*.185);
      b.coat(j%3===0?brass:shade,Skin.Rust).box(x,.986,.047,.058,1.179,.066,.011);
      if(j%2===0&&!b.lod) {
        const v=j%4===0?.728:1.269;
        b.coat(iron).link([x-s*.183,v,.117],[x,v+.171,.117],.043,.031);
        b.link([x,v+.171,.117],[x+s*.183,v,.117],.043,.031);
      }
    }
  }
  b.local(0,.968,0,0,()=>{
    b.coat(shade,Skin.Rust).ring(0,0,0,.488,.598,.173,32);
    b.coat(brass).ring(0,.083,0,.471,.517,.053,28);
  },quarter);
  for(let i=0;i<5;i++)b.local(0,.967,.076,0,()=>{
    b.coat(glaze,Skin.Ceramic).link([0,.044,0],[-.119,.271,0],.062,.044);
    b.link([-.119,.271,0],[-.072,.416,0],.054,.043);
    b.link([-.072,.416,0],[0,.382,0],.051,.044);
    b.link([0,.382,0],[.072,.416,0],.051,.044);
    b.link([.072,.416,0],[.119,.271,0],.054,.043);
    b.link([.119,.271,0],[0,.044,0],.062,.044);
    b.coat(brass).link([0,.382,.026],[0,.513,.026],.041,.029);
  },0,i*turn/5);
  b.local(0,.967,.119,0,()=>b.coat(brass).drum(0,0,0,.106,.117,8),quarter);
}

/** Slender steel wind instrument on the roof. A second ring of copper
 * reeds is physically shorter, giving the skyline an uneven edge. */
export function porcelainChimney(b:Press,k:number) {
  const tint=wash[k];
  b.coat(iron,Skin.Rust).box(0,.109,0,4.12,.218,2.361,.062);
  b.coat(oxide,Skin.Rust).box(0,.521,0,3.915,.738,1.747,.041);
  b.coat(slate,Skin.Slats).box(0,.513,.912,3.686,.641,.067,.013);
  b.coat(brass,Skin.Decal,.077,Print.Vent).panel(.054,.532,.962,1.721,.516);
  for(let i=0;i<7;i++) {
    const x=(i-3)*.539,y=2.891+((i*9+k*13)%7)*.881,z=i%2?.528:-.284;
    b.coat(i%3===1?glaze:porcelain,Skin.Ceramic).drum(x,.743+y*.5,z,.218,y,16);
    b.coat(iron,Skin.Rust).drum(x,y+.779,z,.266,.487,16);
    b.light(i%4===0?0xff6e44:tint,2.343).ring(x,y+.846,z,.243,.275,.091,16);
    b.coat(oxide,Skin.Rust).ring(x,y+1.031,z,.181,.269,.063,15);
    b.coat(black).drum(x,y+1.024,z,.184,.031,15);
    if(b.lod)continue;
    for(let j=1;j<y;j++)b.coat(i%2?copper:steel).ring(x,.731+j,z,.216,.246,.114,16);
    b.coat(copper,Skin.Rust).link([x,.719,z+.266],[x,y+.543,z+.266],.043,.043,9);
  }
}

function frontage(w:District,q:Section,side:number,station:number,offset:number,k:number,count:number,datum=0) {
  const yaw=-side*quarter,x=side*offset;
  // Place the furnished ground level in front of the same deep core
  // as the occupied flats, with the open rear plane behind every room.
  stack(w,q,side,station,offset,-1,count,5+k,true,datum+6.3);
  const site=locate(q,x,datum,station,yaw);
  const shop=setPiece(w,q,site,'bathPavilion',k,wash[k],[0,2.395,-.247,7.753,4.181,1.149]);
  part(w,shop,[0,.175,0,7.769,.351,4.027]);
  part(w,shop,[0,5.368,-.314,7.774,1.861,1.071]);
  part(w,shop,[0,5.096,1.123,7.622,.591,2.429]);
  part(w,shop,[0,4.046,.437,3.862,1.366,.631],'sign');
  for(const t of pair) {
    part(w,shop,[t*3.327,2.391,.679,.453,4.711,.459],'pipe').shape='drum';
    part(w,shop,[t*3.57,.676,1.84,.549,.708,.549],'pipe').shape='drum';
    part(w,shop,[t*3.576,2.833,1.839,.117,3.931,.117],'pipe').shape='drum';
  }
  const c=wash[k];
  w.spill(q,x-side*1.829,datum+3.856,station,c,32.771,9.376);
  w.emitter(q,'rainSheet',x-side*2.293,datum+4.783,station,c,1.283);
  const crown=6.3+count*4.2;
  if((count+k)%3!==1) {
    const p=setPiece(w,q,relative(shop,0,crown+.489,-2.012),'porcelainChimney',k,c,[0,.447,0,4.12,.894,2.359]);
    for(let i=0;i<7;i++) {
      const y=2.891+((i*9+k*13)%7)*.881;
      part(w,p,[(i-3)*.539,.941+y*.5,i%2?.528:-.284,.486,y+.34,.491],'pipe').shape='drum';
    }
    w.emitter(q,'steam',x+side*2.17,datum+crown+6.917,station,0xe8daca,2.527);
  }
}

/** Heater wells suspended below the public walks. Their upper glazed
 * shoulders, sight columns, radial ribs and thermometer are readable
 * from a landing; the under-slung accumulator is visible in free fall.
 * The upper and lower models are one assembly with one collision owner. */
export function teaAccumulator(b:Press,k:number) {
  const heat=k?0xff954d:0x7ff6f3;
  const metal=k?brass:steel,paint=k?sap:cobalt;
  const n=b.lod?32:72;
  b.coat(iron,Skin.Rust).lathe(0,0,0,[[0,-8.521],[.433,-8.511],[.669,-8.321],
    [.719,-7.346],[.834,-7.269],[.837,-6.995],[1.129,-6.317],[1.164,-5.888],
    [1.197,.817],[1.146,1.669],[1.026,2.773],[.859,2.972],[.069,3.16],[0,3.16]],n);
  b.coat(porcelain,Skin.Ceramic).lathe(0,0,0,[[1.135,-.779],[1.267,-.626],
    [1.269,-.416],[1.199,-.264],[1.229,.679],[1.291,.833],[1.272,.994],
    [1.223,1.077],[1.126,1.932],[1.063,2.376],[1.087,2.521],[1.042,2.733],
    [.872,2.864],[.431,3.037],[.41,3.227]],n);
  for(const h of [-6.411,-5.832,-3.811,-1.82,-.731,.977,2.233]) {
    const r=h< -6?1.149:h>2?1.13:1.27;
    b.coat(paint,Skin.Rust).ring(0,h,0,r-.182,r+.073,.229,n);
    b.coat(metal).ring(0,h+.073,0,r+.021,r+.097,.061,n);
    b.coat(coal,Skin.Rubber).ring(0,h-.122,0,r-.033,r+.049,.027,n);
    if(!b.lod&&h> -4)for(let j=0;j<16;j++) {
      const theta=(j+.567)*turn/16;
      bolt(b,(r+.046)*Math.sin(theta),h+.114,(r+.046)*Math.cos(theta),.024,true);
    }
  }
  b.coat(steel,Skin.Serrated).ring(0,3.087,0,.384,.599,.389,n);
  b.coat(black).drum(0,3.289,0,.393,.066,n);
  b.light(heat,2.734).ring(0,3.194,0,.583,.62,.092,n);
  b.light(heat,1.873).ring(0,1.921,0,1.107,1.179,.149,n);
  b.light(heat,1.167).ring(0,-1.652,0,1.184,1.243,.088,n);
  b.light(heat,1.549).ring(0,-5.672,0,1.171,1.247,.077,n);
  for(let j=0;j<8;j++) {
    const out=j%2;
    b.local(0,0,0,(j+.5)*turn/8,()=>{
      b.coat(iron,Skin.Rust).box(0,-3.289,1.173,.213,5.831,.252,.037);
      b.coat(metal,Skin.Rust).link([0,-6.091,1.307],[0,-.547,1.349],.137,.137,12);
      b.coat(black).box(0,.413,1.257,.279,2.178,.164,.028);
      b.coat(metal,Skin.Rust).conduit([[0,-.239,1.201],[0,-.239,1.446],[0,1.912,1.446],
        [0,2.239,1.212]],.074,.137,17,6);
      if(out) {
        b.coat(iron).box(0,.819,1.481,.291,1.339,.132,.04);
        b.light(heat,2.881).box(0,.817,1.559,.117,1.133,.047,.013);
        for(let h=0;h<7;h++)
          b.coat(steel).box(0,.337+.164*h,1.587,.178,.014,.037,.002);
      }else {
        union(b,0,.322,1.437,.092,false);
        union(b,0,1.469,1.437,.092,false);
      }
      b.coat(metal,Skin.Rust).link([0,2.336,1.161],[0,2.838,.96],.126,.107,12);
      b.coat(paint).link([0,2.861,.968],[0,3.117,.539],.109,.09,11);
      if(b.lod)return;
      for(let h=0;h<6;h++){
        const y=-5.419+h*.853;
        b.coat(steel).drum(0,y,1.324,.132,.146,12,.013);
        b.coat(seam).drum(0,y-.062,1.324,.139,.028,12);
        bolt(b,0,y,1.464,.022);
      }
    });
  }
  b.coat(paint,Skin.Panel).box(0,.621,1.224,.747,1.428,.197,.063);
  display(b,0,.906,1.327,.603,.438,Print.Grid,heat,1.846);
  hatch(b,0,.333,1.323,.593,.491,glaze,Print.Service);
  if(!b.lod){
    b.coat(0x784837,Skin.Streak,0,12+k).panel(.087,.516,1.325,.451,.777);
    b.coat(wax,Skin.Decal,.034,Print.Serial).panel(0,1.193,1.327,.459,.096);
    bolts(b,0,.634,1.327,.334,.631,.017);
    for(const side of pair) {
      b.coat(copper,Skin.Rust).conduit([[side*.462,.047,1.148],[side*.462,.047,1.548],
        [side*.462,1.397,1.548],[side*.319,1.397,1.298]],.029,.073,10,6);
    }
  }
}

function heater(w:District,q:Section,x:number,y:number,s:number,k:number,angle:number) {
  const color=k?0xff9156:teal;
  const body=setPiece(w,q,locate(q,x,y,s,angle),'teaAccumulator',k,color,
    [0,-1.929,0,2.678,8.711,2.678],'pipe','metal',true);
  part(w,body,[0,-7.354,0,1.581,2.321,1.581],'pipe').shape='drum';
  part(w,body,[0,2.663,0,2.161,.619,2.161],'pipe').shape='drum';
  part(w,body,[0,3.101,0,1.18,.417,1.18],'pipe').shape='drum';
  for(let i=0;i<8;i++){
    const a=turn*(i+.5)/8;
    part(w,body,[Math.sin(a)*1.443,.836,Math.cos(a)*1.443,.274,2.328,.274],'pipe').shape='drum';
  }
  w.emitter(q,'steam',x,y+3.367,s,k?0xffb88b:0xbde7fc,1.638);
  w.spill(q,x,y+2.022,s,color,26.762,6.167);
  w.spill(q,x,y-2.126,s,color,31.734,8.231);
}

/** The heating main rises nine metres over 34 m. The building steps;
 * the pipe and its upper bypass follow the ramp continuously. In
 * particular the roof returns follow the shop, not the datum at s=0. */
function teaAscent(w:District) {
  const q=w.sections[78], grade=q.rise/q.length;
  for(const side of pair) {
    const offset=8.798;
    for(let i=0;i<4;i++) {
      const s=q.length*.5+(i-1.5)*7.791,base=s*grade-.358;
      const k=(i+(side>0?1:0))%3;
      frontage(w,q,side,s,offset,k,2+(i*3+side+1)%4,base);
      // Stepped load-bearing porcelain plinth below the overhang.
      w.block(q,'base',side*(offset-.85),base-3.479,s,2.213,6.954,7.768,'wall','concrete',slate);
      const end=s-3.569;
      layConduit(w,q,[at(q,side*7.724,base-2.524,end),at(q,side*7.724,base+.153,end),
        at(q,side*8.381,base+.397,end)],.117,copper,4);
      if((i===1&&side<0)||(i===2&&side>0)) {
        blade(w,q,side*6.142,base+8.978,s-.619,side,side<0?11:6);
      }
      if(i===0||i===2) {
        w.spill(q,side*4.852,s*grade+2.363,s,wash[k],56.206,9.681);
        w.emitter(q,'steam',side*6.667,s*grade+.472,s+.735,side<0?0xf7bb9f:0xb3f0ff,1.112);
      }
    }
    for(let i=0;i<3;i++) {
      const x=side*(6.921+.119*i);
      const h=[.344,1.19,5.944][i];
      const points=[.73,2.116,31.869,33.147].map((s,j)=>
        at(q,j===0||j===3?side*8.922:x,s*grade+h,s));
      layConduit(w,q,points,[.176,.094,.113][i],[iron,copper,sap][i],14-i*2);
    }
    bundle(w,q,[side*8.476,11.684,4.714],[side*8.42,16.716,26.42],1.577,3,.048);
  }
  for(const s of [11.672,26.417]) {
    const h=s*grade;
    // The ends are buried in the two projecting upper bays. Height is
    // relative to the eye on the ramp, not relative to the low landing.
    row(w,q,0,h+6.417,s,11,0,s<20?2:1,1.527);
    rail(w,q,0,h+10.049,s,2,0);
    for(const d of pair) layConduit(w,q,[at(q,d*5.827,h+8.03,s),
      at(q,d*5.827,h+9.017,s)],.081,iron,2);
  }
  bundle(w,q,[-8.753,10.028,6.464],[8.781,12.214,15.684],1.729,4,.073);
  bundle(w,q,[-8.722,15.332,19.687],[8.754,15.127,23.974],2.013,5,.062);
  w.spot(q,-6.331,13.811,12.678,2.628,2.889,9.793,0xff8356,1279,.472,23,.154);
  w.spot(q,6.486,16.499,25.781,-1.731,6.036,22.681,0x71eaff,1163,.498,22,.113);
}

/** Both relief decks remain uninterrupted through the two right-angle
 * turns at s=-5 and s=L+5. The outer collector lies beyond the handrail;
 * header pipes cross the path only below the support slab or overhead. */
function intakeBridges(w:District,q:Section) {
  const side=q.branch,mid=q.length*.5;
  const landing=w.sections[q.id+1].width*.5;
  const outer=Math.max(w.sections[q.id-1].width*.5,landing)+3.5;
  for(const d of pair) {
    const off=d===side?outer+5.093:q.id===80?13.714:11.648;
    const count=q.length>10?2:1;
    for(let i=0;i<count;i++) {
      const s=mid+(i-(count-1)*.5)*7.789;
      frontage(w,q,d,s,off,(i+(d>0?1:2))%3,3+(i+d+1)%3,-.487);
      w.block(q,'base',d*(off-.901),-5.636,s,2.133,10.299,7.763,'wall','concrete',slate);
    }
    const k=+(d===side);
    const x=d*(d===side?outer+3.681:off-3.424);
    heater(w,q,x,-1.281,mid-.216,k,-d*1.014);
    blade(w,q,d*(off-2.796),7.587,mid+.177,d,d===side?8:11);
    for(let i=0;i<2;i++) {
      const y=-4.691-i*.419;
      layConduit(w,q,[at(q,d*(off-.312),y,mid-1.834),at(q,x,y,mid-1.834),
        at(q,x,y,mid-.426),at(q,x,y,q.length-.969),at(q,d*(landing-1.48),y,q.length+.786),
        at(q,d*(landing-1.48),-1.391,q.length+.786)],.19-.057*i,i?copper:oxide,6);
    }
    // Matching pair of glazed substructure towers, mechanically tied to
    // the underside, not objects intersecting the traversal/landing plane.
    const foot=d*(landing-2.231);
    heater(w,q,foot,-4.667,q.length+1.883,1-k,0);
    layConduit(w,q,[at(q,foot,-2.168,q.length+1.859),at(q,foot,-1.154,q.length+1.859)],.437,steel,2);
    layConduit(w,q,[at(q,foot,-8.175,q.length+1.867),at(q,d*(landing-5.174),-2.383,q.length+.831),
      at(q,d*(landing-5.174),-1.036,q.length+.831)],.241,iron,4);
    w.spill(q,d*(landing-2.787),-2.64,q.length-1.227,d>0?teal:ivory,48.737,9.622);
  }
  const u=side*outer;
  for(const t of pair) {
    const end=mid+t*2.211,s=mid+t*(mid+4.781);
    const x=u+side*1.939;
    layConduit(w,q,[at(q,x,-.721,s),at(q,x,.886,s),at(q,x,1.063,s-t*.178),
      at(q,x,1.063,end+t*.169),at(q,x,.876,end),at(q,x,-.727,end)],.081,brass,6);
    layConduit(w,q,[at(q,x,.496,s),at(q,x,.496,end)],.046,steel,3);
    const y=(s+end)*.5;
    const screen=setPiece(w,q,locate(q,x,0,y,-side*quarter),'reflectionScreen',t<0?2:1,
      t<0?peony:teal,[0,.174,0,4.209,.349,.683]);
    part(w,screen,[0,1.054,0,4.18,1.486,.272],'rail');
    w.spill(q,x-side*.431,1.42,y,t<0?peony:teal,11.603,5.147);
  }
  // Seven lanterns mark the optional bypass, not the primary parabolic
  // jump. A second, higher bridge is the structural connection.
  const x=side*(outer-1.436),s=mid+1.64;
  row(w,q,x,5.754,s,7,0,1,1.327);
  const spine=side*(q.id===80?4.66:2.013);
  rail(w,q,spine,11.831,s,1,0);
  for(const d of pair) {
    layConduit(w,q,[at(q,x+d*3.788,7.362,s),at(q,x+d*3.788,10.477,s)],.086,oxide,4);
    const end=spine+d*16.441,face=d*(d===side?outer+5.282:q.id===80?13.992:11.887);
    if(Math.abs(end)<Math.abs(face)) {
      layConduit(w,q,[at(q,face,11.893,s),at(q,end,11.893,s)],.412,iron,4);
      layConduit(w,q,[at(q,face,9.118,s),at(q,end-d*.711,11.877,s)],.241,steel,3);
    }
  }
  bundle(w,q,[-(side<0?outer+5.1:11.64),12.519,mid-2.014],
    [(side>0?outer+5.1:13.716),10.761,mid+2.741],2.371,5,.068);
  // A lens in the rail's lower steel channel throws a square bite out
  // of the wet projection on the landing. Both lens centres sit below
  // the deepest channel (11.831 - 2.220 m) and forward of its edge.
  w.spot(q,u+side*2.312,9.248,s+1.011,u,0,s+3.176,0xff9659,1172,.436,22,.128);
  w.spot(q,-side*7.931,9.248,s+1.011,-side*5.162,0,q.length+3.434,0x89e8ff,1077,.536,23,.129);
}

function screen(w:District,q:Section,side:number,s:number,k:number) {
  const x=side*(q.width*.5-.641);
  const p=setPiece(w,q,locate(q,x,0,s,-side*quarter),'reflectionScreen',k,wash[k],[0,.174,0,4.209,.349,.683]);
  part(w,p,[0,1.054,0,4.18,1.486,.272],'rail');
  w.spill(q,x-side*.339,1.221,s,wash[k],4.327,3.8);
}

/** The wide raised court is an informal street on either side of the
 * arena. It terminates at, rather than straddling, the exit actuator. */
function gardenCourt(w:District) {
  const q=w.sections[81],a=new Street(w,q);
  for(const side of pair) {
    for(let i=0;i<5;i++) {
      const s=4.195+i*7.797;
      // The return from section 80 actually crosses the first west bay.
      // Set that wall back behind it; never rely on camera invisibility.
      const out=side<0&&i===0?24.241:16.929;
      frontage(w,q,side,s,out,(i+(side>0?2:0))%3,2+(i*7+(side>0?3:2))%4);
    }
    for(let i=0;i<3;i++) {
      const s=12.81+i*9.611+(side>0?1.831:0),x=side*12.709;
      screen(w,q,side,s,(i+(side>0?1:0))%3);
      a.bench(x,s,i%2,-side*quarter);
      if(i!==1)fixture(w,q.id,'gardenLantern',x-side*.81,s+1.153,i%2,-side*quarter);
      else fixture(w,q.id,'grocer',x-side*.481,s-1.587,1,-side*quarter+.02);
    }
    blade(w,q,side*14.231,9.411,16.317+(side>0?2.433:0),side,side>0?6:11);
    blade(w,q,side*14.019,12.767,31.331+(side>0?1.351:0),side,side>0?11:3);
    layConduit(w,q,[at(q,side*16.331,6.291,9.117),at(q,side*16.331,6.291,39.169)],.091,copper,9);
    bundle(w,q,[side*16.083,9.681,10.347],[side*15.129,9.362,31.632],1.921,3,.033);
    bundle(w,q,[side*15.707,14.327,17.83],[side*15.363,12.969,38.126],2.096,4,.036);
    w.spot(q,side*14.883,10.587,24.174,side*9.839,.774,19.783,side>0?0x7feaff:0xffadb4,
      1158,.493,24,.109);
  }
  // Each row has its own rigid bearing and a real messenger line. The
  // leading garden view looks under the first and through the second.
  rail(w,q,.029,12.64,12.096,1,-.013);
  rail(w,q,.059,15.657,34.861,1,.02);
  row(w,q,0,8.643,12.184,19,-.014,1,1.752);
  row(w,q,0,10.123,34.917,17,.02,2,1.948);
  for(const side of pair) {
    layConduit(w,q,[at(q,side*12.117,10.239,12.184-side*.169),at(q,side*12.117,11.952,12.113-side*.157)],.073,iron,3);
    layConduit(w,q,[at(q,side*12.179,11.722,34.917+side*.244),at(q,side*12.179,14.957,34.861+side*.244)],.076,iron,3);
  }
  bundle(w,q,[-16.282,14.184,11.587],[16.322,13.218,19.717],2.422,4,.053);
  bundle(w,q,[-15.77,16.683,32.41],[15.661,13.071,28.927],2.753,6,.047);
  w.spot(q,-10.121,11.84,10.632,-11.761,.873,7.641,0xffb1bf,1187,.492,21,.077);
  w.spot(q,11.872,12.033,11.774,12.112,3.127,9.937,0xb5f3ff,921,.491,21,.023);
  w.spot(q,-7.828,14.876,32.037,5.734,.113,26.968,0x9fe5ff,1371,.323,31,.17);
}

function approaches(w:District) {
  for(const id of [79,83,85]) {
    const q=w.sections[id],a=new Street(w,q);
    const h=q.width*.5;
    for(const side of pair) {
      const relief=w.sections[id-1].branch===side;
      const leaves=w.sections[id+1]?.branch===side;
      const n=Math.floor((q.length+.37)/7.8);
      for(let i=0;i<n;i++) {
        const s=q.length*.5+(i-(n-1)*.5)*7.791;
        const skirt=relief&&s<10.1||leaves&&s>q.length-10.1;
        frontage(w,q,side,s,h+(skirt?12.717:2.061),(id+(side>0?2:0)+i)%3,2+(id+i)%3);
      }
      const post=h-1.467;
      if(id===79) {
        screen(w,q,side,side>0?15.961:8.127,side>0?1:2);
        if(side>0) {
          a.bench(post,15.937,1,-quarter);
          a.post(post,22.287,1,-quarter);
          a.sacks(post-.411,20.733,3);
          a.cart(post-.791,24.187,1,.32);
          fixture(w,id,'neonStand',post-1.314,17.133,1,-.671);
        } else {
          a.bench(-post,8.084,0,quarter);
          a.machine(-post-.23,12.174,0,quarter);
          fixture(w,id,'flowerPot',-post+.516,10.127,1,.41);
          a.pole(-post+.871,6.047,1);
        }
      } else if(id===83) {
        if(side>0) {
          a.trunk(post-.663,7.329,0,.124);
          fixture(w,id,'neonStand',post-.413,6.108,1,-.173);
        } else {
          screen(w,q,side,15.623,0);a.bench(-post+.148,15.651,0,quarter);
          fixture(w,id,'gardenLantern',-post+.339,13.929,1,.179);
          a.post(-post,19.549,0,quarter);a.bin(-post,21.442,0,quarter);
        }
      } else if(side<0) {
        a.machine(-post,14.377,1,quarter);a.machine(-post,16.169,0,quarter);
        screen(w,q,side,11.382,1);
        a.covered(-post+.752,11.184,1,.173);
        fixture(w,id,'relayDrone',-post+1.212,18.163,0,1.573);
        a.trunk(-post+.731,20.311,1,-.331);
      } else {
        a.bench(post-.347,21.187,1,-quarter);
        fixture(w,id,'flowerPot',post-.83,22.672,1,-quarter);
      }
      const s=q.length*(relief?.687:leaves?.301:.476);
      blade(w,q,side*(h-.249),8.174,s,side,(id+side*3)%12);
    }
    const u=q.length*(id===85?.649:.397);
    row(w,q,0,7.926,u,11,.071,1,(q.width+1.771)/10);
    bundle(w,q,[-h-1.281,12.677,u+5.239],[h+1.173,13.152,u-4.183],2.394,4,.048);
    w.spot(q,h,12.921,u-3.561,-h+.891,1.721,u+.517,0xec9377,1173,.443,32,.161);
  }
  const q=w.sections[82];
  tower(w,q,-14.787,-5.223,8.283,0,.173);
  tower(w,q,14.628,3.134,11.372,2,-quarter);
  rail(w,q,.174,13.041,10.283,0,.096);
  bundle(w,q,[-10.512,12.212,5.136],[10.627,13.024,14.729],2.261,4,.062);
  w.spot(q,-11.455,11.894,11.319,1.417,-6.648,17.23,0xff5277,1644,.331,34,.207);
}

export function porcelainTerrace(w:District) {
  gardenCourt(w);
  approaches(w);
  teaAscent(w);
  intakeBridges(w,w.sections[80]);
  intakeBridges(w,w.sections[84]);
}
