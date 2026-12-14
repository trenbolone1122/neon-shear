import {describe,it,expect} from 'vitest';
import {createAssets,createStore,MemoryStorage,Settings,type AssetProgress} from 'kiln-engine';
import {transferText} from '../../src/ui/loading';
import {settings} from '../../src/input';
import {announceQuality,readQuality,QualitySession} from '../../src/perf/quality';
import {adapterCopy,graphicsCopy,textureLabel} from '../../src/ui/display';

describe('Startup display / payload accounting',()=>{
  it('never presents a guessed size as a denominator, even after the previous batch reached 100%',async()=>{
    const progress:AssetProgress[]=[];
    const a=createAssets({
      manifestUrl:null,progressUnit:'part',guessBytes:2500000,
      onProgress:p=>progress.push(p),
      fetch:async name=>{
        if (name==='./rain') return new Response('x'.repeat(122490),{headers:{'Content-Length':'122490'}});
        if (name==='./empty') return new Response('');
        if (name==='./voice') return new Response('!');
        throw new Error('Unexpected request');
      },
    });
    expect(transferText(a.progress())).toMatchObject({payload:'',files:'',registered:null});
    a.expect(['rain']);
    expect(transferText(a.progress())).toMatchObject({payload:'0 bytes loaded',files:'0 / 1 file',registered:null});
    await a.bytes('rain');
    expect(transferText(a.progress())).toMatchObject({payload:'122,490 bytes loaded',registered:'122490'});
    a.expect(['voice','empty','rain']);
    expect(a.progress().fraction).toBe(1);
    expect(transferText(a.progress())).toMatchObject({
      payload:'122,490 bytes loaded',files:'1 / 3 files',registered:null,
    });
    await Promise.all([a.bytes('voice'),a.bytes('voice'),a.bytes('empty')]);
    expect(transferText(a.progress())).toMatchObject({
      payload:'122,491 bytes loaded',files:'3 / 3 files',registered:'122491',
    });
    for (const p of progress) if (p.unknownFiles) {
      const text=transferText(p);
      expect(text.registered).toBeNull();
      expect(text.hint).not.toContain('2,500,000');
    }
  });
  it('counts split compressed payloads once, not the expanded model or failed attempts',async()=>{
    const text='A bounded compressed asset payload.\n'.repeat(511);
    const stream=new Blob([text]).stream().pipeThrough(new CompressionStream('gzip'));
    const packed=await new Response(stream).arrayBuffer();
    const length=packed.byteLength;
    expect(length).toBeGreaterThan(1);
    expect(length).toBeLessThan(text.length);
    const path='assets/geometry.bin';
    const parts=['geometry.bin.p0','geometry.bin.p1'];
    const manifest={files:{[path]:{bytes:length,parts}}};
    const seen:AssetProgress[]=[];
    let one=0,two=0,retries=0;
    const a=createAssets({
      concurrency:1,retries:1,progressUnit:'part',
      sleep:async()=>{retries++;},
      onProgress:s=>seen.push(s),
      fetch:async name=>{
        if (name==='./chunks.json') return Response.json(manifest);
        if (name==='./assets/'+parts[0]) {
          one++;
          return new Response(packed.slice(0,1),{headers:{'Content-Length':'1'}});
        }
        if (name==='./assets/'+parts[1]) {
          two++;
          if (two===1) return new Response('Busy',{status:503});
          return new Response(packed.slice(1),{headers:{'Content-Length':String(length-1)}});
        }
        throw new Error('Unregistered part');
      },
    });
    a.expect([path]);
    expect(transferText(a.progress()).registered).toBeNull();
    const [model,same]=await Promise.all([a.bytes(path),a.bytes(path)]);
    expect(model).toBe(same);
    expect({one,two,retries}).toEqual({one:1,two:2,retries:1});
    const first=seen.find(p=>p.loadedBytes===1);
    expect(first).toBeDefined();
    expect(transferText(first!)).toMatchObject({
      payload:'1 byte loaded',files:'0 / 1 file',registered:String(length),
    });
    const inflated=new Blob([new Uint8Array(model).buffer]).stream().pipeThrough(new DecompressionStream('gzip'));
    expect(await new Response(inflated).text()).toBe(text);
    const end=transferText(a.progress());
    expect(end).toMatchObject({
      payload:length.toLocaleString('en-US')+' bytes loaded',files:'1 / 1 file',registered:String(length),
    });
    expect(end.hint).toContain('before unpacking');
    expect(seen.every(p=>p.loadedBytes<=length)).toBe(true);
  });
  it('uses the saved request, rather than the active hardware tier, when undoing a pending change',()=>{
    const store=createStore('graphics-test',new MemoryStorage());
    const preferences=new Settings(settings,store);
    const stop=announceQuality(preferences,'high','Chosen by the startup probe.');
    try {
      expect(readQuality()).toMatchObject({requested:'auto',tier:'high',pending:false});
      preferences.set('quality','ultra');
      expect(readQuality()).toMatchObject({requested:'auto',tier:'high',selected:'ultra',pending:true});
      preferences.set('quality',readQuality().requested);
      expect(readQuality()).toMatchObject({requested:'auto',tier:'high',selected:'auto',pending:false});
      preferences.set('quality','medium');
      expect(preferences.save()).toBe(true);
      expect(new Settings(settings,store).get('quality')).toBe('medium');
      expect(readQuality().tier).toBe('high');
    } finally {stop();}
  });
});

