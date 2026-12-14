/**
 * Ground furniture is placed like actual freight. Leave a forklift aisle,
 * preserve the double return and through gate, put a solid directly under
 * every load. Damageable boxes are always the last item in a stack; no
 * surviving object will be left hanging above a broken case.
 */
import { District,type Section,type Placement,type Frame,at,localX,localStation } from './blueprint';
import { locate,part,persistentPart,relative,setPiece } from './landing';
import { canvasDrainage } from './rain-seams';

const quarter=Math.PI/2;
export class Street {
  constructor(readonly w:District,readonly q:Section) {}
  place(x:number,s:number,r=0,h=0) { return locate(this.q,x,h,s,r); }
  lamp(x:number,y:number,s:number,rgb:number,power:number,r=9) {
    this.w.light(this.q,x,y,s,rgb,power,r);
  }
  caseAt(site:Frame,k:number) {
    return setPiece(this.w,this.q,site,'carryCase',k,0x77543e,[0,.377,0,1.176,.754,.967],'breakable','plastic');
  }
  trunk(x:number,s:number,k=0,r=0) {
    this.caseAt(this.place(x,s,r),k);
  }
  barrel(x:number,s:number,k:number,r:number) {
    setPiece(this.w,this.q,this.place(x,s,r),'cask',k,0x795b40,[0,.473,0,.68,.947,.68],'breakable','metal',true);
  }
  sacks(x:number,s:number,n:number) {
    const offs=[[-.224,-.052,0],[.351,.099,1],[.271,-.491,0],[-.466,.501,2],[.17,.681,1]];
    for (let i=0;i<n;i++) {
      const [u,v,k]=offs[i],r=[.33,.246,.371][k],h=[.702,.498,.777][k];
      setPiece(this.w,this.q,this.place(x+u,s+v,i*1.279+.431),'sack',k,0x14212c,[.022,h/2,0,2*r,h,2*r],'breakable','plastic',true);
    }
  }
  bin(x:number,s:number,k=1,r=0) {
    setPiece(this.w,this.q,this.place(x,s,r),'skip',k,0x456267,[0,.623,0,2.246,1.246,1.179],'breakable','metal');
  }
  covered(x:number,s:number,k=0,r=0) {
    const p=setPiece(this.w,this.q,this.place(x,s,r),'pallet',k,0x22384b,[0,.122,0,2.274,.244,1.336],'breakable','carbon');
    const h=k?1.354:1.093;
    part(this.w,p,[0,.244+h/2,0,2.031,h,1.249]);
  }
  cart(x:number,s:number,k=0,r=0,loaded=true) {
    const a=setPiece(this.w,this.q,this.place(x,s,r),'dolly',k,0x355763,[0,.17,0,1.297,.34,1.927]);
    part(this.w,a,[0,.81,-.908,1.174,.941,.168]);
    if (loaded) this.caseAt(relative(a,0,.339,-.177,.029),k?3:1);
  }
  post(x:number,s:number,k=0,r=0) {
    const p=setPiece(this.w,this.q,this.place(x,s,r),'signalPost',k,0x515864,[0,.263,0,.894,.526,.908]);
    part(this.w,p,[0,.91,0,.586,.973,.586],'pipe').shape='drum';
    part(this.w,p,[0,4.313,.017,.429,6.127,.429],'pipe').shape='drum';
    part(this.w,p,[0,3.211,.267,.446,3.738,.399],'pipe');
    part(this.w,p,[0,7.045,.917,.228,.672,1.82],'pipe');
    part(this.w,p,[0,6.912,1.713,1.633,.329,.256]);
    this.lamp(x,4.77,s,k?0xff7238:0xbbe8ff,59,10);
  }
  service(x:number,s:number,k=0,r=0) {
    const a=setPiece(this.w,this.q,this.place(x,s,r),'chargePort',k,0x756e5d,[0,1.604,.067,1.166,1.186,1.089],'breakable','energy');
    part(this.w,a,[0,1.76,.653,1.077,1.039,.456]);
    persistentPart(this.w,a,[0,.552,0,.628,1.104,.546]);
    persistentPart(this.w,a,[0,.119,0,.862,.238,.764]);
    this.w.light(this.q,x,1.817,s,k?0xff874b:0x9ffdff,14,5,a.ownerId);
  }
  machine(x:number,s:number,k:number,r:number) {
    const a=setPiece(this.w,this.q,this.place(x,s,r),'cooler',k,0x9c463a,[-.16,1.36,.614,1.119,1.231,.174],'breakable','glass');
    part(this.w,a,[0,2.119,.527,1.413,.467,.263]);
    part(this.w,a,[.536,1.414,.463,.307,.662,.115]);
    persistentPart(this.w,a,[0,1.119,0,1.611,2.238,.841]);
    persistentPart(this.w,a,[-.15,.498,.477,1.081,.415,.232]);
    this.w.light(this.q,x,1.481,s,k?0xff6538:0x5bf9ff,15,5,a.ownerId);
  }
  bench(x:number,s:number,k:number,r:number) {
    const seat=setPiece(this.w,this.q,this.place(x,s,r),'bench',k,0x6d6861,[0,.254,0,2.112,.508,.554]);
    part(this.w,seat,[0,.74,-.236,2.116,.482,.118],'rail');
    for (const j of [-1,1]) part(this.w,seat,[.833*j,.599,-.022,.091,.254,.49],'rail');
  }
  pole(x:number,s:number,k=0) {
    setPiece(this.w,this.q,this.place(x,s),'bollard',k,0x845537,[0,.49,0,.312,.981,.312],'rail','metal',true);
  }
  border(x:number,s:number,k:number,r=0) {
    setPiece(this.w,this.q,this.place(x,s,r),'barrier',k,0x856a3e,[0,.659,0,4.158,1.318,.172],'rail');
  }
  vendor(x:number,s:number,k:number,r:number) {
    const p=setPiece(this.w,this.q,this.place(x,s,r),'hawker',k,0x404845,[0,.554,.02,4.089,1.109,1.423]);
    canvasDrainage(this.w,this.q,p,false,k?0xff946e:0xffbf87);
    part(this.w,p,[0,2.828,.044,4.751,.723,2.048]);
    part(this.w,p,[0,2.623,1.199,1.876,.624,.396],'sign');
    part(this.w,p,[0,1.854,-.432,3.973,1.532,.359]);
    part(this.w,p,[.017,1.318,.174,3.752,.428,.736]);
    for (const j of [-1,1]) part(this.w,p,[j*1.886,1.782,.481,.154,1.466,.173],'pipe');
    this.lamp(x,2.126,s,k?0xff6a2f:0xffbb77,29,8.36);
    this.w.emitter(this.q,'steam',x,1.49,s,0xf3ce9a,.79);
    // The charcoal cooker lives on the permanent counter, never on
    // something that can be removed. Its air inlet is offset from the
    // bowl and aimed outwards. Rotate both when the stall is turned.
    const vent=at(p,k?1.239:-1.121,1.214,-.564);
    this.w.emitter(this.q,'embers',localX(this.q,vent.x,vent.z),1.214,localStation(this.q,vent.x,vent.z),
      0xff8635,.368,{x:p.s*.46,y:.888,z:p.c*.46});
    return p;
  }
  stool(booth:Placement,x:number,z:number) {
    setPiece(this.w,this.q,relative(booth,x,0,z,x*1.423),'stool',booth.variation,0x903728,[0,.384,0,.47,.768,.47],'wall','metal',true);
  }
  awning(x:number,s:number,r:number,k=0) {
    const p=setPiece(this.w,this.q,this.place(x,s,r),'tent',k,0x434265,[0,3.332,0,6.73,.498,3.958]);
    canvasDrainage(this.w,this.q,p,true,k?0xffb277:0x89caff);
    part(this.w,p,[0,2.892,1.937,6.715,.513,.16]);
    for (const a of [-1,1]) for (const c of [-1,1]) {
      part(this.w,p,[a*3.342,1.719,c*1.972,.174,3.438,.174],'pipe').shape='drum';
      part(this.w,p,[a*3.342,.114,c*1.972,.448,.227,.484]);
    }
    this.lamp(x,2.514,s,k?0xff7349:0x4eadff,31,8);
  }
}

