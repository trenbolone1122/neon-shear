import * as T from 'three/webgpu';
import { axis, button, createGame, createPointerLook, defineModule } from 'kiln-engine';
import { warmUp } from 'kiln-engine/render';
import { createRendererHost } from '../lighting/gl-boot';
import { createNeonPost } from '../post';
import { MOVE, services, type Checkpoint } from '../shared/contracts';
import { createWorldModule, type WorldContext, type WorldRender } from './index';
import { movementMask, type CityPhysics } from './collision';
import { V,at,solidMask } from './blueprint';
import { passMeter } from './pass-meter';
import { frameMeter } from './frame-meter';
import { auditClock } from './audit-clock';
import { beginDistrict } from '../perf/districtForge';
import { tierLens } from './tier-lens';

const actions={
  right:axis({neg:['KeyA'],pos:['KeyD']}), forward:axis({neg:['KeyS'],pos:['KeyW']}),
  height:axis({neg:['KeyQ'],pos:['KeyE']}), boost:button('ShiftLeft'), jump:button('Space'),
  fly:button('KeyF'),next:button('BracketRight'),previous:button('BracketLeft'),
};
const position=V(), delta=V(), movement=V();
let yaw=0,pitch=0, index=0,free=true,speedY=0;
let frames:ReturnType<typeof frameMeter>;
let clock:ReturnType<typeof auditClock>;
let mute='none';
// A moving rail may call world.aim on every frame. A discontinuous
// inspection cut, as on a covered gameplay respawn, is explicit.
const director={cutId:0};

function teleport(cp: Checkpoint) {
  Object.assign(position,cp.position); position.y+=MOVE.capsuleHeight/2+0.04;
  yaw=cp.yaw;pitch=0; index=cp.id;speedY=0;
}

