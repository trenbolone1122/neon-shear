import {describe,it,expect,vi} from 'vitest';
import {gzipSync} from 'node:zlib';
import {createHash} from 'node:crypto';
import {createAssets} from 'kiln-engine';
import {managedPayload,packetBytes,restorePayload} from '../../src/perf/payload';
import {portableDigest} from '../../src/perf/contentDigest';
import {installTransport} from '../../src/perf/transport';
import {assertBitmap} from '../../src/perf/bitmap';
import {sourceFor} from '../../src/perf/textureSource';

const raw=Buffer.from(JSON.stringify({roles:Array(128).fill('shield')}));
function packed(source=raw) {
  const deflated=gzipSync(source);
  const head=Buffer.alloc(48);
  head.write('NSP1');
  head.writeUInt32LE(deflated.length,4);
  head.writeUInt32LE(source.length,8);
  head.writeUInt32LE(1,12);
  createHash('sha256').update(source).digest().copy(head,16);
  return new Uint8Array(Buffer.concat([head,deflated]));
}
describe('Sealed, independently decodable game payloads',()=>{
  it('verifies subviews and every padding boundary without Web Crypto',()=>{
    for(const length of [0,1,2,3,7,15,31,55,56,57,62,63,64,65,119,120,121,127,128,16243,1048567]) {
      const chunk=new Uint8Array(length+16).subarray(9,length+9);
      for(let i=0;i<length;i++)chunk[i]=((29*i)^(i>>>3))&255;
      const expected=createHash('sha256').update(chunk).digest();
      expect(Buffer.from(portableDigest(chunk)).equals(expected)).toBe(true);
    }
    const million=new Uint8Array(1000000).fill(97);
    expect(Buffer.from(portableDigest(million)).toString('hex')).toBe(
      'cdc76e5c9914fb9281a1c7e284d73e67f1809a48a497200e046d39ccc7112cd0');
  });
  it('does not relax digest verification in a sandboxed WorkerGlobalScope',async()=>{
    for(const crypto of [undefined,{}, {subtle:undefined}]) {
      vi.stubGlobal('crypto',crypto);
      try {
        const valid=packed(),corrupt=valid.slice();
        corrupt[23]^=128;
        expect(Buffer.from(await restorePayload(valid)).equals(raw)).toBe(true);
        await expect(restorePayload(corrupt)).rejects.toThrow(/SHA-256/);
      } finally {vi.unstubAllGlobals();}
    }
  });
  it('restores identity including subviews and bypasses original authoring bytes',async()=>{
    const input=packed();
    const block=new Uint8Array(input.length+33);
    block.set(input,7);
    const frame=block.subarray(7,7+input.length);
    expect(packetBytes(frame)).toBe(raw.length);
    expect(Buffer.from(await restorePayload(frame)).equals(raw)).toBe(true);
    expect(await restorePayload(raw)).toBe(raw);
  });
  it('rejects undersized, oversized, truncated, mislabelled and corrupted packets',async()=>{
    await expect(restorePayload(packed().subarray(0,32))).rejects.toThrow();
    for(const offset of [4,8,12,16,47,48,49,50,packed().length-1]) {
      const damage=packed();
      damage[offset]^=1;
      await expect(restorePayload(damage)).rejects.toThrow();
    }
    const excessive=packed();
    const table=new DataView(excessive.buffer);
    for(const n of [1,193*1024*1024,raw.length-1]) {
      table.setUint32(8,n,true);
      table.setUint32(excessive.length-4,n,true);
      await expect(restorePayload(excessive)).rejects.toThrow();
    }
  });
  it('leaves Vite imports, external sources, image codecs, and unknown types alone',()=>{
    for(const url of ['assets/enemies/gunner.1.glb','./assets/viewmodel/motion.bin?rev=2',
      'assets/enemies/gunner.far.bin','assets/enemies/blade.motion.json','assets/viewmodel/atelier.hdr'])
      expect(managedPayload(url)).toBe(true);
    for(const url of ['assets/worker-001.js','assets/enemies/hero/base.4096.ktx2','assets/enemies/../x.bin',
      '/assets/enemies/unrelated.json','https://invalid.example/assets/enemies/blade.1.glb','chunks.json',
      'assets/enemies/etch.png','assets/basic.wasm','assets/enemies/other.icon'])
      expect(managedPayload(url)).toBe(false);
  });
  it('shares an in-flight restore, preserves subdirectory resolution, and unwinds once',async()=>{
    const bytes=packed();
    const files=[],undo=[];
    const fetch=vi.fn(async(url)=>{
      files.push(url);
      return new Response(bytes.slice(),{status:200});
    });
    const assets=createAssets({fetch,manifestUrl:null,base:'./release/'});
    const ctx={assets,scope:{add:call=>undo.push(call)}};
    const original=assets.bytes;
    installTransport(ctx);
    installTransport(ctx);
    expect(undo).toHaveLength(1);
    const url='assets/enemies/blade.json';
    const [data,text,object]=await Promise.all([assets.bytes(url),assets.text(url),assets.json(url)]);
    expect(text).toBe(raw.toString());
    expect(Buffer.from(data).equals(raw)).toBe(true);
    expect(object.roles).toHaveLength(128);
    expect(files).toEqual(['./release/'+url]);
    undo[0]();
    expect(assets.bytes).toBe(original);
  });
});

describe('Sealed release texture paths',()=>{
  it('uses only marker-advertised tiers and never selects BC7 on Ultra',()=>{
    expect(sourceFor('ultra',4096,null)).toEqual({container:'png',edge:4096});
    for(const marker of ['webp','webp;4096','webp;4096;2048;1024'])
      expect(sourceFor('ultra',4096,marker)).toEqual({container:'webp',edge:4096});
    expect(sourceFor('high',4096,'webp;4096')).toEqual({container:'ktx2',edge:4096});
    expect(sourceFor('medium',2048,'webp;4096')).toEqual({container:'ktx2',edge:4096});
    expect(sourceFor('low',1024,'webp;4096;2048')).toEqual({container:'ktx2',edge:2048});
    expect(sourceFor('low',1024,'webp;4096;2048;1024')).toEqual({container:'ktx2',edge:1024});
    for(const invalid of ['','webp;1024','webp;4096;1024','png;4096','webp;4096;0'])
      expect(()=>sourceFor('high',4096,invalid)).toThrow();
  });
  it('rejects ordinary VP8, transparent, and substituted 2K sheets before decoding',()=>{
    const data=Buffer.alloc(40);
    data.write('RIFF');data.writeUInt32LE(data.length-8,4);data.write('WEBPVP8L',8);
    data[20]=47;
    data.writeUInt32LE(4095+4095*16384,21);
    expect(()=>assertBitmap(data,'webp')).not.toThrow();
    for(const i of [4,8,12,15,20,21,22,23,24]){
      const bad=Buffer.from(data);bad[i]^=16;
      expect(()=>assertBitmap(bad,'webp')).toThrow();
    }
    expect(()=>assertBitmap(data,'png')).toThrow();
  });
});
