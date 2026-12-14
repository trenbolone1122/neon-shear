/**
 * The outward faces of the lift district. The datum of a high rise is the
 * walking level of its owner section, not the geometric centre hundreds of
 * metres down its plinth. Storeys are counted from that datum. The plan
 * narrows independently on two axes above the service bridge. The stair,
 * service and roof plants are instanced, but their placement, bearing and
 * permanent collision are resolved on the same survey as the building.
 */
import { type District,type Frame,type Placement,type Section,type Solid,type TriangleShell,at,frame,localStation,localX,V } from './blueprint';
import { Press,Skin,type Point } from './fabricator';
import { Print } from '../lighting/letterpress';
import { black,coal,copper,enamel,iron,oxide,pair,pi,quarter,rust,seam,steel,turn,wax,zinc,
  bolt,hatch,lamp,mustard,railRun,union } from './hardware';
import { locate,part,relative,setPiece } from './landing';
import { proportions } from './signs';
import { lineDry } from './tenants';
import { bundle,layConduit,tubeShell } from './suspension';

const bands=[0x8ae9ff,0x52cefa,0xf45a3b,0xff952d,0xe7225a,0x77ffe7,0xf1c892,0xa6e1e5];
const lacquers=[0x4f575b,0x454c51,0x525b60,0x865647,0x545562,0x285661,0x71655a,0x396066];
const steelwork=[0x27303a,0x5f4141,0x333f47,0x4c4a49,0x27434c];
const pitch=3.742;
const ribbon=4*pitch;

/** A vertical row of vents with a white drip lip, a bed of dim fluorescents
 * and slats mounted in separate banks. Only the face towards the lane needs
 * a second side on the grille; the rest return into the concrete throat. */
function louvre(b:Press,x:number,y:number,z:number,w:number,h:number,glow:number,c:number) {
  b.coat(black,Skin.Slats).box(x,y,z,w,h,.337);
  b.coat(steel,Skin.Rust).box(x,y+h*.487,z+.12,w+.019,.116,.331);
  b.coat(seam,Skin.Rust).box(x,y-h*.491,z+.134,w+.009,.173,.38);
  for(let j=0;j<6;j++) {
    const v=y+(j-2.5)*h*.138;
    b.coat(enamel,Skin.Rust).box(x,v,z+.203,w*.972,.048,.167);
    if(j===2||j===4) b.light(c,glow).panel(x,v+.058,z+.18,w*.873,.06);
  }
}

interface Step {x:number;z:number;w:number;d:number;low:number;high:number}
function cuts(o:Solid,q:Section) {
  const a=Math.abs(o.variant),h=o.size.y*.5,w=o.size.x,d=o.size.z;
  const datum=q.origin.y-o.origin.y;
  const first=datum+pitch*(4+a%3);
  const high=h-Math.min((h-first)*.454,7+1.36*(a%13));
  const dx=w*(.079+.028*(a%3)),dz=d*(.061+.019*(a%4));
  const ix=(a%2?1:-1)*dx,iz=(a%3?1:-1)*dz;
  return {datum,steps:[
    {x:0,z:0,w,d,low:-h,high:first},
    {x:ix*.379,z:iz*.353,w:w-dx*1.47,d:d-dz*1.64,low:first,high},
    {x:ix*.614,z:iz*.819,w:w-dx*2.63,d:d-dz*3.75,low:high,high:h},
  ]};
}

/** One contiguous stepped shell for the building skin. The top triangles
 * are first so the weather map follows the actual overhangs; a small deck
 * remains exposed to rain below each narrower service floor. A single
 * cuboid mask around the old tower blocked the air above those ledges. */
