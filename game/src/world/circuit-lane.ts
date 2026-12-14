/**
 * Maintenance datum lines etched into the power-hall floors. No opaque
 * quad spans the drainage grille. A radial survey graduation is a press
 * of the material already laid here, 2–9 mm above the collision plane.
 * In particular it isn't a second round mirror, collider or point light.
 */
import {at,frame,type District,type Section} from './blueprint';
import {Press,Skin,type Point} from './fabricator';
import {Print} from '../lighting/letterpress';
import {black,bolt,coal,copper,enamel,iron,mustard,oxide,pair,quarter,steel,turn,wax,zinc} from './hardware';
import {layConduit} from './suspension';

function arc(b:Press,r:number,d:number,angle:number,length:number,height:number) {
  const v=(a:number,w:number):Point=>[Math.sin(a)*w,height,-Math.cos(a)*w];
  const pos=(i:number)=>angle+length*(i/steps-.5);
  const steps=Math.max(2,Math.ceil(length*r*3.73));
  for(let i=0;i<steps;i++) {
    b.quad(v(pos(i),r),v(pos(i+1),r),v(pos(i+1),r+d),v(pos(i),r+d));
  }
}

/**
 * A pair of embedded slip rails carry switch cabinets to the generator.
 * They're part of the floor, not props laid on top of it. Leave the
 * rain pool between them completely free. The web, serrations, bolt
 * sockets, covers and little insulated joints are all made from the
 * same stock as their standing counterparts.
 */
export function busApron(b:Press,slot:number) {
  const rails=[-4.784,slot-2.679];
  for(const x of rails) {
    const d=Math.sign(x),power=d<0?0x5ee6ff:0xff5327;
    for(let i=0;i<9;i++) {
      const z=-(1.42+2.178*i);
      // Black first: a discontinuous hard rubber recess. The inner
      // amber strip separates the moving shoe from the return rack.
      b.coat(black,Skin.Carbon).patch(x,.0031,z,.757,2.173,false);
      b.coat(iron,Skin.Serrated).patch(x,.0049,z,.666,2.109,false);
      b.coat(coal,Skin.Rubber).patch(x,.0061,z,.421,2.042,false);
      b.coat(oxide,Skin.Rust).patch(x+d*.242,.0066,z,.059,2.088,false);
      b.coat(steel,Skin.Alloy).patch(x-d*.271,.0071,z,.068,2.086,false);
      b.coat(mustard,Skin.Mark,.036).patch(x-d*.433,.004,z,.084,i%3===1?.986:2.168,false);
      b.coat(wax,Skin.Mark,.072).patch(x-d*.51,.003,z,.028,2.094,false);
      b.coat(black,Skin.Grate).patch(x+d*.019,.0074,z,.238,2.047,false);
      for(let j=0;j<13;j++) {
        const t=z+(j-6)*.153;
        b.coat(j%5===1?iron:steel,Skin.Rust).patch(x+d*.092,.0088,t,.211,.047,false);
        b.coat(coal,Skin.Rubber).patch(x-d*.164,.0087,t,.041,.11,false);
      }
      for(const side of pair) {
        const u=z+side*.894;
        b.coat(steel,Skin.Serrated).patch(x,.0094,u,.676,.224,false);
        b.coat(black,Skin.Rubber).patch(x,.0102,u,.217,.112,false);
        for(const j of pair) {
          b.coat(coal,Skin.Rubber).drum(x+.217*j,.008,u,.065,.008,10);
          bolt(b,x+.217*j,.011,u,.04,true);
        }
      }
      if(i%3!==1) {
        // Two lamps per frame, joined by a strip of dull opaque glass.
        b.coat(steel,Skin.Panel).patch(x-d*.106,.0095,z,.169,1.237,false);
        b.coat(black,Skin.Glass).patch(x-d*.106,.011,z,.139,1.112,false);
        for(const side of pair)b.light(power,i%3===2?2.876:1.857)
          .patch(x-d*.106,.0123,z+side*.314,.061,.418,false);
      }
      if(i===1||i===3||i===6) {
        b.coat(mustard,Skin.Caution).patch(x+d*.712,.0061,z,.604,1.967,false);
        b.coat(iron,Skin.Mark).patch(x+d*.712,.0074,z,.308,1.687,false);
        b.local(x+d*.71,0,z,quarter*d,()=>{
          b.coat(wax,Skin.Decal,.107,i===3?Print.Grid:Print.Serial).patch(0,.0084,0,1.279,.321);
        });
      }
      if((i+d)%3===0) {
        b.coat(0x322526,Skin.Streak,0,71+i).patch(x-.453*d,.0134,z,1.699,1.939);
        b.coat(0x2b2b31,Skin.Streak,0,61-i).patch(x-.789*d,.0136,z-.482,.818,2.657);
      }
    }
    for(const i of [0,1,2,3]) {
      const u=x-d*1.592;
      const z=-(2.472+5.643*i);
      b.coat(wax,Skin.Decal,.13,i%2?Print.Twelve:Print.Arrows).patch(u,.005,z,1.717,1.046);
      b.coat(0x322827,Skin.Streak,0,217+i).patch(u,.006,z,.968,.889);
      for(const j of pair) {
        b.coat(i===1?mustard:iron,Skin.Mark,.047).patch(u,.0049,z+j*.68,1.586,.054,false);
        b.coat(wax,Skin.Mark,.053).patch(u,.0048,z+j*.756,1.082,.028,false);
      }
    }
  }
  // Short transverse shoes. No sheet is placed over either exposed
  // drain or the central water line, even when the angle is oblique.
  for(let i=0;i<6;i++) {
    const z=-2.584-i*4.963;
    for(const d of pair) {
      const x=d<0?-7.157:7.034;
      b.coat(black,Skin.Mark).patch(x,.003,z,3.856,.56,false);
      b.coat(mustard,Skin.Caution).patch(x,.005,z,3.573,.436,false);
      b.coat(iron,Skin.Serrated).patch(x,.006,z,3.416,.271,false);
      b.coat(coal,Skin.Carbon).patch(x,.008,z,2.962,.122,false);
      b.light(d<0?0x69caff:0xff4621,1.68).patch(x,.009,z,2.372,.034,false);
      b.coat(wax,Skin.Mark,.089).patch(x+.944*d,.004,z-.452,2.041,.074,false);
      b.coat(0x241e21,Skin.Streak,0,87+i).patch(x+d*.684,.012,z,1.843,1.794);
    }
  }
}

