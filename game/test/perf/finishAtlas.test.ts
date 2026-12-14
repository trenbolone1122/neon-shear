import {describe,it,expect} from 'vitest';
import {FinishAtlas} from '../../src/perf/finishAtlas';

describe('district finish dictionary',()=>{
  it('keeps the seven channels bit-for-bit, including sign and out-of-range values',()=>{
    const table=new FinishAtlas();
    const p=new Float32Array([.0009,2.43,5,.0009,2.43,5,.0009,2.43,5,.0009,2.43,5]);
    const a=new Float32Array([34,6.57,90127,2.168,34,6.57,90127,2.168,34,-0,-93477,.09,34,0,-93477,.09]);
    const ids=table.press(p,a);
    expect(ids).toEqual(new Float32Array([0,0,1,2]));
    expect(table.entries).toBe(3);
    const packed=table.pixels();
    expect(packed.width).toBe(2048);
    expect(packed.height).toBe(1);
    for(let i=0;i<ids.length;i++) {
      const start=ids[i]*8;
      expect(packed.data.slice(start,start+3)).toEqual(p.slice(i*3,i*3+3));
      expect(packed.data.slice(start+4,start+8)).toEqual(a.slice(i*4,i*4+4));
      expect(Object.is(packed.data[start+5],a[i*4+1])).toBe(true);
    }
  });
  it('survives input subviews, row changes, collisions, rehash, and second-pass reuse',()=>{
    const count=54321;
    const p=new Float32Array(count*3+7).subarray(5,5+count*3);
    const a=new Float32Array(count*4+7).subarray(3,3+count*4);
    const table=new FinishAtlas();
    for(let i=0;i<count;i++) {
      p[3*i]=.083;p[3*i+1]=i%47;p[3*i+2]=(i%673)/143;
      a[4*i]=i%35;a[4*i+1]=9.12;a[4*i+2]=i-51345;a[4*i+3]=.805+i/1e5;
    }
    const ids=table.press(p,a);
    const again=table.press(p,a);
    const {data,height,width}=table.pixels();
    expect(table.entries).toBe(count);
    expect(table.vertices).toBe(count*2);
    expect(table.probes).toBeGreaterThan(0);
    expect(height).toBe(Math.ceil(count/1024));
    let errors=0;
    for(let i=0;i<count;i++) {
      if(ids[i]!==i||again[i]!==i)errors++;
      const column=(ids[i]&1023)*2,row=ids[i]>>>10;
      const first=(column+row*width)*4;
      for(let k=0;k<3;k++)if(!Object.is(data[first+k],p[3*i+k]))errors++;
      for(let k=0;k<4;k++)if(!Object.is(data[first+4+k],a[4*i+k]))errors++;
    }
    expect(errors).toBe(0);
  });
  it('does not accept truncated or misaligned channel buffers',()=>{
    const table=new FinishAtlas();
    expect(()=>table.press(new Float32Array(11),new Float32Array(16))).toThrow(/Mismatched/);
    expect(()=>table.press(new Float32Array(12),new Float32Array(15))).toThrow(/Mismatched/);
    expect(table.entries).toBe(0);
  });
});
