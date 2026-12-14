/** Test rig for Kiln captures only. Run on the local game page after it
 * is ready, before the unlock gesture. Do not bundle into the game.
 *
 * Audio is not inferred from commands, screen pixels or reported events.
 * The game creates its ordinary Web Audio graph, including all gain and
 * sidechain automation, 3D emitters, overlapping looping beds, limiter
 * and soft clipper. Chromium's native offline sink advances four 128-frame
 * quanta per 1/120 second while Chrome is otherwise blocked by capture.
 * With an ordinary real-time sink that delay loses every transient.
 */
export function armRecorder(ticks) {
  if (window.__mixClock) throw new Error('Capture already armed');
  const stride=512,hz=stride*120;
  const native=window.AudioContext;
  let clock=null,mode='running',start=0,rendered=null;
  let maxError=0,delayed=0,steps=0;
  const samples=ticks*stride;
  const advance=async ()=>{
    if (!clock) throw new Error('No audio context created by unlock');
    if (steps>=ticks) throw new Error('Audio capture exhausted at '+steps);
    start+=stride;
    const stop=clock.suspend(start/hz);
    if (!rendered) rendered=clock.startRendering();
    else await clock.resume();
    await stop;
    const error=clock.currentTime*hz-start;
    maxError=Math.max(maxError,Math.abs(error));
    delayed+=+(Math.abs(error)>.0001);
    if (Math.abs(error)>.01) throw new Error('Web Audio quantum error: '+error+' samples');
    steps++;
  };
  const stats=()=>({native:clock instanceof OfflineAudioContext,hz,stride,steps,ticks,samples,
    emitted:start,maxError,delayed,seconds:clock?.currentTime??-1,mode});
  const finish=async ()=>{
    if (!rendered||steps!==ticks) throw new Error('Expected '+ticks+' audio steps; received '+steps);
    await clock.resume();
    const buffer=await rendered;
    const channels=[buffer.getChannelData(0),buffer.getChannelData(1)];
    let sum=0,peak=0,width=0;
    const pcm=new Int16Array(samples*2);
    for (let i=0,j=0;i<samples;i++) {
      const left=channels[0][i],right=channels[1][i];
      if (!Number.isFinite(left+right)) throw new Error('Non-finite PCM at '+i);
      peak=Math.max(peak,Math.abs(left),Math.abs(right));
      sum+=left*left+right*right;
      width+=(left-right)**2;
      pcm[j++]=Math.round(Math.min(1,Math.max(-1,left))*32767);
      pcm[j++]=Math.round(Math.min(1,Math.max(-1,right))*32767);
    }
    const bytes=new Uint8Array(pcm.buffer);
    window.__mixBytes=(from,length)=>{
      const end=Math.min(from+length,bytes.byteLength);
      let result='';
      for (let i=from;i<end;i+=24576)
        result+=btoa(String.fromCharCode(...bytes.subarray(i,Math.min(end,i+24576))));
      return result;
    };
    return {...stats(),peak,rms:Math.sqrt(sum/(2*samples)),side:Math.sqrt(width/samples),bytes:bytes.byteLength};
  };
  window.__mixClock={advance,stats,finish};
  window.AudioContext=function NativeRecordContext() {
    if (clock) throw new Error('Expected only the Kiln game context');
    window.AudioContext=native;
    clock=new OfflineAudioContext(2,samples+stride,hz);
    // OfflineAudioContext.suspend(time) is a frame fence, not the user's
    // pause gesture. Only the capture controller owns these transport
    // methods. Browser native nodes and their connections stay untouched.
    return new Proxy(clock,{get(object,name) {
      if (name==='state') return mode;
      if (name==='suspend') return async ()=>{mode='suspended';};
      if (name==='resume') return async ()=>{mode='running';};
      if (name==='close') return async ()=>{mode='closed';};
      const value=Reflect.get(object,name,object);
      return typeof value==='function'?value.bind(object):value;
    }});
  };
}
