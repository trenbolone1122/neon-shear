import {Rng} from 'kiln-engine';
import {peak,type AudioEngine,type Voice} from 'kiln-engine/audio';
import {rate,tau,attack,pulse,synth} from './foley';
import {clamp} from '../player/math';

/** "Low Head", an original 16-bar district cue in E-flat minor.
 * At 128 bpm the 48 kHz grid is integer-exact even at sixteenths. All
 * three stereo stems have the same phase and wrap at the same sample.
 * Velocity and alert state crossfade the arrangement, not the transport;
 * a fast chain cannot restart the song or put the drums a beat ahead. */
export const BEAT=22500;
const step=BEAT/4;
const bar=step*16;
export const BARS=16;
export const span=BARS*bar;
export const arrangement=['score/tide','score/current','score/breach'] as const;
export type Stem=typeof arrangement[number];
export type Stereo=[Float32Array,Float32Array];
const midi=(key:number)=>440*Math.pow(2,(key-69)/12);
const lut=new Float32Array(8193);
for (let i=0;i<lut.length;i++) lut[i]=Math.sin(tau*i/8192);
function wave(cycles:number):number {
  const raw=cycles*8192;
  const k=Math.floor(raw);
  const i=k&8191;
  return lut[i]+(lut[i+1]-lut[i])*(raw-k);
}
function fade(t:number,a:number,b:number):number {
  const x=clamp((t-a)/(b-a),0,1);
  return x*x*(3-2*x);
}

const changes:readonly (readonly number[])[]=[
  [27,51,58,61,65,66], [35,47,54,58,61,63], [30,54,61,65,68,70], [25,49,56,61,66,68],
  [27,51,58,61,65,66], [35,47,54,58,61,63], [32,44,51,54,58,63], [25,49,56,59,63,65],
];

/** Write events onto a circular master. Attacks are never faded down at
 * the seam: tails that belong at tick zero are added to the first block.
 * A small set of cross-channel taps substitutes for an ever-running
 * convolution node. Feed-forward taps have identical decay every pass. */
class Reel {
  readonly left=new Float32Array(span);
  readonly right=new Float32Array(span);
  add(tick:number,take:Float32Array,gain:number,pan=0):void {
    const l=gain*Math.sqrt(.5-.5*pan);
    const r=gain*Math.sqrt(.5+.5*pan);
    let index=(Math.round(tick*step)+span)%span;
    for (let i=0;i<take.length;i++) {
      const v=take[i];
      this.left[index]+=v*l;
      this.right[index]+=v*r;
      if (++index===span) index=0;
    }
  }

  master(level:number,diffusion:number,pump:number):Stereo {
    const out:Stereo=[new Float32Array(span),new Float32Array(span)];
    const l=this.left,r=this.right;
    const a=step*3,b=step*5,c=step*8;
    for (let i=0;i<span;i++) {
      const swell=1-pump*(1-fade(i%BEAT,620,BEAT*.64));
      const tapL=r[(span+i-a)%span]*.613+l[(span+i-b)%span]*.309+r[(span+i-c)%span]*.164;
      const tapR=l[(span+i-a-183)%span]*.359+r[(span+i-b+47)%span]*.51+l[(span+i-c+17)%span]*.2;
      out[0][i]=Math.tanh((l[i]+diffusion*tapL)*swell);
      out[1][i]=Math.tanh((r[i]+diffusion*tapR)*swell);
    }
    const scale=level/Math.max(peak(out),.0001);
    for (let i=0;i<span;i++) {out[0][i]*=scale;out[1][i]*=scale;}
    return out;
  }
}

/** A wavetable voice with slow non-unison sidebands. Each note is
 * calculated once per instrument and recorded at its native frequency.
 * A fixed loop over scale degrees would transpose the attack envelope and
 * produce a row of identical, phase-locked oscillators. */
