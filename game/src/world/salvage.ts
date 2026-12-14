/**
 * Dead states remain visible after rupture FX expires. Broken glass
 * accumulates on the side of the opening; a folded skirt or a kicked
 * cable stays with its foot. The unattached remnants are below shoe
 * height. A surviving plinth, mast or case keeps its own fixed collider.
 * Never push fractured geometry or compile a new material during a cut.
 */
import {Rng} from 'kiln-engine/core';
import {Press,Skin,type Point} from './fabricator';
import {Print} from '../lighting/letterpress';
import {black,bolt,coal,copper,iron,mustard,oxide,pair,pi,plaster,quarter,
  seam,steel,turn,wax,zinc} from './hardware';
import {chargePedestal,cooler} from './freight';

/** Individual pieces of tempered glass or enamel skin. Positive bias
 * means the customer is on +Z, not the opposite side of a solid cabinet. */
export function fragments(b:Press,seed:number,tint:number,w:number,d:number,bias=0,glass=true,n=26,y=0) {
  const rng=new Rng(984+seed);
  for(let j=0;j<n;j++) {
    const size=Math.min(w,d)*rng.range(.047,.236),a=rng.range(0,turn);
    const x=w*Math.sin(a)*rng.range(.16,.926);
    const z=bias+Math.cos(a)*d*rng.range(.29,.91);
    const thickness=glass?.007:.012;
    const pigment=rng.pick(glass?[tint,0x5f898d,0xb0bab0,0x244954]:[tint,tint,oxide,iron,steel]);
    b.local(x,y+.012+thickness*.53,z,rng.range(0,turn),()=>{
      b.coat(pigment,glass?Skin.Glass:Skin.Panel).billet([
        [-size*.583,-size*.219],[size*.313,-size*.327],[size*.761,size*.057],
        [size*rng.range(-.31,.11),size*.439],[-size*.419,size*.237]],
        0,thickness,.0019);
      if(j%5===0) b.coat(glass?zinc:coal).box(.019*size,.13*size,thickness*.5,size*.74,.006,.003);
    },-quarter+rng.range(-.093,.093));
  }
}

/** The insulation has curled back from a frayed multi-strand core. */
export function leads(b:Press,x:number,y:number,z:number,n:number,seed:number,up=1) {
  const rng=new Rng(8071+seed);
  for(let j=0;j<n;j++) {
    const a=turn*j/n,c=Math.cos(a),s=Math.sin(a);
    const end=rng.range(.087,.185),r=rng.range(.038,.174),rr=rng.range(.009,.018);
    const q:Point=[x+c*r,y+up*end,z+s*r];
    b.coat(j%2?0x472a24:j%3?coal:0x666348,Skin.Rubber).conduit([
      [x+c*.052,y,z+s*.052],[x+c*.061,y+up*end*.73,z+s*.057],q],rr,.028,9,3);
    b.coat(copper).link(q,[q[0]+c*.021,q[1]+up*.016,q[2]+s*.019],rr*.64,rr*.64,8);
  }
}

function caskFoot(b:Press,k:number) {
  const tint=[0xb96734,0x3a5d65,0xa7a798,0xa5462c][k];
  b.coat(iron,Skin.Rust).drum(0,.027,0,.333,.046,32,.011);
  b.coat(black,Skin.Glass).drum(0,.051,0,.317,.009,36);
  // Thin buckled circumferential wall; it never seals over the oil.
  const edge=(j:number,s:number):Point=>{
    const a=turn*j/38,r=.326+s*(.021*Math.sin(a*5)+.014*Math.sin(a*11));
    return [r*Math.cos(a),s?.069+.017*Math.cos(a*4)+.011*Math.sin(a*11):.027,r*Math.sin(a)];
  };
  b.coat(tint,Skin.Panel);
  for(let i=0;i<38;i++) {
    b.quad(edge(i,0),edge(i,1),edge(i+1,1),edge(i+1,0));
    b.quad(edge(i,0),edge(i+1,0),edge(i+1,1),edge(i,1));
  }
  b.coat(steel).ring(.443,.024,.088,.067,.082,.025,14);
  fragments(b,k,tint,.736,.677,0,false,21);
}
function tornSack(b:Press,k:number) {
  const tint=[0x182029,0x202126,0x182d34][k];
  const rng=new Rng(8201+k);
  for(let j=0;j<5;j++) {
    const a=j*2.39+.681*k;
    b.local(.172*Math.sin(a),.017,.171*Math.cos(a),a,()=>{
      b.coat(tint,Skin.Rubber).cloth(6,5,(i,j)=>{
        const u=i/6,v=j/5;
        return [(u-.5)*(.313+.046*Math.sin(v*12)),
          .013*Math.sin(2.1*u+4.63*v)+.022*Math.sin(pi*v)*Math.abs(Math.cos(19*u+6*v)),
          (v-.5)*.418+.027*Math.cos(u*17)];
      },.343,.418,true);
    });
  }
  for(let j=0;j<11;j++) {
    b.local(rng.range(-.392,.374),.041,rng.range(-.332,.447),rng.range(0,pi),()=>{
      const h=rng.range(.017,.037);
      b.coat(j%2?wax:oxide,Skin.Carbon).box(0,0,0,.067,h,.114,.007);
      b.coat(black,Skin.Decal,.041,Print.Barcode).patch(0,h/2+.002,0,.053,.074);
    });
  }
}
function splinteredPallet(b:Press,k:number) {
  const rng=new Rng(2881+k);
  for(let j=-4;j<=4;j++) {
    const x=j*.242;
    for(const a of pair) {
      const w=rng.range(.122,.207),l=rng.range(.226,.622);
      b.local(x,.031,.43*a,rng.range(-.472,.419),()=>{
        b.coat(j%2?oxide:copper,Skin.Rust).billet([
          [-w*.5,-l*.53],[w*.5,-l*.53],[w*.48,l*.32],[w*.24,l*.42],[w*.111,l*.299],
          [0,l*.57],[-w*.5,l*.481]],0,.042,.004);
        bolt(b,0,-l*.27,.023,.018);
      },-quarter);
    }
  }
  for(const j of pair) {
    b.coat(mustard,Skin.Rubber).conduit([[j*.641,.034,-.749],[j*.697,.058,-.288],
      [j*.674,.067,.576],[j*.513,.039,.859]],.017,.141,8,5);
  }
  fragments(b,k,0x354257,.932,.726,0,false,17,.038);
}
function tornSkip(b:Press,k:number) {
  const color=k?0x395160:0x425b56;
  for(const s of pair) {
    b.local(.514*s,.032,.149,-s*.23,()=>{
      b.coat(color,Skin.Panel).box(0,0,0,.92,.037,.744,.012);
      for(let j=-2;j<=2;j++)b.coat(iron).box(j*.168,.027,0,.059,.026,.51,.011);
      b.coat(wax,Skin.Decal,.023,Print.Danger).patch(.037,.043,-.153,.404,.182);
    });
    for(const a of pair) {
      b.coat(black,Skin.Rubber).ring(s*.932,.029,a*.513,.057,.102,.056,22);
      b.coat(steel).drum(s*.932,.037,a*.513,.053,.06,14,.008);
    }
  }
  fragments(b,k,color,1.21,.838,0,false,26,.005);
}

