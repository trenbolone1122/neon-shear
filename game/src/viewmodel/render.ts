import * as T from 'three/webgpu';
import { showFatal, type GameContext, type RenderBinding } from 'kiln-engine';
import { warmUp, Governor, disposeDeep,
  type PostPipeline, type RendererHost } from 'kiln-engine/render';
import { createRendererHost } from '../lighting/gl-boot';
import { softwareRenderer } from '../perf/adapter';
import { confirmSoftware } from '../ui/software';
import { CameraDirector } from 'kiln-engine/camera';
import { createNeonPost } from '../post';
import { FirstPerson } from './rig';
import { beginChassis } from '../perf/chassisStream';
import { installTransport } from '../perf/transport';
import { rememberBasis } from '../perf/basisHandoff';
import { beginDistrict } from '../perf/districtForge';
import { warmSurfaces } from '../enemies/data';
import { calibrate,safeDisplay,scaleLadder } from '../perf/calibration';
import { pictures } from '../perf/picture';
import { GraphicsSession } from '../ui/recovery';

export type Context=GameContext<any,any,any>;
export interface View extends RenderBinding {
  readonly host:RendererHost;
  readonly scene:T.Scene;
  readonly camera:T.PerspectiveCamera;
  readonly post:PostPipeline;
  readonly vm:FirstPerson;
  readonly governor:Governor;
  readonly director:CameraDirector;
  readonly graphics?:GraphicsSession;
  pinned:boolean;
  restorePlayer?:()=>void;
}

/** Native world depth and dedicated foreground depth share one linear
 * composite, one display transfer, and one Kiln clock. The dev page uses the
 * same creation path with the smaller inspection set replacing the district. */
