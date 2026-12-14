/** Offline edit list. "head" runs through the real update loop and is
 * cut out of the delivered video AND audio. All durations are integers
 * in the simulation clock. No clip is held or slowed to fill a slot. */
import {readFile,writeFile,mkdir} from 'node:fs/promises';
import {resolve,join} from 'node:path';
const data=resolve('out/staging/rig_animator/route/lanes');
const out=resolve('out/staging/rig_animator/slates');
const plays=resolve('out/progress/enemy_vfx_builder/retarget/plays');
const read=async file=>JSON.parse(await readFile(file,'utf8'));
const fps=60;
const rate=120;
const scope=process.argv[2]||'speed';
const fixed=(tag,length,props={})=>({tag,length,head:0,tape:[],...props});
const min=(x,a,b)=>Math.max(a,Math.min(b,x));
const ease=x=>x*x*x*(10+x*(-15+6*x));
function path(t,knots) {
  for (let i=1;i<knots.length;i++) {
    const a=knots[i-1],b=knots[i];
    if (t>b[0]) continue;
    const s=ease(min((t-a[0])/(b[0]-a[0]),0,1));
    return [1,2].map(j=>Math.round(a[j]+(b[j]-a[j])*s));
  }
  return knots.at(-1).slice(1);
}
function keys(ticks,knots,drive) {
  const out=[];
  let x=0,y=0;
  for (let tick=0;tick<ticks;tick++) {
    const buttons=drive(tick),[tx,ty]=path(tick,knots),dx=tx-x,dy=ty-y;
    x=tx;y=ty;
    const v=out.at(-1);
    if (!dx&&!dy&&v&&v.length===3+buttons.length&&buttons.every((a,j)=>v[j+3]===a)) v[0]++;
    else out.push([1,dx,dy,...buttons]);
  }
  return out;
}

function crossing(title=154) {
  const length=600-title;
  return [
    fixed('title',title,{title:true,hud:false}),
    fixed('enter',length,{entry:true,expect:{motion:['draw','skate']},tape:keys(length,
      [[0,0,0],[112,-42,-63],[276,37,-15],[length-1,54,3]],
      t=>t>=136&&t<245?['w']:[])}),
    fixed('study',840,{expect:{motion:['inspectStudy']},tape:keys(840,
      [[0,0,0],[249,-44,-17],[533,15,-34],[710,-28,-2],[839,-55,22]],
      t=>t>=46&&t<53?['f']:t>=758?['w']:[])}),
  ];
}
async function travel(tag) {
  const src=await read(join(data,tag+'.json'));
  if (src.issues.length||!src.checkpoint) throw new Error('Unapproved path '+tag);
  const important={wall:['wallL','jump','landHard'],surf:['surfL','surfR'],
    dash:['dashHold','dashRelease'],hook:['grappleThrow','grappleReel','landHard']};
  return fixed(tag,src.cut,{reset:true,cp:src.cp,head:src.head,tape:src.tape,
    expect:{motion:important[src.type],end:src.end,kick:src.kick},origin:'station'});
}
function firstTicks(tape,ticks) {
  const out=[];
  for (const [span,...events] of tape) {
    if (!ticks) break;
    const cut=Math.min(span,ticks);
    out.push([cut,...events]);
    ticks-=cut;
  }
  if (ticks) throw new Error('First act too short by '+ticks+' ticks');
  return out;
}

/** After a gate clears, replace the rehearsal's stationary observation
 * period with an actual turn and forward skating on the same controls.
 * All combat through the last kill is unmodified. A gentle hold gives
 * the hit and its follow-through room before panning to the opening.
 * Travel is a real key hold: no camera aim, position or victory calls. */
