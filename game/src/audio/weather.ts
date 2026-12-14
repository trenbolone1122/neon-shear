import {makeSeamlessLoop,type AudioEngine,type Voice} from 'kiln-engine/audio';
import {Layer,type AmbientEmitterSpot,type Vec3,type WorldApi} from '../shared/contracts';
import {point,up,subtract,clamp,range} from '../player/math';
import {Foley,rate,synth,tau,type Sample} from './foley';

const sin=(freq:number,t:number)=>Math.sin(t*tau*freq);
const roofMask=Layer.WorldSolid|Layer.WorldThin;
const seam=.272;

/** Continuous sources have independent durations and initial phases.
 * A crossfade consumes extra headroom in the rendered buffer; the loop
 * remaining after that cut contains exactly the advertised period. */
export type Bed=readonly [name:string,bus:'ambient'|'motion',seconds:number,stereo:boolean,fn:Sample];
export const beds:readonly Bed[]=[
  ['weather/glass','ambient',6.941,true,(t,g,l,b,h)=>{
    const flow=.77+.084*sin(.243,t)+.119*sin(.41,t)+.087*sin(.733,t);
    const drops=.61+.216*sin(5.432,t)+.148*sin(12.441,t)+.203*sin(8.492,t);
    return (g*.079+h*.197+b*.353+l*.712)*flow+(h*.15+b*.11)*drops;
  }],
  ['weather/shaft','ambient',7.317,true,(t,_g,l,b)=>{
    const shaft=sin(58.27,t)+.4*sin(116.54,t)+.256*sin(147.56,t);
    const passing=sin(166.194,t+.0017*Math.sin(t))+.387*sin(249.313,t);
    return (l*1.18+b*.113)*(.72+.29*sin(.259,t))+shaft*.057+passing*.037*(.5+.5*sin(.117,t));
  }],
  ['emitter/fan','ambient',3.269,false,(t,_g,l,b,h)=>{
    const vane=(.71+.169*sin(10.14,t)+.271*sin(5.07,t));
    return (l*1.39+b*.196+h*.023)*vane+.076*sin(105.36,t)+.109*sin(52.68,t)+.023*sin(263.4,t)*vane;
  }],
  ['emitter/vent','ambient',3.941,false,(t,g,l,b,h)=>{
    const hiss=.639+.265*sin(.41,t)+.132*sin(1.84,t)+.088*sin(3.731,t);
    return (g*.134+l*.98+b*.69+h*.42)*hiss+.031*sin(1082,t);
  }],
  ['emitter/ballast','ambient',2.417,false,(t,_g,l,b,h)=>{
    const misfire=.61+.17*sin(5.74,t)+.143*sin(49.6,t)+.13*sin(1.15,t);
    const current=sin(98.27,t)+.37*sin(196.54,t)+.117*sin(1375.78,t)+.081*sin(2554.76,t);
    return (current*.193+b*.093+h*.09+l*.26)*misfire;
  }],
  ['motion/pass','motion',4.308,true,(t,_g,l,b,h)=>{
    const pulse=.79+.129*sin(1.19,t)+.111*sin(2.083,t)+.08*sin(4.36,t);
    return (l*1.78+b*.34+h*.117)*pulse+.026*sin(293,t+.00017*Math.sin(21*t));
  }],
  ['motion/spray','motion',2.783,true,(t,g,l,b,h)=>{
    const texture=.786+.071*sin(14.37,t)+.093*sin(74.08,t)+.188*sin(4.14,t);
    const whine=sin(310.6,t)+.6*sin(465.898,t)+.157*sin(932.3,t);
    return (l*1.109+b*.712+h*.447+g*.087)*texture+whine*.067;
  }],
  ['motion/reel','motion',1.148,false,(t,_g,l,b,h)=>{
    const spokes=Math.pow(.5+.5*sin(77.464,t),4);
    return (l*.83+b*.47+h*.36)*(.34+spokes)+.091*sin(232.392,t)+.021*sin(774.64,t);
  }],
  ['motion/hold','motion',2.187,true,(t,_g,l,b)=>{
    const pair=sin(77.782,t)+.67*sin(78.96,t)+.39*sin(155.56,t);
    return (l*.408+b*.132+pair*.228)*(.719+.238*sin(2.143,t));
  }],
];

