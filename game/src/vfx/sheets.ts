import * as T from 'three/webgpu';
import { Brush,brushMaterial,type BrushId } from './brushes';
import type { Vec3 } from '../shared/contracts';

const V=()=>new T.Vector3();
const columns=13;
const up=new T.Vector3(0,1,0);
const right=new T.Vector3(1,0,0);
const far=new T.Sphere(V(),10000);

/** One indexed streaming ribbon bank. Space is reserved before warm-up;
 * no geometry, shape, particle mesh, material or uniform is created in
 * the animation path. One write path serves beams, arcs and spray. */
export class Sheets {
  readonly g=new T.BufferGeometry();
  readonly data:Float32Array;
  readonly buffer:T.InterleavedBuffer;
  readonly mesh:T.Mesh<T.BufferGeometry,T.MeshBasicNodeMaterial>;
  readonly right=V();readonly up=V();readonly eye=V();
  private readonly x=V();private readonly y=V();
  private readonly a=V();private readonly b=V();private readonly c=V();private readonly d=V();
  private readonly forward=V();private readonly normal=V();
  count=0;dropped=0;
  constructor(readonly scene:T.Scene,tile:T.DataTexture,volume:boolean,readonly capacity:number) {
    const index=new Uint32Array(capacity*6);
    this.data=new Float32Array(capacity*4*columns);
    this.buffer=new T.InterleavedBuffer(this.data,columns).setUsage(T.StreamDrawUsage);
    for (let j=0;j<capacity;j++) {
      const o=j*6,k=j*4;
      index[o]=k;index[o+1]=k+1;index[o+2]=k+2;
      index[o+3]=k;index[o+4]=k+2;index[o+5]=k+3;
    }
    this.g.setIndex(new T.BufferAttribute(index,1));
    this.g.setAttribute('position',new T.InterleavedBufferAttribute(this.buffer,3,0));
    this.g.setAttribute('uv',new T.InterleavedBufferAttribute(this.buffer,2,3));
    this.g.setAttribute('flux',new T.InterleavedBufferAttribute(this.buffer,4,5));
    this.g.setAttribute('shape',new T.InterleavedBufferAttribute(this.buffer,4,9));
    this.g.boundingSphere=far;
    this.g.setDrawRange(0,6);
    this.mesh=new T.Mesh(this.g,brushMaterial(tile,volume,scene));
    this.mesh.frustumCulled=false;
    this.mesh.matrixAutoUpdate=false;
    this.mesh.renderOrder=volume?121:123;
    this.mesh.name=this.mesh.material.name;
    scene.add(this.mesh);
  }
  begin(camera:T.Camera):void {
    this.count=0;
    this.eye.copy(camera.position);
    this.right.set(1,0,0).applyQuaternion(camera.quaternion);
    this.up.set(0,1,0).applyQuaternion(camera.quaternion);
  }
  private vertex(i:number,p:Vec3,u:number,v:number,shape:BrushId,col:Vec3,intensity:number,
                  age:number,key:number,band:number):void {
    const a=this.data;
    a[i]=p.x;a[i+1]=p.y;a[i+2]=p.z;
    a[i+3]=u;a[i+4]=v;
    a[i+5]=col.x;a[i+6]=col.y;a[i+7]=col.z;a[i+8]=intensity;
    a[i+9]=shape;a[i+10]=age;a[i+11]=key;a[i+12]=band;
  }
  quad(a:Vec3,b:Vec3,c:Vec3,d:Vec3,brush:BrushId,col:Vec3,energy:number,
       age:number,key:number,option=0,u0=0,u1=1,v0=0,v1=1):void {
    if (energy<.0001) return;
    if (this.count>=this.capacity) {this.dropped++;return;}
    const i=this.count*columns*4;
    this.vertex(i,a,u0,v0,brush,col,energy,age,key,option);
    this.vertex(i+columns,b,u1,v0,brush,col,energy,age,key,option);
    this.vertex(i+2*columns,c,u1,v1,brush,col,energy,age,key,option);
    this.vertex(i+3*columns,d,u0,v1,brush,col,energy,age,key,option);
    this.count++;
  }
  card(p:Vec3,rx:number,ry:number,angle:number,brush:BrushId,col:Vec3,energy:number,
       age:number,key:number,normal?:Vec3):void {
    const c=Math.cos(angle),s=Math.sin(angle);
    const h=this.normal,v=this.forward;
    if (normal) {
      h.crossVectors(normal,Math.abs(normal.y)>.897?right:up).normalize();
      v.crossVectors(normal,h).normalize();
    } else {h.copy(this.right);v.copy(this.up);}
    const x=this.x.copy(h).multiplyScalar(rx*c).addScaledVector(v,rx*s);
    const y=this.y.copy(h).multiplyScalar(-ry*s).addScaledVector(v,ry*c);
    this.a.copy(p).sub(x).sub(y);
    this.b.copy(p).add(x).sub(y);
    this.c.copy(p).add(x).add(y);
    this.d.copy(p).sub(x).add(y);
    this.quad(this.a,this.b,this.c,this.d,brush,col,energy,age,key);
  }
  line(from:Vec3,to:Vec3,r0:number,r1:number,brush:BrushId,col:Vec3,energy:number,
       age:number,key:number,option=0,u0=0,u1=1,axis?:Vec3):void {
    const direction=this.forward.subVectors(to,from);
    const view=axis||this.normal.subVectors(this.eye,from);
    const cross=this.y.crossVectors(direction,view);
    if (cross.lengthSq()<1e-12) cross.copy(this.right);
    else cross.normalize();
    this.a.copy(from).addScaledVector(cross,-r0);
    this.b.copy(to).addScaledVector(cross,-r1);
    this.c.copy(to).addScaledVector(cross,r1);
    this.d.copy(from).addScaledVector(cross,r0);
    this.quad(this.a,this.b,this.c,this.d,brush,col,energy,age,key,option,u0,u1);
  }
  end():void {
    this.g.setDrawRange(0,this.count*6);
    this.buffer.clearUpdateRanges();
    if (this.count>0) {
      this.buffer.addUpdateRange(0,this.count*columns*4);
      this.buffer.needsUpdate=true;
    }
  }
  dispose():void {this.scene.remove(this.mesh);this.mesh.material.dispose();this.g.dispose();}
}

