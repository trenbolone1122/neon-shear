import {attrWriter,textWriter,type AssetProgress} from 'kiln-engine';

const integer=new Intl.NumberFormat('en-US',{maximumFractionDigits:0});

/** Each expect() can announce another batch. A complete batch is not a
 * complete boot. Kiln's monotonic fraction intentionally has a history,
 * and totalBytes may contain estimates; neither is the transfer counter.
 * These labels count packaged asset bytes as received by Kiln, before
 * a game worker unwraps a compressed model. They include its envelope
 * but not HTTP overhead, requests for the index or any expanded buffers.
 * A cached part counts once and a retried part replaces its own total. */
export function transferText(progress:AssetProgress) {
  const {loadedBytes,filesDone,filesTotal,totalBytes,unknownFiles}=progress;
  const exact=filesTotal>0&&unknownFiles===0;
  const bytes=integer.format(loadedBytes)+(loadedBytes===1?' byte':' bytes');
  const done=integer.format(filesDone);
  const total=integer.format(filesTotal);
  return {
    payload:filesTotal?bytes+' loaded':'',
    files:filesTotal?done+' / '+total+(filesTotal===1?' file':' files'):'',
    // Unlike the whole-game setup bar, the announced data set is allowed
    // to grow. Expose the denominator only if every current size is known.
    registered:exact?String(totalBytes):null,
    hint:(exact?
      bytes+' loaded. '+integer.format(totalBytes)+' bytes registered so far.':
      bytes+' loaded. Some file sizes are still being determined.')+
      ' Counts game files before unpacking, including files loaded from cache.',
  };
}

/** Observe the engine's own stage text, without polling or a second
 * animation loop. Screen readers get sparse phase announcements rather
 * than a new live-region utterance for every split mesh chunk. */
export function attachLoading(doc:Document) {
  const require=<T extends HTMLElement=HTMLElement>(query:string):T=>{
    const el=doc.querySelector<T>('#kiln-boot '+query);
    if (!el) throw new Error('Missing boot display: '+query);
    return el;
  };
  const section=doc.getElementById('kiln-boot');
  if (!section) throw new Error('Missing boot screen.');
  const bar=require('.loader');
  const label=require('[data-label]');
  const percent=require('[data-percent]');
  const assets=require('[data-assets]');
  const payload=textWriter(require('[data-loaded]'));
  const files=textWriter(require('[data-files]'));
  const value=attrWriter(bar,'aria-valuenow');
  const status=attrWriter(bar,'aria-valuetext');
  const loaded=attrWriter(assets,'data-bytes');
  const registered=attrWriter(assets,'data-registered');
  const announced=attrWriter(assets,'data-announced');
  const done=attrWriter(assets,'data-complete');
  const hint=attrWriter(assets,'title');
  const phase=()=>{
    const n=Number.parseInt(percent.textContent??'',10);
    if (!Number.isFinite(n)) return;
    value(String(n));
    status((label.textContent??'Setup')+', '+n+'%');
  };
  const tracker=new MutationObserver(phase);
  for (const target of [label,percent]) {
    tracker.observe(target,{childList:true,characterData:true,subtree:true});
  }
  phase();
  const update=(progress:AssetProgress)=>{
    const report=transferText(progress);
    payload(report.payload);
    files(report.files);
    loaded(String(progress.loadedBytes));
    announced(String(progress.filesTotal));
    done(String(progress.filesDone));
    registered(report.registered);
    hint(report.hint);
  };
  return {
    update,
    ready(progress:AssetProgress) {
      update(progress);
      section.setAttribute('aria-busy','false');
    },
    dispose() {
      phase();
      tracker.disconnect();
    },
  };
}
