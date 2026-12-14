import * as T from 'three/webgpu';
import * as TSL from 'three/tsl';
import { HDRLoader } from 'three/addons/loaders/HDRLoader.js';
import { RectAreaLightTexturesLib } from 'three/addons/lights/RectAreaLightTexturesLib.js';
import GTAONode from 'three/addons/tsl/display/GTAONode.js';
import { gaussianBlur } from 'three/addons/tsl/display/GaussianBlurNode.js';
import { createModelLoader, disposeDeep, type RendererHost } from 'kiln-engine/render';
import type { GameContext } from 'kiln-engine';
import { MotionAtlas,type MotionManifest,type MotionDeck } from './motion';
import { canFit, PlaySwitch } from './play';
import { handGate } from './optics';
import { dressViewmodel } from '../vfx/wet-metal';

type Context = GameContext<any,any,any>;
const n = TSL as any;
const ROOT = 'assets/viewmodel/';
type XYZ = [number, number, number];
type XYZW = [number, number, number, number];

export interface Alignment {
  roots: Record<string, XYZ>;
  rotations: Record<string, XYZW>;
  prop: {origin:XYZ; rotation:XYZW; base:XYZ; tip:XYZ};
  measure: {grip:XYZ; tipPx:[number, number]; endPx:[number,number]};
}
interface AlignmentBook { fov:number; size:[number,number]; poses: Record<string, Alignment> }

const propTip = new T.Vector3(0,1.35,-.03);
const propBase = new T.Vector3(0,.27,0);
const labWarm = new T.Color(1,.378,.139);
const labCool = new T.Color(.038,.597,1);
let ltcRegistered = false;

function installLtc():void {
  if (ltcRegistered) return;
  T.RectAreaLightNode.setLTC(RectAreaLightTexturesLib.init());
  ltcRegistered=true;
}

function area(scene:T.Scene,name:string,color:T.Color,intensity:number,
  position:XYZ,target:XYZ,width:number,height:number):T.RectAreaLight {
  const light = new T.RectAreaLight(color,intensity,width,height);
  light.name=name;
  light.position.fromArray(position);
  light.lookAt(...target);
  scene.add(light);
  return light;
}

function forTextures(material:T.MeshStandardMaterial):void {
  for (const texture of [material.map,material.normalMap,material.roughnessMap,
    material.metalnessMap,material.aoMap,material.emissiveMap]) {
    if (texture) texture.anisotropy=8;
  }
}

/** Retain the glTF transfer functions, tangent handedness, side and
 * material factors. Construct a physical TSL surface without copying a
 * MeshStandardMaterial's GLSL defines or baking its maps into new images.
 * Rain is an additional specular layer over this dry surface. */
function outside(source:T.MeshStandardMaterial,world:T.Scene,region:'blade'|'hilt'):T.MeshPhysicalNodeMaterial {
  if (!source.map||!source.normalMap||!source.roughnessMap||!source.metalnessMap)
    throw new Error('Missing scanned material channel on '+source.name);
  const m=new T.MeshPhysicalNodeMaterial();
  m.name=source.name;
  m.side=source.side;
  m.flatShading=source.flatShading;
  m.vertexColors=source.vertexColors;
  m.color.copy(source.color);
  m.map=source.map;
  m.opacity=source.opacity;
  m.alphaMap=source.alphaMap;
  m.alphaTest=source.alphaTest;
  m.transparent=source.transparent;
  m.metalness=source.metalness;
  m.roughness=source.roughness;
  m.metalnessMap=source.metalnessMap;
  m.roughnessMap=source.roughnessMap;
  m.normalMap=source.normalMap;
  m.normalMapType=source.normalMapType;
  m.normalScale.copy(source.normalScale);
  m.aoMap=source.aoMap;
  m.aoMapIntensity=source.aoMapIntensity;
  m.emissive.copy(source.emissive);
  m.emissiveIntensity=source.emissiveIntensity;
  m.emissiveMap=source.emissiveMap;
  m.envMapIntensity=source.envMapIntensity;
  dressViewmodel(m,world,region);
  return m;
}

