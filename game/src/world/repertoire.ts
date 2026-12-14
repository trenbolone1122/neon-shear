/**
 * Repeated assemblies are authored once per near/far master and instanced into
 * the survey. The collider remains untouched on an LOD change. Each visible
 * slot is filled from its precomputed transform, with no per-frame allocations.
 */
import * as T from 'three/webgpu';
import { releaseAfterUpload } from 'kiln-engine/render';
import { Layer } from '../shared/contracts';
import { InstanceWindow } from '../perf/passBounds';
import { covered,Weights } from '../perf/coverage';
import { RangeTrack } from '../perf/distance';
import { District,type Placement } from './blueprint';
import { Press } from './fabricator';
import { finish,type Component } from '../perf/forged';
import type { PracticalField } from '../lighting/light-field';
import type { PracticalSurvey } from '../lighting/emitters';
import { arcade,condenser,coping,hoarding,lookout,tideBeacon,upperBay } from './shops';
import { verticalGlass } from './signs';
import { anchor,gallery,inspection,intake,newsstand,turbine } from './pumpworks';
import { barrier,bench,bollard,carryCase,cask,chargePort,cooler,sack,signalPost,skip,splinters } from './freight';
import { dolly,hawker,pallet,stool,tent } from './market';
import { pressureBow,pumpLine } from './outfall';
import {equalizer} from './pressure';
import {departures,localCar,trackBed,platformClock,minuteNeedle} from './red-line';
import {reflector,receiverMast} from './relay-array';
import {haunch,accessShutter} from './service-tunnels';
import {spectrumCell,spectrumSpine,resonatorCabinet} from './resonator';
import {driveSheave,sheaveStand,governorDisc,carWays,cargoLift,returnMass} from './counterweight';
import {slagPan,hotPour,spout,tundish,retort,spillFrame,hotRoll} from './smelter';
import {conductorStrip} from './circuit-lane';
import {collector,flyRing,drive,fluxHub,heliostat} from './induction';
import {riserMast,stationType} from './armature';
import {relayFace,cantilever} from './switchboard';
import { catchPan,freightRail,liftMarker,skyCabin,wellColumn } from './airwell';
import { brink,governor,tread } from './transfer';
import { portico,bazaar,shunt } from './canopy';
import { orbitBay,orbitShoe,liftGuides,traveller,pipeOrgan,boardLight } from './hoist';
import { lateralGrille,recessedLouvre,plenum } from './concourse';
import { escapeFlight,servicePorch,ventSpine,highCrossing } from './skyline';
import { arcadeMarquee,condenserStack,enamelPier,galley,galleryReturn,kitchenClock,paperLight,roofBeam,roofKnee } from './saffron-kit';
import {gateHeader,gateSignal,gateLeaf,gatePost} from './gate-kit';
import {cherry,cherryBough,sawnBough} from './blossoms';
import {salvage} from './salvage';
import {trade} from './trade';
import {repairYard} from './repair-yard';
import {bathPavilion,reflectionScreen,porcelainChimney,teaAccumulator} from './tea-terrace';

