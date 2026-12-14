/**
 * Face letters come from one approved word in one language. The review
 * sheet and both data files are output by pipeline/world/bake_script.py.
 * No glyph is approximated by in-game text, a runtime font, or paths from
 * neighbouring words. Vertical setting preserves upright reading order.
 */
import records from '../lighting/cjk/lexicon.json';
import originals from '../lighting/cjk/contours.json';
import { Press,Skin,type Point } from './fabricator';
import { bolt,bolts,iron,black,zinc,coal,steel,copper,quarter,pair } from './hardware';

type Alphabet=Record<string,Record<string,number[][][]>>;
const paths:Alphabet=originals;
const width=4096,height=3072;
interface Kit { id:number; color:number; size:number; }
export const face:Kit[]=[
  {id:56,color:0x9eeaff,size:1.05}, // 码头 / wharf
  {id:12,color:0xff5169,size:.981}, // 薬局 / pharmacy
  {id:4,color:0xff8431,size:.924}, // 焼き鳥 / grilled chicken skewers
  {id:90,color:0x5fffe4,size:.882}, // 출구 / exit
  {id:58,color:0x8fdcff,size:1.161}, // 海关 / customs
  {id:85,color:0x57edd9,size:.854}, // 야시장 / night market
  {id:64,color:0xff3979,size:.891}, // 小心地滑 / wet floor
  {id:26,color:0xff9751,size:1.024}, // 非常口 / emergency exit
  {id:30,color:0x79eaff,size:1.171}, // 注意 / caution
  {id:57,color:0xb1e6ff,size:.961}, // 渡轮 / ferry
  {id:68,color:0xff5639,size:.719}, // 라면 / ramyeon noodles
  {id:39,color:0xff7ca8,size:.768}, // 奶茶 / milk tea
  {id:23,color:0x79dfff,size:1.527}, // 駅 / station
  {id:55,color:0xff552a,size:1.072}, // 地铁 / metro
  {id:87,color:0x89e9fc,size:.813}, // 지하철 / subway
];
export function proportions(k:number) {
  const {id,color,size}=face[k],word=records[id];
  if (!word) throw new Error('Unreviewed word '+id);
  const n=Array.from(word.text).length;
  return {id,color,size,n,w:size*1.281+.097,h:(n*1.163+.489)*size+.114};
}
function crop(b:Press,id:number,x:number,y:number,z:number,w:number,h:number,color:number,power:number,pixels=false) {
  const r=records[id];
  const scale=Math.min(w/r.width,h/r.height);
  b.coat(color,pixels?Skin.Matrix:Skin.Typeface,power,id);
  b.crop(x,y,z,r.width*scale,r.height*scale,
    (r.x+.5)/width,1-(r.y+r.height-.5)/height,(r.x+r.width-.5)/width,1-(r.y+.5)/height);
}
/** Sealed optical acrylic or louvred LED receiver. The bright crop follows
 * the word's natural aspect. Its remaining space belongs to the bezel. */
export function lightbox(b:Press,id:number,x:number,y:number,z:number,w:number,h:number,color:number,power=3.21,pixels=false) {
  const gasket=Math.min(h*.072,.067);
  b.coat(iron,Skin.Rust).box(x,y,z,w+.11,h+.113,.29,.052);
  b.coat(black,Skin.Rubber).box(x,y,z+.137,w,h,.091,.024);
  b.coat(pixels?0x10171e:0x21333b,pixels?Skin.Slats:Skin.Glass).box(x,y,z+.185,w-.065,h-.058,.073,.023);
  crop(b,id,x,y,z+.226,w-.176,h-.147,color,power,pixels);
  for (const s of pair) {
    b.coat(steel).box(x,y+s*(h/2+.008),z+.117,w+.128,gasket,.214,.017);
    b.coat(zinc).box(x+s*(w/2+.009),y,z+.138,.074,h+.071,.19,.018);
    b.coat(iron).box(x+s*w*.393,y-h*.53,z-.139,.191,.31,.348,.037);
    if (b.lod) continue;
    for (const a of pair) {
      bolt(b,x+s*w*.5,y+a*h*.44,z+.239,.022);
      b.coat(coal).box(x+s*w*.438,y+a*h*.512,z+.196,.123,.094,.125,.017);
    }
  }
  if (b.lod) return;
  if (pixels) {
    // Rain louvers sit ahead of the emitter plane. A close view can see
    // between them and the light buckets below.
    for (let row=-h*.439;row<=h*.44;row+=.034) {
      b.coat(0x15202a).box(x,y+row,z+.229,w-.117,.003,.01);
    }
  } else {
    b.light(color,power*.38).box(x,y-h*.451,z+.221,w-.129,.012,.028,.005);
  }
  b.coat(coal,Skin.Rubber).cable([x-w*.413,y-h*.441,z-.101],[x-w*.24,y-h*.49,z-.052],.141,.021,9,7);
}

