/** Reconcile production observations with the input rehearsal.
 *
 * A shot list says what was meant to happen. The browser observer sees
 * the completed simulation step, including the counts actually admitted
 * by the effects pool and game mixer. This reconciliation intentionally
 * does not infer a successful sound or visual from an enemy bus event.
 * Opponent identities are compared where the runtime discloses them;
 * do not claim that every swing in a simultaneous hit was identified.
 */
const table=list=>new Map(list??[]);
const count=(rows,name)=>table(rows).get(name)??0;
const round=x=>Math.round(x*10000)/10000;
const status=(pass,failures,note)=>{if(!pass)failures.push(note);};
const contract=(name,kind,state)=>{
  switch(name) {
    case 'enemy:fire':
      return {cue:kind==='laser'?'flux':kind==='rocket'?'flare':'blink',
        effects:['muzzleFlash','bulletTracer']};
    case 'enemy:nearMiss':
      // A near miss is a pan in the listener's frame. It does not
      // create a second tracer, surface crater or false hit marker.
      return {cue:'warning/pass',effects:[]};
    case 'enemy:impact':
      return {cue:'surface/contact',effects:[],material:true};
    case 'enemy:strike':
      return {cue:'actor/release',effects:[kind==='slam'?'groundSlam':'slashArc'],
        pads:kind==='slam'};
    case 'player:deflect':
      return {cue:'return',effects:['deflectRing']};
    case 'enemy:cut':
      return {cue:'seam',effects:['bladeSparks']};
    case 'enemy:killed':
      return {cue:'core',effects:['cutFlash','cutSeam','glitchKill']};
    case 'encounter:clear':
      return {cue:'clear',effects:[]};
    case 'world:gate':
      return state==='opening'?{cue:'exit/raise',effects:['electricArc','checkpointPulse']}:
        {cue:'exit/stop',effects:[]};
    default:throw new Error('Missing review contract for '+name);
  }
};
function sample(row,events,shot,issues) {
  // Require multiplicity, not just presence. The same event name and
  // target can appear twice on a single simulation edge during a sweep.
  const needs={signals:new Map(),sounds:new Map(),effects:new Map()};
  const add=(m,n)=>m.set(n,(m.get(n)??0)+1);
  const flags={material:false,pads:false};
  const mark=events[0].tick;
  const id=shot.tag+' / '+mark;
  const info={tick:mark,frame:(shot.start+mark-shot.head+1>>1)-1,
    signals:[],sounds:[],effects:[]};
  for (const q of events) {
    const demand=contract(q.name,q.kind,q.state);
    add(needs.signals,q.name);
    add(needs.sounds,demand.cue);
    for (const effect of demand.effects) add(needs.effects,effect);
    flags.material||=!!demand.material;
    flags.pads||=!!demand.pads;
  }
  if (!row) {
    issues.push(id+' no event journal row');
    return info;
  }
  status(row.at===mark&&row.mark===shot.start+mark-shot.head,issues,id+' cue time');
  for (const [group,key] of [['signals','events'],['sounds','cues'],['effects','fx']]) {
    for (const [n,amount] of needs[group]) {
      const actual=count(row[key],n);
      info[group].push({name:n,wanted:amount,seen:actual});
      status(group==='signals'?actual===amount:actual>=amount,issues,
        id+' '+n+' ('+group+'): expected '+amount+', saw '+actual);
    }
  }
  if (flags.material) {
    const surface=table(row.surface);
    info.surfaces=Object.fromEntries(surface);
    info.fragments=row.discharge?.fragments??0;
    status([...surface.values()].reduce((n,q)=>n+q,0)>=needs.signals.get('enemy:impact'),
      issues,id+' no registered material response');
  }
  if (flags.pads) {
    const pairs=row.discharge?.pads??[];
    const feet=pairs.find(a=>a.right?.length===3&&a.left?.length===3&&
      [...a.right,...a.left].every(Number.isFinite)&&a.seconds<.017);
    if (feet) {
      const gap=Math.hypot(...feet.right.map((n,i)=>n-feet.left[i]));
      info.contact={slot:feet.slot,seconds:round(feet.seconds),gap:round(gap),
        right:feet.right.map(round),left:feet.left.map(round)};
      status(gap>.045&&gap<5,issues,id+' invalid paired contact spacing');
    } else issues.push(id+' no simultaneous grounded contact pair');
  }
  const cut=events.filter(q=>q.name==='enemy:cut');
  if (cut.length===1) {
    const expected=cut[0];
    const actor=row.lastCut?.enemyId;
    const part=row.lastCut?.part;
    info.contactTarget={id:actor,part};
    status(actor===expected.enemy,issues,id+' contact actor');
    status(part===expected.part,issues,id+' contact location');
  }
  return info;
}