function landing(a:Street) {
  // Keep the porter's loaded trolley first in the freight manifest.
  // Production clip calibration predates pallets with severable skids.
  // This is the same physical carry case, offset and support, not a
  // larger hit volume or a second box inserted to answer a test ray.
  a.cart(-5.264,14.698,1,.299);
  a.covered(-5.373,1.904,0,.079);
  a.bin(-6.41,4.679,0,quarter);
  a.sacks(-5.351,5.763,4);
  a.machine(-6.721,7.624,1,quarter);
  a.machine(-6.731,9.289,0,quarter);
  a.bench(-6.057,11.779,0,quarter);
  // Porter's table, return trolley, wet luggage and sealed customs cart.
  a.border(-4.638,11.511,1,quarter);
  a.sacks(-6.503,14.693,2);
  a.covered(-6.287,16.638,1,quarter-.047);
  a.trunk(-4.913,17.113,2,.227);
  a.barrel(-5.584,18.374,1,-.133);
  a.barrel(-4.779,18.284,0,.471);
  a.pole(-4.184,19.048,1);
  a.pole(-4.179,23.908,0);
  a.sacks(-4.976,25.648,3);
  a.barrel(-4.808,27.021,0,.631);
  a.cart(-4.904,28.587,0,.111,false);
  a.bench(-6.568,26.479,1,quarter);
  const cook=a.vendor(-6.251,30.232,1,quarter-.071);
  a.stool(cook,-1.206,1.481);a.stool(cook,-.286,1.416);
  a.stool(cook,1.221,1.574);
  a.post(-5.526,33.312,1,quarter);
  a.covered(-6.174,35.467,0,.029);
  a.trunk(-4.476,35.245,1,-.229);
  a.bin(-6.968,38.067,1,quarter-.198);
  a.sacks(-5.606,37.682,5);
  a.border(-7.638,40.608,0,quarter);
  a.pole(-5.123,41.247,0);
  a.barrel(-4.177,41.923,1,.571);
  a.barrel(-4.917,42.282,2,.264);
  a.border(6.868,3.319,0,-quarter);
  a.cart(5.481,4.138,0,-.346);
  a.pole(4.436,5.298,1);
  a.sacks(6.447,7.306,2);
  a.trunk(5.414,8.169,3,.106);
  a.covered(6.722,10.432,1,-quarter);
  a.machine(6.892,12.486,0,-quarter);
  a.bin(6.868,14.846,1,-quarter+.056);
  a.sacks(5.579,15.773,3);
  a.barrel(5.846,14.244,3,-.134);
  a.barrel(5.072,14.313,1,-.109);
  a.cart(6.312,17.591,0,-.098);
  a.trunk(5.077,17.481,0,-.328);
  a.pole(4.747,18.973,0);
  a.post(6.779,19.191,0,-.988);
  a.bench(6.394,22.833,0,-quarter);
  a.sacks(6.578,24.896,3);
  a.service(5.216,24.663,1,-.141);
  a.post(5.098,26.816,0,-1.043);
  a.machine(6.447,27.511,1,-quarter);
  a.machine(6.451,29.186,0,-quarter);
  a.covered(5.311,30.443,0,-quarter-.112);
  a.pole(4.343,31.511,1);
  a.barrel(4.976,32.476,0,.443);
  a.barrel(5.783,32.252,2,-.814);
  a.sacks(6.762,32.322,3);
  a.pole(6.933,33.688,0);
  // The right return must open well before the skater reaches the split.
}

