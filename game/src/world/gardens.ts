/**
 * The city cultivates trees in cast rainwater sumps. A cutting, the
 * installed tree, its detached low branch and its navigation volume are
 * independent objects. Every fork, including the drooping one low enough
 * to cut from the paving, comes from these SAME centreline dimensions.
 * There is no invisible vertical cylinder in the middle of a bent trunk.
 */
import { District,at,V,type Section,type Placement,type Solid } from './blueprint';
import { locate,setPiece } from './landing';

/** Local x,y,z,radius in metres. */
export type Knot=[number,number,number,number];
export type Stem=Knot[];
export type Sapling={root:Stem;arms:Stem[];low:Stem};
export function limbs(k:number):Sapling {
  const root:Stem=[
    [.006,.484,.013,.406],[-.074,.721,.024,.327],[-.15,1.004,.115,.248],
    [-.096,1.286,.143,.233],[.112,1.609,.098,.246],[.168,1.839,.027,.249],
    [.102,2.091,-.039,.219],[-.081,2.289,-.073,.226],[-.292,2.614,-.074,.191],
    [-.327,2.886,-.017,.172],[-.269,3.117,.118,.159],[-.082,3.323,.204,.131],
    [.157,3.658,.054,.123],[.48,4.072,-.071,.109],[.519,4.589,-.149,.081],
    [.942,5.037,-.219,.064],[1.138,5.487,-.418,.041],[1.057,5.913,-.357,.012],
  ];
  const arms:Stem[]=[
    [root[7],[.294,2.438,.07,.16],[.716,2.61,.188,.144],[1.154,2.759,.12,.128],
      [1.379,3.061,.106,.114],[1.674,3.313,.186,.082],[2.117,3.43,.276,.079],
      [2.391,3.411,.515,.057],[2.711,3.541,.729,.044],[3.001,3.517,.661,.017]],
    [root[8],[-.673,2.729,.074,.161],[-1.138,2.87,.173,.141],[-1.511,3.057,.327,.114],
      [-1.739,3.278,.652,.086],[-1.923,3.327,1.023,.066],[-2.161,3.304,1.341,.053],
      [-2.517,3.457,1.509,.036],[-2.837,3.448,1.271,.012]],
    [root[9],[-.553,3.03,-.446,.136],[-.861,3.448,-.772,.104],[-1.221,3.568,-1.061,.089],
      [-1.748,3.932,-1.011,.082],[-2.124,4.127,-1.157,.069],[-2.478,4.068,-1.114,.036],
      [-2.883,4.255,-1.209,.017]],
    [root[11],[.232,3.49,.461,.123],[.341,3.69,.974,.104],[.638,3.767,1.18,.094],
      [.769,3.819,1.56,.076],[1.127,4.007,1.864,.063],[1.504,4.023,2.149,.048],
      [1.871,3.939,2.179,.014]],
    [root[12],[.211,3.815,-.369,.112],[.077,3.973,-.787,.091],[-.293,4.251,-1.017,.079],
      [-.418,4.333,-1.581,.067],[-.773,4.29,-2.103,.047],[-.751,4.413,-2.454,.02]],
    [root[9],[-.448,3.417,.287,.131],[-.856,3.727,.589,.114],[-1.21,3.826,.553,.088],
      [-1.682,4.092,.693,.076],[-1.729,4.43,.782,.058],[-2.044,4.859,1.037,.044],
      [-2.413,5.018,1.001,.017]],
    [root[13],[.902,4.209,-.264,.094],[1.416,4.532,-.435,.082],[1.604,4.876,-.749,.068],
      [2.04,5.044,-.868,.061],[2.486,5.061,-1.241,.041],[2.712,4.849,-1.377,.018]],
    [root[12],[-.211,3.909,-.024,.098],[-.491,4.267,.18,.082],[-.566,4.743,.054,.081],
      [-.479,5.067,.231,.067],[-.707,5.469,.623,.044],[-.982,5.735,.839,.026],
      [-1.147,5.979,.837,.013]],
    [root[10],[-.509,3.266,.512,.108],[-.556,3.541,1.037,.084],[-.718,3.575,1.507,.077],
      [-.771,3.709,1.852,.06],[-.993,3.615,2.153,.043],[-1.227,3.453,2.421,.019]],
  ];
  const low:Stem=[root[5],[.294,2.007,.382,.122],[.171,2.131,.807,.102],[.012,2.083,1.253,.083],
    [-.199,2.171,1.579,.065],[-.326,2.059,1.913,.046],[-.346,1.706,2.269,.016]];
  // Distinct curated silhouettes, not whole-object vertical stretches.
  // Keep each load path continuous when the offshoot shares a root knot.
  if(k) {
    const visited=new Set<Knot>();
    for(const path of [root,low,...arms])for(const point of path) {
      if(visited.has(point))continue;
      visited.add(point);
      const [x,y,z]=point,h=Math.max(0,y-1.43),a=Math.max(0,y-2.221);
      if(k===1) {
        point[0]=-x-.102*h;point[1]=y+.107*a;
        point[2]=z*1.017+Math.sin(x+.191)*.097*h;
      } else {
        point[0]=x*1.061+.058*h;point[1]=y-.099*a;
        point[2]=z*.929-.123*Math.sin(h)*x;
      }
    }
  }
  return {root,arms,low};
}

