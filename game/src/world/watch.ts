/**
 * Service dais and switchboard locations. Markers sit on a real plate at
 * step height, never on a fabricated nav surface. Siting is deterministic:
 * retain the original spawn and patrol choreography, then fit to the
 * dressed geometry of this seed. Rubber guards fit around the heavy box;
 * the open half of the plate is deliberately left unobstructed.
 */
import type { EnemySpawn,Vec3 } from '../shared/contracts';
import { blocked } from '../lighting/light-field';
import { at,localStation,localX, type District,type Section,type Solid } from './blueprint';
import { Concourse } from './nav';
import { locate,part,setPiece } from './landing';

export const podium={width:3.28,depth:2.214,height:.329,postX:.811,postZ:.813,
  postWidth:1.565,postDepth:.46,postHeight:2.342} as const;
type Approach={a:Vec3;b:Vec3};
type Post={x:number;s:number;side:number;cover:Vec3;peek:Vec3;perch:Vec3;cost:number};
const blockedBy=(a:Vec3,b:Vec3,o:Pick<Solid,'origin'|'size'|'c'|'s'>)=>blocked(a.x,a.y,a.z,b.x-a.x,b.y-a.y,b.z-a.z,o);
const up=(p:Vec3,y:number)=>({x:p.x,y:p.y+y,z:p.z});
export function approach(q:Section) {
  return at(q,0,1.571,5);
}

function reserve(plan:District,q:Section,nav:Concourse) {
  const people=plan.enemySpawns.filter(e=>e.encounter===q.encounter!.id);
  const look=approach(q);
  const h=podium.height,w=podium.width/2,d=podium.depth/2;
  const room=q.solids.filter(b=>b.obstacle&&!b.geometry&&
    b.origin.y+b.size.y/2>q.origin.y+1.42&&b.origin.y-b.size.y/2<q.origin.y+2.52);
  const points=people.flatMap(e=>[e.position,...e.patrol]).map(p=>({
    x:localX(q,p.x,p.z),s:localStation(q,p.x,p.z)}));
  const bases:Post[]=[],views:Approach[]=[];
  function validSlot(x:number,s:number,side:number,cost:number):Post|null {
    if(Math.abs(x)<w+1.783||Math.abs(x)+w>q.width/2-1.004||s<8.174||s>q.length-6.285) return null;
    // Do not change even the outer edge of an existing actor's placement.
    for(const p of points) if(Math.abs(p.x-x)<w+.81&&Math.abs(p.s-s)<d+.81) return null;
    for(const p of bases) if(Math.abs(p.x-x)<w*2+1.121&&Math.abs(p.s-s)<d*2+1.21) return null;
    for(let v=-1;v<=1;v++) for(let u=-2;u<=2;u++) {
      const p=at(q,x+u*w*.5,0,s+v*d);
      if(!nav.clear(p.x,p.y,p.z,.738,2.897)) return null;
    }
    const p=at(q,x+podium.postX*side,h+podium.postHeight/2,s-podium.postZ);
    const box={c:q.c,s:q.s,origin:p,size:{x:podium.postWidth,y:podium.postHeight,z:podium.postDepth}};
    const cover=at(q,x+.882*side,h,s+.288);
    const peek=at(q,x-.788*side,h,s-.409);
    const perch=at(q,x-.874*side,h,s+.488);
    // A marker without a sight line isn't a peek. Check both a low and
    // a high sight ray, and protect every previously assigned lane too.
    for(const y of [1.31,1.72]) {
      if(!blockedBy(look,up(cover,y),box)) return null;
      for(const point of [peek,perch]) {
        const end=up(point,y);
        if(blockedBy(look,end,box)||room.some(b=>blockedBy(look,end,b))) return null;
      }
    }
    for (const ray of views) if(blockedBy(ray.a,ray.b,box)) return null;
    return {x,s,side,cover,peek,perch,cost};
  }
  function bestSlot(e:EnemySpawn):Post {
    const px=localX(q,e.position.x,e.position.z),ps=localStation(q,e.position.x,e.position.z);
    const sniper=e.archetype==='sniper';
    let best:Post|null=null;
    // Walk along the edge in one boot-time search. A shorter move wins,
    // with a small preference for the rear of a longer sight lane.
    for(let a=0;a<54;a++) for(const dir of a?[-1,1]:[1]) {
      const s=ps+a*dir*.487;
      if(s<8||s>q.length-6) continue;
      for(const side of [1,-1]) for(let u=3.506;u<q.width/2-2.48;u+=.427) {
        const x=u*side;
        const cost=(s-ps)**2*(sniper?2.457:1)+(x-px)**2+
          (sniper&&side>0?8:0)+Math.max(0,ps-s)*.667;
        if(best&&cost>=best.cost) continue;
        const post=validSlot(x,s,side,cost);
        if(post) best=post;
      }
    }
    if(!best) throw Error('No unobstructed service platform in '+q.name+' for post '+e.id);
    return best;
  }
  for(const e of people) {
    if(e.archetype!=='gunner'&&e.archetype!=='sniper') continue;
    const site=bestSlot(e);
    const {x,s,side,peek,cover,perch}=site;
    const variation=+(side>0)+(e.archetype==='sniper'?2:0);
    const deck=setPiece(plan,q,locate(q,x,0,s),'gatePost',variation,0x485964,
      [0,h/2,0,podium.width,h,podium.depth],'floor','metal');
    plan.solids[deck.ownerId-1].walkway=true;
    const coverSolid=part(plan,deck,[side*podium.postX,h+podium.postHeight/2,podium.postZ,
      podium.postWidth,podium.postHeight,podium.postDepth]);
    room.push(coverSolid);
    e.cover=cover;e.peek=peek;e.perch=perch;
    for(const point of [peek,perch]) for(const y of [1.31,1.72])
      views.push({a:look,b:up(point,y)});
    bases.push(site);
  }
}

export function fitWatches(plan:District) {
  const nav=new Concourse(plan);
  for(const q of plan.sections) if(q.encounter) reserve(plan,q,nav);
}
