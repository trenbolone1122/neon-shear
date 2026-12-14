import {describe,it,expect,vi} from 'vitest';
import type {DriverInfo} from '../../src/perf/adapter';
import {adapterLimit,atMost,classifyAdapter,displayModel,identifyAdapter,readAdapter,
  selectedAdapter,softwareRenderer,withBudget} from '../../src/perf/adapter';
import {calibrate} from '../../src/perf/calibration';
import {readQuality} from '../../src/perf/quality';

describe('Adapter budget ceilings',()=>{
  it('recognizes the three requested consumer devices even with ANGLE decorations',()=>{
    expect(classifyAdapter('ANGLE (NVIDIA, NVIDIA GeForce GTX 1650 Direct3D11 vs_5_0 ps_5_0, D3D11)')).toBe('four');
    expect(classifyAdapter('NVIDIA GeForce GTX1650Ti Laptop GPU')).toBe('four');
    expect(classifyAdapter('NVIDIA GeForce RTX 3060 Laptop GPU/PCIe/SSE2')).toBe('six');
    expect(classifyAdapter('RTX 3060')).toBe('eightPlus');
    expect(classifyAdapter('GeForce RTX-4050 Laptop GPU')).toBe('six');
    expect(classifyAdapter('ANGLE (NVIDIA, Vulkan 1.3.0 (NVIDIA RTX A4000), NVIDIA)')).toBe('eightPlus');
    expect(classifyAdapter('GeForce RTX 9999 8GB')).toBe('unknown');
    expect(classifyAdapter('NVIDIA RTX A4000 vGPU')).toBe('unknown');
    expect(classifyAdapter('NVIDIA RTX A4000 4GB')).toBe('four');
    expect(classifyAdapter('NVIDIA RTX A4000 6144MiB')).toBe('six');
    expect(classifyAdapter('NVIDIA GeForce RTX 4050 Laptop GPU (16GB)')).toBe('six');
  });
  it('will not turn generic identifiers, system memory or an API version into evidence',()=>{
    for(const label of ['','NVIDIA','nvidia/ampere','NVIDIA 8GB','ANGLE (Google, Vulkan 1.3.0)',
      'RTX A40000',null,42,undefined,{},'x'.repeat(2000)])
      expect(classifyAdapter(label)).toBe('unknown');
    expect(classifyAdapter('Intel(R) UHD Graphics Memory 16GB')).toBe('integrated');
    expect(classifyAdapter('ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device))')).toBe('software');
    expect(classifyAdapter('llvmpipe (LLVM 16.0.6, 256 bits)')).toBe('software');
    expect(classifyAdapter('ANGLE (Microsoft Basic Render Driver)')).toBe('software');
    expect(classifyAdapter('Software OpenGL')).toBe('software');
    expect(classifyAdapter('NVIDIA RTX A4000',true)).toBe('software');
  });
  it('chooses the least-capable known family variant on D3D, Vulkan and Linux GL strings',()=>{
    const d3d=(model:string)=>'ANGLE (NVIDIA, NVIDIA GeForce '+model+
      ' (0x000024B0) Direct3D11 vs_5_0 ps_5_0, D3D11)';
    const vulkan=(model:string)=>'ANGLE (NVIDIA, Vulkan 1.4.329 (NVIDIA '+model+
      ' (0x000024B0)), NVIDIA-595.112.13.0)';
    for(const [expected,models] of [
      ['four',['GTX 1650','GTX 1650 Ti Laptop GPU','RTX 3050','RTX 3050 Ti']],
      ['six',['RTX 2060','RTX 3060 Laptop GPU','RTX 3060 Mobile','RTX 3060 Max-Q','RTX 4050']],
      ['eightPlus',['RTX 3060','RTX 3060 Ti','RTX 3070 Laptop GPU','RTX 3080','RTX 3090',
        'RTX 4060','RTX 4060Ti','RTX 4070 Laptop GPU','RTX 4080','RTX 4090','RTX A4000']],
    ] as const)for(const model of models) {
      for(const name of [d3d(model),vulkan(model),model+'/PCIe/SSE2']) {
        expect(classifyAdapter(name),name).toBe(expected);
        expect(displayModel(name)).not.toMatch(/Direct3D|0x00|595\.|vs_5|PCIe/);
        expect(displayModel(name)).toContain(model);
      }
    }
    expect(classifyAdapter('ANGLE (AMD, AMD Radeon RX 6600 Direct3D11 vs_5_0 ps_5_0, D3D11)')).toBe('eightPlus');
    expect(classifyAdapter('AMD Radeon RX 6600M')).toBe('unknown');
    expect(classifyAdapter('Intel(R) Arc(TM) A750 Graphics')).toBe('eightPlus');
    expect(classifyAdapter('Intel® Arc™ A770 Graphics (16GB)')).toBe('eightPlus');
    expect(classifyAdapter('Intel(R) Arc(TM) Graphics')).toBe('integrated');
    expect(classifyAdapter('AMD Radeon(TM) 780M Graphics')).toBe('integrated');
    expect(classifyAdapter('Apple M2')).toBe('integrated');
    expect(classifyAdapter('Google SwiftShader, RTX 4070')).toBe('software');
    expect(displayModel('<script>NVIDIA RTX A4000</script>')).toBe('');
    expect(displayModel('WebKit WebGL')).toBe('');
  });
  it('uses the game GL context directly, or exactly one released context on redacted WebGPU',()=>{
    const getParameter=vi.fn().mockReturnValue(
      'ANGLE (NVIDIA, Vulkan 1.4.329 (NVIDIA RTX A4000 (0x000024B0)), NVIDIA-595.112.13.0)');
    const loseContext=vi.fn();
    const gl={getParameter,isContextLost:()=>false,
      getExtension:(name:string)=>name==='WEBGL_lose_context'?{loseContext}:{UNMASKED_RENDERER_WEBGL:0x9246}};
    const getContext=vi.fn().mockReturnValue(gl);
    vi.stubGlobal('document',{createElement:vi.fn().mockReturnValue({getContext})});
    try {
      const hardware=(backend:string,description='')=>({backend,
        renderer:{backend:{device:{adapterInfo:{description}},gl}}}) as unknown as Parameters<typeof identifyAdapter>[0];
      const named=hardware('webgpu','GeForce GTX 1650');
      expect(identifyAdapter(named).bucket).toBe('four');
      expect(softwareRenderer(hardware('webgpu','llvmpipe'))).toBe(true);
      expect(identifyAdapter(hardware('webgl2')).source).toBe('webgl2');
      expect(getContext).not.toHaveBeenCalled();
      expect(loseContext).not.toHaveBeenCalled();
      const gpu=hardware('webgpu');
      expect(softwareRenderer(gpu)).toBe(false);
      expect(identifyAdapter(gpu)).toEqual({bucket:'eightPlus',model:'NVIDIA RTX A4000',source:'probe'});
      expect(readAdapter()).toBe(identifyAdapter(gpu));
      expect(loseContext).toHaveBeenCalledTimes(1);
      expect(getContext).toHaveBeenCalledTimes(1);
      getParameter.mockImplementation(()=>{throw Error('Not allowed');});
      expect(identifyAdapter(hardware('webgpu')).bucket).toBe('unknown');
      expect(loseContext).toHaveBeenCalledTimes(2);
      getContext.mockReturnValue(null);
      expect(identifyAdapter(hardware('webgpu')).bucket).toBe('unknown');
      expect(loseContext).toHaveBeenCalledTimes(2);
    } finally {vi.unstubAllGlobals();}
  });
  it('does not pay for a synthetic benchmark on a normal boot or serialize device names',async()=>{
    const cleanup:Array<()=>void>=[];
    vi.stubGlobal('location',{search:''});
    try {
      for(const [model,bucket] of [['GTX 1650','four'],['RTX 3060 Laptop GPU','six'],
         ['RTX 3060','eightPlus'],['NVIDIA RTX A4000','eightPlus'],['','unknown'],
         ['AMD Radeon Graphics','integrated'],['Google SwiftShader','software']] as const) {
        const host={backend:'webgpu',
          renderer:{backend:{device:{adapterInfo:{description:model}}}}} as unknown as Parameters<typeof calibrate>[1];
        const ctx={settings:{get:()=>'auto',onChange:()=>()=>{}},flags:{quality:'auto'},
          scope:{add:(fn:()=>void)=>cleanup.push(fn)}} as unknown as Parameters<typeof calibrate>[0];
        const result=await calibrate(ctx,host,false);
        expect(result.tier).toBe(adapterLimit(bucket,'webgpu'));
        expect(readQuality().tier).toBe(result.tier);
        expect(readQuality().requested).toBe('auto');
        expect(result.test).toBeUndefined();
        if(model)expect(JSON.stringify(result)).not.toContain(model);
      }
    } finally {
      for(const release of cleanup.reverse())release();
      vi.unstubAllGlobals();
    }
  });
  it('uses only the backend actually selected, accepting redaction and missing APIs',()=>{
    const getParameter=vi.fn().mockReturnValue('NVIDIA GeForce GTX 1650');
    const getExtension=vi.fn().mockReturnValue({UNMASKED_RENDERER_WEBGL:0x9246});
    const gl={getExtension,getParameter} as unknown as DriverInfo['gl'];
    const info={device:{adapterInfo:{description:'RTX A4000'}},gl};
    expect(selectedAdapter(info,'webgpu')).toBe('eightPlus');
    expect(getExtension).not.toHaveBeenCalled();
    expect(selectedAdapter(info,'webgl2')).toBe('four');
    expect(getParameter).toHaveBeenCalledWith(0x9246);
    getExtension.mockImplementation(()=>{throw Error('Redacted');});
    getParameter.mockReturnValue('WebKit WebGL');
    expect(selectedAdapter(info,'webgl2')).toBe('unknown');
    expect(selectedAdapter({device:{adapterInfo:{}}},'webgpu')).toBe('unknown');
    expect(selectedAdapter({device:{adapterInfo:{isFallbackAdapter:true}}},'webgpu')).toBe('software');
  });
  it('treats redacted cards as small, and never promotes Ultra from a benchmark',()=>{
    for(const backend of ['webgpu','webgl2']) {
      for(const c of ['software','four','six','unknown'] as const)
        expect(withBudget('ultra',c,backend)).not.toBe('ultra');
      expect(withBudget('medium','eightPlus',backend)).toBe('medium');
      expect(withBudget('low','eightPlus',backend)).toBe('medium');
      expect(withBudget('ultra','four',backend)).toBe('low');
      expect(withBudget('ultra','software',backend)).toBe('low');
      expect(withBudget('ultra','unknown',backend)).toBe('low');
      expect(withBudget('low','unknown',backend)).toBe('low');
      expect(withBudget('ultra','integrated',backend)).toBe('low');
      expect(withBudget('low','six',backend)).toBe('medium');
    }
    expect(atMost('high','ultra')).toBe('high');
    expect(atMost('ultra','medium')).toBe('medium');
  });
  it('restores a concrete session without benchmarking or modifying saved Auto',async()=>{
    const stop:Array<()=>void>=[];
    vi.stubGlobal('location',{search:''});
    try {
      const flags={quality:'auto'};
      const ctx={settings:{get:()=> 'auto',onChange:()=>()=>{}},flags,
        scope:{add:(fn:()=>void)=>stop.push(fn)}} as unknown as Parameters<typeof calibrate>[0];
      const testHost=(name:string)=>({renderer:{backend:{device:{adapterInfo:{description:name}}}},
        backend:'webgpu'}) as unknown as Parameters<typeof calibrate>[1];
      const result=await calibrate(ctx,testHost('NVIDIA RTX A4000'),false,'high');
      expect(result).toEqual({tier:'high',reason:'Restored after a graphics reset.',cached:false});
      expect(readQuality().requested).toBe('auto');
      expect(readQuality().pending).toBe(false);
      expect(flags.quality).toBe('high');
      const fallback=await calibrate(ctx,testHost('Google SwiftShader'),false,'ultra');
      expect(fallback.tier).toBe('low');
      expect(readQuality().selected).toBe('auto');
    } finally {
      for(const action of stop.reverse())action();
      vi.unstubAllGlobals();
    }
  });
});
