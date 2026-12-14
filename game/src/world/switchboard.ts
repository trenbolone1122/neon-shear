/**
 * Egress and control equipment in the last pressurised hall. Each bay
 * spans five metres and faces +Z. Deliberately not a texture of a wall:
 * the rubber door seal, diagonal knees, fused ceramic cable ends, hand
 * controls, grease shadows and bevels all stand at different depths.
 * Fittings stay on the column grid so two neighbouring bays share a
 * clean joint even when mirrored on the opposite side of the lane.
 */
import {at,type District,type Section} from './blueprint';
import {Press,Skin,type Point} from './fabricator';
import {Print} from '../lighting/letterpress';
import {black,bolt,bolts,coal,copper,display,enamel,fan,handwheel,hatch,iron,lamp,
  mustard,oxide,pair,quarter,riser,steel,wax,zinc} from './hardware';
import {lightbox} from './signs';
import {locate,part,setPiece} from './landing';
import {bundle,layConduit,tubeShell} from './suspension';
import {fitPlenum} from './concourse';
import {fixture} from './fixtures';
import {Street} from './street-life';

const fire=0xff3f1b,plasma=0x68dcff,glacier=0xc3edf8,paper=0xccced0;
const shell=0x4e6376,bronze=0xb06b43,well=0x192330,tar=0x0b1216;
const cobalt=0x2c4a68,blood=0x803a29;
const bright=[fire,plasma,0xe5d89d,0xff8251],tint=[blood,cobalt,0xa69366,0x653a2c];

/** No lamp is painted on the same plane as its neighbouring gasket.
 * The six screw positions are wide apart so silhouettes remain legible
 * when the assembly is seen along the wall line. */
function reed(b:Press,x:number,y:number,z:number,w:number,h:number,c:number,lit:boolean) {
  b.coat(black,Skin.Rubber).box(x,y,z,w+.061,h+.12,.082,.024);
  b.coat(zinc,Skin.Rust).box(x,y,z+.046,w+.026,h+.087,.047,.016);
  b.coat(coal,Skin.Carbon).box(x,y,z+.087,w,h+.048,.072,.022);
  b.coat(well,Skin.Glass,.048).box(x,y,z+.124,w-.017,h,.021,.008);
  const n=Math.max(1,Math.floor(w/.079));
  for(let i=0;i<n;i++) {
    const u=x+(i-(n-1)*.5)*(w-.044)/n;
    if(lit&&i%7!==3)b.light(c,i%4===1?2.247:1.819);
    else b.coat(0x593733,Skin.Glass,.112);
    b.box(u,y,z+.141,(w-.048)/n*.749,h-.027,.019,.004);
  }
  if(b.lod)return;
  for(const d of pair)for(let j=-1;j<2;j++)bolt(b,x+j*(w*.5-.019),y+d*(h*.5+.029),z+.079,.011);
}

/** Rolling handle and slotted guide plate. The grip has a visible
 * return and is small enough to be integrated into the door hull. */
function handle(b:Press,x:number,y:number,z:number,angle:number) {
  b.local(x,y,z,0,()=>{
    b.coat(black,Skin.Rubber).box(0,0,.016,.212,.777,.064,.031);
    b.coat(steel,Skin.Rust).box(0,0,.056,.176,.744,.068,.019);
    b.coat(iron,Skin.Serrated).box(0,0,.093,.118,.613,.034,.014);
    b.coat(black).box(0,.017,.117,.074,.478,.028,.011);
    b.coat(steel).conduit([[0,-.226,.112],[0,-.226,.247],[0,.226,.247],[0,.226,.112]],
      .037,.066,12,4);
    b.coat(coal,Skin.Rubber).drum(0,0,.247,.052,.288,16,.009);
    for(const d of pair) {
      b.coat(bronze,Skin.Rust).drum(0,d*.14,.247,.059,.034,16,.007);
      bolt(b,0,d*.323,.109,.027);
    }
  },0,angle);
}

