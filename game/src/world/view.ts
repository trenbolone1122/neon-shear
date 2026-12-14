import * as T from 'three/webgpu';
import { checkVertexBuffers, disposeDeep, processCpuRelease, releaseAfterUpload, type RendererHost } from 'kiln-engine/render';
import {diagnostics,type DiagnosticMode} from '../perf/diagnostics';
import {observeBox} from '../perf/continuity';
import {mirrorFrustum} from '../perf/passBounds';
import {districtSubmission} from '../perf/districtSubmission';
import type {Forged,Shape} from '../perf/forged';
import {pressSite} from '../perf/makePress';
import {alloyMaps} from '../lighting/foundry';
import { createSurfaces } from '../lighting/surfaces';
import { Coverage } from '../lighting/coverage';
import { fixtures,illuminate } from '../lighting/rig';
import { weather } from '../lighting/weather';
import { PracticalField } from '../lighting/light-field';
import { groundMask } from '../lighting/puddles';
import type { District } from './blueprint';
import { assemble } from './repertoire';

export type DebugLayer=DiagnosticMode;
type Draw={mesh:T.Mesh; bounds:T.Box3; far:number; tris:number; plane:number|null;active:boolean;primary:boolean};

export function buildView(host: RendererHost,scene: T.Scene,camera: T.PerspectiveCamera,city: District,words:T.Texture,
  debugEnabled=false,director?:{readonly cutId:number},prepared?:Forged) {
  const root=new T.Group();root.name='District / Sluice Twelve';scene.add(root);
  const rain=weather(city);
  const sheet=fixtures(city);
  const alloy=prepared?.alloy;
  const maps=alloy?alloyMaps(alloy.base,alloy.nrm,alloy.weather,alloy.enamel,alloy.n):undefined;
  const skins=createSurfaces(city.seed,words,rain,sheet.returns,maps);
  if(prepared)prepared.alloy=undefined;
  const groundWetness=groundMask(city,skins.maps);
  const field=(host.renderer.backend as any).isWebGPUBackend?new PracticalField(city):null;
  const shots: Draw[]=[],planes:Draw[]=[],coverage=new Coverage();
  const frustum=new T.Frustum(),echo=new T.Frustum(),clip=new T.Matrix4();
  const debug=diagnostics(debugEnabled,root,city);
  let totalTris=0;
  function submit({part:batch,name,section,reflect,shadow,y}:Shape) {
    const geometry=batch.geometry,far=214;
    sheet.capture(batch.phosphors,section);
    field?.capture(geometry);
    const mesh=new T.Mesh(geometry,reflect?skins.road:skins.material);
    mesh.name=name;mesh.matrixAutoUpdate=false;mesh.matrixWorldAutoUpdate=false;
    mesh.intersectsFrustum=f=>f.intersectsBox(geometry.boundingBox!);
    mesh.castShadow=shadow;mesh.receiveShadow=true;
    root.add(mesh);
    releaseAfterUpload(geometry);
    const record={mesh,bounds:geometry.boundingBox!,far,tris:batch.count,plane:reflect?y:null,
      active:false,primary:false};
    shots.push(record);
    if (reflect) planes.push(record);
    totalTris+=batch.count;
  }
  for (const site of city.sections) {
    // Completion order cannot change renderer IDs, lights, shadow queues
    // or assembly order. Keep original map order on every CPU topology.
    const pieces=prepared?.sites.get(site.id)??pressSite(city,site);
    for(const piece of pieces)submit(piece);
    prepared?.sites.delete(site.id);
  }
  const parts=assemble(root,city,skins.material,skins.glass,field,sheet,prepared?.masters);
  const rig=illuminate(host.renderer,scene,camera,city,skins.maps.fields,skins.time,sheet,rain,field);
  // Pack only after the field and fixture survey has consumed every source
  // channel. All coverage, motion and camera decisions remain per source.
  const submission=districtSubmission(host.renderer,scene,root,parts.records,{pages:true,memoize:true,primary:camera});
  totalTris+=parts.state().residentTris;
  const errors=checkVertexBuffers(root);
  if (errors.length) throw new Error('District attribute pressure: '+errors.join('; '));
  let visible=0, tris=0, processed=false;
  let cutSerial=-1;
  function render(dt: number, time: number) {
    if (!processed) {processCpuRelease(host.renderer,8192,true);processed=true;}
    debug?.update();
    skins.time.value=time;
    const serial=director?.cutId??0;
    const cut=serial!==cutSerial;
    cutSerial=serial;
    // Elapsed wall time, rotation and a long fixed step are not a cut.
    // Only the director may reset blends, including covered respawns.
    rig.update(cut?1:dt);
    camera.updateMatrixWorld(true);
    clip.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse);
    frustum.setFromProjectionMatrix(clip,camera.coordinateSystem,camera.reversedDepth);
    visible=tris=0;
    for (let j=0;j<shots.length;j++) {
      const shot=shots[j];
      const active=shot.bounds.distanceToPoint(camera.position)<=shot.far+(shot.active&&!cut?4:0);
      const primary=active&&frustum.intersectsBox(shot.bounds);
      if (shot.active!==active) observeBox(shot.mesh.name,'stream',+shot.active,+active,shot.bounds,0,false,cut);
      else if (primary!==shot.primary) observeBox(shot.mesh.name,'visibility',+shot.primary,+primary,shot.bounds,0,true,cut);
      shot.active=active;
      shot.primary=primary;
      // A building out of the main eye may still be in a projector or
      // reflected camera. Use its tight per-pass frustum test above.
      shot.mesh.visible=active&&(primary||shot.mesh.castShadow);
      if (primary) { visible++;tris+=shot.tris; }
    }
    let nearest=Infinity,elevation=0,fraction=0;
    for (let j=0;j<planes.length;j++) {
      const p=planes[j],y=p.plane!;
      if (!p.primary||camera.position.y<y+.013) continue;
      const d=p.bounds.distanceToPoint(camera.position);
      if (d<nearest&&coverage.fraction(p.bounds,y,clip)>0) {
        nearest=d;elevation=y;
      }
    }
    const window=skins.reflect.window;
    window.reset();
    if (nearest<Infinity) for(let j=0;j<planes.length;j++) {
      const p=planes[j];
      if (p.primary) window.include(p.bounds,elevation,clip);
      if (p.primary&&p.plane===elevation) fraction+=coverage.fraction(p.bounds,elevation,clip);
    }
    skins.elevation(elevation);
    skins.reflect.coverage(fraction);
    scene.userData.mirrorElevation=skins.reflect.level.value;
    const mirror=mirrorFrustum(frustum,echo,skins.reflect.level.value);
    parts.update(camera.position,frustum,time,dt,cut,mirror);
    submission.sync();
    visible+=parts.draws;tris+=parts.triangles;
    rig.integrate(skins.reflect.level.value);
  }
  return {
    render,groundWetness,
    debug:(mode:DebugLayer)=>debug?.set(mode)??'off',
    stats:()=>({drawCalls:visible,triangles:tris,totalTris,chunks:shots.length,debugMode:debug?.mode??'off',lights:rig.state(),
      submission:submission.stats(),assemblies:parts.state(),reflectionViews:skins.reflect.renders,reflectionCoverage:skins.reflect.area,
      reflectionSkipped:skins.reflect.skipped,reflectionResizes:skins.reflect.resizes,
      reflectionScissor:skins.reflect.window.fraction,vertexBufferIssues:errors.length}),
    dispose() {delete scene.userData.mirrorElevation;submission.dispose();disposeDeep(root);skins.dispose();rig.dispose();},
  };
}