/** A repeatable worn clear finish over the original 8K color and 4K
 * data maps. Pigmented carbon and orange insulating channels respond
 * differently to the same light. The blue detail channel actually perturbs
 * the normal, not the vertex positions or the silhouette of the glove. */
function carbon(source:T.MeshStandardMaterial,wear:T.Texture):T.MeshPhysicalNodeMaterial {
  if (!source.map || !source.normalMap || !source.roughnessMap || !source.metalnessMap) {
    throw new Error('Gauntlet material is missing a scanned PBR channel');
  }
  const surface = new T.MeshPhysicalNodeMaterial();
  surface.name=source.name;
  surface.map=source.map;
  surface.normalMap=source.normalMap;
  surface.roughnessMap=source.roughnessMap;
  surface.metalnessMap=source.metalnessMap;
  surface.metalness=source.metalness;
  surface.roughness=source.roughness;
  surface.normalScale.copy(source.normalScale);
  surface.aoMap=source.aoMap;
  const tex = n.texture(source.map);
  const detail = n.texture(wear,n.uv().mul(7.2));
  const warm = n.clamp(tex.r.sub(tex.g).sub(.018).mul(11.8),0,1);
  const tint = n.mix(n.vec3(.277,.309,.354),n.vec3(.956,.83,.72),warm);
  const coat = n.mix(tex.rgb.mul(tint),n.vec3(.327,.321,.310),detail.g.mul(.283));
  surface.colorNode=n.vec4(coat,1);
  const rough=n.texture(source.roughnessMap).g;
  surface.roughnessNode=n.max(.117,rough.mul(.973).add(detail.r.sub(.5).mul(.356)));
  const base=n.normalMap(n.texture(source.normalMap),n.uniform(surface.normalScale));
  surface.normalNode=n.bumpMap(detail.b,n.float(.000215*.34),base);
  surface.clearcoat=.76;
  surface.clearcoatNode=detail.b.mul(.762);
  surface.clearcoatNormalNode=surface.normalNode;
  surface.clearcoatRoughness=.084;
  return surface;
}

function buildLab(scene:T.Scene,probe:T.Texture,room:T.Object3D):void {
  scene.background=new T.Color(.009,.013,.024);
  scene.environment=probe;
  scene.environmentIntensity=.58;
  scene.add(room);
  room.traverse(o=>{
    const mesh=o as T.Mesh<T.BufferGeometry,T.MeshStandardMaterial>;
    if (!mesh.isMesh) return;
    const m=mesh.material;
    forTextures(m);
    if (m.name==='atelier_glass_drop') {
      m.envMapIntensity=1.38;
      m.roughness=.157;
    }
    if (m.name==='atelier_lamp') m.emissiveIntensity=9.85;
    if (m.name==='atelier_fluorescent') m.emissiveIntensity=2.92;
  });
  // Lab emitters are static and never join the district's light list.
  const ambient = new T.HemisphereLight(0xabbaeb,0x513e44,.56);
  scene.add(ambient);
  area(scene,'sodium worklight',new T.Color(1,.249,.052),131,
    [-.608,.525,-1.297],[-.46,-.274,-1.246],.18,.18);
  area(scene,'tram window',labCool,3.81,[.661,.244,-1.625],[.024,-.078,-.513],.813,1.312);
  area(scene,'relay return',new T.Color(1,.016,.302),9.82,[-.732,.088,-1.255],[-.047,-.062,-.513],.135,.838);
  area(scene,'blinds',labCool,2.13,[.571,.844,-2.887],[.849,.295,-3.81],1.2,1.6);
  area(scene,'bench',labWarm,7.31,[-.946,.32,-.976],[-1.32,.228,-1.42],.117,.392);
}

