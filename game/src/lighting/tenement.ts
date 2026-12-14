/**
 * Apartments in the lee of the elevators. The optical volume for one tenancy
 * is an open-front cube with two furniture slices and a window dressing.
 * The eight faces are packed together in a single mipmapped RGBA atlas. Its
 * coordinates belong to the room, never to the screen or to a draw index.
 * An instancer may reorder its visible tenants freely without moving the art.
 */
import { Rng } from 'kiln-engine/core';
import * as T from 'three/webgpu';

type Brush=CanvasRenderingContext2D;
type Ink=string|CanvasGradient;
const floor='#11191e',deep='#0c111b',shadow='#050810',slate='#2d353b',rim='#696766',cold='#98cbd4';
const casework=['#261b19','#343436','#253437','#473226','#303d41','#191e26'];
const packets=['#e1b876','#60594e','#935552','#c98535','#c5cdd1','#53667a','#608472','#8b7548','#3b747a'];
const foliage=['#30512d','#2e6b38','#876430','#456733','#6e9740','#47876b','#586b3a'];
const panels=['#ffddb1','#e1fcf5','#d9fbff','#ffcab2','#aecff9','#d3ebbd','#ffb17b','#b9d5dc',
  '#ffddd3','#f3bd85','#ebade4','#91f1ef'];
export const tenantTypes=[
  'apartment','kitchen','editorial office','repair shop','server room','grow room',
  'storage','stairwell','corridor','general store','bar','laundry',
] as const;
export const faceSize=160,facesAcross=24,variants=4;
export const numberOfRooms=tenantTypes.length*variants;
const resolution=320;

