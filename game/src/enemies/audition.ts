import * as T from 'three/webgpu';
import { HDRLoader } from 'three/addons/loaders/HDRLoader.js';
import { button,createGame,defineModule } from 'kiln-engine';
import { createRendererHost,warmUp } from 'kiln-engine/render';
import { Foundry,roleNames,type Role,type Context,type Stage } from './data';
import { Battalion,Poses,hasStorage } from './armour';
import { Fields } from './field';
import { Joints } from './joints';
import { prepareDistance } from './distant';
import { loadMotion,Travel,type Beat } from './capture';
import { Playback } from './playback';
import { Procession,exercises,type Exercise } from './procession';
import { Layer } from '../shared/contracts';

/** Isolated retarget viewer. Compare two synchronized views of the same
 * posed production mesh, not a pair of Blender previews. Running without
 * the district removes combat, other actors, VFX and post from candidate
 * evaluation. The real 120 Hz fixed clock, PBR shader, material arrays,
 * shadow meshes, bone storage and LOD index streams stay active.
 *
 * enemies.html?audition&role=brute&track=attackA&bank=candidates/brute.motion.json
 * audition.play(track, rate, fade), audition.seek(seconds),
 * audition.detail(0..3), audition.track(id), audition.power(on).
 */
const v=()=>new T.Vector3();
const up=new T.Vector3(0,1,0);
const tint=new T.Vector3(.673,.812,.974);
const flags={
  audition:{type:'bool',default:true},
  role:{type:'enum',options:roleNames,default:'brute'},
  bank:{type:'string',default:''},
  track:{type:'string',default:''},
  detail:{type:'int',default:0,min:0,max:3},
  pace:{type:'number',default:1,min:.125,max:2},
  travel:{type:'bool',default:true},
  chain:{type:'bool',default:false},
  exercise:{type:'enum',options:exercises,default:'strike'},
  entry:{type:'string',default:'walk'},
  angle:{type:'number',default:90,min:-180,max:180},
  cycles:{type:'number',default:1.68,min:.5,max:4},
} as const;
const actions={next:button('ArrowRight'),previous:button('ArrowLeft'),pause:button('Space'),
  level:button('KeyL'),reset:button('KeyR'),back:button('Comma'),advance:button('Period')};

/** Continuous cyclorama from the floor through a rolled cove. A lit
 * seam under every 25 cm of travel makes false root sliding visible.
 * The grid is static in the ground plane, not baked into a backdrop. */
