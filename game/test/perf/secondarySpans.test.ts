import {describe,expect,it} from 'vitest';
import {BufferAttribute,InstancedBufferAttribute,InstancedBufferGeometry,Mesh} from 'three/webgpu';
import {SecondarySpans,jointRuns} from '../../src/perf/secondarySpans';
import {MAX_BONES,ROWS_PER_ACTOR} from '../../src/enemies/data';
import type {Poses} from '../../src/enemies/armour';

// Non-monotonic ordering is intentional. The cut command stream must
// follow index order, not joint order. Each block uses three distinct
// corners to expose a mixed-joint primitive in the rejection fixture.
const order=[2,2,0,3,1,2,1];
function fixture() {
  const g=new InstancedBufferGeometry();
  const kit=new Uint8Array(order.length*3*4);
  for(let t=0;t<order.length;t++) for(let k=0;k<3;k++) kit[(t*3+k)*4]=order[t];
  g.setAttribute('_kit',new BufferAttribute(kit,4,true));
  g.setIndex(Array.from({length:order.length*3},(_,i)=>i));
  const address=new InstancedBufferAttribute(new Float32Array(16),2);
  g.setAttribute('_address',address);
  const mesh=new Mesh(g);
  const poses={buffer:new Float32Array(6*ROWS_PER_ACTOR*24),capacity:3,storage:{} as NonNullable<Poses['storage']>};
  const stream=SecondarySpans.create(mesh,address,poses,4)!;
  const counts:number[]=[];
  const attach=(firstInstance=true)=>{
    const renderer={
      backend:{isWebGPUBackend:true,device:{features:{has:()=>firstInstance}}},
      info:{update:(_o:Mesh,n:number,k:number)=>counts.push(n*k/3)}};
    const call=(name:'onBeforeRender'|'onAfterRender')=>Reflect.apply(mesh[name],mesh,[renderer,null,null,g,null,null]);
    g.instanceCount=1;
    call('onBeforeRender');
    call('onAfterRender');
    return ()=>{counts.length=0;call('onBeforeRender');call('onAfterRender');};
  };
  const mask=(row:number,bits:number)=>{
    for(let i=0;i<4;i++) poses.buffer[(row+i)*24+3]=(bits&(1<<i))?1:0;
  };
  const assign=(rows:number[])=>{
    rows.forEach((row,i)=>address.setXY(i,row,i%2===0?.834:-.166));
    g.instanceCount=rows.length;
    stream.commit(rows.length);
    const streamOut:number[]=[];
    if(!g.indirect) {
      for(let i=0;i<rows.length;i++) for(let j=0;j<order.length;j++) streamOut.push(i*100+j);
    } else {
      for(const off of stream.offsets) {
        const a=stream.table.array,p=off/4;
        expect(off%20).toBe(0);
        expect(a[p+3]).toBe(0);
        for(let i=0;i<a[p+1];i++) for(let t=0;t<a[p]/3;t++) streamOut.push((a[p+4]+i)*100+a[p+2]/3+t);
      }
    }
    return streamOut;
  };
  return {mesh,g,kit,stream,counts,attach,mask,assign};
}

describe('Cut-joint secondary index spans',()=>{
  it('coalesces contiguous equal owners only and fails open on an unsafe source',()=>{
    const {g,kit}=fixture();
    expect(jointRuns(g,4)?.map(q=>[q.joint,q.first,q.end])).toEqual([
      [2,0,6],[0,6,9],[3,9,12],[1,12,15],[2,15,18],[1,18,21]]);
    kit[4]=3;
    expect(jointRuns(g,4)).toBeUndefined();
    kit[4]=2;
    g.index!.array[1]=700;
    expect(jointRuns(g,4)).toBeUndefined();
  });
  it('retains every primary, all parked rows, each partially live fragment and the original instance order',()=>{
    const x=fixture(),render=x.attach();
    const pair=[0,MAX_BONES,ROWS_PER_ACTOR,ROWS_PER_ACTOR+MAX_BONES,3*ROWS_PER_ACTOR+MAX_BONES];
    expect(x.g.indirect).toBe(x.stream.table);
    expect(x.counts).toEqual([order.length]);
    for(let a=0;a<16;a++) for(let b=0;b<16;b++) {
      x.mask(pair[1],a);x.mask(pair[3],b);
      const expected:number[]=[];
      for(let i=0;i<pair.length;i++) for(let j=0;j<order.length;j++) {
        const visible=i===1?a:i===3?b:15;
        if (visible&(1<<order[j])) expected.push(i*100+j);
      }
      expect(x.assign(pair)).toEqual(expected);
      expect(x.stream.triangles).toBe(expected.length);
      render();
      if(x.g.indirect) {
        expect(x.counts.length).toBe(x.stream.draws);
        expect(x.counts.reduce((s,n)=>s+n,0)).toBe(expected.length);
      } else expect([a,b]).toEqual([15,15]);
    }
    expect(x.assign([0,ROWS_PER_ACTOR]).length).toBe(14);
    expect(x.g.indirect).toBeNull();
  });
  it('leaves the stock draw untouched without indirect first instance support',()=>{
    const x=fixture();x.attach(false);
    expect(x.assign([0,MAX_BONES])).toHaveLength(14);
    expect(x.g.indirect).toBeNull();
    expect(x.stream.triangles).toBe(14);
    expect(x.stream.draws).toBe(1);
  });
  it('keeps a dirty prefix while off-camera and does not resend a stable mask',()=>{
    const x=fixture();x.attach();
    x.mask(MAX_BONES,4);
    x.assign([0,MAX_BONES]);
    const version=x.stream.table.version;
    const words=x.stream.table.updateRanges[0].count;
    x.assign([0,MAX_BONES]);
    expect(x.stream.table.version).toBe(version);
    x.mask(MAX_BONES,0);
    x.assign([0,MAX_BONES]);
    expect(x.stream.table.updateRanges[0].count).toBeGreaterThanOrEqual(words);
  });
});
