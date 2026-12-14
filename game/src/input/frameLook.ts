/**
 * Relative look in a browser that can never lock the pointer.
 *
 * The centre of the frame is not a virtual stick. A pixel of direct
 * movement is the same pixel in the captured and uncaptured paths. Only
 * the last strip at a border behaves like a rate control. Its output is
 * expressed in equivalent mouse pixels and integrated at the fixed
 * clock, so sensitivity, inversion, clamps, wall roll, air steering and
 * the camera all see one common mouse signal. No RAF or timer lives here.
 */
const radians=Math.PI/180;
export const mouseGain=.00219;
export const maxMouseEvent=334;
const horizontalSpeed=287*radians/mouseGain;
const verticalSpeed=153*radians/mouseGain;
const rise=.029;
/** An isolated frame may keep :hover, focus and the last coordinate
 * indefinitely. No canvas leave, document out, blur or other signal is
 * guaranteed. The very same limit applies inside and outside the frame. */
export const edgeIdleLimit=2.5;
/** One 60 Hz presentation = two of this game's 120 Hz simulation ticks.
 * Never extrapolate a flick by an entire slow rendering frame. */
export const edgeForecast=1/60;
const maximumSampleGap=edgeForecast*4;
const timeSlop=1e-9;
const clamp=(n:number,lo:number,hi:number)=>Math.max(lo,Math.min(hi,n));
function smooth(unit:number):number {
  const t=clamp(unit,0,1);
  return t*t*(3-2*t);
}

/** Bands are measured in CSS pixels, not backing-buffer pixels. Rendering
 * at a reduced scale or on a Retina screen must not change the aim feel.
 * Short frames still have at least 70% unassisted travel in the middle. */
export function edgeBand(extent:number,vertical=false):number {
  if (!Number.isFinite(extent)||extent<=0) return 0;
  return Math.min(extent*.15,vertical?
    clamp(extent*.052,19,53):clamp(extent*.046,26,87));
}

export function pressure(position:number,extent:number,vertical=false):number {
  const band=edgeBand(extent,vertical);
  if (!band||!Number.isFinite(position)) return 0;
  const side=position<extent*.5?-1:1;
  const gap=side<0?position:extent-position;
  // One inside pixel is a full hold. On a 1x display the last reachable
  // coordinate is width-1, not width. Keep opposite edges symmetrical.
  if (gap>=band) return 0;
  return side*smooth((band-gap)/Math.max(.1,band-1));
}

/** An inward pull is a brake. Once it wins, rest or motion along the
 * other axis cannot restart the turn; the next deliberate outward push
 * can. A diagonal retreat does not spuriously accelerate either axis. */
class Axis {
  rate=0;
  target=0;
  private brake=0;
  private held=0;
  swept=0;
  constructor(readonly speed:number) {}

  point(amount:number,delta:number):void {
    if (!amount) {this.clear();return;}
    const direction=Math.sign(amount);
    if (direction*delta<0) {
      this.clear();
      this.brake=direction;
      return;
    }
    if (this.brake===direction&&delta===0) return;
    if (amount*this.rate<0) this.rate=0;
    this.brake=0;
    this.held=this.target=this.speed*amount;
  }
  exit(amount:number):void {
    if (!amount) {this.clear();return;}
    if (this.rate*amount<0) this.rate=0;
    this.brake=0;
    this.held=this.target=this.speed*amount;
  }
  /** Expiry silences the control, not the remembered position. On a
   * new button event the edge can be used again without a dead strip.
   * Neither an earlier inward brake nor a keyboard takeover is undone. */
  silence():void {
    this.rate=this.target=0;
  }
  wake():void {
    this.target=this.held;
  }
  clear():void {
    this.brake=this.held=this.rate=this.target=0;
  }
  advance(dt:number,approach:number):number {
    if (this.target===0&&this.rate===0) return 0;
    // Integrate the exponential analytically. Summed turning from a
    // 120Hz device equals the same held interval on a 60Hz clock.
    const error=this.rate-this.target;
    this.rate-=error*approach;
    const pixels=this.target*dt+error*rise*approach;
    this.swept+=Math.abs(pixels);
    return pixels;
  }
}

