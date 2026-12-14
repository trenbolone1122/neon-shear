import {Vector3} from 'three/webgpu';
import {Joints} from './joints';
import {LocalPose,Travel,type Capture,type Marker} from './capture';
import {LOCK_ON} from '../combat/front';
import type {Chassis} from './data';

const delta=1e-6;
const unit=(q:number)=>Math.min(1,Math.max(0,q));
const memory=new WeakMap<Capture,AttackWindow>();

/** Authored event seconds, never percentages of an arbitrary AI clock.
 * Precompute the nominal centre of the planted contact band from the
 * *same* FK path as combat. This limits approach ranges without moving
 * a target or extending the damage volume beyond a real socket. */
export class AttackWindow {
  readonly wind:number;
  readonly lock:number;
  readonly active:number;
  readonly contact:number;
  readonly close:number;
  readonly recover:number;
  readonly end:number;
  readonly descending:number;
  readonly launch:number;
  readonly land:number;
  readonly duration:number;
  readonly hold:number;
  readonly action:number;
  readonly rest:number;
  readonly gap:number;
  readonly lead:number;
  readonly height:number;
  readonly reach:number;
  readonly catchRadius:number;
  readonly range:number;
  readonly yaw:number;
  readonly contactX:number;
  readonly contactZ:number;
  readonly advance:number;
  readonly reachLocal:number;
  readonly airBase:number;
  readonly airEnd:number;
  readonly airPeak:number;
  readonly warningOffset:number;
  readonly socket:string;
  readonly footprint=new Vector3();
  constructor(readonly kit:Chassis,readonly clip:Capture) {
    const role=kit.spec.role;
    const scale=kit.spec.scale;
    const optical=role==='sniper'||role==='gunner';
    const slam=role==='brute',leap=role==='leaper';
    const e=clip.meta.events;
    const missing=(why:string):never=>{throw Error('Incomplete '+role+'/'+clip.name+' motion: '+why);};
    const need=(marker:Marker)=>e[marker]??missing('no '+marker+' marker');
    this.wind=e.wind??0;
    this.lock=need('lock');
    this.active=need('active');
    this.contact=optical?need('fire'):slam?e.touch??need('contact'):need('contact');
    this.recover=need('recover');
    this.end=e.end??clip.duration;
    this.close=slam?e.settle??e.close??this.recover:e.close??this.recover;
    this.descending=slam?need('descending'):this.contact;
    this.launch=leap?e.launch??this.active:this.active;
    this.land=leap?need('land'):this.recover;
    this.duration=this.active-this.wind;
    this.action=this.recover-this.active;
    this.rest=this.end-this.recover;
    this.hold=this.active-this.lock;
    this.warningOffset=(optical?this.contact:this.active)-this.wind;
    if (clip.meta.loop || this.lock<this.wind-delta || this.lock>this.active+delta ||
        this.duration<=0||this.action<=0||this.rest<=0||
        this.contact<this.active-delta||this.contact>=this.recover||
        this.descending<this.active-delta||this.descending>this.contact+delta||
        this.close<this.contact-delta||this.close>this.recover+delta||
        this.launch>this.land||this.land>this.end+delta) missing('illegal marker order');
    if (role==='sniper'&&(this.warningOffset<LOCK_ON.warn-.0084||
        Math.abs(this.contact-this.lock-LOCK_ON.lock)>.017)) missing('lock envelope differs from sight and tone');
    const rig=new Joints(),pose=new LocalPose(kit.spec.joints.length),v=new Vector3();
    const a=new Travel(),b=new Travel(),d=new Travel();
    rig.setup(kit,v,Math.PI);
    clip.travel(this.wind,a);
    let peak=0;
    this.airBase=clip.pelvis(this.launch,v).y;
    this.airEnd=clip.pelvis(this.land,v).y;
    if (leap) {
      const span=this.land-this.launch;
      for (let t=this.launch;t<this.land;t+=1/clip.rate) {
        const base=this.airBase+(this.airEnd-this.airBase)*(t-this.launch)/span;
        peak=Math.max(peak,(clip.pelvis(t,v).y-base)*scale);
      }
    }
    this.airPeak=peak;
    const socket=this.socket=role==='brute'?'hammer':role==='shield'?
      clip.name==='attackB'||clip.name==='attackC'?'hammer':'shield':optical?'projector':'edge';
    const binding=kit.spec.joints[kit.index[socket]];
    if (!binding?.emit) missing('emitter '+socket);
    const local=new Vector3(),partner=new Vector3();
    let catchRadius=0;
    const evaluate=(p:Vector3)=>{
      // How far can the descending outside edge actually meet a guard?
      // This is an invitation distance only, never the collision test.
      // At release the same two moving tools use the normal CCD band.
      const vertical=Math.max(.29-p.y,p.y-1.51,0);
      const radius=.29+.308+.082*scale;
      const room=radius*radius-p.x*p.x-vertical*vertical;
      if (room>0) catchRadius=Math.max(catchRadius,p.z+Math.sqrt(room));
    };
    const position=(time:number)=>{
      clip.sample(time,pose);pose.apply(rig);
      d.set();d.append(a,clip.travel(time,b));
      rig.yaw=Math.PI+d.yaw;
      rig.foot.set(d.x*scale,0,d.z*scale);
      rig.build();
      rig.point(socket,local,...binding.emit!);
      if (slam||leap) {
        rig.point('grab',partner,...kit.spec.joints[kit.index.grab].emit!);
        if (slam) {evaluate(local);evaluate(partner);}
        local.lerp(partner,.5);
      }
    };
    position(this.contact);
    this.footprint.copy(local);
    this.contactX=local.x;this.contactZ=local.z;
    this.height=local.y;this.yaw=d.yaw;
    this.advance=d.z*scale;
    this.reachLocal=this.contactZ-this.advance;
    this.lead=Math.hypot(d.x,d.z)*scale;
    let reach=local.z;
    let center=local.z,merit=Math.abs(local.x)+.09*Math.abs(local.y-1.1);
    if (!optical&&!slam) {
      for (let i=0;i<=48;i++) {
        position(this.contact+i/48*(this.close-this.contact));
        reach=Math.max(reach,local.z);
        const error=Math.abs(local.x)+.09*Math.abs(local.y-1.1);
        if (error<merit) {merit=error;center=local.z;}
      }
    }
    if (slam) {
      for (let i=0;i<48;i++) position(this.descending+i/48*(this.contact-this.descending));
      reach=Math.max(reach,catchRadius);
    }
    this.catchRadius=catchRadius;
    this.reach=reach;
    this.gap=optical?0:slam?Math.max(1.038,catchRadius-.211):Math.max(.691,center-.211);
    const extension=Math.max(0,this.advance)*(leap?.43:.188);
    this.range=optical?Infinity:slam?Math.max(1.227,catchRadius-.027)+extension:
      Math.max(1.011,Math.min(reach+.323,center+.267)+extension);
  }
  phase(time:number):number {return unit((time-this.active)/this.action);}
  charge(time:number):number {return unit((time-this.wind)/this.duration);}
  /** Scale horizontal travel slightly for contact matching; never scale
   * the body or the hit volume. A moving runner cannot pull a locked
   * strike around a corner. The only longer warp is on an airborne jump. */
  warp(range:number):number {
    const leap=this.kit.spec.role==='leaper';
    if (this.advance<.126||!Number.isFinite(this.range)) return 1;
    const raw=1+(range-this.gap)/this.advance;
    return Math.max(leap?.617:.821,Math.min(leap?1.43:1.188,raw));
  }
  vault(seconds:number,rootY:number):number {
    if (seconds<=this.launch || seconds>=this.land || this.airPeak<.011) return 0;
    const f=(seconds-this.launch)/(this.land-this.launch);
    return Math.max(0,(rootY-this.airBase-(this.airEnd-this.airBase)*f)*this.kit.spec.scale);
  }
}

export function attackFor(kit:Chassis,clip:Capture):AttackWindow {
  let record=memory.get(clip);
  if (!record) {record=new AttackWindow(kit,clip);memory.set(clip,record);}
  return record;
}
