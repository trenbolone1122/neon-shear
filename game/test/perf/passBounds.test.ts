import {describe,expect,it} from 'vitest';
import {Box3,BoxGeometry,Frustum,InstancedMesh,Matrix4,MeshBasicMaterial,PerspectiveCamera,
  RenderTarget,Vector3,WebGPUCoordinateSystem} from 'three/webgpu';
import {InstanceWindow,ReflectionWindow,scissorFrustum} from '../../src/perf/passBounds';

describe('per-camera submission',()=>{
  const cube=(x:number)=>new Box3(new Vector3(x-.2,-.2,-.2),new Vector3(x+.2,.2,.2));
  const pose=(x:number)=>new Matrix4().makeTranslation(x,0,0);
  const camera=(x:number)=>new Frustum().setFromProjectionMatrix(pose(-x));
  it('does not cull an uninitialized batch and never uses a whole-city sphere',()=>{
    const mesh=new InstancedMesh(new BoxGeometry(),new MeshBasicMaterial(),2);
    const window=new InstanceWindow(mesh);
    expect(mesh.intersectsFrustum(camera(300))).toBe(true);
    window.install(0,pose(-20),cube(-20));
    window.install(1,pose(20),cube(20));
    window.commit(2);
    expect(mesh.intersectsFrustum(camera(0))).toBe(false);
    expect(mesh.intersectsFrustum(camera(-20))).toBe(true);
    expect(mesh.intersectsFrustum(camera(20))).toBe(true);
    expect(mesh.count).toBe(2);
    window.commit(1);
    expect(mesh.intersectsFrustum(camera(20))).toBe(false);
    expect(mesh.count).toBe(1);
    window.commit(0);
    expect(mesh.visible).toBe(false);
  });
  it('retains unchanged poses, but refreshes a mutable pose every frame',()=>{
    const mesh=new InstancedMesh(new BoxGeometry(),new MeshBasicMaterial(),10);
    const window=new InstanceWindow(mesh);
    const a=pose(1);
    window.install(0,a,cube(1));window.commit(1);
    const v=mesh.instanceMatrix.version;
    window.install(0,a,cube(1));window.commit(1);
    expect(mesh.instanceMatrix.version).toBe(v);
    a.makeTranslation(10,0,0);
    window.install(0,a,cube(10),true);window.commit(1);
    expect(mesh.instanceMatrix.version).toBe(v+1);
    expect(mesh.intersectsFrustum(camera(10))).toBe(true);
    expect(mesh.intersectsFrustum(camera(1))).toBe(false);
    const matrix=new Matrix4();
    mesh.getMatrixAt(0,matrix);
    expect(matrix.elements[12]).toBe(10);
  });
  it('does not truncate an earlier dirty range when an upload is still pending',()=>{
    const mesh=new InstancedMesh(new BoxGeometry(),new MeshBasicMaterial(),2048);
    const window=new InstanceWindow(mesh);
    window.install(20,pose(20),cube(20));window.commit(21);
    window.install(0,pose(0),cube(0));window.commit(1);
    expect(mesh.instanceMatrix.updateRanges).toEqual([{start:0,count:21*16}]);
    mesh.instanceMatrix.clearUpdateRanges();
    window.install(0,pose(5),cube(5));window.commit(1);
    expect(mesh.instanceMatrix.updateRanges[0].count).toBe(16);
  });
});