function fused(b:Press,x:number,y:number,z:number,c:number) {
  b.coat(iron,Skin.Panel).box(x,y,z,1.604,1.556,.131,.043);
  b.coat(tar,Skin.Slats).box(x,y,z+.062,1.484,1.413,.094,.029);
  for(let j=-1;j<=1;j++) {
    const u=x+j*.421;
    b.coat(black,Skin.Rubber).box(u,y,z+.112,.376,1.336,.106,.021);
    b.coat(copper,Skin.Rust).drum(u,y,z+.253,.119,1.333,16,.026);
    for(let i=0;i<(b.lod?3:6);i++) {
      const v=y-.447+(i+.5)*.894/(b.lod?3:6);
      b.coat(paper,Skin.Ceramic).drum(u,v,z+.253,j===1?.156:.177,b.lod?.201:.096,b.lod?10:16,.021);
    }
    for(const s of pair) {
      b.coat(iron,Skin.Rust).box(u,y+s*.548,z+.219,.389,.226,.363,.031);
      b.coat(zinc,Skin.Ceramic).box(u,y+s*.472,z+.279,.359,.041,.302,.012);
      b.light(c,1.988).box(u,y+s*.533,z+.412,.227,.041,.037,.006);
      if(!b.lod) {
        b.coat(oxide,Skin.Rust).conduit([[u-.044,y+s*.514,z+.291],[u+.059,y+s*.631,z+.394],
          [u+.132,y+s*.693,z+.381],[u+.131,y+s*.909,z+.156]],.031,.077,9,4);
        bolt(b,u+.124,y+s*.591,z+.407,.022);
        bolt(b,u-.124,y+s*.591,z+.407,.022);
      }
    }
  }
  for(const s of pair) {
    b.coat(steel,Skin.Rust).box(x,y+s*.741,z+.214,1.669,.074,.417,.017);
    b.coat(black,Skin.Rubber).box(x+s*.754,y,z+.186,.096,1.503,.383,.024);
  }
  bolts(b,x,y,z+.448,.731,.751,.031);
}

function maintenance(b:Press,k:number) {
  const c=bright[k],paint=tint[k];
  b.coat(steel,Skin.Rust).box(-.783,1.967,.224,1.883,3.591,.211,.058);
  b.coat(black,Skin.Carbon).box(-.777,2.005,.313,1.801,3.434,.117,.039);
  b.coat(paint,Skin.Panel).box(-.811,1.891,.394,1.656,3.017,.131,.066);
  b.coat(iron,Skin.Slats).box(-.784,1.112,.457,1.504,1.263,.091,.022);
  b.coat(iron,Skin.Rubber).box(-.815,2.592,.463,1.438,1.332,.112,.042);
  if(k===0||k===3) {
    hatch(b,-.817,2.294,.511,1.368,.659,steel,Print.Danger);
    display(b,-.816,2.944,.543,1.271,.516,Print.Serial,glacier,1.377);
    fused(b,-.795,1.126,.507,c);
  } else {
    display(b,-.816,2.627,.543,1.31,1.036,k===1?Print.Display:Print.Relay,c,2.316);
    fan(b,-.782,1.098,.527,.586,steel);
    b.coat(mustard,Skin.Caution).panel(-.814,1.856,.531,1.391,.107,false);
  }
  for(const d of pair) {
    b.coat(oxide,Skin.Rust).box(-.779+d*.819,1.953,.528,.091,3.212,.196,.026);
    b.coat(iron,Skin.Serrated).box(-.779+d*.827,2.614,.632,.141,1.277,.081,.021);
    bolts(b,-.779+d*.827,2.612,.678,.037,.583,.019);
    b.coat(zinc).box(-.779+d*.825,.317,.583,.127,.113,.181,.018);
  }
  b.coat(steel,Skin.Rust).box(.979,2.096,.273,1.457,3.314,.253,.072);
  b.coat(black,Skin.Carbon).box(.981,2.047,.392,1.392,3.118,.171,.041);
  if(k===0||k===2) {
    // Splice lids for individual return circuits, not another screen.
    for(let j=0;j<3;j++) {
      const y=.968+j*1.021;
      hatch(b,.978,y,.467,1.243,.919,j===1?paint:enamel,
        [Print.Barcode,Print.Grid,Print.Serial][j],j===0);
      b.coat(wax,Skin.Decal,.031,j===1?Print.Gate:Print.Twelve).panel(.737,y+.124,.555,.628,.273);
      handle(b,1.451,y,.546,0);
      reed(b,.817,y-.221,.564,.443,.097,c,j===2);
    }
  } else {
    b.coat(steel,Skin.Panel).box(.98,2.111,.472,1.274,2.793,.17,.052);
    b.coat(paint,Skin.Rust).box(.982,1.997,.553,1.098,2.413,.132,.029);
    b.coat(well,Skin.Slats).box(1.049,2.33,.612,.782,1.421,.11,.028);
    b.coat(wax,Skin.Decal,.016,Print.Vent).panel(.965,1.054,.641,.789,.364);
    if(!b.lod)for(let j=0;j<11;j++) {
      const y=1.739+j*.119;
      b.coat(j===3?bronze:steel,Skin.Rust).box(1.048,y,.683,.743,.044,.066,.009);
    }
    handle(b,.978,1.458,.629,quarter);
    handwheel(b,1.041,2.353,.677,.309,c);
    reed(b,.986,3.319,.574,.881,.148,c,true);
  }
  b.coat(iron,Skin.Serrated).box(0,3.726,.341,3.712,.186,.629,.046);
  b.coat(oxide,Skin.Rust).box(0,.166,.396,3.688,.332,.897,.063);
  b.coat(black,Skin.Rubber).box(0,.247,.809,3.519,.151,.114,.027);
  b.light(c,1.296).box(-.148,.248,.879,2.951,.061,.034,.013);
  b.coat(mustard,Skin.Caution).panel(.651,.166,.846,1.793,.125,false);
}

