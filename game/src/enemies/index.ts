import { defineModule } from 'kiln-engine';
import { services } from '../shared/contracts';
import { Foundry,roleFor,roleNames,MAX_ACTIVE,SECTION_BLOCK,type Context,type Stage } from './data';
import type { Effects } from '../vfx';
import { Director } from './director';
import { prepareDistance } from './distant';
import { SECTION_CAPACITY } from '../combat/section';
import { prepareSectionBatch,withSectionBatch } from '../perf/sectionBatch';
import { beginChassis } from '../perf/chassisStream';
import { laminateStats } from '../perf/laminates';

/** Called by the page's one-shot device-loss recovery, not by ordinary
 * deaths or retries. The application owns checkpoint placement and gate
 * geometry; the Director owns which residents remain in those rooms. */
export function clearedEncounters():number[] {
  const d=services.enemies;
  return d instanceof Director?d.clearedEncounters():[];
}

export function restoreEncounters(cleared:readonly number[]):boolean {
  const d=services.enemies;
  return d instanceof Director&&d.restoreEncounters(cleared);
}

export function createEnemyModule() {
  return defineModule<Context>({
    name:'enemies',
    requires:['world','vfx'],
    async init(ctx) {
      const stage=ctx.render as Stage;
      const world=services.world,fx=services.vfx as Effects;
      if (!world || !fx) throw new Error('The district and effects must load before the sentries');
      const foundry=new Foundry();
      ctx.scope.add(()=>foundry.dispose(),'sentry / assets');
      const posts=Array.from(world.enemySpawns).sort((a,b)=>a.encounter-b.encounter||a.id-b.id);
      const roles=Array.from(new Set(posts.map(roleFor)));
      const front=Array.from(new Set(posts.filter(p=>p.encounter<2).map(roleFor)));
      const stream=await beginChassis(ctx,stage.host.renderer);
      let batch;
      if(stream) {
        const assets=foundry.prepareSurfaces(ctx,stage.host.renderer);
        batch=await prepareSectionBatch(ctx.assets,[],MAX_ACTIVE+(stream.progressive?1:0),SECTION_CAPACITY,SECTION_BLOCK,
          stream.plans(roles));
        await Promise.all([assets,stream.install(foundry,roles,front,batch)]);
      } else {
        await foundry.load(ctx,stage,roleNames.filter(r=>roles.includes(r)));
        await prepareDistance(ctx,foundry);
        batch=await prepareSectionBatch(ctx.assets,Array.from(foundry.roster.values()),
          MAX_ACTIVE,SECTION_CAPACITY,SECTION_BLOCK);
      }
      const director=withSectionBatch(batch,()=>
        new Director(ctx,world,fx,foundry,stage,String(ctx.flags.quality??'high')));
      services.enemies=director;
      ctx.scope.add(()=>{
        if (services.enemies===director) services.enemies=null;
        director.dispose();
      },'sentry / rigs and shared-world shapes');
      ctx.scope.add(ctx.events.on('player:respawn',()=>director.respawn()),'sentry / retry');
      this.fixed=dt=>director.tick(dt,services.player);
      this.render=alpha=>director.draw(ctx.loop.manual?1:alpha);
      if(stream?.progressive) {
        for(const kit of stream.unadmitted())director.display?.prewarm(kit);
        stream.warmRole=director.warmRole.bind(director);
        this.end=()=>{
          if(ctx.loop.paused)director.display?.sync();
          stream.end(ctx.loop.paused);
        };
      }
      this.reset=()=>director.resetAll();
      this.state=()=>director.state();
      this.text=()=>director.text();
      this.commands={
        arena:(id:number)=>director.describe(id),
        roster:()=>Array.from(foundry.roster,([role,kit])=>({role,code:kit.spec.seed,
          size:kit.spec.size,joints:kit.spec.joints.length,triangles:kit.spec.meshes.map(m=>m.triangles),
          islands:kit.combatReady===false?0:kit.islands.pieces.length-1,
          mask:kit.readyMask??15,ready:kit.combatReady!==false})),
        streaming:()=>stream?.status()??{progressive:false,master:0,pending:[]},
        surfaces:()=>laminateStats(ctx),
        units:()=>director.state().units,
        resetEncounter:(id:number)=>{
          director.resetEncounter(id);
          // A manual encounter retry differs from a game restart, which
          // silently resets all seals from the district's own module.
          const lock=(world as typeof world & {gates?:{start(id:number):boolean}}).gates;
          lock?.start(id);
          return director.describe(id);
        },
        resetAll:()=>{director.resetAll();return true;},
      };
    },
  });
}