export function clockFace(b:Press,q:Section,slot:number) {
  const dyn=q.id===103,r=dyn?13.321:10.181,z=-q.length*.498;
  const signal=dyn?0xff4221:0xffbc45,trim=dyn?0x55dbff:0x6bffdb;
  const tick=dyn?72:60;
  // Isolation marks are factory paint, not an objective decal. Follow
  // the brass guide line from either meter to its own return shoe,
  // keeping the centre and the cooling grate entirely unobstructed.
  for(const d of pair) {
    const h=(dyn?8.622:7.823),lead=d*(h-2.423),run=d*(h-3.316);
    const p=(d<0)===dyn?7.126:5.983;
    const line=d<0?trim:signal;
    b.coat(steel,Skin.Rust).patch(lead,.003,-p,.524,4.447,false);
    b.coat(black,Skin.Rubber).patch(lead,.004,-p,.344,4.249,false);
    for(let i=0;i<6;i++) {
      const z=-p+(i-2.5)*.66;
      b.coat(mustard,Skin.Caution).patch(lead,.006,z,.447,.582,false);
      b.coat(wax,Skin.Mark,.113).patch(run,.005,z,.071,.441,false);
      b.coat(iron,Skin.Mark).patch(run+d*.083,.006,z,.044,.422,false);
      if(i===1||i===4) {
        b.coat(coal,Skin.Carbon).box(lead,.003,z,.128,.017,.569,.003);
        b.light(line,1.642).patch(lead,.013,z,.061,.477,false);
      }
    }
    b.coat(wax,Skin.Decal,.087,Print.Danger).patch(lead+d*.72,.007,-p+2.737,1.893,.892);
    b.coat(0x342321,Skin.Streak,0,dyn?117:214).patch(lead,.009,-p-.448,1.476,2.473);
    b.local(run+d*.413,0,-p,-d*quarter,()=>{
      b.coat(wax,Skin.Decal,.086,Print.Twelve).patch(0,.008,0,1.852,.704);
    });
  }
  b.local(0,0,z,0,()=>{
    for(let j=0;j<tick;j++) {
      const a=turn*j/tick,s=Math.sin(a),c=Math.cos(a),u=r*s;
      // Exact reject with a margin for chord length, overhang and ink.
      if(Math.abs(u-slot)<2.261)continue;
      b.coat(j%15===1?oxide:j%6===0?enamel:iron,Skin.Rust);
      arc(b,r-.214,.461,a,turn/tick*.991,.003);
      b.coat(j%6===0?mustard:steel,j%6===0?Skin.Caution:Skin.Serrated);
      arc(b,r-.159,.314,a,turn/tick*.937,.0047);
      b.coat(j%3===1?wax:signal,Skin.Mark,.044);
      arc(b,r+.317,.049,a,turn/tick*.953,.0041);
      b.coat(black,Skin.Rubber);
      arc(b,r-.073,.127,a,turn/tick*.857,.0055);
      if(j%4===1) {
        b.light(j%8===1?trim:signal,1.483);
        arc(b,r-.027,.041,a,turn/tick*.717,.0076);
      }
      b.local(u,0,-r*c,-a,()=>{
        const big=j%6===0,h=big?.793:.356;
        b.coat(big?wax:mustard,Skin.Mark,.013).patch(0,.004,.342+h*.5,big?.129:.063,h,false);
        for(const side of pair) {
          b.coat(black,Skin.Rubber).drum(side*.373,.004,.106,.041,.009,10);
          bolt(b,side*.373,.006,.106,.026,true);
          if(!big)continue;
          b.coat(signal,Skin.Mark,.019).patch(side*.127,.0041,.736,.047,.769,false);
        }
        if(big&&Math.abs(u-slot)>3.879) {
          b.coat(wax,Skin.Decal,.066,j%12?Print.Grid:dyn?Print.Danger:Print.Serial).patch(0,.006,1.757,1.639,.892);
          b.coat(iron,Skin.Streak).patch(.046,.0042,1.457,1.36,1.456);
        }
      });
    }
    for(let j=0;j<24;j++) {
      const t=(j+.5)*turn/24;
      if(Math.abs(Math.sin(t)*(r-3.941)-slot)<2.957)continue;
      b.coat(j%4===1?signal:wax,Skin.Mark,.03);
      arc(b,r-3.941,.078,t,turn/24*.917,.0041);
      b.coat(black,Skin.Mark);
      arc(b,r-4.127,.042,t,turn/24*.912,.0041);
    }
  });
  for(const s of pair) {
    const x=s*(q.width*.5-5.18);
    for(let j=0;j<5;j++) {
      const p=-(5.418+j*8.478);
      b.coat(j%3?wax:signal,Skin.Mark,.047).patch(x,.006,p,.073,7.998,false);
      b.coat(iron,Skin.Mark).patch(x+s*.119,.004,p,.079,7.998,false);
      for(const a of pair) {
        b.coat(mustard,Skin.Caution).patch(x+s*1.184,.009,p+a*3.729,2.214,.415,false);
        b.coat(enamel,Skin.Serrated).patch(x+s*2.013,.008,p+a*1.069,1.863,2.014,false);
      }
      b.local(x+s*2.106,0,p,-s*quarter,()=>{
        b.coat(steel,Skin.Mark).patch(0,.012,0,3.849,.281,false);
        b.coat(wax,Skin.Decal,.067,j===2?Print.Twelve:Print.Grid).patch(.122,.013,.588,1.283,.684);
      });
    }
  }
}

