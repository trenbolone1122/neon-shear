import {InstancedBufferGeometry,Mesh,Sphere,Vector3,
  type BufferGeometry,type InstancedBufferAttribute,type Material,type Object3D} from 'three/webgpu';
import {submissionPolicy} from './picture';

/** The alternate mesh is never a child of the gameplay scene. Only the
 * reflected render list can substitute it, after testing the original
 * group's actual posed bounds. A nested shadow draw always uses the main
 * object; no mutation of geometry, visibility, material, camera layers,
 * instance order, coverage, shader uniforms or address rows is required. */
const proxyByOwner=new WeakMap<Object3D,Mesh>();
export function mirrorGeometry(owner:Object3D):Mesh|undefined {
  return proxyByOwner.get(owner);
}
export function actorReflection(source:Mesh<InstancedBufferGeometry,Material>,master:BufferGeometry,
  address:InstancedBufferAttribute) {
  if(!(submissionPolicy.prepareProxy||submissionPolicy.proxy)||!master?.index)return;
  const geometry=new InstancedBufferGeometry();
  geometry.setIndex(master.index);
  for(const name in master.attributes)geometry.setAttribute(name,master.attributes[name]);
  geometry.setAttribute('_address',address);
  geometry.instanceCount=source.geometry.instanceCount;
  geometry.boundingSphere=new Sphere(new Vector3(),10000);
  const proxy=new Mesh(geometry,source.material);
  proxy.name=source.name+' reflected L2';
  proxy.matrixAutoUpdate=proxy.matrixWorldAutoUpdate=false;
  proxy.castShadow=false;proxy.receiveShadow=source.receiveShadow;
  proxy.layers.mask=source.layers.mask;
  proxyByOwner.set(source,proxy);
  return proxy;
}
