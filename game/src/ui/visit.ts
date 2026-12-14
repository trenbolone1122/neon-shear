/**
 * Apply a graphics preset even when a sandbox provides no browser
 * storage. There is still exactly one render graph per document.
 *
 * Ordinary play uses Kiln's Settings + Store (including its memory
 * fallback). Apply & restart transfers a tiny allow-listed list of
 * settings and remaps to a new document. The same encoder can carry
 * the latest checkpoint for a graphics reset only. The URL
 * fragment is not sent to a server; unlike a cookie, query parameter or
 * saved preset it is consumed immediately. No performance record, user
 * data, game object, active action or pointer is transferred.
 *
 * Taking a packet never initiates a reload. If removal or parsing fails
 * there is no retry loop. A normal Refresh, separate tab or reopened
 * preview without a handoff starts with the ordinary defaults.
 */
import {actions,bindable,rebind,settings} from '../input';
import type {Context} from '../viewmodel/render';
import {parseTier,type GraphicsTier} from '../perf/quality';

type Setting=keyof typeof settings;
type Action=keyof typeof actions;
type Slot='neg'|'pos'|'bindings';
type Value=string|boolean|number;
type Binding=[Action,Slot,string];
type Choices=Pick<Context,'settings'|'events'|'store'|'actions'|'flags'>;
const prefix='#ns-visit-1:';
const names=Object.keys(settings) as Setting[];
const controls=(Object.keys(actions) as Action[]).filter(n=>n!=='pause');
const slots:readonly Slot[]=['bindings','neg','pos'];
const limit=4096;

interface Visit {
  values:Value[];
  changes:Binding[];
  reset?:GraphicsRecovery;
}

export interface GateRecord {
  checkpoint:number;
  cleared:number[];
  down:number[];
  elapsed:number;
  deaths:number;
  best:number;
}
export interface GraphicsRecovery {
  backend:'webgl2'|'webgpu';
  tier:GraphicsTier|null;
  run:GateRecord|null;
  stamp:number;
}

/** Bounded data only. A transient run is a list of authored integer
 * IDs, not a save file, camera transform, arbitrary pose or injected
 * player input. Actual IDs are cross-checked against the freshly built
 * district a second time immediately before any placement. */
const integer=(n:unknown,max:number):n is number=>
  typeof n==='number'&&Number.isSafeInteger(n)&&n>=0&&n<=max;
function ids(list:unknown,max:number):list is number[] {
  return Array.isArray(list)&&list.length<=max&&new Set(list).size===list.length&&
    list.every(n=>integer(n,65535));
}
function validReset(input:unknown):input is GraphicsRecovery {
  if (!input||typeof input!=='object'||Array.isArray(input)||Object.keys(input).length!==4) return false;
  const {backend,tier,run,stamp}=input as GraphicsRecovery;
  if (backend!=='webgl2'&&backend!=='webgpu'||!integer(stamp,Number.MAX_SAFE_INTEGER)||!stamp||
      tier!==null&&(!tier||parseTier(tier)==='auto')) return false;
  if (run===null) return true;
  return !!run&&typeof run==='object'&&!Array.isArray(run)&&Object.keys(run).length===6&&
    tier!==null&&integer(run.checkpoint,65535)&&ids(run.cleared,128)&&ids(run.down,384)&&
    integer(run.deaths,1000000)&&integer(run.best,1000000)&&
    Number.isFinite(run.elapsed)&&run.elapsed>=0&&run.elapsed<=31*86400;
}

function valid(name:Setting,value:unknown):value is Value {
  const spec=settings[name];
  if (spec.type==='number') return typeof value==='number'&&Number.isFinite(value)&&
    value>=spec.min&&value<=spec.max;
  if (spec.type==='bool') return typeof value==='boolean';
  return typeof value==='string'&&parseTier(value)===value;
}
function available(action:Action,slot:Slot):boolean {
  if (action==='pause'||!Object.hasOwn(actions,action)||!slots.includes(slot)) return false;
  const base=actions[action];
  return base.type==='axis'?slot!=='bindings':slot==='bindings';
}