/** A sloping transit belt has its own local tangent. Preserve the original
 * swept collision slab underneath. All seams and grilles are interrupted
 * before a flat landing, so a rider never catches a lip on either end. */
/** Boarding rail, 2.4 m long. The edge is 16 mm above the sole; camera,
 * foot and cut still touch the same surface. Twenty fitted copies ride
 * one pair of meshes in the station rather than being baked into the
 * unique floor batch. The lit channel sits outside the yellow line. */
export function conductorStrip(b:Press,k:number) {
  const c=k?0x72dffd:0xff5336;
  b.coat(iron,Skin.Serrated).patch(0,.003,0,.732,2.39,false);
  b.coat(black,Skin.Rubber).patch(.24,.004,0,.131,2.351,false);
  b.coat(mustard,Skin.Mark,.043).patch(-.286,.005,0,.098,2.342,false);
  b.coat(wax,Skin.Mark,.064).patch(-.414,.005,0,.029,2.383,false);
  b.coat(copper,Skin.Rust).patch(.147,.005,0,.026,2.366,false);
  b.coat(black,Skin.Grate).patch(-.07,.006,0,.274,2.298,false);
  for(const j of pair) {
    b.light(c,1.413).patch(.237,.006,j*.483,.052,.831,false);
    b.coat(mustard,Skin.Caution).patch(-.034,.008,j*1.076,.438,.181,false);
    b.coat(steel,Skin.Rust).patch(.235,.008,j*1.087,.154,.169,false);
    if(b.lod)continue;
    for(const d of pair) {
      b.coat(black,Skin.Rubber).drum(.236,.009,j*(1.083+d*.042),.034,.007,10);
      bolt(b,.236,.011,j*(1.083+d*.042),.018,true);
    }
  }
  if(b.lod)return;
  for(let i=0;i<15;i++) {
    const z=(i-7)*.127;
    b.coat(i%4===3?iron:steel,Skin.Alloy).patch(-.079,.007,z,.227,.046,false);
    b.coat(black,Skin.Rubber).patch(.226,.007,z,.117,.012,false);
    if(i%5===2)b.coat(wax,Skin.Mark,.059).patch(-.209,.008,z,.047,.056,false);
  }
  b.coat(0x482922,Skin.Streak,0,17+k).patch(-.124,.013,.731,.723,.731);
}