function occupiedShell(o:Solid,q:Section):TriangleShell {
  const positions:number[]=[],top:number[]=[],walls:number[]=[];
  function ring(x:number,y:number,z:number,w:number,d:number) {
    const first=positions.length/3;
    for(const i of [0,1,2,3]) {
      const corner=at(o,x+(i===0||i===3?-w:w)*.5,y,-z+(i<2?-d:d)*.5);
      positions.push(corner.x,corner.y,corner.z);
    }
    return first;
  }
  function link(a:number,b:number,flat=false) {
    const dst=flat?top:walls;
    for(let i=0;i<4;i++) {
      const j=(i+1)%4;
      dst.push(a+i,a+j,b+j,a+i,b+j,b+i);
    }
  }
  const steps=cuts(o,q).steps;
  let prior=-1;
  for(const f of steps) {
    const base=ring(f.x,f.low+(prior<0?0:.259),f.z,f.w,f.d);
    if(prior<0) walls.push(base,base+2,base+1,base,base+3,base+2);
    else link(prior,base,true);
    const head=ring(f.x,f.high-.406,f.z,f.w,f.d);
    link(base,head);
    const lip=ring(f.x,f.high-.406,f.z,f.w+1,f.d+.982);
    link(head,lip);
    prior=ring(f.x,f.high+.259,f.z,f.w+1,f.d+.982);
    link(lip,prior);
  }
  const cap=steps[2];
  const x=cap.x-cap.w*.066,z=cap.z+cap.d*.061;
  const foot=ring(x,cap.high+.259,z,cap.w*.716,cap.d*.729);
  link(prior,foot,true);
  const head=ring(x,cap.high+2.972,z,cap.w*.716,cap.d*.729);
  link(foot,head);
  const brim=ring(x,cap.high+2.972,z,cap.w*.831,cap.d*.772);
  link(head,brim);
  const end=ring(x,cap.high+3.287,z,cap.w*.831,cap.d*.772);
  link(brim,end);
  top.push(end,end+1,end+2,end,end+2,end+3);
  // The HVAC risers and aerials share the same broadphase owner, but
  // remain disjoint. The valleys between them do not become a solid box.
  const k=Math.abs(o.variant);
  for(let i=0;i<7;i++) {
    const antenna=i>=3;
    const u=cap.x+cap.w*(antenna?(i-3)*.113-.263:i*.21-.238);
    const v=cap.z+cap.d*(antenna?.242:-.163);
    const width=antenna?.122:cap.w*.161,depth=antenna?.117:cap.d*.238;
    const high=antenna?7.871+(k*3+(i-3)*7)%11:5.69+(i*43+k*13)%5;
    const low=ring(u,cap.high+3.288,v,width,depth);
    const roof=ring(u,cap.high+high,v,width,depth);
    link(low,roof);
    walls.push(low,low+2,low+1,low,low+3,low+2);
    top.push(roof,roof+1,roof+2,roof,roof+2,roof+3);
  }
  return {positions:new Float32Array(positions),indices:new Uint32Array(top.concat(walls)),topCount:top.length/3};
}

/** Tangent frontage of a structural step. Geometry carries the service
 * stringers and spandrels. Behind them, each aperture is an independent
 * ray-volume projected through this storey's pitch. */
function ribbonWall(b:Press,step:Step,w:number,datum:number,front:boolean,face:number,k:number,level:number,tint:number) {
  const y=(step.high+step.low)*.5,h=step.high-step.low;
  const address=k*53+face*13+level*201;
  const nx=Math.max(2,Math.round((w-.93)/(k%3===0?2.679:k%3===1?2.18:3.266)));
  const deckH=(k%5===1?1.326:.876);
  const span=w-.88;
  const ny=Math.max(1,Math.round((h-.517)/pitch));
  const storey=(h-.517)/ny;
  const first=y-h*.5+.269;
  const post=span/nx;
  const c=steelwork[(face+k)%steelwork.length];
  const ledge=lacquers[k%lacquers.length];
  b.suites(0,y,.016,span,h-.517,nx,ny,k%4,k%5===0?1.4:1.17,address);
  for(const j of pair) {
    const end=j*(w*.5-.221);
    b.coat(c,Skin.Rust).box(end,y,.17,.563,h+.08,.584);
    b.coat(steel,Skin.Rust).box(end+.127*j,y,.44,.151,h+.062,.229);
    b.coat(black,Skin.Rubber).box(end-.154*j,y,.269,.069,h,.557);
    if(!front&&k%3!==1) continue;
    if(j===(k%2?1:-1)) {
      const length=Math.min(h-.36,29);
      const center=level?y:datum+pitch;
      b.light(tint,1.218).panel(end,center,.569,.067,length);
    }
  }
  // A deep, offset core instead of a uniformly rectangular window grid.
  const line=k%2===0?Math.floor(nx*.363):Math.ceil(nx*.707);
  const dock=post*(line-nx*.5);
  const start=Math.max(step.low,datum-41),end=Math.min(step.high,datum+72);
  if(k%4!==2&&end-start>1) {
    const railWidth=front?.828:.412;
    b.coat(c,Skin.Facade).box(dock,(start+end)*.5,.223,railWidth,end-start,.712);
    b.coat(steel,Skin.Rust).box(dock-railWidth*.35,(start+end)*.5,.541,.078,end-start,.173);
    if(front) b.coat(oxide,Skin.Rust).box(dock+.093,(start+end)*.5,.586,.213,end-start,.219);
  }
  if(front) for(let i=1;i<nx;i++) {
    const x=post*(i-nx*.5);
    b.coat(c,Skin.Rust).box(x,y,.103,k%3===1?.19:.097,h-.27,.207);
  }
  const phase=(k+face+level)%4;
  for(let r=0;r<=ny;r++) {
    const v=first+storey*r,close=Math.abs(v-datum)<38;
    if(!close && r%4!==phase && r!==ny && r!==0) continue;
    if(r===ny||r===0||r%4===phase) {
      const chimney=front&&close&&((r+address)%3)!==2;
      const height=chimney?deckH+.563:deckH;
      b.coat(ledge,Skin.Facade).box(0,v,.132,w+.278,height,.693);
      b.coat(c,Skin.Rust).box(0,v-height*.44,.306,w+.479,.169,.733);
      if(!close&&!front) continue;
      b.coat(steel,Skin.Rust).box(0,v+height*.493,.461,w+.347,.084,.219);
      if(chimney) {
        louvre(b,-w*.151,v,.614,w*.398,height*.739,(r+level)%3===1?1.787:.282,tint);
        const x1=w*.257;
        for(let j=0;j<3;j++) b.coat((j+r)%2?enamel:c,Skin.Panel)
          .box(x1+post*(j-1)*.48,v,.519,post*.439,height*.784,.217);
        b.coat(wax,Skin.Decal,.076,r%3===1?Print.Serial:Print.Grid)
          .panel(x1,v,.64,post*.421,.573);
      }
      if((r+address)%3===0) {
        const count=Math.ceil(w/3.69);
        for(let j=0;j<count;j++) {
          const x=(j+.5-count*.5)*w*.927/count;
          b.light(tint,j%2===0?1.716:.616).panel(x,v-height*.37,.683,w*.592/count,.043);
        }
      }
    } else {
      const width=r%3===1||!front?w+.108:w+.633;
      b.coat(ledge,Skin.Facade).box(0,v,.093,width,.363,r%3===2?.564:.416);
      if(front) {
        b.coat(c,Skin.Rust).box(0,v-.214,.337,width,.087,.209);
        const x=(r%2?1:-1)*w*.329;
        b.coat(0x342a25,Skin.Streak,0,address+r).panel(x,v-.023,.384,1.426,.302);
      }
    }
  }
}

