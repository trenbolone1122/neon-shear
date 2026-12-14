/**
 * Do not ask for an adapter, guess from FPS or create a second GL
 * context. The caller inspects the selected renderer once at boot.
 * No mesh / surface request should be scheduled while this is open.
 */
export function confirmSoftware(doc:Document):Promise<void> {
  const root=doc.getElementById('kiln-boot');
  const panel=doc.getElementById('software-notice');
  const button=doc.getElementById('software-continue');
  if (!root||!panel||!button) return Promise.resolve();
  const win=doc.defaultView;
  const cover=[...root.querySelectorAll<HTMLElement>(
    '.loader,.load-label,[data-assets],[data-note]')].filter(element=>!element.hidden);
  for (const child of cover) child.hidden=true;
  root.setAttribute('aria-busy','false');
  panel.hidden=false;
  return new Promise(resolve=>{
    let done=false;
    const capture={capture:true} as const;
    const finish=()=>{
      if (done) return;
      done=true;
      win?.removeEventListener('keydown',activate,capture);
      button.removeEventListener('click',finish);
      button.blur();
      panel.hidden=true;
      for (const child of cover) child.hidden=false;
      root.setAttribute('aria-busy','true');
      resolve();
    };
    const activate=(e:KeyboardEvent)=>{
      if (e.ctrlKey||e.altKey||e.metaKey) return;
      // Focus the GPU instructions, not the risky action. Tab from
      // there must work even though the game normally reserves it.
      if (e.code==='Tab'&&!e.shiftKey&&doc.activeElement===panel) {
        e.preventDefault();
        e.stopPropagation();
        if (!e.repeat) button.focus({preventScroll:false});
        return;
      }
      if (e.code!=='Enter'&&e.code!=='Space') return;
      if (doc.activeElement!==button&&doc.activeElement!==panel) return;
      // Capture before RawInput reserves the Space key.
      e.preventDefault();
      e.stopPropagation();
      if (!e.repeat&&doc.activeElement===button) finish();
    };
    button.addEventListener('click',finish);
    win?.addEventListener('keydown',activate,capture);
    panel.focus({preventScroll:true});
  });
}