export class FirstPerson {
  readonly scene = new T.Scene();
  readonly camera: T.PerspectiveCamera;
  readonly root = new T.Group();
  readonly rig = new Map<string,T.Object3D>();
  readonly bladeBase = new T.Vector3();
  readonly bladeTip = new T.Vector3();
  readonly cable = new T.Vector3();
  private readonly grip = new T.Vector3();
  private readonly nominalGrip = new T.Vector3();
  private readonly target = new T.Vector3();
  private readonly contact = new T.Vector3();
  private readonly probeAccent:T.RectAreaLight;
  private readonly movingStrip:T.RectAreaLight;
  private readonly stripNormal=new T.Vector3();
  private readonly stripDirection=new T.Vector3();
  private readonly stripCentre=new T.Vector3();
  private readonly poseRotation=new T.Quaternion();
  private readonly propSpace=new T.Quaternion();
  private readonly pivot=new T.Vector3();
  private readonly delta=new T.Vector3();
  private readonly basis=new T.Vector3();
  private readonly roots:T.Object3D[];
  private readonly channels:T.Object3D[];
  private readonly right:T.Object3D;
  private readonly gripJoint:T.Object3D;
  private readonly armInverse=new T.Matrix4();
  private readonly sample:Float32Array;
  private readonly focus=n.uniform(0);
  private fovShift=0;
  private glint=0;
  private release=0;
  private nearDistance=0;
  private sampleError=0;
  private socketCorrection=0;
  private lockNear=0;
  readonly optics={roll:0,pitch:0,fov:0};
  private readonly edge:T.MeshStandardMaterial;
  private readonly ring:T.MeshStandardMaterial;
  private readonly lab:boolean;
  private poseKey='';
  private readonly hdrScale=5.9;
  private emission=1;
  private readonly passes: Array<{dispose:()=>void}>=[];
  private handTriangles=0;
  private sourceLooks?:Map<string,T.MeshStandardMaterial>;
  play?:PlaySwitch;
  private propTriangles=0;
  private assemblyJointCount=0;
  private gripDrift=0;
  private projectionError=0;
  private readonly key:T.RectAreaLight;
  private readonly fill:T.RectAreaLight;

  static async load(ctx:Context,host:RendererHost,world:T.Scene,lab=false):Promise<FirstPerson> {
    installLtc();
    const modelLoader=createModelLoader(host.renderer,ctx.assets,{ktx2TranscoderPath:'',meshopt:true});
    const expected=['arms.glb','nightglass.glb','alignment.json','atelier.hdr','shell-wear.png',
      'motion.json','motion.bin'];
    if (lab) expected.push('atelier.glb');
    ctx.assets.expect(expected.map(path=>ROOT+path));
    try {
      const [arms,prop,alignment,env,finish,room,motion,stream] = await Promise.all([
        modelLoader.load(ROOT+'arms.glb'),
        modelLoader.load(ROOT+'nightglass.glb'),
        ctx.assets.json<AlignmentBook>(ROOT+'alignment.json'),
        ctx.assets.bytes(ROOT+'atelier.hdr'),
        ctx.assets.bytes(ROOT+'shell-wear.png'),
        lab ? modelLoader.load(ROOT+'atelier.glb') : Promise.resolve(null),
        ctx.assets.json<MotionManifest>(ROOT+'motion.json'),
        ctx.assets.bytes(ROOT+'motion.bin'),
      ]);
      const sky=new HDRLoader().createDataTexture(env.slice().buffer);
      sky.mapping=T.EquirectangularReflectionMapping;
      sky.name='Atelier 17 reflection probe';
      sky.needsUpdate=true;
      const bitmap = await createImageBitmap(new Blob([finish.slice().buffer],{type:'image/png'}),{
        colorSpaceConversion:'none',premultiplyAlpha:'none',imageOrientation:'none',
      });
      const wear=new T.Texture(bitmap);
      wear.name='shell wear | roughness, abrasion, rain';
      wear.flipY=false;
      wear.wrapS=wear.wrapT=T.RepeatWrapping;
      wear.anisotropy=8;
      wear.needsUpdate=true;
      if (room) buildLab(world,sky,room.scene);
      const vm=new FirstPerson(arms.scene,prop.scene,sky,wear,alignment,new MotionAtlas(motion,stream),
        lab,host.renderer.reversedDepthBuffer,world);
      try {
        if(canFit(host,lab)){
          vm.play=await PlaySwitch.bind(ctx,vm.root,vm.sourceLooks!,(input,region)=>{
            if(region==='braid')return outside(input,world,'hilt');
            const skin=carbon(input,wear);
            dressViewmodel(skin,world,'gauntlet');
            return skin;
          });
        }
      }catch {
        // Nothing has swapped yet. The original scanned materials and
        // complete geometry remain independent of the optional index.
        ctx.log.warn('render','Fitted foreground unavailable. Using the full model.');
      }finally {vm.sourceLooks=undefined;}
      return vm;
    } finally {
      modelLoader.dispose();
    }
  }