function terrace(b:Press,cut:Step,k:number,level:number,c:number) {
  const v=cut.high;
  b.coat(iron,Skin.Rust).box(cut.x,v-.147,cut.z,cut.w+1,.514,cut.d+.982);
  b.coat(black,Skin.Rubber).box(cut.x,v+.183,cut.z,cut.w+.671,.121,cut.d+.668);
  b.coat(steel,Skin.Facade).box(cut.x,v+.373,cut.z,cut.w+.231,.269,cut.d+.436);
  for(const i of pair) for(const j of pair) {
    const x=cut.x+i*cut.w*.469,z=cut.z+j*cut.d*.47;
    b.coat(iron).box(x,v+.441,z,.491,.983,.521);
    b.light((i+j+k+level)%5===0?0xff4718:c,2.863).box(x,v+.961,z,.212,.145,.216);
  }
}

/** A layer stack with lit returns on all sides. At distance it is the
 * subpixel lamps, mechanical floors and unequal mast heights that remain. */
export function inhabitedMass(b:Press,o:Solid,q:Section) {
  b.resetFrame(o);
  const k=Math.abs(o.variant),side=localX(q,o.origin.x,o.origin.z)<0?-1:1;
  const c=bands[k%bands.length],site=cuts(o,q);
  for(let level=0;level<site.steps.length;level++) {
    const step=site.steps[level],h=step.high-step.low;
    b.coat(o.paint,Skin.Facade).box(step.x,(step.high+step.low)*.5,step.z,step.w,h,step.d);
    for(let i=0;i<4;i++) {
      const n=i%2?step.d:step.w,d=i%2?step.w:step.d;
      const front=(side===1?i===3:i===1)||i===0;
      b.local(step.x,0,step.z,i*quarter,()=>b.local(0,0,d*.5,0,()=>{
        ribbonWall(b,step,n,site.datum,front,i,k,level,c);
      }));
    }
    terrace(b,step,k,level,c);
  }
  const crown=site.steps[2];
  b.local(crown.x,crown.high,crown.z,0,()=>{
    b.coat(iron,Skin.Facade).box(-.066*crown.w,1.722,crown.d*.061,crown.w*.716,2.942,crown.d*.729);
    b.coat(steel,Skin.Rust).box(-.066*crown.w,3.129,crown.d*.061,crown.w*.831,.315,crown.d*.772);
    for(let i=0;i<3;i++) {
      const x=crown.w*(i*.21-.238),h=(i*43+k*13)%5+3;
      b.coat(enamel,Skin.Rust).box(x,h*.5+2.69,-crown.d*.163,crown.w*.157,h,crown.d*.23);
      b.coat(black,Skin.Slats).box(x,h+2.317,-crown.d*.163,crown.w*.169,.357,crown.d*.24);
      b.light(i===0?c:0xfe4a17,2.412).box(x,h+2.546,-crown.d*.164,.113,.177,.117);
    }
    for(let i=0;i<4;i++) {
      const x=crown.w*(.113*i-.263),z=crown.d*.242,h=6.5+(k*3+i*7)%11;
      b.coat(iron).box(x,h*.5+1.371,z,.122,h,.117);
      b.coat(steel).box(x,h*.671+1.234,z,.181,.219,.192);
      b.coat(enamel).box(x,h+1.038,z,1.213,.063,.067);
      b.light(0xff391e,4.237).box(x,h+1.377,z,.093,.129,.089);
    }
  });
}