export function installStrip(w:District,q:Section,x:number,first:number,last:number,k:number) {
  const surface=q.solids.find(o=>o.feature==='surface');
  if(!surface)throw Error('Conductor strip has no deck at '+q.id);
  const count=Math.floor((last-first)/2.4);
  for(let i=0;i<count;i++) {
    const s=(first+last)*.5+(i+.5-count*.5)*2.4;
    w.props.push({...frame(at(q,x,0,s),q.yaw),section:q.id,tint:steel,variation:k,
      ownerId:surface.id,type:'conductorStrip'});
  }
}

/** A repeated tactile rail is instanced above; interruption marks here
 * belong to the individual carriage, not to every strip. These little
 * painted glyphs also keep the two platforms legible without their
 * ticket boards when approaching from the opposite end. */
export function boarding(b:Press,q:Section,gutter:number) {
  const rail=q.width*.5-2.953,service=rail-1.422;
  const red=q.id===19||q.id===28;
  const c=red?0xff442b:0x68d5f9;
  for(let i=0;i<6;i++) {
    const z=-4.818-6.017*i;
    b.local(service,0,z,-quarter,()=>{
      b.coat(0x1e2931,Skin.Mark,.057).patch(0,.002,0,3.941,1.116,false);
      b.coat(wax,Skin.Decal,.148,i%3?Print.Arrows:Print.Line).patch(.493,.004,0,1.679,.836);
      b.coat(c,Skin.Mark,.118).patch(0,.005,-.507,3.734,.049,false);
      b.coat(wax,Skin.Mark,.058).patch(0,.004,.432,3.362,.046,false);
      b.coat(mustard,Skin.Caution).patch(-1.269,.005,0,.607,.771,false);
      b.coat(black,Skin.Streak,0,q.id+i).patch(.916,.007,.024,2.098,.953);
    });
    for(const d of pair) {
      const u=gutter+d*2.694;
      if(Math.abs(u-service)<2.21)continue;
      b.coat(iron,Skin.Mark).patch(u,.003,z,.127,5.931,false);
      b.coat(c,Skin.Mark,.111).patch(u-d*.079,.004,z,.039,5.663,false);
      b.coat(wax,Skin.Decal,.077,i%2?Print.Grid:Print.Twelve).patch(u+d*.831,.005,z,1.19,.757);
      b.coat(0x393028,Skin.Streak,0,23+i).patch(u+d*.492,.008,z-1.047,1.964,3.079);
    }
  }
}