export class FrameLook {
  private readonly h=new Axis(horizontalSpeed);
  private readonly v=new Axis(verticalSpeed);
  private armed=false;
  private outside=false;
  private skipReturn=false;
  private quiet=0;
  private lastPointer=0;
  private capped=false;
  private caps=0;
  private priorX=0;
  private priorY=0;
  private sampleWidth=0;
  private sampleHeight=0;
  private sampleAge=0;
  private sampleTime=NaN;
  private pendingEdgeX=0;
  private pendingEdgeY=0;
  private wait=0;
  private virtualX=false;
  private virtualY=false;
  private forecasts=0;
  private projectedTicks=0;
  private pendingX=0;
  private pendingY=0;
  private directEvents=0;
  private noButtonEvents=0;
  private leftEvents=0;
  private rightEvents=0;
  private middleEvents=0;
  private offscreen=0;
  private reentries=0;
  private rejected=0;
  private edgeTicks=0;
  private outsideTicks=0;
  /** Final physical pixels for this simulation tick only. */
  dx=0;
  dy=0;

  /** A monotonic, unscaled clock only tightens the limit in slow motion.
   * The ordinary fixed-step integrator alone already enforces the cap.
   * Supply the engine's wall clock in manual mode, not encoding time. */
  constructor(private readonly wall?:()=>number) {}

  private forgetForecast():void {
    this.wait=this.pendingEdgeX=this.pendingEdgeY=0;
    this.virtualX=this.virtualY=false;
  }

  private forgetPath():void {
    this.forgetForecast();
    this.sampleWidth=this.sampleHeight=this.sampleAge=0;
    this.sampleTime=NaN;
  }

  /** Stop every source immediately on blur, menu, reset or device
   * change. Keep aggregate diagnostics until the owning game is disposed. */
  clear(ignoreNext=false):void {
    this.armed=this.outside=this.capped=false;
    this.skipReturn=ignoreNext;
    this.quiet=this.lastPointer=this.pendingX=this.pendingY=this.dx=this.dy=0;
    this.forgetPath();
    this.h.clear();
    this.v.clear();
  }

  /** Mouse motion, including a zero delta at a clipped screen edge, and
   * button edges are proof of activity. Never translate a button to
   * displacement. A click on a menu must not arm gameplay look. */
  activity():void {
    if (!this.armed||this.skipReturn) return;
    this.quiet=0;
    this.lastPointer=this.wall?.()??0;
    if (!this.capped) return;
    this.capped=false;
    this.h.wake();
    this.v.wake();
  }

  private expire():void {
    if (this.capped) return;
    this.quiet=edgeIdleLimit;
    this.capped=true;
    if (this.h.rate||this.h.target||this.v.rate||this.v.target||
        this.pendingEdgeX||this.pendingEdgeY) this.caps++;
    this.h.silence();
    this.v.silence();
    // Motion queued before a suspension cannot be spent on resumption.
    this.pendingX=this.pendingY=0;
    this.wait=this.pendingEdgeX=this.pendingEdgeY=0;
  }

  /** Called at the start of a frame, even if hit-stop removes every
   * physics tick. Do not resume a stale turn once time starts moving. */
  watch():void {
    if (!this.wall||!this.armed||this.capped) return;
    if (this.wall()-this.lastPointer>=edgeIdleLimit-timeSlop) this.expire();
  }

  enter():void {
    if (!this.outside) return;
    this.outside=this.capped=false;
    this.quiet=0;
    this.forgetPath();
    this.h.clear();
    this.v.clear();
    this.skipReturn=true;
  }

