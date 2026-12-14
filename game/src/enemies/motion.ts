import {Vector3} from 'three/webgpu';
import type {WorldApi} from '../shared/contracts';
import type {Role} from './data';
import type {Joints} from './joints';
import {Choreography} from './choreography';

/** The control bus contains no keyed animation. Movement supplies a
 * world velocity, observed direction and absolute aim point. The motion
 * bank provides every local orientation, support and strike marker.
 * Vault is exposed to body, targeting and impact code in world metres;
 * the player strips exactly one copy from the sampled pelvis. */
export class Gesture {
  readonly velocity=new Vector3();
  readonly aim=new Vector3(0,0,1);
  readonly aimAt=new Vector3();
  tracking=false;
  broken=false;
  floor=0;
  vault=0;
  t=0;
  reset():void {
    this.velocity.setScalar(0);
    this.aim.set(0,0,1);
    this.aimAt.setScalar(0);
    this.tracking=this.broken=false;
    this.floor=this.vault=this.t=0;
  }
}

/** Each watch owns one graph for the lifetime of the district. A
 * recycled AI slot borrows its graph and never restarts its animation.
 * The inspection stage may change chassis between takes; it gets a new
 * graph only when the actual immutable bank changes. Failing at bind is
 * preferable to accidentally shipping a static or substitute chassis. */
export class Articulation {
  readonly gesture=new Gesture();
  captured!:Choreography;
  constructor(readonly rig:Joints) {}
  setup(role:Role,phase=0):void {
    const bank=this.rig.motion;
    if (!bank||bank.role!==role||bank.count!==this.rig.count) {
      throw Error('Missing or mismatched motion bank at bind for '+role);
    }
    this.gesture.reset();
    this.gesture.floor=this.rig.foot.y;
    if (this.captured?.bank===bank) this.captured.reset(phase);
    else this.captured=new Choreography(this.rig,bank,this.gesture,phase);
  }
  animate(dt:number,world:WorldApi|null=null):void {
    this.captured.apply(dt,world);
  }
}
