/**
 * Acceptance-test driver, entirely outside the shipped application.
 *
 * Input  : an immutable course card exported from the actual city grammar,
 *          plus a snapshot of the ordinary game state (body, HUD, roster).
 * Output : keys to hold, mouse deltas in whole CSS pixels, and ticks until
 *          the next reading. No warp, camera command, state mutation, safety
 *          override, scripted actions, aim service or encounter selection.
 *
 * The native browser runner and the headless collision rehearsal share the
 * same policy; neither is part of the game. A rehearsal is NOT browser proof.
 */

import {DoorRegister} from './door_register.mjs';
export const sensitivity=.00219;
const abs=Math.abs;
const clip=(v,a,b)=>Math.max(a,Math.min(b,v));
const turn=v=>Math.atan2(Math.sin(v),Math.cos(v));
const rad=(v)=>Math.round(v/sensitivity);
const lateral=(q,p)=>(p.x-q.origin.x)*q.c-(p.z-q.origin.z)*q.s;
const along=(q,p)=>-(p.x-q.origin.x)*q.s-(p.z-q.origin.z)*q.c;
const transversal=(q,v)=>v.x*q.c-v.z*q.s;
const longitudinal=(q,v)=>-v.x*q.s-v.z*q.c;
const gaps=new Set(['jump','wall','dash','grapple']);
const notes=new Set(['jump','wall','dash','grapple','slide','surf','turn']);

/** Keep the course separate from the browser application so that even
 * measuring the route never requires calling a module's command registry. */
export function courseCard(plan) {
  const records=plan.sections.map(q=>({
    id:q.id,type:q.type,origin:q.origin,length:q.length,width:q.width,rise:q.rise,
    yaw:q.yaw,exitYaw:q.exitYaw,s:q.s,c:q.c,side:q.side,turn:q.turn,curve:q.curve,
    gates:q.checkpoints,encounter:q.encounter?.id??-1,
  }));
  return {seed:plan.seed,length:plan.length,sections:records,gates:plan.checkpoints.length,
    opponents:plan.enemySpawns.length,arenas:plan.encounters.length};
}

/** Even at 60 Hz two 320 px mouse-motion events can exceed the game's
 * single-step look guard. Restrict this driver to a single ordinary event
 * and remeasure each step on large turns. */
function gesture(p,yaw,pitch,ticks,keys,why) {
  const angle=turn(yaw-p.yaw);
  if (abs(angle)>.706) ticks=Math.min(3,ticks);
  return {
    dx:clip(-rad(angle),-308,308),
    dy:clip(-rad(pitch-p.pitch),-235,235),
    keys,why,ticks,
  };
}

export class CourseDriver {
  constructor(card,options={}) {
    this.card=card;
    this.doors=new DoorRegister();
    this.combat=options.combat??'all';
    // The no-capture test has an extra objective. Do not simply blitz
    // through each early arena before a ranged opponent gets a turn.
    // This changes the test player's input, not the game's difficulty.
    this.guardChallenge=options.guardChallenge===true;
    this.guardStart=-1;
    this.guardArena=-1;
    this.guarded=false;
    this.ticks=0;
    this.previous=-1;
    this.shown=-1;
    this.progress=-1;
    this.lastImprovement=0;
    this.latest=0;
    this.stuck=0;
    this.changes=0;
    this.releases=0;
    this.past=new Set();
    this.victories=new Set();
    this.visited=new Set();
    this.modes=new Set();
    this.clips=new Set();
    this.gates=new Set();
    this.crossings=[];
    this.retries=[];
    this.accidents=[];
    this.routeAttempts=new Map();
    this.arenaAttempts=new Map();
    this.lastLife=0;
    this.lastRaise=0;
    this.lastEncounter=-1;
    this.lastHits=0;
    this.lastStamp=0;
    this.lastDash=-1;
    this.turning=-1;
    this.held=new Set();
    this.target=-1;
    this.history=[];
    this.inputEvents=0;
    this.pointerEvents=0;
    this.presses={};
    this.buttons=new Set();
    this.lastJump=-20;
    this.lastGuard=-20;
  }

