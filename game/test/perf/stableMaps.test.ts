import {describe,it,expect} from 'vitest';
import {
  BoxGeometry,DepthTexture,DirectionalLight,Group,Mesh,MeshBasicMaterial,
  PerspectiveCamera,RenderTarget,Scene,
} from 'three/webgpu';
import {StableMaps} from '../../src/perf/stableMaps';

function scene(){
  const scene=new Scene(),primary=new PerspectiveCamera(),root=new Group();
  const lamp=new DirectionalLight(),shadow=lamp.shadow;
  lamp.castShadow=true;
  shadow.autoUpdate=false;
  shadow.mapSize.set(32,32);
  shadow.map=new RenderTarget(32,32);
  shadow.map.depthTexture=new DepthTexture(32,32);
  const wall=new Mesh(new BoxGeometry(),new MeshBasicMaterial());
  wall.matrixAutoUpdate=wall.matrixWorldAutoUpdate=false;
  wall.castShadow=true;
  wall.intersectsFrustum=()=>true;
  root.add(wall);scene.add(root,lamp);
  const reuse=new StableMaps(scene,primary,root,[wall],[]);
  const draw=(confirm=true)=>{
    shadow.needsUpdate=true;
    reuse.prepare(primary,false);
    const rendered=shadow.needsUpdate;
    if(rendered&&confirm)reuse.prepare(shadow.camera,true);
    return rendered;
  };
  return {scene,wall,lamp,shadow,reuse,draw};
}
describe('Complete-map preservation',()=>{
  it('requires a confirmed map from this light before reusing any depth',()=>{
    const {draw,lamp,shadow,reuse}=scene();
    expect(draw(false)).toBe(true);
    expect(draw()).toBe(true);
    expect(draw()).toBe(false);
    expect(reuse.stats[0].hits).toBe(1);
    lamp.matrixWorld.elements[12]=Number.EPSILON;
    expect(draw()).toBe(true);
    expect(draw()).toBe(false);
    shadow.camera.matrixWorldInverse.elements[13]=Number.EPSILON;
    expect(draw()).toBe(true);
    shadow.map!.depthTexture!.needsUpdate=true;
    expect(draw()).toBe(true);
    expect(draw()).toBe(false);
    lamp.target.matrixWorld.elements[14]=1;
    expect(draw()).toBe(true);
  });
  it('invalidates both boundaries of a moving caster and keeps unrelated objects out',()=>{
    const {scene:world,draw,reuse}=scene();
    const actor=new Mesh(new BoxGeometry(),new MeshBasicMaterial());
    actor.castShadow=true;
    actor.intersectsFrustum=()=>false;
    world.add(actor);
    expect(draw()).toBe(true);
    expect(draw()).toBe(false);
    actor.intersectsFrustum=()=>true;
    expect(draw()).toBe(true);
    expect(draw()).toBe(true);
    actor.visible=false;
    expect(draw()).toBe(true);
    expect(draw()).toBe(false);
    expect(reuse.stats[0].dynamic).toBe(2);
    actor.visible=true;actor.frustumCulled=false;
    expect(draw()).toBe(true);
    world.remove(actor);
    expect(draw()).toBe(true);
    expect(draw()).toBe(false);
  });
  it('compares the original identity, material and index versions and never invents a map',()=>{
    const {wall,draw,shadow}=scene();
    expect(draw()).toBe(true);
    expect(draw()).toBe(false);
    wall.material.needsUpdate=true;
    expect(draw()).toBe(true);
    wall.geometry.index!.needsUpdate=true;
    expect(draw()).toBe(true);
    wall.visible=false;
    expect(draw()).toBe(true);
    expect(draw()).toBe(false);
    wall.visible=true;
    expect(draw()).toBe(true);
    expect(draw()).toBe(false);
    shadow.map=null;
    expect(draw()).toBe(true);
    expect(draw()).toBe(true);
  });
});