/** Permanent steel balcony. Do not scatter it into separate one-use props;
 * the same fabrication is repeated at staggered bearing points. */
export function servicePorch(b:Press,k:number) {
  const trim=[oxide,steel,0xb88f56,enamel][k%4],hue=bands[(k*3+1)%bands.length];
  b.coat(iron,Skin.Rust).box(0,0,1.261,7.27,.174,2.506,.026);
  b.coat(steel,Skin.Grate).box(0,.103,1.33,7.163,.087,2.331,.013);
  b.coat(seam,Skin.Rubber).box(0,-.183,2.021,7.323,.224,.313,.022);
  for(let i=0;i<=5;i++) {
    const x=(i-2.5)*1.426;
    b.coat(iron).box(x,-.154,1.239,.194,.14,2.595);
    if(i%2===0||i===5) {
      b.coat(steel,Skin.Rust).link([x,-1.988,.263],[x,-.189,2.379],.139,.163);
      b.coat(iron,Skin.Rust).box(x,-1.667,.223,.314,1.197,.413);
    }
  }
  if(!b.lod) {
    railRun(b,0,.128,2.473,7.174,trim,1.112);
    for(const s of pair) b.local(s*3.566,.116,1.308,quarter,()=>railRun(b,0,0,0,2.336,iron,1.111));
  } else {
    for(let i=0;i<=6;i++) b.coat(iron).box(1.19*(i-3),.668,2.461,.054,1.199,.079);
    for(const v of [.199,.813,1.214]) b.coat(trim).box(0,v,2.46,7.192,.057,.077);
  }
  for(const s of pair) {
    const x=3.472*s;
    b.coat(iron).box(x,1.316,.57,.161,2.557,.179);
    b.coat(steel).link([x,2.518,.572],[x,1.244,2.358],.037,.037,7);
    b.coat(black).box(x,-.162,2.411,.27,.26,.317);
    b.light(hue,2.837).box(x,-.174,2.593,.178,.081,.079);
  }
  if(k%2===1) {
    for(const s of pair) {
      const x=s*1.976;
      b.coat(0x404851,Skin.Facade).box(x,.834,1.152,1.931,1.361,1.446,.076);
      b.coat(seam).box(x,.864,1.894,1.737,1.127,.061);
      for(let i=0;i<7;i++) b.coat(enamel).box(x,.391+i*.153,1.961,1.661,.051,.112);
      b.light(hue,.797).box(x,1.182,1.937,1.524,.078,.047);
      if(b.lod) continue;
      b.coat(copper).conduit([[x,.89,1.338],[x+s*1.171,.967,1.361],
        [x+s*1.159,2.942,1.361],[x+s*1.159,2.947,.02]],.094,.189,11,5);
    }
    if(!b.lod) lamp(b,.013,1.531,.631,1.349,hue,2.19,true);
  } else {
    for(let i=0;i<4;i++) {
      const x=-2.562+i*1.079,h=.42+((i*13+k)%4)*.183,z=i%2?1.212:1.647;
      b.coat(i%3===0?oxide:enamel,Skin.Panel).box(x,h*.5+.139,z,.827,h,.726,.031);
      b.coat(iron,Skin.Rust).box(x,h+.146,z,.849,.072,.729);
      b.coat(0xd4b496,Skin.Decal,.073,Print.Barcode).panel(x,h*.688+.153,z+.365,.293,.121);
    }
    if(!b.lod) lineDry(b,-.261,2.438,1.536,5.432,18+k);
    b.coat(black).cable([-3.463,2.516,.586],[3.462,2.539,.627],.316,.033,19,8);
  }
  b.coat(0x826861,Skin.Caution).box(2.086,.563,2.519,1.121,.223,.03);
}

/** Two opposing flights with individual pans, stringers, balusters and
 * kick plates. Their exact flight shell is generated from the same math
 * below; no full-height invisible wall fills the hole under a stair. */