export function texture(def:Bed,seed:number):Float32Array[] {
  const [, , seconds,stereo,fn]=def;
  const pcm=[synth(seconds+seam,seed,fn)];
  if (stereo) pcm.push(synth(seconds+seam,seed+1,fn));
  return makeSeamlessLoop(pcm,rate,seam);
}

class BedVoice {
  private source:Voice|null=null;
  private level=0;
  private pitch=1;
  private site=-1;
  private stopDue=0;
  constructor(private engine:AudioEngine,readonly name:string,private spatial=false) {}
  get playing():boolean {return !!this.source?.playing;}
  get at():number {return this.site;}
  get intensity():number {return this.level;}
  adjust(gain:number,rate:number,spot?:AmbientEmitterSpot):void {
    const s=this.engine;
    if (s.state!=='running'||s.isMuted||!s.ctx) return;
    const next=spot?.id??-1;
    if (next!==this.site) {this.drop();this.site=next;}
    if (gain<.0008) {
      if (!this.source?.playing) return;
      if (!this.stopDue) {
        this.level=0;
        this.source.setVolume(0,.156);
        this.stopDue=s.ctx.currentTime+.42;
      }
      if (s.ctx.currentTime>=this.stopDue) this.drop();
      return;
    }
    this.stopDue=0;
    if (!this.source?.playing) {
      this.source=s.play(this.name,{
        loop:true,volume:gain,rate,fadeIn:this.spatial?.18:.079,position:spot?.position,
        refDistance:this.name==='emitter/fan'?9:3.8,maxDistance:38,rolloff:1.51,
      });
      this.level=gain;
      this.pitch=rate;
      return;
    }
    if (Math.abs(gain-this.level)>.002) {
      this.source.setVolume(gain,this.spatial?.151:.061);
      this.level=gain;
    }
    if (Math.abs(rate-this.pitch)>.003) {
      this.source.setRate(rate,.055);
      this.pitch=rate;
    }
  }
  drop():void {
    this.source?.stop(this.spatial?.192:.089);
    this.source=null;
    this.site=-1;
    this.level=this.stopDue=0;
    this.pitch=1;
  }
}

function family(spot:AmbientEmitterSpot):number {
  switch(spot.kind) {
    case 'fan':return 0;
    case 'steam':return 1;
    case 'neonFlicker':case 'hologram':case 'sparks':return 2;
    case 'rainSheet':case 'drip':return 3;
    default:return -1;
  }
}

/** Keep the nearest fan, vent and ballast in the mix. Covered passages
 * occlude the rain but not the mechanical substructure. A listener can
 * hear a source imperfectly through one wall; the player's own volume
 * choice lives upstream on a separate bus and is never overwritten. */
export class Weather {
  private readonly rain:BedVoice;
  private readonly floor:BedVoice;
  private readonly sites:BedVoice[];
  private readonly rush:BedVoice;
  private readonly spray:BedVoice;
  private readonly ratchet:BedVoice;
  private readonly focus:BedVoice;
  private readonly all:BedVoice[];
  private readonly ids=new Int32Array(4);
  private readonly best=new Float32Array(4);
  private readonly selection:(AmbientEmitterSpot|undefined)[]=[undefined,undefined,undefined,undefined];
  private readonly direction=point();
  private readonly factors=new Float32Array(3);
  private check=0;
  private dropAge=0;
  private sheltered=false;
  private checks=0;
  private damp=0;

