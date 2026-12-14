/**
 * Dusk Array · amplifier and spectrum cells.
 *
 * Five castellations down the vertical coordinate, one pressure seal
 * at the centre and a heat exchanger on the back. When the player
 * emerges from the lift the front looks like a single tall vertical
 * streak on the wet plate. Behind the array it is a different piece
 * of scenery: radiator grille, copper braids and a small violet pilot.
 *
 * Length is fixed, not scaled per site. Every join in the wave is
 * actually the joint of two cases. The collars in the short drops
 * double as anchor points for the amplifiers and the control gallery.
 */
import {at,type District,type Section} from './blueprint';
import {Press,Skin} from './fabricator';
import {Print} from '../lighting/letterpress';
import {black,bolt,bolts,coal,copper,display,enamel,hatch,iron,lamp,
  mustard,oxide,pair,pi,quarter,steel,wax,zinc} from './hardware';
import {locate,part,setPiece} from './landing';

const plasma=0xff1669,lilac=0x9263ff,azure=0x6598ff,ice=0x80ebff;
const lacquer=0x492140,trim=0x332333,blush=0xc45177,tungsten=0x51465c;
const spectrum=[plasma,lilac,azure] as const;
const cladding=[lacquer,0x473667,0x2a355f] as const;
const step=3.274,pitch=.847;

/** The rotating collar has stopped at the inspection detent. Keep
 * its thermometer tick marks and white enamel tab on the service side. */
function collet(b:Press,y:number,k:number) {
  const c=spectrum[k];
  b.coat(steel,Skin.Rust).box(0,y,.006,.672,.243,.773,.049);
  b.coat(coal,Skin.Rubber).box(0,y,.011,.691,.147,.786,.031);
  b.coat(copper,Skin.Alloy).box(0,y,.021,.709,.076,.813,.022);
  for(const s of pair) {
    b.coat(black,Skin.Rubber).box(s*.227,y,.422,.173,.251,.077,.024);
    b.coat(zinc,Skin.Alloy).box(s*.226,y,.454,.128,.182,.073,.023);
    if(!b.lod)bolt(b,s*.227,y,.487,.038);
    b.coat(black,Skin.Rubber).box(s*.268,y,-.389,.162,.213,.073,.026);
  }
  b.coat(iron,Skin.Rust).box(0,y,.442,.353,.138,.104,.028);
  b.light(c,3.273).box(0,y,.502,.212,.064,.054,.013);
  if(b.lod)return;
  b.coat(wax,Skin.Decal,.073,Print.Barcode).panel(.014,y,-.406,.293,.116);
  for(let i=0;i<6;i++) {
    b.coat(wax,Skin.Mark,.113).panel(-.089+.035*i,y+.118,.392,.013,.033,false);
  }
}