describe('Installed display and release-aware quality labels',()=>{
  it('distinguishes a model family class from measured memory on all six hardware paths',()=>{
    const q=new QualitySession('auto','low','Hardware memory unknown.').read();
    const choices={
      four:'4 GB class',six:'6 GB class',eightPlus:'8 GB+ class',
      integrated:'Integrated graphics',software:'Software rendering',unknown:'Memory class unknown',
    } as const;
    for (const bucket of Object.keys(choices) as (keyof typeof choices)[]) {
      const copy=adapterCopy({model:'Example model',bucket,source:'probe'},q);
      expect(copy.description).toBe('Example model · '+choices[bucket]);
      const warning=bucket==='unknown'||bucket==='integrated'||bucket==='four';
      expect(copy.title.length>0).toBe(warning);
      expect(copy.warning.length>0).toBe(warning);
      if (warning) {
        expect(copy.title).toContain('Starting on Low');
        expect(copy.title).toContain('may stutter');
        expect(copy.warning).toContain('even on Low');
      }
    }
    const hidden={model:'',bucket:'unknown',source:'none'} as const;
    const copy=adapterCopy(hidden,q);
    expect(copy.title).toContain('Starting on Low');
    expect(copy.title).toContain('Settings');
    expect(copy.description).toBe('Graphics model unavailable · Memory class unknown');
    expect(adapterCopy(hidden,new QualitySession('medium','medium','User selection').read()).title).toBe('');
    expect(adapterCopy(hidden,new QualitySession('auto','ultra','Fixed by URL').read()).title).toBe('');
  });
  it('warns for an undersized class independently of active, saved and pending tiers',()=>{
    const adapter={model:'Mobile example',bucket:'four',source:'webgl2'} as const;
    const session=new QualitySession('auto','low','Automatic');
    const first=adapterCopy(adapter,session.read());
    expect(first.title).toContain('appears to have less than the 6 GB');
    expect(first.title).not.toContain('4 GB');
    expect(first.title).toContain('Starting on Low.');
    expect(first.title).not.toContain('Mobile example');
    session.select('high');
    expect(adapterCopy(adapter,session.read())).toEqual(first);
    const different=new QualitySession('medium','medium','Saved preference');
    const manual=adapterCopy(adapter,different.read());
    expect(manual.title).toContain('Medium is active. Try Low in Settings.');
    expect(manual.title).toContain('may stutter');
    expect(manual.title).not.toContain('Starting on Low');
    expect(manual.warning).toBe(first.warning);
    const savedLow=adapterCopy(adapter,new QualitySession('low','low','Saved preference').read());
    expect(savedLow.title).toContain('Low is active.');
    expect(savedLow.title).not.toContain('Starting on Low');
    expect(savedLow.warning).toBe(manual.warning);
  });
  it('separates unverified shared graphics from a low memory estimate and from software',()=>{
    const low=new QualitySession('auto','low','Automatic').read();
    const choice=new QualitySession('high','high','Saved setting').read();
    for(const bucket of ['integrated','unknown'] as const) {
      const adapter={model:'',bucket,source:'none'} as const;
      const automatic=adapterCopy(adapter,low);
      expect(automatic.title).not.toContain('6 GB');
      expect(automatic.title.includes('Dedicated graphics memory')).toBe(bucket==='integrated');
      expect(automatic.title.includes('browser could not verify')).toBe(bucket==='unknown');
      expect(adapterCopy(adapter,choice).warning).toBe(automatic.warning);
      expect(adapterCopy(adapter,choice).title).toBe('');
    }
    const fallback=adapterCopy({model:'',bucket:'software',source:'webgpu'},low);
    expect(fallback.title).toBe('');
    expect(fallback.warning).toBe('');
  });
  it('identifies the real renderer while an application restart is pending',()=>{
    const session=new QualitySession('auto','high','Selected at launch.');
    const copy=()=>graphicsCopy(session.read(),'webgl2','webp;4096',true);
    expect(copy()).toEqual({
      active:'High active · WebGL2',reason:'Selected at launch.',
      art:'High: 4K compressed (4096 px) enemy textures.',
    });
    session.select('ultra');
    expect(copy().active).toBe('High active · WebGL2');
    expect(copy().reason).toContain('Restarting ends your current run.');
    expect(copy().art).toBe('Ultra: 4K lossless (4096 px) enemy textures. Highest memory use.');
    expect(graphicsCopy(session.read(),'webgpu','webp;4096',true).active).toBe('High active · WebGPU');
    const blocked=graphicsCopy(session.read(),'webgl2','webp;4096',false);
    expect(blocked.active).toBe('High active · WebGL2');
    expect(blocked.art).toBe('Ultra: 4K lossless (4096 px) enemy textures. Highest memory use.');
    expect(blocked.reason).toContain('For this visit only.');
    session.select('auto');
    expect(copy().reason).toBe('Selected at launch.');
  });
  it('never advertises an unshipped texture size or a specific transcode target',()=>{
    const sizes=(marker:string|null,preview=false)=>
      (['ultra','high','medium','low'] as const).map(tier=>textureLabel(tier,marker,preview));
    const full='4K lossless (4096 px)',fit='4K compressed (4096 px)';
    const two='2K compressed (2048 px)',one='1K compressed (1024 px)';
    expect(sizes('webp')).toEqual([full,full,full,full]);
    expect(sizes('webp;4096')).toEqual([full,fit,fit,fit]);
    expect(sizes('webp;4096;2048')).toEqual([full,fit,two,two]);
    expect(sizes('webp;4096;2048;1024')).toEqual([full,fit,two,one]);
    expect(sizes('webp;4096',true)).toEqual([full,fit,fit,fit]);
    expect(sizes(null)).toEqual([full,full,'2K (2048 px)','1K (1024 px)']);
    expect(sizes(null,true)).toEqual([fit,fit,two,one]);
    expect(()=>sizes('webp;1024')).toThrow();
  });
  it('will not guess a new tier when switching back to automatic detection',()=>{
    const session=new QualitySession('medium','medium','Saved preference.');
    session.select('auto');
    const copy=graphicsCopy(session.read(),'webgpu','webp;4096',true);
    expect(copy.active).toBe('Medium active · WebGPU');
    expect(copy.art).toBe('Auto chooses a preset at startup.');
    expect(copy.reason).toContain('Auto on restart.');
  });
  it('identifies BC7 only on a confirmed transcode of the installed compressed tier',()=>{
    const session=new QualitySession('auto','medium','Selected by graphics test.');
    const copy=()=>graphicsCopy(session.read(),'webgl2','webp;4096;2048;1024',false,false,true);
    expect(copy().art).toContain('2K compressed (2048 px, BC7)');
    session.select('high');
    expect(copy().art).not.toContain('BC7');
    expect(copy().art).toContain('4096 px');
    session.select('ultra');
    expect(copy().art).not.toContain('BC7');
    expect(copy().art).toContain('4K lossless');
  });
});