export function tally(edit,journal,takes) {
  const issues=[];
  const summary={counts:{},alignments:0,onClock:0,targetChecks:0,stages:[],issues};
  const bump=(key,num=1)=>{
    summary.counts[key]=(summary.counts[key]??0)+num;
  };
  for (const shot of edit.shots.filter(q=>q.expect?.events)) {
    const take=takes.find(t=>t.tag===shot.tag);
    const actual=journal.filter(q=>q.shot===shot.tag&&q.mark!==null);
    const observed=new Map(actual.map(q=>[q.at,q]));
    const expected=new Map();
    for (const event of shot.expect.events) {
      if (!expected.has(event.tick)) expected.set(event.tick,[]);
      expected.get(event.tick).push(event);
    }
    const beats=[];
    if (!take) {
      issues.push(shot.tag+' missing');
      continue;
    }
    for (const [tick,events] of expected) {
      const row=observed.get(tick);
      const beat=sample(row,events,shot,issues);
      beats.push(beat);
      if (beat.contactTarget) summary.targetChecks++;
      for (const metric of beat.signals) {
        summary.alignments+=metric.wanted;
        if (metric.wanted===metric.seen) summary.onClock+=metric.wanted;
      }
    }
    const compare=new Set(shot.expect.events.map(e=>e.name));
    // Extra fires and returns are bugs too. A shot with no legitimate
    // impact must not silently gain one from a stale pooled emitter.
    for (const key of ['enemy:fire','enemy:nearMiss','enemy:impact','player:deflect','enemy:cut',
      'enemy:killed','enemy:strike','encounter:clear','world:gate']) compare.add(key);
    const totals={};
    for (const name of compare) {
      const present=actual.reduce((n,q)=>n+count(q.events,name),0);
      const promised=shot.expect.events.filter(e=>e.name===name).length;
      if (present) {
        totals[name]=present;
        bump(name,present);
      }
      status(present===promised,issues,shot.tag+' '+name+': expected '+promised+', saw '+present);
    }
    const theatre={shot:shot.tag,begin:shot.start/2,end:(shot.start+shot.length)/2-1,
      totals,beats,hud:take.hud,notices:take.notices,confirmed:take.confirm,tail:take.tail?.counts,
      changes:take.waveChanges??[],pending:take.tail?.pending,voices:take.voices,
      exit:take.tail?.gate,dropped:take.tail?.dropped};
    status(!!take.tail,issues,shot.tag+' missing end state');
    status(take.tail?.pending===0,issues,shot.tag+' leaves an armed fall warning');
    status(take.tail?.counts?.[6]===shot.expect.clear,issues,shot.tag+' clear event not reflected by director');
    status(take.voices>0&&take.voices<=44,issues,shot.tag+' outside mixer voice bound');
    if (shot.hud) status(Object.keys(take.confirm).length>0,issues,shot.tag+' lacks an actual confirmation');
    summary.stages.push(theatre);
  }
  summary.ok=issues.length===0;
  return summary;
}
