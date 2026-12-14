import {defineModule} from 'kiln-engine';
import type {Context,View} from '../viewmodel/render';
import type {InspectRequest} from '../viewmodel/motion';
import {DistrictMix} from '../audio/district';
import {services,type Checkpoint,type GameEvents,type PlayerApi} from '../shared/contracts';
import {rebind,type Ports} from '../input';
import {EyeCamera} from './camera';
import {Pilot} from './pilot';
import {listenForFront} from './warning';
import {point,clamp} from './math';

type Death=Parameters<PlayerApi['kill']>[0];
const causes:Death[]=['explosion','laser','melee','projectile','void'];

export interface Seat {pilot:Pilot|null; input:Ports}

export function teleportPlayer(at:Checkpoint):void {
  services.player?.respawn(at);
}

export function createPlayerModule(seat:Seat) {
  return defineModule<Context>({
    name:'player',requires:['world','input'],
    init(ctx) {
      const view=ctx.render as View;
      if (!services.world) throw new Error('No district has registered collision');
      const {vm}=view;
      const entropy=ctx.rng.fork('player/inspection');
      const pilot=new Pilot(services.world,services,vm.atlas,
        <K extends keyof GameEvents>(name:K,value:GameEvents[K])=>ctx.events.emit(name,value),
        ()=>entropy.next(),(event,clip)=>ctx.events.emit('viewmodel:cue',{clip,event}));
      services.player=seat.pilot=pilot;
      ctx.scope.add(()=>{
        if (services.player===pilot) services.player=null;
        seat.pilot=null;
        pilot.dispose();
      },'player/collision');
      const camera=new EyeCamera(pilot,view,ctx);
      const attack=pilot.floorWarning;
      listenForFront(ctx,attack,()=>pilot.seconds);
      const sound=new DistrictMix(ctx,pilot);
      ctx.scope.add(ctx.events.on('enemy:nearMiss',(event:GameEvents['enemy:nearMiss'])=>{
        if (pilot.alive&&!pilot.inspection.active) pilot.response.pass(event,pilot.movement);
      }),'player/air displacement');
      pilot.edge.scenery=(point,weight,material)=>ctx.events.emit('player:surface',{point,weight,material});
      const reset=()=>{
        attack.cancel();
        seat.input.clear();
        ctx.actions.stopScript();
        sound.reset();
        pilot.restart();
        view.view?.(null);
        camera.late(0,1);
        ctx.loop.clock.scale=1;
        return true;
      };
      const face=(yaw:number,pitch=0)=>{
        if (!Number.isFinite(yaw)||!Number.isFinite(pitch)) return false;
        const move=pilot.movement;
        move.aim.set(yaw,pitch);
        move.yawPrevious=move.aim.yaw;
        move.pitchPrevious=move.aim.pitch;
        view.view?.(null);
        camera.late(0,1);
        return true;
      };
      this.fixed=dt=>{
        pilot.step(dt,seat.input.controls);
        camera.fixed();
        sound.fixed(dt);
      };
      this.late=(dt,alpha)=>{
        // VFX expires hit-stop against the wall clock in update(). Apply
        // the composed multiplier for the next live frame, never multiply
        // either fixed dt or an injected manual duration a second time.
        ctx.loop.clock.scale=pilot.alive?pilot.slowMo*(services.vfx?.timeScale??1):1;
        camera.late(dt,ctx.loop.manual?1:alpha);
        sound.late(dt);
      };
      this.render=(alpha,dt)=>camera.foreground(ctx.loop.manual?1:alpha,ctx.loop.paused?0:dt);
      this.state=()=>({...pilot.report(),camera:camera.state(),viewmodel:vm.state(),audio:sound.state(),
        clockScale:ctx.loop.clock.scale,fixed:ctx.loop.fixedDt});
      this.text=()=>{
        const p=pilot.position;
        const name=pilot.deck.name;
        const status=pilot.alive?pilot.state+' '+pilot.speed.toFixed(1)+' m/s':'rebuilding';
        return status+' at ('+p.x.toFixed(2)+', '+p.y.toFixed(2)+', '+p.z.toFixed(2)+
          '), gate '+pilot.checkpoint.id+'. '+name+' '+Math.round(pilot.deck.progress*100)+
          '%, '+(pilot.blade.active?'contact':'travel')+' '+pilot.blade.swingId+
          '. '+pilot.deaths+' deaths, '+pilot.respawns+' rebuilds.';
      };
      this.reset=reset;
      this.commands={
        reset,
        place:(x:number,y:number,z:number,yaw=0,pitch=0,vx=0,vy=0,vz=0)=>{
          if (!pilot.place(point(x,y,z),yaw,pitch,point(vx,vy,vz))) return false;
          view.view?.(null);
          camera.late(0,1);
          return true;
        },
        look:face,
        aimAt:(x:number,y:number,z:number)=>{
          const dx=x-pilot.eye.x,dy=y-pilot.eye.y,dz=z-pilot.eye.z;
          if (dx*dx+dy*dy+dz*dz<1e-8) return false;
          return face(Math.atan2(-dx,-dz),Math.atan2(dy,Math.hypot(dx,dz)));
        },
        inspect:(variant:InspectRequest='auto')=>pilot.inspect(variant),
        attack:(name='slashL')=>pilot.attack(name),
        deflect:()=>pilot.parry(),
        bindInspect:(code:string)=>rebind(ctx,'inspect','bindings',code),
        die:(cause:Death='void')=>{
          if (!causes.includes(cause)||!pilot.alive) return false;
          pilot.kill(cause,pilot.forward);
          return true;
        },
        retry:()=>{pilot.retry();camera.late(0,1);return true;},
        hints:()=>({nodes:pilot.world.grappleNodes,checkpoints:pilot.world.checkpoints,
          triggers:pilot.world.encounters,spawns:pilot.world.enemySpawns}),
        lens:(n:number)=>{
          if (!Number.isFinite(n)) return false;
          ctx.settings.set('fov',clamp(n,54,91));
          camera.late(0,1);
          return true;
        },
      };
    },
  });
}
