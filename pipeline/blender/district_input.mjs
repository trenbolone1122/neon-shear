/** Browser input port for the district acceptance run. Playwright sends
 * OS-style events through Chromium's input pipeline. A passive capture
 * log, never a dispatchEvent or synthetic action, records their trust.
 * The Kiln API is used only as an observer, clock and frame grabber. */

const mouseButtons={Mouse0:'left',Mouse2:'right'};
const width=1408,height=792;
export const viewport={width,height};

export async function inputPort(page,picture=viewport) {
  const {width,height}=picture;
  const held=new Set();
  let x=width/2,y=height/2;
  let free=false,bounds=0;
  const inside=(v,n)=>Math.min(Math.max(1,v),n-1);
  const track=[];
  const entry=[];
  // Before the first user gesture the title still owns the pointer.
  // Establish the absolute reference before Enter requests pointer lock.
  await page.mouse.move(x,y);
  await page.evaluate(()=>{
    const counts={events:0,untrusted:0,primary:0,guard:0,keyDown:0,keyUp:0,look:0,
      locks:0,refused:0,middle:0,bareTurns:0,attackTurns:0,guardTurns:0,inspect:0,dash:0};
    const types=['keydown','keyup','mousedown','mouseup','mousemove','pointerlockchange','pointerlockerror'];
    for (const type of types) document.addEventListener(type,ev=>{
      counts.events++;
      if (!ev.isTrusted) counts.untrusted++;
      if (type==='keydown') counts.keyDown++;
      if (type==='keydown'&&ev.code==='KeyF') counts.inspect++;
      if (type==='keydown'&&ev.code==='ShiftLeft') counts.dash++;
      if (type==='keyup') counts.keyUp++;
      if (type==='mousedown'&&ev.button===0) counts.primary++;
      if (type==='mousedown'&&ev.button===2) counts.guard++;
      if (type==='mousedown'&&ev.button===1) counts.middle++;
      if (type==='mousemove'&&(ev.movementX||ev.movementY)) counts.look++;
      if (type==='mousemove'&&(ev.movementX||ev.movementY)) {
        if (!ev.buttons) counts.bareTurns++;
        if (ev.buttons&1) counts.attackTurns++;
        if (ev.buttons&2) counts.guardTurns++;
      }
      if (type==='pointerlockchange'&&document.pointerLockElement) counts.locks++;
      if (type==='pointerlockerror') counts.refused++;
    },{capture:true,passive:true});
    window.__routeInputCount=()=>({...counts});
  });
  async function button(code,down) {
    const action=down?'down':'up';
    const button=mouseButtons[code];
    if (button) await page.mouse[action]({button});
    else await page.keyboard[action](code);
    if (down) held.add(code);
    else held.delete(code);
  }
  async function focusState(phase) {
    const state=await page.evaluate(()=>{
      const probe=window.__kiln;
      const {input,ui,player}=probe.state().modules;
      return {active:document.activeElement?.id,focused:document.hasFocus(),
        pointer:document.pointerLockElement?.id,mode:input.mode,refused:input.refused,
        device:input.device,opaque:input.opaque,screen:ui.screen,reason:input.reason,paused:ui.paused,
        audio:player.audio.state,attacks:player.attacks,starts:ui.starts,ready:probe.ready};
    });
    entry.push({phase,...state});
    return state;
  }
  async function waitForLook() {
    return page.waitForFunction(()=>{
      const {input,ui}=window.__kiln.state().modules;
      return input.mode==='locked'||input.refused||ui.screen!=='run';
    },null,{timeout:2400,polling:51}).catch(()=>null);
  }
  async function move(u,v) {
    const before=[x,y];
    await page.mouse.move(u,v);
    x=u;
    y=v;
    track.push([...before,x,y]);
  }
  return {
    async enter(keyboard=false) {
      const atTitle=await focusState('title');
      if (atTitle.active!=='start'&&(!atTitle.opaque||keyboard))
        throw new Error('The entry button was not focused on the title screen');
      // Enter by a primary click on the ACTUAL title control. The
      // separate menu suite tests its keyboard Enter path. Remember
      // even the absolute address of this click so the very first
      // relative movement in headless Chromium has a known reference.
      if (keyboard) {
        await page.keyboard.press('Enter');
      } else {
        const box=await page.locator('#start').boundingBox();
        if (!box) throw new Error('The focused start button is hidden');
        x=Math.round(box.x+box.width/2);
        y=Math.round(box.y+box.height/2);
        await page.mouse.click(x,y);
      }
      await waitForLook();
      let s=await focusState('enter district');
      if (s.screen==='run'&&s.mode!=='locked'&&!s.refused) {
        // A browser can require a focus click into the canvas itself.
        // The game consumes this click; the attack count must remain 0.
        await page.mouse.click(x,y);
        await waitForLook();
        s=await focusState('focus click');
      }
      if (s.screen==='run'&&s.refused) {
        // Never ask for a button. The browser owns pointer location and
        // movementX/Y. Make a small ordinary motion ONTO the game before
        // the first sample so that Chrome sends its native mouseenter.
        free=true;
        await move(inside(x+1,width),inside(y+1,height));
        s=await focusState('uncaptured mouse');
      }
      if (s.screen!=='run'||s.mode!==(free?'free':'locked')||s.attacks)
        throw new Error('Entry failed: '+s.screen+', '+s.mode+', '+s.reason+', denied='+s.refused);
    },
    async send({keys,dx,dy}) {
      // Moving to a virtual absolute coordinate outside the visible
      // viewport remains a relative motion in a locked Chrome window.
      // An ordinary uncaptured cursor stops on the border; any further
      // view change is entirely the game's edge control. Do not warp,
      // rebase, inject deltas, or press a modifier to get more travel.
      for (const code of [...held]) if (!keys.includes(code)) await button(code,false);
      if (dx||dy) {
        const u=free?inside(x+dx,width):x+dx;
        const v=free?inside(y+dy,height):y+dy;
        if (u!==x+dx||v!==y+dy) bounds++;
        if (u!==x||v!==y) await move(u,v);
      }
      for (const code of keys) if (!held.has(code)) await button(code,true);
    },
    async release() {
      for (const code of [...held]) await button(code,false);
    },
    // Only used for testing a real exit, in a shell with a distinct
    // parent viewport. A return must not carry the accumulated distance.
    async cross(u,v) {
      if (!free||held.size) throw Error('The mouse must be free and all buttons released');
      await move(u,v);
      // The parent and the isolated network frame own different event
      // loops. Allow the native boundary event to reach the child; the
      // fixed application clock is parked during this browser wait.
      await page.evaluate(()=>new Promise(resolve=>
        requestAnimationFrame(()=>requestAnimationFrame(()=>resolve()))));
    },
    get location(){return {x,y};},
    get track(){return track;},
    get mode() {return free?'free':'locked';},
    async crossings(){return page.crossings?await page.crossings():null;},
    async counts() {return {...await page.evaluate(()=>window.__routeInputCount()),mode:this.mode,bounds,entry};},
  };
}

