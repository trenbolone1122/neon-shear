import {describe,expect,it,vi} from 'vitest';
import {WebGPURenderer} from 'three/webgpu';
import {createRendererHost} from 'kiln-engine/render';
import {identifyAdapter,readAdapter,softwareRenderer} from '../../src/perf/adapter';
import {calibrate} from '../../src/perf/calibration';

/** Exercise the installed release package, not a copy of its probe. Only
 * Three's hardware call and native resize/disposal are stubbed. The host,
 * transient preflight, lifecycle, tier selection and UI registration all
 * run their production code. A fourth request represents the adapter
 * actually owned by Three; its description, not the disposable preflight
 * label, must control the graphics budget. */
describe('Delayed hardware initialization',()=>{
  it('retries two nulls and waits for the selected renderer before naming a card',async()=>{
    const requestAdapter=vi.fn()
      .mockResolvedValueOnce(null).mockResolvedValueOnce(null)
      .mockResolvedValueOnce({info:{description:'NVIDIA RTX A4000'}})
      .mockResolvedValueOnce({info:{description:'NVIDIA GeForce GTX 1650'}});
    const canvas=Object.assign(new EventTarget(),{
      width:1920,height:1080,clientWidth:1920,clientHeight:1080,style:{},
    }) as unknown as HTMLCanvasElement;
    const stop:Array<()=>void>=[];
    vi.stubGlobal('location',{search:''});
    vi.stubGlobal('navigator',{gpu:{requestAdapter}});
    vi.spyOn(WebGPURenderer.prototype,'init').mockImplementation(async function(this:WebGPURenderer) {
      const adapter=await requestAdapter({powerPreference:'high-performance'});
      if(!adapter)throw Error('Renderer raced the preflight');
      Object.assign(this.backend,{device:{adapterInfo:adapter.info}});
      return this;
    });
    vi.spyOn(WebGPURenderer.prototype,'setSize').mockImplementation(()=>{});
    vi.spyOn(WebGPURenderer.prototype,'setPixelRatio').mockImplementation(()=>{});
    vi.spyOn(WebGPURenderer.prototype,'dispose').mockResolvedValue(undefined);
    try {
      const host=await createRendererHost({canvas});
      stop.push(()=>host.dispose());
      expect(host.backend).toBe('webgpu');
      expect(host.stats().adapterAttempts).toBe(3);
      expect(softwareRenderer(host)).toBe(false);
      const ctx={settings:{get:()=>'auto',onChange:()=>()=>{}},flags:{quality:'auto'},
        scope:{add:(fn:()=>void)=>stop.push(fn)}} as unknown as Parameters<typeof calibrate>[0];
      const result=await calibrate(ctx,host,false);
      expect(identifyAdapter(host)).toEqual({bucket:'four',model:'NVIDIA GeForce GTX 1650',source:'webgpu'});
      expect(readAdapter().bucket).toBe('four');
      expect(result.tier).toBe('low');
      expect(requestAdapter).toHaveBeenCalledTimes(4);
    } finally {
      for(const release of stop.reverse())release();
      vi.restoreAllMocks();
      vi.unstubAllGlobals();
    }
  });
});
