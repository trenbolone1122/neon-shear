/**
 * Maintenance court assembly line. Same standard receiver bolt pattern
 * under a relay cart, a transformer and a gantry's signal. Their different
 * silhouettes, power colours and failure states are visible from the lane.
 */
import {Press,Skin,type Point} from './fabricator';
import {Print} from '../lighting/letterpress';
import {black,bolt,bolts,coal,copper,display,enamel,fan,handwheel,hatch,iron,mustard,oxide,
  pair,pi,plaster,quarter,rust,seam,steel,turn,union,wax,zinc} from './hardware';
import {fragments,leads} from './salvage';

function foot(b:Press,x:number,z:number,w:number,d:number) {
  b.coat(iron,Skin.Rust).box(x,.046,z,w,.093,d,.027);
  b.coat(steel).box(x,.113,z,w-.044,.075,d-.053,.022);
  for(const s of pair)for(const a of pair)bolt(b,x+w*.359*s,.151,z+d*.31*a,.022,true);
}

/** A breakaway road lamp, NOT a load-bearing safety rail. The finials
 * and column brackets have their own persistent, non-cuttable solids. */
function tubeRail(b:Press,k:number,dead=false) {
  const tint=k?0xff5131:0x80d8ff;
  for(const s of pair) {
    const x=1.213*s;
    foot(b,x,0,.337,.392);
    b.coat(iron,Skin.Rust).box(x,.603,0,.138,.927,.143,.027);
    b.coat(steel).box(x,.931,0,.194,.413,.246,.036);
    b.coat(coal).box(x,.94,.129,.136,.348,.021,.009);
    b.coat(mustard,Skin.Mark).box(x,.681,0,.153,.117,.155,.009);
    bolts(b,x,.946,.152,.052,.133,.014);
    if(dead)leads(b,x,.913,.046,4,113+s);
  }
  if(dead) {
    fragments(b,k,tint,1.307,.521,.082,true,27);
    return;
  }
  for(let j=0;j<2;j++) {
    const y=.874+.128*j;
    b.coat(iron).box(0,y,-.039,2.338,.107,.102,.021);
    b.light(tint,j?3.747:2.174).link([-1.153,y,.047],[1.153,y,.047],.059,.059,b.lod?8:16);
    for(let i=-5;i<=5;i++) {
      b.coat(steel).box(.218*i,y,.041,.019,.106,.113,.008);
      if(!b.lod)b.coat(iron).box(.218*i,y,.107,.009,.078,.013,.003);
    }
  }
  b.coat(black,Skin.Rubber).cable([-1.183,.833,-.093],[1.184,.881,-.097],.139,.014,18,7);
}

function junction(b:Press,k:number,dead=false) {
  const trim=k?0x466378:0x8a4728;
  foot(b,0,0,1.192,.698);
  b.coat(iron,Skin.Rust).box(0,.742,0,1.078,1.244,.486,.059);
  b.coat(trim,Skin.Panel).box(0,.812,0,1.122,1.161,.521,.049);
  b.coat(steel).box(0,1.427,.039,1.204,.079,.689,.026);
  b.coat(black,Skin.Rubber).box(0,.825,.273,.968,.994,.053,.013);
  if(dead) {
    for(let j=0;j<4;j++) {
      const y=.465+j*.249;
      b.coat(steel).box(0,y,.307,.865,.092,.047,.013);
      for(let i=0;i<7;i++) {
        const x=(i-3)*.112;
        b.coat(j%2?coal:oxide).box(x,y,.346,.073,.117,.063,.012);
        bolt(b,x,y,.378,.013);
      }
    }
    for(let i=0;i<9;i++) {
      const x=(i-4)*.092;
      b.coat(i%2?copper:coal,Skin.Rubber).conduit([[x,1.276,.321],[x*1.081,.988,.465],
        [x*.84,.774+.093*Math.cos(i),.397],[x*.616,.613+.081*Math.sin(i),.486]],.012,.058,8,5);
    }
    b.local(0,.047,.974,-.167,()=>{
      b.coat(trim,Skin.Panel).box(0,0,0,.957,.978,.053,.013);
      b.coat(wax,Skin.Decal,.064,Print.Danger).panel(0,0,.029,.681,.374);
    },-quarter);
    return;
  }
  hatch(b,0,.805,.298,.944,.994,trim,Print.Danger,true);
  display(b,-.131,1.188,.375,.398,.119,Print.Serial,0xf5ce76,2.143);
  for(let j=0;j<3;j++) b.light(j===2?0xfd4619:0x6deff8,2.617).box(.154+j*.091,1.185,.397,.051,.063,.047,.011);
  for(const a of pair)b.local(.554*a,.647,0,a*quarter,()=>{
    hatch(b,0,0,.017,.31,.591,enamel,Print.Grid,true);
    b.coat(coal,Skin.Rubber).conduit([[0,.421,.034],[0,.318,.154],[0,-.183,.154],
      [-.097,-.327,.12],[0,-.41,-.049]],.024,.115,9,5);
  });
}