/** An alternative, recessed double door. The lower geometric bevel
 * hinges inward and the safety pitch is kept above the floor datum. */
function hatchway(b:Press,k:number) {
  const c=bright[k];
  b.coat(steel,Skin.Rust).box(0,1.947,.299,3.653,3.594,.538,.092);
  b.coat(black,Skin.Rubber).box(0,1.912,.48,3.323,3.413,.209,.082);
  for(const s of pair) {
    const x=s*.732;
    b.coat(well,Skin.Carbon).box(x,1.883,.529,1.414,3.113,.181,.081);
    b.coat(tint[k],Skin.Panel).box(x,1.901,.611,1.367,3.101,.136,.057);
    b.coat(iron,Skin.Rust).box(x,1.741,.673,1.173,2.621,.09,.034);
    b.coat(black,Skin.Glass,.111).box(x,2.161,.717,.977,1.009,.069,.027);
    b.coat(0x546373,Skin.Slats).box(x,2.161,.76,.791,.909,.041,.013);
    if(!b.lod)for(let j=0;j<7;j++) {
      b.coat(steel,Skin.Rust).box(x,1.787+j*.131,.781,.852,.039,.052,.014);
    }
    b.coat(wax,Skin.Decal,.034,Print.Serial).panel(x,.869,.729,.777,.335);
    b.coat(mustard,Skin.Caution).panel(x,1.179,.731,1.127,.184,false);
    b.coat(black,Skin.Rubber).box(x+s*.638,1.92,.648,.092,3.114,.101,.017);
    b.light(c,1.778).box(x+s*.633,2.256,.712,.034,1.439,.044,.009);
    b.coat(steel).box(x,3.269,.673,1.146,.111,.061,.017);
    handle(b,s*.174,1.786,.708,0);
    bolt(b,x,3.274,.741,.027);
    for(let j=0;j<3;j++) {
      const y=.802+1.172*j;
      b.coat(steel,Skin.Rust).box(s*1.539,y,.588,.456,.237,.241,.048);
      b.coat(iron).drum(s*1.491,y,.659,.074,.381,14,.013);
      bolt(b,s*1.693,y,.713,.039);
    }
  }
  b.coat(iron,Skin.Rust).box(0,.133,.407,3.793,.266,.942,.041);
  b.coat(zinc,Skin.Serrated).box(0,.251,.682,3.073,.067,.473,.017);
  b.light(c,1.879).box(0,.169,.89,2.661,.046,.056,.011);
  b.coat(iron,Skin.Rubber).box(0,3.58,.61,3.41,.411,.232,.027);
  lightbox(b,k===1?61:31,0,3.583,.763,2.331,.346,c,2.146,true);
}