export function spectrumCell(b:Press,k:number) {
  const c=spectrum[k],shell=cladding[k],face= k===0?0xff91b4:k===1?0xc99dff:ice;
  b.coat(iron,Skin.Rust).box(0,0,-.051,.536,step-.025,.547,.06);
  b.coat(black,Skin.Carbon).box(0,0,-.141,.604,step-.113,.44,.058);
  b.coat(steel,Skin.Panel).box(0,0,-.358,.424,step-.38,.094,.023);
  // Two dark aluminium shutters around the diffuser. The violet
  // and blue return banks have a narrower aperture than the pink
  // main amplifier, so the profile survives a grazing view.
  for(const d of pair) {
    const r=k===0?.226:k===1?.187:.167;
    b.coat(tungsten,Skin.Rust).box(r*d,0,.401,.099,2.676,.168,.017);
    b.coat(black,Skin.Rubber).box(r*d,0,.473,.079,2.542,.094,.014);
    b.coat(zinc).box((r+.036)*d,0,.503,.014,2.417,.027,.004);
    b.coat(steel,Skin.Rust).box(d*.173,0,-.472,.087,2.571,.076,.011);
  }
  // The front diffuser is formed from eight separately baffled
  // blocks. Bloom joins the spine but leaves the cut ends intact.
  b.coat(shell,Skin.Panel).box(0,0,.161,.528,step-.168,.244,.039);
  b.coat(black,Skin.Rubber).box(0,0,.243,.492,step-.298,.163,.042);
  b.light(c,2.571).box(0,0,.294,.366,step-.346,.211,.058);
  for(const s of pair) {
    b.coat(steel,Skin.Alloy).box(.257*s,0,.286,.048,step-.209,.237,.019);
    b.light(c,1.768).box(.294*s,0,.093,.042,step-.297,.182,.018);
    b.coat(copper,Skin.Rust).box(.29*s,0,-.247,.044,step-.279,.083,.009);
    b.coat(black,Skin.Slats).box(s*.132,0,-.403,.14,step-.421,.054,.011);
    b.coat(shell,Skin.Rust).box(s*.254,0,-.379,.067,step-.424,.123,.016);
    b.light(c,1.764).box(s*.242,-.197,-.452,.038,2.034,.035,.016);
    b.coat(black,Skin.Rubber).box(0,s*1.556,0,.58,.166,.591,.039);
    collet(b,s*1.412,k);
    b.coat(mustard,Skin.Caution).panel(0,1.576*s,.311,.387,.087,false);
    if(b.lod)continue;
    b.coat(black,Skin.Rubber).cable([s*.24,-1.461,-.362],
      [s*.074,-.819,-.456],.107,.033,13,8);
    b.coat(enamel,Skin.Decal,.047,Print.Grid).panel(s*.205,-1.184,.344,.078,.236);
  }
  for(let i=0;i<8;i++) {
    const y=(i-3.5)*.317;
    b.light(face,3.346).box(0,y,.392,.077,.293,.066,.022);
    b.coat(trim,Skin.Rubber).box(0,y+.154,.45,.47,i===3?.109:.047,.126,.009);
    if(i===0||i===4||i===7)b.light(c,2.269).box(0,y,-.433,.139,.127,.046,.012);
    if(b.lod)continue;
    for(let j=-1;j<=1;j++) {
      b.coat(steel,Skin.Rust).box(0,y+j*.081,-.421,.324,.018,.106,.007);
    }
    for(const d of pair) {
      b.coat(iron).box(.289*d,y,.138,.043,.036,.291,.009);
      if(i%2===1)b.coat(face,Skin.Mark,.178).panel(.225*d,y,.394,.037,.229,false);
    }
  }
  b.coat(black,Skin.Slats).box(0,.924,-.473,.326,.321,.075,.017);
  b.local(0,.931,-.519,pi,()=>{
    b.coat(wax,Skin.Decal,.137,Print.Danger).panel(0,0,0,.291,.177);
    b.coat(blush,Skin.Decal,.117,Print.Serial).panel(0,-.401,.008,.288,.131);
  });
}

/** A 5.08 m machined distribution rail; each of its six slots lines
 * up with one vertical cell. The slab is narrow enough to be read as
 * a rail in silhouette even from above, on the next switchback. */
export function spectrumSpine(b:Press,k:number) {
  const span=pitch*6;
  b.coat(iron,Skin.Rust).box(0,0,-.107,span-.006,.539,.772,.041);
  b.coat(tungsten,Skin.Panel).box(0,.012,.203,span-.098,.336,.241,.043);
  b.coat(black,Skin.Carbon).box(0,0,.338,span-.177,.138,.116,.025);
  b.light(spectrum[k],1.637).box(0,.014,.396,span-.382,.034,.055,.011);
  for(const side of pair) {
    b.coat(coal,Skin.Rubber).box(0,side*.259,-.117,span-.058,.116,.891,.028);
    b.coat(steel,Skin.Serrated).box(0,side*.296,-.216,span-.111,.102,.777,.019);
    b.coat(copper,Skin.Rust).box(0,side*.227,.342,span-.237,.027,.053,.013);
  }
  for(let j=0;j<6;j++) {
    const x=(j-2.5)*pitch;
    b.coat(steel,Skin.Rust).box(x,.163,.049,.33,.519,.81,.036);
    b.coat(black,Skin.Rubber).box(x,.028,.417,.281,.278,.098,.009);
    b.coat(zinc).box(x,.073,.476,.157,.152,.083,.026);
    b.light(j%2?ice:spectrum[k],2.22).box(x,-.093,.478,.157,.032,.087,.011);
    if(b.lod)continue;
    bolt(b,x,.075,.517,.047);
    b.coat(black,Skin.Rubber).cable([x-.131,-.083,-.493],[x+.104,-.081,-.558],.327,.042,15,8);
    b.coat(wax,Skin.Decal,.039,Print.Serial).panel(x-.264,.147,.342,.193,.063);
  }
}