/** Portable take-up reel. An actual helical cable wraps in two layers;
 * radial slots in the cheeks expose a contrasting drum. */
function powerLead(b:Press,k:number,dead=false) {
  const jacket=k?0xaf5b2b:0x238897;
  if(dead) {
    fragments(b,18+k,jacket,.744,.706,0,false,24);
    for(let j=0;j<3;j++) {
      const p:Point[]=[];
      for(let i=0;i<=16;i++) {
        const a=i*.234+.41*j;
        p.push([(.388+.092*j)*Math.cos(a),.043+.009*Math.sin(3*a),.41*Math.sin(a)-.22*j]);
      }
      b.coat(j%2?coal:jacket,Skin.Rubber).tube(p,.022,9);
    }
    return;
  }
  for(const s of pair) {
    b.coat(iron).box(.131*s,.069,0,.093,.136,.888,.028);
    b.coat(steel).conduit([[.194*s,.083,-.367],[.192*s,.447,-.071],[.191*s,.481,.092],
      [.171*s,.09,.384]],.037,.124,10,5);
  }
  b.local(0,.502,0,0,()=>{
    b.coat(oxide,Skin.Rust).drum(0,0,0,.233,.483,32,.019);
    b.coat(iron).drum(0,0,0,.079,.701,21,.011);
    for(const s of pair) {
      const y=.223*s;
      b.coat(enamel).ring(0,y,0,.316,.407,.048,b.lod?22:42);
      b.coat(steel).ring(0,y,0,.106,.173,.068,20);
      b.coat(iron).drum(0,.212*s,0,.124,.14,22,.022);
      for(let j=0;j<7;j++) {
        b.local(0,y,0,j*turn/7,()=>{
          b.coat(steel).box(.245,0,0,.213,.043,.074,.012);
          bolt(b,.357,.028*s,0,.021,true);
        });
      }
    }
    for(let j=0;j<2;j++) {
      const p:Point[]=[],rows=b.lod?15:32;
      for(let i=0;i<9*rows+1;i++) {
        const a=turn*i/rows,r=.251+.041*j;
        p.push([r*Math.cos(a),(.172-.038*i/rows)*(j?-1:1),r*Math.sin(a)]);
      }
      b.coat(j?jacket:coal,Skin.Rubber).tube(p,.019,b.lod?6:10);
    }
  },0,quarter);
  b.coat(jacket,Skin.Rubber).conduit([[.178,.772,.081],[.34,.582,.342],[.31,.158,.433],
    [.259,.029,.36],[.073,.044,.347],[-.238,.097,.338]],.022,.117,11,8);
  b.coat(black).box(-.263,.143,.372,.147,.218,.161,.036);
  b.light(k?0xffb444:0x49eeff,3.716).box(-.265,.164,.461,.09,.093,.043,.011);
}

/** Parked relay tender. Its glass eyes, shock boots and conduit saddle
 * are specific to the utility route. It is a breakable prop, not AI. */