  /** Forecast only the first crossed edge from two consecutive accepted
   * in-frame positions. velocity = CSS displacement / actual sample
   * interval. Comparing the time to the first crossing avoids extending a
   * fast diagonal through two unrelated boundaries. Samples at equal or
   * reversed times, after a resize/long silence, a centre warp from an
   * edge, or opposite to the delivered relative motion are not evidence.
   *
   * This forecast is provisional. Wait one display interval before the
   * rate can begin. A subsequent position immediately supersedes it, so
   * a burst of short high-rate mouse packets cannot accumulate any extra
   * angle. Neither the forecast position nor its distance is ever added
   * to movementX/Y. Only the bounded edge-rate control can be engaged. */
  private anticipate(x:number,y:number,width:number,height:number,dx:number,dy:number,
      stamp:number):void {
    if (width!==this.sampleWidth||height!==this.sampleHeight||this.capped) return;
    const timed=Number.isFinite(stamp)&&Number.isFinite(this.sampleTime);
    if (timed&&stamp<=this.sampleTime) return;
    const elapsed=Math.max(this.sampleAge,timed?(stamp-this.sampleTime)*.001:0);
    if (!(elapsed>0&&elapsed<=maximumSampleGap+timeSlop)) return;
    const sx=x-this.priorX,sy=y-this.priorY;
    // Re-entering an isolated surface can look like a single high-speed
    // jump across the centre. An inward pull from the opposite border
    // cannot also forecast a new outward press into the far one.
    const across=sx*dx>0&&sx*(x-width*.5)>0&&!pressure(this.priorX,width);
    const down=sy*dy>0&&sy*(y-height*.5)>0&&!pressure(this.priorY,height,true);
    const tx=across?((sx>0?width:0)-x)*elapsed/sx:Infinity;
    const ty=down?((sy>0?height:0)-y)*elapsed/sy:Infinity;
    const edge=Math.min(tx,ty);
    if (!(edge>=0&&edge<=edgeForecast+timeSlop)) return;
    // A measured position already in the band owns its exact pressure
    // and any braking. The forecast is only for a skipped band.
    if (!pressure(x,width)&&tx<=edge+timeSlop) this.pendingEdgeX=Math.sign(sx);
    if (!pressure(y,height,true)&&ty<=edge+timeSlop) this.pendingEdgeY=Math.sign(sy);
    if (this.pendingEdgeX||this.pendingEdgeY) this.wait=edgeForecast;
  }

  /** movementX/Y are exactly the quantities the native path consumes.
   * x/y only locate a boundary. Never convert pointer position into an
   * absolute view angle or derive a relative impulse from a re-entry. */
  move(x:number,y:number,width:number,height:number,dx:number,dy:number,buttons=0,stamp=NaN):void {
    if (!(width>1&&height>1)||!Number.isFinite(width)||!Number.isFinite(height)||
        !Number.isFinite(x)||!Number.isFinite(y)||!Number.isFinite(dx)||!Number.isFinite(dy)) {
      this.rejected++;
      this.clear(true);
      return;
    }
    if (x<0||x>=width||y<0||y>=height) {
      this.leave(x,y,width,height);
      return;
    }
    if (this.outside) this.enter();
    if (this.skipReturn) {
      this.skipReturn=false;
      this.armed=true;
      this.reentries++;
      this.priorX=x;
      this.priorY=y;
      this.activity();
      return;
    }
    if (!this.armed&&!dx&&!dy) return;
    this.forgetForecast();
    if (!this.capped) this.anticipate(x,y,width,height,dx,dy,stamp);
    this.priorX=x;
    this.priorY=y;
    this.sampleWidth=width;
    this.sampleHeight=height;
    this.sampleAge=0;
    this.sampleTime=stamp;
    this.armed=true;
    this.activity();
    this.h.point(pressure(x,width),dx);
    this.v.point(pressure(y,height,true),dy);
    if (!dx&&!dy) return;
    if (Math.abs(dx)>maxMouseEvent||Math.abs(dy)>maxMouseEvent) {
      // Same guard as native Kiln pointer look. A valid edge still
      // sustains a turn, even if the browser coalesced a huge flick.
      this.rejected++;
      return;
    }
    this.pendingX+=dx;
    this.pendingY+=dy;
    this.directEvents++;
    if (!buttons) this.noButtonEvents++;
    if (buttons&1) this.leftEvents++;
    if (buttons&2) this.rightEvents++;
    if (buttons&4) this.middleEvents++;
  }

