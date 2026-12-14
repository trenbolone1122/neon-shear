import type * as T from 'three/webgpu';
import { defineModule, type GameContext, type RenderBinding } from 'kiln-engine';
import type { RendererHost } from 'kiln-engine/render';
import { services, type Checkpoint } from '../shared/contracts';
import { CityPhysics } from './collision';
import { makeDistrict } from './district';
import { V, at, districts, type District } from './blueprint';
import { buildView, type DebugLayer } from './view';
import { survey } from './survey';
import { loadWordSheet } from '../lighting/surfaces';
import { pacePresentation } from './presentation';
import { takeDistrict } from '../perf/districtForge';

export type WorldContext=GameContext<any,any,any>;
export interface WorldRender extends RenderBinding {
  host: RendererHost; scene:T.Scene; camera:T.PerspectiveCamera; pinned:boolean;
  director?:{readonly cutId:number};
}
export { makeDistrict, CityPhysics };

/** Boot-only restoration, after collision and director construction.
 * Unlike a regular respawn no animated leaf, chime or VFX is enqueued.
 */
export function restoreGates(cleared:readonly number[]):boolean {
  return services.world instanceof CityPhysics&&services.world.gates.restore(cleared);
}

export function createWorldModule(opts: {teleport?:(cp: Checkpoint)=>void;inspector?:boolean} = {}) {
  let city: District;
  let world: CityPhysics;
  let view: ReturnType<typeof buildView>;
  let ctx: WorldContext, binding:WorldRender;
  let inspection:ReturnType<typeof survey>|null=null;
  let queueState:ReturnType<typeof pacePresentation>=null;
  let time=0;
  return defineModule<WorldContext>({
    name:'world',
    async init(c) {
      ctx=c;
      binding=ctx.render as WorldRender;
      queueState=pacePresentation(ctx,binding,opts.teleport&&new URLSearchParams(location.search).has('unpaced')?0:2);
      const R=(await import('@dimforge/rapier3d-compat')).default;
      await R.init();
      city=makeDistrict(ctx.rng.fork('world').seed);
      world=new CityPhysics(city,R,ctx.loop.fixedDt);
      services.world=world;
      ctx.scope.add(()=>{ if (services.world===world) services.world=null; world.dispose(); },'district collision');
      const [words,prepared]=await Promise.all([loadWordSheet(),takeDistrict(ctx,city)]);
      view=buildView(binding.host,binding.scene,binding.camera,city,words,!!ctx.flags.debug,binding.director,prepared);
      world.groundWetness=view.groundWetness;
      ctx.scope.add(()=>view.dispose(),'district meshes and lighting');
      world.onBreak=(id,cut)=>{
        if (!cut) return;
        const surface=city.solids[id-1].surface;
        ctx.events.emit('world:break',{ownerId:id,kind:surface.kind,at:cut.point,
          propType:city.breakableProps.get(id)?.type,material:surface.material});
      };
      world.onGate=event=>ctx.events.emit('world:gate',event);
      ctx.scope.add(ctx.events.on('encounter:start',({encounter}:{encounter:number})=>world.gates.start(encounter)),
        'interlock / approach');
      ctx.scope.add(ctx.events.on('encounter:clear',({encounter}:{encounter:number})=>world.gates.clear(encounter)),
        'interlock / release');
      ctx.scope.add(ctx.events.on('player:respawn',()=>world.gates.respawn()),'interlock / retry');
    },
    fixed(dt) {
      world.step(dt);
      time+=dt;
    },
    render(_alpha,dt) { view.render(dt,time); },
    state() {
      if (!world || !view) return {phase:'laying out district'};
      return { seed:world.seed, sections:city.sections.length, districts:districts.length, forks:city.branches.length,
        checkpoints:world.checkpoints.length, encounterCount:world.encounters.length, spawnCount:world.enemySpawns.length,
        grappleNodes:world.grappleNodes.length, killVolumes:world.killVolumes.length, ambientSpots:world.ambientSpots.length,
        colliders:world.colliders.length, sensors:world.sensors, props:city.props.length, breakables:city.breakableProps.size,
        broken:world.broken, rays:world.rays, steps:world.steps,
        gates:world.gates.snapshot(),finale:world.gates.status(city.encounters.length-1),
        navSearches:world.nav.searches, navExpanded:world.nav.expanded, validation:world.report,
        grappleSight:world.sight,survey:inspection,presentation:queueState?.(),...view.stats() };
    },
    text() {
      if (!world || !view) return 'District construction in progress';
      const v=view.stats();
      return 'Sluice Twelve: '+world.report.mainMetres+' m, '+city.branches.length+' relief lines, '+city.checkpoints.length+
        ' gates; '+world.colliders.length+' solids. '+world.report.gaps+' gaps certified. '+v.drawCalls+' visible chunks, '+v.triangles+' triangles.';
    },
    commands:{
      routes:()=>({main:city.sections.map(q=>({id:q.id,name:q.name,origin:q.origin,end:q.end,metres:q.travel,checkpoints:q.checkpoints})),side:city.branches}),
      stations:()=>city.checkpoints,
      teleport(index: number) {
        const cp=city.checkpoints[Number(index)];
        if (!cp) return false;
        binding.view?.(null);
        if (opts.teleport) opts.teleport(cp); else services.player?.respawn(cp);
        return true;
      },
      aim(id: number,x=0,height=1.62,s=0,aimX=0,aimY=1,aimS=22,fov=68) {
        const site=city.sections[Number(id)];
        if (!site) return false;
        const pos=at(site,x,height,s), target=at(site,aimX,aimY,aimS);
        binding.view?.([pos.x,pos.y,pos.z],[target.x,target.y,target.z],fov);
        return true;
      },
      fly(x?: number,y=2,z=0,tx=0,ty=1.6,tz=-20,fov=70) {
        binding.view?.(x===undefined?null:[x,y,z],[tx,ty,tz],fov);
        return true;
      },
      probe:(x: number,y: number,z: number)=>world.sampleAmbient(V(x,y,z)),
      // Only installed in the private world inspector. Drive the real
      // event handlers; inspecting a still must not bypass the actuator.
      ...(opts.inspector?{
        interlock(id:number,clear=false) {
          const q=city.encounters[id];
          if(!q) return false;
          ctx.events.emit(clear?'encounter:clear':'encounter:start',{encounter:q.id});
          return world.gates.status(q.id);
        },
      }:{}),
      moisture:(x:number,z:number)=>view.groundWetness(x,z),
      debug:(mode: DebugLayer='off')=>view.debug(mode),
      validate:()=>world.report,
      survey:()=>inspection=survey(world),
      resetProps:()=>world.reset(),
    },
  });
}
