/**
 * Planar reflection for the non-ocean section decks. The production renderer
 * uses a reversed depth buffer: the oblique near plane is clip.z == clip.w
 * and the opposite corners are at clip.z == 0. An ordinary near-zero clip
 * plane clips the street itself and reflects the underneath of the road.
 * The two conventions share the same inverse-projection construction below.
 */
import * as T from 'three/webgpu';
import { texture,uniform } from 'three/tsl';
import { ReflectionWindow } from '../perf/passBounds';
import { MirrorFootprint } from '../perf/mirrorFootprint';
import { picture,submissionPolicy } from '../perf/picture';
interface ReflectionFrame {
  camera:T.PerspectiveCamera;renderer:T.WebGPURenderer;scene:T.Scene;material:T.Material;
}

export function wetMirror() {
  const window=new ReflectionWindow();
  const layout=picture(),scale=layout.mirror;
  // Native graphs do not allocate any correction nodes. The reduced
  // target is an independent fraction of the drawing buffer, never of
  // the lower-resolution world pass. Both reflected views use real
  // neighbouring rays and the same projected receiving region.
  const footprint=scale===1?undefined:new MirrorFootprint();
  footprint?.configure(scale,true,1,layout.mirrorFloor);
  const minimum=new T.Vector2(2,2);
  const rt=new T.RenderTarget(2,2,{type:T.HalfFloatType,samples:0,generateMipmaps:true,
    minFilter:T.LinearMipmapLinearFilter,magFilter:T.LinearFilter});
  rt.texture.name='Wharf / reflected radiance';
  const reflected=new T.PerspectiveCamera();
  reflected.name='Wharf / tide mirror';
  const eye=new T.Vector3(),normal=new T.Vector3(0,1,0),forward=new T.Vector3(),dest=new T.Vector3();
  const plane=new T.Plane(),clip=new T.Vector4(),corner=new T.Vector4(),size=new T.Vector2();
  const level=uniform(0),node=texture(rt.texture) as any;
  node.setUpdateMatrix(false);
  node.targetLevel=level;
  let inside=false,renders=0,resizes=0,area=1,skipped=0;
  node.updateBeforeType=T.NodeUpdateType.RENDER;
  node.updateBefore=({camera,scene,renderer,material}:ReflectionFrame)=>{
    if (inside || !camera.isPerspectiveCamera || !material.visible) return false;
    if (area<.00025) {skipped++;return false;}
    camera.getWorldPosition(eye);
    const y=level.value;
    if (eye.y<y+.013) return false;
    renderer.getDrawingBufferSize(size);
    // A reduced reflection has its own sampling grid, not a smaller
    // projection or a smaller wet receiving region. Apply the guard in
    // physical target pixels after resizing. The actual player image and
    // foreground stay native. Trilinear mip sampling remains in the road
    // material, including the original bilinear magnification filter.
    reflected.userData.nativeWidth=size.x;
    reflected.userData.nativeHeight=size.y;
    const ratio=submissionPolicy.scale||scale;
    if(ratio!==1)size.multiplyScalar(ratio).floor().max(minimum);
    footprint?.fit(size);
    if (rt.width!==size.x || rt.height!==size.y) {
      rt.setSize(size.x,size.y);
      resizes++;
    }
    window.apply(rt);
    footprint?.guard(rt);
    reflected.coordinateSystem=camera.coordinateSystem;
    reflected.near=camera.near;reflected.far=camera.far;
    reflected.layers.mask=camera.layers.mask;
    reflected.position.set(eye.x,2*y-eye.y,eye.z);
    forward.set(0,0,-1).transformDirection(camera.matrixWorld).reflect(normal);
    reflected.up.set(0,1,0).transformDirection(camera.matrixWorld).reflect(normal);
    dest.copy(reflected.position).add(forward);
    reflected.lookAt(dest);reflected.updateMatrixWorld();
    const projection=reflected.projectionMatrix.copy(camera.projectionMatrix);
    const e=projection.elements;
    e[8]*=-1;e[12]*=-1;
    footprint?.project(e);
    const inv=reflected.projectionMatrixInverse.copy(projection).invert();
    plane.set(normal,-y+.018).applyMatrix4(reflected.matrixWorldInverse);
    clip.set(plane.normal.x,plane.normal.y,plane.normal.z,plane.constant);
    const near=camera.reversedDepth?1:camera.coordinateSystem===T.WebGPUCoordinateSystem?0:-1;
    const far=camera.reversedDepth?0:1;
    corner.set(Math.sign(clip.x)||1,Math.sign(clip.y)||1,far,1).applyMatrix4(inv);
    const denom=clip.dot(corner);
    if (denom<1e-6) return false;
    clip.multiplyScalar((far-near)/denom);
    e[2]=e[3]*near+clip.x;e[6]=e[7]*near+clip.y;
    e[10]=e[11]*near+clip.z;e[14]=e[15]*near+clip.w;
    inv.copy(projection).invert();
    const target=renderer.getRenderTarget(),mrt=renderer.getMRT(),clear=renderer.autoClear;
    const activeFace=renderer.getActiveCubeFace(),mip=renderer.getActiveMipmapLevel();
    inside=true;material.visible=false;
    try {
      renderer.setMRT(null);
      renderer.setRenderTarget(rt);
      renderer.autoClear=true;
      renderer.render(scene,reflected);
      renders++;
    } finally {
      renderer.setMRT(mrt);
      renderer.setRenderTarget(target,activeFace,mip);
      renderer.autoClear=clear;material.visible=true;inside=false;
    }
    return true;
  };
  return {node,level,window,footprint,get renders(){return renders;},get area(){return area;},get skipped(){return skipped;},
    get resizes(){return resizes;},
    coverage(fraction:number) {
      area=Math.min(1,fraction);
      // Stop below 0.025% of the image. Disable sampling the old radiance
      // simultaneously, so the last street never leaks into the next one.
      if (area<.00025) level.value=-4096;
    },
    dispose(){rt.dispose();node.dispose();}};
}