  constructor(private readonly sound:Foley,private readonly world:WorldApi) {
    const s=sound.sound;
    let seed=20313;
    for (const bed of beds) {
      s.addSamples(bed[0],texture(bed,seed),rate,{bus:bed[1],priority:bed[1]==='motion'?82:75,trim:false});
      seed+=23;
    }
    this.rain=new BedVoice(s,'weather/glass');
    this.floor=new BedVoice(s,'weather/shaft');
    this.sites=['fan','vent','ballast'].map(name=>new BedVoice(s,'emitter/'+name,true));
    this.rush=new BedVoice(s,'motion/pass');
    this.spray=new BedVoice(s,'motion/spray');
    this.ratchet=new BedVoice(s,'motion/reel');
    this.focus=new BedVoice(s,'motion/hold');
    this.all=[this.rain,this.floor,...this.sites,this.rush,this.spray,this.ratchet,this.focus];
    this.ids.fill(-1);
  }

  /** The blueprint supplies a sparse emitter list, not the render meshes.
   * Retain the nearest source by family with a small hysteresis zone to
   * avoid toggling two identical voices at a lane's centre line. */
  private locate(eye:Vec3):void {
    const w=this.world;
    this.checks++;
    this.sheltered=w.raycast(eye,up,10.85,roofMask).hit;
    this.best[0]=49;
    this.best[1]=23;
    this.best[2]=19;
    this.best[3]=24;
    this.selection.fill(undefined);
    const spots=w.ambientSpots;
    for (let i=0;i<spots.length;i++) {
      const q=spots[i];
      const id=family(q);
      if (id<0) continue;
      const dist=range(q.position,eye)*(this.ids[id]===q.id?.85:1);
      if (dist>=this.best[id]) continue;
      this.best[id]=dist;
      this.selection[id]=q;
    }
    this.damp=0;
    for (let i=0;i<4;i++) {
      const q=this.selection[i];
      this.ids[i]=q?.id??-1;
      if (i>2) continue;
      if (!q) {this.factors[i]=0;continue;}
      const distance=range(q.position,eye);
      subtract(this.direction,q.position,eye);
      const hidden=distance>.63&&w.raycast(eye,this.direction,distance-.55,roofMask).hit;
      if (hidden) this.damp++;
      const level=i===0?.237:i===1?.121:.071;
      this.factors[i]=level*clamp(.74+q.scale*.193,.719,1.37)*(hidden?.271:1);
    }
  }

  update(dt:number,eye:Vec3,speed:number,skimming:number,tether:boolean,aim:boolean,alive:boolean):void {
    const engine=this.sound.sound;
    if (engine.isMuted||engine.state!=='running') return;
    this.check-=dt;
    if (this.check<=0) {
      this.locate(eye);
      this.check=.144;
    }
    this.rain.adjust(this.sheltered?.038:.127,1);
    this.floor.adjust(this.sheltered?.141:.099,1);
    for (let i=0;i<this.sites.length;i++) {
      const q=this.selection[i];
      this.sites[i].adjust(this.factors[i],q?.scale?clamp(1.127-q.scale*.059,.794,1.121):1,q);
    }
    const drip=this.selection[3];
    this.dropAge-=dt;
    if (drip&&this.dropAge<=0) {
      const variation=this.sound.random.next();
      this.sound.play('drip',.79+.41*variation,.723+this.sound.random.next()*.61,0,drip.position,6);
      this.dropAge=.158+variation*1.19;
    }
    const travel=clamp((speed-5.89)/27,0,1);
    const factor=aim?.46:1;
    this.rush.adjust(alive?.278*travel*factor:0,.749+.55*travel);
    this.spray.adjust(alive?skimming*(.119+.16*travel)*factor:0,.58+.687*travel);
    this.ratchet.adjust(alive&&tether?.168:0,.69+.62*travel);
    this.focus.adjust(alive&&aim?.192:0,.921);
  }
  reset():void {
    for (const source of this.all) source.drop();
    this.check=this.dropAge=this.checks=this.damp=0;
    this.factors.fill(0);
    this.ids.fill(-1);
    this.sheltered=false;
  }
  state() {
    return {sources:this.all.reduce((n,s)=>n+Number(s.playing),0),inspections:this.checks,
      covered:this.sheltered,occluded:this.damp,sites:this.sites.map(s=>s.at),
      rain:this.rain.intensity,flow:this.rush.intensity,spray:this.spray.intensity,
      winch:this.ratchet.intensity,pressure:this.focus.intensity};
  }
}
