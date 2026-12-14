/** The route grammar. Blocks are authored for pacing, not baked geometry. All elevations,
 * stationing, gates, lengths, transverse directions and side crossings are resolved here.
 * A new seed changes the site furniture, skyline, surf bends, patrols and colour variation
 * without breaking the timing of a learned route or the frame coordinates of a replay. */
import { MOVE, type Vec3 } from '../shared/contracts';
import { District, V, accents, amber, at, bank, bankOffset, cyan, distance, districts,
  frame, isGap, pink, rad, rangeBox, surfPoint, sweep, type Section, type SectionType } from './blueprint';

interface Options {
  rise?: number; side?: number; branch?: number; turn?: number; curve?: number; fight?: number;
}
const halfTurn = Math.PI / 2;
const epsilon = 0.001;
const safeJump = Math.floor(MOVE.skateMax * (2*MOVE.jumpSpeed/MOVE.gravity) * 0.66);
const boardGap = Math.min(22, Math.floor(MOVE.wallRunMaxTime * MOVE.skateMax * 0.56));
const grappleGap = Math.floor(MOVE.grappleRange * 0.60);

class Route {
  private pos = V(0,0,9);
  private yaw = 0;
  district = 0;
  constructor(readonly plan: District) {}

  piece(type: SectionType, length: number, width: number, options: Options = {}) {
    const world = this.plan, id = world.sections.length, d = this.district;
    const rise = options.rise ?? 0, turn = options.turn ?? 0;
    const site = frame(this.pos, this.yaw);
    const next = turn ? at(site,turn*width/2,0,length/2) : at(site,0,rise,length);
    const q: Section = { ...site, id, type, length, width, rise, district: d, turn, side: options.side ?? 0,
      branch: options.branch ?? 0, curve: options.curve ?? 0, solids: [], checkpoints: [],
      distance: world.length, travel: Math.hypot(length,rise), end: next, exitYaw: this.yaw-turn*halfTurn,
      name: districts[d] + ' · ' + type + ' ' + id };
    world.sections.push(q);
    const a = accents[d];
    const h = width / 2;
    if (type === 'surf') {
      // The inner fillet is a continuous 1.32 m wide drain: a missed bank always has a way out.
      const half = bank.throat/2;
      for (const side of [-1,0,1]) {
        const lo = side < 0 ? -half-bank.span : side > 0 ? half : -half;
        const hi = side < 0 ? -half : side > 0 ? half+bank.span : half;
        const slab = world.block(q,side ? 'bank' : 'trough',0,0,0, hi-lo,bank.thickness,length,
          side ? 'surfRamp' : 'grate','metal',side ? 0x496074 : 0x172937,side);
        slab.shape = 'mesh';
        slab.geometry = sweep(q,bank.cuts,bank.thickness,
          u => [surfPoint(q,lo,u),surfPoint(q,hi,u)]);
      }
      // Account for both entry drop and the actual chord length through the bend.
      let route = bank.entry, last = surfPoint(q,0,0);
      for (let k = 1; k <= bank.cuts; k++) {
        const p = surfPoint(q,0,k/bank.cuts);
        route += distance(last,p);
        last = p;
      }
      q.travel = route;
      for (let i = 1; i < 6; i++) {
        const t = i/6, y = -bank.entry+(q.rise+bank.entry)*t;
        world.spill(q,bankOffset(q,t)+(i%2 ? -3 : 3),y+5,q.length*t, i%2 ? pink : cyan,28,11);
      }
    } else if (type === 'wall') {
      // One face per board: the bezel, registration marks and weathering are flush, not
      // separate bits of collision that can throw a runner off at a panel boundary.
      const side = q.side;
      world.block(q,'board',side*2.40,2.5,length/2,1.1,13,length+3.2,'wallRun','neon',pink,side);
      for (let j = 0; j < 3; j++) world.light(q,side*1.35,1.65,0.5+(length-1)*j/2,pink,19,9);
      world.emitter(q,'neonFlicker',side*1.775,2.9,length*0.7,pink,1.8);
    } else if (type === 'grapple') {
      // The marker is out in clear air below the crane rail; it is never embedded in a wall.
      const position = at(q,0,rise+6.6,length+2);
      q.node = { id: world.grappleNodes.length, position, range: MOVE.grappleRange };
      world.grappleNodes.push(q.node);
      world.block(q,'grapple',0,rise+7.85,length+2,1.42,1.42,1.42,'sign','neon',amber);
      world.block(q,'beam',0,rise+9,length+2,20,1,1.08);
      for (const k of [-1,1]) world.block(q,'beam',k*9.5,rise-0.5,length+2,1,18,1.3);
      world.light(q,0,rise+6.2,length+2,amber,38,14);
    } else if (!isGap(type)) {
      const grate = type === 'bridge' || type === 'riser';
      const indoor = type === 'corridor' || type === 'slide' || type === 'station';
      const surface = world.block(q,rise ? 'riser' : 'surface',0,-0.64,length/2,width,1.28,length,
        grate ? 'grate' : 'floor', (d === 9 || type === 'arena') ? 'concrete' : grate ? 'metal' : 'wetAsphalt',
        d === 9 ? 0xc1d3d9 : indoor ? 0x5b6774 : 0x384956);
      if (rise) {
        surface.shape = 'mesh';
        surface.geometry = sweep(q,1,1.28,u => [at(q,-h,rise*u,length*u),at(q,h,rise*u,length*u)]);
      }
      if (indoor) {
        const height = type === 'station' ? 10.5 : d === 5 ? 5.15 : 6.3;
        // The first bay of a grapple landing is an open receiving shaft.
        // Walls continue below the gantry but neither mesh nor collision
        // covers the target or the first eight metres of the release arc.
        const inlet=world.sections[id-1]?.type==='grapple'?8:0;
        // The lower colonnade opens on the exhaust court. The two side
        // returns remain covered while the centre bay is open to the rain.
        const end=id===8?15.7:length;
        world.block(q,'roof',0,height+0.5,(end+inlet)*.5,width+1.6,1,end-inlet,'wall','metal',0x314350);
        if(id===8) for (const k of [-1,1])
          world.block(q,'roof',k*(h-1.391),height+.5,(length+end)*.5,4.382,1,length-end,'wall','metal',0x314350);
        for (const k of [-1,1]) {
          if (type === 'station' && k > 0) continue;
          world.block(q,'housing',k*(h+0.4),height/2,length/2,0.8,height,length,'wall','metal',0x4e5f69,k);
          for (let j = 3; j < length; j += 9) world.light(q,k*(h-1.6),height-1.6,j,k>0?pink:a,41,12);
        }
      }
      if (id===11) {
        // Tall interior atrium: full collision right to the barrel vault.
        // The western door aligns with the incoming relief catwalk.
        world.block(q,'roof',0,14.47,length*.5,width+1.6,1,length,'wall','metal',0x202c35);
        for (const k of [-1,1]) {
          const inlet=k<0?8:0;
          world.block(q,'housing',k*(h+.4),6.99,(length+inlet)*.5,.8,13.98,length-inlet,'wall','metal',0x635b58,k);
          if (k<0) world.block(q,'housing',k*(h+.4),9.43,4,.8,9.06,8,'wall','metal',0x635b58,k);
        }
      }
      if (type === 'slide') {
        const gap = MOVE.crouchHeight + 0.26;
        world.block(q,'gate',0,gap+1.42,length*0.56,width,2.84,2.7,'wall','metal',0xd47822);
        world.light(q,0,gap+0.4,length*0.56-1.9,amber,14,5.5);
      }
      if (type === 'turn') {
        this.checkpoint(q,length/2,q.exitYaw);
      } else if (rise === 0) {
        if (id === 0) this.checkpoint(q,9);
        else if (length < 16) this.checkpoint(q,length/2);
        else this.checkpoint(q,5);
        if (length >= 19 && type !== 'finish') this.checkpoint(q,length-5);
      }
      if (options.fight) this.combat(q,options.fight);
    }
    this.pos = next;
    this.yaw = q.exitYaw;
    world.length += q.travel;
    return this;
  }

