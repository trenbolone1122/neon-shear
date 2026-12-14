import {describe,it,expect} from 'vitest';
import {Actions,Emitter,Settings,MemoryStorage,createStore} from 'kiln-engine';
import {actions,settings,rebind} from '../../src/input';
import {applyVisit,restartVisit,takeVisit,visitFragment,type AddressBar,type GraphicsRecovery} from '../../src/ui/visit';
import {restartTarget,restartWindow} from '../../src/lighting/gl-boot';
import type {Context} from '../../src/viewmodel/render';

class Unavailable extends MemoryStorage {
  override setItem():void {throw new DOMException('Sandboxed frame','SecurityError');}
}
function session(allowed=false) {
  const backend=allowed?new MemoryStorage():new Unavailable();
  const store=createStore('district',backend);
  store.set('probe',false);
  const prefs=new Settings(settings,store);
  const controls=new Actions(actions);
  const events=new Emitter<Record<string,unknown>>();
  const flags={quality:'auto'};
  const ctx={actions:controls,settings:prefs,events,store,flags} as unknown as Context;
  return {ctx,prefs,controls,flags,store,backend};
}

class Address implements AddressBar {
  hash='';
  count=0;
  when=0;
  resetStamp(){return this.when;}
  read(){return this.hash;}
  replace(hash:string){this.hash=hash;}
  reload(){this.count++;}
}

describe('Preview restart / always volatile, strictly one explicit reload',()=>{
  it('retains all fourteen user settings and keyboard, mouse, axis and controller remaps',()=>{
    const source=session();
    expect(source.store.persistent).toBe(false);
    const choices={
      sensitivity:1.55,turnRate:244,invert:true,fov:82,motion:.4,bloom:.42,quality:'medium',
      autoScale:false,hints:false,telemetry:true,volume:.64,effects:.75,atmosphere:.23,music:.24,
    } as const;
    expect(Object.keys(choices)).toHaveLength(Object.keys(settings).length);
    for (const [name,value] of Object.entries(choices))
      source.prefs.set(name as keyof typeof choices,value);
    rebind(source.ctx,'inspect','bindings','KeyV');
    rebind(source.ctx,'inspect','bindings','Pad10');
    rebind(source.ctx,'parry','bindings','Mouse3');
    rebind(source.ctx,'forward','pos','ArrowUp');
    rebind(source.ctx,'strafe','neg','Digit2');
    expect(source.prefs.save()).toBe(false);
    expect(source.backend.length).toBe(0);
    const address=new Address();
    expect(restartVisit(source.ctx,address)).toBe(true);
    expect(address.count).toBe(1);
    expect(address.hash.startsWith('#ns-visit-1:')).toBe(true);
    expect(address.hash.length).toBeLessThan(1024);
    const next=session();
    expect(takeVisit(next.ctx,address)).toBe(true);
    expect(address.count).toBe(1);
    expect(address.hash).toBe('');
    expect(next.flags.quality).toBe('medium');
    expect(next.prefs.all()).toEqual(source.prefs.all());
    expect(next.controls.bindings()).toEqual(source.controls.bindings());
    expect(next.controls.scripted).toBe(false);
    expect(next.backend.length).toBe(0);
    expect(new Settings(settings,next.store).all()).toEqual(source.prefs.all());
    const separate=session();
    expect(takeVisit(separate.ctx,address)).toBe(false);
    expect(separate.prefs.get('quality')).toBe('auto');
    expect(separate.controls.bindings().inspect.bindings?.[0]).toBe('KeyF');
    expect(address.count).toBe(1);
  });

  it('refuses incomplete, unknown, non-finite and malformed edits before applying anything',()=>{
    const a=session(),b=session();
    a.prefs.set('sensitivity',2.8);
    a.prefs.set('quality','ultra');
    a.prefs.save();
    const hash=visitFragment(a.ctx)!;
    const index=hash.indexOf(':')+1;
    const signature=hash.slice(0,index);
    const [values]=JSON.parse(decodeURIComponent(hash.slice(index)));
    const pack=(v:unknown,changes:unknown)=>signature+encodeURIComponent(JSON.stringify([v,changes]));
    const old=b.prefs.all();
    const bindings=b.controls.bindings();
    for(const bad of ['#unknown','',signature,signature+'%gg',signature+'a'.repeat(5050),
        pack(values.slice(1),[]),pack([999,...values.slice(1)],[]),pack(values,['nonsense']),
        pack(values,[['pause','bindings','Digit1']]),pack(values,[['attack','pos','KeyK']]),
        pack(values,[['attack','bindings','KeyP']]),pack(values,[['parry','bindings','Mouse126']]),
        pack(values,[['strafe','neg','Pad2']]),pack(values,[['inspect','bindings',null]]),
        pack(values,[['__proto__','bindings','KeyJ']]),pack(values,[['inspect','bindings','Escape']]),
        pack(values,[['forward','pos','KeyG'],['forward','pos','KeyH']])]) {
      expect(applyVisit(b.ctx,bad)).toBe(false);
      expect(b.prefs.all()).toEqual(old);
      expect(b.controls.bindings()).toEqual(bindings);
    }
  });

  it('never writes a carried fragment to a persistent account and never automatically retries',()=>{
    const origin=session(),persistent=session(true);
    origin.prefs.set('quality','high');
    origin.prefs.save();
    const address=new Address();
    address.hash=visitFragment(origin.ctx)!;
    expect(takeVisit(persistent.ctx,address)).toBe(false);
    expect(address.hash).toBe('');
    expect(persistent.prefs.get('quality')).toBe('auto');
    expect(restartVisit(persistent.ctx,address)).toBe(false);
    expect(address.count).toBe(0);
    address.replace=()=>{throw new Error('No history');};
    expect(restartVisit(origin.ctx,address)).toBe(false);
    expect(address.count).toBe(0);
    address.hash=visitFragment(origin.ctx)!;
    const deactivated=session();
    expect(takeVisit(deactivated.ctx,address)).toBe(true);
    expect(address.count).toBe(0);
  });

  it('keeps defaults and behaves safely when the address bar cannot retain a handoff',()=>{
    const v=session();
    const address=new Address();
    address.replace=()=>{};
    expect(restartVisit(v.ctx,address)).toBe(false);
    expect(address.count).toBe(0);
    expect(takeVisit(v.ctx,address)).toBe(false);
    expect(v.store.get('visit.applied',false)).toBe(false);
  });
});

