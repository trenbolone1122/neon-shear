import { openEdges, signedVolume, type GeoArrays } from 'kiln-engine/kit';
import { MOVE, type Vec3,type WorldApi } from '../shared/contracts';
import { District,V,at,bank,bankGrade,distance,isGap,rad,solidMask,surfPoint,type Section,type Solid } from './blueprint';
import { Concourse } from './nav';

export interface Inspection {
  valid: boolean; issues: string[]; mainMetres: number; sideMetres: number; maxSpacing: number;
  gaps: number; wallGaps: number; dashGaps: number; grappleGaps: number; jumpGaps: number;
  sideGaps: number; slideGates: number; banks: number; minBankAngle: number; maxBankAngle: number;
  maxNodeDistance: number; closedSlabs: number; clearStations: number; spawnFootprints: number;
  patrolPoints: number; killChecks: number; shellSides: number; groundProbes: number;
}
const nearest = (n: number) => Math.round(n*100)/100;
const flight = (rise: number) => (MOVE.jumpSpeed + Math.sqrt(Math.max(0,MOVE.jumpSpeed**2-2*MOVE.gravity*rise)))/MOVE.gravity;

/** Mirrors the player's ray length and collision mask. This must run
 * against the registered world, not just the ideal route: a future sign,
 * pipe or ceiling can mask a perfectly legal target. */
export function grappleSight(plan:District,query:Pick<WorldApi,'raycast'>) {
  const issues:string[]=[];
  let rays=0,nodes=0;
  const direction=V();
  for (const q of plan.sections) {
    if (q.type!=='grapple'||!q.node) continue;
    nodes++;
    const n=q.node;
    for (const station of [-4.031,-2.14,-1.36,-.137]) for (const x of [-1.27,0,1.27]) {
      const from=at(q,x,MOVE.eyeHeight+.003,station);
      const dist=distance(n.position,from);
      direction.x=(n.position.x-from.x)/dist;
      direction.y=(n.position.y-from.y)/dist;
      direction.z=(n.position.z-from.z)/dist;
      const hit=query.raycast(from,direction,dist-.12,solidMask);
      rays++;
      if (hit.hit || dist>Math.min(n.range,MOVE.grappleRange)) {
        const cause=hit.hit?'solid '+hit.surface?.ownerId+' at '+nearest(hit.distance)+' m':'outside range';
        issues.push('Grapple '+n.id+' / section '+q.id+' from '+x+', '+station+': '+cause);
      }
    }
  }
  if (nodes!==plan.grappleNodes.length) issues.push('Orphan grapple node');
  return {rays,nodes,issues};
}

/** Check the produced dimensions, not merely the recipes. A bad content build throws
 * before the world becomes playable. Tests also damage individual pieces on purpose. */