  private checkpoint(q: Section, s: number, yaw = q.yaw) {
    const id = this.plan.checkpoints.length;
    q.checkpoints.push(id);
    this.plan.checkpoints.push({ id, order:id, section:q.id, position:at(q,0,0,s), yaw, distance:q.distance+s,
      radius:Math.min(8.4, Math.max(4.1,q.width*0.36)) });
  }
  private combat(q: Section, count: number) {
    const world = this.plan;
    const h = q.width/2, id = world.encounters.length;
    const rng = world.rng.fork('combat:' + id);
    const trigger = rangeBox(q,-h-1,-1,1,h+1,10,q.length-1);
    const arena = rangeBox(q,-h+0.75,-0.4,0.6,h-0.75,5.2,q.length-0.6);
    q.encounter = { id, triggerMin: trigger.min, triggerMax: trigger.max, arenaMin: arena.min,
      arenaMax: arena.max, checkpoint:q.checkpoints[0] };
    world.encounters.push(q.encounter);
    // The first wave only asks for one cut at a time. Split ranged pairs laterally.
    const sockets = [
      [-0.18,0.40],[0.30,0.56],[-0.39,0.73],[0.10,0.78],[0.47,0.32],[-0.55,0.57],
      [0.59,0.72],[-0.48,0.24],[0.13,0.51],[-0.31,0.89],
    ];
    for (let n = 0; n < count; n++) {
      const [lateral, depth] = sockets[n];
      const x = lateral*h + rng.range(-0.33,0.33), s = depth*q.length + rng.range(-0.45,0.45);
      const big = id > 0 && (n === 2 || (count > 6 && n === 5));
      const role = big ? (id >= 5 && (n === 5 || id%2 === 0) ? 'brute':'shield') :
        n === 3 && id >= 5 ? 'sniper' : n%3 === 1 ? 'gunner' : n%2 === 0 && id >= 3 ? 'leaper':'blade';
      world.enemySpawns.push({ id:world.enemySpawns.length, encounter:id, size:big?'big':'small', archetype:role,
        position:at(q,x,0,s), yaw:q.yaw+Math.PI, patrol:role === 'sniper' ? [] :
          [at(q,x,0,s),at(q,x*0.75,0,s+1.5),at(q,x*0.78,0,s-1.5)] });
    }
  }