/** The frequency balance is authored, not random. A run has a multiple
 * of six elements. Negative extrapolation turns it into a pendant
 * over a hall. A vertex at world x=0 is NOT the pivot of each bank:
 * the direction vector follows the bay yaw exactly. */
export function spectrumBank(w:District,q:Section,x:number,y:number,s:number,
  yaw:number,pattern:readonly number[],k:number,reverse=false) {
  if(pattern.length%6)throw Error('Incomplete filter at '+q.id);
  const a=Math.cos(yaw),b=Math.sin(yaw),side=reverse?-1:1;
  for(let j=0;j<pattern.length;j++) {
    const u=(j-(pattern.length-1)*.5)*pitch;
    const n=pattern[j];
    if(j%6===0) {
      const t=u+2.5*pitch;
      setPiece(w,q,locate(q,x+a*t,y,s+b*t,yaw),'spectrumSpine',k,tungsten,[0,.031,-.047,
        pitch*6,.734,1.03]);
    }
    const X=x+a*u,S=s+b*u;
    for(let i=0;i<n;i++) {
      const v=y+side*(.296+step*(i+.5));
      // The third tube is a pilot in the contrasting phosphor.
      const f=i===2||i===4||j%9===8?(k+1)%3:k;
      setPiece(w,q,locate(q,X,v,S,yaw),'spectrumCell',f,cladding[f],
        [0,0,.013,.614,step,1.013],'sign','neon');
    }
    if(n&&j%6===2)w.spill(q,X+1.182*b,y+side*1.313,S-1.182*a,spectrum[k],53.8,10.437);
  }
}

/** Independent speaker chambers. The rubber roll, copper voice
 * former, black-paper cup and brushed dust cover are radial sections
 * on the same axis. No blank disc or emissive billboard over the mouth.
 */
function cone(b:Press,x:number,y:number,z:number,r:number,c:number) {
  b.local(x,y,z,0,()=>{
    b.local(0,0,0,0,()=>{
      b.coat(iron,Skin.Rust).lathe(0,0,0,[
        [0,-.188*r],[.879*r,-.188*r],[.966*r,-.091*r],[.978*r,.012*r],
        [.918*r,.047*r],[.863*r,.043*r],[.83*r,-.043*r],[0,-.067*r]],
      48);
      b.coat(black,Skin.Rubber).lathe(0,0,0,[
        [.866*r,-.016*r],[.831*r,.036*r],[.773*r,.073*r],[.694*r,.052*r],[.64*r,-.037*r]],58);
      b.coat(0x232531,Skin.Carbon).lathe(0,0,0,[
        [.674*r,.018*r],[.245*r,-.196*r],[0,-.24*r]],61);
      b.coat(copper,Skin.Alloy).ring(0,-.163*r,0,.256*r,.282*r,.04*r,48);
      b.coat(steel,Skin.Alloy).lathe(0,0,0,[
        [.247*r,-.179*r],[.19*r,-.078*r],[.096*r,-.039*r],[0,-.026*r]],58);
      b.light(c,2.163).ring(0,.039*r,0,.894*r,.914*r,.025*r,73);
    },quarter);
    for(let i=0;i<10;i++) {
      const t=i*pi/5;
      const x=Math.cos(t)*r*.958,y=Math.sin(t)*r*.958;
      if(!b.lod)bolt(b,x,y,.032*r,.027*r);
      if(i%5===0)b.coat(steel,Skin.Rust).box(x,y,-.013,.092*r,.243*r,.17*r,.029*r);
    }
    if(!b.lod) {
      for(const d of pair) {
        const X=d*r*.529;
        b.coat(black,Skin.Rubber).link([X,-r*.883,.152*r],[X,r*.883,.152*r],.034,.034,11);
        b.coat(steel,Skin.Rust).link([X,-r*.802,.154*r],[X,r*.802,.154*r],.021,.021,11);
      }
    }
  });
}

