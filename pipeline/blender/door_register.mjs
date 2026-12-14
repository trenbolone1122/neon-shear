/** Observe the swept centre of the real player through every shutter.
 * This code reads state only. It neither resets a gate nor governs the
 * driver's decisions. The route can deliberately pass while a shutter
 * is still rising, provided headroom is physically sufficient. */
const round=v=>Math.round(v*10000)/10000;
export function gatePlane(g,position) {
  const x=position.x-g.centre.x,z=position.z-g.centre.z;
  const forward=g.forward;
  return {along:x*forward.x+z*forward.z,side:-x*forward.z+z*forward.x};
}
export class DoorRegister {
  constructor() {
    this.rows=[];
    this.errors=[];
    this.hudComparisons=0;
    this.phases=[];
    this.elapsed=0;
  }
  inspect(m) {
    if (!m.world?.gates) return;
    const {ui,player:p,enemies:e}=m;
    const combat=ui.combat;
    const elapsed=this.elapsed=p.time;
    if (combat&&p.alive&&e.encounter>=0&&combat.arena===e.encounter) {
      this.hudComparisons++;
      if (combat.left!==e.remaining) {
        this.mismatch('remaining',combat.arena,elapsed,[combat.left,e.remaining]);
      }
    }
    for (const g of m.world.gates) {
      const id=g.encounter;
      const record=this.rows[id]??(this.rows[id]={id,section:g.section,locked:false,
        heard:false,open:false,headroom:0,samples:0,liftSamples:0,opening:false,span:null,
        clearance:null,prior:null,crossed:null,started:null,finished:null});
      const plane=gatePlane(g,p.position);
      const foot=p.movement.foot;
      const height=p.position.y*2-foot;
      const room=g.closedBounds.min.y+g.lift-height;
      const nearby=ui.route.section===g.section||
        Math.abs(plane.side)<5&&Math.abs(plane.along)<8&&Math.abs(p.position.y-g.centre.y)<8;
      const sample={seconds:round(elapsed),tick:m.step??Math.round(elapsed*120),
        along:round(plane.along),side:round(plane.side),phase:g.state,lift:round(g.lift),
        foot:round(foot),head:round(height),room:round(room),collider:g.colliderEnabled,
        label:combat?.label,remaining:e.remaining,eliminated:ui.killed};
      if (nearby||g.state!=='locked') {
        if (g.state==='locked'&&nearby&&e.encounter===id) {
          if (!record.locked) this.phases.push({id,...sample});
          record.locked=true;
          if (combat?.gate===id&&combat.phase==='locked') record.heard=true;
          if (!g.colliderEnabled||g.lift!==0) this.mismatch('open collider before clear',id,elapsed,sample);
        }
        if (g.state==='opening') {
          if (!record.opening) {
            record.started=sample;
            this.phases.push({id,...sample});
          }
          record.opening=true;
          if (g.lift>0&&g.lift<g.stroke) record.liftSamples++;
          if (!g.colliderEnabled||g.lift+1e-4<(record.prior?.lift??0))
            this.mismatch('lift discontinuity',id,elapsed,sample);
        }
        if (g.state==='open') {
          if (!record.open) {
            record.finished=sample;
            record.span=round(elapsed-(record.started?.seconds??elapsed));
            this.phases.push({id,...sample});
          }
          record.open=true;
          if (g.colliderEnabled||Math.abs(g.lift-g.stroke)>1e-5)
            this.mismatch('collider parked',id,elapsed,sample);
        }
      }
      if (nearby) {
        record.samples++;
        if (record.prior?.along<0&&plane.along>=0&&!record.crossed) {
          record.crossed=sample;
          record.before=record.prior;
          record.headroom=round(room);
          record.clearance=round(3.5-Math.abs(plane.side)-.35);
          if (!record.opening||!record.locked||g.state==='locked'||record.clearance<-.003||
              e.cleared<=id||g.colliderEnabled&&room<-.003)
            this.mismatch('blocked crossing',id,elapsed,sample);
        }
        record.prior=sample;
      }
    }
  }
  mismatch(kind,arena,elapsed,details) {
    if (this.errors.length<32) this.errors.push({kind,arena,elapsed:round(elapsed),details});
  }
  state() {
    const rows=this.rows;
    return {observations:this.hudComparisons,locked:rows.filter(r=>r.locked).length,
      notified:rows.filter(r=>r.heard).length,lifted:rows.filter(r=>r.liftSamples>0).length,
      parked:rows.filter(r=>r.open).length,crossed:rows.filter(r=>r.crossed).length,
      errors:this.errors,rows,phases:this.phases};
  }
}