function cyc(scene:T.Scene) {
  const surface=new T.BufferGeometry();
  const p:number[]=[],idx:number[]=[],uv:number[]=[];
  const row=(z:number,y:number,u:number)=>{
    const i=p.length/3;
    p.push(-40,y,z,40,y,z);uv.push(-40,u,40,u);
    if (i) idx.push(i-2,i-1,i,i,i-1,i+1);
  };
  row(28,0,-28);row(-8,0,8);
  for (let i=1;i<=48;i++) {
    const u=i/48*Math.PI*.5;
    row(-8-3*Math.sin(u),3-3*Math.cos(u),8+u*3);
  }
  row(-11,24,8+Math.PI*1.5+21);
  surface.setAttribute('position',new T.Float32BufferAttribute(p,3));
  surface.setAttribute('uv',new T.Float32BufferAttribute(uv,2));
  surface.setIndex(idx);surface.computeVertexNormals();
  const grid=document.createElement('canvas');
  grid.width=grid.height=1024;
  const g=grid.getContext('2d')!;
  g.fillStyle='#25323f';g.fillRect(0,0,1024,1024);
  for (let j=0;j<4;j++) {
    g.fillStyle=j?'#2b3845':'#364653';
    const wide=j?2:4;
    g.fillRect(j*256,0,wide,1024);g.fillRect(0,j*256,1024,wide);
  }
  g.fillStyle='#93847d';
  for (let j=0;j<50;j++) {
    if (j%5===0) g.fillRect(j*20.48-2,0,4,19);
    else g.fillRect(j*20.48-1,0,2,8);
  }
  const map=new T.CanvasTexture(grid);
  map.wrapS=map.wrapT=T.RepeatWrapping;map.anisotropy=8;map.colorSpace=T.SRGBColorSpace;
  const finish=new T.MeshStandardMaterial({map,metalness:.158,roughness:.751});
  const floor=new T.Mesh(surface,finish);floor.receiveShadow=true;
  scene.add(floor);
  return ()=>{map.dispose();finish.dispose();surface.dispose();scene.remove(floor);};
}
async function bind(ctx:Context):Promise<Stage> {
  const canvas=document.getElementById('game') as HTMLCanvasElement;
  const host=await createRendererHost({canvas,forceWebGL:!!ctx.flags.webgl,antialias:true,
    toneMapping:T.ACESFilmicToneMapping,exposure:1.156});
  if (ctx.flags.scale) host.setRenderScale(Number(ctx.flags.scale));
  const camera=new T.PerspectiveCamera(14,canvas.clientWidth/canvas.clientHeight,.087,180);
  const scene=new T.Scene();
  scene.background=new T.Color('#12202c');
  const probe='assets/viewmodel/atelier.hdr';
  ctx.assets.expect([probe]);
  const bytes=await ctx.assets.bytes(probe);
  const sky=new HDRLoader().createDataTexture(bytes.slice().buffer);
  sky.mapping=T.EquirectangularReflectionMapping;sky.needsUpdate=true;
  scene.environment=sky;scene.environmentIntensity=1.14;
  host.renderer.shadowMap.enabled=true;
  host.renderer.shadowMap.type=T.PCFShadowMap;
  const key=new T.DirectionalLight(0xfff3e7,2.742);
  key.position.set(4.15,8.47,4.64);
  key.castShadow=true;
  const sc=key.shadow.camera;
  sc.left=sc.bottom=-9;sc.right=sc.top=9;sc.near=.17;sc.far=24;
  sc.updateProjectionMatrix();
  key.shadow.mapSize.set(3072,3072);key.shadow.normalBias=.0064;
  key.shadow.bias=-.000081;key.shadow.radius=1.36;
  const fill=new T.DirectionalLight(0x83bfea,1.41);
  fill.position.set(-8.64,2.31,6.72);
  const edge=new T.DirectionalLight(0x80e2ff,3.174);
  edge.position.set(-4.67,3.11,-5.841);
  const warm=new T.DirectionalLight(0xff926e,1.317);
  warm.position.set(3.941,1.73,-3.23);
  const diffuse=new T.HemisphereLight(0xb8d0eb,0x53443e,.821);
  scene.add(key,key.target,fill,edge,warm,diffuse);
  const clean=cyc(scene);
  const photograph=()=>host.renderer.render(scene,camera);
  const view:Stage={
    canvas,host,scene,camera,
    resize() {
      if (host.resize()) {
        camera.aspect=canvas.clientWidth/canvas.clientHeight;
        camera.updateProjectionMatrix();
      }
    },
    render() {host.beginFrame();photograph();},
    stats:()=>({...host.stats()}),
    warmUp(onProgress) {
      view.resize?.();
      return warmUp(host.renderer,scene,camera,{
        render:photograph,frames:3,inFlight:1,onProgress,
      });
    },
    dispose() {clean();key.shadow.dispose();sky.dispose();host.dispose();},
  };
  return view;
}
class Wing {
  readonly joints=new Joints();
  readonly origin=v();
  readonly bend=v();
  readonly bounds=new T.Box3();
  readonly socket=v();
  readonly waist=v();
  readonly heelL=v();readonly heelR=v();
  yaw=0;
  constructor(readonly angle:number) {}
  place(track:Playback,delta:Travel,translate:boolean):void {
    const rig=this.joints;
    track.apply(rig);
    rig.yaw=Math.PI+this.yaw+delta.yaw;
    rig.foot.copy(this.origin);
    if (translate) rig.foot.add(this.bend.set(delta.x,0,delta.z).multiplyScalar(rig.size).applyAxisAngle(up,this.yaw));
    rig.build();
  }
}

