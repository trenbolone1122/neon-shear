import {describe,expect,it} from 'vitest';
import {makeSeamlessLoop,normalize} from 'kiln-engine/audio';
import {MotionDeck,type MotionEvent} from '../../src/viewmodel/motion';
import {handBank,rate,synth} from '../../src/audio/foley';
import {districtBank,footsteps} from '../../src/audio/impulses';
import {beds,texture} from '../../src/audio/weather';
import {arrangement,BARS,BEAT,bounce,span} from '../../src/audio/score';
import {testAtlas} from './atlas';

const bank=[...handBank,...districtBank];
const registered=new Set(bank.map(row=>row[0]));
const atlas=testAtlas();

/** Traverse the whole reel rather than checking a handful of peaks.
 * Word comparisons catch an accidental unseeded random dependency; doing
 * them in a single loop avoids asking the test framework to print millions
 * of waveform samples if one of them is different. */
function measure(samples:Float32Array,repeated:Float32Array) {
  if (samples.length!==repeated.length||!samples.length) throw new Error('Sample length mismatch');
  const a=new Uint32Array(samples.buffer,samples.byteOffset,samples.length);
  const b=new Uint32Array(repeated.buffer,repeated.byteOffset,repeated.length);
  let amplitude=0,energy=0,total=0,largestStep=0,different=-1;
  for (let i=0;i<samples.length;i++) {
    const value=samples[i];
    if (!Number.isFinite(value)) throw new Error('Non-finite sample '+i);
    if (a[i]!==b[i]&&different<0) different=i;
    amplitude=Math.max(amplitude,Math.abs(value));
    if (i) largestStep=Math.max(largestStep,Math.abs(value-samples[i-1]));
    energy+=value*value;
    total+=value;
  }
  return {amplitude,rms:Math.sqrt(energy/samples.length),dc:total/samples.length,different,
    largestStep,wrap:Math.abs(samples[0]-samples[samples.length-1])};
}

function verify(samples:Float32Array,repeated:Float32Array,seconds:number,label:string) {
  expect(samples.length,label).toBe(Math.round(seconds*rate));
  const levels=measure(samples,repeated);
  expect(levels.different,label).toBe(-1);
  expect(levels.rms,label).toBeGreaterThan(.001);
  expect(levels.amplitude,label).toBeLessThanOrEqual(1);
  expect(Math.abs(levels.dc),label).toBeLessThan(.018);
  // A wrap need not join two zeros. It must lie within the ordinary
  // adjacent-sample changes of this particular source, not a global bound.
  expect(levels.wrap,label).toBeLessThanOrEqual(levels.largestStep+.000001);
  return levels;
}

