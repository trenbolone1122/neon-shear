import { AudioEngine,makeSeamlessLoop,normalize,type PlayOptions,type Voice } from 'kiln-engine/audio';
import { Rng,type GameContext } from 'kiln-engine';
import type { MotionEvent } from '../viewmodel/motion';
import type { Vec3 } from '../shared/contracts';

export const rate=48000;
export const tau=Math.PI*2;
export const attack=(time:number,duration:number)=>1-Math.exp(-Math.max(0,time)/duration);
export const pulse=(time:number,decay:number)=>time<0?0:Math.exp(-time/decay);

/** Small deterministic mono bank. Timbre is baked once at boot; the clip
 * event carries pitch, gain and position. No asset or network dependency. */
export type Sample=(t:number,n:number,low:number,band:number,air:number)=>number;
export type Bank=ReadonlyArray<readonly [name:string,seconds:number,volume:number,sample:Sample,
  priority?:number,interval?:number,bus?:string,loopSeam?:number]>;
export function synth(seconds:number,seed:number,f:Sample):Float32Array {
  const count=Math.round(rate*seconds);
  const pcm=new Float32Array(count);
  const random=new Rng(seed);
  let low=0,mid=0,high=0,previous=0,dc=0,peak=.001;
  for (let i=0;i<count;i++) {
    const t=i/rate;
    const grain=random.next()*2-1;
    low+=(grain-low)*.039;
    mid+=(grain-mid)*.221;
    high+=(grain-high)*.741;
    const v=f(t,grain,low,mid-low,high-mid);
    dc=.996*dc+v-previous;
    previous=v;
    const a=Math.tanh(dc*1.23)*Math.min(1,i/28,(count-i-1)/420);
    pcm[i]=a;
    peak=Math.max(peak,Math.abs(a));
  }
  for (let i=0;i<count;i++) pcm[i]*=.862/peak;
  return pcm;
}

export function ring(t:number,grain:number,_l:number,_b:number,air:number):number {
  // Closely spaced inharmonic modes create a slow beating tail. The contact
  // transient is very short compared with the room decay.
  const a=Math.sin(tau*(1054*t+.037*Math.sin(18*t)));
  const b=Math.sin(tau*1060.5*t+.46);
  const c=Math.sin(tau*2418.4*t+1.84);
  const d=Math.sin(tau*4174.3*t+1.134);
  const e=Math.sin(tau*5972.7*t+.292);
  const bright=(a*.29+b*.251)*pulse(t,.45)+c*.217*pulse(t,.289)
    +d*.161*pulse(t,.216)+e*.069*pulse(t,.128);
  return bright*attack(t,.0035)+(air*.74+grain*.12)*pulse(t,.022);
}

export function rush(t:number,_g:number,low:number,mid:number,air:number):number {
  const pass=Math.exp(-((t-.133)**2)/.0071);
  const tail=pulse(t-.151,.085)*attack(t-.151,.018);
  const doppler=Math.sin(tau*(557*t-470*t*t+.017*Math.sin(36*t)));
  const fundamental=Math.sin(tau*(196*t-130*t*t));
  const onset=attack(t,.035);
  return onset*((low*1.67+mid*.57+air*.217*pass+fundamental*.059)*pass+
    (low*.81+mid*.277+air*.168)*tail+doppler*.039*pass*pass);
}

export function grip(t:number,grain:number,low:number,mid:number,air:number):number {
  const click=pulse(t,.009)+.63*pulse(t-.018,.006)+.38*pulse(t-.039,.011);
  const pad=pulse(t,.034)+.385*pulse(t-.058,.026);
  const flex=Math.sin(tau*(142*t+257*t*t));
  return click*(air*.891+mid*.58+grain*.2)+pad*(low*1.4+flex*.248+mid*.43);
}

function cloth(t:number,_g:number,low:number,band:number,air:number):number {
  const scuff=Math.sin(tau*(35*t+97*t*t))*.22+.74;
  const env=attack(t,.032)*pulse(t,.128)+attack(t-.101,.011)*pulse(t-.101,.061)*.687;
  return (low*.42+band*.632+air*.38)*env*scuff;
}

function trace(t:number,_g:number,low:number,band:number,air:number):number {
  const rise=attack(t,.034)*Math.min(1,(.842-t)*6);
  const brush=.715+.113*Math.sin(17*t)+.27*Math.sin(tau*(48*t+17*t*t));
  const tone=Math.sin(tau*(1317*t+58*t*t+.015*Math.sin(199*t)));
  const overtone=Math.sin(tau*(2923*t+61*t*t)+.08*Math.sin(128*t));
  return (air*.361+low*.085+band*.391+tone*.079+overtone*.021)*rise*brush;
}