function relayDrone(b:Press,k:number,dead=false) {
  const shell=k?0xac5938:0x839ba0,light=k?0xffad71:0x43f7ff;
  foot(b,0,0,.983,.791);
  b.coat(black).box(0,.139,0,.811,.072,.572,.022);
  if(dead) {
    b.coat(oxide,Skin.Rust).drum(0,.17,0,.229,.021,18,.009);
    leads(b,0,.173,0,9,k);
    fragments(b,k,shell,1.057,.841,0,false,29);
    return;
  }
  for(const side of pair) {
    for(const a of pair) {
      b.local(.341*side,.279,a*.191,0,()=>{
        b.coat(black,Skin.Rubber).drum(0,0,0,.132,.157,b.lod?12:23,.027);
        b.coat(iron).drum(0,0,0,.091,.183,18,.017);
        b.coat(copper).drum(0,0,0,.043,.187,11);
      },0,quarter);
    }
    b.coat(iron).link([side*.351,.211,0],[side*.274,.594,.06],.081,.081,11);
    b.coat(coal,Skin.Rubber).conduit([[side*.348,.539,-.134],[side*.442,.439,-.072],
      [side*.43,.364,.164],[side*.262,.279,.197]],.033,.087,10,5);
    b.coat(steel).drum(.387*side,.547,0,.124,.116,18,.013);
  }
  b.coat(iron,Skin.Rust).box(0,.573,0,.648,.543,.461,.114);
  b.coat(shell,Skin.Panel).box(0,.683,0,.741,.423,.503,.097);
  b.coat(black,Skin.Glass).box(0,.754,.196,.628,.252,.197,.077);
  for(const s of pair)b.local(.153*s,.761,.3,0,()=>{
    b.coat(iron).drum(0,0,0,.116,.061,24,.017);
    b.light(light,4.342).ring(0,.033,0,.059,.091,.023,23);
    b.coat(0x163142,Skin.Glass).drum(0,.046,0,.052,.039,22,.017);
  },quarter);
  b.coat(steel).drum(0,.897,0,.174,.077,19,.012);
  b.coat(shell,Skin.Panel).drum(0,.959,0,.151,.078,23,.018);
  b.light(light,3.177).ring(0,.962,0,.129,.156,.024,25);
  b.coat(iron).drum(.187,1.047,-.113,.021,.32,9);
  b.coat(oxide).drum(.187,1.218,-.113,.046,.073,12,.011);
  b.coat(wax,Skin.Decal,.132,Print.Relay).panel(0,.546,.269,.348,.113);
}

function steamRiser(b:Press,k:number,dead=false) {
  const tint=k?0x925536:0x53717a;
  foot(b,0,0,.731,.749);
  b.coat(iron,Skin.Rust).drum(0,.183,0,.318,.139,31,.017);
  union(b,0,.244,0,.196);
  if(dead) {
    b.coat(oxide,Skin.Rust).ring(0,.317,0,.171,.199,.116,26);
    b.coat(black).drum(0,.339,0,.174,.017,27);
    fragments(b,k,tint,.843,.739,0,false,21);
    return;
  }
  b.coat(tint,Skin.Rust).lathe(0,0,0,[[0,.206],[.194,.206],[.188,.553],
    [.257,.612],[.272,.697],[.27,1.117],[.211,1.174],[.184,1.223],[.179,1.552],
    [.151,1.552],[.126,1.239],[0,1.203]],b.lod?19:34);
  union(b,0,.483,0,.194,false);
  union(b,0,1.341,0,.199,false);
  b.coat(iron).drum(0,1.617,0,.247,.066,32,.018);
  for(const a of pair)b.coat(steel).box(.134*a,1.551,0,.041,.193,.067,.013);
  b.local(0,.912,.261,0,()=>{
    b.coat(iron).drum(0,0,0,.152,.278,24,.017);
    b.coat(steel).drum(0,.189,0,.032,.194,13);
  },quarter);
  handwheel(b,0,.912,.551,.245,k?mustard:rust);
  b.coat(copper).conduit([[-.168,.441,0],[-.343,.441,0],[-.343,1.073,0],
    [-.309,1.15,.15],[-.152,1.16,.197]],.024,.093,11,5);
  b.coat(iron).box(.156,.919,-.16,.292,.379,.267,.029);
  b.coat(wax,Skin.Decal,.079,Print.Danger).panel(.212,.73,.228,.192,.097);
}
export const repairYard:Record<string,(b:Press,k:number)=>void>={};
for(const [name,make] of Object.entries({tubeRail,junction,powerLead,relayDrone,steamRiser})) {
  repairYard[name]=make;
  repairYard[name+'-broken']=(b,k)=>make(b,k,true);
}
