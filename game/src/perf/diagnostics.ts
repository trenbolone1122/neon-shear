import * as T from 'three/webgpu';
import {at,cyan,pink,tint,V,type District,type Solid} from '../world/blueprint';
import type {Vec3} from '../shared/contracts';

export type DiagnosticMode='off'|'collision'|'surfaces'|'nav'|'validator';
type MovingSpan={solid:Solid;offset:number;y:number};
type SurveyGeometry={geometry:T.BufferGeometry;refresh:()=>void;bytes:number;edges:number};
const white=0xffffff;
const green=0x8bf8b0;

function lineMaterial(vertexColors:boolean,hex=white) {
  const material=new T.LineBasicMaterial({vertexColors,depthTest:false,transparent:true,
    opacity:.7,fog:false,depthWrite:false});
  // The original overlay stored the same linearized RGB at every endpoint.
  // Use those exact float32 channels, not a library hex conversion.
  const c=tint(hex);
  material.color.setRGB(Math.fround(c.x),Math.fround(c.y),Math.fround(c.z));
  return material;
}
function add(root:T.Group,name:DiagnosticMode,g:T.BufferGeometry,m:T.LineBasicMaterial) {
  const layer=new T.LineSegments(g,m);
  layer.name=name;
  layer.renderOrder=999;
  layer.visible=false;
  root.add(layer);
}
function surfaceColor(s:Solid) {
  const f=s.surface;
  return f.wallRunnable?pink:f.kind==='surfRamp'?cyan:f.kind==='floor'?0x49ff28:
    f.kind==='grate'?0xffff32:f.kind==='breakable'?0xff6e26:0xc355ff;
}

/**
 * The same edges (including repeated triangle edges) in the same order as
 * the non-indexed diagnostics. Never triangulate a collider again or weld
 * records whose surface classifications differ. Repeated source indices
 * and box corners share one exact position and one tint.
 */
export function surveyGeometry(city:Pick<District,'solids'>):SurveyGeometry {
  let vertices=0,elements=0;
  for (const s of city.solids) {
    const g=s.geometry;
    vertices+=g?g.positions.length/3:8;
    elements+=g?g.indices.length*2:24;
  }
  const points=new Float32Array(vertices*3),colors=new Float32Array(vertices*3);
  const indices=vertices<65535?new Uint16Array(elements):new Uint32Array(elements);
  const movers:MovingSpan[]=[];
  let vertex=0,slot=0;
  function box(s:Solid,base:number) {
    for (let i=0;i<8;i++) {
      const x=(i&1?1:-1)*s.size.x/2;
      const y=(i&2?1:-1)*s.size.y/2;
      const z=(i&4?1:-1)*s.size.z/2;
      const k=base+i*3;
      points[k]=s.origin.x+s.c*x-s.s*z;
      points[k+1]=s.origin.y+y;
      points[k+2]=s.origin.z-s.s*x-s.c*z;
    }
  }
  for (const s of city.solids) {
    const start=vertex;
    if (s.geometry) {
      const {positions,indices:triangles}=s.geometry;
      points.set(positions,start*3);
      vertex+=positions.length/3;
      for (let i=0;i<triangles.length;i+=3) {
        const a=start+triangles[i],b=start+triangles[i+1],c=start+triangles[i+2];
        indices[slot++]=a;indices[slot++]=b;
        indices[slot++]=b;indices[slot++]=c;
        indices[slot++]=c;indices[slot++]=a;
      }
    } else {
      box(s,start*3);
      if (s.movingLeaf) movers.push({solid:s,offset:start*3,y:s.origin.y});
      vertex+=8;
      for (let n=0;n<8;n++) for (let mask=1;mask<=4;mask*=2) {
        if (n&mask) continue;
        indices[slot++]=start+n;indices[slot++]=start+(n|mask);
      }
    }
    const color=tint(surfaceColor(s));
    for (let i=start*3;i<vertex*3;i+=3) {
      colors[i]=color.x;colors[i+1]=color.y;colors[i+2]=color.z;
    }
  }
  if (slot!==elements||vertex!==vertices) throw new Error('Diagnostic buffers do not match collision plan');
  const geometry=new T.BufferGeometry();
  const position=new T.BufferAttribute(points,3);
  if (movers.length) position.setUsage(T.StreamDrawUsage);
  geometry.setAttribute('position',position);
  geometry.setAttribute('color',new T.BufferAttribute(colors,3));
  geometry.setIndex(new T.BufferAttribute(indices,1));
  geometry.computeBoundingBox();
  geometry.computeBoundingSphere();
  function refresh() {
    let dirty=false;
    for (let i=0;i<movers.length;i++) {
      const leaf=movers[i];
      if (leaf.y===leaf.solid.origin.y) continue;
      leaf.y=leaf.solid.origin.y;
      box(leaf.solid,leaf.offset);
      // A pending range may have been skipped when a camera was pinned
      // outside the district. At most one pending range per moving gate.
      const spans=position.updateRanges;
      let seen=false;
      for (let k=0;k<spans.length;k++) if (spans[k].start===leaf.offset) {seen=true;break;}
      if (!seen) position.addUpdateRange(leaf.offset,24);
      dirty=true;
    }
    if (dirty) position.needsUpdate=true;
  }
  return {geometry,refresh,bytes:points.byteLength+colors.byteLength+indices.byteLength,edges:slot/2};
}

