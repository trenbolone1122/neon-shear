import {Matrix4,type BufferGeometry,type Frustum,type Material,type Mesh,type Object3D} from 'three/webgpu';

/** Each section is a single, immutable, indexed triangle list. Many have
 * a 30–60 m box that barely intersects a shadow or reflected camera. Split
 * the *proof*, not the mesh, at fixed primitive boundaries. Every primitive
 * belongs to exactly one box whose extrema include the actual uploaded f32
 * positions. No welding, replacement, reordering, quantization, texture
 * change, new buffer or extra material group lives on the geometry.
 *
 * Culling a block means every one of its vertices is strictly outside at
 * least one homogeneous half-space. A signed distance margin is applied in
 * metres to the normalised planes. Touching, non-finite and ambiguous
 * classifications keep the block. No visibility history or player heading.
 * The same test is repeated in each actual pass, including the reflected
 * oblique plane and each individual shadow projection. */
const identity=new Matrix4();
const stride=3*384;
const guard=.024;
const runLimit=4;
const minimumGap=3*6144;

interface Group {start:number;count:number;materialIndex:0}
class Traversal {
  /** Runs are attached to a single Three render list, NOT a mesh. A mirror
   * or shadow pass must never overwrite its enclosing camera's commands. */
  readonly groups:Group[]=Array.from({length:runLimit},()=>({start:0,count:0,materialIndex:0}));
  size=0;
}

export class StaticRanges {
  private readonly boxes:Float32Array;
  private readonly geometry:BufferGeometry;
  private readonly surface:Material;
  private readonly position:ReturnType<BufferGeometry['getAttribute']>;
  private readonly index:NonNullable<BufferGeometry['index']>;
  private readonly version:number;
  private readonly indexVersion:number;
  private readonly perList=new WeakMap<object,Traversal>();

  /** Accept only this game's Press ABI. Never cull displacement, skin,
   * effects, decals implemented as groups, dynamic or custom materials. */
  static forMesh(node:Object3D):StaticRanges|undefined {
    const object=node as Mesh<BufferGeometry,Material>;
    const g=object.geometry,m=object.material;
    if(!object.isMesh||!g||!m||Array.isArray(m)||m.transparent||
       (object as Mesh&{isInstancedMesh?:boolean}).isInstancedMesh||
       object.matrixWorldAutoUpdate||object.matrixAutoUpdate||
       !object.matrixWorld.equals(identity)||!object.matrix.equals(identity)||
       !object.name.includes(' · ')||!g.getAttribute('pigment')||!g.getAttribute('alloy')||
       !g.index||g.index.count<stride*4||g.index.count%3||g.indirect||g.groups.length||
       g.drawRange.start!==0||g.drawRange.count!==Infinity||Object.keys(g.morphAttributes).length||
       ('wireframe' in m&&m.wireframe)||('positionNode' in m&&m.positionNode)||
       ('displacementMap' in m&&m.displacementMap))return;
    const p=g.getAttribute('position');
    const ix=g.index.array;
    if(!p||!('isBufferAttribute' in p)||p.itemSize!==3||p.normalized||
       !(p.array instanceof Float32Array)||p.count*3!==p.array.length||
       !(ix instanceof Uint16Array||ix instanceof Uint32Array)||ix.length!==g.index.count)return;
    return new StaticRanges(object,p.array,ix);
  }

  private constructor(private readonly mesh:Mesh<BufferGeometry,Material>,xyz:Float32Array,
    indices:Uint16Array|Uint32Array) {
    const g=this.geometry=mesh.geometry;
    this.surface=mesh.material;
    const p=this.position=g.getAttribute('position');
    this.version='version' in p?p.version:-1;
    this.index=g.index!;
    this.indexVersion=this.index.version;
    const n=indices.length,boxes=this.boxes=new Float32Array(Math.ceil(n/stride)*6);
    for(let first=0,b=0;first<n;first+=stride,b+=6) {
      let loX=Infinity,loY=Infinity,loZ=Infinity,hiX=-Infinity,hiY=-Infinity,hiZ=-Infinity;
      const end=Math.min(n,first+stride);
      for(let i=first;i<end;i++) {
        const k=indices[i]*3,x=xyz[k],y=xyz[k+1],z=xyz[k+2];
        loX=Math.min(x,loX);hiX=Math.max(x,hiX);
        loY=Math.min(y,loY);hiY=Math.max(y,hiY);
        loZ=Math.min(z,loZ);hiZ=Math.max(z,hiZ);
      }
      boxes[b]=loX;boxes[b+1]=loY;boxes[b+2]=loZ;
      boxes[b+3]=hiX;boxes[b+4]=hiY;boxes[b+5]=hiZ;
    }
  }

  private visible(at:number,frustum:Frustum):boolean {
    const b=this.boxes;
    for(let j=0;j<6;j++) {
      const p=frustum.planes[j],v=p.normal;
      const x=b[v.x<0?at:at+3],y=b[v.y<0?at+1:at+4],z=b[v.z<0?at+2:at+5];
      if(x*v.x+y*v.y+z*v.z+p.constant< -guard)return false;
    }
    return true;
  }

  /** Undefined means preserve the original submission. Zero selected runs
   * is an affirmative proof that even the last partial block is offscreen.
   * Gaps below 6144 triangles are intentionally submitted to avoid extra
   * driver overhead. A maximum of 4 contiguous commands per source object
   * applies even when a complex wall interleaves many different streets. */
  select(list:object,frustum:Frustum,material:Material):Traversal|undefined {
    const m=this.mesh,g=this.geometry;
    if(!m.frustumCulled||m.geometry!==g||m.material!==this.surface||material!==this.surface||
       g.index!==this.index||g.index.version!==this.indexVersion||g.getAttribute('position')!==this.position||
       !('version' in this.position)||this.position.version!==this.version||
       m.matrixAutoUpdate||m.matrixWorldAutoUpdate||!m.matrixWorld.equals(identity)||
       g.indirect||g.groups.length||g.drawRange.start||g.drawRange.count!==Infinity)return;
    let out=this.perList.get(list);
    if(!out){out=new Traversal();this.perList.set(list,out);}
    out.size=0;
    const n=this.index.count;
    let current:Group|undefined,last=0;
    for(let b=0,start=0;b<this.boxes.length;b+=6,start+=stride) {
      if(!this.visible(b,frustum))continue;
      if(!current||(start-last>=minimumGap&&out.size<runLimit)) {
        current=out.groups[out.size++];
        current.start=start;
      }
      last=Math.min(start+stride,n);
      current.count=last-current.start;
    }
    if(out.size===1&&out.groups[0].count===n)return;
    return out;
  }
}