const stairSteps=14,stairRun=4.662,stairRise=pitch,stepWidth=1.056;
const incline=(i:number)=>i?1:-1;
function ascent(j:number,t:number):Point {
  return [incline(j)*(t-.5)*stairRun,(j+t)*stairRise,j?2.271:1.113];
}
export function escapeFlight(b:Press,k:number) {
  const edge=k?0xcf7f37:enamel,glow=k?0xff7b38:0x70e7ff;
  for(const j of [0,1]) {
    const start=ascent(j,0),end=ascent(j,1);
    const x=j?-3.016:3.016,y=j*stairRise;
    b.coat(iron,Skin.Rust).box(x,y-.079,1.469,1.446,.159,2.763,.021);
    b.coat(steel,Skin.Grate).patch(x,y+.004,1.47,1.428,2.731,false);
    b.coat(iron,Skin.Rust).box(x,y-.186,2.716,1.526,.217,.224);
    for(const s of pair) {
      const z=start[2]+stepWidth*.478*s;
      b.coat(iron,Skin.Rust).link([start[0],start[1]-.117,z],[end[0],end[1]-.117,z],.163,.147);
      b.coat(edge,Skin.Rust).link([start[0],start[1]+1.118,z],[end[0],end[1]+1.118,z],.063,.063,9);
      b.coat(steel,Skin.Rust).link([start[0],start[1]+.589,z],[end[0],end[1]+.589,z],.034,.034);
      for(let i=0;i<=stairSteps;i+=2) {
        const p=ascent(j,i/stairSteps);
        b.coat(enamel).box(p[0],p[1]+.519,z,.048,1.177,.053);
      }
      const u=x+s*.564;
      b.coat(iron).box(u,y+.512,2.819,.081,1.187,.087);
    }
    b.coat(edge).box(x,y+1.115,2.819,1.497,.067,.071);
    b.coat(steel).box(x,y+.573,2.819,1.497,.036,.044);
    for(let i=0;i<stairSteps;i++) {
      const p=ascent(j,(i+.5)/stairSteps);
      b.coat(i%2?enamel:steel,Skin.Serrated).box(p[0],p[1]+.051,p[2],stairRun/stairSteps+.013,.089,stepWidth);
      if(i%4===0) b.light(glow,1.714).box(p[0],p[1]+.037,p[2]+.536,.201,.036,.023);
    }
    b.coat(iron,Skin.Rust).link([x,y-1.86,.269],[x,y-.141,2.538],.193,.166);
    if(!b.lod) {
      b.coat(trimColor(k)).box(x,y+.527,2.887,1.213,.327,.028);
      b.coat(0xbb9958,Skin.Caution).panel(x,y+.532,2.909,1.146,.211);
      lamp(b,x,y-.246,2.649,.774,glow,2.571,true);
    } else b.light(glow,1.681).box(x,y-.189,2.84,.657,.063,.074);
  }
  for(const s of pair) {
    const x=s*3.659;
    b.coat(iron,Skin.Rust).box(x,stairRise,2.746,.173,stairRise*2+.202,.174);
    b.coat(iron,Skin.Rust).box(x,stairRise,.461,.219,stairRise*2+.2,.319);
    b.coat(steel).link([x,0,.411],[x,stairRise,2.717],.079,.079);
    b.coat(steel).link([x,stairRise*2,.411],[x,stairRise,2.717],.079,.079);
    if(!b.lod) b.coat(coal,Skin.Rubber).cable([x,stairRise*1.971,.449],[x,stairRise*1.16,2.717],.54,.029,17,7);
  }
}
const trimColor=(k:number)=>k?oxide:iron;

/** A wet ladder and four insulated downpipes with clamps, expansion
 * bellows and a split greywater box at the middle maintenance floor. */