function leadOut(src,tag,length) {
  const open=src.cues.find(q=>q.name==='world:gate'&&q.state==='opening');
  const clear=src.cues.find(q=>q.name==='encounter:clear');
  if (!open||!clear||open.tick!==clear.tick||!open.camera||open.encounter!==clear.encounter)
    throw new Error('No opening cue for '+tag);
  const {yaw,pitch,yawError,pitchError}=open.camera;
  const sensitivity=src.sensitivity;
  const yawPixels=Math.round(-yawError/sensitivity);
  const pitchPixels=Math.round(-pitchError/sensitivity);
  const straight=Math.round(yaw/sensitivity);
  const ahead=Math.round((pitch+.041)/sensitivity);
  const n=length-clear.tick;
  const pair=tag==='pair';
  if (pair&&n!==324||!pair&&n!==162) throw new Error('Reblock exit for '+tag);
  const tilt=pair?[
    [0,0,0],[17,0,0],[130,yawPixels,pitchPixels],
    [202,yawPixels-4,ahead],[277,straight,ahead-6],[n-1,straight-9,ahead+4],
  ]:[
    [0,0,0],[31,0,0],[118,yawPixels,pitchPixels],
    [n-1,yawPixels+5,ahead-9],
  ];
  const leaving=keys(n,tilt,t=>{
    if (pair&&t>=261) return ['w','c'];
    if (pair&&t>=117||!pair&&t>=105) return ['w'];
    return [];
  });
  if (leaving.some(q=>Math.max(Math.abs(q[1]),Math.abs(q[2]))>24))
    throw new Error('Abrupt turn leaving '+tag);
  return [...firstTicks(src.tape,clear.tick),...leaving];
}
async function encounter(tag,file,length,hud=false) {
  const src=await read(join(plays,file+'.json'));
  const station=tag==='roofs';
  if (!Array.isArray(src.tape)||src.sensitivity!==.00219||
      (station?src.cp!==37||src.stage!==undefined:!Array.isArray(src.stage)))
    throw new Error('Missing verified controls: '+tag);
  const tape=tag==='pair'||tag==='return'?leadOut(src,tag,length):src.tape;
  const total=tape.reduce((n,a)=>n+a[0],0);
  const head=src.head??0;
  if (src.cues.some(q=>q.name==='player:death'&&q.tick<=head+length))
    throw new Error('Actor not alive for take '+tag);
  // The real last arena brings up the completion sheet after 0.91 s.
  // Never hide it or use frozen pictures to fill a short shot.
  const finale=src.cues.find(q=>q.name==='encounter:clear'&&q.encounter===13);
  if (finale&&head+length>=finale.tick+110) throw new Error('Past final results boundary: '+tag);
  if (total<head+length) throw new Error(tag+' is '+(head+length-total)+' ticks short');
  const focus=(src.cues??[]).filter(q=>q.tick>head&&q.tick<=head+length&&
    ['enemy:fire','enemy:nearMiss','enemy:impact','player:deflect','enemy:killed','enemy:cut',
      'enemy:strike','enemy:land','encounter:clear','world:gate'].includes(q.name));
  const gate=focus.find(q=>q.name==='encounter:clear');
  if (!gate||src.encounter!==undefined&&gate.encounter!==src.encounter)
    throw new Error('Not a complete encounter for '+tag);
  const seat=station?{cp:src.cp,origin:'station'}:{stage:src.stage,origin:'walkable'};
  return fixed(tag,length,{reset:true,...seat,head,tape,hud,
    expect:{events:focus.map(({tick,name,enemy,role,part,kind,plated,state,encounter})=>
      ({tick,name,enemy,role,part,kind,plated,state,encounter})),
      clear:gate.encounter,
      defenders:focus.filter(q=>q.name==='enemy:killed').map(q=>q.enemy)}});
}

