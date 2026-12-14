import {createRendererHost as createHost,type RendererHost,type RendererHostOptions} from 'kiln-engine/render';
import {paint} from 'kiln-engine';
import {cacheEpoch} from '../perf/elapsed';

// A context restoration changes the GL object namespace. Re-fetching just
// the colour buffer extensions would still leave stale PMREM cubes, VAOs,
// texture handles, FBO attachments, depth state and compiled programs. A
// fresh document recreates the complete graph from CPU recipes. Navigation
// is bounded even in sandboxed hosts where *all* storage APIs can throw.
export const restartWindow=5*60*1000;
const retry='glRestart';

/** A physical document navigation, not a same-document fragment change.
 * All game flags survive. This single non-personal time mark is the
 * only guard that needs to outlive the reload. A malformed guard or a
 * clock set back cannot trigger an automatic cycle. */
export function restartTarget(current:string,now=cacheEpoch(),manual=false):string|null {
  let next:URL;
  try {next=new URL(current);} catch {return null;}
  if (!/^https?:$/.test(next.protocol)||!Number.isSafeInteger(now)||now<1) return null;
  const previous=next.searchParams.getAll(retry);
  const stamp=Number(previous[0]);
  if (!manual&&previous.length&&(previous.length!==1||!/^\d{12,16}$/.test(previous[0])||
      !Number.isSafeInteger(stamp)||stamp<1||now-stamp<restartWindow)) return null;
  // A new marker always changes the actual URL, even on a very fast
  // manual retry. URLSearchParams preserves duplicate unrelated flags.
  next.searchParams.set(retry,String(stamp===now?now+1:now));
  return next.href;
}

type Device=RendererHost['backend'];
export interface RecoverableOptions extends RendererHostOptions {
  recover?(backend:Device):void;
}
export async function createRendererHost(options:RecoverableOptions):Promise<RendererHost> {
  let active=true,notified=false,device:Device|undefined;
  // Chromium can accept the first GL context and lose it immediately
  // while the GPU process is still bringing up the command buffer.
  // One readiness request only; this never opens a device or a probe
  // GL context. Absent or blocked WebGPU yields two presentation
  // boundaries instead. The selected renderer remains forced WebGL2.
  if (options.forceWebGL&&typeof navigator!=='undefined') {
    const gpu=(navigator as unknown as {gpu?:{
      requestAdapter(options:{powerPreference:string}):Promise<unknown>;
    }}).gpu;
    let primed=false;
    if (gpu) {
      let alarm:ReturnType<typeof setTimeout>|undefined;
      try {
        primed=!!await Promise.race([
          gpu.requestAdapter({powerPreference:'high-performance'}),
          new Promise<null>(resolve=>{alarm=setTimeout(()=>resolve(null),5000);}), // kiln-allow: pre-init browser deadline, no simulation
        ]);
      } catch { /* the browser may expose WebGL2 but no WebGPU adapter */ }
      finally {if (alarm!==undefined) clearTimeout(alarm);}
    }
    if (!primed) await paint();
  }
  const host=await createHost({
    ...options,
    onLost(message) {
      if (!active||notified) return;
      notified=true;
      const current=device??(options.forceWebGL||/WebGL/i.test(message)?'webgl2':'webgpu');
      if (options.recover) {
        try {options.recover(current);return;}
        catch { /* fall through to Kiln's own stop screen */ }
      } else if(current==='webgl2'&&typeof window!=='undefined') {
        // Dev pages have no live campaign to restore. Preserve their
        // existing startup guard without importing the game interface.
        const url=restartTarget(window.location.href);
        if(url) {
          try {
            window.location.replace(url);
            return;
          } catch { /* A host can forbid even a same-frame navigation. */ }
        }
      }
      options.onLost?.(message);
    },
  });
  device=host.backend;
  const dispose=host.dispose.bind(host);
  host.dispose=()=>{
    active=false; // backend.dispose() may explicitly lose its own context
    dispose();
  };
  return host;
}