/** The lower third of the kit is removable during maintenance.
 * Uprights, broken stripes and inspection slots are common to both
 * door and switch-bank variants. */
export function relayFace(b:Press,k:number) {
  const c=bright[k],secondary=(k===1||k===2)?fire:plasma;
  b.coat(shell,Skin.Rust).box(0,2.191,-.023,4.921,4.381,.444,.073);
  b.coat(well,Skin.Carbon).box(0,2.351,.116,4.517,4.054,.237,.038);
  if(k===0||k===1)maintenance(b,k);else hatchway(b,k);
  for(const s of pair) {
    b.coat(coal,Skin.Rubber).box(s*2.262,2.441,.173,.383,4.862,.448,.052);
    b.coat(iron,Skin.Rust).box(s*2.388,2.321,.34,.157,4.642,.273,.027);
    b.coat(tint[k],Skin.Panel).box(s*2.172,1.938,.392,.376,3.856,.149,.039);
    b.coat(black,Skin.Slats).box(s*2.152,1.868,.48,.284,3.566,.156,.031);
    const x=s*2.145;
    riser(b,x,.146,.595,3.719,.127,s>0?steel:copper,.916);
    b.coat(steel,Skin.Rust).box(x,.236,.43,.652,.472,.963,.061);
    b.coat(iron,Skin.Rubber).box(x,2.164,.625,.413,1.646,.203,.041);
    b.light(c,2.043).box(x,2.151,.744,.061,1.341,.057,.012);
    b.coat(mustard,Skin.Caution).panel(x,.277,.917,.451,.146,false);
    if(!b.lod) {
      b.coat(wax,Skin.Decal,.107,Print.Barcode).panel(x,3.591,.732,.213,.174);
      b.coat(tar,Skin.Streak).panel(x,1.151,.793,.404,2.113);
      for(let j=0;j<3;j++) {
        const y=1.548+j*.367;
        b.coat(zinc).box(s*2.44,y,.387,.061,.151,.132,.011);
        bolt(b,s*2.443,y,.459,.023);
      }
    }
    b.coat(tint[k],Skin.Rust).box(s*2.221,4.114,.514,.514,.778,1.047,.078);
    b.coat(iron,Skin.Slats).box(s*2.231,4.117,1.029,.389,.579,.116,.026);
    b.light(secondary,2.323).box(s*2.228,4.317,1.091,.344,.071,.043,.013);
    bolts(b,x,4.114,1.095,.103,.166,.029);
    b.coat(black,Skin.Rubber).cable([x,3.929,.967],[s*1.718,4.014,.34],.269,.039,b.lod?7:21,9);
  }
  b.coat(iron,Skin.Rust).box(0,4.226,.373,4.243,.881,.974,.083);
  b.coat(coal,Skin.Slats).box(0,4.283,.846,3.742,.651,.124,.039);
  b.coat(steel,Skin.Rust).box(0,3.991,.978,3.973,.113,.382,.019);
  b.coat(black,Skin.Rubber).box(0,4.576,.958,4.873,.156,.364,.042);
  b.coat(wax,Skin.Decal,.049,k===1?Print.Arrows:Print.Twelve).panel(1.444,4.266,.92,.819,.367);
  lightbox(b,[22,51,21,94][k],-.961,4.297,.951,1.611,.424,c,2.652,k%2===0);
  lamp(b,.017,3.881,.932,3.471,secondary,2.537,true);
  if(!b.lod) {
    for(let j=0;j<7;j++) {
      const x=.211+j*.121;
      b.coat(zinc,Skin.Rust).box(x,4.298,.993,.067,.326,.183,.012);
    }
    b.coat(black,Skin.Carbon).conduit([[-1.371,4.583,.922],[-1.581,4.827,.813],
      [-2.051,4.727,.817],[-2.263,4.968,.423]],.087,.122,12,6);
    b.coat(oxide,Skin.Rust).conduit([[1.076,4.561,.826],[1.751,4.889,.977],
      [1.946,5.131,.823],[1.871,5.31,.319]],.046,.118,9,5);
  }
}

