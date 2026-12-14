import * as T from 'three/webgpu';
import { createLightPool } from 'kiln-engine/render';
import { District,at,tint } from '../world/blueprint';
import { serviceLights } from '../world/worklights';
import { skyDome } from '../sky/sump';
import { haze,volume } from './atmosphere';
import { fallingWater } from './rain-lens';
import { PracticalSurvey,registerLamp } from './emitters';
import { PointHandoff } from '../perf/pointHandoff';
import { installedTier } from '../perf/quality';
import { picture,pictures } from '../perf/picture';
import type { RainState } from './weather';
import { openVolume } from './froxel';
import { qualities,type Tier } from './strata';
import type { PracticalField } from './light-field';

type Vector=ReturnType<typeof at>;
interface Flood {position:Vector;target:Vector;rgb:number;power:number;angle:number;range:number;mist:number;}
export function fixtures(city:District) {
  return new PracticalSurvey(city,[...serviceLights(city),...city.projectors]);
}

function workLamp(scene:T.Scene,n:number) {
  const light=new T.SpotLight(0xdde7ff,.01,42,.45,.76,2);
  light.name='Quay / service lamp '+n;
  light.castShadow=true;
  // ShadowNode's default cache is keyed on the viewing camera. The
  // secondary road camera and the eye have the same caster layers,
  // projectors and matrices; the first to draw supplies both views.
  light.shadow.autoUpdate=false;
  light.shadow.needsUpdate=true;
  const extent=picture().work;
  light.shadow.mapSize.set(extent,extent);
  light.shadow.radius=2.1;
  light.shadow.normalBias=.026;
  light.shadow.bias=-.00018;
  light.shadow.camera.near=.26;
  light.shadow.camera.far=47;
  scene.add(light,light.target);
  const scatter=volume();
  return {
    light,scatter,owner:-1,weight:0,pose:registerLamp(light),
    set(f:Flood|undefined,intensity:number) {
      // Do not redraw an unassigned, zero-intensity projector once its
      // target is resident. Rebinding and all active lights, even during
      // their fade, refresh every frame using the current caster poses.
      // Froxel injection reads the last completed matrix until ShadowNode
      // starts this frame's actual pass. Never advance that matrix here.
      if (f||!light.shadow.map) light.shadow.needsUpdate=true;
      if (f) {
        light.color.set(f.rgb);light.intensity=f.power*intensity;
        light.position.copy(f.position);light.target.position.copy(f.target);
        light.distance=f.range;light.angle=f.angle;
      } else light.intensity=0;
      scatter.drive(light,intensity*(f?.mist??0));
    },
    dispose() {scene.remove(light,light.target);light.dispose();},
  };
}

/** Three shadow views, 16 point slots and a sky fill. The renderer's light
 * list is constant, leaving four slots for the combat/impact rig. Specular
 * pools, decals and emissive geometry keep independent colour temperatures. */