  private constructor(readonly arms:T.Object3D, readonly prop:T.Object3D,private readonly probe:T.Texture,
    private readonly wear:T.Texture,readonly book:AlignmentBook,readonly atlas:MotionAtlas,
    lab:boolean,private readonly reversed:boolean,world:T.Scene) {
    this.lab=lab;
    this.scene.name='First person | independent depth';
    this.scene.environment=probe;
    this.scene.environmentIntensity=1.13;
    this.camera=new T.PerspectiveCamera(book.fov,book.size[0]/book.size[1],.0075,4.5);
    this.camera.name='First person | optical centre';
    this.root.name='First person | inertial frame';
    this.root.add(arms,prop);
    this.scene.add(this.root);
    const surfaces=new Map<string,T.MeshStandardMaterial>();
    // One weather clock per district, not per camera. The independent
    // foreground has neither exposure volumes nor its own weather time.
    const skins=new Map<T.MeshStandardMaterial,T.MeshPhysicalNodeMaterial>();
    let gauntlet:T.MeshPhysicalNodeMaterial|undefined;
    this.root.traverse(o=>{
      const joint=o as T.Bone;
      if (joint.isBone) {
        const id=String(joint.userData.name ?? joint.name).replace(/^mixamorig(?!:)/,'mixamorig:');
        this.rig.set(id,joint);
        this.assemblyJointCount++;
      }
      const mesh=o as T.Mesh<T.BufferGeometry,T.MeshStandardMaterial>;
      if (!mesh.isMesh) return;
      mesh.frustumCulled=false;
      const tris=(mesh.geometry.index?.count??mesh.geometry.attributes.position.count)/3;
      if ((o as T.SkinnedMesh).isSkinnedMesh) this.handTriangles+=tris;
      else this.propTriangles+=tris;
      const material=mesh.material;
      forTextures(material);
      surfaces.set(material.name,material);
      if (material.name==='tendon_carbon_armour') {
        if (!gauntlet) {
          gauntlet=carbon(material,wear);
          if (!lab) dressViewmodel(gauntlet,world,'gauntlet');
        }
        (o as T.Mesh).material=gauntlet;
        skins.set(material,gauntlet);
      } else if (!lab&&(material.name==='katana_blade_steel'||material.name==='katana_tripo_wrap')) {
        let skin=skins.get(material);
        if (!skin) {
          skin=outside(material,world,material.name==='katana_blade_steel'?'blade':'hilt');
          skins.set(material,skin);
        }
        (o as T.Mesh).material=skin;
      }
    });
    // Material.dispose does not dispose shared maps. Each of those is
    // owned by the replacement material and released with the scene.
    this.sourceLooks=surfaces;
    for (const original of skins.keys()) original.dispose();
    if (!gauntlet || this.rig.size!==64 || !this.rig.has('VMRightGrip')) {
      throw new Error('Incomplete first-person skeleton or gauntlet');
    }
    this.roots=atlas.manifest.roots.map(name=>this.requireJoint(name));
    this.channels=atlas.manifest.joints.map(name=>this.requireJoint(name));
    this.right=this.requireJoint('mixamorig:RightHand');
    this.gripJoint=this.requireJoint('VMRightGrip');
    this.sample=atlas.row();
    const edge=surfaces.get('katana_edge_emissive');
    const ring=surfaces.get('guard_inlay');
    if (!edge || !ring) throw new Error('Missing HDR edge or register light channel');
    this.edge=edge;
    this.ring=ring;
    this.edge.emissive.setRGB(.00008,.912,.824);
    this.ring.emissive.setRGB(.0004,.756,.83);
    this.setEnergy(1);
    this.scene.add(new T.HemisphereLight(0xc9d8f6,0x643944,.56));
    this.key=area(this.scene,'key | long reflected strip',new T.Color(.873,.886,1),8.73,
      [.066,.592,-.028],[.029,-.148,-.401],.161,.898);
    this.fill=area(this.scene,'key | orange bounce',labWarm,7.42,[-.552,.407,-.131],[-.019,-.14,-.413],.224,.451);
    this.probeAccent=area(this.scene,'cyan specular',labCool,5.1,[.661,.244,-1.625],[.024,-.078,-.513],.813,1.312);
    area(this.scene,'pink register',new T.Color(1,.014,.311),10.69,[-.732,.088,-1.255],[-.047,-.062,-.513],.135,.838);
    area(this.scene,'slot glint',new T.Color(.254,.638,.936),12.65,[-.996,.026,-.485],[-.533,.051,-.768],.062,.622);
    area(this.scene,'blue rim',new T.Color(.19,.446,1.),11.3,[.723,.319,-.53],[.144,-.112,-.477],.095,.736);
    area(this.scene,'socket bounce',new T.Color(.565,.708,1.),2.83,[-.029,-.322,-.163],[.029,.044,-.583],.046,.581);
    this.movingStrip=area(this.scene,'reflected inspection strip',new T.Color(.905,.94,1.),0,
      [.161,.126,-.108],[.018,.018,-.475],.039,.194);
    this.setCalibration(lab?'inspect':'ready');
  }