/** Each arch is the same structural section. Knees are reversible and
 * bolt to the real stepped-up overhead cable track, not to the lens. */
export function cantilever(b:Press,k:number) {
  const c=bright[k],finish=tint[k];
  const a:Point=[0,0,.52],d:Point=[0,1.226,1.997];
  b.coat(iron,Skin.Rust).link(a,d,.767,.656,0,.068);
  b.coat(black,Skin.Rubber).link([0,-.127,.654],[0,1.088,2.129],.538,.456,0,.051);
  b.coat(finish,Skin.Rust).box(0,1.361,1.167,.981,.541,2.392,.079);
  b.coat(steel,Skin.Rust).box(0,.574,.273,.991,1.686,.746,.061);
  for(const side of pair) {
    b.coat(iron,Skin.Carbon).box(side*.419,1.309,1.711,.127,.468,1.121,.046);
    b.coat(steel,Skin.Rust).link([side*.389,.143,.519],[side*.389,1.313,1.911],.114,.284,0,.027);
    b.light(c,1.947).link([side*.466,.131,.571],[side*.466,1.334,1.986],.039,.063);
    b.coat(oxide,Skin.Rust).link([side*.188,-.269,.819],[side*.188,1.006,2.327],.167,.163,13);
    b.coat(black,Skin.Rubber).box(side*.317,-.112,.682,.213,.276,.374,.041);
    if(!b.lod)b.coat(black,Skin.Rubber).cable([side*.417,.117,.561],[side*.397,1.268,1.988],.28,.037,16,8);
  }
  b.coat(well,Skin.Rubber).box(0,1.147,2.305,.926,.553,.318,.051);
  b.coat(steel).box(0,1.161,2.46,.831,.429,.088,.023);
  b.coat(mustard,Skin.Caution).panel(0,1.193,2.511,.633,.178,false);
  b.light(c,2.474).box(0,.991,2.477,.671,.061,.069,.014);
  b.local(0,.277,1.327,0,()=>lamp(b,0,0,.042,.529,glacier,3.04),.868);
  bolts(b,0,1.147,2.516,.381,.154,.023);
}

export function relayBay(w:District,q:Section,side:number,x:number,s:number,k:number,y=0) {
  const b=setPiece(w,q,locate(q,side*x,y,s,-side*quarter),'relayFace',k,tint[k],
    [0,2.304,.091,4.939,4.608,.669]);
  part(w,b,[0,2.063,.54,3.679,3.484,k<2?.337:.483]);
  part(w,b,[0,.17,.556,3.78,.34,.656]);
  part(w,b,[0,4.247,.687,3.991,.961,.941]);
  if(k===0)part(w,b,[-.792,1.103,.825,1.702,1.762,.293]);
  if(k===1)part(w,b,[1.051,2.12,.82,.983,.916,.296]);
  if(k>=2)part(w,b,[0,1.781,.811,.558,.768,.294]);
  for(const d of pair) {
    part(w,b,[d*2.179,1.991,.533,.477,3.886,.447]);
    part(w,b,[d*2.147,.236,.537,.646,.471,.746]);
    part(w,b,[d*2.211,4.117,.787,.523,.773,.632]);
  }
  w.light(q,side*(x-1.436),y+3.521,s,k%2?fire:plasma,32.537,7.483);
  w.spill(q,side*(x-.976),y+1.274,s,bright[k],22.43,5.313);
  return b;
}