  update(m) {
    const p=m.player;
    this.doors.inspect(m);
    const {section}=m.ui.route;
    const q=this.card.sections[section];
    if (!q) throw new Error('HUD has no known section '+section);
    const a=along(q,p.position),x=lateral(q,p.position);
    const v=longitudinal(q,p.velocity),s=transversal(q,p.velocity);
    const motor=p.movement;
    this.modes.add(p.state);
    this.clips.add(p.motion.clip);
    this.gates.add(p.checkpoint);
    this.visited.add(q.id);
    if (m.enemies.lastCleared>=0) this.victories.add(m.enemies.lastCleared);
    const now=p.time;
    if (p.deaths!==this.lastLife) {
      this.lastLife=p.deaths;
      this.target=-1;
      this.routeAttempts.set(q.id,(this.routeAttempts.get(q.id)??0)+1);
      if (q.encounter>=0) this.arenaAttempts.set(q.encounter,(this.arenaAttempts.get(q.encounter)??0)+1);
      this.accidents.push({time:now,cause:p.life.cause,section:q.id,at:p.life.at,gate:p.checkpoint});
      this.lastImprovement=now;
    }
    if (p.respawns!==this.lastRaise) {
      this.lastRaise=p.respawns;
      this.lastImprovement=now;
      this.progress=-1;
      this.previous=-1;
      this.lastJump=-20;
      this.lastGuard=-20;
      this.lastDash=-1;
      this.turning=-1;
      this.stuck=0;
      this.guardStart=-1;
    }
    if (q.id!==this.previous) {
      this.previous=q.id;
      this.turning=-1;
      this.lastImprovement=this.latest=now;
      this.progress=a;
      this.stuck=0;
      if (!this.past.has(q.id)) {
        this.crossings.push({id:q.id,type:q.type,checkpoint:p.checkpoint,time:now,state:p.state,
          at:a,x,speed:p.speed,mode:p.motion.clip,jumps:motor.jumps,kicks:motor.kicks,
          wall:motor.wall.entries,surf:motor.surf.entries,hooks:motor.hook.count,
          dashes:motor.dash.count,slides:motor.slide.entries,falls:p.deaths});
        this.past.add(q.id);
      }
    }
    if (a>this.progress+.36||m.enemies.contacts!==this.lastHits) {
      this.lastHits=m.enemies.contacts;
      this.lastImprovement=now;
      this.progress=Math.max(a,this.progress);
    }
    this.stuck=now-this.lastImprovement;
    const action=this.choose(m,q,a,x,v,s);
    if (action.keys.includes('Space')&&!this.held.has('Space')) this.lastJump=now;
    if (action.keys.includes('Mouse2')&&!this.held.has('Mouse2')) this.lastGuard=now;
    if (action.keys.includes('Shift')&&!this.held.has('Shift')) this.lastDash=q.id;
    if (action.keys.includes('Backspace')&&!this.held.has('Backspace')) {
      this.retries.push({section:q.id,gate:p.checkpoint,reason:action.why,at:a,time:now});
    }
    for (const key of action.keys) {
      this.buttons.add(key);
      if (!this.held.has(key)) {
        this.presses[key]=(this.presses[key]??0)+1;
        this.inputEvents++;
      }
    }
    for (const key of this.held) if (!action.keys.includes(key)) this.inputEvents++;
    if (action.dx||action.dy) this.pointerEvents++;
    this.held=new Set(action.keys);
    this.history.push({time:now,q:q.id,a,x,v,s,y:motor.foot-q.origin.y,state:p.state,
      clip:p.motion.clip,keys:action.keys.join('+'),dx:action.dx,dy:action.dy,
      stamp:action.why,ticks:action.ticks,gate:p.checkpoint,life:p.life.cause});
    if (this.history.length>44) this.history.shift();
    this.ticks+=action.ticks;
    return action;
  }

