import type {Context} from '../viewmodel/render';
import type {RendererHost} from 'kiln-engine/render';
import type {GraphicsTier} from '../perf/quality';
import {cacheEpoch} from '../perf/elapsed';
import {restartTarget} from '../lighting/gl-boot';
import {takeVisit,visitFragment,type GateRecord,type GraphicsRecovery} from './visit';

/** A reset replaces an entire graph. Restoring just floating-point
 * color buffers after drawing started would leave stale GPU programs,
 * attachment ownership, skins, material arrays and shadow caches.
 *
 * Capturing a checkpoint intentionally has no renderer dependencies.
 * During boot there is no player, and during an interrupted recovery
 * there may be no director yet. Keep the last validated packet for
 * exactly that interval. It is never written into browser storage.
 */
export class GraphicsSession {
  pending:GraphicsRecovery|null=null;
  installed:GraphicsTier|null=null;
  capture:(()=>GateRecord|null)|null=null;
  resumed=false;
  private sent=false;
  private interrupted=false;

  constructor(private ctx:Context) {
    takeVisit(ctx,undefined,packet=>{
      this.pending=packet;
      this.installed=packet.tier;
      ctx.flags.webgl=packet.backend==='webgl2';
    });
    const note=document.querySelector<HTMLElement>('#kiln-boot [data-note]');
    if (!note) return;
    const gate=this.pending?.run?.checkpoint;
    if (gate!==undefined) {
      note.textContent='Graphics reset. Resuming at Gate '+String(gate+1).padStart(2,'0')+'.';
    } else if (!ctx.store.persistent) {
      note.textContent='Settings last for this visit.';
    }
  }

  private restart(device:RendererHost['backend'],manual:boolean):boolean {
    if (this.sent) return true;
    // In addition to a time guard, never automatically restart twice
    // without a single completed boot in between. This remains bounded
    // even on an exceptionally slow connection.
    if (!manual&&this.pending&&!this.ctx.harness.ready) return false;
    const target=restartTarget(location.href,cacheEpoch(),manual);
    if (!target) return false;
    const next=new URL(target);
    const stamp=Number(next.searchParams.get('glRestart'));
    const run=this.capture?this.capture():this.pending?.run??null;
    const handoff=visitFragment(this.ctx,{backend:device,tier:this.installed,stamp,run});
    if (!handoff) return false;
    next.hash=handoff;
    if (next.hash!==handoff) return false;
    this.sent=true;
    try {
      location.replace(next.href);
      return true;
    } catch {
      this.sent=false;
      return false;
    }
  }

  lost(device:RendererHost['backend']):void {
    if (this.interrupted) return;
    this.interrupted=true;
    const {ctx}=this;
    ctx.loop.pause('graphics-reset');
    ctx.loop.stop();
    ctx.raw.releaseAll();
    // On ordinary origins let Kiln own persistence. On a blocked
    // origin these calls only write through its memory fallback.
    ctx.settings.save();
    ctx.store.set('bindings',ctx.actions.bindings());
    ctx.log.warn('render','Graphics device was reset. Rebuilding the district.');
    if (this.restart(device,false)) return;
    const button=document.getElementById('graphics-retry') as HTMLButtonElement|null;
    const panel=document.getElementById('graphics-disconnected');
    const note=document.getElementById('graphics-instruction');
    if (!button||!panel||!note) throw new Error('Missing graphics recovery surface.');
    // Releasing capture here is solely about reaching the button.
    // No renderer state is touched, even if native restore fires.
    if (document.pointerLockElement) {
      try {document.exitPointerLock();} catch { /* already released */ }
    }
    panel.hidden=false;
    button.addEventListener('click',()=>{
      button.disabled=true;
      if (this.restart(device,true)) return;
      button.disabled=false;
      note.textContent='The browser could not reopen this run. Try again, or reload the page to start a new run.';
      button.focus({preventScroll:true});
    });
    button.focus({preventScroll:true});
    // Pause and menu handlers underneath the recovery panel must not
    // handle the same physical key, especially if they own focus still.
    window.addEventListener('keydown',event=>{
      if (event.ctrlKey||event.metaKey||event.altKey) return;
      event.stopImmediatePropagation();
      if (event.code!=='Enter'&&event.code!=='Space'&&event.code!=='Tab') return;
      event.preventDefault();
      button.focus({preventScroll:true});
      if (!event.repeat&&event.code!=='Tab') button.click();
    },true);
  }
}
