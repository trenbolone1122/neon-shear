import {Box3,Matrix4,Vector3,Vector4,type PerspectiveCamera} from 'three/webgpu';
import type {District} from '../world/blueprint';
import type {ChangeKind,Centre} from './continuity';

export type Rect={x:number;y:number;w:number;h:number;pixels:number};
const empty=():Rect=>({x:0,y:0,w:0,h:0,pixels:0});
const edges=[0,1,2,3,4,5,6,7, 0,2,1,3,4,6,5,7, 0,4,1,5,2,6,3,7];
const round=(v:number)=>Math.round(v*1e4)/1e4;
const corners=()=>Array.from({length:8},()=>new Vector4());
function boxCorners(box:Box3,verts:Vector4[]) {
  for (let i=0;i<8;i++) verts[i].set(
    (i&1?box.max:box.min).x,(i&2?box.max:box.min).y,(i&4?box.max:box.min).z,1);
}

/**
 * Conservative projected box. Clip all twelve edges to the camera's
 * positive near plane before dividing by w. Unprojected corners of an
 * object straddling the lens can otherwise reverse left/right or vanish.
 * No method here is on the production render path.
 */
export class Projection {
  readonly clip=new Matrix4();
  private readonly vertices=corners();
  private readonly q=new Vector4();
  readonly position=new Vector3();
  near=.06;
  constructor(readonly width=1920,readonly height=1080) {}
  use(camera:PerspectiveCamera) {
    camera.updateMatrixWorld();
    this.near=camera.near;
    this.position.setFromMatrixPosition(camera.matrixWorld);
    this.clip.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse);
    return this;
  }
  project(box:Box3):Rect {
    const p=this.vertices;
    boxCorners(box,p);
    let left=1,right=-1,bottom=1,top=-1,n=0;
    const accept=(v:Vector4)=>{
      const x=v.x/v.w,y=v.y/v.w;
      left=Math.min(left,x);right=Math.max(right,x);
      bottom=Math.min(bottom,y);top=Math.max(top,y);
    };
    for (const v of p) {
      v.applyMatrix4(this.clip);
      if (v.w>=this.near) {accept(v);n++;}
    }
    if (!n) return empty();
    if (n<8) {
      for (let i=0;i<edges.length;i+=2) {
        const a=p[edges[i]],b=p[edges[i+1]];
        if ((a.w>=this.near)===(b.w>=this.near)) continue;
        accept(this.q.lerpVectors(a,b,(this.near-a.w)/(b.w-a.w)));
      }
    }
    left=Math.max(-1,left);right=Math.min(1,right);
    bottom=Math.max(-1,bottom);top=Math.min(1,top);
    if (left>=right||bottom>=top) return empty();
    const w=(right-left)*this.width*.5,h=(top-bottom)*this.height*.5;
    return {x:round((left+1)*this.width*.5),y:round((1-top)*this.height*.5),w:round(w),h:round(h),pixels:round(w*h)};
  }
}

/** Only the unequivocally solid, axis-aligned, closed boxes in structure.ts
 * count as occluders. No guesses for prop colliders, grilles, facades,
 * glass, railing, cut-outs, towers, gate gaps or walk surfaces. The proof
 * uses *one* blocking box for the entire target. Its projection onto the
 * face between eye and target is convex: if all eight rays penetrate that
 * face, every ray to the enclosed object crosses it. A miss is unknown,
 * not proof of visibility; the conservative audit still tests the change. */