  choose(m,q,a,x,v,s) {
    const p=m.player,motor=p.movement;
    const keys=[];
    const request=(name)=>{if (!keys.includes(name)) keys.push(name);};
    const issue=(ticks,why,angle=q.yaw,pitch=-.056)=>gesture(p,angle,pitch,ticks,keys,why);
    if (!p.alive) return issue(Math.max(1,Math.ceil(p.life.remaining*120)+1),'rebuild',p.yaw,p.pitch);
    if (m.enemies.finished) return issue(24,'result',p.yaw,p.pitch);
    const enemy=m.enemies;
    const id=q.encounter;
    const strategy=this.combat;
    const fight=id>=0&&(strategy==='all'||strategy==='last'&&q.type==='finish');
    if (fight&&!this.victories.has(id)&&a>.72) {
      const units=enemy.units.filter(u=>u.alive&&u.encounter===id);
      if (units.length) {
        const challenge=this.guardChallenge&&!this.guarded&&id<5&&
          (this.arenaAttempts.get(id)??0)<2;
        if (challenge&&p.guards>0&&p.returns>0&&p.motion.clip==='deflect') this.guarded=true;
        if (challenge&&!this.guarded&&a>1.12) {
          if (this.guardArena!==id||this.guardStart<0) {
            this.guardStart=p.time;
            this.guardArena=id;
          }
          const candidate=units.find(u=>u.role==='gunner');
          if (candidate&&p.time-this.guardStart<3.21) {
            // Stand on the receiving deck, stop pressing W, face the
            // visible sentry, let it take its turn, then right-click
            // through the game's ordinary fixed-step input path.
            return this.encounter(p,q,units,enemy.projectiles.live,candidate);
          }
        }
        return this.encounter(p,q,units,enemy.projectiles.live);
      }
    }
    this.target=-1;
    const next=this.card.sections[q.id+1];
    const distance=q.length-a;
    const currentGap=gaps.has(q.type);
    const obstacle=currentGap?q:next&&gaps.has(next.type)?next:null;
    const t=obstacle?along(obstacle,p.position):-Infinity;
    const gap=obstacle?.type;
    const front=obstacle?.yaw??q.yaw;
    const glide=(side=0)=>{
      request('w');
      if (side>.4) request('d');else if (side<-.4) request('a');
    };
    const jumping=()=>p.time-this.lastJump<.18;
    const attempt=this.routeAttempts.get(q.id)??0;
    if (q.type==='finish'&&!fight&&a>q.length*.84) return issue(12,'coast');
    if (q.type==='turn') {
      // Release W before changing direction: skate conserves the old
      // tangent. Braking here prevents sailing into the outer rail.
      const before=q.length*.5-a;
      if (this.turning!==q.id&&before>Math.max(.55,v*.139)&&q.turn*x<.52) {
        glide(clip(-x*1.7-s,-1,1));
        return issue(6,'corner entry');
      }
      // Latch the brake. Otherwise the falling speed moves the braking
      // threshold closer to the apex and W is pressed on alternate polls.
      this.turning=q.id;
      if (v>2.63||abs(turn(p.yaw-q.exitYaw))>.31) return issue(6,'corner brake',q.exitYaw);
      // The right vector in the outgoing frame is the *negative* of the
      // incoming forward vector on a right turn; vice versa on a left.
      const side=q.turn*before;
      const speed=-q.turn*v;
      glide(clip(-side*1.86-speed,-1,1));
      return issue(8,'corner exit',q.exitYaw);
    }
    if (motor.hook.active) {
      glide();request('e');
      return issue(10,'reel',front,.214);
    }
    if (p.state==='wallrun') {
      glide();
      // Half the boards use the running exit. The other half kick off
      // toward the centre of the receiving deck from the last few metres.
      const paired=this.card.sections[q.id+2]?.type==='wall';
      if (distance<4.3&&q.side<0&&!paired&&!jumping()) request('Space');
      return issue(6,'board',front,-.032);
    }
    if (p.state==='dash') {
      glide();return issue(8,'burst',front,.018);
    }
    if (q.type==='surf'||p.state==='surf') {
      const centre=q.curve*Math.sin(Math.PI*a/q.length)**2;
      const side=Math.sign(x-centre)||Math.sign(q.curve)||1;
      if (p.state==='surf') request(side>0?'d':'a');
      else glide();
      return issue(8,'bank',q.yaw,-.216);
    }
    if (gap==='grapple'&&t>-2.12&&t<2&&motor.hook.nearest>=0) {
      glide();request('e');
      return issue(6,'hook',front,.28);
    }
    if (obstacle&&t>-.7&&t<.65&&(motor.grounded||motor.coyote>.018)&&!jumping()) {
      if (gap!=='grapple') {
        glide(gap==='wall'?obstacle.side:0);request('Space');
        return issue(5,'jump '+gap,front,.017);
      }
    }
    if (p.state==='air') {
      if (gap==='wall'&&t<3.44&&p.time-this.lastJump<.37) {
        request(obstacle.side>0?'d':'a');
        return issue(4,'hold board',front,-.024);
      }
      if (gap==='dash'&&motor.dash.ready&&t>.89&&t<4.65&&!motor.dash.aim) {
        glide();request('Shift');
        return issue(5,'aim',front,.028);
      }
      if (motor.dash.aim) {
        glide();return issue(6,'release',front,.028);
      }
      // If a weak approach misses a lip, make a playable recovery with
      // the available single air charge rather than forcing a respawn.
      if (obstacle&&t>1.6&&motor.dash.ready&&p.velocity.y<-.5&&
        (gap==='jump'&&v<12.32||gap==='wall'&&motor.foot<q.origin.y+.23&&distance<12)) {
        glide();request('Shift');
        return issue(4,'air correction',front,.168);
      }
      glide();
      return issue(8,'ballistic',front,gap==='grapple'?.263:-.046);
    }
    if (p.speed>18.55&&distance>3.91) return issue(5,'bleed');
    if (q.type==='slide'&&a>q.length*.56-5.5&&a<q.length*.56+3.8) {
      glide();request('c');
      return issue(8,'slide');
    }
    if (this.stuck>1.72&&!q.turn&&p.speed<1.5&&!jumping()) {
      glide((attempt%2?1:-1)*(x>=0?1:-1));
      request('Space');
      return issue(10,'hop obstruction');
    }
    const near=next&&distance<22&&notes.has(next.type);
    let want=0;
    if (gap==='wall'&&t>-21) want=obstacle.side*(t>-1.73?1.695:1.161);
    else if (near&&next.type==='surf') want=2.64*(Math.sign(next.curve)||1);
    const err=want-x;
    const demand=clip(2.52*err,-6.4,6.4);
    const lateralError=demand-s;
    if (v<-.5||abs(turn(p.yaw-q.yaw))>.518||p.speed>11&&abs(s)>7.24) return issue(6,'align');
    const low=abs(lateralError)<.53;
    const precise=gap==='wall'&&t>-8;
    const ticks=precise||t>-3.82?4:!low||near?7:abs(x)>.46?9:17;
    glide(low?0:Math.sign(lateralError));
    const pitch=gap==='grapple'&&t>-13?.264:near&&next.type==='surf'?-.161:-.056;
    return issue(ticks,'glide',q.yaw,pitch);
  }

