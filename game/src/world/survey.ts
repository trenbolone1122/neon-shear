/** Acceptance sweeps hit the actual broad-phase, not a render mesh. This is deliberately
 * separate from the per-boot topology validator: no synthetic actors are ever simulated in
 * the player's world. Can be run on a live layout via world.survey. */
import { MOVE, type Vec3 } from '../shared/contracts';
import { V, at, bank, isGap, solidMask, surfPoint } from './blueprint';
import { CityPhysics, movementMask } from './collision';
import { grappleSight } from './validate';

const DOWN=V(0,-1,0), rotation={x:0,y:0,z:0,w:1};
export function survey(city: CityPhysics) {
  const {rapier:R,physicsWorld:world,plan} = city;
  const capsule = new R.Capsule(MOVE.capsuleHeight/2-MOVE.capsuleRadius,MOVE.capsuleRadius);
  const low = new R.Capsule(MOVE.crouchHeight/2-MOVE.capsuleRadius,MOVE.capsuleRadius);
  const result = {
    valid:true, rays:0, throughCasts:0, routeCasts:0, lipChecks:0, wallChecks:0, gateChecks:0, apertureChecks:0,
    containmentChecks:0,grappleChecks:0,exitChecks:0,misses:0,faults:[] as string[],
  };
  function require(ok: boolean, label: string,p: Vec3) {
    if (!ok) {
      result.valid=false; result.misses++;
      if (result.faults.length<16) result.faults.push(label+' @ '+[p.x,p.y,p.z].map(n=>n.toFixed(3)).join(', '));
    }
  }
  const speed=MOVE.surfCap, tick=1/60;
  const sight=grappleSight(plan,city);
  result.rays+=sight.rays;
  result.grappleChecks=sight.rays;
  for (const issue of sight.issues) require(false,issue,plan.sections[0].origin);
  const downVelocity=V(0,-speed,0);
  const probe=(p: Vec3,label: string, bankSide = false, normalLimit = 0.7, cast = true,
    parked?:typeof city.colliders[number]) => {
    const origin=V(p.x,p.y+0.16,p.z);
    const r=city.raycast(origin,DOWN,0.35,solidMask,parked);
    result.rays++;
    require(r.hit && Math.abs(r.point.y-p.y)<0.006 && r.normal.y>=normalLimit &&
      (bankSide ? r.surface?.kind==='surfRamp' : (r.surface?.kind==='floor' || r.surface?.kind==='grate')),label,p);
    if (!cast) return;
    // A 1 m step ending well below the surface. It must not tunnel through a 74 cm shell.
    // Under a shutter the standing shape would start inside the obstacle. Exercise the
    // slide shape instead, including its available 26 cm of headroom.
    const crouch=label.includes(' · slide ');
    origin.y=p.y+(crouch ? MOVE.crouchHeight/2+0.15 : MOVE.capsuleHeight/2+0.65);
    const hit=world.castShape(origin,rotation,downVelocity,crouch?low:capsule,0,tick,true,undefined,movementMask,parked);
    result.throughCasts++;
    require(hit!==null && hit.time_of_impact<=tick && hit.normal1.y>0.24,label+' · capsule',p);
  };
  for (const q of plan.sections) {
    const l=q.length, label=q.name;
    const gate=q.encounter?plan.locks[q.encounter.id]:undefined;
    const leaf=gate?.leaf?city.colliders[gate.leaf-1]:undefined;
    if(gate&&leaf) {
      // First check live behaviour in the actual sealed or raised state.
      // The subsequent survey of the continuous, post-clear route excludes
      // this one leaf only. No Rapier state is changed during an inspection.
      const p=at(q,0,MOVE.crouchHeight/2+.026,gate.station-1.4);
      const f=gate.forward,v=V(60*f.x,0,60*f.z);
      const hit=world.castShape(p,rotation,v,low,0,.048,true,undefined,movementMask);
      if(gate.state==='locked') require(hit?.collider===leaf,label+' unlocked exit',p);
      if(gate.state==='open') require(!hit,label+' parked gate obstructing door',p);
      result.exitChecks++;
    }
    if (q.type==='surf') {
      for (let i=1;i<bank.cuts*3;i++) {
        const t=i/(bank.cuts*3);
        // Evaluate the exact facet, not the un-tessellated centre curve.
        const j=Math.floor(t*bank.cuts),u=t*bank.cuts-j;
        for (const x of [-6.93,-4,-1.6,-0.69,0,0.69,1.6,4,6.93]) {
          const a=surfPoint(q,x,j/bank.cuts), b=surfPoint(q,x,(j+1)/bank.cuts);
          const p=V(a.x+(b.x-a.x)*u,a.y+(b.y-a.y)*u,a.z+(b.z-a.z)*u);
          probe(p,label,x!==0, x===0?0.7:Math.cos(62*Math.PI/180), i%3===0);
        }
      }
      for (const sign of [-1,1]) {
        probe(at(q,0,q.rise,l+sign*0.008),label+' catch lip');
        result.lipChecks++;
      }
    } else if (q.type==='wall') {
      for (let s=0;s<=l;s+=0.33) {
        const origin=at(q,q.side*0.95,1.3,s);
        const delta=V(q.c*q.side*speed,0,-q.s*q.side*speed);
        const hit=world.castShape(origin,rotation,delta,capsule,0,tick,true,undefined,movementMask);
        require(!!hit && !!city.surfaceOf(hit.collider.handle)?.wallRunnable,label+' board',origin);
        result.wallChecks++;
      }
    } else if (!isGap(q.type)) {
      const incline=q.rise/l, stepY=q.type==='riser'?0.18:0.052, limit=q.turn?l/2:l;
      for (let i=0;i<Math.ceil(l*2);i++) {
        const s=0.25+i*0.5;
        const turn=!!q.turn && s>limit;
        const p=turn?at(q,(s-limit)*q.turn,0,limit):at(q,0,s*incline,s);
        for (const off of [-0.85,0,0.85]) {
          const sample=turn?at(q,(s-limit)*q.turn,0,limit+off):at(q,off,s*incline,s);
          probe(sample,label,false,0.7,off===0 && i%2===0,leaf);
        }
        if (s>l-1.15 || (q.turn && Math.abs(s-limit)<1.1)) continue;
        const slide=q.type==='slide';
        const origin = V(p.x,p.y+(slide?MOVE.crouchHeight:MOVE.capsuleHeight)/2+stepY,p.z);
        const vel=turn ? V(q.turn*q.c*speed,0,-q.turn*q.s*speed) : V(-q.s*speed,incline*speed,-q.c*speed);
        const contact=world.castShape(origin,rotation,vel,slide?low:capsule,0,tick,false,undefined,movementMask,leaf);
        require(!contact,label+' centreline blocked',p);
        result.routeCasts++;
      }
      if (q.type==='slide') {
        const start=at(q,0,MOVE.capsuleHeight/2+0.035,q.length*0.56-2.0);
        const hit=world.castShape(start,rotation,V(-q.s*speed,0,-q.c*speed),capsule,0,tick,true,undefined,movementMask);
        require(!!hit,label+' standing capsule penetrates gate',start);
        result.gateChecks++;
      }
      if (!q.turn) {
        for (const s of [0.008,l-0.008]) {
          probe(at(q,0,s*incline,s),label+' lip');
          result.lipChecks++;
        }
      }
    }
    if (isGap(q.type)) {
      const p=at(q,0,0,l/2);
      const hit=city.raycast(p,DOWN,3,solidMask);
      result.rays++; result.apertureChecks++;
      require(!hit.hit,label+' filled gap',p);
    }
  }
  for (const b of plan.branches) {
    for (let i=1;i<b.waypoints.length;i++) {
      if (i===3) continue;
      const a=b.waypoints[i-1], c=b.waypoints[i];
      for (let k=1;k<24;k++) probe(V(a.x+(c.x-a.x)*k/24,a.y,a.z+(c.z-a.z)*k/24),b.name);
    }
  }
  for (const cp of plan.checkpoints) probe(cp.position,'checkpoint '+cp.id);
  for (const e of plan.enemySpawns) probe(e.position,'enemy '+e.id);
  for (const side of plan.solids) {
    if (side.feature!=='shell') continue;
    const n=V();
    const axis=side.size.x===2?'x':side.size.z===2?'z':'y';
    n[axis]=Math.sign(side.origin[axis]-(plan.boundsMin[axis]+plan.boundsMax[axis])/2);
    for (let k=1;k<20;k++) {
      const p=V();
      for (const coord of ['x','y','z'] as const) p[coord]=coord===axis ? side.origin[coord]-n[coord]*1.8 :
        plan.boundsMin[coord]+(plan.boundsMax[coord]-plan.boundsMin[coord])*k/20;
      const hit=city.raycast(p,n,0.9,solidMask);
      require(hit.hit,'open perimeter',p);
      result.containmentChecks++; result.rays++;
    }
  }
  return result;
}