function contour(line:number[][],x:number,y:number,z:number,size:number,lod:number) {
  const out:Point[]=[];
  const count=line.length;
  // A small tangent arc replaces the cusp of a sharp font corner. At this
  // scale the silhouette stays inside the approved outline by <1.5% em.
  for (let i=0;i<count;i++) {
    const a=line[(i+count-1)%count],d=line[i],e=line[(i+1)%count];
    const u=[a[0]-d[0],a[1]-d[1]],v=[e[0]-d[0],e[1]-d[1]];
    const n=Math.hypot(...u),m=Math.hypot(...v);
    if (n<.5||m<.5) continue;
    const radius=Math.min(15,.369*n,.369*m);
    const cx=x+(d[0]-500)*size/1000,cy=y+(d[1]-378)*size/1000;
    const cos=(u[0]*v[0]+u[1]*v[1])/(m*n);
    const divisions=!lod && cos>-.72 && radius>2?3:0;
    if (!divisions) {out.push([cx,cy,z]); continue;}
    for (let j=0;j<=divisions;j++) {
      const t=j/divisions,r=radius*size/1000;
      out.push([cx+r*((1-t)**2*u[0]/n+t*t*v[0]/m),cy+r*((1-t)**2*u[1]/n+t*t*v[1]/m),z]);
    }
  }
  if (out.length>2) out.push(out[0]);
  return out;
}
/** These are actual runs of round glass, including every counterform in
 * each glyph. Return leads go through the backing pan into the ballast,
 * not over neighbouring letters. */
export function glassWord(b:Press,id:number,x:number,y:number,z:number,size:number,color:number,power:number,stacked=true) {
  const word=records[id],chars=Array.from(word.text);
  const alphabet=paths[word.language];
  for (let i=0;i<chars.length;i++) {
    const lines=alphabet[chars[i]];
    if (!lines?.length) throw new Error('Missing outline / '+word.language+' '+word.text);
    const px=x+(stacked?0:(i-(chars.length-1)/2)*size*1.142);
    const py=y+(stacked?((chars.length-1)/2-i)*size*1.163:0);
    let ties=0;
    for (const line of lines) {
      const trace=contour(line,px,py,z,size,b.lod);
      if (trace.length<3) continue;
      const r=(b.lod?.0163:.0139)*size;
      b.light(color,power).tube(trace,r,b.lod?8:12);
      const feed=trace[0];
      if (b.lod) continue;
      const a=feed[0],c=feed[1];
      b.coat(zinc).link([a,c,z-.073],[a,c,z],r*1.731,r*1.731,10);
      if (ties++>6) continue;
      const post=trace[Math.floor(trace.length*.53)];
      const u=post[0],v=post[1];
      b.coat(iron).link([u,v,z-.122],[u,v,z-.014],.021,.021,10);
      b.coat(steel).link([u,v,z-.047],[u,v,z-.018],.039,.039,12);
      b.coat(coal,Skin.Rubber).conduit([[a,c,z-.021],[a,c,z-.051],[a+.013,c-.023,z-.095],[a+.013,c-.023,z-.141]],
        .008,.016,8,3);
    }
  }
}
export function transformer(b:Press,x:number,y:number,z:number) {
  b.coat(iron,Skin.Panel).box(x,y,z,.48,.661,.287,.038);
  b.coat(black,Skin.Rubber).box(x,y,z+.146,.402,.594,.082,.018);
  b.coat(steel).box(x,y,z+.187,.366,.509,.063,.019);
  for (let i=0;i<5;i++) b.coat(iron).box(x,y+.089-i*.052,z+.226,.277,.023,.037,.007);
  for (const s of pair) {
    b.coat(copper).drum(x+s*.13,y-.363,z,.044,.123,14,.015);
    b.coat(zinc).drum(x+s*.13,y-.398,z,.057,.022,6);
  }
  bolts(b,x,y,z+.218,.134,.209,.016);
}
export function verticalGlass(b:Press,k:number) {
  const {id,color,size,w,h}=proportions(k);
  const top=h*.5,side=w*.5;
  b.coat(0x14202a,Skin.Panel).box(0,0,0,w,h,.302,.061);
  b.coat(black,Skin.Rubber).box(0,0,.148,w-.131,h-.238,.089,.036);
  b.coat(0x0a1725,Skin.Glass).box(0,0,.19,w-.157,h-.319,.067,.026);
  for (const s of pair) {
    b.coat(steel).box(s*(side-.037),0,.067,.081,h-.041,.283,.018);
    b.coat(iron).box(0,s*(top-.082),.063,w+.063,.209,.445,.044);
    b.coat(iron).box(0,s*top*.692,-.179,w*.778,.224,.285,.034);
    b.coat(iron,Skin.Rust).box(0,s*top*.621,-.249,w*.894,.108,.306,.017);
    b.light(color,1.776).box(0,s*(top-.078),.292,w*.696,.032,.037,.011);
    if (k%3!==2) b.light(color,1.05).box(s*(side-.123),0,.245,.019,h-.411,.024,.007);
    for (let j=0;j<4;j++) bolt(b,s*(side-.032),(.107+.261*j-.5)*h,.221,.023);
  }
  glassWord(b,id,0,.024,.343,size,color,k===0?3.281:3.929);
  if (b.lod) return;
  b.local(.121,-top*.589,-.237,Math.PI,()=>transformer(b,0,0,0));
  for (let i=0;i<4;i++) {
    b.coat(coal,Skin.Rubber).cable([-.313+.068*i,-top+.043,-.139],[.279+i*.061,-top+.015,.076],.116+.094*i,.016,18,11);
  }
  bolts(b,0,0,.297,side-.093,top-.078,.024);
}
