/**
 * Original district typography and backlit storefront graphics.
 * 32 padded cells at 1024 × 512, white is the local phosphor colour.
 * Straight-alpha stencils share a page with the screens, not the wetness map.
 * Nothing is fetched from the network; the screens work in a cold offline build.
 */
import * as T from 'three/webgpu';
import { Rng } from 'kiln-engine/core';

export const enum Print {
  Tide, Wharfs, Market, Ferry, Clinic, Sound, Noodle, Shipment,
  Ignition, Freight, Gate, Launch, Impeller, Arrows, Line, Lift,
  Dock, Danger, Barcode, Serial, Twelve, Vent, Grid, Poster,
  Rook, Relay, Customs, Triad, Display, Service, Fish, Catalogue,
}
type C=CanvasRenderingContext2D;
type Ink=[number,number];
const paper='#fff', black='#060911', grey='#8c9daa', light='#e7ffff';

function shape(c:C,points:Ink[],paint:string,stroke=0) {
  c.beginPath();c.moveTo(...points[0]);
  for (let i=1;i<points.length;i++) c.lineTo(...points[i]);
  if (stroke) {c.strokeStyle=paint;c.lineWidth=stroke;c.stroke();}
  else {c.closePath();c.fillStyle=paint;c.fill();}
}
function bar(c:C,x:number,y:number,w:number,h:number,color=paper) {
  c.fillStyle=color;c.fillRect(x,y,w,h);
}
function arc(c:C,x:number,y:number,r:number,w:number,col=paper,theta=0,to=Math.PI*2) {
  c.strokeStyle=col;c.lineWidth=w;c.beginPath();
  c.arc(x,y,r,theta,to);c.stroke();
}
function label(c:C,s:string,x:number,y:number,w:number,h:number,ink=paper,heavy=true,shear=0) {
  c.save();
  c.font=(heavy?'900 ':'500 ')+'100px '+(heavy?'Arial, sans-serif':'monospace');
  c.translate(x,y);c.transform(1,0,shear,1,0,0);
  const mm=c.measureText(s);
  c.scale(w/Math.max(1,mm.width),h/74);
  c.fillStyle=ink;c.textBaseline='alphabetic';c.fillText(s,0,0);
  c.restore();
}
function stamp(c:C,x:number,y:number,n:number,ink=paper) {
  c.save();c.translate(x,y);c.scale(n,n);
  for (let k=0;k<3;k++) {
    shape(c,[[-.13,-1],[.66,-.45],[.24,-.28],[-.08,-.53],[-.08,-.05],[-.34,-.22]],ink);
    c.rotate(Math.PI*2/3);
  }
  c.restore();
}

function rules(c:C,random:Rng,x:number,y:number,w:number,h:number,ink=paper) {
  for (let pos=x;pos<x+w;) {
    const a=random.range(1,w*.049);
    bar(c,pos,y,a,h*random.range(.61,1),ink);
    pos+=a+random.range(1,7);
  }
}
function orbit(c:C) {
  // A half-submerged sun and three turbulent contour lines.
  arc(c,250,217,131,31,light,Math.PI,Math.PI*2);
  arc(c,250,217,79,10,paper,Math.PI,Math.PI*2);
  for (let k=0;k<3;k++) {
    c.beginPath();
    const y=246+k*43;
    c.moveTo(62,y);
    for (let i=0;i<3;i++) {
      const x=62+i*124;
      c.bezierCurveTo(x+39,y-45,x+80,y+45,x+124,y);
    }
    c.strokeStyle=light;c.lineWidth=17;c.stroke();
  }
}