export function illuminate(renderer:T.WebGPURenderer,scene:T.Scene,camera:T.PerspectiveCamera,
  city:District,weather:T.Texture,clock:{value:number},sheet:PracticalSurvey,rainState:RainState,
  field:PracticalField|null) {
  const oldBg=scene.background,oldFog=scene.fogNode,oldEnv=scene.environment,oldPower=scene.environmentIntensity;
  const oldType=renderer.shadowMap.type,wasCasting=renderer.shadowMap.enabled;
  const dome=skyDome(city.seed);
  scene.environment=dome.env; scene.environmentIntensity=.56;
  // The horizon has exactly the same volumetric ray as the opaque world.
  // Using scene.background for it would carve a silhouette out of every fog bank.
  dome.sky.mapping=T.UVMapping;
  const skyGeo=new T.SphereGeometry(362,100,48);
  skyGeo.scale(-1,1,1);
  const skyMat=new T.MeshBasicMaterial({map:dome.sky,fog:true,depthWrite:false});
  const sky=new T.Mesh(skyGeo,skyMat);
  sky.name='Horizon / outer lifts';sky.frustumCulled=false;
  sky.renderOrder=899;scene.add(sky);
  scene.background=new T.Color(0x243545);
  const hemi=new T.HemisphereLight(0x9acaff,0xa27870,.214);
  const key=new T.DirectionalLight(0xb5dcff,.655);
  renderer.shadowMap.enabled=true;
  renderer.shadowMap.type=T.PCFShadowMap;
  key.castShadow=true;
  key.shadow.autoUpdate=false;
  key.shadow.needsUpdate=true;
  const level=installedTier('high');
  const size=pictures[level].sun;
  key.shadow.mapSize.set(size,size);
  key.shadow.radius=2.4;
  key.shadow.normalBias=.031;
  key.shadow.bias=-.000067;
  Object.assign(key.shadow.camera,{near:.5,far:139,left:-37,right:37,top:37,bottom:-37});
  key.shadow.camera.updateProjectionMatrix();
  scene.add(hemi,key,key.target);
  const places=sheet.finish().floods;
  scene.userData.rain=rainState;
  const pivot=new T.Vector3(),dir=new T.Vector3(),globs=[workLamp(scene,0),workLamp(scene,1)];
  const selected=new Int16Array(globs.length),weights=new Float32Array(globs.length);
  const pit=at(city.sections[3],3.961,4.713,13.211);
  const query=new URLSearchParams(location.search);
  const preference=query.get('fogQuality')??(query.get('quality')==='auto'?level:query.get('quality'))??level;
  const tier:Tier=Object.hasOwn(qualities,preference)?preference as Tier:'high';
  const air=field?openVolume(renderer,scene,camera,city,field,key,globs,places,rainState,tier):null;
  if(!air) scene.fogNode=haze(globs.map(l=>l.scatter),weather,clock,new T.Vector3(pit.x,pit.y,pit.z));
  const rain=fallingWater(city,scene,camera,clock,rainState);
  const count=16,pool=createLightPool(scene,camera,{slots:count});
  const surface=pool.slots.map(registerLamp);
  const release=new PointHandoff(count);
  const nearest=new Int32Array(count), owners=new Int32Array(count), distance=new Float32Array(count);
  owners.fill(-1);
  let active=0;
  function update(dt:number) {
    const eye=camera.position;
    rainState.update(clock.value,dt,eye);
    sheet.returns.update(camera,dt);
    sky.position.copy(eye);
    camera.getWorldDirection(dir);
    pivot.copy(eye).addScaledVector(dir,8);
    const sx=Math.round(pivot.x*8)*.125,sy=Math.round(pivot.y*8)*.125,sz=Math.round(pivot.z*8)*.125;
    key.target.position.set(sx,sy,sz);
    key.position.set(sx+15,sy+61,sz-42);
    key.shadow.needsUpdate=true;
    selected.fill(-1); weights.fill(2704);
    for (let i=0;i<places.length;i++) {
      const f=places[i],p=f.position,q=f.target;
      const x=pivot.x-(p.x+q.x)*.5,y=pivot.y-(p.y+q.y)*.5,z=pivot.z-(p.z+q.z)*.5;
      const d=x*x+y*y+z*z;
      let j=globs.length-1;
      if (d>=weights[j]) continue;
      while (j>0&&d<weights[j-1]) {selected[j]=selected[j-1];weights[j]=weights[j-1];j--;}
      selected[j]=i;weights[j]=d;
    }
    // Keep the actual fixture when two lights trade distance rank.
    if (globs[0].owner===selected[1]||globs[1].owner===selected[0]) {
      const swap=selected[0];selected[0]=selected[1];selected[1]=swap;
      const d=weights[0];weights[0]=weights[1];weights[1]=d;
    }
    for (let i=0;i<globs.length;i++) {
      const lamp=globs[i];
      const strength=Math.max(0,Math.min(1,(2704-weights[i])/1072));
      if (lamp.owner!==selected[i] && lamp.weight>.013 && dt<.2) {
        lamp.weight=Math.max(0,lamp.weight-dt*5);
      } else {
        lamp.owner=selected[i];
        lamp.weight+=(strength-lamp.weight)*Math.min(1,dt*12.6);
      }
      lamp.set(places[lamp.owner],lamp.weight);
      lamp.light.userData.projector=lamp.owner;
      lamp.pose.write(sheet.spots[lamp.owner]?.emitter??null,city);
    }
    nearest.fill(-1);distance.fill(2025);
    for (let i=0;i<city.lamps.length;i++) {
      const src=city.lamps[i],p=src.position;
      if(src.ownerId&&city.unpowered(src.ownerId)) continue;
      const d=((p.x-pivot.x)**2+(p.y-pivot.y)**2+(p.z-pivot.z)**2)/Math.min(1.6,.71+src.strength*.006);
      if (d>=distance[count-1]) continue;
      let j=count-1;
      while (j>0 && d<distance[j-1]) { nearest[j]=nearest[j-1];distance[j]=distance[j-1];j--; }
      nearest[j]=i; distance[j]=d;
    }
    active=0;
    for (let i=0;i<count;i++) {
      const n=nearest.indexOf(owners[i]);
      if (n>=0 && owners[i]>=0) {
        nearest[n]=-1;
        if (release.retiring(i)) release.cancel(i);
      } else {
        const owner=owners[i],lamp=pool.slots[i];
        const id=owner>=0?city.lamps[owner].ownerId:0;
        // Rank changes are optical transitions, not electrical events.
        // A broken circuit or a covered camera cut remains instantaneous.
        if (owner>=0&&!(id&&city.unpowered(id))&&release.hold(i,lamp.intensity,dt)) {
          lamp.intensity=release.level[i];
          continue;
        }
        release.cancel(i);
        owners[i]=-1;lamp.intensity=0;surface[i].write(null,city);
      }
    }
    let j=0;
    for (let i=0;i<count;i++) {
      // Do not update position, colour, distance or the paired SourcePose
      // during release. The source is pinned until intensity reaches zero.
      if (release.retiring(i)) {active++;continue;}
      if (owners[i]<0) {
        while (j<count && nearest[j]<0) j++;
        if (j===count) continue;
        owners[i]=nearest[j++];
      }
      const source=city.lamps[owners[i]],l=pool.slots[i],color=tint(source.tint);
      l.userData.beacon=owners[i];
      surface[i].write(sheet.points[owners[i]].emitter,city);
      l.position.copy(source.position);l.color.setRGB(color.x,color.y,color.z);
      const saturation=Math.max(color.x,color.y,color.z)-Math.min(color.x,color.y,color.z);
      const energy=.497+.256*Math.min(1,1.27*saturation);
      l.intensity+=(source.strength*energy-l.intensity)*Math.min(1,dt*11);
      l.distance=source.range;l.decay=2;
      active++;
    }
  }
  update(1);
  air?.submit(clock.value,-4096);
  return {
    update,
    integrate:(elevation:number)=>air?.submit(clock.value,elevation),
    state:()=>({sources:city.lamps.length,slots:count,active,shadowCasters:3,worklights:places.length,
      rain:rain.state(),fog:air?.state(),practicals:sheet.state(),ribbons:sheet.returns.stats}),
    dispose() {
      scene.remove(hemi,key,key.target,sky);skyGeo.dispose();skyMat.dispose();
      pool.dispose();hemi.dispose();key.dispose();
      rain.dispose();rainState.dispose();delete scene.userData.rain;air?.dispose();
      globs.forEach(s=>s.dispose());
      scene.environment=oldEnv;scene.environmentIntensity=oldPower;scene.fogNode=oldFog;scene.background=oldBg;
      renderer.shadowMap.enabled=wasCasting;renderer.shadowMap.type=oldType;dome.dispose();
    },
  };
}