/** The production state includes all graphics counters and the contents
 * of every effects pool. Filter the result after reading it rather than
 * moving the same presentation diagnostics across CDP 3,000 times. */
export async function readDistrict(page,ticks=0) {
  return page.evaluate(async n=>{
    const k=window.__kiln;
    if (n) await k.stepOnly(n);
    const state=k.state();
    const {player:p,ui,input,enemies:e,world:w,vfx,post}=state.modules;
    const player={
      position:p.position,eye:p.eye,yaw:p.yaw,pitch:p.pitch,velocity:p.velocity,speed:p.speed,
      time:p.time,alive:p.alive,life:p.life,state:p.state,deaths:p.deaths,respawns:p.respawns,
      attacks:p.attacks,kills:p.kills,guards:p.guards,deflecting:p.deflecting,returns:p.returns,
      checkpoint:p.checkpoint,movement:p.movement,motion:p.motion,inspect:p.inspect,
      blade:{active:p.blade.active,contactTicks:p.blade.contactTicks,propCuts:p.blade.propCuts},
    };
    const enemies={units:e.units.map(u=>({
      id:u.id,role:u.role,encounter:u.encounter,mode:u.mode,height:u.height,position:u.position,
      alive:u.alive,locked:u.locked,
    })),projectiles:e.projectiles,contacts:e.contacts,lastCleared:e.lastCleared,
      cleared:e.cleared,finished:e.finished,kills:e.kills,returns:e.returns};
    enemies.encounter=e.encounter;
    enemies.remaining=e.remaining;
    // Do not transmit snapshots of thousands of actors/emitters. Keep
    // just enough data to locate the first observation of each clip
    // and the foreground, rain, sounds and screen active in its batch.
    const a=p.audio;
    const evidence={motion:p.motion.clip,active:p.blade.active,id:p.blade.swingId,
      lastCue:a.mix.lastCue,lastSource:a.mix.lastClip,foot:a.mix.surface,film:a.mix.wet,
      wind:a.weather.flow,hold:a.weather.pressure,grind:a.weather.spray,line:a.weather.winch,
      beds:a.weather.sites,channels:a.voices,stems:a.score.stems,local:a.events,
      death:p.life.cause,screen:post.screen,vignette:p.camera.iris,
      shock:vfx.hitStops,trail:vfx.trailSamples,reach:vfx.rain?.wetEdge??0,
      petals:vfx.petals?.live??0,fx:vfx.calls,bus:vfx.hooks};
    return {player,enemies,ui,evidence,world:{gates:w.gates,finale:w.finale},step:state.step,errors:state.errors,paused:state.paused,
      mode:input.mode,refused:input.refused,opaque:input.opaque,free:input.free,scripted:input.scripted};
  },ticks);
}