function route(city:District,validator:boolean) {
  const coords:number[]=[],colors:number[]=[];
  function segment(a:Vec3,b:Vec3,hex:number) {
    const c=tint(hex);
    coords.push(a.x,a.y,a.z,b.x,b.y,b.z);
    colors.push(c.x,c.y,c.z,c.x,c.y,c.z);
  }
  for (const q of city.sections) {
    const mid=at(q,0,0,q.length/2);
    segment(q.origin,q.turn?mid:q.end,cyan);
    if (q.turn) segment(mid,q.end,cyan);
  }
  for (const b of city.branches) for (let i=1;i<b.waypoints.length;i++)
    segment(b.waypoints[i-1],b.waypoints[i],0x94ff00);
  for (const e of city.enemySpawns) {
    const ps=e.patrol;
    for (let k=0;k<ps.length;k++) segment(ps[k],ps[(k+1)%ps.length],pink);
  }
  if (validator) {
    for (const cp of city.checkpoints) {
      const a=cp.position;
      segment(a,V(a.x,a.y+4,a.z),0x11ff20);
    }
    for (const q of city.sections) if (q.kill) {
      const a=q.kill.min,b=q.kill.max;
      segment(V(a.x,b.y,a.z),b,0xff3020);
      segment(V(a.x,b.y,b.z),V(b.x,b.y,a.z),0xff3020);
    }
  }
  const geometry=new T.BufferGeometry();
  geometry.setAttribute('position',new T.Float32BufferAttribute(coords,3));
  geometry.setAttribute('color',new T.Float32BufferAttribute(colors,3));
  return geometry;
}

/** Zero diagnostic lines, groups, materials, render objects or uploads in
 * normal play. An explicit debug launch still prewarms every layer while
 * loading. Toggling an existing layer only changes its visibility. */
export function diagnostics(enabled:boolean,root:T.Group,city:District) {
  if (!enabled) return null;
  const group=new T.Group();
  group.name='Civil diagnostics';
  root.add(group);
  const {geometry,refresh,bytes,edges}=surveyGeometry(city);
  add(group,'collision',geometry,lineMaterial(false,green));
  add(group,'surfaces',geometry,lineMaterial(true));
  add(group,'nav',route(city,false),lineMaterial(true));
  add(group,'validator',route(city,true),lineMaterial(true));
  let mode:DiagnosticMode='off';
  return {
    bytes,edges,
    get mode(){return mode;},
    set(next:DiagnosticMode) {
      mode=next;
      for (const layer of group.children) layer.visible=layer.name===mode;
      return mode;
    },
    update(){if (mode==='collision'||mode==='surfaces') refresh();},
  };
}
