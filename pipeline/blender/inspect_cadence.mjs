/** A browser-callback witness, not a GPU counter or a claim about physical
 * scan-out. Run only after completing the primary input / route evidence.
 * The game owns its clock. No grabs, command poses, platform polling,
 * styling, renderer patches, synthetic inputs or stepping in this window. */
export async function inspectCadence(page,button) {
  if (!['again','start'].includes(button)) throw Error('Bad inspection entry');
  await page.evaluate(async()=>{
    const k=window.__kiln;
    if (k.grab||k.grab2d||!k.ready) throw Error('Unexpected readback during cadence trial');
    if (k.state().manual) await k.resume();
  });
  await page.locator('#'+button).click({timeout:15000});
  await page.waitForFunction(()=>{
    const s=window.__kiln.state(),m=s.modules;
    return !s.manual&&!s.paused&&m.ui.screen==='run'&&m.player.alive&&
      m.player.time>1.25&&!m.player.inspect.active&&!document.getElementById('clock').hidden;
  },null,{polling:190,timeout:30000});
  const legs=[],seen=new Set();
  const head=await page.evaluate(()=>{
    const s=window.__kiln.state();
    return {width:s.render.width,height:s.render.height,tier:s.modules.ui.graphics.tier,
      backend:s.render.backend,adaptive:s.render.adaptive,scale:s.render.renderScale};
  });
  for(let draw=1;draw<=18&&seen.size<3;draw++) {
    await page.evaluate(()=>{
      const k=window.__kiln,clock=document.getElementById('clock');
      const start=performance.now();
      const times=[],walls=[];
      let previous=0,was=0,first=null,entered=false,pressed=false;
      const key=e=>{if(e.code==='KeyF'&&e.isTrusted)pressed=true;};
      window.addEventListener('keydown',key,{capture:true,passive:true});
      window.__inspectionIntervals=new Promise(resolve=>{
        const end=data=>{
          window.removeEventListener('keydown',key,true);
          resolve(data);
        };
        const watch=stamp=>{
          const wall=performance.now();
          if(document.hidden||k.errors.length||wall-start>45000)
            return end({failure:'Interrupted native inspection'});
          const active=clock.hidden;
          if(active&&!entered) {
            const s=k.state();
            if(!pressed||s.manual||s.paused||!s.modules.player.inspect.active)
              return end({failure:'Missing real key or native clock'});
            first={frame:s.frame,tick:s.step,variant:s.modules.player.inspect.variant};
            entered=true;
          }
          if(entered&&previous) {
            times.push(Math.round((stamp-previous)*1000));
            walls.push(Math.round((wall-was)*1000));
          }
          if(entered&&!active) {
            const s=k.state(),m=s.modules;
            if(s.manual||s.paused||m.player.inspect.reason!=='complete'||m.input.scripted)
              return end({failure:'Native inspection did not finish'});
            return end({first,frame:s.frame,tick:s.step,scale:s.render.renderScale,times,walls});
          }
          previous=stamp;was=wall;
          requestAnimationFrame(watch);
        };
        requestAnimationFrame(watch);
      });
      // Arm one real callback before F; do not lose the first long
      // interval simply because keydown arrived before our first RAF.
      return new Promise(resolve=>requestAnimationFrame(()=>resolve(true)));
    });
    await page.keyboard.press('f',{delay:75});
    const row=await page.evaluate(()=>window.__inspectionIntervals);
    if(row.failure)throw Error(row.failure);
    if(!row.times.length||row.tick<=row.first.tick||row.frame<=row.first.frame)
      throw Error('No native cadence samples');
    row.draw=draw;
    row.maxMs=Math.max(...row.times)/1000;
    row.maxWallMs=Math.max(...row.walls)/1000;
    legs.push(row);
    seen.add(row.first.variant);
    console.log('Native RAF',draw,row.first.variant,row.times.length,'worst ms',row.maxMs);
  }
  const times=legs.flatMap(l=>l.times);
  const histogram={};
  let lower=0;
  for (const top of [17,25,34,50,100,250,500,1000,Infinity]) {
    histogram[lower+'-'+(Number.isFinite(top)?top:'inf')]=times.filter(t=>t>=lower*1000&&t<top*1000).length;
    lower=top;
  }
  return {...head,entry:button,unit:'microsecond arrays; milliseconds for maxima and histogram edges',
    method:'Native browser RAF during hidden-clock inspection, not GPU present times',
    complete:['inspectStudy','inspectFlourish','inspectOrbit'].every(v=>seen.has(v)),
    legs,intervals:times.length,histogram,worst:Math.max(...times)/1000,
    worstWall:Math.max(...legs.map(row=>row.maxWallMs))};
}
