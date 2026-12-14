import {BufferAttribute,BufferGeometry,Box3,Matrix4,Sphere,Vector3} from 'three/webgpu';
import type {Phosphor,Press} from '../world/fabricator';

/** Immutable inputs only. A transferred job must not retain the press's
 * temporary polygon lists, a cloned District, or any renderer service. */
export type Component={
  readonly count:number;
  readonly geometry:BufferGeometry;
  readonly phosphors:Phosphor[];
  readonly panes:Matrix4[];
};
export function finish(press:Press):Component {
  return {count:press.count,geometry:press.finish(),phosphors:press.phosphors,panes:press.panes};
}
const channels={position:3,normal:3,uv:2,pigment:3,alloy:4} as const;
const names=Object.keys(channels) as Array<keyof typeof channels>;
type Attributes=Record<keyof typeof channels,Float32Array>;
export type Casting={
  attributes:Attributes;
  index:Uint16Array|Uint32Array;
  bounds:number[];
  lights:Phosphor[];
  panes:number[][];
};
export type SectionPart={
  name:string;section:number;reflect:boolean;shadow:boolean;y:number;
};
export type Shape=SectionPart&{part:Component};
export type Cut=SectionPart&{part:Casting};
export type Lamina={
  base:Uint8Array;nrm:Uint8Array;weather:Uint8Array;enamel:Uint8Array;n:number;
};
export type Forged={
  sites:Map<number,Shape[]>;
  masters:Map<string,Component>;
  alloy?:Lamina;
};
export function newForge():Forged {return {sites:new Map(),masters:new Map()};}
function bytes(value:ArrayBufferView,transfers:Transferable[]) {
  if(!(value.buffer instanceof ArrayBuffer)||value.byteOffset!==0||
    value.byteLength!==value.buffer.byteLength)throw Error('A casting needs exclusive storage');
  transfers.push(value.buffer);
}
export function cast(part:Component,transfers:Transferable[]):Casting {
  const g=part.geometry,attributes={} as Attributes;
  const box=g.boundingBox,r=g.boundingSphere,index=g.index?.array;
  if(!box||!r||!(index instanceof Uint16Array||index instanceof Uint32Array)||
    index.length!==3*part.count||Object.keys(g.attributes).length!==names.length)
    throw Error('Unrecognised district press schema');
  for(const name of names) {
    const a=g.getAttribute(name);
    if(!a||!(a.array instanceof Float32Array)||a.itemSize!==channels[name]||a.normalized)
      throw Error('Unrecognised press channel: '+name);
    attributes[name]=a.array;
    bytes(a.array,transfers);
  }
  bytes(index,transfers);
  return {attributes,index,bounds:[...box.min.toArray(),...box.max.toArray(),
    ...r.center.toArray(),r.radius],lights:part.phosphors,panes:part.panes.map(m=>m.toArray())};
}
export function receive(packet:Casting):Component {
  const {attributes,index,bounds}=packet;
  const g=new BufferGeometry(),count=attributes.position.length/3;
  if(!Number.isInteger(count)||!count||!index.length||index.length%3||
      !(index instanceof Uint16Array||index instanceof Uint32Array)||
      bounds.length!==10||!bounds.every(Number.isFinite)||bounds[9]<0)
    throw Error('Incomplete district casting');
  for(const name of names) {
    const values=attributes[name];
    if(!(values instanceof Float32Array)||values.length!==count*channels[name])
      throw Error('Short district channel: '+name);
    // A typed attribute constructor on a typed input would copy the data.
    // Each worker transfers exclusive ArrayBuffers; just wrap their views.
    g.setAttribute(name,new BufferAttribute(values,channels[name]));
  }
  g.setIndex(new BufferAttribute(index,1));
  g.boundingBox=new Box3(new Vector3().fromArray(bounds),new Vector3().fromArray(bounds,3));
  g.boundingSphere=new Sphere(new Vector3().fromArray(bounds,6),bounds[9]);
  return {geometry:g,count:index.length/3,phosphors:packet.lights,
    panes:packet.panes.map(a=>new Matrix4().fromArray(a))};
}
export function alloyBuffers(packet:Lamina):Transferable[] {
  const transfers:Transferable[]=[],layer=packet.n*packet.n*4;
  if(!(layer>0)||packet.base.length!==layer*4||packet.nrm.length!==layer*4||
      packet.weather.length!==layer||packet.enamel.length!==layer)
    throw Error('Incomplete alloy maps');
  for(const a of [packet.base,packet.nrm,packet.weather,packet.enamel])bytes(a,transfers);
  return transfers;
}