  encounter(p,q,units,pulses,watch) {
    // Read the same world-space rig roster exposed by the shipped module.
    // Preserve the chosen unit until it disappears or a closer one enters
    // the foremost arc. Do not direct the actor or edit its state.
    const keys=[];
    let choice=null,best=Infinity;
    // The HUD roster includes visible, in-flight tracer effects. A real
    // right-click here, unlike p.impulse or a debug command, is rejected
    // if the character is still committed to an earlier action.
    let soon=watch?.176:.231,alert=null;
    for (const item of pulses) {
      if (item.returned) continue;
      const [x,,z]=item.at,[vx,,vz]=item.step;
      const dx=x-p.position.x,dz=z-p.position.z;
      const xSpeed=vx-p.velocity.x,zSpeed=vz-p.velocity.z;
      const remaining=-(dx*xSpeed+dz*zSpeed)/Math.max(.001,xSpeed*xSpeed+zSpeed*zSpeed);
      if (remaining<.005||remaining>soon||Math.hypot(dx+xSpeed*remaining,dz+zSpeed*remaining)>1.764)
        continue;
      alert=item;
      soon=remaining;
    }
    if (alert) {
      const [vx,,vz]=alert.step;
      const heading=Math.atan2(vx,vz);
      if (p.time-this.lastGuard>.33&&!p.deflecting) keys.push('Mouse2');
      return gesture(p,heading,-.065,watch?2:4,keys,'guard '+alert.source);
    }
    if (watch) {
      const [x,y,z]=watch.position;
      const dx=x-p.eye.x,dz=z-p.eye.z;
      const pitch=Math.atan2(y+watch.height*.68-p.eye.y,Math.hypot(dx,dz));
      return gesture(p,Math.atan2(-dx,-dz),pitch,3,keys,'watch '+watch.id);
    }
    const attempt=this.arenaAttempts.get(q.encounter)??0;
    for (const u of units) {
      const [x,y,z]=u.position;
      const dx=x-p.eye.x,dz=z-p.eye.z;
      const range=Math.hypot(dx,dz);
      const yaw=Math.atan2(-dx,-dz);
      const diff=abs(turn(yaw-p.yaw));
      const telegraph=u.mode==='windup';
      const charged=u.role==='gunner'||u.role==='sniper';
      const priority=charged?(attempt%3===1?4.3:attempt%3===2?2.8:1.27):0;
      const penalty=diff*.984+(u.id===this.target?-1.39:0)-(telegraph?1.69:0)-priority;
      if (range+penalty<best) {
        best=range+penalty;
        choice={u,dx,dz,range,diff,yaw,dy:y+u.height*.715-p.eye.y};
      }
    }
    const {u,dx,dz,dy,yaw,range,diff}=choice;
    this.target=u.id;
    const pitch=clip(Math.atan2(dy,Math.max(range,1.29)),-.27,.236);
    const forward=-(p.velocity.x*Math.sin(yaw)+p.velocity.z*Math.cos(yaw));
    const side=p.velocity.x*Math.cos(yaw)-p.velocity.z*Math.sin(yaw);
    const strike=diff<.785&&range<8.02;
    if (strike) keys.push('Mouse0');
    if (diff<.713&&range>Math.max(3.92,forward*.177+2.513)) {
      keys.push('w');
      if (u.locked&&u.mode==='windup'&&range>5.2&&attempt) keys.push(attempt%2?'a':'d');
      else if (abs(side)>2.75&&range>5.3) keys.push(side>0?'a':'d');
    }
    if (range<1.16&&diff<.44) keys.push('s');
    return gesture(p,yaw,pitch,range<3.5?6:range<9?8:11,keys,'unit '+u.id+' / '+u.mode);
  }

  report() {
    return {
      interlocks:this.doors.state(),
      keys:this.presses,events:this.inputEvents,pointer:this.pointerEvents,
      modes:[...this.modes],clips:[...this.clips],visited:[...this.visited],
      gates:[...this.gates],victories:[...this.victories],crossings:this.crossings,
      accidents:this.accidents,retries:this.retries,tail:this.history,
    };
  }
}