type Asset=(press:Press,k:number)=>void;
type Library=Record<string,Asset>;
const recipes:Library={
  arcade,upper:upperBay,roofline:coping,hoarding,lookout,compressor:condenser,tidal:tideBeacon,vertical:verticalGlass,
  anchor,gallery,inspection,intake,newsstand,turbine,
  barrier,bench,bollard,carryCase,'carryCase-broken':splinters,cask,chargePort,cooler,sack,signalPost,skip,
  dolly,hawker,pallet,stool,tent,
  pumpLine,pressureBow,equalizer,
  departures,localCar,trackBed,platformClock,minuteNeedle,
  reflector,receiverMast,conductorStrip,
  haunch,accessShutter,spectrumCell,spectrumSpine,resonatorCabinet,
  driveSheave,sheaveStand,governorDisc,carWays,cargoLift,returnMass,
  slagPan,hotPour,spout,tundish,retort,spillFrame,hotRoll,
  collector,flyRing,drive,fluxHub,heliostat,
  riserMast,stationType,
  relayFace,cantilever,
  catchPan,freightRail,liftMarker,skyCabin,wellColumn,brink,governor,tread,
  portico,bazaar,shunt,orbitBay,orbitShoe,liftGuides,traveller,pipeOrgan,boardLight,
  lateralGrille,recessedLouvre,plenum,
  escapeFlight,servicePorch,ventSpine,highCrossing,
  arcadeMarquee,condenserStack,enamelPier,galley,galleryReturn,kitchenClock,paperLight,roofBeam,roofKnee,
  gateHeader,gateSignal,gateLeaf,gatePost,
  cherry,cherryBough,'cherryBough-broken':sawnBough,
  bathPavilion,reflectionScreen,porcelainChimney,teaAccumulator,
  ...salvage,...trade,...repairYard,
};
type Pane={pose:T.Matrix4;bounds:T.Box3};
type Instance={pose:T.Matrix4;bounds:T.Box3;moving:T.Box3|null;owner:number;panes:Pane[];placement:Placement;
  track:RangeTrack};
type Level={
  draw:T.InstancedMesh<T.BufferGeometry,T.Material>; tris:number; tier:number;
  window:InstanceWindow;weights:Weights;
  objects:Instance[]; broken:boolean; count:number;spin:number;
};
export function groupMasters(city:District) {
  const distinct=new Map<string,Placement[]>();
  for (const item of city.props) {
    // The same lamp may be loose at a stall or welded to a structural
    // assembly elsewhere. Never let the first placement in a batch
    // decide fracture support on behalf of opposite-layer placements.
    const key=item.type+'/'+item.variation+(city.solids[item.ownerId-1].layer===Layer.Breakable?'/cut':'');
    let group=distinct.get(key);
    if (!group) {group=[];distinct.set(key,group);}
    group.push(item);
  }
  return distinct;
}
export const masterKey=(key:string,state:number,lod:number)=>key+':'+state+':'+lod;
export const masterStates=(city:District,item:Placement)=>
  city.solids[item.ownerId-1].layer===Layer.Breakable?2:1;
export const masterLevels=(item:Placement,state:number)=>
  state?1:item.type==='cherry'||item.type==='cherryBough'?3:2;
export function pressMaster(item:Placement,state:number,lod:number):Component {
  const model=recipes[item.type+(state?'-broken':'')];
  if(!model)throw Error('Missing district recipe: '+item.type+' / '+state);
  const press=new Press(lod);
  model(press,item.variation);
  return finish(press);
}

/**
 * Do not rotate an empty corner of the local master box into a view
 * that contains no wood or blossom. A tilted, spreading crown has four
 * particularly large empty corners. Transform the real positions once,
 * while the complete CPU master is available and before any upload.
 *
 * Includes the reverse vertices and all tips of masked sprays (the
 * entire surface, not just surviving fragments), pedestal, windrows,
 * rim lamps, exposed cut and all decorative pieces. The planting has
 * no vertex displacement in either the view material or its shadow
 * variant. The sway in lateral() is a baked bend already in position.
 * Falling and disturbed petals live in their own dynamic VFX record.
 * Still allow a 12 mm excursion in every direction and a further 12 mm
 * for f32 transforms at a grazing plane. RangeTrack takes the union of
 * all levels; each pass also has its own padded, posed instance box.
 */
export const cherryExcursion=.012;
export const cherryRoundoff=.012;
export function plantedBounds(g:T.BufferGeometry,pose:T.Matrix4) {
  const p=g.getAttribute('position');
  if(!p||!p.count||p.itemSize!==3)throw Error('Incomplete cherry master');
  const m=pose.elements;
  let loX=Infinity,loY=Infinity,loZ=Infinity;
  let hiX=-Infinity,hiY=-Infinity,hiZ=-Infinity;
  for(let j=0;j<p.count;j++) {
    const x=p.getX(j),y=p.getY(j),z=p.getZ(j);
    const X=m[0]*x+m[4]*y+m[8]*z+m[12];
    const Y=m[1]*x+m[5]*y+m[9]*z+m[13];
    const Z=m[2]*x+m[6]*y+m[10]*z+m[14];
    loX=Math.min(loX,X);hiX=Math.max(hiX,X);
    loY=Math.min(loY,Y);hiY=Math.max(hiY,Y);
    loZ=Math.min(loZ,Z);hiZ=Math.max(hiZ,Z);
  }
  if(!Number.isFinite(loX+loY+loZ+hiX+hiY+hiZ))throw Error('Invalid cherry bounds');
  return new T.Box3(new T.Vector3(loX,loY,loZ),new T.Vector3(hiX,hiY,hiZ))
    .expandByScalar(cherryExcursion+cherryRoundoff);
}

