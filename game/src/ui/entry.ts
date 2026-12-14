/**
 * The district can be drawn before all of its first encounter can
 * fight. Keep this policy at the menu, not in motion, enemy logic or
 * the simulation clock. We use the Director's own, read-only arena(0).
 *
 * arena.ready is latched by Director.admit on fixed ticks. Those ticks
 * are deliberately suspended by the title. Stances for the first plaza
 * already exist at boot; their kit receives the live combatReady bit
 * after section binding, upload and rehearsal, even while paused.
 * describe().spawns[i].combatReady is the real Post.armed getter,
 * covering that bit AND the actual visible stance and arrival blend.
 * Do not infer readiness from a transfer percentage, file count, role
 * list, spare pool slot, draw call or a number of elapsed frames.
 */
export const firstPlazaDeadline=45000;

type Reason='unopened'|'waiting'|'resident'|'staged'|'timeout';
type Status=Readonly<{reason:Reason;enabled:boolean;armed:number;total:number}>;

function record(value:unknown):value is Record<string,unknown> {
  return value!==null&&typeof value==='object';
}

/** Validate the entire list; the first plaza's layout is not a role
 * count. Two posts can share a kit. A missing or empty reply cannot
 * produce an accidental true result from Array.every on an empty list. */
export function firstPlazaStatus(value:unknown) {
  const absent={armed:0,total:0,resident:false};
  if (!record(value)||value.id!==0||!Array.isArray(value.spawns)||!value.spawns.length)
    return absent;
  let armed=0;
  const ids=new Set<number>();
  for (const post of value.spawns) {
    if (!record(post)||typeof post.id!=='number'||!Number.isSafeInteger(post.id)||ids.has(post.id))
      return absent;
    ids.add(post.id);
    if (post.visibleReady===true&&post.combatReady===true) armed++;
  }
  return {armed,total:value.spawns.length,resident:value.ready===true};
}

/** One-way latch. Start the wall deadline on the first interactive
 * title frame, not before shader warmup. Reads have no side effects,
 * so QA, screen readers, clicks and pause cannot advance the timeout.
 * A ready observation wins even on the exact deadline frame. */
export class FirstPlaza {
  private since:number|null=null;
  private current:Status={reason:'unopened',enabled:false,armed:0,total:0};

  get status():Status {return this.current;}

  sample(value:unknown,interactive:boolean,now:number):Status {
    if (this.current.enabled) return this.current;
    if (interactive&&this.since===null&&Number.isFinite(now)) this.since=now;
    const {armed,total,resident}=firstPlazaStatus(value);
    const expired=interactive&&this.since!==null&&Number.isFinite(now)&&now-this.since>=firstPlazaDeadline;
    const reason:Reason=resident?'resident':total>0&&armed===total?'staged':expired?'timeout':'waiting';
    if (reason!==this.current.reason||armed!==this.current.armed||total!==this.current.total) {
      this.current={reason,armed,total,enabled:reason!=='waiting'};
    }
    return this.current;
  }
}

type TitleNodes={
  start:HTMLButtonElement;
  brief:HTMLElement;
};

/** Reuse the brief's existing space. Tie both the GPU notice and the
 * progress sentence to the same button without losing either label.
 * Native disabled handles the mouse and touch; the caller applies the
 * very same latch to controller, keyboard and command entry. There is
 * no deferred click: a new gesture is always needed after an unlock.
 */
export class EntryProgress {
  private readonly latch=new FirstPlaza();
  private readonly copy:string;
  private readonly linked:string|null;
  private rendered:Status|null=null;

  constructor(private readonly nodes:TitleNodes,private readonly arena:()=>unknown,
    private readonly wall:()=>number) {
    this.copy=nodes.brief.textContent??'';
    this.linked=nodes.start.getAttribute('aria-describedby');
  }
  get status():Status {return this.latch.status;}
  get canStart():boolean {return this.status.enabled&&!this.nodes.start.disabled;}

  /** The stack initially places focus on the first enabled control.
   * Leaving it on Settings would let a stray Enter open a different
   * screen while the player still expects the primary action. */
  focusOnReveal():void {
    if (!this.canStart) this.nodes.brief.focus({preventScroll:true});
  }

  update(interactive:boolean,foreground:boolean):void {
    if (this.status.enabled) return;
    const state=this.latch.sample(this.arena(),interactive,this.wall());
    if (this.rendered===state) return;
    const {start,brief}=this.nodes;
    const restore=foreground&&brief.ownerDocument.activeElement===brief;
    const busy=!state.enabled;
    const timed=state.reason==='timeout';
    const text=busy?
      (state.total?'Preparing Ion Wharf. '+state.armed+' of '+state.total+' guards ready.':'Preparing Ion Wharf.'):
      timed?'Guards are still loading. You can enter now.':this.copy;
    if (brief.textContent!==text) brief.textContent=text;
    if (busy||timed) {
      const ids=[this.linked,brief.id].filter(Boolean).join(' ');
      if (start.getAttribute('aria-describedby')!==ids) start.setAttribute('aria-describedby',ids);
    } else if (this.linked) start.setAttribute('aria-describedby',this.linked);
    else start.removeAttribute('aria-describedby');
    if (busy) {
      start.disabled=true;
      start.setAttribute('aria-busy','true');
      brief.setAttribute('data-preparing','');
    } else {
      start.disabled=false;
      start.removeAttribute('aria-busy');
      brief.removeAttribute('data-preparing');
      // If the player chose Settings, don't steal focus. The stack
      // will give Start its usual focus when they leave that screen.
      if (restore) start.focus({preventScroll:true});
    }
    this.rendered=state;
  }
}