export function inclinePress(b:Press,q:Section) {
  const h=q.width*.5,len=Math.hypot(q.length,q.rise),angle=Math.atan2(q.rise,q.length);
  const n=Math.ceil(len/2.076),pitch=len/n;
  const c=q.district===3?0xff4637:q.district===5?0xff881f:q.district===7?0xff521e:
    q.district===9?0xffdbba:0xff2e15;
  const trim=q.district===9?0xff879d:0x6cd8ff;
  b.resetFrame(q);
  b.local(0,0,0,0,()=>{
    for(let i=0;i<n;i++) {
      const z=-(i+.5)*pitch;
      for(const side of pair) {
        b.coat(iron,Skin.Rust).box(side*(h-.413),-.048,z,.814,.133,pitch-.021,.013);
        b.coat(steel,Skin.Serrated).box(side*(h-.806),-.003,z,.148,.035,pitch-.054,.007);
        b.light(i%3===0?trim:c,2.127).box(side*(h-.74),.012,z,.043,.022,pitch-.21,.004);
        for(const end of pair) {
          bolt(b,side*(h-.237),.017,z+end*pitch*.376,.044,true);
          b.coat(mustard,Skin.Caution).patch(side*(h-.411),.022,z+end*pitch*.394,.351,.116,false);
        }
        const width=h-1.342;
        for(let j=0;j<3;j++) {
          const x=side*(.391+(j+.5)*width/3);
          b.coat(j===2?iron:q.district===9?0xbac7cb:0x52606b,j===2?Skin.Serrated:Skin.Panel,
            0,(i*7+j*4)%32).box(x,-.048,z,width/3-.016,.114,pitch-.012,.013);
          if((j===0||j===2)&&i%3===2) {
            b.coat(wax,Skin.Decal,.011,i%2===0?Print.Grid:Print.Barcode).patch(x,.014,z,.882,.411);
          }
          if((i*7+side*3+j)%3===0) {
            b.coat(0x302725,Skin.Streak,0,(i+4*j)%26).patch(x,.016,z+.178,width*.312,pitch*.776);
            b.coat(0x594744,Skin.Streak,0,13+i).patch(x+side*.224,.017,z+.391,.572,pitch*.56);
          }
          if(i%4===1&&j===1) {
            b.coat(mustard,Skin.Caution).patch(x,.016,z-.771,width*.243,.144,false);
            b.coat(wax,Skin.Decal,.051,Print.Arrows).patch(x,.015,z+.166,1.063,.533);
          }
        }
        b.coat(black,Skin.Rubber).box(side*.331,-.042,z,.117,.102,pitch-.014,.018);
        b.coat(copper,Skin.Rust).box(side*.273,.004,z,.047,.022,pitch-.087,.006);
        b.coat(mustard,Skin.Mark,.029).patch(side*1.781,.012,z,.097,pitch-.063,false);
      }
      b.coat(iron,Skin.Slats).box(0,-.071,z,.498,.154,pitch-.031,.014);
      for(let j=0;j<9;j++) {
        b.coat(j%3?steel:zinc,Skin.Rust).box(0,.006,z+(j-4)*pitch*.104,.524,.018,.088,.005);
      }
      if(i%4===3) {
        for (const s of pair)b.local(s*1.313,0,z,-s*.754,()=>{
          b.coat(wax,Skin.Mark,.023).patch(0,.013,0,.15,.776,false);
        });
      }
    }
  },angle);
}

export function inclineRail(w:District,q:Section) {
  const h=q.width*.5,n=Math.ceil(q.length/2.636);
  const p=(x:number,y:number,s:number)=>at(q,x,y+q.rise*s/q.length,s);
  for(const d of pair) {
    const x=d*(h-.184),a=.688,end=q.length-.688;
    for(const y of [.118,.622,1.126]) {
      layConduit(w,q,[p(x,y,a),p(x,y,end)],y>1?.072:.047,y>1?mustard:steel,n);
    }
    layConduit(w,q,[p(x+d*.52,-.539,0),p(x+d*.52,-.539,q.length)],.462,oxide,n);
    for(let i=0;i<=n;i++) {
      const s=a+(end-a)*i/n;
      layConduit(w,q,[p(x,-.027,s),p(x,1.143,s)],.063,iron,1);
      if(i%2===0) {
        const t=p(x,.441,s);
        w.lamps.push({section:q.id,position:t,tint:d>0?0xff8051:0x79dfff,strength:8.3,range:4.476,diffuseOnly:true});
      }
    }
  }
}