  line(n: number, width = 15) { return this.piece('deck',n,width); }
  cat(n: number, width = 7.6) { return this.piece('bridge',n,width); }
  hall(n: number,width = 10) { return this.piece('corridor',n,width); }
  lift(n: number, rise: number, width = 11) { return this.piece('riser',n,width,{rise}); }
  crouch(n = 28) { return this.piece('slide',n,9); }
  plaza(n: number,width: number,fight: number) { return this.piece('arena',n,width,{fight}); }
  right(dim = 25) { return this.piece('turn',dim,dim,{turn:1}); }
  left(dim = 25) { return this.piece('turn',dim,dim,{turn:-1}); }
  jump(branch = 0, n = safeJump) { return this.piece('jump',n,10,{branch}); }
  dash(branch = 0, n: number = MOVE.dashDistance) { return this.piece('dash',n,12,{branch}); }
  run(side: number,n = boardGap) { return this.piece('wall',n,9,{side}); }
  hook(rise = 6,n = grappleGap) { return this.piece('grapple',n,14,{rise}); }
  surf(n: number,fall: number,curve: number) {
    const rng = this.plan.rng.fork('bank:' + this.plan.sections.length);
    return this.piece('surf',n,bank.span*2+bank.throat,{rise:-fall,curve:curve*rng.range(0.94,1.06)});
  }
}

function addBranches(world: District) {
  for (const q of world.sections) {
    if (!q.branch) continue;
    const prev = world.sections[q.id-1], next = world.sections[q.id+1];
    const startId = prev.checkpoints.at(-1)!, endId = next.checkpoints[0];
    const side = q.branch, out = Math.max(prev.width,next.width)/2 + 3.5;
    const x = side*out, a = -5, b = q.length+5, w = 4, jump = 4.4;
    const near = (q.length-jump)/2, far = q.length-near;
    const pieces: number[] = [];
    for (const [s,width] of [[a,prev.width],[b,next.width]]) {
      const span = out + w/2 - width/2;
      pieces.push(world.block(q,'siding',side*(width/2+span/2),-0.4,s,span,0.8,w,
        'grate','metal',0x496370).id);
    }
    for (const [entry,end] of [[a+w/2,near],[far,b-w/2]]) {
      pieces.push(world.block(q,'siding',x,-0.4,(entry+end)/2,w,0.8,end-entry,
        'grate','metal',0x557381).id);
      world.light(q,x,2,(entry+end)/2,cyan,21,8);
    }
    const launch = at(q,x,0,near), touchdown = at(q,x,0,far);
    world.branches.push({ section:q.id, startId, endId, name: districts[q.district] + ' · relief line',
      launch, touchdown, pieces, length:2*out+b-a,
      waypoints:[world.checkpoints[startId].position, at(q,x,0,a),launch,touchdown,at(q,x,0,b),world.checkpoints[endId].position] });
  }
}

/** Independent local recovery planes make a fall cost about a second, not the entire
 * height of the city. Extend the low side on stacked landings so another floor never
 * intersects its neighbour's trigger. A final city-wide catch-all backs them up. */
