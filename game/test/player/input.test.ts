import {describe,expect,it} from 'vitest';
import {Actions,Emitter,MemoryStorage,RawInput,createStore} from 'kiln-engine';
import {actions,rebind} from '../../src/input';
import {chronometer} from '../../src/ui/navigation';

/** Run the real action graph and persistence codec. No DOM adapter is
 * required here; the separate browser rehearsal exercises key capture,
 * Escape, Tab, pointer and button handlers against the built game. */
function seat() {
  const raw=new RawInput();
  const store=createStore('district-controls',new MemoryStorage());
  const events=new Emitter<Record<string,unknown>>();
  const changes:unknown[]=[];
  events.on('input:bindings',event=>changes.push(event));
  return {actions:new Actions(actions,raw),store,events,changes,raw};
}

describe('Controls / distinct device slots and prompt persistence',()=>{
  // Keep this manifest independent of the exported definitions. Missing
  // an alternate or reversing the look axis is a shipping regression,
  // even if the remaining defaults form a valid Kiln action map.
  const buttons={
    jump:['Space','Pad0','Touch:jump'],
    dash:['ShiftLeft','ShiftRight','Pad5','Touch:dash'],
    crouch:['KeyC','Pad1','Touch:crouch'],
    grapple:['KeyE','Pad4','Touch:grapple'],
    attack:['Mouse0','KeyJ','Pad7','Touch:attack'],
    thrust:['KeyR','Pad2','Touch:thrust'],
    parry:['Mouse2','KeyQ','Pad6','Touch:parry'],
    inspect:['KeyF','Pad3','Touch:inspect'],
    retry:['Backspace','Pad8'],
    pause:['Escape','KeyP','Pad9','Touch:pause'],
  } as const;
  for (const name of Object.keys(buttons) as Array<keyof typeof buttons>) {
    for (const code of buttons[name]) it(code+' presses and releases only '+name,()=>{
      const {raw,actions:a}=seat();
      if (code.startsWith('Pad')) {
        raw.padConnected=true;
        raw.lastDevice='gamepad';
        raw.padButtons[Number(code.slice(3))]=1;
      } else if (code.startsWith('Touch:')) {
        raw.lastDevice='touch';
        raw.touch.set(code.slice(6),1);
      } else if (code.startsWith('Mouse')) raw.mouse.add(Number(code.slice(5)));
      else raw.keys.add(code);
      a.update(1/120);
      expect(a.names.filter(key=>a.down(key))).toEqual([name]);
      expect(a.stepPressed(name)).toBe(true);
      a.endStep();
      a.update(1/120);
      expect(a.stepPressed(name)).toBe(false);
      raw.releaseAll();
      raw.padButtons.fill(0);
      a.update(1/120);
      expect(a.stepReleased(name)).toBe(true);
      expect(a.down(name)).toBe(false);
    });
  }
  const axes=[
    ['forward','KeyS','KeyW',1,-1,'moveY'],
    ['strafe','KeyA','KeyD',0,1,'moveX'],
    ['yaw','ArrowLeft','ArrowRight',2,1,null],
    ['pitch','ArrowUp','ArrowDown',3,1,null],
  ] as const;
  for (const [name,minus,plus,padIndex,direction,touch] of axes) {
    it('retains both keyboard directions, stick sign and deadzone for '+name,()=>{
      const {raw,actions:a}=seat();
      for (const sign of [-1,1]) {
        raw.keys.add(sign===1?plus:minus);
        a.update(1/120);
        expect(a.value(name)).toBe(sign);
        raw.releaseAll();
        raw.padConnected=true;
        raw.padAxes[padIndex]=sign*direction*.11;
        a.update(1/120);
        expect(a.value(name)).toBe(0);
        raw.padAxes[padIndex]=sign*direction;
        a.update(1/120);
        expect(a.value(name)).toBe(sign);
        raw.padAxes[padIndex]=0;
        if (touch) {
          raw.touch.set(touch,sign*.6);
          a.update(1/120);
          expect(a.value(name)).toBeCloseTo(sign*.6);
          raw.releaseAll();
        }
      }
    });
  }

  it('persists a remapped inspect button without sacrificing touch or the other device',()=>{
    const ctx=seat();
    expect(rebind(ctx,'inspect','bindings','KeyV')).toEqual([]);
    expect(ctx.actions.bindings().inspect.bindings).toEqual(['KeyV','Pad3','Touch:inspect']);
    expect(rebind(ctx,'inspect','bindings','Pad10')).toEqual([]);
    const {raw}=ctx;
    const loaded=new Actions(actions,raw);
    loaded.loadBindings(ctx.store.get('bindings',null));
    expect(loaded.bindings().inspect.bindings).toEqual(['KeyV','Pad10','Touch:inspect']);
    expect(ctx.changes).toHaveLength(2);
    raw.keys.add('KeyF');
    loaded.update(1/120);
    expect(loaded.down('inspect')).toBe(false);
    raw.keys.add('KeyV');
    loaded.update(1/120);
    expect(loaded.stepPressed('inspect')).toBe(true);
    loaded.endStep();
    expect(loaded.stepPressed('inspect')).toBe(false);
    raw.releaseAll();
    loaded.update(1/120);
    expect(loaded.stepReleased('inspect')).toBe(true);
    loaded.endStep();
    raw.lastDevice='gamepad';
    raw.padButtons[10]=1;
    loaded.update(1/120);
    expect(loaded.down('inspect')).toBe(true);
    raw.padButtons[10]=0;
    raw.lastDevice='touch';
    raw.touch.set('inspect',1);
    loaded.update(1/120);
    expect(loaded.down('inspect')).toBe(true);
    loaded.resetBindings();
    expect(loaded.bindings().inspect.bindings).toEqual(['KeyF','Pad3','Touch:inspect']);
  });

  it('protects menu controls and unsupported slots without persisting partial data',()=>{
    const ctx=seat();
    const opening=ctx.actions.bindings();
    for (const code of ['Escape','Pad9','KeyP','ControlLeft','Touch:pause','Mouse5','Pad19','']) {
      expect(rebind(ctx,'inspect','bindings',code),code).toBe(false);
    }
    expect(rebind(ctx,'pause','bindings','KeyK')).toBe(false);
    expect(rebind(ctx,'attack','neg','KeyH')).toBe(false);
    expect(rebind(ctx,'forward','bindings','KeyG')).toBe(false);
    expect(rebind(ctx,'forward','pos','Pad4')).toBe(false);
    expect(rebind(ctx,'unknown','neg','KeyM')).toBe(false);
    expect(ctx.actions.bindings()).toEqual(opening);
    expect(ctx.changes).toHaveLength(0);
    expect(ctx.store.get('bindings',null)).toBeNull();
  });

  it('reports conflicts, distinguishes the two directions and gates all gameplay in menus',()=>{
    const ctx=seat();
    const resolved=rebind(ctx,'inspect','bindings','KeyW');
    expect(resolved).toContain('forward');
    expect(rebind(ctx,'forward','pos','KeyI')).toEqual([]);
    expect(rebind(ctx,'forward','neg','KeyK')).toEqual([]);
    expect(rebind(ctx,'strafe','neg','KeyJ')).toEqual(['attack']);
    const a=ctx.actions;
    ctx.raw.keys.add('KeyI');
    a.update(.02);
    expect(a.value('forward')).toBe(1);
    ctx.raw.keys.add('KeyK');
    a.update(.02);
    expect(a.value('forward')).toBe(0);
    ctx.raw.keys.delete('KeyI');
    a.update(.02);
    expect(a.value('forward')).toBe(-1);
    ctx.raw.keys.add('KeyW');
    ctx.raw.keys.add('KeyP');
    a.setContext('game',false);
    a.update(.02);
    expect(a.value('forward')).toBe(0);
    expect(a.down('inspect')).toBe(false);
    expect(a.down('pause')).toBe(true);
  });

  it('keeps the visible clock stable at second and minute boundaries',()=>{
    expect(chronometer(-1)).toBe('00:00.00');
    expect(chronometer(35/120)).toBe('00:00.29');
    expect(chronometer(59.9999)).toBe('00:59.99');
    expect(chronometer(60-1e-11)).toBe('01:00.00');
    expect(chronometer(7201.75)).toBe('120:01.75');
  });
});
