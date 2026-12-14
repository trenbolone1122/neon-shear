import {describe,it,expect} from 'vitest';
import {
  Box3,BoxGeometry,Frustum,InstancedMesh,Matrix4,MeshBasicMaterial,PerspectiveCamera,
  Vector3,WebGPUCoordinateSystem
} from 'three/webgpu';
import {InstanceWindow} from '../../src/perf/passBounds';
import {entries,InstanceBands} from '../../src/perf/instanceBands';

function camera(x:number) {
  const c=new PerspectiveCamera(65,1,.1,80);
  c.position.x=x;
  c.coordinateSystem=WebGPUCoordinateSystem;
  c.updateProjectionMatrix();
  c.updateMatrixWorld();
  const vp=new Matrix4().multiplyMatrices(c.projectionMatrix,c.matrixWorldInverse);
  return new Frustum().setFromProjectionMatrix(vp,c.coordinateSystem,c.reversedDepth);
}
const left=camera(0),right=camera(50);
const corners=new Box3(new Vector3(-.5,-.5,-.5),new Vector3(.5,.5,.5));
function make(count:number) {
  const mesh=new InstancedMesh(new BoxGeometry(),new MeshBasicMaterial(),count);
  const bounds=new InstanceWindow(mesh);
  mesh.castShadow=true;
  const offset=13*20;
  const array=new Uint32Array(5*(17+entries(count)));
  array.set([180,mesh.count,27,71211,1907],offset/4);
  const bands=new InstanceBands(mesh,array,17,offset);
  function install(index:number,x:number) {
    const pose=new Matrix4().makeTranslation(x,0,-8);
    bounds.install(index,pose,corners.clone().applyMatrix4(pose));
  }
  function commit(n=count) {
    bounds.commit(n);
    array[offset/4+1]=n;
  }
  function decode(offsets:number[]) {
    const indices=[];
    for (const address of offsets) {
      const i=address/4;
      if(address%20!==0||array[i]!==180||array[i+2]!==27||array[i+3]!==71211||
          !array[i+1]||array[i+4]<1907||array[i+4]+array[i+1]>1907+count)
        throw Error('Bad indexed indirect command at '+address);
      for (let n=0;n<array[i+1];n++) indices.push(array[i+4]-1907+n);
    }
    return indices;
  }
  function select(frustum:Frustum) {
    const list:number[]=[];
    bands.append(list,frustum);
    return list;
  }
  return {mesh,offset,array,bands,install,commit,decode,select,bounds};
}
describe('Immutable indirect windows',()=>{
  it('respects all contiguous runs and triangular tails up to and beyond 16',()=>{
    let checked=0;
    for (const count of [2,3,4,8,15,16,17,18,25,37,65]) {
      const {install,commit,decode,select}=make(count);
      for (let start=0;start<count;start++) {
        for(let end=start+1;end<=count;end++) {
          for(let i=0;i<count;i++) install(i,i>=start&&i<end?0:50);
          commit();
          const indices=decode(select(left));
          if (indices.length!==end-start||indices.some((j,i)=>j!==start+i))
            throw Error('Wrong sub-draw: '+[count,start,end,indices].join('/'));
          checked++;
        }
      }
    }
    expect(checked).toBeGreaterThan(3500);
  });
  it('never overwrites pending outer camera ranges while admitting a different nested camera',()=>{
    const {array,install,commit,select,decode}=make(51);
    const primary:number[]=[],reflected:number[]=[];
    for(let i=0;i<51;i++) {
      const visible=i%4===2||i>29;
      install(i,visible?0:50);
      (visible?primary:reflected).push(i);
    }
    commit();
    const prior=array.slice();
    const direct=select(left),nested=select(right);
    expect(decode(nested)).toEqual(reflected);
    expect(decode(direct)).toEqual(primary);
    expect(array).toEqual(prior);
    expect(decode(select(left))).toEqual(primary);
  });
  it('retains full records at warm-up, when rebound, and with no valid survivors',()=>{
    const {mesh,offset,install,commit,select}=make(5);
    expect(select(left)).toEqual([offset]);
    for (let i=0;i<5;i++) install(i,50);
    commit();
    expect(select(left)).toEqual([offset]);
    install(2,0);commit();
    expect(select(left)).not.toEqual([offset]);
    mesh.frustumCulled=false;
    expect(select(left)).toEqual([offset]);
    mesh.frustumCulled=true;
    mesh.intersectsFrustum=()=>true;
    expect(select(left)).toEqual([offset]);
  });
  it('selects only the current count and follows changed matrix placements',()=>{
    const {offset,install,commit,decode,select}=make(16);
    for(let i=0;i<16;i++) install(i,i%2?50:0);
    commit(6);
    expect(decode(select(left))).toEqual([0,2,4]);
    expect(decode(select(right))).toEqual([1,3,5]);
    install(3,0);install(4,50);
    commit(9);
    expect(decode(select(left))).toEqual([0,2,3,6,8]);
    expect(decode(select(right))).toEqual([1,4,5,7]);
    commit(1);
    expect(select(left)).toEqual([offset]);
    expect(decode(select(left))).toEqual([0]);
  });
  it('retains float32-plane guard band and any absent temporary bounds',()=>{
    const {bounds,install,commit}=make(3);
    install(0,.505);install(1,.52);
    commit();
    const f=new Frustum();
    for(const p of f.planes) p.setComponents(-1,0,0,0);
    expect(bounds.admits(f,0)).toBe(true);
    expect(bounds.admits(f,1)).toBe(false);
    expect(bounds.admits(f,2)).toBe(true);
  });
  it('has a linear memory bound even with thousands of instances',()=>{
    expect(entries(1)).toBe(0);
    expect(entries(2)).toBe(3);
    for (const n of [2,21,1000,58000]) expect(entries(n)).toBeLessThanOrEqual(n*16);
  });
});