async function createView(ctx: WorldContext): Promise<WorldRender> {
  beginDistrict(ctx);
  const canvas=document.getElementById('game') as HTMLCanvasElement;
  const host=await createRendererHost({ canvas,forceWebGL:!!ctx.flags.webgl,toneMapping:T.ACESFilmicToneMapping,exposure:1 });
  if (ctx.flags.scale) host.setRenderScale(Number(ctx.flags.scale));
  const scene=new T.Scene(),camera=new T.PerspectiveCamera(69,canvas.clientWidth/canvas.clientHeight,0.06,640);
  camera.position.set(0,MOVE.eyeHeight,0);
  // The inspector uses the shipping image path. Bloom, grade and AO must not be
  // matched by eye in a second compositor or disappear on integration.
  const post=createNeonPost(host.renderer,scene,camera,ctx);
  const options=new URLSearchParams(location.search);
  for (const effect of ['ao','bloom'] as const) if (options.has('no'+effect)) post.set(effect,0);
  const view:WorldRender={
    host,scene,camera,canvas,pinned:false,director,
    resize() {
      if (host.resize()) {camera.aspect=canvas.clientWidth/canvas.clientHeight;camera.updateProjectionMatrix();}
    },
    render() {
      frames.before();host.beginFrame();
      if(mute==='none') post.render();
      else {
        // A/B measurement only: after volume injection, and only for this
        // exposure. Never move a lamp, change its clock or re-bake the field.
        const dropped:[T.Light,number][]=[];
        for(const l of scene.children) {
          if(!(l instanceof T.PointLight||l instanceof T.SpotLight)) continue;
          const id=l instanceof T.SpotLight?'s'+l.userData.projector:'p'+l.userData.beacon;
          if(mute!==id&&mute!=='direct') continue;
          dropped.push([l,l.intensity]);l.intensity=0;
        }
        try {post.render();} finally {for(const [l,p] of dropped) l.intensity=p;}
      }
      frames.after();clock.submitted();
    },
    stats:()=>({...host.stats(),post:post.effects}),
    view(pos,target,fov) {
      view.pinned=!!pos;
      if (!pos) return;
      camera.position.fromArray(pos);
      const d=target??[0,1.6,0];
      camera.lookAt(d[0],d[1],d[2]);
      if (fov) {camera.fov=fov;camera.updateProjectionMatrix();}
    },
    warmUp(onProgress) {
      view.resize?.();
      return warmUp(host.renderer,scene,camera,{render:()=>post.render(),onProgress,inFlight:1,frames:3});
    },
    dispose() {post.dispose();host.dispose();},
  };
  frames=frameMeter(view);
  clock=auditClock(view);
  return view;
}
const walker=defineModule<WorldContext>({
  name:'scout', requires:['world'],
  init(ctx) {
    const v=ctx.render as WorldRender;
    (document.getElementById('legend') as HTMLElement).hidden=!!ctx.flags.nohud;
    const world=services.world as CityPhysics, R=world.rapier, physics=world.physicsWorld;
    teleport(world.playerStart);
    const controller=physics.createCharacterController(0.025);
    controller.enableSnapToGround(0.12);controller.enableAutostep(MOVE.stepUp,0.3,false);
    const body=physics.createRigidBody(R.RigidBodyDesc.kinematicPositionBased().setCcdEnabled(true));
    const capsule=physics.createCollider(R.ColliderDesc.capsule(MOVE.capsuleHeight/2-MOVE.capsuleRadius,MOVE.capsuleRadius)
      .setCollisionGroups(movementMask),body);
    const look=createPointerLook(v.host.canvas,{onMove(dx,dy) {
      yaw-=dx*0.002;pitch=Math.max(-1.5,Math.min(1.5,pitch-dy*0.002));
    }});
    v.host.canvas.onclick=()=>look.request();
    ctx.scope.add(()=>{v.host.canvas.onclick=null;look.dispose();physics.removeCharacterController(controller);physics.removeRigidBody(body);},'scout');
    this.fixed=(dt)=>{
      if (v.pinned) return;
      const a=ctx.actions;
      if (a.stepPressed('fly')) {free=!free;speedY=0;}
      const n=+a.stepPressed('next')-+a.stepPressed('previous');
      if (n) teleport(world.checkpoints[Math.max(0,Math.min(world.checkpoints.length-1,index+n))]);
      const vel=free?(a.value('boost')?56:15):(a.value('boost')?MOVE.skateMax:MOVE.runSpeed);
      const right=a.value('right'),fwd=a.value('forward'),d=vel*dt/Math.max(1,Math.hypot(right,fwd));
      const horiz=free?Math.cos(pitch):1;
      delta.x=d*(Math.cos(yaw)*right-Math.sin(yaw)*fwd*horiz);
      delta.z=-d*(Math.sin(yaw)*right+Math.cos(yaw)*fwd*horiz);
      if (free) {
        position.x+=delta.x;position.z+=delta.z;
        position.y+=d*(Math.sin(pitch)*fwd+a.value('height'));
      } else {
        if (controller.computedGrounded() && a.stepPressed('jump')) speedY=MOVE.jumpSpeed;
        speedY=Math.max(-MOVE.surfCap,speedY-MOVE.gravity*dt);
        delta.y=speedY*dt;
        body.setTranslation(position,true);
        physics.propagateModifiedBodyPositionsToColliders();
        controller.computeColliderMovement(capsule,delta,R.QueryFilterFlags.EXCLUDE_SENSORS,movementMask);
        controller.computedMovement(movement);
        position.x+=movement.x;position.y+=movement.y;position.z+=movement.z;
        if (controller.computedGrounded()) speedY=0;
        for (const cp of world.checkpoints) {
          if (cp.id>index && Math.hypot(cp.position.x-position.x,cp.position.y-position.y,cp.position.z-position.z)<cp.radius) index=cp.id;
        }
        for (const box of world.killVolumes) {
          if (position.x<box.min.x || position.x>box.max.x || position.z<box.min.z || position.z>box.max.z || position.y>box.max.y) continue;
          if (position.y>=box.min.y) teleport(world.checkpoints[index]);
        }
      }
      body.setNextKinematicTranslation(position);
    };
    this.late=()=>{
      if (v.pinned) return;
      v.camera.position.set(position.x,position.y+MOVE.eyeHeight-MOVE.capsuleHeight/2,position.z);
      v.camera.rotation.set(pitch,yaw,0,'YXZ');
    };
    this.state=()=>({free,index,position:[position.x,position.y,position.z],camera:v.camera.position.toArray(),pinned:v.pinned});
    const meter=passMeter(v);
    const inspection=new URLSearchParams(location.search).has('tierAudit')?tierLens():null;
    if(inspection)ctx.scope.add(inspection.restore,'standalone tier audit');
    ctx.scope.add(meter.restore,'single-frame pass meter');
    ctx.scope.add(clock.restore,'timestamp audit');
    ctx.scope.add(frames.dispose,'display-rate frame trace');
    this.commands={walk:(on=true)=>{free=!on;speedY=0;},passBegin:meter.begin,passEnd:meter.end,
      ...(inspection?{tier:inspection.select,tierReset:inspection.reset,tierSample:inspection.sample}:{}),
      meter:(circuit='none')=>mute=circuit,cut:()=>++director.cutId,auditBegin:clock.begin,auditEnd:clock.end,
      // Inspector only. Require a real, exposed surface on the named
      // placement. Keep this separate from director cuts (camera history).
      fracture:(section:number,type:string,index=0)=>{
        const p=world.plan.props.filter(p=>p.section===section&&p.type===type)[index];
        if(!p||!world.plan.breakableProps.has(p.ownerId))throw Error('No fixture '+type+' #'+index);
        const solids=world.plan.sections[section].solids.filter(o=>o.surface.ownerId===p.ownerId&&o.surface.kind==='breakable');
        for(const b of solids.reverse())for(const [dx,dy,dz] of [[0,0,1],[1,0,0],[-1,0,0],[0,0,-1],[0,1,0]]) {
          const span=.381+Math.abs(dx*b.size.x+dy*b.size.y+dz*b.size.z)*.5;
          const eye=at(b,dx*span,dy*span,-dz*span);
          const dir=V(b.origin.x-eye.x,b.origin.y-eye.y,b.origin.z-eye.z);
          const hit=world.raycast(eye,dir,span+.009,solidMask);
          if(!hit.hit||hit.distance<.117||hit.surface?.kind!=='breakable'||hit.surface.ownerId!==p.ownerId)continue;
          return world.breakProp(p.ownerId,{attack:'travel',point:{...hit.point},swingId:index,
            planeNormal:hit.normal,edgeDir:V(1,0,0),speed:17.5,from:dir});
        }
        throw Error('Fixture blocked '+type+' #'+index);
      },
      frameBegin:frames.begin,frameEnd:frames.end,frameNo:()=>ctx.loop.clock.frame};
  },
});
// Isolated optics flights intentionally have no pooled VFX. Combined
// stills use the real module, its service, FX subscriptions and draw path,
// never additional inspector sprites or handwritten stand-in petals.
const modules=[createWorldModule({teleport,inspector:true}),walker];
if(new URLSearchParams(location.search).has('districtVfx')) {
  const loaders=import.meta.glob<typeof import('../vfx')>('../vfx/index.ts');
  if(!loaders['../vfx/index.ts'])throw Error('This inspector lacks the VFX package');
  modules.push((await loaders['../vfx/index.ts']()).createVfxModule());
}
await createGame({name:'NEON SHEAR',actions,modules,render:createView});