export function blockers(city:District):Box3[] {
  const boxes:Box3[]=[];
  for (const s of city.solids) {
    if (s.shape!=='box'||!['housing','roof','base','beam','truss'].includes(s.feature)) continue;
    if (Math.min(Math.abs(s.c),Math.abs(s.s))>1e-8) continue;
    const {x,y,z}=s.origin;
    const a=(s.c?s.size.x:s.size.z)*.5-.03;
    const b=s.size.y*.5-.03;
    const c=(s.c?s.size.z:s.size.x)*.5-.03;
    if (Math.min(a,b,c)<=0) continue;
    boxes.push(new Box3(new Vector3(x-a,y-b,z-c),new Vector3(x+a,y+b,z+c)));
  }
  return boxes;
}
const axes=['x','y','z'] as const;
export function blocks(eye:Centre,target:Box3,cover:Box3):boolean {
  for (let i=0;i<3;i++) {
    const a=axes[i],b=axes[(i+1)%3],c=axes[(i+2)%3];
    let plane=0;
    if (eye[a]<cover.min[a]&&target.min[a]>cover.min[a]) plane=cover.min[a];
    else if (eye[a]>cover.max[a]&&target.max[a]<cover.max[a]) plane=cover.max[a];
    else continue;
    let covered=true;
    for (let side=0;side<2;side++) {
      const t=(plane-eye[a])/((side?target.max:target.min)[a]-eye[a]);
      const loB=eye[b]+(target.min[b]-eye[b])*t,hiB=eye[b]+(target.max[b]-eye[b])*t;
      const loC=eye[c]+(target.min[c]-eye[c])*t,hiC=eye[c]+(target.max[c]-eye[c])*t;
      if (loB<=cover.min[b]||hiB>=cover.max[b]||loC<=cover.min[c]||hiC>=cover.max[c]) {covered=false;break;}
    }
    if (covered) return true;
  }
  return false;
}

/** Pre-volume branch. Worst case density .822 at road level with no
 * vertical falloff. A separate emissive term means a far silhouette can
 * still be visible above the nominal extinction, so never assume hidden.
 * Switch to the integrated volume's transmissionBound for the new branch. */
export function oldTransmission(metres:number):number {
  const a=.822*.0204*.87*metres;
  return .036+.964*Math.exp(-a*a-.029*a);
}
export type ScreenEvent={
  id:string;kind:ChangeKind;from:number;to:number;frame:number;speed:number;zone:number;
  section:number;station:number;managedSeconds:number;
  rect:Rect;metres:number;transmission:number;occluded:boolean;reason:string;flag:boolean;
};
export class PopAudit {
  readonly changes:ScreenEvent[]=[];
  readonly eye=new Projection();
  private readonly box=new Box3();
  private readonly size=new Vector3();
  private readonly centre=new Vector3();
  frame=0;speed=0;zone=0;section=0;station=0;
  constructor(readonly occluders:Box3[],readonly transmission:(d:number)=>number) {}
  add=(id:string,kind:ChangeKind,from:number,to:number,center:Centre,radius:number,seconds:number,
    exact?:Box3,edge=false,cut=false)=>{
    const size=this.size.setScalar(Math.max(0,radius*2));
    const box=exact??this.box.setFromCenterAndSize(this.centre.copy(center),size);
    this.change(id,kind,from,to,box,seconds,edge,cut);
  };
  change(id:string,kind:ChangeKind,from:number,to:number,box:Box3,seconds:number,
    edge=false,cut=false) {
    const rect=this.eye.project(box);
    const metres=box.distanceToPoint(this.eye.position);
    const transmission=this.transmission(metres);
    const occluded=rect.pixels>0&&this.occluders.some(c=>blocks(this.eye.position,box,c));
    const reason=cut?'covered cut':edge?'frustum edge':!rect.pixels?'outside':
      Math.max(rect.w,rect.h)<=1?'subpixel':occluded?'occluder':
      transmission<1/1024?'opaque fog':seconds>=.1?'managed':'abrupt';
    this.changes.push({id,kind,from,to,frame:this.frame,speed:this.speed,zone:this.zone,
      section:this.section,station:round(this.station),rect,metres:round(metres),
      transmission:round(transmission),occluded,managedSeconds:seconds,reason,flag:reason==='abrupt'});
  }
}