function r(c:Brush,x:number,y:number,w:number,h:number,color:Ink) {
  c.fillStyle=color;c.fillRect(x,y,w,h);
}
function e(c:Brush,x:number,y:number,w:number,h:number,color:Ink,rotation=0) {
  c.beginPath();c.ellipse(x,y,w,h,rotation,0,Math.PI*2);c.fillStyle=color;c.fill();
}
function line(c:Brush,x:number,y:number,u:number,v:number,width:number,color:Ink) {
  c.beginPath();c.moveTo(x,y);c.lineTo(u,v);c.lineWidth=width;c.strokeStyle=color;c.stroke();
}
function glow(c:Brush,x:number,y:number,w:number,h:number,inside:string) {
  c.save();c.translate(x,y);c.scale(w,h);
  const g=c.createRadialGradient(0,0,.017,0,0,1);
  g.addColorStop(0,inside);g.addColorStop(1,inside.slice(0,7)+'00');
  r(c,-1,-1,2,2,g);c.restore();
}
function grad(c:Brush,y0:number,y1:number,colors:string[]) {
  const g=c.createLinearGradient(0,y0,0,y1);
  for(let i=0;i<colors.length;i++) g.addColorStop(i/(colors.length-1),colors[i]);
  return g;
}
function picture(c:Brush,g:Rng,x:number,y:number,w:number,h:number) {
  r(c,x-4,y-3,w+8,h+8,deep);r(c,x-1,y-1,w+2,h+2,'#ae9677');
  r(c,x,y,w,h,g.pick(['#a76b5b','#b78057','#c8b48c','#719bad','#4a7b7f']));
  const peak=g.range(.13,.72);
  e(c,x+w*peak,y+h*.3,h*.143,h*.143,'#ffe9bc');
  for(let k=0;k<3;k++) {
    c.beginPath();c.moveTo(x,y+h);
    for(let i=0;i<=8;i++) c.lineTo(x+w*i/8,y+h*(.37+k*.17+Math.sin(i*.951+k)*.127+g.range(0,.07)));
    c.lineTo(x+w,y+h);c.fillStyle=['#504852','#34364a','#161e2b'][k];c.fill();
  }
}
function porcelain(c:Brush,g:Rng,x:number,y:number,h:number) {
  const w=h*g.range(.19,.37);
  const tint=g.pick(packets);
  r(c,x-w/2,y-h*.716,w,h*.717,tint);
  r(c,x-w*.25,y-h,w*.5,h*.381,tint);
  r(c,x-w*.32,y-h*.9,w*.05,h*.81,'#ffffff65');
  r(c,x-w*.481,y-h*.46,w*.962,h*.21,g.pick(['#ffe8bf','#442a30','#406c6e']));
  r(c,x-w*.37,y-h,w*.74,h*.097,'#b4a472');
}
function plants(c:Brush,g:Rng,x:number,y:number,h:number) {
  const xx=x+g.range(-5,5);
  for(let j=0;j<9;j++) {
    const dx=g.range(-.38,.38)*h,dy=g.range(.39,.94)*h;
    line(c,xx,y-h*.11,xx+dx,y-dy,h*.013,'#1c3526');
    for(let k=2;k<7;k++) {
      const s=k%2?-1:1;
      e(c,xx+dx*k/6+s*h*.04,y-dy*k/6,h*.119,h*.041,g.pick(foliage),-s*g.range(.2,1.02));
    }
  }
  r(c,xx-h*.145,y-h*.194,h*.29,h*.193,g.pick(casework));
  r(c,xx-h*.167,y-h*.221,h*.334,h*.061,'#87503b');
  r(c,xx-h*.145,y-h*.181,h*.292,h*.021,'#19222d');
}
function crate(c:Brush,g:Rng,x:number,y:number,w:number,h:number) {
  const paint=g.pick(['#956844','#614934','#594430','#85735d','#506570','#a37555']);
  r(c,x,y-h,w,h,paint);
  r(c,x,y-h,w,2,'#dbbd93');r(c,x+w*.68,y-h,w*.18,h,'#382f263f');
  r(c,x+w*.12,y-h*.68,w*.33,h*.36,'#b7b59e');
  for(let k=0;k<4;k++) r(c,x+w*.16+k*w*.046,y-h*.61,w*.022,h*.127,deep);
  r(c,x,y-h,w,h*.097,'#402d2480');
}
function shelf(c:Brush,g:Rng,x:number,y:number,w:number,count:number,store=false) {
  const dy=store?44:38;
  r(c,x,y,w,dy*count,'#0d1722ae');
  for(let j=1;j<=count;j++) {
    const base=y+dy*j;
    let xx=x+5;
    while(xx<x+w-8) {
      const h=g.range(.31,.94)*dy;
      if(store) {porcelain(c,g,xx,base-3,h);xx+=h*.31+g.range(3,7);continue;}
      const width=Math.min(g.range(4,14),x+w-xx-2);
      r(c,xx,base-h,width,h-3,g.pick(packets));
      r(c,xx+1,base-h*.79,width-2,2,'#f9edd196');
      r(c,xx+1,base-8,width-2,2,'#13191566');
      xx+=width+g.range(.5,3);
    }
    r(c,x,base-3,w,5,slate);r(c,x,base-4,w,2,rim);
    r(c,x,base+1,w,5,'#0f142879');
  }
  for(const end of [x,x+w-4]) r(c,end,y,4,dy*count,deep);
}
function screen(c:Brush,g:Rng,x:number,y:number,w:number,h:number,heat=false) {
  r(c,x-4,y-4,w+8,h+8,shadow);
  r(c,x,y,w,h,heat?'#755446':'#36768e');
  r(c,x,y,w,h*.097,heat?'#ffc9b3':'#b4e2ff');
  r(c,x+w*.08,y+h*.19,w*.22,h*.717,'#173447');
  for(let j=0;j<6;j++) r(c,x+w*.1,y+h*(.24+j*.115),w*g.range(.035,.149),2,cold);
  for(let j=0;j<5;j++) r(c,x+w*.372,y+h*(.263+j*.127),w*g.range(.051,.557),h*.072,j%3?'#bde9ff':'#fff1b1');
  glow(c,x+w*.6,y+h*.53,w*.872,h*1.132,heat?'#ffac4559':'#27c1ff8a');
  for(let j=0;j<h;j+=4) r(c,x,y+j,w,1,'#001d3673');
  r(c,x+w*.43,y+h+5,w*.167,13,deep);
  r(c,x+w*.233,y+h+16,w*.567,4,deep);
}
function rack(c:Brush,g:Rng,x:number,y:number,w:number,h:number) {
  r(c,x,y,w,h,deep);r(c,x+3,y+6,w-6,h-12,slate);
  for(let j=0;j<h-16;j+=12) {
    r(c,x+5,y+6+j,w-10,10,g.chance(.4)?'#11121c':'#212634');
    if (g.chance(.1)) continue;
    for(let p=0;p<4;p++) {
      r(c,x+10+p*4,y+9+j,2,2,g.chance(.71)?'#69ffe6':'#ffa544');
    }
    r(c,x+w-21,y+8+j,13,3,'#758da0');
  }
}
function oven(c:Brush,g:Rng,x:number,y:number,w:number,h:number) {
  const dark=g.pick(casework);
  r(c,x,y,w,h,dark);r(c,x+4,y+12,w-8,h*.73,deep);
  r(c,x+9,y+16,w-18,h*.42,'#805435');
  for(let j=0;j<4;j++) e(c,x+7+j*(w-14)/3,y+6,2.4,2.4,'#e1c89d');
}
function fixture(c:Brush,x:number,y:number,size:number,tint:string,linear=false) {
  if(linear) {
    r(c,x-size*.51,y-6,size*1.02,10,slate);r(c,x-size*.5,y-1,size,4,'#fffff3');
    glow(c,x,y+2,size*.88,38,tint+'b9');return;
  }
  line(c,x,0,x,y,1.9,shadow);
  e(c,x,y+5,size*.21,size*.23,'#fff9cf');
  e(c,x,y,size*.5,size*.266,deep);r(c,x-size*.51,y+4,size*1.02,3,'#ffe7bf');
  glow(c,x,y+11,size*1.19,size*1.54,tint+'c4');
}
function person(c:Brush,x:number,y:number,size:number,turned:boolean) {
  c.save();c.translate(x,y);c.scale(size*(turned?-1:1),size);
  e(c,0,-49,5.4,7,shadow,-.18);
  e(c,-.88,-52,5.16,4.5,deep);
  e(c,4.4,-48.4,1.9,1.26,shadow);
  r(c,-2,-45,4.9,6,shadow);e(c,-.45,-32,7.55,12.63,shadow);
  r(c,-7,-35,13,16,shadow);
  line(c,5,-41,10,-31,4.9,shadow);
  line(c,10,-31,18,-32,3.6,shadow);
  line(c,-6,-39,-9,-22,4.4,shadow);
  line(c,3,-22,6,-.3,5.7,shadow);
  line(c,-4,-22,-6,-.1,6.1,shadow);
  c.restore();
}
function rear(c:Brush,g:Rng,type:number,k:number) {
  const lit=panels[type],wall=['#65636a','#71757a','#667078','#736157'][k];
  r(c,0,0,320,320,grad(c,0,320,[slate,wall,'#65666b','#343a43',floor]));
  const planks=type===1||type===11?21:62;
  for(let i=0;i<320;i+=planks) r(c,i,0,1.47,320,'#08131936');
  if(planks<40) for(let j=0;j<320;j+=21) r(c,0,j,320,1.14,'#1d1c213e');
  r(c,0,12,320,5,'#0d111734');r(c,0,287,320,11,floor);
  glow(c,g.range(74,239),76,221,183,lit+'b8');
  switch(type) {
    case 0: {
      picture(c,g,48,53,118,81);
      shelf(c,g,215,57,88,6);r(c,0,163,200,143,g.pick(casework));
      for(let j=0;j<6;j++) r(c,4+j*32,168,1,103,'#aaaa9464');
      e(c,62,219,57,26,'#e0c6a7',-.137);e(c,161,216,48,19,'#d7ac8d',.119);
      r(c,2,226,209,72,g.pick(['#b27867','#6d7595','#70453b']));
      for(let j=0;j<3;j++) r(c,3,234+j*7,206,3,'#423849');
      break;
    }
    case 1: {
      const paint=g.pick(casework);
      for(let j=0;j<5;j++) {
        const x=3+j*63;
        r(c,x,33,61,81,paint);r(c,x+5,38,51,65,'#d8d7c428');
        r(c,x+46,95,11,3,'#bdbdb6');
        r(c,x,198,61,92,paint);r(c,x+11,209,39,3,rim);
      }
      r(c,0,114,320,6,'#fdd39a');r(c,0,187,320,12,deep);
      oven(c,g,71,199,72,89);
      for(let j=0;j<7;j++) porcelain(c,g,173+j*16,187,g.range(17,49));
      line(c,32,182,32,164,4,slate);line(c,32,164,55,164,4,slate);
      r(c,40,181,56,6,slate);break;
    }
    case 2: {
      r(c,21,31,132,98,'#929692');r(c,27,37,120,87,'#d5cab8');
      for(let j=0;j<23;j++) r(c,g.range(27,137),g.range(41,112),g.range(4,11),9,g.pick(packets));
      shelf(c,g,209,31,105,7);
      screen(c,g,14,171,74,47);screen(c,g,107,161,97,57,true);
      r(c,0,239,237,9,deep);r(c,19,247,9,73,slate);r(c,199,247,9,73,slate);break;
    }
    case 3: {
      r(c,47,43,188,129,'#704d39');
      for(let i=0;i<22;i++) for(let j=0;j<15;j++) r(c,52+i*8,49+j*8,1.9,2,slate);
      for(let i=0;i<8;i++) {
        const y=g.range(63,96),x=62+i*21;
        line(c,x,y,x-6,y+41,4,slate);e(c,x,y,7,5,deep);r(c,x-9,y+24,7,24,g.pick(packets));
      }
      for(let j=0;j<7;j++) r(c,0,51+j*24,31,8,deep);
      rack(c,g,241,61,70,233);r(c,0,204,240,12,deep);
      for(let k=0;k<4;k++) crate(c,g,k*54+4,294,51,g.range(29,65));break;
    }
    case 4: {
      for(let j=0;j<5;j++) rack(c,g,3+j*64,g.range(12,38),60,251);
      for(let j=0;j<5;j++) line(c,8,12+j*4,313,8+j*6,3,j===3?'#ad4229':deep);
      break;
    }
    case 5: {
      r(c,0,0,320,320,'#64397779');
      for(let i=0;i<3;i++) {
        const y=103+i*99;
        for(let j=0;j<5;j++) plants(c,g,j*66+29,y,g.range(47,94));
        r(c,0,y,320,4,slate);r(c,0,y+4,320,3,'#ebcbff');
      }
      r(c,90,0,7,320,deep);r(c,271,0,7,320,deep);break;
    }
    case 6: {
      for(let i=0;i<6;i++) {
        const width=g.range(32,59);
        let y=307;
        for(let j=0;j<g.int(1,7);j++) {
          const h=g.range(17,39);crate(c,g,2+53*i,y,width,h);y-=h+2;
        }
      }
      for(let k=0;k<3;k++) r(c,k*131+19,8,5,312,deep);break;
    }
    case 7: {
      r(c,0,209,320,74,'#3c5c5a');r(c,0,211,320,5,'#aa7541');
      for(let j=0;j<15;j++) {
        const x=20*j,y=273-14*j;
        r(c,x,y,24,21,slate);r(c,x,y,24,3,rim);r(c,x+8,y-76,2,76,deep);
      }
      for(const y of [196,266,292]) line(c,8,y,297,y-203,6,deep);
      r(c,285,72,35,13,slate);r(c,234,38,36,14,'#a0ede0');break;
    }
    case 8: {
      r(c,0,138,320,142,'#976a54');
      for(const x of [29,188]) {
        r(c,x,53,96,232,slate);r(c,x+6,59,84,219,'#b9a792');r(c,x+22,76,49,78,'#2f3844');
        r(c,x+66,188,17,4,deep);r(c,x+29,26,36,12,'#84e7d0');
      }
      r(c,2,176,316,6,rim);break;
    }
    case 9: {
      shelf(c,g,5,28,149,7);
      shelf(c,g,165,37,151,6,true);r(c,145,0,7,320,deep);
      for(let j=0;j<8;j++) r(c,36*j+4,21,24,8,g.pick(packets));break;
    }
    case 10: {
      r(c,0,0,320,320,'#391e2dcc');
      for(let i=0;i<3;i++) {
        const y=42+i*57;
        for(let j=0;j<19;j++) porcelain(c,g,11+j*17,y,g.range(21,43));
        r(c,0,y,320,7,'#271c1b');r(c,0,y-2,320,2,'#ffd68d');
        glow(c,151,y-1,258,29,'#ff892968');
      }
      r(c,0,211,320,109,'#34211c');for(let j=0;j<17;j++) r(c,j*19+5,226,3,92,'#533532');
      break;
    }
    case 11: {
      for(let i=0;i<3;i++) for(let j=0;j<2;j++) {
        const x=5+i*106,y=44+j*122;
        r(c,x,y,97,114,'#909897');r(c,x+4,y+7,88,14,slate);
        r(c,x+16,y+11,22,5,'#77ffd3');e(c,x+77,y+13,5,5,rim);
        e(c,x+48,y+67,38,38,'#3d484f');e(c,x+48,y+67,34,34,'#b3bbb7');
        e(c,x+48,y+67,29,29,'#182532');e(c,x+38,y+61,8,18,'#7999a57b',.47);
      }
      line(c,0,28,320,28,4,deep);break;
    }
  }
  r(c,0,0,320,320,grad(c,0,320,['#05071752','#00030c00','#00081624','#030914b9']));
}
function side(c:Brush,g:Rng,type:number,right:boolean) {
  r(c,0,0,320,320,grad(c,0,320,['#343944','#838384','#646672','#282529',floor]));
  for(let j=0;j<10;j++) r(c,j*33,0,1.4,320,'#22223269');
  r(c,0,9,320,16,slate);r(c,0,277,320,12,deep);
  if(type===4) for(let j=0;j<4;j++) rack(c,g,7+j*74,25,69,251);
  else if(type===9||type===10||type===3) shelf(c,g,51,46,205,5,type!==3);
  else if(type===5||type===0||type===2||type===8||type===11) {
    picture(c,g,g.range(41,103),g.range(50,113),114,77);
    plants(c,g,g.range(202,261),287,g.range(86,156));
  } else {
    const x=g.range(27,138);
    r(c,x,38,90,247,slate);r(c,x+5,43,79,234,'#775c48');r(c,x+54,184,20,4,deep);
    for(let i=0;i<4;i++) line(c,251+12*i,0,251+12*i,312,7,i===2?'#82371d':deep);
  }
  const shadow=c.createLinearGradient(right?320:0,0,right?0:320,0);
  shadow.addColorStop(0,'#090d18c1');shadow.addColorStop(.36,'#10222a26');shadow.addColorStop(1,'#0407159e');
  r(c,0,0,320,320,shadow);
}
function horizontal(c:Brush,g:Rng,type:number,ceiling:boolean) {
  r(c,0,0,320,320,ceiling?'#45484d':'#373337');
  for(let j=0;j<6;j++) {
    const n=j*58;
    r(c,0,n,320,2,floor);r(c,n,0,2,320,slate);r(c,0,n+2,320,1,'#b5735430');
  }
  if(ceiling) {
    for(let j=0;j<3;j++) r(c,6+j*9,0,6,320,j===1?'#803937':slate);
    if(type===0||type===10||type===1) {
      const w=g.range(13,31);glow(c,152,160,142,135,panels[type]+'cd');
      e(c,152,160,w,w,'#fffce2');e(c,152,160,w*.37,w*.37,'#fffefa');
    } else {
      for(let j=0;j<2;j++) {
        const y=61+g.range(0,27)+j*148;
        r(c,61,y-7,206,21,slate);glow(c,164,y,201,113,panels[type]+'c9');
        for(let k=0;k<2;k++) r(c,68,y-2+k*8,190,4,'#fffdea');
      }
    }
    if(type===3||type===8||type===6) {
      e(c,155,171,24,24,deep);
      for(let k=0;k<5;k++) {
        const a=k*Math.PI*.4;e(c,155+Math.cos(a)*59,171+Math.sin(a)*59,55,13,slate,a+.14);
      }
    }
  } else {
    if(type===0||type===2) {
      r(c,47,68,237,199,'#5a3941');r(c,52,74,226,187,'#927253');r(c,58,81,214,174,'#574044');
    }
    for(let j=0;j<13;j++) r(c,g.range(14,297),g.range(3,311),g.range(7,26),g.range(4,13),'#04081033');
    glow(c,135,253,116,166,'#82735b64');
  }
  r(c,0,0,320,320,grad(c,0,320,['#050812b5','#0b0c1308','#04091654']));
}
function furniture(c:Brush,g:Rng,t:number,k:number,front:boolean) {
  if(!front) {
    const lamp=panels[t];
    if([0,1,9,10].includes(t)) {
      const n=t===10?3:1;
      for(let i=0;i<n;i++) fixture(c,(i+.5)*310/n+g.range(-30,30),g.range(43,94),g.range(34,61),lamp);
    } else if(t!==7) fixture(c,g.range(101,217),g.range(14,52),g.range(111,195),lamp,true);
    if(t===4) {rack(c,g,12,27,73,274);rack(c,g,245,45,71,257);}
    if(t===6) for(let i=0;i<5;i++) crate(c,g,31+i*48,314,45,g.range(34,107));
    if(t===7) {
      for(let i=0;i<8;i++) {
        const x=15+i*39;r(c,x,193-x*.251,4,156,slate);
      }
      line(c,0,201,320,119,8,deep);line(c,0,251,320,169,5,slate);
    }
    if(t===1||t===3||t===9||t===10) {
      r(c,4,236,298,12,deep);r(c,6,232,296,4,rim);r(c,36,246,9,74,deep);r(c,261,246,9,74,deep);
      for(let j=0;j<5;j++) porcelain(c,g,72+j*25,233,g.range(19,47));
      if(t===3||t===9) screen(c,g,197,168,81,44);
    }
    if(t===0||t===2||t===5||t===8) plants(c,g,g.chance(.57)?63:262,311,g.range(93,186));
    if(t===11) {
      line(c,0,74,320,93,3,deep);
      for(let j=0;j<4;j++) {
        const x=17+j*72,y=77+j*4;
        r(c,x,y,51,g.range(59,106),g.pick(packets));r(c,x+5,y-4,5,11,deep);r(c,x+40,y-4,5,11,deep);
      }
    }
    if((t+5*k)%7===1) person(c,g.range(117,207),327,3.27,g.chance(.5));
  } else {
    if(t===2||t===0||t===4) {
      const x=g.range(42,176);
      e(c,x,252,39,51,deep);r(c,x-45,243,89,35,deep);
      r(c,x-6,279,12,37,deep);r(c,x-51,309,104,8,shadow);
      if(t===4) screen(c,g,x+51,193,73,49);
    } else if(t===8||t===7) {
      r(c,g.range(7,83),0,19,320,deep);r(c,289,0,15,320,shadow);
      r(c,0,244,320,8,slate);
    } else if(t===10) {
      for(let j=0;j<3;j++) {
        const x=35+103*j;
        e(c,x,241,34,10,deep);r(c,x-5,241,10,79,shadow);
      }
    } else if(t===5||t===1) plants(c,g,g.chance(.51)?68:241,323,g.range(62,145));
    else if(t===3||t===9||t===6) {
      for(let j=0;j<g.int(2,5);j++) crate(c,g,211-j*53,328,52,g.range(21,84));
    } else {
      r(c,77,267,149,52,'#543e39');
      for(let j=0;j<7;j++) e(c,98+j*17,g.range(249,268),14,16,g.pick(packets));
    }
  }
}
function dressing(c:Brush,g:Rng,t:number,k:number) {
  const style=(t+k*3)%9;
  if(style===1||style===3||style===5||style===7) {
    const slots=g.int(4,style===7?27:15);
    const a=style===3?'#515560d9':'#151822e6';
    for(let i=0;i<slots;i++) {
      r(c,0,3+i*11,320,6,a);r(c,0,8+i*11,320,1,'#74584e91');
    }
    for(const x of [36,279]) r(c,x,0,2,slots*11+2,slate);
    r(c,0,slots*11,320,7,deep);
  } else if(style===2||style===4) {
    for(let j=0;j<2;j++) {
      const width=g.int(3,10);
      const color=j?'#8c5e54d9':'#4c4755dc';
      for(let i=0;i<width;i++) {
        const x=j?320-(i+1)*12:12*i;
        r(c,x,0,14,g.range(291,319),color);r(c,x+4,0,6,316,'#131a304d');
      }
    }
  } else if(style===8) {
    for(let i=1;i<=6;i++) {r(c,i*46,0,5,320,deep);r(c,i*46+1,0,1,320,rim);}
    r(c,0,231,320,6,deep);
  }
  const fog=c.createLinearGradient(0,0,320,0);
  fog.addColorStop(0,'#12213075');fog.addColorStop(.05,'#1624311b');
  fog.addColorStop(.69,'#45576700');fog.addColorStop(1,'#0d131f81');
  r(c,0,0,320,320,fog);
}