function wreckedPedestal(b:Press,k:number) {
  chargePedestal(b);
  b.coat(iron,Skin.Rust).ring(0,1.073,0,.17,.341,.087,34);
  b.coat(black).drum(0,1.108,0,.156,.033,24);
  for(let j=0;j<8;j++) {
    const a=turn*j/8;
    bolt(b,.232*Math.cos(a),1.117,.232*Math.sin(a),.027,true);
  }
  leads(b,0,1.117,0,9,3+k);
  fragments(b,k,plaster,.879,.936,0,false,26);
}
function brokenCooler(b:Press,k:number) {
  cooler(b,k,true);
  b.coat(iron).box(0,2.124,.409,1.391,.427,.117,.028);
  b.coat(black,Skin.Glass).box(0,2.124,.473,1.313,.365,.047,.022);
  b.coat(black).box(.54,1.599,.398,.267,.399,.079,.012);
  for(let j=0;j<4;j++) {
    const y=.841+.261*j;
    b.local(-.16,y,.541,0,()=>{
      b.coat(iron,Skin.Rust).box(0,0,0,1.007,.053,.132,.013);
      b.coat(steel).box(.059,.003,.064,.661,.021,.023,.004);
      if(j%2) b.coat(oxide).drum(.136,.079,.023,.046,.131,18,.012);
    },j%2?.099:.213,j===2?-.137:j===3?.029:.005);
  }
  for(const s of pair) {
    for(let j=0;j<5;j++) {
      const y=1.363+.222*(j-2);
      b.local(-.16+.507*s,y,.655,0,()=>{
        b.coat(0x638389,Skin.Glass).billet([[-.038,-.105],[.023,-.105],
          [.068+.063*Math.sin(j*4.71+s),-.013],[.034,.049],[-.038,.107]],0,.013,.003);
      },0,s===1?pi:0);
    }
  }
  fragments(b,22+k,0x92a6af,.873,.434,.935,true,31);
  for(let i=0;i<4;i++)b.local(-.541+i*.402,.053,1.24-i*.179,i*1.319,()=>{
    b.coat(i%2?copper:0x367073,Skin.Panel).drum(0,0,0,.052,.169,14,.009);
    b.coat(zinc).drum(0,.085,0,.042,.014,14,.004);
  },quarter);
}

function burnedPaper(b:Press,k:number) {
  b.coat(iron).drum(0,1.113,0,.028,1.04,11);
  b.coat(zinc).drum(0,1.613,0,.069,.122,12,.014);
  b.coat(iron,Skin.Rust).drum(0,.562,0,.251,.098,24,.021);
  b.coat(coal).ring(0,.524,0,.227,.252,.053,24);
  for(let j=0;j<7;j++) {
    const a=(j+.021*k)*turn/7;
    b.local(0,0,0,a,()=>{
      const y=.477+.014*Math.sin(3*j)-.053*(j%3);
      b.coat(j%3?oxide:seam,Skin.Carbon).ribbon([-.071,.548,.226],[-.059,y-.04,.233],
        [.019,y+.009,.219],[.078,.548,.232]);
      b.coat(copper).link([0,.541,.232],[.025,y-.059,.242],.007,.007,6);
    });
  }
}
export const salvage:Record<string,(b:Press,k:number)=>void>={
  'pallet-broken':splinteredPallet,'cask-broken':caskFoot,'sack-broken':tornSack,
  'skip-broken':tornSkip,'chargePort-broken':wreckedPedestal,'cooler-broken':brokenCooler,
  'paperLight-broken':burnedPaper,
};
