import {BufferAttribute,BufferGeometry} from 'three/webgpu';
import {MeshoptDecoder} from 'three/addons/libs/meshopt_decoder.module.js';
import {rootPath,type Context,type Chassis,type Foundry} from './data';

/** The last tier is an index stream, not a separately skinned model.
 * Its vertex and material allocations alias tier 2. No additional texture,
 * bind row, bone palette, physics shape or section geometry is created. */
export function distantSurface(kit:Chassis,stream:Uint8Array):BufferGeometry {
  const {spec,geometry}=kit;
  const reference=geometry[2];
  const header=new DataView(stream.buffer,stream.byteOffset,16);
  const count=header.getUint32(8,true);
  if (header.getUint32(0)!==0x57334944 || header.getUint32(4,true)!==reference.attributes.position.count
      || header.getUint32(12,true)!==spec.seed || !count || count%3!==0 || count>=reference.index!.count) {
    throw new Error('Wrong distant index stream for '+spec.role);
  }
  const indices=new Uint32Array(count);
  MeshoptDecoder.decodeIndexBuffer(new Uint8Array(indices.buffer),count,4,stream.subarray(16));
  const vertices=reference.attributes.position.count;
  for (let i=0;i<count;i++) if (indices[i]>=vertices) throw new Error('Bad distant corner '+spec.role);
  const tier=new BufferGeometry();
  tier.name=spec.role+' / far';
  tier.setIndex(new BufferAttribute(indices,1));
  for (const [id,attribute] of Object.entries(reference.attributes)) tier.setAttribute(id,attribute);
  tier.boundingSphere=reference.boundingSphere;
  return tier;
}

/** Called between loading a chassis and constructing its battalion. The
 * loader owns disposal of all of the chassis' associated geometry views. */
export async function prepareDistance(ctx:Context,foundry:Foundry):Promise<void> {
  const targets=Array.from(foundry.roster.values()).filter(k=>k.geometry.length===3);
  const names=targets.map(k=>rootPath+k.spec.role+'.far.bin');
  ctx.assets.expect(names);
  await MeshoptDecoder.ready;
  const streams=await Promise.all(names.map(name=>ctx.assets.bytes(name)));
  for (let i=0;i<streams.length;i++) targets[i].geometry.push(distantSurface(targets[i],streams[i]));
}