/** Fixed face order: back, left, right, floor, soffit, furniture at 64%,
 * furniture at 29%, textile at the opening. UV clamping in the ray tracer
 * reserves the outer four texels against mip bleed from another resident. */
export function bakeTenements(seed:number) {
  const sheet=document.createElement('canvas');
  sheet.width=facesAcross*faceSize;sheet.height=(numberOfRooms*8/facesAcross)*faceSize;
  const c=sheet.getContext('2d')!;
  for(let id=0;id<numberOfRooms;id++) {
    const t=id%tenantTypes.length,k=Math.floor(id/tenantTypes.length);
    const g=new Rng(seed).fork('residence '+id);
    for(let f=0;f<8;f++) {
      const cell=id*8+f;
      c.save();
      c.translate((cell%facesAcross)*faceSize,Math.floor(cell/facesAcross)*faceSize);
      c.scale(faceSize/resolution,faceSize/resolution);
      c.beginPath();c.rect(0,0,resolution,resolution);c.clip();
      if(k%2&&f!==1&&f!==2) {c.translate(320,0);c.scale(-1,1);}
      if(f===0) rear(c,g,t,k);
      else if(f===1||f===2) side(c,g,t,f===2);
      else if(f===3||f===4) horizontal(c,g,t,f===4);
      else if(f===5||f===6) furniture(c,g,t,k,f===6);
      else dressing(c,g,t,k);
      c.restore();
    }
  }
  const tex=new T.CanvasTexture(sheet);
  tex.colorSpace=T.SRGBColorSpace;tex.anisotropy=4;
  tex.name='After hours / five room faces, fixtures, furniture and fabrics';
  return tex;
}
