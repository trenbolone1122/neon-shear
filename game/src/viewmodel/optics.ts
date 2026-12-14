import {Euler,Quaternion,Vector3} from 'three/webgpu';
import type {Vec3} from '../shared/contracts';
import type {Pilot} from '../player/pilot';
import {DEG,clamp,lerp,copy} from '../player/math';

/** The action was framed on a 16:9 gate. Narrowing a window must expose
 * more vertical image, not crop the distal socket and offhand. Both the
 * rendered view and the subframe sampling path use this same gate. */
export function handGate(vertical:number,aspect:number):number {
  return Math.tan(vertical*DEG*.5)*Math.max(1,(16/9)/Math.max(aspect,.01));
}

/** Re-express a point from the near camera in the district. Its angular
 * position is held fixed and its optical depth is preserved. Rotating the
 * point before applying zoom would make it drift whenever the runner turns. */
export function streetPoint(out:Vector3,local:Vec3,zoom:number,turn:Quaternion,eye:Vector3):Vector3 {
  return out.set(local.x*zoom,local.y*zoom,local.z).applyQuaternion(turn).add(eye);
}

/** World pose, foreground inertia and gate fit for the same instant.
 * Fixed ticks use the authored markers, which cost two transforms rather
 * than another 64-bone skeleton evaluation. Presented frames use the
 * actual posed geometry, after grip fitting, shake and interpolated FK.
 * Nothing in this class edits an attack's previous or current sweep. */
export class Lens {
  readonly eye=new Vector3();
  readonly root=new Vector3();
  readonly inertia=new Quaternion();
  private readonly turn=new Quaternion();
  private readonly angles=new Euler(0,0,0,'YXZ');
  private readonly sampled=new Vector3();
  private readonly street=new Vector3();
  yaw=0;
  pitch=0;
  roll=0;
  aperture=0;
  lean=0;
  shift=0;
  zoom=1;

  solve(p:Pilot,alpha:number,fov:number,gain:number):void {
    const d=p.deck,m=p.movement,r=p.response;
    const i=d.atlas.lens;
    this.shift=lerp(d.previous[i],d.row[i],alpha);
    const bank=lerp(d.previous[i+1],d.row[i+1],alpha);
    const incline=lerp(d.previous[i+2],d.row[i+2],alpha);
    this.yaw=lerp(m.yawPrevious,p.yaw,alpha);
    this.pitch=clamp(lerp(m.pitchPrevious,p.pitch,alpha)+(incline*.82+r.pitch)*DEG*gain,-1.514,1.514);
    this.roll=(bank*.876+r.roll)*DEG*gain;
    this.aperture=clamp(fov+gain*(this.shift*.682+r.width),45,107);
    this.lean=clamp(r.roll*.00081,-.02,.02)*gain;
    this.eye.set(
      lerp(m.eyePrevious.x,p.eye.x,alpha)-Math.cos(this.yaw)*this.lean,
      lerp(m.eyePrevious.y,p.eye.y,alpha)+r.rise*gain,
      lerp(m.eyePrevious.z,p.eye.z,alpha)+Math.sin(this.yaw)*this.lean,
    );
    const lower=r.lower*gain;
    this.root.set(r.swayX*gain,r.swayY*gain-.031*lower,.018*lower);
    this.inertia.setFromEuler(this.angles.set(
      this.root.y*.69-.046*lower,-this.root.x*.96+.034*lower,this.root.x*1.17+.012*lower,'YXZ',
    ));
  }

  private transform(dst:Vec3,row:Float32Array,index:number):void {
    this.sampled.fromArray(row,index).applyQuaternion(this.inertia).add(this.root);
    copy(dst,streetPoint(this.street,this.sampled,this.zoom,this.turn,this.eye));
  }

  register(p:Pilot,foregroundFov:number,aspect:number):void {
    const {row,atlas}=p.deck;
    const {base,tip}=atlas.manifest.offset;
    this.turn.setFromEuler(this.angles.set(this.pitch,this.yaw,this.roll,'YXZ'));
    this.zoom=Math.tan(this.aperture*DEG*.5)/handGate(foregroundFov+this.shift,aspect);
    this.transform(p.edge.visualBase,row,base);
    this.transform(p.edge.visualTip,row,tip);
  }
}