function mist(key:number):Float32Array {
  const data=new Float32Array(2*bar+42120);
  const f=midi(key);
  const drift=key*1.043;
  for (let i=0;i<data.length;i++) {
    const t=i/rate;
    const carrier=f*t;
    const slow=wave(.231*t+drift);
    const colour=.72+.25*wave(.397*t+drift*.7);
    const body=wave(carrier+.041*slow)+.753*wave(carrier*.99729+drift+.041*wave(.474*t));
    const octave=wave(carrier*2.00117+.16*slow);
    const fifth=wave(carrier*2.99861+.132*slow+.09*wave(.777*t));
    const env=fade(i,0,10700+key*127)*(1-fade(i,2*bar-16713,data.length-1));
    data[i]=env*colour*(body*.537+octave*.217+fifth*.088);
  }
  return data;
}

function sub(key:number,long:boolean):Float32Array {
  const data=new Float32Array(Math.round(step*(long?3.412:1.828)));
  const hz=midi(key);
  for (let i=0;i<data.length;i++) {
    const t=i/rate;
    const decay=pulse(t,.086);
    const phase=hz*t+.12*attack(t,.021);
    const resonator=wave(2*phase+.46*decay*wave(3*phase));
    const grind=wave(phase+.123*resonator)+.204*wave(phase*2.007)+
      (.26+.192*decay)*wave(phase*3.001)+decay*.228*wave(phase*5);
    const env=fade(i,0,319)*(1-fade(i,data.length*.63,data.length-1));
    data[i]=env*(.395*wave(phase)+.472*Math.tanh(grind*(1.33+.54*decay)));
  }
  return data;
}

function wire(key:number,open:boolean):Float32Array {
  const time=open?1.73:.364;
  const data=new Float32Array(Math.round(rate*time));
  const f=midi(key);
  for (let i=0;i<data.length;i++) {
    const t=i/rate;
    const bright=pulse(t,open?.092:.038);
    const phase=f*t+.0057*wave((4.79+key*.001)*t);
    const mallet=wave(phase+.293*bright*wave(2.37*phase));
    const glass=wave(phase*2.006)+.64*wave(phase*3.014)+.319*wave(phase*5.13);
    const env=fade(i,0,open?191:97)*pulse(t,open?.419:.082)*(1-fade(t,time-.061,time));
    data[i]=(mallet+.42*wave(phase*.9985)+(.116+.207*bright)*glass)*env*.683;
  }
  return data;
}

function tide():Stereo {
  const tape=new Reel();
  const choir=new Map<number,Float32Array>();
  const strings=new Map<number,Float32Array>();
  for (let section=0;section<changes.length;section++) {
    const keys=changes[section];
    for (let voice=1;voice<keys.length;voice++) {
      const key=keys[voice];
      if (!choir.has(key)) choir.set(key,mist(key));
      const direction=voice%2?-1:1;
      const pan=voice===1?-.104:direction*(.17+.108*voice);
      tape.add(section*32-.85+voice*.186,choir.get(key)!,voice<3?.198:.119,pan);
    }
  }
  // Top line: the second eight answers the first a fourth lower. The
  // spaces between phrases make room for the near-field inspection.
  const lead:ReadonlyArray<readonly [number,number,number,number]>=[
    [3,77,.116,-.28],[6,75,.147,.27],[14,70,.189,.011],[23,73,.095,-.27],
    [39,70,.134,-.18],[50,66,.138,.34],[55,68,.135,.07],[59,70,.173,-.2],
    [70,77,.116,.26],[73,78,.137,.06],[82,75,.145,-.22],[86,73,.164,.093],
    [102,68,.184,.16],[113,66,.098,-.32],[122,65,.117,-.22],
    [131,70,.171,.21],[134,68,.105,-.21],[140,66,.138,.218],[147,65,.124,.39],
    [153,63,.161,-.17],[171,66,.119,.04],[177,70,.121,-.14],[188,73,.115,-.25],
    [196,75,.165,.21],[199,73,.147,-.006],[208,70,.176,-.28],[219,68,.144,.26],
    [228,66,.142,.17],[234,65,.157,-.32],[242,63,.177,-.19],[251,70,.109,.36],
  ];
  for (const [tick,key,gain,pan] of lead) {
    if (!strings.has(key)) strings.set(key,wire(key,true));
    tape.add(tick,strings.get(key)!,gain,pan);
  }
  return tape.master(.687,.622,.16);
}

