/**
 * The boot choice and the currently highlighted menu item are separate.
 * Changing a tier can replace shadow attachments, arrays and pipelines.
 * Never mutate one of these resources under an active render graph.
 * A menu may save the pending item and restart, or restore requested.
 */
export const qualitySetting={
  type:'enum', default:'auto', options:['auto','ultra','high','medium','low'],
  label:'Graphics quality',group:'Display',
} as const;
export type GraphicsRequest=typeof qualitySetting.options[number];
export type GraphicsTier=Exclude<GraphicsRequest,'auto'>;

export function parseTier(raw:unknown):GraphicsRequest {
  switch (raw) {
    case 'ultra': case 'high': case 'medium': case 'low': return raw;
    default: return 'auto';
  }
}

export interface QualityStatus {
  /** Installed render graph, immutable until the next game boot. */
  readonly tier:GraphicsTier;
  /** Saved menu setting when this render graph was constructed. */
  readonly requested:GraphicsRequest;
  /** Value to save, not an instruction to rebuild live resources. */
  readonly selected:GraphicsRequest;
  readonly reason:string;
  readonly pending:boolean;
}

export class QualitySession {
  private selection:GraphicsRequest;
  private current:QualityStatus;
  constructor(readonly requested:GraphicsRequest,readonly tier:GraphicsTier,readonly reason:string) {
    this.selection=requested;
    this.current=this.describe();
  }
  private describe():QualityStatus {
    const pending=this.selection!==this.requested;
    return Object.freeze({
      tier:this.tier,requested:this.requested,selected:this.selection,pending,
      reason:pending?'Restart to apply graphics quality.':this.reason,
    });
  }
  select(raw:unknown):void {
    const chosen=parseTier(raw);
    if (chosen===this.selection) return;
    this.selection=chosen;
    this.current=this.describe();
  }
  read():QualityStatus { return this.current; }
}

// Other entry points (inspector, world studio) have no settings panel or
// startup benchmark. A read here never triggers an adapter or GPU probe.
let active:QualitySession|undefined;
const standalone=new QualitySession('auto','ultra','Studio view.');
export function readQuality():QualityStatus { return (active??standalone).read(); }
export function installedTier(fallback:GraphicsTier):GraphicsTier {
  return active?.read().tier??fallback;
}

interface Choices {
  get(name:string):unknown;
  onChange(listener:(name:string,value:unknown)=>void):()=>void;
}

/** Install after the first-load probe, before constructing the menu.
 * Kiln dispatches changes to this listener before the UI. A dispose from
 * an older session must never release a newer session's choice. */
export function announceQuality(settings:Choices,tier:GraphicsTier,reason:string):()=>void {
  const session=new QualitySession(parseTier(settings.get('quality')),tier,reason);
  active=session;
  const stop=settings.onChange((name,value)=>{
    if(name==='quality') session.select(value);
  });
  return ()=>{
    stop();
    if(active===session) active=undefined;
  };
}