export async function createShearView(ctx:Context,lab=false):Promise<View> {
  const graphics=lab?undefined:new GraphicsSession(ctx);
  // Keep compressed distribution bytes out of the model parser, motion
  // sampler and collision builder, starting with the first boot request.
  installTransport(ctx);
  const canvas=document.getElementById('game') as HTMLCanvasElement;
  const host=await createRendererHost({
    canvas,forceWebGL:!!ctx.flags.webgl,maxPixelRatio:2,
    recover:graphics?device=>graphics.lost(device):undefined,
    onLost(message) {
      ctx.log.error('render',message);
      ctx.loop.stop();
      showFatal(message);
    }
  });
  if (!lab&&softwareRenderer(host)&&(!ctx.flags.manual||ctx.flags.confirmSoftware)) {
    await confirmSoftware(document);
    // A click or space press in the notice must not transfer to the
    // player or the focused title action after the district is ready.
    ctx.raw.releaseAll();
  }
  const scene=new T.Scene();
  scene.name=lab?'Atelier 17':'District';
  const aspect=()=>Math.max(1,canvas.clientWidth)/Math.max(1,canvas.clientHeight);
  const camera=new T.PerspectiveCamera(lab?55:69,aspect(),lab?.008:.06,lab?55:640);
  if (!lab) camera.position.set(0,1.62,0);
  const director=new CameraDirector();
  const forced=Number(ctx.flags.scale);
  if (forced>0) host.setRenderScale(forced);
  const calibrated=await calibrate(ctx,host,lab,graphics?.installed??undefined);
  if (graphics) graphics.installed=calibrated.tier;
  const governor=new Governor({ladder:scaleLadder(calibrated.tier),downAfter:4,upAfter:7});
  const adaptive=!lab&&!ctx.flags.manual&&!forced&&pictures[calibrated.tier].adaptive;
  governor.enabled=adaptive&&ctx.settings.get('autoScale')===true;
  let queued=0;
  governor.holdFor(3.25);
  if(!lab)void beginChassis(ctx,host.renderer);
  if(!lab)beginDistrict(ctx);
  ctx.boot.set(10,'Fitting the gauntlets');
  let vm:FirstPerson;
  try {
    vm=await rememberBasis(host.renderer,()=>FirstPerson.load(ctx,host,scene,lab));
  } catch(e) {
    host.dispose();
    throw e;
  }
  vm.resize(aspect());
  if(!lab)warmSurfaces(ctx,host.renderer);
  const post=createNeonPost(host.renderer,scene,camera,ctx,color=>vm.composite(color));
  const baseline=Number(ctx.settings.get('bloom'));
  if (Number.isFinite(baseline)) post.set('bloom',baseline);
  const view:View={
    host,scene,camera,vm,canvas,director,post,governor,graphics,pinned:false,
    resize() {
      if (!host.resize()) return;
      camera.aspect=aspect();
      camera.updateProjectionMatrix();
      vm.resize(camera.aspect);
    },
    view(position,target,fov) {
      view.pinned=!!position;
      vm.root.visible=!position||lab;
      if (!position) {
        director.cut();
        view.restorePlayer?.();
        if (lab) {
          camera.position.set(0,0,0);
          camera.quaternion.identity();
          camera.fov=vm.book.fov;
          camera.updateProjectionMatrix();
        }
      } else {
        camera.position.fromArray(position);
        camera.up.set(0,1,0);
        const at=target??[0,1.6,0];
        camera.lookAt(at[0],at[1],at[2]);
        if (fov) {
          camera.fov=fov;
          camera.updateProjectionMatrix();
        }
      }
    },
    render(_alpha,dt) {
      if (host.lost) return;
      host.beginFrame();
      post.render();
      if (!governor.enabled||ctx.loop.manual) return;
      // Governor tracks sustained frame time but assumes that a decision
      // changes the image immediately. Freeze its probe until the first
      // safe menu frame so the measured benefit belongs to the new scale.
      if (queued) {
        if(safeDisplay(ctx.screens.top?.name,ctx.loop.paused)) {
          host.setRenderScale(queued);
          queued=0;
        }
        return;
      }
      if(ctx.loop.paused)return;
      const change=governor.update(dt,dt*1000);
      if (change)queued=change.step.scale;
    },
    async warmUp(onProgress) {
      view.resize?.();
      // Both warm-up calls are intentionally sequential. Three maintains a
      // single render target binding across asynchronous compilation.
      vm.play?.set(false);
      const foreground=await warmUp(host.renderer,vm.scene,vm.camera,{
        onProgress:(f,m)=>onProgress(f*(vm.play?.145:.29),m),render:()=>post.render(),frames:2,inFlight:1,
      });
      if(vm.play){
        try {
          await vm.play.warm(host,()=>warmUp(host.renderer,vm.scene,vm.camera,{
            onProgress:(f,m)=>onProgress(.145+f*.145,m),render:()=>post.render(),frames:2,inFlight:1,
          }));
        }catch(error){
          vm.play.dispose();
          vm.play=undefined;
          if(host.lost)throw error;
          ctx.log.warn('render','Could not prepare the fitted foreground. Using the full model.');
        }
      }
      // The foreground pass can consume a dirty flag on a static light
      // while the district is still culled. Refresh at the first real
      // post draw *after* Kiln reveals meshes and forces instance counts.
      // Then expire the temporary, fully-revealed shadow map. A hidden
      // warm-up actor must never leave a silhouette on the title image.
      const refreshShadows=()=>{
        scene.traverse(node=>{
          const light=node as T.Light & {shadow?:T.LightShadow};
          if (light.isLight&&light.shadow) light.shadow.needsUpdate=true;
        });
      };
      let first=true;
      try {
        const district=await warmUp(host.renderer,scene,camera,{
          onProgress:(f,m)=>onProgress(.29+f*.71,m),
          render:()=>{
            if (first) {refreshShadows();first=false;}
            post.render();
          },
          frames:4,inFlight:1,
        });
        return {foreground,district};
      } finally {
        refreshShadows();
      }
    },
    stats() {
      return {...host.stats(),post:post.effects,governor:governor.state(),
        adaptive:governor.enabled,pendingScale:queued||null,quality:calibrated,inspection:lab};
    },
    dispose() {
      post.dispose();
      vm.dispose();
      if (lab) disposeDeep(scene);
      host.dispose();
    },
  };
  ctx.scope.add(ctx.settings.onChange((key:string,v:unknown)=>{
    if (key==='bloom') post.set('bloom',Number(v));
    if (key==='autoScale') {
      governor.enabled=!!v&&adaptive;
      if(!governor.enabled&&queued) {
        const index=governor.ladder.findIndex(step=>Math.abs(step.scale-host.renderScale)<.001);
        governor.setIndex(Math.max(0,index),'Automatic scaling disabled');
        queued=0;
      }
    }
  }),'view/governor settings');
  return view;
}