describe('District audio / 48 kHz baked samples and fixed-step markers',()=>{
  it('maps every authored marker and plays it once at the original frame, including both t=0 events',()=>{
    expect(registered.size).toBe(bank.length);
    expect(bank.length).toBe(44);
    expect(new Set([...registered,...beds.map(b=>b[0]),...arrangement]).size).toBe(56);
    let total=0;
    const silent:string[]=[];
    for (const [name,clip] of Object.entries(atlas.manifest.clips)) {
      let frame=0;
      const received:MotionEvent[]=[];
      const deck=new MotionDeck(atlas,'idle',(event,take)=>{
        expect(take,name).toBe(name);
        expect(registered.has(event.name),name+' / '+event.name).toBe(true);
        expect(Number.isFinite(event.volume)&&event.volume>0,name).toBe(true);
        expect(Number.isFinite(event.rate)&&event.rate>0,name).toBe(true);
        expect(Math.abs(event.pan),name).toBeLessThanOrEqual(1);
        const expectedFrame=event.t===0?0:Math.ceil(event.t*atlas.manifest.fps-1e-7);
        expect(expectedFrame,name+' / '+event.name).toBe(frame);
        received.push(event);
      });
      deck.play(name,0);
      for (frame=1;frame<clip.frames;frame++) deck.advance(1/atlas.manifest.fps);
      expect(received,name).toEqual(clip.events);
      if (!received.length) silent.push(name);
      total+=received.length;
    }
    // These loops are conveyed by the ambient and velocity beds, not by
    // repeated one-shots. No phoney events just to make a counter advance.
    expect(silent.sort()).toEqual(['dashHold','fall','idle','surfL','surfR']);
    expect(atlas.count).toBe(49);
    expect(total).toBe(257);
  });

  it('does not backfill missed cues after a scrub or retain an interrupted inspection',()=>{
    const heard:string[]=[];
    const deck=new MotionDeck(atlas,'idle',(e,n)=>heard.push(n+':'+e.name));
    deck.play('inspectOrbit');
    deck.seek(5.4);
    expect(heard).toEqual([]);
    deck.advance(.176);
    expect(heard).toEqual(['inspectOrbit:catch']);
    deck.play('death',.039);
    expect(heard[1]).toBe('death:crash');
    deck.advance(.3);
    deck.advance(2);
    expect(heard).toEqual(['inspectOrbit:catch','death:crash','death:grip']);
  });

  it('selects a registered surface layer for every district material',()=>{
    const surfaces=['concrete','metal','glass','plastic','neon','wetAsphalt','carbon','flesh','energy',undefined] as const;
    for (const material of surfaces) {
      expect(registered.has(footsteps(material,false))).toBe(true);
      expect(footsteps(material,true)).toBe('sole/metal');
    }
    expect(footsteps('wetAsphalt',false)).toBe('sole/wet');
    expect(footsteps('plastic',false)).toBe('sole/rubber');
    expect(footsteps(undefined,false)).toBe('sole/stone');
  });

  it('renders the complete set of transients twice with sample-accurate fades',()=>{
    for (let i=0;i<bank.length;i++) {
      const [name,seconds,volume,fn,,,,seam]=bank[i];
      const seed=i<handBank.length?188127+i:193812+i-handBank.length;
      const a=synth(seconds,seed,fn);
      const levels=verify(a,synth(seconds,seed,fn),seconds,name);
      expect(levels.amplitude,name).toBeCloseTo(.862,5);
      expect(Math.abs(a[0])+Math.abs(a[a.length-1]),name).toBe(0);
      expect(volume,name).toBeGreaterThan(0);
      if (seam) {
        const bake=(mono:Float32Array)=>normalize(makeSeamlessLoop([mono],rate,seam),.862)[0];
        const loop=verify(bake(a),bake(synth(seconds,seed,fn)),seconds-seam,name+' / seam');
        expect(loop.amplitude,name).toBeCloseTo(.862,5);
      }
    }
  },20000);

  it('renders independent, crossfaded machinery, weather and motion beds without lost samples',()=>{
    let seed=20313;
    for (const def of beds) {
      const pcm=texture(def,seed);
      const copy=texture(def,seed);
      const [name,,seconds,stereo]=def;
      expect(pcm.length,name).toBe(stereo?2:1);
      for (let i=0;i<pcm.length;i++) verify(pcm[i],copy[i],seconds,name+' / '+i);
      if (stereo) expect(pcm[0].some((v,i)=>Math.abs(v-pcm[1][i])>.05),name).toBe(true);
      seed+=23;
    }
  },30000);

  it.each(arrangement)('repeats %s exactly on a 16-bar grid with a continuous stereo seam',stem=>{
    expect(rate).toBe(48000);
    expect(rate*60/BEAT).toBe(128);
    expect(BARS).toBe(16);
    expect(span).toBe(30*rate);
    expect(span).toBe(BEAT*4*BARS);
    const a=bounce(stem),b=bounce(stem);
    for (let channel=0;channel<2;channel++) verify(a[channel],b[channel],30,stem+' / '+channel);
    expect(a[0].some((v,i)=>Math.abs(v-a[1][i])>.01),stem).toBe(true);
  },30000);
});