function market(a:Street) {
  a.sacks(-8.773,1.784,3);
  a.covered(-7.941,3.761,0,.17);
  a.post(-6.494,4.601,1,quarter);
  a.cart(-6.751,6.776,1,.44);
  a.sacks(-8.491,7.334,4);
  a.machine(-9.124,8.492,0,quarter);
  a.bench(-8.186,10.916,1,quarter);
  a.barrel(-6.719,11.323,3,.781);
  a.barrel(-6.399,12.052,1,-.174);
  a.trunk(-7.786,12.793,0,-.182);
  const food=a.vendor(-7.987,15.962,1,quarter-.13);
  a.stool(food,-1.095,1.637);a.stool(food,-.292,1.891);
  a.stool(food,.563,1.722);a.stool(food,1.399,1.411);
  a.covered(-8.249,19.139,1,.051);
  a.sacks(-6.681,19.187,3);
  a.pole(-5.721,20.682,1);
  a.bench(-8.477,21.98,0,quarter);
  a.trunk(-7.777,23.894,0,.311);
  a.cart(-6.092,24.191,0,.321);
  a.post(-7.411,25.916,0,quarter);
  a.awning(-7.937,30.911,quarter,.0);
  const small=a.vendor(-8.127,29.992,0,quarter);
  a.stool(small,.534,1.688);a.stool(small,-.449,1.412);
  // Leave the customs shutter's complete moving rail and buffer shoes clear.
  a.bin(-7.963,32.561,0,.152);
  a.sacks(-6.187,32.718,2);
  a.barrel(-4.938,32.378,0,-.388);
  a.barrel(-4.282,32.417,2,-.417);
  a.border(-8.038,36.527,0,0);
  // The customs rain cistern owns the original barrel pad. Its hose
  // drums move to the seaward lip, outside the relief-route walk.
  a.barrel(9.732,8.943,1,.417);
  a.barrel(9.692,9.779,2,-.468);
  a.bin(8.181,10.92,0,.17);
  a.sacks(6.749,11.623,5);
  a.border(10.026,11.497,1,-quarter);
  a.awning(7.963,15.496,-quarter-.068,1);
  a.machine(9.023,13.43,0,-quarter);
  a.machine(9.016,15.114,1,-quarter);
  a.sacks(7.176,13.563,4);
  a.covered(7.404,15.367,0,-.056);
  a.trunk(5.214,15.352,2,.162);
  a.bin(7.538,17.517,1,-.086);
  a.barrel(5.967,17.942,1,.086);
  a.sacks(8.957,18.324,3);
  a.service(7.677,19.677,0,-.481);
  a.cart(6.453,21.262,1,-.513,false);
  a.bench(8.819,21.489,1,-quarter);
  a.covered(7.738,23.872,0,.018);
  a.covered(5.281,24.031,1,-.284);
  a.sacks(7.73,22.488,3);
  a.trunk(5.788,25.821,3,-.061);
  a.barrel(4.333,25.711,0,.392);
  a.barrel(3.722,25.128,1,.178);
  a.post(2.917,25.511,1,-.431);
  a.pole(2.391,26.735,2);
  a.pole(2.361,29.816,2);
  a.border(5.284,32.813,1,.08);
  a.bin(8.374,32.518,0,.106);
  a.sacks(6.703,31.798,4);
  a.cart(4.839,35.842,1,-.131);
  a.trunk(6.457,34.996,2,.291);
  a.post(8.948,35.247,0,-quarter);
}

export function streetLife(w:District) {
  landing(new Street(w,w.sections[0]));
  market(new Street(w,w.sections[2]));
}