function knee(w:District,q:Section,side:number,x:number,s:number,k:number) {
  const b=setPiece(w,q,locate(q,side*x,4.619,s,-side*quarter),'cantilever',k,tint[k],
    [0,1.35,1.148,.969,.556,2.481]);
  part(w,b,[0,.573,.273,.991,1.682,.73]);
  const slope=part(w,b,[0,.615,1.241,.8,1.987,2.026],'pipe');
  slope.shape='mesh';
  slope.geometry=tubeShell([at(b,0,-.05,-.569),at(b,0,1.127,-2.039)],.451,12);
  slope.obstacle=false;
  part(w,b,[0,1.131,2.322,.917,.539,.351]);
}

/** A short airlock before the dynamo. Rich close-range overheads to
 * contrast the open fighting floor, a hot and a cold side and a clear
 * untreated six-metre travel lane. The crown is above the outlet roof. */
export function switchRoom(w:District,q:Section) {
  const h=q.width*.5,d=q.length,k=q.id%2;
  const n=Math.floor(d/5),pitch=(d-.713)/n;
  const a=new Street(w,q);
  for(const side of pair) {
    const first=side>0,c=first?fire:plasma;
    for(let i=0;i<n;i++) {
      const s=.359+(i+.5)*pitch,variant=(i+(first?1:3)+Math.floor(i/3)+k)%4;
      relayBay(w,q,side,h-.027,s,variant);
      knee(w,q,side,h-.412,s-.716,(first?0:1)+(i%3===0?2:0));
      if(i%2===1) {
        bundle(w,q,[side*(h-.731),4.837,s-2.136],[side*(h-1.161),5.678,s+2.089],
          .821,4,.052,.122);
      }
      if(i%3===1)w.emitter(q,'steam',side*(h-1.171),.172,s-.681,first?0xf39886:0x9fcaff,1.134);
    }
    for(let j=0;j<4;j++) {
      const x=side*(h-1.371-j*.458),y=5.497+j*.103;
      layConduit(w,q,[at(q,x,y,.194),at(q,x,y,d-.064)],j===0?.249:j===1?.169:.116,
        j===0?oxide:j===2?copper:steel,12);
    }
    w.spill(q,side*(h-1.642),4.026,d-.988,c,41.764,8.79);
    w.emitter(q,'neonFlicker',side*(h-.981),3.281,d-1.261,c,.774);
  }
  for(let j=0;j<n;j++) {
    const s=.512+(j+.5)*pitch;
    fitPlenum(w,q,s,5.837,j===1||j===4?0:1);
    if(j===1||j===n-1) {
      bundle(w,q,[-h+.46,5.724,s+.279],[h-.612,5.817,s-1.615],.923,4,.047,.143);
    }
  }
  if(h<5.4)return;
  const x=h-1.752;
  fixture(w,q.id,'powerLead',-x,3.199,1,.122);
  fixture(w,q.id,'junction',-x-.226,4.372,0,quarter);
  a.trunk(-x,6.332,2,.012);
  a.barrel(x,2.129,0,.924);
  a.cart(x,6.174,0,-.16);
  fixture(w,q.id,'tubeRail',x,10.927,1,-quarter);
  a.service(-x,12.117,1,1.53);
  a.service(-x,13.871,0,1.49);
  a.trunk(-x,16.493,3,.111);
  a.barrel(-x+.192,17.647,1,.724);
  fixture(w,q.id,'steamRiser',x,14.867,1,-quarter);
  fixture(w,q.id,'steamRiser',x,15.921,0,-quarter);
  a.cart(x,21.683,1,.081);
  a.covered(-x,23.116,0,1.486);
  a.trunk(-x+.224,25.027,1,.22);
  fixture(w,q.id,'relayDrone',x-.31,25.327,0,-1.33);
  fixture(w,q.id,'tubeRail',-x-.126,d-2.762,0,quarter);
  fixture(w,q.id,'powerLead',x,d-2.448,0,-quarter);
}