  requireJoint(name:string):T.Object3D {
    const joint=this.rig.get(name);
    if (!joint) throw new Error('Motion references unmapped joint '+name);
    return joint;
  }

  setCalibration(name:string):boolean {
    const record=this.book.poses[name];
    if (!record) return false;
    this.poseKey=name;
    this.focus.value=0;
    this.glint=this.release=this.sampleError=this.socketCorrection=this.lockNear=this.nearDistance=0;
    this.movingStrip.intensity=0;
    this.optics.fov=this.optics.roll=this.optics.pitch=0;
    this.fovShift=0;
    this.resize(this.camera.aspect);
    this.root.position.set(0,0,0);
    this.root.quaternion.identity();
    for (const [id,v] of Object.entries(record.roots)) this.requireJoint(id).position.fromArray(v);
    for (const [id,q] of Object.entries(record.rotations)) this.requireJoint(id).quaternion.fromArray(q).normalize();
    this.prop.position.fromArray(record.prop.origin);
    this.prop.quaternion.fromArray(record.prop.rotation).normalize();
    this.syncSockets();
    this.nominalGrip.fromArray(record.measure.grip);
    this.gripDrift=this.nominalGrip.distanceTo(this.grip);
    if (this.gripDrift>.00002) throw new Error('Socket bind drift: '+this.gripDrift);
    this.target.copy(this.bladeTip).project(this.camera);
    this.projectionError=Math.hypot((this.target.x+1)*this.book.size[0]*.5-record.measure.tipPx[0],
      (1-this.target.y)*this.book.size[1]*.5-record.measure.tipPx[1]);
    return true;
  }

  /** One pre-warmed area emitter travels in the specular reflection of the
   * steel. It targets the view vector mirrored about the local flat. The
   * brushed material, not an emissive gradient, controls its highlight. */
  private trackGlint(along:number,strength:number):void {
    this.glint=along;
    const lamp=this.movingStrip;
    lamp.intensity=Math.max(0,strength)*13.5;
    if (lamp.intensity<.0001) return;
    const centre=this.stripCentre.lerpVectors(this.bladeBase,this.bladeTip,along);
    const normal=this.stripNormal.set(1,0,0).transformDirection(this.prop.matrixWorld);
    this.stripDirection.copy(centre).normalize().reflect(normal);
    lamp.position.copy(centre).addScaledVector(this.stripDirection,.26);
    lamp.up.set(0,0,1).transformDirection(this.prop.matrixWorld);
    lamp.lookAt(centre);
  }

