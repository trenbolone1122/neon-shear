import {it,expect,describe} from 'vitest';
import {CpuAllocations,textureBytes} from '../../src/perf/residency';

describe('GPU inventory sizes',()=>{
  const basic={name:'test',width:4,height:4,depth:3,levels:3,samples:1,format:'rgba8unorm',dimension:'2d'};
  it('keeps array slices intact, but shrinks 3D depth when generating mip levels',()=>{
    expect(textureBytes(basic)).toBe((16+4+1)*4*3);
    expect(textureBytes({...basic,dimension:'3d'})).toBe((16*3+4+1)*4);
  });
  it('accounts for minimum one full block and multisample render targets',()=>{
    expect(textureBytes({...basic,format:'bc7-rgba-unorm'})).toBe(16*3*3);
    expect(textureBytes({...basic,levels:1,samples:4,format:'rgba16float'})).toBe(16*3*4*8);
    expect(textureBytes({...basic,format:'unreviewed'})).toBe(null);
  });
});

describe('retained CPU buffers',()=>{
  it('accounts for the entire underlying allocation once across aliases',()=>{
    const mem=new CpuAllocations();
    const blob=new ArrayBuffer(1024);
    expect(mem.add(new Uint16Array(blob,16,32),'index')).toBe(1024);
    expect(mem.add(new DataView(blob),'different view')).toBe(0);
    expect(mem.add(new Float32Array(blob,64,4),'other mesh')).toBe(0);
    expect(mem.add(new Float32Array(4),'other mesh')).toBe(16);
    expect(mem.groups).toEqual({index:1024,'other mesh':16});
    expect(mem.total).toBe(1040);
  });
  it('ignores missing, dropped and detached buffers',()=>{
    const mem=new CpuAllocations();
    const a=new Uint32Array(512);
    structuredClone(a,{transfer:[a.buffer]});
    expect(mem.add(a,'released')).toBe(0);
    expect(mem.add(new Uint8Array(0),'dropped')).toBe(0);
    expect(mem.add(undefined,'bitmap')).toBe(0);
    expect(mem.groups).toEqual({});
  });
});