function artwork(c:C,id:Print,rng:Rng) {
  const matrix=()=>{
    for (let y=11;y<506;y+=15) for (let x=12;x<1014;x+=15) {
      bar(c,x,y,2,2,'rgba(255,255,255,.15)');
    }
  };
  const status=()=>{
    for (let i=0;i<12;i++) bar(c,42+i*30,449,21,12,i<8?light:grey);
    label(c,'K / 44    LOCAL BAND    174.8',506,462,465,24,grey,false);
  };
  if (id<16 || id>=24) {
    const g=c.createLinearGradient(0,38,1024,448);
    g.addColorStop(0,'#11131e');g.addColorStop(.6,'#25313e');g.addColorStop(1,'#090e13');
    c.fillStyle=g;c.fillRect(0,0,1024,512);
  }
  switch (id) {
    case Print.Tide: {
      matrix();
      orbit(c);
      label(c,'TIDE',435,230,493,139,light,true,-.15);
      label(c,'POOL',435,342,491,92,light,true,-.15);
      label(c,'24 HR    /    LAUNDRY',459,388,423,22,grey,false);
      status();break;
    }
    case Print.Wharfs: {
      matrix();
      stamp(c,198,230,134);
      label(c,'ION',373,254,485,145,paper,true,-.19);
      label(c,'WHARF',361,364,548,74,light);
      bar(c,364,286,560,9);
      label(c,'FERRY  •  CARGO  •  EXCHANGE',58,448,604,25,grey,false);
      rules(c,rng,705,417,218,43);break;
    }
    case Print.Market:
      label(c,'QUAYSIDE',90,310,852,243);
      label(c,'NIGHT MARKET',86,430,834,69);break;
    case Print.Ferry: {
      // Sailing order strip. Departure hours refer to the fiction, not the host.
      label(c,'FERRY',44,110,454,77);
      label(c,'PIER 12',733,109,237,38,light,false);
      for (let i=0;i<4;i++) {
        bar(c,43,147+72*i,936,2,grey);
        label(c,['C07   WEST GATE','C09   HOLLOW SUN','D04   FOAM QUAY','D06   UPPER RING'][i],51,207+i*72,523,37,i===2?grey:light,false);
        label(c,['00:42','01:16','HOLD','01:29'][i],786,204+i*72,180,42,i===2?grey:light);
      }
      break;
    }
    case Print.Clinic: {
      bar(c,90,169,256,104);bar(c,166,94,104,255);
      label(c,'CARE',401,247,533,141);
      label(c,'AFTERCARE',401,337,536,60);
      bar(c,90,399,847,7);
      label(c,'WALK-INS    /    24 HOURS',91,453,726,24,grey,false);break;
    }
    case Print.Sound: {
      for (let i=0;i<71;i++) {
        const h=Math.pow(Math.sin(i*.27),2)*rng.range(27,83)+8;
        bar(c,61+i*13,122-h,7,h*2);
      }
      label(c,'DEEP SIGNAL',46,371,884,120,light,true,-.22);
      status();break;
    }
    case Print.Noodle: {
      label(c,'NOODLES',57,310,884,239);
      bar(c,57,329,906,9);
      label(c,'SALTBAR',61,446,602,74,light);
      label(c,'BROTH',714,437,240,48,light,false);break;
    }
    case Print.Shipment:
      stamp(c,258,253,191);
      label(c,'LOW',453,221,492,139);
      label(c,'TIDE',461,383,492,133);
      rules(c,rng,446,414,482,36);break;
    case Print.Ignition:
      shape(c,[[177,79],[344,79],[223,214],[342,214],[73,442],[159,271],[53,271]],paper);
      label(c,'CELL',386,239,549,145);label(c,'RECHARGE',383,358,569,75);
      bar(c,383,414,562,8);break;
    case Print.Freight:
      for (let i=0;i<7;i++) shape(c,[[26+i*45,385],[73+i*45,141],[92+i*45,141],[45+i*45,385]],paper);
      label(c,'CARGO',407,271,548,176);
      label(c,'CLEARANCE  /  4.8 M',402,384,548,47,light,false);break;
    case Print.Gate:
      label(c,'06',60,383,372,264);
      label(c,'ION   /   LIFT',513,184,427,73);
      label(c,'UPPER',526,355,412,116);break;
    case Print.Launch:
      shape(c,[[33,378],[258,144],[461,355],[380,355],[258,234],[109,378]],paper);
      label(c,'LEAP',493,311,456,128);
      bar(c,489,384,469,11);break;
    case Print.Impeller:
      for (let i=0;i<2;i++) stamp(c,256+512*i,256,223);break;
    case Print.Arrows:
      for (let i=0;i<3;i++) {
        const x=73+i*326;
        shape(c,[[x,60],[x+110,60],[x+304,251],[x+110,447],[x,447],[x+184,251]],paper);
      }
      break;
    case Print.Line:
      label(c,'RED LINE',66,340,878,196);status();break;
    case Print.Lift:
      label(c,'LIFT',61,373,540,274);label(c,'R12',666,283,300,129);break;
    case Print.Dock:
      label(c,'WHARF',47,317,924,168);bar(c,47,372,910,13);break;
    case Print.Danger:
      shape(c,[[65,455],[251,59],[438,455],[65,455]],paper,35);
      shape(c,[[256,163],[312,163],[263,260],[306,260],[197,395],[235,295],[193,295]],paper);
      label(c,'LIVE',493,235,457,130);label(c,'650 V',485,410,462,120);break;
    case Print.Barcode:
      rules(c,rng,31,41,953,311);
      label(c,'KRD.1-780-2   816   05   48',42,462,910,68,paper,false);break;
    case Print.Serial:
      label(c,'O2',49,333,437,270,paper,true,-.09);stamp(c,738,214,186);
      label(c,'DISTRIBUTION   /   W-012',56,449,885,61,paper,false);break;
    case Print.Twelve:
      label(c,'12',73,445,852,387);
      for (let i=0;i<3;i++) c.clearRect(0,143+i*97,1024,10);
      break;
    case Print.Vent:
      label(c,'INTAKE',78,286,852,211);label(c,'KEEP CLEAR',59,449,880,92);
      break;
    case Print.Grid:
      for (let i=0;i<10;i++) shape(c,[[102*i,45],[102*i+40,45],[-115+102*i+40,476],[-115+102*i,476]],paper);
      break;
    case Print.Poster:
      stamp(c,271,253,196);label(c,'ION',511,355,411,223);
      break;
    case Print.Rook: {
      // Electric ray in the light of a photal tide. Drawn as a layered print,
      // the microtype becomes legible at the counter but not down the street.
      const g=c.createLinearGradient(0,0,847,380);
      g.addColorStop(0,'#940a4d');g.addColorStop(1,'#de315d');c.fillStyle=g;c.fillRect(0,0,1024,512);
      for (let j=0;j<17;j++) arc(c,258,217,83+j*7,3,'#fa8ba5');
      shape(c,[[48,108],[172,188],[256,153],[311,163],[465,82],[396,222],[314,254],[294,332],
        [262,282],[225,454],[233,282],[202,313],[181,249],[101,208]],'#1c1225');
      shape(c,[[83,145],[166,213],[221,198],[192,230],[134,214]],'#ef8399');
      shape(c,[[374,174],[429,130],[379,201],[322,215],[288,198]],'#ef8399');
      bar(c,218,196,14,12);bar(c,273,191,15,12);
      label(c,'MANTA',444,234,485,130,paper,true,-.16);
      label(c,'NIGHT LINE',456,331,473,65);
      label(c,'CROSS THE BASIN   /   01 : 10',462,402,460,26,light,false);
      break;
    }
    case Print.Relay:
      label(c,'RELAY',61,273,835,202,paper,true,-.18);
      label(c,'ROOF    /    ACCESS',92,405,831,71,paper,false);
      break;
    case Print.Customs:
      bar(c,0,0,1024,512,'#efa62b');
      label(c,'PORT',79,208,851,168,black);
      label(c,'CUSTOMS',77,424,867,128,black);break;
    case Print.Triad: {
      matrix();stamp(c,461,230,222);status();break;
    }
    case Print.Display:
      matrix();label(c,'7.40',51,240,596,161,light);
      for (let j=0;j<4;j++) arc(c,809,177,46+j*17,10,light,-2.5,1.56-j*.61);
      label(c,'WATER  /  PURITY',49,338,583,53,light,false);status();break;
    case Print.Service:
      label(c,'SERVICE',55,251,911,175);
      label(c,'PORT',66,446,579,109);label(c,'06',761,440,202,115);break;
    case Print.Fish:
      label(c,'DAILY',94,301,831,246);label(c,'FISH HOUSE',93,440,849,80,light);
      break;
    case Print.Catalogue:
      for (let k=0;k<4;k++) {
        const y=105+k*111;
        label(c,['BRINE','ICE','BROTH','WATER'][k],50,y,371,68);
        rules(c,rng,456,y-38,220,37,grey);
        label(c,['2.20','1.40','6.80','0.50'][k],742,y,211,64,light,false);
      }
  }
}
export function bakeLettering(seed:number) {
  const sheet=document.createElement('canvas');sheet.width=sheet.height=4096;
  const c=sheet.getContext('2d')!,rng=new Rng(seed).fork('transit lettering');
  for (let i=0;i<32;i++) {
    c.save();c.translate(i%4*1024,Math.floor(i/4)*512);
    c.beginPath();c.rect(2,2,1020,508);c.clip();
    artwork(c,i,rng);
    // Sun-baked toner loss on paper. This is not a post-process screen filter.
    if (i>=16 && i<24) {
      for (let k=0;k<1500;k++) {
        const x=rng.range(0,1024),y=rng.range(0,512);
        c.clearRect(x,y,rng.range(.8,7),rng.range(.6,4));
      }
    } else {
      for (let k=0;k<512;k+=4) bar(c,0,k,1024,1,'rgba(0,0,0,.24)');
      for (let k=0;k<1024;k+=5) bar(c,k,0,1,512,'rgba(0,0,0,.083)');
    }
    c.restore();
  }
  const tex=new T.CanvasTexture(sheet);
  tex.name='Adrift / screen ink and enamel transfers';tex.colorSpace=T.SRGBColorSpace;tex.anisotropy=8;
  return tex;
}