  /** All motion data is in camera metres. The prop follows the actual joint
   * frame after interpolation, including interruptions and moving roots.
   * Only an authored release supplies a nonzero palm separation. */
  animate(deck:MotionDeck,alpha=1,energyScale=1):void {
    const atlas=deck.atlas;
    const row=deck.draw(this.sample,alpha);
    this.play?.advance(deck,alpha);
    this.poseKey=deck.name;
    for (let i=0;i<this.roots.length;i++) this.roots[i].position.fromArray(row,i*3);
    for (let i=0;i<this.channels.length;i++) this.channels[i].quaternion.fromArray(row,atlas.qStart+i*4);
    const a=atlas.prop;
    const k=atlas.lens;
    this.root.updateWorldMatrix(true,false);
    this.armInverse.copy(this.root.matrixWorld).invert();
    this.gripJoint.updateWorldMatrix(true,false);
    this.pivot.setFromMatrixPosition(this.gripJoint.matrixWorld).applyMatrix4(this.armInverse);
    this.right.getWorldQuaternion(this.poseRotation);
    this.poseRotation.premultiply(this.propSpace.copy(this.root.quaternion).invert());
    this.prop.quaternion.copy(this.poseRotation).multiply(this.propSpace.fromArray(row,a)).normalize();
    this.delta.fromArray(row,a+4);
    this.release=this.delta.length();
    this.pivot.add(this.delta);
    this.nominalGrip.fromArray(row,a+8);
    // Spherical interpolation along a chain follows an arc while the
    // gameplay marker moves along its chord. Fit a sub-frame clavicle
    // translation to that chord so visual and simulated contact coincide.
    // This is a unit translation of the rig, not a detached prop correction.
    // A large difference during an action transition belongs to the natural
    // FK arc, so a crossfade is deliberately left untouched.
    const diff=this.basis.copy(this.nominalGrip).sub(this.pivot);
    this.socketCorrection=0;
    if (deck.mix>.99999&&diff.lengthSq()<.012*.012) {
      this.socketCorrection=diff.length();
      for (const root of this.roots) root.position.add(diff);
      this.pivot.add(diff);
    }
    this.prop.position.copy(this.pivot).sub(this.basis.set(0,row[a+7],0).applyQuaternion(this.prop.quaternion));
    this.syncSockets();
    // Guard against the shortest-arc crossfade of two individually safe
    // poses sweeping behind the lens. Translate the pair as a unit; never
    // shorten, hide or clip the long silhouette to work around a transition.
    const z=this.prop.matrixWorld.elements[14];
    const front=Math.max(this.bladeTip.z+.033,this.bladeBase.z+.05,z+.027);
    this.lockNear=Math.max(0,front+.024);
    if (this.lockNear>0) {
      this.delta.set(0,0,-this.lockNear).applyQuaternion(this.propSpace.copy(this.root.quaternion).invert());
      for (const root of this.roots) root.position.add(this.delta);
      this.prop.position.add(this.delta);
      this.syncSockets();
    }
    this.nearDistance=-front+this.lockNear;
    this.contact.set(0,row[a+7],0).applyMatrix4(this.prop.matrixWorld);
    this.sampleError=this.basis.copy(this.contact).applyMatrix4(this.armInverse).distanceTo(this.nominalGrip);
    this.delta.fromArray(row,a+4).applyQuaternion(this.root.quaternion);
    this.gripDrift=this.contact.sub(this.delta).distanceTo(this.grip);
    this.optics.fov=row[k];
    this.optics.roll=row[k+1];
    this.optics.pitch=row[k+2];
    this.focus.value=row[k+3];
    this.setEnergy(row[k+4]*energyScale);
    this.trackGlint(row[k+5],row[k+6]);
    if (Math.abs(this.fovShift-row[k])>.00001) {
      this.fovShift=row[k];
      this.resize(this.camera.aspect);
    }
  }

  syncSockets():void {
    this.root.updateMatrixWorld(true);
    this.bladeBase.copy(propBase).applyMatrix4(this.prop.matrixWorld);
    this.bladeTip.copy(propTip).applyMatrix4(this.prop.matrixWorld);
    this.grip.setFromMatrixPosition(this.requireJoint('VMRightGrip').matrixWorld);
    this.cable.setFromMatrixPosition(this.requireJoint('VMLeftCable').matrixWorld);
  }