function sign(length=720) {return fixed('signature',length,{credit:true});}
function test(half=false) {
  // Exactly 120 or 60 new pictures. Exercise the real title, DOM
  // transfers, clean transfers, keyboard entry, movement and logo.
  const size=half?64:128;
  return [
    fixed('title',size/8,{title:true}),
    fixed('enter',size,{entry:true,tape:keys(size,[[0,0,0],[size*.53125,20,-23],[size-1,-13,-32]],
      t=>t>size*.59375?['w']:[])}),
    fixed('visor',size*.5625,{hud:true,tape:[[size*.5625,0,0,'w']]}),
    sign(size*.1875),
  ];
}
async function world() {
  const list=await read('game/shots/world-districts.json');
  const rail=await read('game/shots/world-rail.json');
  const platform=rail.shots.find(row=>row.name==='r07-layover');
  const hall=rail.shots.find(row=>row.name==='r11-dial');
  const aim=shot=>shot?.calls?.find(c=>c[0]==='world.aim');
  if (!platform||!hall||!aim(platform)||!aim(hall)||
      JSON.stringify(aim(list.shots[3]))!==JSON.stringify(aim(hall)))
    throw new Error('The approved R11 and R07 rail compositions are required');
  if (list.shots.length!==12) throw new Error('Twelve districts required');
  const shots=[];
  // Neutral nearby platforms, not the live encounter at 21 or 23.
  const stations=[0,10,17,33,38,50,58,71,85,95,108,120];
  for (let i=0;i<list.shots.length;i++) {
    const at=list.shots[i];
    const angle=at.calls.find(k=>k[0]==='world.aim'||k[0]==='world.fly');
    if (!angle||!at.name.startsWith('d'+String(i).padStart(2,'0')+'-')) throw new Error('Unordered wides');
    const [call,...q]=angle;
    if (call!=='world.aim'||q.length!==8) throw new Error('Check the lens for '+at.name);
    const start=q.slice(),end=q.slice();
    // The middle of each very short cut is the approved composition.
    // Keep the move continuous across the edit; no ease-out repetition.
    const side=(i%2?-.219:.219);
    for (const [slot,delta] of [[1,side],[3,.551],[4,-side*.291],[6,.162],[7,-.381]]) {
      start[slot]-=delta;end[slot]+=delta;
    }
    shots.push(fixed(at.name,120,{camera:{call,start,end},park:stations[i],origin:'station'}));
    if (i===3) {
      // Preserve the twelve-eye master register. The separate R07
      // platform insert is the approved counterangle after the hall.
      const [name,...p]=aim(platform);
      if (p.length!==8||p[0]!==24) throw new Error('Changed R07 platform');
      const entry=p.slice(),exit=p.slice();
      for (const [slot,delta] of [[1,.207],[3,.431],[4,-.063],[6,.121],[7,-.323]]) {
        entry[slot]-=delta;exit[slot]+=delta;
      }
      shots.push(fixed('d03-layover',120,{camera:{call:name,start:entry,end:exit},
        park:30,origin:'station'}));
    }
  }
  return shots;
}
function blossom(length=600) {
  // Approach the east side first. The west gate and strand of lamps
  // return in the much shorter d09 cut. Both pass the real arcade,
  // at standing height, rather than repeating the same blossom plate.
  return fixed('porcelain',length,{reset:true,park:95,head:120,
    camera:{call:'world.aim',start:[81,9.61,1.62,13.86,12.77,3.06,20.27,66],
      end:[81,7.07,1.80,16.4,12.22,3.86,21.7,66]}});
}
async function program() {
  switch (scope) {
    case 'speed':return test();
    case 'pulse':return test(true);
    case 'blocking':return [...crossing(),
      ...await Promise.all(['board-relay','board-foundry','skim-locks','skim-long','skim-dusk',
        'boost-relay','boost-tram','boost-turbine','line-ridge'].map(travel)),blossom(),...await world(),sign()];
    case 'foundry':return [...crossing(),
      await encounter('close','eased/close',600),await encounter('front','eased/front',1032),blossom(),sign()];
    case 'all':return [...crossing(),
      ...await Promise.all(['board-foundry','skim-locks','boost-tram','line-ridge'].map(travel)),
      await encounter('close','eased/close',600),await encounter('return','ramp0',720,true),
      await encounter('pair','pair1',720),await encounter('front','eased/front',1032),
      await encounter('roofs','relayA',2160,true),blossom(528),...await world(),sign()];
    default:throw new Error('Unknown edit: '+scope);
  }
}
const shots=await program();
const used=new Set();
let ticks=0,sourceTicks=0;
for (const shot of shots) {
  if (!/^[a-zA-Z0-9-]{1,60}$/.test(shot.tag)||used.has(shot.tag)) throw new Error('Duplicate or invalid slate');
  used.add(shot.tag);
  if (!Number.isInteger(shot.head)||!Number.isInteger(shot.length)||shot.head<0||shot.length<2||
      shot.head%2||shot.length%2) throw new Error('Frame boundary mismatch for '+shot.tag);
  if (shot.stage&&(shot.stage.length!==5||shot.stage.some(v=>!Number.isFinite(v))))
    throw new Error('Nonstationary seat for '+shot.tag);
  shot.start=ticks;
  shot.source=sourceTicks;
  shot.frames=shot.length/2;
  const n=shot.head+shot.length;
  if (!shot.tape.length) shot.tape=[[n,0,0]];
  let left=n;
  const selected=[];
  for (const [duration,x,y,...buttons] of shot.tape) {
    if (!left) break;
    if (![duration,x,y].every(Number.isInteger)||duration<1||Math.max(Math.abs(x),Math.abs(y))>334||
      buttons.some(b=>!['a','d','s','w','r','f','e','Shift','Space','c','Mouse0','Mouse2','q'].includes(b)))
      throw new Error('Invalid tape row in '+shot.tag);
    const amount=Math.min(left,duration);
    selected.push([amount,x,y,...buttons]);left-=amount;
  }
  if (left) throw new Error('Short tape in '+shot.tag);
  shot.tape=selected;
  console.log(shot.tag,(ticks/120).toFixed(2)+'s',shot.frames+'f','lead-in',shot.head);
  ticks+=shot.length;
  sourceTicks+=n;
}
if (scope==='speed'&&ticks!==240||scope==='pulse'&&ticks!==120||
    scope==='all'&&ticks!==11040) throw new Error('Unexpected final duration');
const slate={scope,fps,rate,ticks,sourceTicks,frames:ticks/2,shots};
await mkdir(out,{recursive:true});
await writeFile(join(out,scope+'.json'),JSON.stringify(slate,null,2)+'\n');
console.log('Final',slate.frames,'frames and',sourceTicks,'source ticks');