function contain(world: District) {
  for (const q of world.sections) {
    const extent = q.width/2 + (q.branch ? 23 : 12);
    const y = Math.min(q.rise,0)-15;
    const range = rangeBox(q,-extent,y-95,-1.5,extent,y,q.length+1.5);
    const volume = { ...range, id:world.killVolumes.length };
    q.kill = volume; world.killVolumes.push(volume);
    for (const k of ['x','z'] as const) {
      world.boundsMin[k] = Math.min(world.boundsMin[k],range.min[k]-26);
      world.boundsMax[k] = Math.max(world.boundsMax[k],range.max[k]+26);
    }
    world.boundsMin.y = Math.min(world.boundsMin.y,range.max.y-15);
    world.boundsMax.y = Math.max(world.boundsMax.y,q.origin.y+62,q.end.y+62);
  }
  const lo = world.boundsMin, hi = world.boundsMax, dy = hi.y-lo.y, dx = hi.x-lo.x, dz = hi.z-lo.z;
  const cx = (hi.x+lo.x)/2, cy = (hi.y+lo.y)/2, cz = (hi.z+lo.z)/2;
  world.killVolumes.push({ id:world.killVolumes.length, min:V(lo.x-1,lo.y-1,lo.z-1),max:V(hi.x+1,lo.y+11,hi.z+1) });
  const q = world.sections[0];
  for (const sign of [-1,1]) {
    const a = sign > 0 ? hi : lo;
    for (const [p,size] of [
      [V(a.x+sign,cy,cz),V(2,dy+4,dz+4)],
      [V(cx,a.y+sign,cz),V(dx+4,2,dz+4)],
      [V(cx,cy,a.z+sign),V(dx+4,dy+4,2)],
    ]) world.add(q,'shell',p,size,'wall','energy',0,0);
  }
}

export function planRoute(seed: number): District {
  const world = new District(seed);
  const r = new Route(world);
  // A. Intro wall boards hang over the floodlight well. The express lane has a slower
  // outside fire escape before the first fight. The base of the start pier is 9 m aft.
  r.piece('pier',43,16).jump(1).plaza(37,21,2).run(-1,17).line(27,14).run(1,19).plaza(41,25,3);
  r.district = 1;
  r.crouch().hall(36,16).line(24,15).dash(-1,11).plaza(45,25,4).line(29,14);
  r.district = 2;
  r.surf(33,11.8,0).line(13,15).surf(36,13,-2.7).line(23,17).jump().plaza(40,23,4);
  r.district = 3;
  r.piece('station',44,21,{fight:4}).cat(27).hook(5).line(22,16).right(28);
  r.piece('station',40,20).dash(1).line(30,16).lift(29,8).plaza(39,24,5).right(30);
  r.district = 4;
  r.line(26,17).run(1).cat(27,11).run(-1).line(24,16).dash(-1,13).plaza(46,28,5);
  r.district = 5;
  r.hall(23).crouch(24).cat(25).hook(7).cat(24).hook(6).hall(26,14).plaza(39,22,5);
  r.district = 6;
  // The long sluice: four cambered chutes and three short, edge-flush resting gates.
  r.line(24,16).surf(38,14,3.0).line(10,16).surf(39,13.5,-3.45).line(10,16)
    .surf(38,13.4,3.7).line(10,16).surf(40,14,-3.4).cat(26,14).dash().plaza(45,27,6);
  r.district = 7;
  r.crouch().hall(32,14).lift(32,8).line(23,17).jump(1,7).plaza(46,26,5).left(30);
  r.hall(30,12).cat(26).run(-1,21).line(25,14).lift(30,8).line(24,14).left(28);
  r.district = 8;
  r.cat(26,11).hook(7).cat(24,13).hook(7).line(24,17).hook(6).plaza(47,34,6).line(22,15);
  r.district = 9;
  r.lift(34,9,13).line(28,18).jump(-1,7.5).plaza(46,30,6).run(1).line(23,15).dash(1,13).line(24,20);
  r.district = 10;
  r.hall(29,13).crouch(28).plaza(39,24,6).surf(37,13.5,-2.8).line(11,16).surf(38,12,3.2)
    .line(28,15).run(-1,22).cat(23,10).run(1,22).line(27,16).hook(6);
  r.district = 11;
  r.line(26,16).dash().line(27,14).lift(29,8).hall(31,13).piece('finish',52,44,{fight:8});
  addBranches(world);
  contain(world);
  if (world.length < epsilon) throw new Error('Cannot build an empty district');
  return world;
}
