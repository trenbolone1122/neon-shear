import {bindingLabel,buildSettingsPanel,captureBinding,createTouchControls,type TouchControls}
  from 'kiln-engine';
import {actions,rebind} from '../input';
import {readQuality,type GraphicsTier} from '../perf/quality';
import {pictures} from '../perf/picture';
import {readAdapter} from '../perf/adapter';
import {surfaceRelease} from '../perf/textureSource';
import {laminateStats} from '../perf/laminates';
import {RGBA_BPTC_Format} from 'three/webgpu';
import type {Context,View} from '../viewmodel/render';
import {adapterCopy,graphicsCopy} from './display';
import {restartVisit} from './visit';
import type {Cue} from './navigation';

export function element<T extends HTMLElement=HTMLElement>(id:string):T {
  const el=document.getElementById(id);
  if (!el) throw new Error('Missing interface element: '+id);
  return el as T;
}

type Slot='neg'|'pos'|'bindings';
type Action=Exclude<keyof typeof actions,'pause'>;
interface Keycap {
  name:Action;
  slot:Slot;
  pad:boolean;
  button:HTMLButtonElement;
}

const axes:ReadonlyArray<[Action,string,string,string]>=[
  ['forward','Move back','Skate forward','Left stick'],
  ['strafe','Move left','Move right','Left stick'],
  ['yaw','Look left','Look right','Right stick'],
  ['pitch','Look up','Look down','Right stick'],
];
const buttons:Action[]=['jump','dash','grapple','crouch','attack','thrust','parry','inspect','retry'];
const short:Record<string,string>={
  Mouse0:'LMB',Mouse2:'RMB',Mouse1:'MMB',ShiftLeft:'Shift',ShiftRight:'R Shift',
  ArrowLeft:'Left',ArrowRight:'Right',ArrowUp:'Up',ArrowDown:'Down',Backspace:'Back',
};
const cap=(code:string)=>short[code]??bindingLabel(code);

/** A disabled control is not a request to change the saved value. In
 * particular, don't set autoScale to false at boot, and don't wake a
 * governor just because an old profile saved true. Kiln already keeps
 * the checkbox's checked state in sync with Settings. Here we control
 * only availability, based on the installed renderer, not a pending
 * selection that won't be applied until the next visit. */
export function resolutionRow(box:HTMLInputElement,tier:GraphicsTier):void {
  if (pictures[tier].adaptive) return;
  const row=box.closest('.kiln-settings-row');
  if (!row||box.type!=='checkbox') throw new Error('Missing adaptive resolution row.');
  const doc=box.ownerDocument;
  const state=doc.createElement('span');
  const explanation=doc.createElement('span');
  explanation.id='resolution-policy';
  explanation.textContent='Fixed by quality setting';
  state.className='fixed-resolution';
  row.setAttribute('data-fixed-resolution','');
  box.disabled=true;
  box.setAttribute('aria-describedby',explanation.id);
  // Leave the generated label and its native association intact. All
  // menu navigation paths skip [disabled], including controller input.
  row.replaceChild(state,box);
  state.append(explanation,box);
}

/** Restore only the controls the player can actually edit. Resetting
 * and then restoring a dormant setting would dispatch two events to
 * consumers and could write a transient false value on page hide. */
export function resetSelectable(settings:Pick<Context['settings'],'schema'|'reset'>,
    tier:GraphicsTier):void {
  for (const name of Object.keys(settings.schema)) {
    if (name==='autoScale'&&!pictures[tier].adaptive) continue;
    settings.reset(name);
  }
}

/** A tier change can replace live GPU resources. The render graph keeps
 * the current tier until the explicitly requested restart, even when the
 * setting was changed by a panel reset or a controller. The engine saves
 * settings on page hide too, so "on next launch" is deliberately explicit. */