/** No district/CityPhysics is loaded on this inspection page. Its
 * optional single-plate bench has one static floor and one production
 * Fragment, never a second simulation or step on the game's World. */
async function plateBench(ctx:Context,lane:Procession,poses:Poses) {
  const [{default:R},{Fragment}]=await Promise.all([
    import('@dimforge/rapier3d-compat'),import('../combat/fracture'),
  ]);
  const index=lane.joints.index.armour;
  if (index===undefined) throw Error('Missing front plate');
  await R.init();
  const world=new R.World(v().set(0,-26,0));
  world.timestep=1/120;
  world.createCollider(R.ColliderDesc.cuboid(12,.12,12).setTranslation(0,-.12,0)
    .setFriction(.72).setCollisionGroups((Layer.WorldSolid<<16)|Layer.Debris));
  const plate=new Fragment(10,world,R);
  const initial=new T.Matrix4(),final=new T.Matrix4();
  const plane=v().set(-.93,.374,.357).normalize().applyAxisAngle(up,lane.heading-Math.PI);
  const from=lane.direction.clone().negate();
  const edge=v().crossVectors(from,plane).normalize();
  const point=v();
  const row=poses.row(0,index);
  ctx.scope.add(()=>{plate.dispose();world.free();},'inspection / detached front plate');
  return {
    step(dt:number) {
      if (lane.tick===lane.interruptedAt) {
        const rig=lane.joints;
        initial.copy(rig.origins[index].skin);
        rig.point('armour',point);
        const hit={point,planeNormal:plane,edgeDir:edge,from,speed:21.8,attack:'slashR',swingId:1};
        plate.attach(lane.kit,index,initial,0,hit,1);
        plate.launch(hit,308);
      } else if (plate.active) {world.step();plate.step(dt);}
    },
    present() {
      if (!plate.active) return;
      plate.present(1);
      final.multiplyMatrices(plate.delta,initial);
      poses.set(row,final,null,0,0,0,tint,.126,plate.integrity);
    },
    reset(){plate.release();},
    state:()=>({enabled:plate.active,age:plate.age,displacement:plate.p.distanceTo(plate.origin)}),
  };
}
const audition=defineModule<Context>({
  name:'audition',
  async init(ctx) {
    const stage=ctx.render as Stage;
    const {scene,camera}=stage;
    const role=ctx.flags.role as Role;
    const foundry=new Foundry();
    ctx.scope.add(()=>foundry.dispose(),'audition / production materials');
    await foundry.load(ctx,stage,[role],true);
    const kit=foundry.get(role);
    const path=String(ctx.flags.bank||'assets/enemies/'+role+'.motion.json');
    const [bank]=await Promise.all([loadMotion(ctx,kit.spec,path),prepareDistance(ctx,foundry)]);
    const ids=Array.from(bank.clips.keys());
    const first=String(ctx.flags.track||(bank.clips.has('attackA')?'attackA':ids[0]));
    const play=new Playback(bank,first);
    const probe=new Playback(bank,first);
    const poses=new Poses(2,0,hasStorage(stage.host.renderer));
    const batch=new Battalion(kit,poses,foundry.surfaces,scene);
    const fields=new Fields(scene,2);
    ctx.scope.add(()=>{fields.dispose();batch.dispose();poses.dispose();},'audition / two angles');
    const wings=[new Wing(Math.PI*.5),new Wing(.672)];
    for (const wing of wings) wing.joints.setup(kit,wing.origin,Math.PI);
    const lamp=document.getElementById('legend')!;
    lamp.hidden=!!ctx.flags.nohud;
    let detail=Number(ctx.flags.detail??0);
    if (ctx.flags.chain) {
      const lane=new Procession(kit,bank,camera,first,String(ctx.flags.entry),Number(ctx.flags.angle)*Math.PI/180,
        Number(ctx.flags.cycles),ctx.flags.exercise as Exercise);
      const plate=lane.exercise==='fracture'?await plateBench(ctx,lane,poses):null;
      this.fixed=dt=>{lane.step(dt);plate?.step(dt);};
      this.render=()=>{
        batch.begin();fields.begin(lane.age);
        const exposed=lane.rig.gesture.broken;
        const impulse=exposed?.663*Math.exp(-.12*(lane.tick-lane.interruptedAt)):0;
        lane.joints.pose(0,poses,impulse,tint,.126,exposed?1<<lane.joints.index.armour:0);
        plate?.present();
        batch.instance(0,detail);
        if (role==='shield') fields.add(lane.joints);
        batch.commit();fields.commit();poses.upload();
        if (!lamp.hidden) {
          const p=lane.graph.play;
          lamp.textContent='K-'+kit.spec.seed+'     /     '+p.name.toUpperCase()+'     '+
            p.seconds.toFixed(3)+' s     /     L'+detail;
        }
      };
      this.reset=()=>{lane.reset();plate?.reset();};
      this.state=()=>({role,path,detail,plate:plate?.state(),triangles:batch.triangles,draws:batch.draws,lane:lane.state()});
      this.commands={sheet:()=>bank.manifest.clips,
        detail:(n:number)=>{if (!Number.isInteger(n)||n<0||n>=batch.groups.length) return false;detail=n;return true;}};
      return;
    }
    let rate=Number(ctx.flags.pace??1);
    let active=true;
    let travel=ctx.flags.travel!==false;
    let hold=0,wall=0;
    let serial=0;
    const beats:{tick:number;time:number;name:Beat}[]=[];
    const record=(name:Beat,time:number)=>{
      if (beats.length===32) beats.shift();
      beats.push({tick:serial,time,name});
    };
    const point=v();
    const resetMarks=()=>{beats.length=0;serial=hold=0;};
    /** Fit every authored frame, including both raised fists. Never
     * zoom in on a quiet frame and chase the limbs as they extend. */
    function frame(id:string) {
      probe.restart(id);
      for (const w of wings) {w.origin.setScalar(0);w.yaw=w.angle;w.bounds.makeEmpty();}
      for (let i=0;i<probe.track.meta.frames;i++) {
        probe.seek(i/probe.track.rate);
        for (const wing of wings) {
          wing.place(probe,probe.total,travel);
          const rig=wing.joints;
          for (const joint of kit.spec.joints) {
            const shape=joint.hurt;
            const box=wing.bounds;
            if (shape) {
              rig.point(joint.name,point,shape[0],shape[1],shape[2]);
              const r=Math.max(shape[3],shape[4],shape[5])*rig.size;
              box.expandByPoint(point.addScalar(r));
              box.expandByPoint(point.addScalar(-2*r));
            } else box.expandByPoint(rig.point(joint.name,point));
            if (joint.emit) box.expandByPoint(rig.point(joint.name,point,...joint.emit));
          }
        }
      }
      const aspect=camera.aspect;
      const margin=.11*kit.spec.scale;
      const height=Math.max(...wings.map(w=>w.bounds.max.y))+margin;
      const breadth=Math.max(...wings.map(w=>w.bounds.max.x-w.bounds.min.x))+margin*2;
      const span=Math.max(height*1.157,2.21*breadth/aspect);
      const distance=span*5.31;
      const mid=height*.468;
      camera.position.set(0,mid+.789*kit.spec.scale,distance);
      camera.lookAt(0,mid,0);
      camera.fov=2*Math.atan(.5*span/distance)*180/Math.PI;
      camera.updateProjectionMatrix();camera.updateMatrixWorld();
      for (let i=0;i<wings.length;i++) {
        const w=wings[i];
        const centre=(i?1:-1)*span*aspect*.245;
        const arc=Math.atan2(-centre,distance);
        w.yaw=w.angle+arc;
        w.bounds.getCenter(point);point.y=0;
        w.origin.set(centre,0,0).sub(point.applyAxisAngle(up,arc));
      }
    }
    function draw() {
      batch.begin();fields.begin(wall);
      for (let i=0;i<wings.length;i++) {
        const w=wings[i];
        w.place(play,play.total,travel);
        const rig=w.joints;
        rig.point('ankle_L',w.heelL,0,-.108,.062);
        rig.point('ankle_R',w.heelR,0,-.108,.062);
        rig.point('waist',w.waist);
        const terminal=kit.spec.joints.find(j=>j.emit);
        if (terminal) rig.point(terminal.name,w.socket,...terminal.emit!);
        rig.pose(i,poses,0,tint,.126);
        batch.instance(i,detail);
        if (role==='shield') fields.add(rig);
      }
      batch.commit();fields.commit();poses.upload();
      if (!lamp.hidden) {
        const stamp=beats.at(-1);
        const t=play.seconds.toFixed(3);
        lamp.textContent='K-'+kit.spec.seed+'   /   '+play.name.toUpperCase()+'    '+t+' s'+
          '    L'+detail+'   '+(active?'PLAY':'HOLD')+'   '+rate+'×   '+
          (stamp?stamp.name.toUpperCase()+' '+stamp.time.toFixed(3):'')+
          '\nSIDE    +    THREE QUARTER     /     ← →   CLIP     , .   FRAME     SPACE   HOLD     R   RESET';
      }
    }
    function show(id:string,speed=1,fade=0) {
      if (!bank.clips.has(id)||!(speed>0&&speed<=2&&fade>=0&&fade<=1)) return false;
      resetMarks();
      if (fade>0) play.cross(id,fade,false,true);
      else play.restart(id);
      frame(id);rate=speed;active=true;draw();
      return true;
    }
    function seek(seconds:number) {
      if (!Number.isFinite(seconds)) return false;
      active=false;resetMarks();
      play.seek(seconds);draw();
      return play.seconds;
    }
    function level(n:number) {
      if (!Number.isInteger(n)||n<0||n>=batch.groups.length) return false;
      detail=n;draw();return true;
    }
    show(first,rate);
    this.fixed=dt=>{
      const a=ctx.actions;
      const n=+a.stepPressed('next')-+a.stepPressed('previous');
      if (n) show(ids[(ids.indexOf(play.name)+n+ids.length)%ids.length],rate);
      if (a.stepPressed('level')) level((detail+1)%batch.groups.length);
      if (a.stepPressed('pause')) active=!active;
      if (a.stepPressed('reset')) show(play.name,rate);
      const jog=+a.stepPressed('advance')-+a.stepPressed('back');
      if (jog) seek(play.seconds+jog/play.track.rate);
      if (!active) return;
      wall+=dt;serial++;
      // A fixed camera keeps rooted moving cycles in frame by replaying
      // from the same rehearsal marks; no gameplay
      // motion is reset, because this stage owns a separate player.
      if (play.finished||play.cycles>0) {
        hold+=dt;
        if (hold>=.32||play.cycles>0) {
          play.restart(play.name);resetMarks();
        }
      }
      play.advance(dt,rate,record);
    };
    this.render=draw;
    this.reset=()=>{wall=0;show(first,Number(ctx.flags.pace??1));};
    this.state=()=>({role,path,ids,detail,travel,active,tick:serial,clock:wall,markers:beats.slice(),
      play:play.state(),rate,triangles:batch.triangles,draws:batch.draws,fov:camera.fov,
      views:wings.map(w=>({yaw:w.joints.yaw,foot:w.joints.foot.toArray(),tip:w.socket.toArray(),
        waist:w.waist.toArray(),left:w.heelL.toArray(),right:w.heelR.toArray()}))});
    this.text=()=>role+' '+play.name+' '+play.seconds.toFixed(3)+'s';
    this.commands={
      play:show,track:(id:string)=>show(id,rate),seek,detail:level,
      power:(enabled=true)=>{active=!!enabled;return active;},
      travel:(enabled=true)=>{travel=!!enabled;frame(play.name);draw();return travel;},
      sheet:()=>bank.manifest.clips,
    };
  },
});

export async function startAudition():Promise<void> {
  await createGame({name:'NEON SHEAR',fixedDt:1/120,maxSteps:12,actions,flags,modules:[audition],render:bind});
}
