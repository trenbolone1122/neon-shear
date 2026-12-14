import {BLEND_SECONDS} from './continuity';

/**
 * A point slot represents one real lamp. Never move it across the road
 * while it still contributes radiance. Capture the actual current level
 * once (possibly partway through the incoming ramp), ease that level to
 * zero and leave a zero sample before the slot can change ownership.
 * The nearest-list ranking can reverse mid-ramp. Cancelling leaves the
 * extant light exactly where it was; the regular incoming ramp then acts
 * on its current intensity rather than restarting a second source.
 */
export class PointHandoff {
  private readonly time:Float64Array;
  private readonly initial:Float64Array;
  readonly level:Float64Array;
  constructor(count:number) {
    this.time=new Float64Array(count);
    this.initial=new Float64Array(count);
    this.level=new Float64Array(count);
    this.time.fill(-1);
  }
  retiring(slot:number):boolean {return this.time[slot]>=0;}
  cancel(slot:number):void {
    this.time[slot]=-1;
    this.initial[slot]=this.level[slot]=0;
  }
  hold(slot:number,power:number,dt:number):boolean {
    if (dt>=.2||power<=0||this.time[slot]>=BLEND_SECONDS) {
      this.cancel(slot);
      return false;
    }
    if (!this.retiring(slot)) {
      this.initial[slot]=power;
      this.time[slot]=0;
    }
    const elapsed=Math.min(BLEND_SECONDS,this.time[slot]+Math.min(BLEND_SECONDS/5,Math.max(0,dt)));
    this.time[slot]=elapsed;
    const t=elapsed/BLEND_SECONDS;
    this.level[slot]=this.initial[slot]*(1-t*t*(3-2*t));
    return true;
  }
}
