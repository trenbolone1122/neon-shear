import { MOVE, type Vec3 } from '../shared/contracts';
import { District, V, bank, bankLow, bankOffset, localStation, localX, type Solid } from './blueprint';

const CELL = 12;
const key = (x: number, z: number) => Math.floor(x / CELL) * 65536 + Math.floor(z / CELL);
const gridWidth = 116, area = gridWidth * gridWidth, pitch = 0.65;
const dx = [-1,1,0,0,-1,-1,1,1], dz = [0,0,-1,1,-1,1,-1,1];
interface Bucket { floors: Solid[]; walls: Solid[] }

/** Height and clearance index on the collision manifest, not on a lower-resolution navmesh.
 * Search is lazy: open arenas use a direct chord, and only interrupted chords need the grid.
 * The temporary search memory belongs to the scene, not to an enemy or to a frame. */
export class Concourse {
  private readonly cells = new Map<number,Bucket>();
  private readonly cost = new Float32Array(area);
  private readonly rank = new Float32Array(area);
  private readonly parents = new Int32Array(area);
  private readonly heights = new Float32Array(area);
  private readonly queue = new Int32Array(area);
  private readonly mark = new Uint8Array(area);
  private readonly backtrace = new Int32Array(area);
  private readonly a = V();
  private readonly b = V();
  searches = 0;
  expanded = 0;
  constructor(readonly plan: District) {
    for (const o of plan.solids) {
      const floor = o.walkway || ['surface','riser','trough','siding'].includes(o.feature);
      if (!floor && !o.obstacle) continue;
      let x0 = o.origin.x, x1 = x0, z0 = o.origin.z, z1 = z0;
      if (o.geometry) {
        const pos = o.geometry.positions;
        for (let i = 0; i < pos.length; i += 3) {
          x0 = Math.min(x0,pos[i]); x1 = Math.max(x1,pos[i]);
          z0 = Math.min(z0,pos[i+2]); z1 = Math.max(z1,pos[i+2]);
        }
      } else {
        const w = (o.size.x*Math.abs(o.c)+o.size.z*Math.abs(o.s))/2;
        const d = (o.size.z*Math.abs(o.c)+o.size.x*Math.abs(o.s))/2;
        x0 -= w; x1 += w; z0 -= d; z1 += d;
      }
      for (let ix = Math.floor((x0-2)/CELL); ix <= Math.floor((x1+2)/CELL); ix++) {
        for (let iz = Math.floor((z0-2)/CELL); iz <= Math.floor((z1+2)/CELL); iz++) {
          const k = ix*65536+iz;
          let cell = this.cells.get(k);
          if (!cell) {
            cell = { floors:[], walls:[] };
            this.cells.set(k,cell);
          }
          (floor ? cell.floors : cell.walls).push(o);
        }
      }
    }
  }

  ground(x: number, z: number, fromY: number): number | null {
    const floors = this.cells.get(key(x,z))?.floors;
    if (!floors) return null;
    let result = -Infinity;
    for (let i = 0; i < floors.length; i++) {
      const f = floors[i];
      let y = f.origin.y+f.size.y*0.5;
      if (f.geometry) {
        const q = this.plan.sections[f.section], t = localStation(q,x,z)/q.length;
        if (t < -0.00001 || t > 1.00001) continue;
        let lateral = localX(q,x,z);
        if (f.feature === 'trough') {
          const j = Math.max(0,Math.min(bank.cuts-1,Math.floor(t*bank.cuts)));
          const u = t*bank.cuts-j;
          lateral -= bankOffset(q,j/bank.cuts)*(1-u) + bankOffset(q,(j+1)/bank.cuts)*u;
          y = q.origin.y + bankLow(q,t);
        } else y = q.origin.y + q.rise*t;
        if (Math.abs(lateral) > f.size.x/2+0.0001) continue;
      } else if (Math.abs(localX(f,x,z)) > f.size.x/2+0.0001 ||
        Math.abs(localStation(f,x,z)) > f.size.z/2+0.0001) continue;
      if (y <= fromY+0.0001 && y > result) result = y;
    }
    return result === -Infinity ? null : result;
  }

  clear(x: number,y: number,z: number,radius: number,height = 1.9,parkedLeaf=0): boolean {
    const blockers = this.cells.get(key(x,z))?.walls;
    if (!blockers) return true;
    for (let i = 0; i < blockers.length; i++) {
      const b = blockers[i];
      if (b.id===parkedLeaf || b.broken || b.origin.y+b.size.y/2 < y+0.06 || b.origin.y-b.size.y/2 > y+height) continue;
      if(b.limb) {
        // Clip the branch to the walker's vertical interval BEFORE
        // projecting it. An overhanging crown does not block a patrol;
        // the exact same branch does block a jumping capsule in Rapier.
        const l=b.limb,dx=x-b.origin.x,dz=z-b.origin.z;
        const low=l.y>1e-7?Math.max(-1,(y-b.origin.y-l.r)/l.y):-1;
        const high=l.y>1e-7?Math.min(1,(y+height-b.origin.y+l.r)/l.y):1;
        const u=Math.max(low,Math.min(high,(dx*l.x+dz*l.z)/Math.max(1e-9,l.x*l.x+l.z*l.z)));
        if((dx-u*l.x)**2+(dz-u*l.z)**2<(l.r+radius)**2)return false;
      } else if (b.shape === 'drum') {
        if ((b.origin.x-x)**2 + (b.origin.z-z)**2 < (b.size.x/2+radius)**2) return false;
      } else {
        const xo = Math.max(0,Math.abs(localX(b,x,z))-b.size.x/2);
        const zo = Math.max(0,Math.abs(localStation(b,x,z))-b.size.z/2);
        if (xo*xo+zo*zo < radius*radius) return false;
      }
    }
    return true;
  }