function current():Stereo {
  const tape=new Reel();
  const bass=new Map<number,Float32Array>();
  const low=synth(.514,43127,(t,g,l,b,h)=>{
    const tone=wave(49.098*t+3.78*attack(t,.023)+1.497*attack(t,.0047));
    return (tone*.819+l*.294)*pulse(t,.121)+
      (b*.592+h*.421+g*.097)*pulse(t,.0056)+wave(99*t)*pulse(t,.054)*.17;
  });
  const rim=synth(.34,43128,(t,g,l,b,h)=>{
    const comb=pulse(t,.017)+.7*pulse(t-.012,.009)+.44*pulse(t-.029,.014);
    return wave(197*t+1.327*attack(t,.017))*pulse(t,.064)*.431+
      (g*.198+b*.67+h*.342+l*.369)*comb+(b*.427+h*.13)*attack(t,.007)*pulse(t,.078);
  });
  const mesh=synth(.133,43129,(t,g,l,b,h)=>(g*.165+l*.247+h*.732+b*.173)*
    (.87+.13*wave(681*t))*pulse(t,.022)+wave(6423*t)*.121*pulse(t,.012));
  const fill=synth(.432,43130,(t,g,l,b,h)=>wave(102*t+3.217*attack(t,.054))*pulse(t,.089)*.455+
    (h*.319+b*.614+g*.21+l*.69)*pulse(t,.027));

  for (let i=0;i<BARS;i++) {
    const off=i*16;
    const key=changes[i>>1][0];
    const end=i%4===3;
    const beats=i%2===0?[0,6,8,14]:end?[0,5,8,10,15]:[0,3,8,11,14];
    for (const t of beats) tape.add(off+t,low,(t===0||t===8)?.734:.537);
    tape.add(off+4.033,rim,.36,-.069);
    tape.add(off+12.021,rim,.427,.071);
    if (end) {
      tape.add(off+13.06,fill,.287,-.27);
      tape.add(off+14.05,fill,.314,.22);
      tape.add(off+15.02,rim,.217,-.24);
    } else tape.add(off+10.067,rim,.09,.32);
    for (let j=0;j<8;j++) tape.add(off+j*2+(j%2?.057:0),mesh,j%2?.14:.065,j%2?-.27:.22);
    const phrase=i%2===0?[0,3,5,8,11,14]:[0,2,5,7,10,13];
    for (let j=0;j<phrase.length;j++) {
      const tick=phrase[j];
      const pitch=key+(i%2===0&&j===2?12:j===5?7:0);
      const wide=phrase[j+1]-tick>2;
      const id=pitch*2+Number(wide);
      if (!bass.has(id)) bass.set(id,sub(pitch,wide));
      const offset=tick%4===0?.583:.048;
      tape.add(off+tick+offset,bass.get(id)!,j%2?.315:.374);
    }
  }
  return tape.master(.864,.031,0);
}

