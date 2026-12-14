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
  // Plates 05–08. A low, spreading vase with four scaffold limbs and
  // several secondary crotches. The upright leader is itself a fork:
  // the bark does not run through the crown as a telephone pole.
  const root:Stem=[
    [.006,.484,.013,.473],[-.042,.721,.024,.373],[-.103,1.004,.067,.311],
    [-.11,1.286,.09,.288],[-.014,1.509,.046,.296],[.069,1.734,.008,.309],
    [.114,1.938,-.039,.297],[-.018,2.112,-.091,.258],[-.193,2.339,-.146,.226],
    [-.294,2.601,-.156,.202],[-.28,2.864,-.097,.174],[-.089,3.128,-.039,.157],
    [.188,3.489,.071,.131],[.391,3.973,.136,.108],[.509,4.463,.176,.079],
    [.856,4.911,.39,.061],[1.208,5.256,.652,.039],[1.674,5.383,.737,.011],
  ];
  const arms:Stem[]=[
    [root[6],[.427,2.186,-.041,.195],[.883,2.414,.057,.162],[1.246,2.651,.139,.146],
      [1.607,2.861,.094,.108],[1.925,3.122,.181,.087],[2.318,3.273,.319,.066],
      [2.728,3.322,.554,.05],[3.087,3.45,.622,.036],[3.392,3.421,.783,.012]],
    [root[7],[-.407,2.377,.094,.197],[-.896,2.624,.205,.168],[-1.369,2.845,.378,.141],
      [-1.81,3.048,.637,.102],[-2.165,3.127,.885,.079],[-2.653,3.169,1.127,.059],
      [-2.971,3.287,1.188,.038],[-3.354,3.196,1.256,.012]],
    [root[8],[-.532,2.618,-.437,.164],[-.911,2.96,-.86,.119],[-1.304,3.262,-1.012,.088],
      [-1.764,3.607,-1.061,.079],[-2.181,3.868,-1.234,.065],[-2.528,4.074,-1.389,.037],
      [-2.982,4.212,-1.39,.015]],
  ];
  // Forks on the lower scaffolds, not several disconnected stems
  // emerging at exactly the same position. Preserve object sharing when
  // mirroring, so every child starts on its own deformed parent knot.
  arms.push(
    [arms[0][3],[1.262,2.946,.485,.119],[1.249,3.207,.883,.094],[1.408,3.374,1.242,.083],
      [1.563,3.437,1.69,.068],[1.877,3.551,2.037,.053],[2.161,3.462,2.241,.036],
      [2.324,3.373,2.519,.013]],
    [root[11],[-.081,3.528,-.478,.119],[-.142,3.822,-.898,.091],[-.266,4.113,-1.377,.076],
      [-.352,4.257,-1.908,.061],[-.291,4.357,-2.364,.043],[-.127,4.387,-2.81,.013]],
    [arms[1][2],[-1.089,3.021,.186,.131],[-1.326,3.361,.108,.113],[-1.564,3.637,.234,.091],
      [-1.901,3.956,.49,.074],[-2.051,4.332,.736,.055],[-2.319,4.67,1.093,.044],
      [-2.744,4.851,1.306,.013]],
    [arms[0][2],[1.238,2.875,-.198,.121],[1.559,3.385,-.372,.101],[1.824,3.902,-.866,.081],
      [2.159,4.364,-1.128,.069],[2.574,4.618,-1.451,.042],[2.989,4.683,-1.547,.011]],
    [root[12],[-.189,3.809,-.021,.108],[-.437,4.097,.166,.085],[-.521,4.463,.087,.073],
      [-.722,4.866,.256,.057],[-.981,5.158,.487,.044],[-1.313,5.358,.698,.026],
      [-1.695,5.419,.791,.01]],
    [arms[1][3],[-1.467,3.112,.872,.114],[-1.376,3.293,1.299,.087],[-1.334,3.432,1.723,.067],
      [-1.489,3.539,2.079,.052],[-1.562,3.511,2.463,.036],[-1.716,3.392,2.858,.012]],
    [root[13],[.391,4.277,.468,.08],[.376,4.582,.791,.061],
      [.157,4.912,1.097,.043],[-.028,5.273,1.468,.027],[-.023,5.493,1.918,.012]]
  );
  arms.push(
    [arms[6][3],[2.067,4.149,-.443,.079],[2.344,4.349,-.123,.061],
      [2.401,4.572,.364,.047],[2.701,4.773,.829,.031],[2.973,4.841,1.116,.012]]
  );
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
  const tint=[0xf7ccdb,0xf8cedb,0xf7c8d9][k];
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
  // The old proxy sat INSIDE the trunk. Put the same shielded lamp
  // on the actual front lip in the tree's own frame. The shorter
  // path to the bark needs less power. A neutral ceramic bounce can
  // now return to the wood without a bright specular spot on the walk.
  const face=.924;
  w.spill(q,x+face*Math.sin(yaw),.743,s-face*Math.cos(yaw),0xfff3e7,4.931,5.41);
  w.spill(q,x,y-.782,s,0xffefde,17.77,6.28);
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