export function ventSpine(b:Press,k:number) {
  const h=ribbon*2,tint=bands[(k+2)%8];
  b.coat(iron,Skin.Facade).box(0,0,.583,2.483,h,.673,.064);
  b.coat(seam,Skin.Slats).box(.032,.012,.915,2.331,h-.112,.184);
  const widths=[.189,.084,.236,.111];
  const centers=[-.916,-.536,-.088,.394];
  for(let i=0;i<4;i++) {
    const x=centers[i],r=widths[i],z=i===2?1.333:1.221;
    b.coat(i===1?copper:i===2?oxide:enamel,Skin.Rust).drum(x,0,z,r,h+.024,14);
    for(let j=-4;j<=4;j++) {
      const y=j*3.466+.129;
      b.coat(steel,Skin.Rust).drum(x,y,z,r*1.226,.192,12);
      if(!b.lod) b.coat(black,Skin.Rubber).drum(x,y+.013,z,r*1.238,.053,12);
    }
  }
  for(const s of pair) {
    const x=.918+s*.278;
    b.coat(steel,Skin.Rust).box(x,0,1.347,.079,h,.091);
    b.coat(iron,Skin.Rust).box(1.289*s,0,.773,.135,h,.486);
  }
  for(let j=-35;j<=35;j++) b.coat(j%10===0?mustard:enamel).box(.918,j*.418,1.361,.609,.043,.091);
  for(let j=-3;j<=3;j++) {
    const y=j*4.234;
    b.coat(iron,Skin.Rust).box(-.013,y,1.491,2.966,.196,.306);
    b.light(tint,j%2===1?1.476:.577).box(-.345,y,1.66,1.129,.058,.037);
    if(b.lod) continue;
    b.coat(black,Skin.Rubber).cable([-1.176,y,.894],[.411,y+.539,1.654],.847,.051,17,8);
    for(let i=0;i<3;i++) bolt(b,-1.131+i*.846,y,1.659,.061);
  }
  b.coat(iron,Skin.Panel).box(-.419,.385,1.572,1.717,2.581,.752,.089);
  if(!b.lod) hatch(b,-.422,.388,1.962,1.59,2.341,enamel,Print.Vent,true);
  else b.coat(enamel,Skin.Slats).panel(-.421,.378,1.961,1.49,2.283,false);
  b.coat(0xbb7c39,Skin.Caution).panel(-.387,-.716,2.061,1.618,.281);
  for(const side of pair) {
    b.coat(iron,Skin.Rust).box(-.411,side*8.257,1.683,2.461,3.306,.713,.084);
    louvre(b,-.391,side*8.257,2.038,2.003,2.842,1.363,tint);
  }
}

/** Enclosed passenger links and open service cassettes have the same
 * bearing points, and can be mixed in one run between asymmetric blocks. */
const segment=4.163;
export function highCrossing(b:Press,k:number) {
  const warm=k===1,open=k===2;
  const c=warm?0xffbb6a:open?0xff4d21:0x51caff;
  b.coat(iron,Skin.Rust).box(0,-.211,0,segment,.449,3.151);
  b.coat(black,Skin.Slats).box(0,-.634,0,segment-.043,.379,2.774);
  b.coat(steel,Skin.Rust).box(0,2.967,0,segment,.287,3.329);
  if(!open) b.coat(seam,Skin.Facade).box(0,1.411,0,segment,2.798,2.184);
  for(const s of pair) b.local(0,0,s*1.269,s<0?pi:0,()=>{
    b.coat(enamel).box(0,.484,.039,segment,.99,.387);
    b.coat(seam).box(0,2.651,.011,segment,.381,.413);
    if(!open) b.suites(0,1.735,.072,segment-.138,1.651,2,1,2,1.739,77+k*4);
    for(let i=-1;i<=1;i++) b.coat(iron,Skin.Rust).box(i*(segment*.5-.071),1.461,.191,.137,2.906,.214,.019);
    b.coat(steel,Skin.Rust).link([-segment*.491,.033,.357],[segment*.49,2.832,.357],.194,.172);
    b.coat(steel,Skin.Rust).link([-segment*.491,2.832,.357],[segment*.49,.033,.357],.119,.149);
    b.coat(black,Skin.Rubber).box(0,-.177,.317,segment-.044,.229,.204);
    b.light(c,1.821).box(.221,-.218,.434,segment*.462,.087,.052);
    if(!b.lod) {
      b.coat(steel).box(0,.693,.251,segment,.069,.109);
      b.coat(iron).box(0,2.719,.394,segment,.142,.247);
      b.coat(0xad763b,Skin.Caution).panel(-1.429,-.206,.429,.661,.116);
    }
  });
  for(let j=-2;j<=2;j++) b.coat(j===-1?oxide:iron,Skin.Rust)
    .link([-segment*.5,-.907,j*.527],[segment*.5,-.907,j*.527],.319,.319,11);
  b.coat(steel,Skin.Rust).box(-1.709,-.996,0,.186,.246,2.783);
  if(!b.lod) b.coat(coal,Skin.Rubber).cable([-2.063,-.723,1.073],[2.063,-.723,1.073],.761,.033,19,8);
}

/** Stairway collision: two closed, step-exact sawtooth wedges, transformed
 * once into district space. The structure below a flight is still open. */