  grounded(x: number, y: number, z: number, radius: number, height = 1.9,parkedLeaf=0): number | null {
    const ground = this.ground(x,z,y+MOVE.stepUp);
    if (ground === null || Math.abs(ground-y) > MOVE.stepUp+0.01) return null;
    if (!this.clear(x,ground,z,radius,height,parkedLeaf)) return null;
    for (let j = 0; j < 4; j++) {
      const h = this.ground(x+radius*dx[j],z+radius*dz[j],y+MOVE.stepUp);
      if (h === null || Math.abs(h-ground) > MOVE.stepUp+0.01) return null;
    }
    return ground;
  }

  walkable(from: Vec3,to: Vec3,radius: number): boolean {
    const n = Math.max(1,Math.ceil(Math.hypot(from.x-to.x,from.z-to.z) / 0.32));
    let y = this.ground(from.x,from.z,from.y+MOVE.stepUp);
    if (y === null || from.y-y > 2.75) return false;
    for (let i = 0; i <= n; i++) {
      const x = from.x+(to.x-from.x)*i/n, z = from.z+(to.z-from.z)*i/n;
      const next = this.grounded(x,y,z,radius);
      if (next === null) return false;
      y = next;
    }
    return Math.abs(y-to.y) < 2.75;
  }

  findPath(from: Vec3,to: Vec3,radius: number): Vec3[] {
    this.searches++;
    const end = this.ground(to.x,to.z,to.y+MOVE.stepUp), start = this.ground(from.x,from.z,from.y+MOVE.stepUp);
    if (start === null || end === null || from.y-start > 2.75 || to.y-end > 2.75) return [];
    if (this.walkable(from,to,radius)) return [V(to.x,end,to.z)];
    const width = Math.abs((to.x-from.x)/pitch), depth = Math.abs((to.z-from.z)/pitch);
    if (Math.max(width,depth) > gridWidth-6) return [];
    const sx = Math.round((gridWidth-1-(to.x-from.x)/pitch)*0.5);
    const sz = Math.round((gridWidth-1-(to.z-from.z)/pitch)*0.5);
    const src = sz*gridWidth+sx, x0 = from.x-sx*pitch, z0 = from.z-sz*pitch;
    const {cost,rank,queue,mark,parents,heights,backtrace} = this;
    mark.fill(0);
    let count = 1, last = -1;
    queue[0] = src; mark[src] = 1; rank[src] = 0; cost[src] = 0; heights[src] = start;
    while (count > 0) {
      let best = 0;
      for (let i = 1; i < count; i++) if (rank[queue[i]] < rank[queue[best]]) best = i;
      const at = queue[best]; queue[best] = queue[--count]; mark[at] = 2;
      const i = at%gridWidth, j = (at/gridWidth)|0;
      const x = x0+i*pitch, z = z0+j*pitch;
      this.expanded++;
      this.a.x=x; this.a.z=z; this.a.y=heights[at];
      if (Math.abs(x-to.x) <= pitch && Math.abs(z-to.z) <= pitch && this.walkable(this.a,to,radius)) {
        last=at; break;
      }
      for (let d = 0; d < 8; d++) {
        const u = i+dx[d], v = j+dz[d], next = v*gridWidth+u;
        if (u<0 || u>=gridWidth || v<0 || v>=gridWidth || mark[next]===2) continue;
        const price = cost[at] + pitch*(d<4 ? 1 : Math.SQRT2);
        if (mark[next]===1 && price >= cost[next]) continue;
        const nx=x0+u*pitch, nz=z0+v*pitch;
        const h = this.grounded(nx,heights[at],nz,radius);
        if (h === null || this.grounded((x+nx)/2,(heights[at]+h)/2,(z+nz)/2,radius)===null) continue;
        parents[next]=at; heights[next]=h; cost[next]=price; rank[next]=price+Math.hypot(nx-to.x,nz-to.z);
        if (mark[next]===0) queue[count++]=next;
        mark[next]=1;
      }
    }
    if (last < 0) return [];
    let n = 0;
    for (let i = last; i !== src; i=parents[i]) backtrace[n++]=i;
    const result: Vec3[] = [];
    let anchor = from;
    // String pull against the original obstacles, so an A* grid doesn't produce stair-step patrols.
    while (n>0 && !this.walkable(anchor,to,radius)) {
      let chosen = -1;
      for (let j = 0; j < n; j++) {
        const slot = backtrace[j];
        this.b.x=x0+(slot%gridWidth)*pitch; this.b.z=z0+Math.floor(slot/gridWidth)*pitch; this.b.y=heights[slot];
        if (this.walkable(anchor,this.b,radius)) { chosen=j; break; }
      }
      if (chosen < 0) return [];
      anchor = V(this.b.x,this.b.y,this.b.z);
      result.push(anchor);
      n = chosen;
    }
    if (!this.walkable(anchor,to,radius)) return [];
    result.push(V(to.x,end,to.z));
    return result;
  }
}