export function inspect(plan: District, nav = new Concourse(plan)): Inspection {
  const report: Inspection = {
    valid:true, issues:[], mainMetres:nearest(plan.length-9), sideMetres:0, maxSpacing:0, gaps:0, wallGaps:0,
    dashGaps:0, grappleGaps:0, jumpGaps:0, sideGaps:0, slideGates:0, banks:0, minBankAngle:90, maxBankAngle:0,
    maxNodeDistance:0, closedSlabs:0, clearStations:0, spawnFootprints:0, patrolPoints:0, killChecks:0, shellSides:0, groundProbes:0,
  };
  const check = (condition: boolean, where: string, message: string) => {
    if (!condition) {
      report.valid = false;
      if (report.issues.length < 36) report.issues.push(where+': '+message);
    }
  };
  const spacing = (length: number,label: string) => {
    report.maxSpacing = Math.max(report.maxSpacing, nearest(length));
    check(length>=0 && length<=60,label,'checkpoint interval '+nearest(length)+' m');
  };
  const grounded = (p: Vec3, name: string, radius = MOVE.capsuleRadius as number, height = MOVE.capsuleHeight as number,parkedLeaf=0) => {
    const y = nav.grounded(p.x,p.y,p.z,radius,height,parkedLeaf);
    check(y!==null && Math.abs(y-p.y)<0.012,name,'blocked or unsupported at '+[p.x,p.y,p.z].map(nearest));
    report.groundProbes++;
  };
  const killed = (p: Vec3,q: Section) => {
    const box = q.kill;
    check(!!box && plan.killVolumes.includes(box) && p.x>=box.min.x && p.x<=box.max.x && p.z>=box.min.z &&
      p.z<=box.max.z && box.max.y<=p.y-2 && box.max.y-box.min.y>=MOVE.surfCap/60,q.name,'missing local fall recovery');
    report.killChecks++;
  };
  const jump = (length: number,rise: number,name: string) => {
    const budget = Math.min(9,flight(rise)*MOVE.skateMax - 2*MOVE.capsuleRadius);
    check(length>0 && rise<=1 && length<=budget,name,'jump outside ballistic envelope: '+nearest(length)+' / '+nearest(budget));
    report.gaps++; report.jumpGaps++;
  };
  const verifyShell = (o: Solid,q: Section) => {
    const g=o.geometry;
    if (!g) { check(false,q.name,'slab mesh is missing'); return; }
    const {positions:p,indices:t} = g;
    const arrays: GeoArrays = {positions:p,indices:t,vertexCount:p.length/3,triangleCount:t.length/3,
      normals:new Float32Array(0),colors:null,uvs:new Float32Array(0)};
    check(openEdges(arrays)===0 && signedVolume(arrays)>0.01,q.name,'open or inverted collision shell #'+o.id);
    report.closedSlabs++;
    for (let i=0;i<g.topCount*3;i+=3) {
      const a=t[i]*3,b=t[i+1]*3,c=t[i+2]*3;
      const ux=p[b]-p[a],uy=p[b+1]-p[a+1],uz=p[b+2]-p[a+2];
      const vx=p[c]-p[a],vy=p[c+1]-p[a+1],vz=p[c+2]-p[a+2];
      const nx=uy*vz-uz*vy,ny=uz*vx-ux*vz,nz=ux*vy-uy*vx;
      const norm=ny/Math.hypot(nx,ny,nz);
      if (o.feature === 'bank') {
        const angle=Math.acos(norm)/rad;
        report.minBankAngle=Math.min(report.minBankAngle,nearest(angle));
        report.maxBankAngle=Math.max(report.maxBankAngle,nearest(angle));
        check(angle>=50 && angle<=62 && norm<MOVE.walkableNormalY,q.name,'bad surf normal at '+i/3);
      } else check(norm>=MOVE.walkableNormalY,q.name,'non-walkable drain or incline');
    }
  };
  let station=0;
  for (const [i,cp] of plan.checkpoints.entries()) {
    const label='Checkpoint '+cp.id;
    check(cp.id===i && cp.order===i,label,'unstable order');
    if (i) spacing(cp.distance-station,label);
    station=cp.distance;
    grounded(cp.position,label);
    report.clearStations++;
  }
  spacing(plan.length-station,'finish');
  for (const q of plan.sections) {
    const l=q.length, h=q.width/2, next=plan.sections[q.id+1], label=q.name;
    if (next) check(distance(q.end,next.origin)<0.0001,label,'seam at next section');
    for (let i=0;i<=4;i++) {
      const t=i/4;
      const pos = q.type==='surf' ? surfPoint(q,0,t) : at(q,0,t*q.rise,l*t);
      killed(pos,q);
      for (const k of [-1,1]) killed(at(q,k*h,t*q.rise,l*t),q);
    }
    if (isGap(q.type)) {
      // The landing and launch must provide a real footprint on either side.
      const approach = q.type==='wall' ? q.side*1.444 : 0;
      grounded(at(q,approach,0,-0.75),label+' launch');
      grounded(at(q,approach,q.rise,l+0.75),label+' landing');
      if (q.type==='jump') jump(l,q.rise,label);
      if (q.type==='dash') {
        const bound = MOVE.dashDistance + MOVE.skateMax*(flight(q.rise)-MOVE.dashTime);
        check(l>0 && l<=Math.min(16,bound-2*MOVE.capsuleRadius),label,'dash over budget');
        report.dashGaps++; report.gaps++;
      }
      if (q.type==='wall') {
        const board=q.solids.find(o=>o.surface.wallRunnable);
        const dt=l/MOVE.skateMax;
        const y=MOVE.jumpSpeed*dt-0.5*MOVE.gravity*MOVE.wallRunGravityScale*dt*dt;
        check(!!board && board.size.z<=26 && board.size.z>=l && board.size.y>=MOVE.wallRunMinFaceHeight &&
          board.size.x>=0.7 && l<=30 && dt<=MOVE.wallRunMaxTime && MOVE.skateMax>MOVE.wallMinSpeed && y>=q.rise &&
          board.origin.y+board.size.y/2>=q.origin.y+Math.min(y,5)+MOVE.capsuleHeight,label,'wall-run time, coverage or height');
        report.wallGaps++; report.gaps++;
      }
      if (q.type==='grapple') {
        const node=q.node;
        const dist=node ? distance(q.origin,node.position) : Infinity;
        check(!!node && plan.grappleNodes.includes(node) && node.position.y>q.origin.y &&
          dist<=Math.min(MOVE.grappleRange,node.range) && distance(q.end,node.position)<12,label,'node out of range');
        report.maxNodeDistance=Math.max(report.maxNodeDistance,nearest(dist));
        report.grappleGaps++; report.gaps++;
      }
    } else if (q.type==='surf') {
      const sides=q.solids.filter(o=>o.feature==='bank');
      const drain=q.solids.find(o=>o.feature==='trough');
      check(sides.length===2 && sides[0].variant===-1 && sides[1].variant===1 && !!drain &&
        l>=24 && bankGrade*bank.span>=9 && bank.throat>=MOVE.capsuleRadius*2,label,'incomplete bank pair');
      if (drain) verifyShell(drain,q);
      for (const bankSide of sides) {
        verifyShell(bankSide,q); report.banks++;
        const left = bankSide.variant===-1, mesh=bankSide.geometry, mid=drain?.geometry;
        if (!mesh || !mid) continue;
        for (let i=0;i<=bank.cuts;i++) {
          const a=i*12+(left?3:0),b=i*12+(left?0:3);
          for (let j=0;j<3;j++) check(mesh.positions[a+j]===mid.positions[b+j],label,'open drain seam at cut '+i);
        }
      }
      check(distance(surfPoint(q,0,1),q.end)<0.0001,label,'raised surf exit');
      grounded(at(q,0,0,-1),label+' launch');
      grounded(at(q,0,q.rise,l+1),label+' landing');
    } else {
      const floor = q.solids.find(o=>o.feature==='surface' || o.feature==='riser');
      check(!!floor && floor.size.x>=q.width && floor.size.z>=q.length && floor.size.y>=1,label,'missing or incomplete floor');
      if (q.type==='riser' && floor) verifyShell(floor,q);
      if (q.type==='slide') {
        const gate=q.solids.find(o=>o.feature==='gate');
        const height = gate ? gate.origin.y-gate.size.y/2-q.origin.y : 0;
        check(height>MOVE.crouchHeight+0.08 && height<MOVE.capsuleHeight-0.1,label,'bad slide aperture');
        report.slideGates++;
      }
      const gate=q.encounter?plan.locks[q.encounter.id]:undefined;
      if(gate?.leaf) {
        const p=gate.centre;
        check(!nav.clear(p.x,q.origin.y,p.z,MOVE.capsuleRadius,MOVE.crouchHeight),label,'unsealed exit');
        check(plan.solids[gate.leaf-1].movingLeaf===true&&gate.wards.length===4,label,'missing gate hardware');
      }
      for (let s=0.5;s<=l-0.45;s+=0.5) {
        const p = q.turn && s>l/2 ? at(q,q.turn*(s-l/2),0,l/2) : at(q,0,q.rise*s/l,s);
        // Check the full path with ONLY the sliding leaf parked. The
        // frame, cables, risers and all other props must still clear it.
        grounded(p,label,MOVE.capsuleRadius,q.type==='slide'?MOVE.crouchHeight:MOVE.capsuleHeight,gate?.leaf);
      }
    }
  }
  for (const b of plan.branches) {
    let length=0;
    const q=plan.sections[b.section];
    for (let k=1;k<b.waypoints.length;k++) {
      const a=b.waypoints[k-1],z=b.waypoints[k];
      const segment=distance(a,z); length+=segment;
      if (k===3) {
        jump(distance(b.launch,b.touchdown),b.touchdown.y-b.launch.y,b.name);
        report.sideGaps++;
      } else {
        for (let m=0.65;m<segment-0.5;m+=0.42) {
          const t=m/segment;
          const p={x:a.x+(z.x-a.x)*t,y:a.y+(z.y-a.y)*t,z:a.z+(z.z-a.z)*t};
          grounded(p,b.name);
        }
      }
    }
    for (const p of [b.launch,b.touchdown]) killed(p,q);
    check(Math.abs(length-b.length)<0.005,b.name,'unaccounted detour');
    spacing(length,b.name);
    report.sideMetres+=length;
  }
  for (const spawn of plan.enemySpawns) {
    const radius=spawn.size==='big'?0.75:0.48;
    grounded(spawn.position,'Spawn '+spawn.id,radius,2.65);
    report.spawnFootprints++;
    for (const p of spawn.patrol) {
      grounded(p,'Patrol '+spawn.id,radius,2.65);
      report.patrolPoints++;
    }
    for(const tag of ['cover','peek','perch'] as const) {
      const p=spawn[tag];
      if(p) grounded(p,tag+' '+spawn.id,radius,2.65);
    }
  }
  for (let i=0;i<plan.solids.length;i++) {
    const o=plan.solids[i];
    check(o.id===i+1 && Math.min(o.size.x,o.size.y,o.size.z)>0,'Solid '+i,'unstable id or empty shape');
    if (o.feature==='shell') report.shellSides++;
  }
  check(report.shellSides===6,'Containment','missing safety shell face');
  report.sideMetres=nearest(report.sideMetres);
  return report;
}

export function certify(plan: District, nav: Concourse) {
  const result=inspect(plan,nav);
  if (!result.valid) throw new Error('District rejected: '+result.issues.join('; '));
  return result;
}