function breach():Stereo {
  const tape=new Reel();
  const notes=new Map<number,Float32Array>();
  const scatter=new Rng(35367);
  const brush=synth(.281,44166,(t,g,l,b,h)=>((b*.392+h*.68+g*.109)*(.78+.211*wave(t*3961))
    +wave(3764*t)*.082+l*.181)*pulse(t,.039));
  const clap=synth(.551,44167,(t,g,l,b,h)=>{
    const triplet=pulse(t,.009)+pulse(t-.011,.009)+.862*pulse(t-.023,.009);
    const room=attack(t,.012)*pulse(t,.133);
    return (b*.891+h*.432+g*.234+l*.381)*triplet+(b*.548+l*.788+h*.199)*room+
      wave(311.127*t)*pulse(t,.033)*.201;
  });
  const rise=synth(1.91,44168,(t,g,l,b,h)=>{
    const slow=fade(t,0,1.827);
    const turn=wave(311*t+.0017*t*t+67*t*t);
    return slow*(l*.678+b*.342+h*.116+g*.056+turn*.059)*(.77+.21*wave(8.53333*t));
  });
  const pattern=[1,3,2,4,3,1,5,3,1,3,4,2,5,3,2,4];
  for (let i=0;i<BARS;i++) {
    const keys=changes[i>>1];
    const off=i*16;
    for (let j=0;j<16;j++) {
      const key=keys[pattern[(j+(i%4)*3)%16]]+(j%4===3?12:0);
      if (!notes.has(key)) notes.set(key,wire(key,false));
      if (!(i%4===3&&j>11)&&j!==4&&j!==12) {
        const level=j%4===0?.173:j%3===0?.179:.106;
        tape.add(off+j+(j%2?.056:0),notes.get(key)!,level,.476*wave((i*16+j)/18));
      }
      if (j%2) tape.add(off+j+.061,brush,.099+.051*scatter.next(),j%4===1?.41:-.42);
    }
    tape.add(off+4.04,clap,.451,.11);
    tape.add(off+12.014,clap,.512,-.09);
    if (i%4===3) {
      tape.add(off,rise,.296,i<8?.28:-.28);
      for (let n=0;n<5;n++) tape.add(off+13+n*.5,clap,.092+.043*n,(n-2)*.22);
    }
  }
  return tape.master(.787,.302,.21);
}

export function bounce(name:Stem):Stereo {
  switch (name) {
    case 'score/tide':return tide();
    case 'score/current':return current();
    case 'score/breach':return breach();
  }
}

/** Schedule once on the audio clock. If a browser ever invalidates a
 * voice, rejoin its siblings at the current phase with a short ramp. */
export class Score {
  private epoch=-1;
  private readonly voices:Array<Voice|null>=[null,null,null];
  private readonly gains=[-1,-1,-1];
  private restarts=0;
  private live=0;
  constructor(private readonly engine:AudioEngine) {
    for (const name of arrangement) engine.addSamples(name,bounce(name),rate,
      {bus:'music',priority:100,trim:false});
  }
  sync(speed:number,threat:number,inspect:boolean,alive:boolean):void {
    const s=this.engine;
    if (s.state!=='running'||s.isMuted||!s.ctx) return;
    if (this.epoch<0) this.epoch=s.ctx.currentTime+.095;
    this.live=0;
    for (let i=0;i<this.voices.length;i++) {
      let voice=this.voices[i];
      if (!voice?.playing) {
        const age=s.ctx.currentTime-this.epoch;
        voice=this.voices[i]=s.play(arrangement[i],{
          loop:true,volume:0,delay:Math.max(0,-age),offset:Math.max(0,age)%(span/rate),
        });
        this.restarts++;
        this.gains[i]=-1;
      }
      if (!voice.playing) continue;
      this.live++;
      const target=i===0?.393-.1*threat:i===1?.417*Math.max(speed*.87,threat):.344*threat;
      const level=target*(alive?1:.281)*(inspect?i===0?.85:.281:1);
      if (Math.abs(level-this.gains[i])<.004&&!(level===0&&this.gains[i]>0)) continue;
      voice.setVolume(level,level>this.gains[i]?.198:.412);
      this.gains[i]=level;
    }
  }
  reset():void {
    for (let i=0;i<this.voices.length;i++) {
      this.voices[i]?.stop(.085);
      this.voices[i]=null;
      this.gains[i]=-1;
    }
    this.live=0;
    this.epoch=-1;
  }
  state() {
    const time=this.epoch<0||!this.engine.ctx?0:Math.max(0,this.engine.ctx.currentTime-this.epoch);
    return {seconds:time%(span/rate),period:span/rate,stems:this.live,
      starts:this.restarts,levels:this.gains.map(x=>Math.max(0,x))};
  }
}