  /** An actual out/leave confirms the boundary. It is simply another
   * position at that edge, never a request for a different coast timer.
   * Receiving both events for one crossing must count the crossing once.
   * DOM overlays and blur call clear() instead. */
  leave(x:number,y:number,width:number,height:number):void {
    if (!this.armed||this.skipReturn) return;
    if (!(width>1&&height>1)||!Number.isFinite(x)||!Number.isFinite(y)||
        !Number.isFinite(width)||!Number.isFinite(height)) {
      this.clear(true);
      return;
    }
    this.activity();
    if (this.outside) return;
    let u=pressure(x,width),v=pressure(y,height,true);
    // Some ports report a synthetic top-left corner for an exit from
    // the child document. Prefer the pressure already under the pointer
    // over an instantaneous reversal to that unrelated corner.
    if (x===0&&y===0&&(this.priorX>width*.25||this.priorY>height*.25)) {
      u=pressure(this.priorX,width);
      v=pressure(this.priorY,height,true);
    }
    if (!u&&!v) {
      u=pressure(this.priorX,width)||this.pendingEdgeX||
        (this.virtualX?Math.sign(this.h.target):0);
      v=pressure(this.priorY,height,true)||this.pendingEdgeY||
        (this.virtualY?Math.sign(this.v.target):0);
    }
    this.forgetPath();
    this.h.exit(u);
    this.v.exit(v);
    this.outside=true;
    this.offscreen++;
  }

  private integrate(dt:number):boolean {
    if (dt<=timeSlop||!this.h.rate&&!this.v.rate&&!this.h.target&&!this.v.target) return false;
    const approach=-Math.expm1(-dt/rise);
    this.dx+=this.h.advance(dt,approach);
    this.dy+=this.v.advance(dt,approach);
    return true;
  }

  /** The keyboard and stick can take over one axis without fighting a
   * parked pointer. No new impulse is generated by releasing an arrow. */
  step(dt:number,otherX=0,otherY=0):void {
    this.dx=this.pendingX;
    this.dy=this.pendingY;
    this.pendingX=this.pendingY=0;
    if (!(dt>0&&dt<=.25)) return;
    if (Math.abs(otherX)>.001) {
      this.h.clear();
      this.pendingEdgeX=0;
      this.virtualX=false;
    }
    if (Math.abs(otherY)>.001) {
      this.v.clear();
      this.pendingEdgeY=0;
      this.virtualY=false;
    }
    if (!this.armed||this.capped) return;
    this.sampleAge=Math.min(this.sampleAge+dt,edgeIdleLimit);
    // Split at both exact boundaries. Even a low-rate frame crossing
    // the cutoff must not apply one entire extra tick of rotation.
    let span=Math.min(dt,edgeIdleLimit-this.quiet);
    this.quiet+=span;
    let turning=false;
    if (this.wait>0) {
      const part=Math.min(this.wait,span);
      turning=this.integrate(part);
      span-=part;
      this.wait-=part;
      if (this.wait<=timeSlop) {
        if (this.pendingEdgeX) {
          this.h.exit(this.pendingEdgeX);
          this.virtualX=true;
        }
        if (this.pendingEdgeY) {
          this.v.exit(this.pendingEdgeY);
          this.virtualY=true;
        }
        if (this.virtualX||this.virtualY) this.forecasts++;
        this.wait=this.pendingEdgeX=this.pendingEdgeY=0;
      }
    }
    const travelled=this.integrate(span);
    if (turning||travelled) this.edgeTicks++;
    if (this.outside&&(turning||travelled)) this.outsideTicks++;
    if (travelled&&(this.virtualX||this.virtualY)) this.projectedTicks++;
    if (this.quiet>=edgeIdleLimit-timeSlop) this.expire();
  }

  state() {
    return {armed:this.armed,outside:this.outside,skipReturn:this.skipReturn,
      absent:this.outside?this.quiet:0,quiet:this.quiet,capped:this.capped,caps:this.caps,
      wait:this.wait,forecastX:this.pendingEdgeX,forecastY:this.pendingEdgeY,
      virtualX:this.virtualX,virtualY:this.virtualY,forecasts:this.forecasts,
      projectedTicks:this.projectedTicks,
      dx:this.dx,dy:this.dy,targetX:this.h.target,targetY:this.v.target,
      rateX:this.h.rate,rateY:this.v.rate,pixelsX:this.h.swept,pixelsY:this.v.swept,
      direct:this.directEvents,free:this.noButtonEvents,middle:this.middleEvents,
      left:this.leftEvents,right:this.rightEvents,rejected:this.rejected,leaves:this.offscreen,
      reentries:this.reentries,edgeTicks:this.edgeTicks,outsideTicks:this.outsideTicks};
  }
}
