import * as T from 'three/webgpu';
import { createRendererHost, warmUp, type PostPipeline } from 'kiln-engine/render';
import { createNeonPost } from '../post';
import type { WorldRender } from '../world';
import type { Context } from './data';

export interface StudioView extends WorldRender {
  post:PostPipeline;
  /** A production view moves continuously. Studio takes can cut across
   * the district, so the world must explicitly discard the old view
   * history on a new slate, not on each frame of a camera move. */
  director:{cutId:number};
}

/** The diagnostic pages use the game pipeline, including the real district
 * light pools, sky, planar water, shadows and exposure. No studio lamps. */
export async function bindStudio(ctx:Context):Promise<StudioView> {
  const canvas=document.getElementById('game') as HTMLCanvasElement;
  const host=await createRendererHost({canvas,forceWebGL:!!ctx.flags.webgl,
    toneMapping:T.ACESFilmicToneMapping,exposure:1});
  if (ctx.flags.scale) host.setRenderScale(Number(ctx.flags.scale));
  const scene=new T.Scene();
  const camera=new T.PerspectiveCamera(69,canvas.clientWidth/canvas.clientHeight,.035,640);
  camera.position.set(1.4,1.62,-8.65);
  const post=createNeonPost(host.renderer,scene,camera,ctx);
  const view:StudioView={
    scene,canvas,host,camera,post,pinned:true,director:{cutId:0},
    resize() {
      if (host.resize()) {
        camera.aspect=canvas.clientWidth/canvas.clientHeight;
        camera.updateProjectionMatrix();
      }
    },
    render() {host.beginFrame();post.render();},
    stats:()=>({...host.stats(),post:post.effects}),
    view(eye,target,fov) {
      view.pinned=!!eye;
      if (!eye) return;
      const aim=target??[0,1.36,-12];
      camera.position.fromArray(eye);
      camera.lookAt(aim[0],aim[1],aim[2]);
      if (fov!==undefined) {
        camera.fov=fov;
        camera.updateProjectionMatrix();
      }
    },
    warmUp(onProgress) {
      view.resize?.();
      return warmUp(host.renderer,scene,camera,{render:()=>post.render(),onProgress,inFlight:1,frames:3});
    },
    dispose() {post.dispose();host.dispose();},
  };
  return view;
}