function attachQuality(ctx:Context):void {
  const select=element<HTMLSelectElement>('kiln-set-quality');
  const backend=(ctx.render as View).host.backend;
  const marker=surfaceRelease();
  const formats=laminateStats(ctx).channels;
  const bc7=!!formats?.length&&formats.every(row=>row.format===RGBA_BPTC_Format);
  const preview=marker===null&&new URLSearchParams(location.search).get('laminates')==='ktx2';
  const row=select.closest('.kiln-settings-row');
  if (!row) throw new Error('Graphics selector missing its menu row.');
  const note=document.createElement('div');
  note.id='graphics-note';
  const adapter=document.createElement('div');
  adapter.id='graphics-adapter';
  const identity=adapterCopy(readAdapter(),readQuality());
  adapter.textContent=identity.description;
  const notice=element('adapter-notice');
  notice.textContent=identity.title;
  notice.hidden=!identity.title;
  if (identity.title) element('start').setAttribute('aria-describedby',notice.id);
  const warning=document.createElement('div');
  warning.id='graphics-warning';
  warning.textContent=identity.warning;
  warning.hidden=!identity.warning;
  const status=document.createElement('div');
  status.id='graphics-status';
  status.setAttribute('role','status');
  status.setAttribute('aria-atomic','true');
  select.setAttribute('aria-describedby',
    [adapter.id,status.id,...(identity.warning?[warning.id]:[])].join(' '));
  const active=document.createElement('strong');
  const reason=document.createElement('span');
  const detail=document.createElement('div');
  detail.id='graphics-textures';
  const art=document.createElement('span');
  const constant=document.createElement('span');
  constant.textContent='Full-detail arms and katana at every tier.';
  detail.append(art,' ',constant);
  status.append(active,' ',reason,detail);
  const buttons=document.createElement('div');
  buttons.id='graphics-actions';
  const keep=document.createElement('button');
  keep.type='button';
  keep.id='quality-keep';
  keep.textContent='Keep current';
  const apply=document.createElement('button');
  apply.type='button';
  apply.id='quality-apply';
  apply.textContent='Apply & restart';
  apply.setAttribute('aria-describedby',status.id);
  buttons.append(keep,apply);
  note.append(adapter,status,warning,buttons);
  row.after(note);
  const draw=()=>{
    const q=readQuality();
    const copy=graphicsCopy(q,backend,marker,ctx.store.persistent,preview,bc7);
    active.textContent=copy.active;
    reason.textContent=copy.reason;
    art.textContent=copy.art;
    select.disabled=false;
    buttons.hidden=!q.pending;
    apply.disabled=false;
    keep.disabled=false;
    note.classList.toggle('pending',q.pending);
  };
  ctx.scope.add(ctx.settings.onChange(name=>{
    if (name!=='quality') return;
    draw();
    // Do not move focus off the select while stepping through options.
    // Only expose the pending buttons if the menu is actually on this row.
    if (!buttons.hidden&&document.activeElement===select) {
      note.scrollIntoView({block:'nearest',behavior:'instant'});
    }
  }),'menu/graphics');
  ctx.scope.listen(keep,'click',()=>{
    ctx.settings.set('quality',readQuality().requested);
    if (!select.disabled) select.focus({preventScroll:true});
    else element('close-options').focus({preventScroll:true});
  });
  ctx.scope.listen(apply,'click',()=>{
    if (!readQuality().pending||apply.disabled) return;
    apply.disabled=true;
    keep.disabled=true;
    select.disabled=true;
    // Save can demote a previously persistent store to memory. In that
    // case the one-time transfer preserves the pending preset and the
    // user's other settings without looping or abandoning the game
    // before we know a transfer is possible.
    const saved=ctx.settings.save();
    if (!ctx.store.persistent||!saved) {
      if (restartVisit(ctx)) return;
      draw();
      reason.textContent='The preview could not restart. Your current run is still here.';
      keep.focus({preventScroll:true});
      return;
    }
    const address=new URL(location.href);
    if (address.searchParams.has('quality')) {
      address.searchParams.delete('quality');
      location.replace(address.href);
    } else location.reload();
  });
  draw();
}

/** Screen controls and contextual keycaps share the same cached snapshot.
 * Changes made by automation, controller, keyboard or reset all invalidate
 * this snapshot through the same binding listener. */
export class Preferences {
  readonly conflict=element('conflict');
  readonly keys=element('keys');
  readonly tune=element('tune');
  private readonly caps:Keycap[]=[];
  private bindings:ReturnType<Context['actions']['bindings']>;
  private capture:Keycap|null=null;
  private pending:Keycap|null=null;
  private ignoreNextClick=false;
  private waitForPad=false;
  private serial=0;
  private tab:'tune'|'keys'='tune';

