import {
  Matrix4,Frustum,DirectionalLight,SpotLight,type Camera,type Group,type Scene,
  type Object3D,type Mesh,type BufferGeometry,type Material,type InstancedMesh,
} from 'three/webgpu';
import type {Page} from './districtSubmission';

type Caster=Mesh<BufferGeometry,Material>;
type Lamp=DirectionalLight|SpotLight;
const identity=new Matrix4();

/**
 * Cache only a previously rendered WHOLE map. Never scroll a shadow,
 * estimate a moving light, advance a shadow matrix early, sample through a
 * reprojection filter or defer a dynamic caster. The alternative to a hit is
 * always the ordinary r187 PCF update. The working lights stay on fixtures
 * for many frames; the moon uses the exact snapped transform, not an eps.
 *
 * Static Press caster masking depends only on immutable UV, skin, weather
 * maps and per-instance screen-door weight. The player-facing wet film,
 * time, lamp power and highlights are NOT part of caster-stencil.ts.
 * A Warden, cap, fracture or unknown shadow caster intersecting this light
 * prevents reuse for this interval AND invalidates the preceding snapshot.
 */
class Receipt {
  private readonly view=new Matrix4();
  private readonly projection=new Matrix4();
  private readonly origin=new Matrix4();
  private readonly aim=new Matrix4();
  private readonly test=new Frustum();
  private readonly clip=new Matrix4();
  private readonly words:Float64Array;
  private readonly parameters=new Float64Array(10);
  private prior=0;
  private target?:object;
  private live=false;
  private pending=false;
  private dynamic=false;
  readonly stats={attempts:0,hits:0,dynamic:0,rebind:0};
  constructor(private readonly lamp:Lamp,private readonly root:Group,
    private readonly sources:Caster[],private readonly pageDraws:Set<Object3D>) {
    this.words=new Float64Array(8*sources.length);
  }
  private actor=(o:Object3D):void=>{
    if(this.dynamic||!o.castShadow||!(o as Caster).isMesh||o.parent===this.root||
       !o.layers.test(this.lamp.shadow.camera.layers))return;
    if(!o.frustumCulled||o.intersectsFrustum(this.test))this.dynamic=true;
  };
  private reject():void {this.live=this.pending=false;}
  private record(i:number,x:number):boolean {
    const same=this.parameters[i]===x;
    this.parameters[i]=x;
    return same;
  }
  check(scene:Scene,primary:Camera):void {
    const lamp=this.lamp,s=lamp.shadow,c=s.camera,t=s.map;
    this.pending=false;
    if(!s.needsUpdate||s.autoUpdate||!t||!lamp.visible||!lamp.castShadow||
       !lamp.layers.test(primary.layers)||!this.root.visible||this.root.parent!==scene||
       c.layers.mask!==primary.layers.mask||!t.depthTexture||
       s.mapSize.x!==t.width||s.mapSize.y!==t.height) {
      this.reject();return;
    }
    this.stats.attempts++;
    let same=this.live&&this.target===t&&this.origin.equals(lamp.matrixWorld)&&
      this.aim.equals(lamp.target.matrixWorld)&&this.view.equals(c.matrixWorldInverse)&&
      this.projection.equals(c.projectionMatrix);
    const spot=lamp as SpotLight;
    if(!this.record(0,t.width))same=false;
    if(!this.record(1,t.height))same=false;
    if(!this.record(2,c.layers.mask))same=false;
    if(!this.record(3,c.coordinateSystem))same=false;
    if(!this.record(4,+c.reversedDepth))same=false;
    if(!this.record(5,spot.angle??0))same=false;
    if(!this.record(6,spot.distance??0))same=false;
    if(!this.record(7,spot.shadow.focus??0))same=false;
    if(!this.record(8,t.depthTexture.version))same=false;
    if(!this.record(9,spot.shadow.aspect??0))same=false;
    if(!same)this.stats.rebind++;
    this.target=t;
    this.origin.copy(lamp.matrixWorld);this.aim.copy(lamp.target.matrixWorld);
    this.view.copy(c.matrixWorldInverse);this.projection.copy(c.projectionMatrix);
    this.clip.multiplyMatrices(this.projection,this.view);
    this.test.setFromProjectionMatrix(this.clip,c.coordinateSystem,c.reversedDepth);
    this.dynamic=false;
    scene.traverseVisible(this.actor);
    if(this.dynamic){this.stats.dynamic++;this.reject();return;}
    // Every district page owns exactly its original slots, in original
    // order. Changes to a placement, its number, LO​​D, blend or visibility
    // edit the corresponding instance or coverage attribute versions.
    for(const p of this.pageDraws) {
      if(p.parent!==this.root||!p.visible||!p.castShadow||!p.frustumCulled||
         !p.layers.test(c.layers)||!p.matrixWorld.equals(identity)) {
        this.reject();return;
      }
    }
    const rows=this.words;
    let k=0;
    for(let j=0;j<this.sources.length;j++) {
      const o=this.sources[j],g=o.geometry,m=o.material;
      if(!o.castShadow||!o.visible||!o.layers.test(c.layers)||!m.visible)continue;
      const instances=(o as InstancedMesh).instanceMatrix;
      if(instances&&!(o as InstancedMesh).count)continue;
      if(!o.frustumCulled||o.matrixAutoUpdate||o.matrixWorldAutoUpdate||
        !o.matrixWorld.equals(identity)||(!instances&&o.parent!==this.root)) {
        this.reject();return;
      }
      if(!o.intersectsFrustum(this.test))continue;
      const coverage=g.attributes.districtWeight;
      if(!g.index||(instances&&(!coverage||!('version' in coverage)))) {
        this.reject();return;
      }
      const count=instances?(o as InstancedMesh).count:1;
      const matrixVersion=instances?.version??0;
      const weight=coverage&&'version' in coverage?coverage.version:0;
      if(same&&(rows[k]!==o.id||rows[k+1]!==g.id||rows[k+2]!==m.id||rows[k+3]!==m.version||
         rows[k+4]!==g.index.version||rows[k+5]!==count||rows[k+6]!==matrixVersion||
         rows[k+7]!==weight))same=false;
      rows[k++]=o.id;rows[k++]=g.id;rows[k++]=m.id;rows[k++]=m.version;
      rows[k++]=g.index.version;rows[k++]=count;rows[k++]=matrixVersion;rows[k++]=weight;
    }
    if(this.prior!==k)same=false;
    this.prior=k;
    if(same) {
      s.needsUpdate=false;
      this.stats.hits++;
      return;
    }
    this.live=false;
    this.pending=true;
  }
  /** A missing pass, unbound light or projection changed by the shadow
   * renderer cannot promote the provisional signature to a reusable map. */
  confirm():void {
    const s=this.lamp.shadow,c=s.camera;
    this.live=this.pending&&this.target===s.map&&this.view.equals(c.matrixWorldInverse)&&
      this.projection.equals(c.projectionMatrix)&&this.parameters[2]===c.layers.mask;
    this.pending=false;
  }
}

export class StableMaps {
  private readonly byCamera=new Map<Camera,Receipt>();
  readonly stats:Receipt['stats'][]=[];
  constructor(readonly scene:Scene,private readonly primary:Camera,
    root:Group,original:Object3D[],pages:Page[]) {
    const sources=original.filter(o=>(o as Caster).isMesh&&o.castShadow) as Caster[];
    const draws=new Set<Object3D>(pages.map(p=>p.draw));
    scene.traverse(o=>{
      if((o instanceof SpotLight||o instanceof DirectionalLight)&&o.castShadow) {
        const entry=new Receipt(o,root,sources,draws);
        this.byCamera.set(o.shadow.camera,entry);
        this.stats.push(entry.stats);
      }
    });
  }
  prepare(camera:Camera,override:boolean):void {
    if(override)this.byCamera.get(camera)?.confirm();
    else if(camera===this.primary)for(const r of this.byCamera.values())r.check(this.scene,camera);
  }
}
