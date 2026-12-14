import { Vector3 } from 'three/webgpu';
import { services,type CutResult,type EnemySize,type VfxParams } from '../shared/contracts';
import type { Context } from '../enemies/data';
import { cyan,rose,violet } from '../vfx/particles';

const V=()=>new Vector3();
const fresh=new Vector3(.276,.916,1.113);

/** One response per accepted contact, called from both the inspection
 * bench and the live sweep. Core response is not doubled by an event
 * listener: only secondary scenery such as a nearby branch listens to
 * the kill, along with scoring, audio, hints and capture tools.
 * Parameters are copied by the effect pool before any vector is reused.
 */
export class Impact {
  private readonly hit=V();
  private readonly aim=V();
  private readonly side=V();
  private readonly along=V();
  private readonly other=V();
  private readonly motion=V();
  private readonly target=V();
  private readonly options:VfxParams={position:this.hit,normal:this.side,direction:this.along,velocity:this.motion};
  constructor(readonly ctx:Pick<Context,'events'>) {}
  accept(result:CutResult,size:EnemySize,field:boolean):void {
    const {event:contact,killed,part}=result;
    const fx=services.vfx;
    const heavy=size==='big';
    const n=contact.planeNormal,d=contact.edgeDir,t=contact.from;
    const p=this.options;
    const scale=(heavy?1.236:1)*Math.min(1.17,.811+Math.sqrt(Math.max(0,contact.speed))*.035);
    this.hit.copy(contact.point);
    this.aim.copy(t).negate();
    this.side.copy(n);
    this.along.copy(d);
    this.motion.copy(t).multiplyScalar(.121).addScaledVector(d,.316);
    p.scale=scale;p.strength=1;p.to=undefined;p.tint=undefined;p.duration=undefined;
    if (fx) {
      // Sparks leave the exposed side of the plate. The diffuse flash and
      // lens slit have the same world anchor, just outside the contact.
      this.hit.addScaledVector(this.aim,.036*scale);
      fx.emit('bladeSparks',p);
      if (!killed) {
        this.side.copy(this.aim);
        if (field) {
          p.tint=violet;
          fx.emit('shieldBreak',p);
          p.tint=fresh;
          fx.emit('shieldHit',p);
        } else {
          fx.emit('shieldHit',p);
          fx.emit('limbSever',p);
        }
        p.scale*=.74;p.tint=undefined;
        fx.emit('debrisSmoke',p);
        fx.requestHitStop(.036,.161);
        fx.pulseScreen({glitch:.193,chromatic:.382,radialBlur:.126},.008,.013,.114);
      } else {
        fx.emit('cutFlash',p);
        fx.emit('cutSeam',p);
        fx.emit('limbSever',p);
        this.hit.addScaledVector(d,-scale*.079);
        this.side.copy(n).negate();
        this.along.copy(this.aim).addScaledVector(d,-.843).normalize();
        fx.emit('oilSpray',p);
        this.hit.addScaledVector(d,.122*scale);
        this.side.copy(n);
        this.along.copy(d).addScaledVector(this.aim,.564).normalize();
        fx.emit('coolantSpray',p);
        this.side.copy(n);
        p.scale=scale*.726;p.strength=.84;
        fx.emit('debrisSmoke',p);
        this.hit.copy(contact.point).addScaledVector(this.aim,.041*scale);
        this.motion.copy(t).multiplyScalar(.123);
        this.other.crossVectors(n,d).normalize();
        p.to=this.target;
        for (let j=0;j<3;j++) {
          const dist=j===2?.188:.357;
          this.target.copy(this.hit).addScaledVector(d,(j===0?1:-1)*dist*scale)
            .addScaledVector(this.side,(j===1?1:-1)*(j===0?.217:.303)*scale)
            .addScaledVector(this.other,(j===2?-.14:.067)*scale);
          p.duration=j===1?.176:j===2?.117:.142;
          p.tint=j===1?fresh:j===2?rose:cyan;
          p.strength=j===2?.537:.867;
          fx.emit('electricArc',p);
        }
        p.to=undefined;p.tint=undefined;p.duration=undefined;
        p.scale=scale;p.strength=heavy?1:.857;
        fx.emit('glitchKill',p);
        if (heavy || part==='core') {
          this.side.copy(this.aim);
          fx.emit('coreBurst',p);
          if (heavy) fx.emit('bigKillShock',p);
        }
        fx.requestHitStop(heavy?.069:.046,heavy?.06:.08);
      }
    }
    services.player?.impulse(killed?heavy?'bigKill':'kill':'hit',killed?heavy?1:.78:.516);
    this.ctx.events.emit('enemy:cut',result);
    if (killed) this.ctx.events.emit('enemy:killed',{enemyId:result.enemyId,size,at:contact.point});
  }
}