  constructor(private ctx:Context) {
    this.bindings=ctx.actions.bindings();
    this.tune.replaceChildren(buildSettingsPanel(ctx.settings));
    resolutionRow(element<HTMLInputElement>('kiln-set-autoScale'),readQuality().tier);
    attachQuality(ctx);
    this.keys.replaceChildren();
    this.heading('Movement');
    for (const [action,minus,plus,pad] of axes) {
      this.row(action,plus,'pos',pad);
      this.row(action,minus,'neg',pad);
    }
    this.heading('Actions');
    for (const action of buttons) {
      this.row(action,actions[action].label??action,'bindings');
    }
    const note=document.createElement('div');
    note.className='input-note';
    note.textContent='Esc, P or Start pauses. With mouse capture off, move to look and hold at an edge to keep turning. Middle-drag or arrow keys also work.';
    this.keys.prepend(note);
    this.refresh();
    ctx.scope.add(ctx.events.on('input:bindings',()=>this.refresh()),'menu/keycaps');
    // Raw input listens on the page body; scrolling a menu must not
    // reach the canvas listener that normally consumes a wheel notch.
    ctx.scope.listen(element('options'),'wheel',ev=>ev.stopPropagation(),{passive:true});
    ctx.scope.listen(element('tune-page'),'click',()=>this.choose('tune'));
    ctx.scope.listen(element('keys-page'),'click',()=>this.choose('keys'));
    ctx.scope.listen(element('restore-defaults'),'click',()=>{
      if (this.listening) return;
      if (this.tab==='tune') resetSelectable(ctx.settings,readQuality().tier);
      else ctx.modules.get('input').commands?.resetBindings();
      this.message(this.tab==='tune'?'Preferences restored':'Default controls restored');
    });
    ctx.scope.listen(element('options'),'click',(ev:MouseEvent)=>{
      if (!this.ignoreNextClick) return;
      this.ignoreNextClick=false;
      ev.stopPropagation();
      ev.preventDefault();
    },true);
    ctx.scope.listen(element('options'),'pointerdown',()=>{this.ignoreNextClick=false;},true);
    ctx.scope.add(()=>{
      this.serial++;
      this.keys.replaceChildren();
      this.tune.replaceChildren();
    },'menu/panels');
  }

  get listening():boolean {return !!this.capture||!!this.pending||this.waitForPad;}
  get page():string {return this.tab;}

  choose(tab:'tune'|'keys'):void {
    if (this.listening) return;
    this.tab=tab;
    this.tune.hidden=tab!=='tune';
    this.keys.hidden=tab!=='keys';
    element('tune-page').setAttribute('aria-pressed',String(!this.tune.hidden));
    element('keys-page').setAttribute('aria-pressed',String(!this.keys.hidden));
    this.keys.parentElement!.scrollTop=0;
    this.message('');
  }

  private message(text:string):void {this.conflict.textContent=text;}
  private heading(label:string):void {
    const h=document.createElement('h3');
    h.className='kiln-settings-group';
    h.textContent=label;
    this.keys.append(h);
  }
  private row(name:Action,label:string,slot:Slot,stick?:string):void {
    const row=document.createElement('div');
    row.className='binding-row';
    const title=document.createElement('span');
    title.textContent=label;
    row.append(title);
    for (const pad of [false,true]) {
      if (pad&&stick) {
        const status=document.createElement('small');
        status.textContent=stick;
        row.append(status);
        continue;
      }
      const button=document.createElement('button');
      button.type='button';
      button.id='bind-'+name+'-'+slot+(pad?'-pad':'');
      button.setAttribute('aria-label',label+(pad?' controller button':' keyboard or mouse'));
      const entry={name,slot,pad,button};
      this.ctx.scope.listen(button,'click',()=>{
        if (this.listening) return;
        if (this.ctx.raw.padButtons.some(x=>x>.5)) this.pending=entry;
        else void this.bind(entry);
      });
      this.caps.push(entry);
      row.append(button);
    }
    this.keys.append(row);
  }