function treads(w:District,q:Section,p:Placement,flight:number) {
  const n=stairSteps,profile:[number,number][]=[];
  const rise=stairRise/n;
  for(let i=0;i<n;i++) {
    const y=(flight+i/n)*stairRise+.095+rise*.5;
    profile.push([(i/n-.5)*stairRun,y],[((i+1)/n-.5)*stairRun,y]);
  }
  const z=ascent(flight,0)[2],points:number[]=[],triangles:number[]=[];
  for(let i=0;i<n;i++) {
    const first=profile[2*i],second=profile[2*i+1];
    const y=first[1],id=points.length/3;
    for(const side of [1,-1]) for(const yy of [y,y-rise-.177]) for(const edge of [first,second]) {
      const v=at(p,incline(flight)*edge[0],yy,-z-side*stepWidth*.5);
      points.push(v.x,v.y,v.z);
    }
    const tri=[0,1,5,0,5,4, 2,6,7,2,7,3, 0,2,3,0,3,1, 4,5,7,4,7,6, 0,4,6,0,6,2, 1,3,7,1,7,5];
    // Positive local X points in the ascent direction on flight 1.
    // At that yaw the top four corners point up with this order.
    if(incline(flight)<0) tri.reverse();
    for(const k of tri) triangles.push(id+k);
  }
  const a=ascent(flight,0),b=ascent(flight,1);
  for(const direction of pair) {
    const z0=-a[2]-stepWidth*.478*direction;
    for(const y of [1.118,.589,-.117]) {
      const rod=tubeShell([at(p,a[0],a[1]+y,z0),at(p,b[0],b[1]+y,z0)],y<0?.088:y<1?.021:.034);
      const base=points.length/3;
      for (const v of rod.positions) points.push(v);
      for (const index of rod.indices) triangles.push(index+base);
    }
  }
  const o=w.add(q,'prop',at(p,0,(flight+.5)*stairRise,-z),V(stairRun,stairRise,stepWidth),'grate','metal',
    iron,p.yaw,p.variation,p.ownerId);
  o.shape='mesh';o.geometry={positions:new Float32Array(points),indices:new Uint32Array(triangles),topCount:0};
  o.obstacle=false;
}
function fitStairs(w:District,q:Section,f:Frame,k:number) {
  const p=setPiece(w,q,f,'escapeFlight',k,iron,[3.016,-.079,1.469,1.446,.159,2.763],'grate');
  part(w,p,[-3.016,pitch-.079,1.469,1.446,.159,2.763],'grate');
  for(const s of pair) {
    part(w,p,[s*3.659,stairRise,2.746,.173,stairRise*2+.202,.174]);
    part(w,p,[s*3.659,stairRise,.461,.219,stairRise*2+.2,.319]);
    part(w,p,[s*3.016,s===1?.578:stairRise+.578,2.817,1.49,1.113,.083],'rail');
  }
  for(let flight=0;flight<2;flight++) treads(w,q,p,flight);
}
function fitPorch(w:District,q:Section,f:Frame,k:number) {
  const p=setPiece(w,q,f,'servicePorch',k,iron,[0,-.076,1.261,7.27,.316,2.51],'grate');
  part(w,p,[0,.674,2.473,7.174,1.153,.091],'rail');
  for(const s of pair) {
    part(w,p,[3.561*s,.691,1.311,.114,1.119,2.336],'rail');
    if(k%2) part(w,p,[s*1.976,.834,1.152,1.931,1.361,1.446]);
  }
  if(k%2===0) for(let i=0;i<4;i++) {
    const h=.42+((i*13+k)%4)*.183;
    part(w,p,[-2.562+i*1.079,.139+h*.5,i%2?1.212:1.647,.843,h+.043,.746]);
  }
}

function elevated(w:District,q:Section,left:Solid,right:Solid,k:number) {
  const span=right.origin.x-left.origin.x,dz=right.origin.z-left.origin.z;
  const len=Math.hypot(span,dz)-left.size.x*.422-right.size.x*.429;
  if(len<12.42||len>77.65) return;
  const count=Math.ceil(len/segment)+1,y=q.origin.y+18.53+k*2.76;
  // Keep the spillway open to rain. Where the link spans a surf channel it
  // lands towards the downstream mechanical arch, never over the centreline
  // release at half length. Its ends still key into both service terraces.
  const advance=q.type==='surf'?Math.min(left.size.z*.292,right.size.z*.292,q.length*.165):0;
  const mid=frame(V((right.origin.x+left.origin.x)*.5-q.s*advance,y,
    (right.origin.z+left.origin.z)*.5-q.c*advance),Math.atan2(-dz,span));
  for(let i=0;i<count;i++) {
    const x=(i-(count-1)*.5)*segment;
    const p=setPiece(w,q,relative(mid,x,0,0),'highCrossing',k%3,iron,[0,-.362,0,segment,1.366,3.151]);
    part(w,p,[0,2.954,0,segment,.317,3.329]);
    if(k%3!==2) part(w,p,[0,1.393,0,segment,2.829,2.721]);
    else for(const j of pair) part(w,p,[0,.537,j*1.311,segment,1.166,.398],'rail');
  }
  for(const s of pair) {
    const x=count*segment*.5;
    layConduit(w,q,[at(mid,-x,-1.084,s*1.424),at(mid,-x*.476,-1.893,s*1.593),
      at(mid,.216,-2.099,s*1.596),at(mid,x*.463,-1.887,s*1.452),at(mid,x,-.939,s*1.42)],.071,coal,7);
  }
}