/** Curved ribbon in a plane: exact shared endpoints for both edges of
 * every segment. A discontinuous camera-facing line would gap when the
 * player looked along the shock front. */
export class Stroke {
  private readonly x=V();private readonly y=V();private readonly n=V();
  private readonly a=V();private readonly b=V();private readonly c=V();private readonly d=V();
  private readonly arm=V();
  arc(sheet:Sheets,center:Vec3,normal:Vec3,start:Vec3,radius:number,width:number,
      lo:number,hi:number,brush:BrushId,col:Vec3,energy:number,age:number,seed:number):void {
    this.n.copy(normal).normalize();
    this.y.crossVectors(this.n,start);
    if (this.y.lengthSq()<1e-8) this.y.crossVectors(this.n,Math.abs(this.n.y)>.92?right:up);
    this.y.normalize();this.x.crossVectors(this.y,this.n);
    const steps=Math.ceil(Math.min(116,Math.max(17,(hi-lo)*16.5)));
    const sheetEdge=brush===Brush.Edge;
    for (let i=0;i<=steps;i++) {
      const f=i/steps,t=lo+f*(hi-lo);
      const dir=this.arm.copy(this.x).multiplyScalar(Math.cos(t)).addScaledVector(this.y,Math.sin(t));
      const inner=sheetEdge?radius-width*(.19+.81*Math.sin(Math.PI*f)**.54):radius-width;
      this.b.copy(center).addScaledVector(dir,inner);
      this.c.copy(center).addScaledVector(dir,sheetEdge?radius:radius+width);
      if (i) sheet.quad(this.a,this.b,this.c,this.d,brush,col,energy,age,seed,0,(i-1)/steps,f);
      this.a.copy(this.b);this.d.copy(this.c);
    }
  }
}