  private async bind(entry:Keycap) {
    const serial=++this.serial;
    this.capture=entry;
    entry.button.textContent='…';
    entry.button.classList.add('capture');
    this.message((entry.pad?'Press a controller button':'Press a key or mouse button')+'  /  Esc cancels');
    const next=await captureBinding(document);
    if (serial!==this.serial) return;
    this.capture=null;
    entry.button.classList.remove('capture');
    if (next?.startsWith('Mouse')) this.ignoreNextClick=true;
    if (next?.startsWith('Pad')) this.waitForPad=true;
    if (!next) this.message('Binding unchanged');
    else if (next.startsWith('Pad')!==entry.pad)
      this.message(entry.pad?'Use a controller button in this column':'Use a keyboard or mouse in this column');
    else {
      const conflicts=rebind(this.ctx,entry.name,entry.slot,next);
      if (conflicts===false) this.message('That input is reserved');
      else if (conflicts.length) this.message(cap(next)+' also controls '+conflicts.join(', '));
      else this.message('Bound to '+cap(next));
    }
    this.refresh();
    entry.button.focus({preventScroll:true});
  }

  private refresh():void {
    this.bindings=this.ctx.actions.bindings();
    for (const entry of this.caps) {
      const names=this.bindings[entry.name]?.[entry.slot]??[];
      const code=names[entry.pad?1:0]??'';
      entry.button.textContent=cap(code)||'Set';
      entry.button.title=bindingLabel(code);
    }
  }

  update():void {
    if (!this.pending&&!this.waitForPad) return;
    if (this.ctx.raw.padButtons.some(x=>x>.35)) return;
    this.waitForPad=false;
    if (this.pending) {
      const entry=this.pending;
      this.pending=null;
      void this.bind(entry);
    }
  }

  /** Use positive Y for the forward command even though the physical
   * stick reports negative Y. Do not infer an axis legend from its first
   * key: a forward hint would otherwise recommend moving backwards. */
  label(cue:Cue):string {
    const device=this.ctx.raw.lastDevice;
    if (cue==='') return '';
    if (cue==='look') return device==='gamepad'?'Right stick':device==='touch'?'Drag':'Look';
    const move=cue==='bank'||cue==='left'||cue==='right'||cue==='forward'||cue==='backward';
    if (move&&device==='touch') return 'Stick';
    if (move&&device==='gamepad') return 'Left stick';
    if (move) {
      const f=this.bindings.forward,s=this.bindings.strafe;
      if (cue==='forward') return cap(f.pos?.[0]??'');
      if (cue==='backward') return cap(f.neg?.[0]??'');
      const l=cap(s.neg?.[0]??''),r=cap(s.pos?.[0]??'');
      return cue==='bank'?l+' / '+r:cue==='left'?l:r;
    }
    if (device==='touch') return this.ctx.actions.prompt(cue);
    return cap(this.bindings[cue]?.bindings?.[device==='gamepad'?1:0]??'');
  }
}

/** Kiln owns pointer capture and records the move axes. Translate the
 * stick's screen-space Y and forward only this device's relative view
 * deltas: normal mouse events already pass through PointerLook. */
export function attachTouch(ctx:Context):TouchControls|null {
  if (!ctx.env.mobile) return null;
  const {raw,scope}=ctx;
  const pad=createTouchControls(document.body,raw,{
    sticks:[{side:'left',x:'moveX',y:'fingerY',radius:43}],
    lookSide:'right',lookScale:2.76,
    buttons:[
      {id:'attack',label:'Cut',right:26,bottom:72,size:67},
      {id:'jump',label:'Jump',right:105,bottom:31,size:54},
      {id:'parry',label:'Guard',right:99,bottom:103,size:48},
      {id:'dash',label:'Dash',right:18,bottom:147,size:56},
      {id:'grapple',label:'Line',right:84,bottom:164,size:47},
      {id:'crouch',label:'Slide',right:166,bottom:29,size:47},
      {id:'thrust',label:'Point',right:163,bottom:88,size:47},
      {id:'inspect',label:'View',right:25,bottom:16,size:44},
      {id:'pause',label:'II',right:17,bottom:218,size:35},
    ],
  });
  const translate=()=>raw.touch.set('moveY',-(raw.touch.get('fingerY')??0));
  for (const type of ['pointermove','pointerup','pointercancel']) scope.listen(pad.element,type,translate);
  scope.add(pad,'input/touch');
  return pad;
}