  setEnergy(gain:number):void {
    this.emission=T.MathUtils.clamp(gain,0,3.5);
    this.edge.emissiveIntensity=this.hdrScale*this.emission;
    this.ring.emissiveIntensity=2.23*this.emission;
  }

  ambient(x:number,y:number,z:number,level:number,dt:number):void {
    const t=1-Math.exp(-dt*7.75);
    const m=Math.max(.05,x,y,z);
    this.probeAccent.color.r+=(.11+.57*x/m-this.probeAccent.color.r)*t;
    this.probeAccent.color.g+=(.22+.67*y/m-this.probeAccent.color.g)*t;
    this.probeAccent.color.b+=(.31+.64*z/m-this.probeAccent.color.b)*t;
    this.probeAccent.intensity+=(2.19+Math.min(9.,level*4.6)-this.probeAccent.intensity)*t;
    this.key.intensity+=(3.83+Math.min(3.65,level*1.8)-this.key.intensity)*t;
    this.fill.intensity+=(2.9+Math.min(3.1,x*3.78)-this.fill.intensity)*t;
  }

  /** World lighting is already linear, before bloom/display transfer. The
   * second pass has its own near plane, projection and contact shadow kernel.
   * Neither renderer.clearDepth() nor camera-space geometry in world Z is used. */
  composite(background:any):any {
    // Resolve the narrow light strip before running the scene-wide glow.
    // FXAA alone cannot reconstruct an emitter that skipped subpixel samples.
    const pass=n.pass(this.scene,this.camera,{samples:4});
    const fg=pass.getTextureNode('output');
    const depth=pass.getTextureNode('depth');
    const contact=new (GTAONode as any)(depth,null,this.camera);
    contact.resolutionScale=.72;
    contact.samples.value=16;
    contact.radius.value=.036;
    contact.thickness.value=.009;
    const ambient=contact.getTextureNode().r;
    this.passes.push(pass,contact);
    const coverage=n.step(.000001,this.reversed?depth.r:n.float(1).sub(depth.r));
    const lit=fg.rgb.mul(n.mix(.42,1.,ambient));
    // Inspection moves the focus to the near optical plane. The diorama has
    // a small baseline defocus; the district is pin sharp outside this cue.
    const aperture=this.focus.mul(this.lab?.79:1.18).add(this.lab?.73:.001);
    const blurred=gaussianBlur(background,aperture,3);
    this.passes.push(blurred);
    background=this.lab?blurred:n.mix(background,blurred,this.focus);
    return n.vec4(n.mix(background.rgb,lit,coverage),1.);
  }

  resize(aspect:number):void {
    this.camera.aspect=aspect;
    // Preserve horizontal fit on narrower windows; landscape never crops
    // either end of the inspection pose.
    this.camera.fov=2*T.MathUtils.radToDeg(Math.atan(handGate(this.book.fov+this.fovShift,aspect)));
    this.camera.updateProjectionMatrix();
  }

  state() {
    this.contact.copy(this.bladeTip).project(this.camera);
    return { pose:this.poseKey,play:this.play?.stats(),bones:this.assemblyJointCount,
      arms:this.handTriangles,prop:this.propTriangles,
      hdrEdge:this.edge.emissiveIntensity, edgeGain:this.emission, fov:this.camera.fov,
      bindError:this.gripDrift, calibrationPixelError:this.projectionError,
      sampledGripError:this.sampleError,interpolationCorrection:this.socketCorrection,
      freeDistance:this.release,propDepth:this.nearDistance,nearCorrection:this.lockNear,
      focus:this.focus.value,glint:this.glint,stripRadiance:this.movingStrip.intensity,
      roll:this.optics.roll,pitch:this.optics.pitch,
      tipNdc:[this.contact.x,this.contact.y], cameraBase:this.bladeBase.toArray(),cameraTip:this.bladeTip.toArray(),
      grip:this.grip.toArray(),visible:this.root.visible,probe:this.probe.name };
  }

  dispose():void {
    for (const pass of this.passes) pass.dispose();
    this.play?.dispose();
    disposeDeep(this.scene);
    this.probe.dispose();
    (this.wear.image as ImageBitmap | undefined)?.close?.();
    this.wear.dispose();
  }
}