export function assemble(root:T.Group,city:District,material:T.Material,glass:T.Material,field?:PracticalField|null,
  sheet?:PracticalSurvey,prepared?:Map<string,Component>) {
  const distinct=groupMasters(city),levels:Level[]=[];
  const tracks:RangeTrack[]=[];
  const installed=covered(material),glazed=covered(glass);
  const glassBox=new T.Box3(new T.Vector3(-.5,-.5,0),new T.Vector3(.5,.5,0));
  let residentTris=0,fullDetailTris=0,capacity=0;
  for (const [key,placements] of distinct) {
    const item=placements[0];
    const spin=item.axial??(item.type==='turbine'?(item.variation?-1.164:.972):0);
    if(placements.some(p=>p.axial!==item.axial))throw Error('Two motor speeds sharing a model: '+key);
    const states=masterStates(city,item);
    const far=item.type==='roofline'?57:item.type==='upper'?33:39;
    for (let state=0;state<states;state++) {
      const levelsFor=masterLevels(item,state);
      const group=placements.map(obj=>{
        const range=new RangeTrack(key+' #'+tracks.length+' solid:'+obj.ownerId,new T.Box3(),far);
        tracks.push(range);
        return range;
      });
      for (let lod=0;lod<levelsFor;lod++) {
        const id=masterKey(key,state,lod);
        const p=prepared?.get(id)??pressMaster(item,state,lod);
        prepared?.delete(id);
        const g=p.geometry,count=placements.length;
        if(!lod&&!state) {
          field?.capture(g,placements);
          sheet?.capture(p.phosphors,item.section,placements);
        }
        const draw=new T.InstancedMesh(g,installed,count);
        const weights=new Weights(g,count);
        draw.name='Installed / '+key+' / '+(state?'fractured':lod===2?'horizon':lod?'silhouette':'machined');
        draw.castShadow=!lod;draw.receiveShadow=true;
        draw.frustumCulled=false;draw.matrixAutoUpdate=false;draw.matrixWorldAutoUpdate=false;
        const window=new InstanceWindow(draw);
        const objects=placements.map((obj,index)=>{
          const {x,y,z}=obj.origin;
          const pose=new T.Matrix4().makeRotationY(obj.yaw).setPosition(x,y,z);
          const panes=p.panes.map(pane=>{
            const m=new T.Matrix4().multiplyMatrices(pose,pane);
            return {pose:m,bounds:glassBox.clone().applyMatrix4(m).expandByScalar(.007)};
          });
          capacity+=panes.length;
          const bounds=item.type==='cherry'||item.type==='cherryBough'?
            plantedBounds(g,pose):g.boundingBox!.clone().applyMatrix4(pose);
          // Select the SAME level over the complete swept rail. Separately
          // submit the actual posed bounds to the main, mirror and shadow views.
          if(obj.motion) bounds.max.y+=obj.motion.stroke;
          const track=group[index];
          track.include(bounds,lod,panes.length>0);
          for (const pane of panes) track.include(pane.bounds,lod,true);
          if (spin) {
            const box=g.boundingBox!;
            const radius=Math.hypot(Math.max(Math.abs(box.min.x),Math.abs(box.max.x)),
              Math.max(Math.abs(box.min.y),Math.abs(box.max.y)));
            const swept=new T.Box3(new T.Vector3(-radius,-radius,box.min.z),
              new T.Vector3(radius,radius,box.max.z)).applyMatrix4(pose);
            track.include(swept,lod);
          }
          return {pose,bounds,placement:obj,track,
            moving:spin||obj.motion?new T.Box3():null,owner:obj.ownerId,panes};
        });
        draw.setMatrixAt(0,objects[0].pose);draw.count=1;
        root.add(draw);
        releaseAfterUpload(g);
        levels.push({draw,window,weights,tris:p.count,tier:lod,objects,broken:!!state,count:0,
          spin});
        residentTris+=p.count;
        if (!lod&&!state) fullDetailTris+=p.count*count;
      }
    }
  }
  // All glazed assemblies share one draw in the existing transparent list.
  // Its full capacity is resident during warmup. Never allocate a new pane
  // or grow the backing array as a rooftop or corridor becomes visible.
  const unit=new T.PlaneGeometry(1,1);
  const windows=new T.InstancedMesh(unit,glazed,Math.max(1,capacity));
  const glassWeights=new Weights(unit,Math.max(1,capacity));
  windows.name='Street glazing / moisture and neon';
  windows.frustumCulled=false;windows.matrixAutoUpdate=false;windows.matrixWorldAutoUpdate=false;
  windows.receiveShadow=true;windows.castShadow=false;
  const glazing=new InstanceWindow(windows);
  windows.renderOrder=1;
  windows.count=1;windows.setMatrixAt(0,new T.Matrix4().makeTranslation(0,1,-9));
  root.add(windows);releaseAfterUpload(unit);
  let draws=0,triangles=0,instances=0,high=0,litPanes=0;
  const transform=new T.Matrix4(),rotation=new T.Matrix4();
  return {
    // Immutable references to opaque masters in their creation order. The
    // transparent glazing draw is independently sorted and stays unpaged.
    records:levels.map(level=>level.draw),
    update(eye:T.Vector3,frustum:T.Frustum,clock:number,dt=1/60,cut=false,mirror?:T.Frustum) {
      draws=triangles=instances=high=litPanes=0;
      // Motion prediction is omnidirectional. Turning around during a
      // fast traversal never starts a new fade or a new resource load.
      for (let j=0;j<tracks.length;j++) tracks[j].update(eye,frustum,dt,cut,mirror);
      for (let j=0;j<levels.length;j++) {
        const level=levels[j];
        const {objects,draw}=level;
        let n=0;
        for (let i=0;i<objects.length;i++) {
          const o=objects[i];
          if(o.placement.active&&!o.placement.active.on) continue;
          if (city.solids[o.owner-1].broken!==level.broken) continue;
          const track=o.track;
          if (!track.display&&!(level.tier===0&&track.caster)) continue;
          const weight=track.blend.weight(level.tier);
          if (!weight) continue;
          const motion=o.placement.motion;
          const pose=level.spin?transform.multiplyMatrices(o.pose,rotation.makeRotationZ(clock*level.spin)):
            motion?transform.copy(o.pose):o.pose;
          if(motion) pose.elements[13]+=motion.lift;
          const box=o.moving?o.moving.copy(draw.geometry.boundingBox!).applyMatrix4(pose):o.bounds;
          level.weights.set(n,weight);
          level.window.install(n++,pose,box,!!o.moving);
          for(let w=0;w<o.panes.length;w++) {
            const pane=o.panes[w];
            glassWeights.set(litPanes,weight);
            glazing.install(litPanes++,pane.pose,pane.bounds);
          }
        }
        level.window.commit(n);
        level.weights.commit();
        if (n) {
          draws++;triangles+=n*level.tris;instances+=n;
          if (!level.tier) high+=n;
        }
        level.count=n;
      }
      glazing.commit(litPanes);
      glassWeights.commit();
      if(litPanes>0) {draws++;triangles+=litPanes*2;}
    },
    state:()=>({masters:distinct.size,placements:city.props.length,instances,high,fullDetailTris,residentTris,
      draws,triangles,modelledPanes:capacity,visiblePanes:litPanes}),
    get draws(){return draws;},get triangles(){return triangles;},
  };
}