/** Every building gets a different front, and the lateral stair faces
 * the previous crossing. A coupled elevation is reserved for glass links. */
export function tenants(w:District) {
  for(const q of w.sections) {
    const towers=q.solids.filter(s=>s.feature==='tower');
    const near=towers.filter(o=>Math.abs(localX(q,o.origin.x,o.origin.z))<48);
    if(near.length===2 && (q.id===4||q.id===2||q.id%5===1)) elevated(w,q,near[0],near[1],(q.id+1)%4);
    for(const o of towers) {
      o.geometry=occupiedShell(o,q);
      o.shape='mesh';
      const k=Math.abs(o.variant),s=localX(q,o.origin.x,o.origin.z)<0?-1:1;
      const u=localStation(q,o.origin.x,o.origin.z),v=Math.abs(localX(q,o.origin.x,o.origin.z));
      const front=locate(q,s*(v-o.size.x*.5),0,u,-s*quarter);
      const end=locate(q,s*v,0,u-o.size.z*.5);
      const core=Math.max(0,o.size.z*.5-1.947);
      const deep=v>48;
      const band=((k+q.id*7)%6-3)*.91;
      const stairs=(k+q.id)%3!==0||q.id===4;
      const flight=relative(front,s*o.size.z*.153,band,0);
      if(stairs&&!deep) {
        for(let i=-1;i<=1;i++) fitStairs(w,q,relative(flight,0,i*pitch*2,0),(k+q.id)%2);
      }
      const bearing=(stairs?-s:s)*core;
      for(let i=0;i<(deep?1:2);i++) {
        const p=setPiece(w,q,relative(front,bearing,band+1.326-ribbon*2*i,0),'ventSpine',k%4,
          iron,[0,0,.962,2.717,ribbon*2,1.469]);
        part(w,p,[-.411,.393,1.694,1.778,2.613,.802]);
        for(const t of pair) part(w,p,[-.411,t*8.257,1.832,2.471,3.314,1.211]);
      }
      if(deep) continue;
      for(let i=-1;i<=1;i++) {
        const bearing=relative(end,-s*o.size.x*.109,band+pitch*(i*2+(k%2)),.01);
        fitPorch(w,q,bearing,(k+i+5)%4);
        if(!stairs) fitPorch(w,q,relative(front,-s*o.size.z*.217,band+pitch*(i*3+.48),0),(k+i+6)%4);
      }
      const deck=band+pitch*(k%2);
      const smoke=at(end,s*o.size.x*.124,deck+1.163,-1.529);
      w.emitter(q,'steam',localX(q,smoke.x,smoke.z),smoke.y-q.origin.y,localStation(q,smoke.x,smoke.z),
        k%2?0x9ac9ea:0xe99053,1.481);
      const offset=Math.min(8.1,o.size.z*.381);
      const bracket=relative(front,s*offset,5.741+band,2.916,-s*.126);
      if((q.id+k)%2===0) {
        const sign=proportions(k%15);
        const p=setPiece(w,q,relative(bracket,0,0,0,s*quarter),'vertical',k%15,sign.color,
          [0,0,.071,sign.w,sign.h,.564],'sign','neon');
        for(const j of pair) setPiece(w,q,relative(p,s*1.432,j*sign.h*.337,-.316),'anchor',0,
          iron,[0,0,0,3.018,.671,.54]);
      } else {
        const n=1+(k+q.id)%3;
        const p=setPiece(w,q,relative(end,-s*o.size.x*.196,deck+5.757,1.683,-s*.217),
          'hoarding',n,iron,[0,0,-.147,5.317,3.119,.79],'sign','neon');
        for(const j of pair) setPiece(w,q,relative(p,s*2.994,j*1.063,-.86),'anchor',2,
          iron,[0,0,0,8.344,.671,.539]);
      }
      if((q.id+k)%4!==2) continue;
      const a=at(front,-s*core,band+7.376,-.731),b=at(front,s*core,band+9.317,-1.612);
      bundle(w,q,[localX(q,a.x,a.z),a.y-q.origin.y,localStation(q,a.x,a.z)],
        [localX(q,b.x,b.z),b.y-q.origin.y,localStation(q,b.x,b.z)],2.135,4,.049);
    }
  }
}