/** One oriented capsule per load-bearing span, intersecting its
 * neighbours inside the fork. Use the mean radius of the bark here;
 * do not put a hit volume on a petal or a flexible terminal twig. */
function fitSpan(w:District,q:Section,p:Placement,a:Knot,b:Knot,replace?:Solid) {
  const A=at(p,a[0],a[1],-a[2]),B=at(p,b[0],b[1],-b[2]);
  const direction=A.y>B.y?-.5:.5;
  const x=(B.x-A.x)*direction,y=(B.y-A.y)*direction,z=(B.z-A.z)*direction;
  const centre=V((A.x+B.x)/2,(A.y+B.y)/2,(A.z+B.z)/2);
  const r=(a[3]+b[3])*.505;
  const span=V(2*(Math.abs(x)+r),2*(Math.abs(y)+r),2*(Math.abs(z)+r));
  const kind=p.type==='cherryBough'?'breakable':'wall';
  const o=replace??w.add(q,'prop',centre,span,kind,'carbon',p.tint,0,p.variation,p.ownerId);
  if(replace) {
    o.origin=centre;o.size=span;
    o.yaw=0;o.c=1;o.s=0;
  }
  o.shape='limb';o.limb={x,y,z,r};
}

/** Local +Z points into the walk. Every stand has a real light in
 * the lower ring, a permanent root and a separate detachable spray. */
export function plant(w:District,id:number,x:number,s:number,yaw:number,k:number) {
  const q=w.sections[id],site=locate(q,x,0,s,yaw);
  const tint=[0xffbad0,0xffcbd1,0xff99ba][k];
  const tree=setPiece(w,q,site,'cherry',k,tint,[0,.292,0,2.537,.584,2.537],'wall','concrete',true);
  const {root,arms,low}=limbs(k);
  for(const path of [root,...arms]) {
    for(let i=1;i<path.length;i++) {
      if(path[i-1][3]<.032)break;
      fitSpan(w,q,tree,path[i-1],path[i]);
    }
  }
  const start=low[0],end=low[1];
  fitSpan(w,q,tree,[start[0],start[1],start[2],.12],
    [start[0]*.44+end[0]*.56,start[1]*.44+end[1]*.56,start[2]*.44+end[2]*.56,.074]);
  const bough=setPiece(w,q,site,'cherryBough',k,tint,[0,2,1,.23,.23,.23],'breakable','carbon');
  for(let i=1;i<low.length;i++) fitSpan(w,q,bough,low[i-1],low[i],
    i===1?w.solids[bough.ownerId-1]:undefined);
  const y=[4.76,5.011,4.58][k];
  w.emitter(q,'petals',x,y,s,tint,k===2?3.45:3.3);
  // This is a shielded upward lens: no point reflection on the floor
  // outside the basin, only a diffuse bounce against bark and petals.
  w.spill(q,x,.98,s,0xff688d,14.2,5.41);
  w.spill(q,x,y-.782,s,tint,21.41,6.28);
}

/** A single specimen beyond the wharf. Small knots of trees above
 * the railway and on the roof, then the formal garden district. The
 * pipe chasms and hot industrial halls deliberately have none. */
export function gardens(w:District) {
  plant(w,2,7.911,8.5,-1.381,0);
  plant(w,22,-5.714,12.483,1.382,1);
  plant(w,30,6.214,12.679,-1.751,2);
  plant(w,36,-11.714,8.261,1.196,0);
  plant(w,36,-11.714,33.848,1.75,1);
  plant(w,36,11.714,26.746,-1.319,2);
  plant(w,76,-14.392,37.117,1.539,1);
  plant(w,79,6.714,8.291,-1.471,2);
  plant(w,79,-6.714,18.823,1.739,1);
  for(const side of [-1,1])for(let j=0;j<4;j++) {
    // The returning bypass crosses the entire west side at station 5.
    // Leave a full planter diameter plus a capsule beside that seam.
    const s=7.996+j*9.611+(side>0?1.831:0);
    plant(w,81,side*(12.033+.484*(j%2)),s,-side*(1.433+.393*(j%2)),(j+(side<0?0:2))%3);
  }
  plant(w,83,5.214,13.41,-1.37,2);
  plant(w,85,-7.714,5.734,1.73,0);
  plant(w,85,7.714,16.379,-1.849,1);
}
