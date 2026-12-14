/**
 * Diagnostic footage, NEVER the launch reel. A window into a single
 * live run of the game on an unmodified sandboxed document. The cursor
 * and key stream are independent of the recording observer. Only
 * contiguous samples are spliced; every sample is one real compositor
 * frame, eight simulation ticks apart. The whole input tape and frame
 * register identify each edit back to the underlying uncut run.
 */
import {mkdir,writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import {createHash} from 'node:crypto';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {readDistrict,viewport} from './district_input.mjs';
const execute=promisify(execFile);
const filename=n=>String(n).padStart(6,'0')+'.png';
// The short browser proof is intentionally separate from the final
// 60 fps GPU-mapped master. A composited sandbox screenshot must cross
// two renderer processes. Don't synthesize intermediate pictures.
const fps=15;
const stride=120/fps;
const angle=value=>Math.atan2(Math.sin(value),Math.cos(value));
const rad=deg=>Math.PI*deg/180;
const deg=rad=>Math.round(1000*rad*180/Math.PI)/1000;
const arrow=(value,maximum)=>Math.max(-maximum,Math.min(maximum,value));
const gain=.00219;

export class ProofReel {
  constructor(folder,page,api) {
    this.folder=folder;
    this.page=page;
    this.api=api;
    this.negatives=join(folder,'negatives');
    this.exposures=[];
    this.takes=[];
    this.changes=[];
    this.counts={};
    this.clock=0;
    this.shown=false;
    this.previous=null;
    this.current='';
  }
  async start() {
    await mkdir(this.negatives);
    const s=await this.api.state();
    if(s.render?.backend!=='webgl2'||!s.manual||!s.modules.input.opaque||s.modules.input.scripted)
      throw Error('Need the browser compositor, a parked clock and real sandboxed input');
    this.clock=Date.now();
  }
  select(before,action) {
    const s=before.ui.route.section;
    const {player:p,enemies:e}=before;
    // Never put a reset, a fast-forward or a fake action under a
    // continuous clip. A new segment always starts a new take.
    if(s>=1&&s<=3&&(this.counts.wharf??0)<110)return 'wharf';
    if(s===10||action?.why==='aim')return 'dash';
    if((s===13||p.state==='surf'&&s===14)&&(this.counts.bank??0)<180)return 'bank';
    if(!this.shown&&(s===6||s===11||s===18||s===19)&&e.encounter>=0&&
       (this.counts.reply??0)<480)return 'reply';
    return '';
  }
  async advance(before,ticks,segment) {
    if(!(ticks>0&&Number.isInteger(ticks)))throw Error('Invalid proof clock increment');
    if(!segment) {
      this.current='';
      return readDistrict(this.page,ticks);
    }
    if(segment!==this.current) {
      this.current=segment;
      this.takes.push({segment,from:before.step,until:before.step,first:this.exposures.length,frames:0});
      console.log('Record',segment,'section',before.ui.route.section,'at',before.step);
    }
    const take=this.takes.at(-1);
    let feed=before;
    const end=before.step+ticks;
    while(feed.step<end) {
      const count=Math.min(end-feed.step,stride-((feed.step-take.from)%stride));
      const previous=feed;
      feed=await readDistrict(this.page,count);
      if(feed.mode!=='free'||feed.paused||feed.errors||feed.scripted||
        feed.step!==previous.step+count||feed.ui.screen!=='run')throw Error('Proof clock or real input lost');
      const {player:p,enemies:e}=feed;
      if(p.returns>previous.player.returns&&p.motion.clip==='deflect'&&p.guards) {
        this.shown=true;
        this.changes.push({step:feed.step,kind:'deflected',index:this.exposures.length,
          guards:p.guards,returns:p.returns,projectiles:e.projectiles.parries});
      }
      if((feed.step-take.from)%stride)continue;
      const n=this.exposures.length;
      if(n>2000)throw Error('Excessive private recording');
      // Read actual composed pixels after the frame boundary; the game
      // canvas and the visor are captured in their original stacking order.
      await this.api.snap(1);
      const png=await this.page.captureLossless();
      await writeFile(join(this.negatives,filename(n)),png,{flag:'wx'});
      if(png.readUInt32BE(16)!==viewport.width||png.readUInt32BE(20)!==viewport.height)
        throw Error('Compositor rectangle changed');
      const digest=createHash('sha256').update(png).digest('hex');
      this.exposures.push({n,segment,tick:feed.step,section:feed.ui.route.section,
        mode:p.state,motion:p.motion.clip,yaw:deg(p.yaw),pitch:deg(p.pitch),gate:p.checkpoint,
        cleared:e.cleared,killed:feed.ui.killed,alive:p.alive,guards:p.guards,
        parry:e.projectiles.parries,returned:p.returns,inspect:p.inspect.active,
        edge:feed.free.edgeTicks,free:feed.free.free,bounds:feed.free.leaves,reentry:feed.free.reentries,
        bytes:png.length,digest});
      if(this.previous===digest)this.changes.push({step:feed.step,kind:'equal-pixels',index:n});
      this.previous=digest;
      take.until=feed.step;
      take.frames++;
      this.counts[segment]=(this.counts[segment]??0)+1;
      if((n+1)%15===0) {
        await this.register();
        console.log('Read',n+1,'frames, last',p.motion.clip,'elapsed',Math.round((Date.now()-this.clock)/1000));
      }
    }
    return feed;
  }
  async register() {
    const evidence={fps,viewport,backend:'WebGL2 compositor',sound:'silent',
      clock:'120Hz, '+stride+' actual ticks per picture',exposures:this.exposures,
      takes:this.takes,changes:this.changes,counts:this.counts};
    await writeFile(join(this.folder,'exposures.json'),JSON.stringify(evidence)+'\n');
  }
  async develop() {
    await this.register();
    const output=join(this.folder,'uncaptured.mp4');
    const pictures=this.exposures.length;
    if(pictures<fps*5)throw Error('The diagnostic reel is incomplete');
    let index=0;
    for(const take of this.takes){
      if(index!==take.first)throw Error('Damaged edit list');
      for(let frame=1;frame<=take.frames;frame++) {
        const current=this.exposures[index];
        if(current.n!==index||current.tick!==take.from+frame*stride||
           current.segment!==take.segment)throw Error('Nonconsecutive source pictures');
        index++;
      }
    }
    if(index!==pictures)throw Error('Unregistered source frame');
    await execute('nice',['-n','15','ffmpeg','-nostdin','-hide_banner','-loglevel','error','-n',
      '-threads','2','-filter_threads','2','-framerate',String(fps),'-start_number','0',
      '-i',join(this.negatives,'%06d.png'),'-map','0:v:0','-an',
      '-vf','scale=in_range=pc:out_range=tv:out_color_matrix=bt709:flags=lanczos+accurate_rnd,format=yuv420p',
      '-c:v','h264_nvenc','-profile:v','high','-preset','p5','-tune','hq','-rc','vbr',
      '-b:v','0','-cq','17','-g','60','-bf','3','-spatial-aq','1','-aq-strength','7',
      '-colorspace','bt709','-color_primaries','bt709','-color_trc','bt709',
      '-color_range','tv','-fps_mode','passthrough','-video_track_timescale','60000',
      '-map_metadata','-1','-movflags','+faststart',output]);
    const probe=await execute('ffprobe',['-v','error','-of','json','-select_streams','v:0',
      '-show_streams','-show_entries','stream=width,height,avg_frame_rate,nb_frames,duration:frame=pts',
      '-show_frames',output],{maxBuffer:16*1024*1024});
    const {streams,frames}=JSON.parse(probe.stdout);
    const {width,height,nb_frames,duration,avg_frame_rate}=streams[0];
    if(frames.length!==pictures||Number(nb_frames)!==pictures||width!==viewport.width||
       height!==viewport.height||avg_frame_rate!==fps+'/1'||frames.some((frame,i)=>frame.pts!==i*(60000/fps)))
      throw Error('Decoded proof timeline mismatch');
    const summary={pictures,seconds:Number(duration),width,height,fps,sound:'silent',
      edits:this.takes,counts:this.counts,parry:this.changes.filter(c=>c.kind==='deflected'),
      identicalNeighbours:this.changes.filter(c=>c.kind==='equal-pixels').length};
    console.log('Private browser reel',width,height,pictures,'frames;',duration,'seconds');
    return summary;
  }
}

/** Real, reversible physical mouse moves. Use the enclosing page's
 * narrow visible margin to exercise a genuine browser leave / return.
 * Never forge a movementX, override a permission, or reset the player. */
export async function lookTest(port,gesture,measure,check) {
  const {width,height}=viewport;
  const rest=await gesture(111,[]);
  const moved=await gesture(4,[],63,17);
  const back=await gesture(4,[],-63,-17);
  const direct={yaw:angle(moved.yaw-rest.yaw),pitch:moved.pitch-rest.pitch,
    residue:[angle(back.yaw-rest.yaw),back.pitch-rest.pitch]};
  check('physical free cursor: captured gain and invertible direct travel',
    Math.abs(direct.yaw+63*gain)<.0005&&Math.abs(direct.pitch+17*gain)<.0005&&
    direct.residue.every(x=>Math.abs(x)<.0005)&&back.attacks===0,direct);
  let previous=back;
  const target=width-1;
  while(port.location.x<target){
    previous=await gesture(6,[],Math.min(161,target-port.location.x),0,'edge');
  }
  const first=measure().free;
  let arc=0,ticks=0;
  while(arc<rad(181)&&ticks<115) {
    const next=await gesture(2,[],0,0,'edge');
    arc+=angle(previous.yaw-next.yaw);
    ticks+=2;
    previous=next;
  }
  const braked=await gesture(1,[],-5,0,'edge');
  const stopped=await gesture(13,[],0,0,'edge');
  const idleArc=angle(stopped.yaw-braked.yaw);
  const end=measure().free;
  const halfTurn={degrees:deg(arc),seconds:ticks/120,idleDegrees:deg(idleArc),
    edgeTicks:end.edgeTicks-first.edgeTicks,rate:end.rateX,attacks:stopped.attacks};
  check('more than 180 degrees at a held edge; inward travel stops rotation immediately',
    halfTurn.degrees>=180&&halfTurn.seconds<.9&&Math.abs(idleArc)<.0001&&
    end.rateX===0&&halfTurn.edgeTicks===ticks&&!stopped.attacks,halfTurn);
  // First re-apply pressure after the intentional inward brake. A real
  // browser may tell this page nothing about the trip outside. Expecting
  // the brake to reverse itself in the absence of another input would be
  // an error in the test and in the feel of the control.
  const pressed=await gesture(2,[],5,0,'edge');
  const leave=measure().free;
  const original=await port.crossings();
  await port.cross(width+24,port.location.y);
  await port.cross(width+46,port.location.y+2);
  const holding=await gesture(9,[],0,0,'edge');
  const absent=measure().free;
  const witness=await port.crossings();
  const moves=witness?.slice(original.length)??null;
  if(moves)check('trusted parent moves actually crossed the sandbox boundary',
    moves.length>=2&&moves.every(m=>m.x>=width&&m.buttons===0&&m.onHost&&m.trusted)&&
    moves.some(m=>m.x===width+24)&&moves.some(m=>m.x===width+46),moves);
  const sweep=await gesture(250,[]);
  const flowing=measure().free;
  const cutoff=await gesture(47,[]);
  const atLimit=measure().free;
  const parked=await gesture(35,[]);
  const silent=measure().free;
  const limit={cap:atLimit.quiet,age:flowing.quiet,running:flowing.rateX,
    advancing:flowing.edgeTicks-leave.edgeTicks,total:atLimit.edgeTicks-leave.edgeTicks,
    caps:atLimit.caps-leave.caps,after:silent.edgeTicks-atLimit.edgeTicks,
    coast:deg(angle(parked.yaw-cutoff.yaw)),sweep:deg(angle(sweep.yaw-holding.yaw))};
  check('both native and silent crossings turn for the hold, then stop on the 2.5 s limit',
    flowing.rateX>1&&!flowing.capped&&limit.advancing===259&&limit.cap===2.5&&
    atLimit.capped&&limit.caps===1&&limit.total>=298&&limit.total<=300&&
    atLimit.rateX===0&&atLimit.targetX===0&&limit.after===0&&Math.abs(limit.coast)<.001,limit);
  await port.cross(width/2,height/2);
  const inside=await gesture(7,[]);
  const after=measure().free;
  const reentry={leaves:after.leaves-leave.leaves,enters:after.reentries-leave.reentries,
    outsideTicks:after.outsideTicks-leave.outsideTicks,absent:absent.outside,
    exitTurn:deg(angle(holding.yaw-pressed.yaw)),returnTurn:deg(angle(inside.yaw-parked.yaw)),
    vertical:deg(inside.pitch-parked.pitch),hidden:after.cursorHidden,
    mode:absent.outside?'native boundary notification':'last position only',moves,limit};
  const notified=reentry.leaves===1&&reentry.enters===1&&absent.outside&&reentry.outsideTicks===300;
  const retained=reentry.leaves===0&&reentry.enters===0&&!absent.outside&&reentry.outsideTicks===0;
  check('entered the parent, kept turning, stopped at the cap and returned without a camera jump',
    (notified||retained)&&!after.outside&&!after.capped&&after.rateX===0&&
    Math.abs(reentry.exitTurn)>.1&&Math.abs(reentry.returnTurn)<.001&&
    Math.abs(reentry.vertical)<.001&&after.cursorHidden,reentry);
  const left=await gesture(10,['ArrowLeft']);
  const right=await gesture(10,['ArrowRight']);
  const released=await gesture(4,[]);
  const arrows={left:deg(angle(left.yaw-inside.yaw)),right:deg(angle(right.yaw-left.yaw)),
    drift:deg(angle(released.yaw-inside.yaw)),actions:released.attacks};
  check('ordinary arrow keys can always turn and release without a mouse impulse',
    arrows.left>10&&arrows.right< -10&&Math.abs(arrows.drift)<.001&&arrows.actions===0,arrows);
  // Look down the starting deck again using only the real mouse. Stop
  // with an inward pull if the target is beyond the direct travel.
  let aim=released;
  for(let i=0;i<114;i++) {
    const dx=arrow(Math.round(angle(aim.yaw-rest.yaw)/gain),214);
    const dy=arrow(Math.round((aim.pitch-rest.pitch)/gain),88);
    const state=measure().free;
    if(!dx&&!dy&&!state.targetX&&!state.targetY)break;
    aim=await gesture(2,[],dx||-Math.sign(state.targetX),dy||-Math.sign(state.targetY));
  }
  const facing=await gesture(12,[]);
  const drift=[deg(angle(facing.yaw-rest.yaw)),deg(facing.pitch-rest.pitch)];
  check('the mouse alone can reacquire the original heading',drift.every(n=>Math.abs(n)<.2),drift);
  return {direct,halfTurn,reentry,arrows,drift};
}