describe('guarded full-size reflection',()=>{
  it('retains all four physical edges with an expanded upper-left WebGPU clip',()=>{
    const original=new Matrix4(),work=new Matrix4(),crop=new Frustum();
    const target=new RenderTarget(1920,1080),eye=new PerspectiveCamera();
    eye.coordinateSystem=WebGPUCoordinateSystem;
    target.scissor.set(282,107,512,267);
    expect(scissorFrustum(original,work,crop,eye,target)).toBe(false);
    target.scissorTest=true;
    expect(scissorFrustum(original,work,crop,eye,target)).toBe(true);
    const point=(x:number,y:number)=>new Vector3(x/960-1,1-y/540,.5);
    for(const x of [281,282,794,795])for(const y of [106,107,374,375])
      expect(crop.containsPoint(point(x,y))).toBe(true);
    for(const [x,y] of [[279,110],[484,104],[797,115],[285,377]])
      expect(crop.containsPoint(point(x,y))).toBe(false);
    expect(original.elements).toEqual(new Matrix4().elements);
    target.viewport.x=37;
    expect(scissorFrustum(original,work,crop,eye,target)).toBe(false);
    target.dispose();
  });
  it('does not disturb the two oblique depth rows on a perspective mirror',()=>{
    const target=new RenderTarget(1425,801),eye=new PerspectiveCamera(71,1425/801,.059,641);
    eye.coordinateSystem=WebGPUCoordinateSystem;
    Object.defineProperty(eye,'reversedDepth',{value:true});
    eye.updateProjectionMatrix();
    eye.position.set(18,1,28);eye.lookAt(17,3,-127);eye.updateMatrixWorld();
    target.scissorTest=true;
    target.scissor.set(0,501,1200,300);
    const transform=eye.projectionMatrix.clone();
    transform.elements[2]=-.005;
    transform.elements[6]=.123;
    transform.multiply(eye.matrixWorldInverse);
    const work=new Matrix4(),crop=new Frustum();
    expect(scissorFrustum(transform,work,crop,eye,target)).toBe(true);
    for(let k=0;k<16;k++)if(k%4>=2)expect(work.elements[k]).toBe(transform.elements[k]);
    target.dispose();
  });
  it('flips X and measures Y from the top, then resets to a full warm draw',()=>{
    const target=new RenderTarget(1920,1080);
    const window=new ReflectionWindow();
    const box=new Box3(new Vector3(.6,.4,0),new Vector3(.7,.5,.1));
    window.include(box,.44,new Matrix4());
    window.apply(target);
    expect(target.scissorTest).toBe(true);
    expect(window.fraction).toBeLessThan(.2);
    const {x,y,width,height}=target.scissor;
    expect(x+width).toBeLessThan(960);
    expect(y+height).toBeLessThan(540);
    expect(x).toBeLessThanOrEqual((.15-.041)*1920-64);
    expect(y).toBeLessThanOrEqual((.25-.049)*1080-64);
    window.reset();window.apply(target);
    expect(target.scissorTest).toBe(false);
    expect(window.fraction).toBe(1);
  });
  it('encloses every possible distorted tap for a slab crossing the camera plane',()=>{
    const target=new RenderTarget(1731,979);
    const camera=new PerspectiveCamera(73,1731/979,.06,450);
    camera.coordinateSystem=WebGPUCoordinateSystem;
    camera.position.set(.7,1.63,0);
    camera.lookAt(0,-1.2,-16);
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld();
    const clip=new Matrix4().multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse);
    const box=new Box3(new Vector3(-4,-.02,-25),new Vector3(12,.19,1.2));
    const window=new ReflectionWindow();
    window.include(box,0,clip);
    window.apply(target);
    const {x,y,width,height}=target.scissor;
    let samples=0;
    const p=new Vector3();
    for (let i=0;i<21;i++) for (let j=0;j<40;j++) for (let k=0;k<4;k++) {
      p.set(box.min.x+i/20*16,box.min.y+k/3*.21,box.min.z+j/39*26.2).project(camera);
      if (p.z<0||p.z>1||Math.abs(p.x)>1||Math.abs(p.y)>1) continue;
      const u=(1-p.x)*.5*target.width,v=(1-p.y)*.5*target.height;
      const dx=.041*target.width+64,dy=.049*target.height+64;
      samples++;
      if (x>Math.max(0,u-dx)||x+width<Math.min(target.width,u+dx)||
          y>Math.max(0,v-dy)||y+height<Math.min(target.height,v+dy)) {
        throw new Error('Clipped a sampled mip footprint');
      }
    }
    expect(samples).toBeGreaterThan(500);
    expect(window.fraction).toBeLessThan(.9);
  });
});