/** One reversible stack rests on a raised socket, not a billboard
 * painted on the interior wall. The second back port is offset to
 * make the paired stacks a little less regular from ground height. */
export function resonatorCabinet(b:Press,k:number) {
  const c=k?azure:plasma,p=k?tungsten:lacquer;
  b.coat(iron,Skin.Rust).box(0,2.144,-.051,2.341,4.276,1.073,.081);
  b.coat(black,Skin.Rubber).box(0,2.181,.484,2.121,3.941,.231,.064);
  b.coat(black,Skin.Carbon).box(0,1.966,.596,2.021,3.434,.11,.037);
  b.coat(p,Skin.Panel).box(0,.122,0,2.436,.244,1.497,.042);
  b.coat(p,Skin.Panel).box(0,4.12,.034,2.434,.334,1.381,.058);
  b.coat(mustard,Skin.Caution).panel(0,.102,.752,2.027,.121,false);
  lamp(b,0,4.144,.727,1.629,k?ice:0xff9876,2.894);
  cone(b,0,1.395,.941,1.025,c);
  cone(b,-.267,3.082,.812,.612,c);
  cone(b,.681,3.271,.742,.288,k?plasma:azure);
  for(const d of pair) {
    b.coat(oxide,Skin.Rust).box(d*1.124,2.197,.601,.144,3.974,.256,.043);
    b.coat(zinc,Skin.Serrated).box(d*1.14,2.138,.689,.089,3.641,.137,.021);
    b.coat(black,Skin.Rubber).box(d*1.022,2.117,.663,.074,3.326,.067,.013);
    b.local(d*1.177,2.079,.028,d*quarter,()=>{
      hatch(b,.038,-.386,0,.813,1.737,p,Print.Service);
      b.coat(black,Skin.Slats).box(.016,.977,.003,.767,.776,.058,.022);
      b.coat(steel,Skin.Mark,.039).panel(.019,1.536,.006,.869,.043,false);
      b.coat(wax,Skin.Decal,.141,Print.Serial).panel(-.131,1.673,.009,.516,.163);
      b.light(c,2.437).box(.461,.216,.033,.047,2.414,.046,.013);
    });
    b.light(c,1.827).box(d*1.018,2.087,.721,.024,3.189,.039,.009);
    for(let i=0;i<5;i++) {
      const Y=.463+i*.81;
      b.coat(p,Skin.Rust).box(d*1.137,Y,.711,.181,.148,.173,.027);
      if(!b.lod)bolt(b,d*1.134,Y,.799,.037);
    }
  }
  b.coat(black,Skin.Slats).box(.694,2.753,.678,.549,.358,.071,.012);
  display(b,.693,2.723,.744,.399,.216,Print.Sound,c,2.17);
  b.coat(wax,Skin.Decal,.157,Print.Serial).panel(-.623,3.81,.619,.691,.211);
  b.coat(0x523533,Skin.Streak,0,23+k).panel(.843,1.246,.746,.476,1.736);
  b.local(0,2.12,-.591,pi,()=>{
    hatch(b,0,-.459,0,1.696,2.037,tungsten,Print.Danger);
    b.coat(black,Skin.Slats).box(0,1.113,0,1.71,.763,.173,.028);
    b.light(c,1.537).box(0,1.657,.044,1.669,.043,.081,.012);
    if(!b.lod)bolts(b,0,0,.009,.843,1.814,.043);
  });
}

export function cabinet(w:District,q:Section,x:number,y:number,s:number,k:number,r:number) {
  const a=locate(q,x,y,s,r),c=k?azure:plasma;
  const p=setPiece(w,q,a,'resonatorCabinet',k,tungsten,[0,2.162,.101,2.396,4.318,1.451]);
  part(w,p,[0,1.388,.881,1.876,1.768,.199]);
  part(w,p,[0,.124,0,2.436,.248,1.501]);
  part(w,p,[0,4.12,.734,1.641,.211,.361]);
  w.lamps.push({section:q.id,position:at(p,1.056,2.357,-1.277),tint:c,strength:22.33,
    range:6.783,diffuseOnly:true});
}