function catchSound(t:number,g:number,l:number,b:number,a:number):number {
  return 1.08*grip(t,g,l,b,a)+(Math.sin(tau*(116*t-91*t*t))*.392+l*.92)*pulse(t,.068)
    +ring(t,g,l,b,a)*.143;
}

function slip(t:number,g:number,l:number,b:number,a:number):number {
  return cloth(t,g,l,b,a)*.59+grip(t,g,l,b,a)*.493+
    Math.sin(tau*(1339*t+1984*t*t))*.096*attack(t,.009)*pulse(t,.058);
}

/** Subtle membrane pressure keyed independently of the audible metal.
 * The same animation marker may also pulse the guard light. */
function touch(t:number,_g:number,l:number,b:number):number {
  return (Math.sin(tau*(61*t+2.1*attack(t,.021)))*.35+l*.46+b*.092)*
    attack(t,.0018)*pulse(t,.042);
}

export const handBank:Bank=[
  ['ring',1.819,.277,ring],['whoosh',.534,.502,rush],['grip',.229,.331,grip],
  ['cloth',.452,.288,cloth],['trace',.842,.137,trace],['release',.411,.376,slip],
  ['catch',.716,.538,catchSound,38],['pulse',.235,.087,touch,23],
];

export class Foley {
  readonly sound:AudioEngine;
  readonly random:Rng;
  private emitted=0;
  private voiced=0;
  private last='';
  private master=0;
  private readonly options:PlayOptions={};
  private readonly volumes:Record<string,number>={};
  private readonly counts:Record<string,number>={};

  constructor(ctx:GameContext<any,any,any>) {
    this.sound=ctx.scope.add(new AudioEngine({
      buses:['music','ambient','sfx','motion','signal','steps'],
      maxVoices:44,perSound:4,perBus:{sfx:24,motion:5,music:3,ambient:8,signal:4,steps:5},
    }),'audio/foley');
    this.random=ctx.rng.fork('mix/variation');
    this.sound.random=()=>this.random.next();
    this.register(handBank,188127);
    this.sound.setMuted(!!ctx.flags.mute);
    ctx.scope.add(this.sound.installUnlock(window),'audio/gesture');
    ctx.scope.listen(document,'visibilitychange',()=>{
      if (document.hidden) void this.sound.suspend();
      else void this.sound.resume();
    });
    const gain=Number(ctx.settings.get('volume'));
    this.master=Number.isFinite(gain)?gain:.76;
    this.sound.setMasterGain(this.master);
    ctx.scope.add(ctx.settings.onChange((name,value)=>{
      if (name==='volume') this.sound.setMasterGain(this.master=Number(value));
    }),'audio/volume');
  }

  register(bank:Bank,seed:number):void {
    for (const [name,seconds,volume,sample,priority=27,interval=.017,bus='sfx',seam=0] of bank) {
      if (this.sound.has(name)) throw new Error('Duplicate cue: '+name);
      const pcm=[synth(seconds,seed++,sample)];
      const frames=seam?normalize(makeSeamlessLoop(pcm,rate,seam),.862):pcm;
      this.sound.addSamples(name,frames,rate,{minInterval:interval,bus,priority});
      this.volumes[name]=volume;
      this.counts[name]=0;
    }
  }

  /** The position object may come from a ring-backed event. AudioEngine
   * copies its components synchronously; no emitter retains that object. */
  play(name:string,volume=1,pitch=1,pan=0,at?:Vec3,range=4,sustain=false):Voice|null {
    if (!this.sound.has(name)) return null;
    this.emitted++;
    // A pressure sub-layer may share the exact authored time of a ring,
    // grip or catch. Keep that foreground cue in the inspection readout.
    if (name!=='pulse') this.last=name;
    this.counts[name]=(this.counts[name]??0)+1;
    this.options.volume=(this.volumes[name]??1)*volume;
    this.options.rate=pitch;
    this.options.pan=pan;
    this.options.position=at;
    this.options.refDistance=range;
    this.options.maxDistance=64;
    this.options.rolloff=1.11;
    this.options.loop=sustain;
    this.options.fadeIn=sustain?.052:0;
    const voice=this.sound.isMuted?null:this.sound.play(name,this.options);
    if (voice?.id) this.voiced++;
    this.options.position=undefined;
    return voice?.id?voice:null;
  }

  cue(event:MotionEvent):void {
    this.play(event.name,event.volume,event.rate,event.pan);
  }

  state() {
    return {...this.sound.stats(),events:this.emitted,voiced:this.voiced,last:this.last,
      master:this.master,muted:this.sound.isMuted,counts:{...this.counts}};
  }
}