describe('Device reset / bounded clean document renewal',()=>{
  const epoch=1797170612521;
  const gate={checkpoint:12,cleared:[0,1,3],down:[4,7,11,13],elapsed:62.378,deaths:2,best:3};
  const recovery:GraphicsRecovery={backend:'webgl2',tier:'medium',stamp:epoch,run:gate};
  it('carries the same remaps plus discrete progression, not a staged transform or an active action',()=>{
    const source=session(),next=session();
    source.prefs.set('sensitivity',1.85);
    source.prefs.set('invert',true);
    source.prefs.set('quality','auto');
    source.prefs.save();
    rebind(source.ctx,'inspect','bindings','KeyV');
    const address=new Address();
    address.hash=visitFragment(source.ctx,recovery)!;
    expect(address.hash.length).toBeLessThan(1024);
    address.when=epoch;
    const rows:GraphicsRecovery[]=[];
    expect(takeVisit(next.ctx,address,packet=>rows.push(packet))).toBe(true);
    expect(next.controls.bindings()).toEqual(source.controls.bindings());
    expect(next.prefs.all()).toEqual(source.prefs.all());
    expect(next.prefs.get('quality')).toBe('auto');
    expect(next.backend.length).toBe(0);
    expect(rows).toEqual([recovery]);
    expect(address.hash).toBe('');
    expect(address.count).toBe(0);
    expect(takeVisit(next.ctx,address,packet=>rows.push(packet))).toBe(false);
    expect(rows).toHaveLength(1);
  });
  it('retains the request on a persistent profile but never changes its settings from a fragment',()=>{
    const source=session(),local=session(true);
    source.prefs.set('invert',true);
    source.prefs.save();
    const hash=visitFragment(source.ctx,recovery)!;
    const rows:GraphicsRecovery[]=[];
    expect(applyVisit(local.ctx,hash,epoch,r=>rows.push(r))).toBe(true);
    expect(local.prefs.get('invert')).toBe(false);
    expect(rows).toEqual([recovery]);
  });
  it('declines a stale stamp, unknown backend, fake position, duplicate IDs, invalid counters or wrong graph',()=>{
    const source=session(),next=session();
    source.prefs.set('sensitivity',2);
    source.prefs.save();
    const hash=visitFragment(source.ctx,recovery)!;
    const split=hash.indexOf(':')+1;
    const [values,edits]=JSON.parse(decodeURIComponent(hash.slice(split)));
    const rows:GraphicsRecovery[]=[];
    const carry=(packet:unknown,stamp=epoch)=>applyVisit(next.ctx,
      hash.slice(0,split)+encodeURIComponent(JSON.stringify([values,edits,packet])),stamp,row=>rows.push(row));
    for (const bad of [
      null,{},[],{...recovery,unknown:true},{...recovery,backend:'software'},
      {...recovery,tier:null},{...recovery,tier:'auto'},{...recovery,stamp:0},
      ...[{checkpoint:-1},{checkpoint:2.2},{cleared:[0,0]},{down:[-1]},{deaths:1e8},
        {elapsed:'10'},{elapsed:-1},{best:1.1},{position:[0,0,0]}].map(value=>({...recovery,run:{...gate,...value}})),
    ]) expect(carry(bad)).toBe(false);
    expect(carry(recovery,epoch+1)).toBe(false);
    expect(next.prefs.get('sensitivity')).toBe(1);
    expect(rows).toEqual([]);
    expect(visitFragment(source.ctx,{...recovery,run:null,tier:null})).not.toBeNull();
  });
  it('allows one automatic navigation in five minutes while always retaining the explicit retry gesture',()=>{
    const url='https://example.test/a/?webgl&seed=sluice&quality=low&mute&x=1&x=2#keep';
    const first=restartTarget(url,epoch)!;
    const u=new URL(first);
    expect(u.hash).toBe('#keep');
    expect(u.searchParams.has('webgl')).toBe(true);
    expect(u.searchParams.get('quality')).toBe('low');
    expect(u.searchParams.getAll('x')).toEqual(['1','2']);
    expect(u.searchParams.get('glRestart')).toBe(String(epoch));
    expect(restartTarget(first,epoch)).toBeNull();
    expect(restartTarget(first,epoch-20000)).toBeNull();
    expect(restartTarget(first,epoch+restartWindow-1)).toBeNull();
    expect(restartTarget(first,epoch+restartWindow)).not.toBeNull();
    const second=restartTarget(first,epoch+5000,true)!;
    expect(second).not.toBe(first);
    expect(restartTarget(second,epoch+5500)).toBeNull();
    for (const bad of ['','0','-5','true','1','1797170612521&glRestart=1797170612520'])
      expect(restartTarget('https://example.test/?glRestart='+bad,epoch+restartWindow)).toBeNull();
    expect(restartTarget('file:///local',epoch,true)).toBeNull();
    expect(restartTarget('not an address',epoch)).toBeNull();
  });
});