export function visitFragment(ctx:Choices,reset?:GraphicsRecovery):string|null {
  if (reset&&!validReset(reset)) return null;
  const values:Value[]=[];
  for (const name of names) {
    const value=ctx.settings.get(name);
    if (!valid(name,value)) return null;
    values.push(value);
  }
  const changes:Binding[]=[];
  const current=ctx.actions.bindings();
  for (const name of controls) for (const slot of slots) {
    if (!available(name,slot)) continue;
    const baseline=(actions[name] as Partial<Record<Slot,string[]>>)[slot]??[];
    const actual=current[name][slot]??[];
    for (let index=0;index<2;index++) {
      // Only the two user-editable columns can differ. Alternate
      // keyboard and touch bindings remain in the shipped action map.
      const code=actual[index];
      if (!code||code===baseline[index]) continue;
      if (!bindable(code)||Number(code.startsWith('Pad'))!==index) return null;
      changes.push([name,slot,code]);
    }
  }
  const packet=reset?[values,changes,reset]:[values,changes];
  const hash=prefix+encodeURIComponent(JSON.stringify(packet));
  return hash.length<=limit?hash:null;
}

function parse(hash:string):Visit|null {
  if (!hash.startsWith(prefix)||hash.length>limit) return null;
  let raw:unknown;
  try {raw=JSON.parse(decodeURIComponent(hash.slice(prefix.length)));}
  catch {return null;}
  if (!Array.isArray(raw)||raw.length!==2&&raw.length!==3) return null;
  const [values,changes,reset]=raw;
  if (raw.length===3&&!validReset(reset)) return null;
  if (!Array.isArray(values)||values.length!==names.length||
    !Array.isArray(changes)||changes.length>controls.length*4) return null;
  for (let i=0;i<names.length;i++) if (!valid(names[i],values[i])) return null;
  const seen=new Set<string>();
  for (const edit of changes) {
    if (!Array.isArray(edit)||edit.length!==3||typeof edit[0]!=='string'||
      typeof edit[1]!=='string'||!available(edit[0] as Action,edit[1] as Slot)||!bindable(edit[2])) return null;
    if (edit[1]!=='bindings'&&edit[2].startsWith('Pad')) return null;
    const target=edit[0]+':'+edit[1]+':'+Number(edit[2].startsWith('Pad'));
    if (seen.has(target)) return null;
    seen.add(target);
  }
  return {values,changes,reset};
}

export function applyVisit(ctx:Choices,hash:string,stamp=0,restore?:(reset:GraphicsRecovery)=>void):boolean {
  const packet=parse(hash);
  if (!packet) return false;
  if (packet.reset&&(stamp!==packet.reset.stamp||!restore)) return false;
  if (ctx.store.persistent) {
    // A persistent account already recovered its own saved settings
    // from Kiln. Never apply preferences from a shared address to it.
    if (!packet.reset) return false;
  } else {
    for (let i=0;i<names.length;i++) ctx.settings.set(names[i],packet.values[i]);
    for (const [name,slot,code] of packet.changes) rebind(ctx,name,slot,code);
    const selected=parseTier(ctx.settings.get('quality'));
    // A development URL can already carry a fixed ?quality=... override.
    // This explicit menu gesture supersedes it for the current session,
    // while calibration still owns the hardware choice for Auto.
    if (!packet.reset) ctx.flags.quality=selected;
    ctx.store.set('visit.applied',true);
    ctx.settings.save();
  }
  if (packet.reset) restore!(packet.reset);
  return true;
}

/** The fragment is the only component touched. A same-document fragment
 * change is permitted even in opaque frames that disallow history state.
 * Verify the actual value before leaving a running document. */
export interface AddressBar {
  read():string;
  replace(hash:string):void;
  reload():void;
  resetStamp?():number;
}
const browser:AddressBar={
  read:()=>location.hash,
  replace(hash) {
    try {
      history.replaceState(history.state,'',location.href.split('#')[0]+hash);
    } catch {
      // No sessionStorage, no window.name and no assumption of a
      // same-origin parent. The fallback is a hash-only navigation.
      location.replace(hash||'#');
    }
  },
  reload:()=>location.reload(),
  resetStamp:()=>Number(new URLSearchParams(location.search).get('glRestart')??0),
};

export function restartVisit(ctx:Choices,address:AddressBar=browser):boolean {
  if (ctx.store.persistent) return false;
  const hash=visitFragment(ctx);
  if (!hash) return false;
  const original=address.read();
  try {
    address.replace(hash);
    if (address.read()!==hash) return false;
    address.reload();
    return true;
  } catch {
    try {address.replace(original);} catch { /* host denied both changes */ }
    return false;
  }
}

export function takeVisit(ctx:Choices,address:AddressBar=browser,restore?:(reset:GraphicsRecovery)=>void):boolean {
  const hash=address.read();
  if (!hash.startsWith(prefix)) return false;
  try {address.replace('');} catch { /* no reload, regardless of host limitations */ }
  return applyVisit(ctx,hash,address.resetStamp?.()??0,restore);
}
