import { describe,it,expect,afterEach } from 'vitest';
import * as T from 'three/webgpu';
import { Rng,Emitter } from 'kiln-engine';
import { services,type WorldApi,type CutResult,type VfxName,type PlayerApi } from '../../src/shared/contracts';
import { Effects } from '../../src/vfx';
import { names } from '../../src/vfx/cues';
import { ScreenSignal,controls } from '../../src/post/signal';
import { Impact } from '../../src/combat/impact';
import type { Stage } from '../../src/enemies/data';

function fixture() {
  const stage={scene:new T.Scene(),camera:new T.PerspectiveCamera(70,16/9,.04,120)} as Stage;
  const world={ambientSpots:[],groundHeight:()=>0} as unknown as WorldApi;
  const fx=new Effects(world,new ScreenSignal(),stage,new Rng('shear'));
  services.vfx=fx;
  return fx;
}
const position=new T.Vector3(.097,1.093,-2);
const normal=new T.Vector3(.381,.967,-.124).normalize();
const direction=new T.Vector3(.917,-.337,.137).normalize();
const to=new T.Vector3(.672,1.42,-2.06);
const pins={position,normal,direction,to};
const result:CutResult={enemyId:17,part:'waist',killed:true,armourBroken:false,
  event:{swingId:54,attack:'slashR',point:position,planeNormal:normal,edgeDir:direction,
    speed:37,from:new T.Vector3(0,0,-1)}};
afterEach(()=>{
  (services.vfx as Effects|null)?.dispose();
  services.vfx=null;services.player=null;
});

describe('ScreenSignal',()=>{
  it('honours motion opt-out through a retry without changing mechanical time',()=>{
    const fx=fixture();
    fx.signal.setMotion(0);fx.reset();
    fx.emit('glitchDeath',pins);fx.requestHitStop(.11,.071);
    fx.signal.advance(.02);fx.signal.advance(.01);
    expect(fx.signal.output).toMatchObject({glitch:0,datamosh:0,chromatic:0,radialBlur:0});
    expect(fx.signal.output.damageFlash).toBeCloseTo(.936*.35,5);
    expect(fx.timeScale).toBe(.071);
    fx.signal.setMotion(1);
    fx.signal.advance(.01);
    expect(fx.signal.output.glitch).toBeGreaterThan(.9);
    fx.signal.advance(.15);expect(fx.timeScale).toBe(1);
    fx.signal.setMotion(undefined);expect(fx.signal.motion).toBe(1);
  });
  it('does not let the simulation freeze the driver of its own unfreeze',()=>{
    const signal=new ScreenSignal();
    signal.stop(.15,.03);signal.stop(.019,.1);
    for (let i=0;i<9;i++) {expect(signal.scale).toBe(.03);signal.advance(1/60);}
    signal.advance(1/60);
    expect(signal.scale).toBe(1);
    signal.stop(12,-1);expect(signal.scale).toBe(0);
    signal.advance(.25);
    expect(signal.scale).toBe(1);
  });
  it('composes concurrent envelopes without clipping other channels',()=>{
    const signal=new ScreenSignal();
    signal.set({glitch:.113,scanlines:3,damageFlash:Number.NaN});
    signal.pulse({glitch:.92,chromatic:.746},.01,.05,.17);
    signal.pulse({glitch:.22,vignette:.86},0,.03,.03);
    signal.advance(.011);signal.advance(.01);
    expect(signal.output.glitch).toBe(.92);
    expect(signal.output.vignette).toBe(.86);
    expect(signal.output.scanlines).toBe(1);
    expect(signal.output.damageFlash).toBe(0);
    for (let i=0;i<16;i++) signal.advance(1/60);
    expect(signal.output).toEqual(signal.base);
    signal.reset();expect(controls.every(k=>signal.output[k]===0)).toBe(true);
  });
});

describe('pooled effect rendering',()=>{
  it('pins the continuous wake to the contacted side and actual surf bank',()=>{
    const fx=fixture();
    const centre=new T.Vector3(1.13,7.46,-3.181);
    const wallNormal=new T.Vector3(-1,0,0);
    const bank=new T.Vector3(.829,.559,0).normalize();
    const person={
      alive:true,position:centre,eye:centre,slowMo:1,forward:new T.Vector3(0,0,-1),
      state:'wallrun',speed:11.3,blade:{active:false},velocity:new T.Vector3(0,0,-11.3),
      movement:{wallNormal,capsule:{normal:bank,height:1.8}},
    };
    const tick=()=>fx.step(1/120,person as unknown as PlayerApi);
    tick();
    const marks=fx.drivers.get('wallRunSparks')!;
    expect(marks.p.x-centre.x).toBeCloseTo(.319,5);
    wallNormal.negate();
    tick();
    expect(marks.p.x-centre.x).toBeCloseTo(-.319,5);
    expect(fx.counts.wallRunSparks).toBe(1);
    person.state='surf';tick();
    const contact=fx.drivers.get('surfSpray')!;
    expect(contact.p.clone().sub(centre).add(new T.Vector3(0,.55,0)).dot(bank)).toBeCloseTo(-.319,5);
    expect(contact.normal.dot(bank)).toBeCloseTo(1,6);
    expect(fx.drivers.has('wallRunSparks')).toBe(false);
  });
  it('exercises the complete effect vocabulary through the real upload path',()=>{
    const fx=fixture();
    const original=[...fx.stage.scene.children];
    expect(names.length).toBe(41);
    expect(original.filter(x=>x instanceof T.PointLight)).toHaveLength(4);
    for (const name of names) expect(fx.emit(name,pins)).toBeGreaterThan(0);
    fx.step(1/60,null);fx.draw(.771);
    expect(fx.lighting.emitting).toBe(4);
    expect(fx.spray.live).toBeGreaterThan(920);
    expect(fx.state().dropped).toBe(0);
    for (const sheet of [fx.light,fx.solid]) {
      expect(sheet.count).toBeGreaterThan(64);
      expect(sheet.g.drawRange.count).toBe(sheet.count*6);
      expect(sheet.data.subarray(0,sheet.count*4*13).every(Number.isFinite)).toBe(true);
    }
    for (let i=0;i<2510;i++) fx.step(1/60,null);
    fx.draw(1);
    expect(fx.spray.live+fx.sakura.live+fx.active+fx.lighting.emitting+fx.light.count+fx.solid.count).toBe(0);
    expect(fx.spray.rebounds).toBeGreaterThan(0);
    expect(fx.spray.wet).toBeGreaterThan(0);
    expect(fx.stage.scene.children.every((obj,i)=>obj===original[i])).toBe(true);
    expect(fx.emit('not-an-effect' as VfxName,pins)).toBe(0);
  });
  it('stops detached particles by lifetime handle, even after recycling the cue index',()=>{
    const fx=fixture();
    const old=fx.emit('oilSpray',{...pins,duration:.009});
    fx.step(1/60,null);
    expect(fx.active).toBe(0);
    const fresh=fx.emit('coolantSpray',pins);
    expect(fx.spray.live).toBeGreaterThan(91);
    fx.stop(old);
    expect(fx.spray.live).toBe(91);
    fx.stop(old);fx.stop(-1);
    expect(fx.spray.live).toBe(91);expect(fx.active).toBe(1);
    fx.stop(fresh);
    expect(fx.spray.live+fx.active).toBe(0);
    for (let i=0;i<fx.emitters.length;i++) expect(fx.emit('laserTelegraph',pins)).toBeGreaterThan(0);
    expect(fx.emit('cutFlash',pins)).toBe(0);
    expect(fx.dropped).toBe(1);
    fx.reset();expect(fx.state().dropped).toBe(0);
  });
  it('holds a single tether and clears a discontinuous trail',()=>{
    const fx=fixture();
    for (let k=0;k<48;k++) {
      const sample={position,to:new T.Vector3(.016*k,.353,-2)};
      fx.drive('grappleBeam',sample,true);fx.drive('bladeTrail',sample,true);
      fx.step(1/120,null);
    }
    expect(fx.active).toBe(1);
    expect(fx.counts.grappleBeam).toBe(1);
    expect(fx.path.samples).toBeGreaterThan(10);
    fx.drive('bladeTrail',{position,to:new T.Vector3(14,1,-48)},true);
    expect(fx.path.samples).toBe(1);
    fx.drive('grappleBeam',pins,false);
    for (let i=0;i<23;i++) fx.step(1/120,null);
    expect(fx.active+fx.path.samples).toBe(0);
  });
  it('pins a moving light pulse to the simulated head and does not leak that lock to a new cue',()=>{
    const fx=fixture();
    const handle=fx.emit('bulletTracer',{...pins,duration:3.61});
    fx.step(1/120,null);
    expect(fx.follow(handle,pins)).toBe(true);
    fx.draw(1);
    const sheet=fx.light;
    // The second quad is the optical head. Average the two opposing
    // vertices of its card to recover the exact emitted point.
    const centre=()=>{
      const a=new T.Vector3().fromArray(sheet.data,4*13);
      return a.lerp(new T.Vector3().fromArray(sheet.data,6*13),.5);
    };
    expect(sheet.count).toBe(2);
    expect(centre().distanceTo(to)).toBeLessThan(.000001);
    fx.stop(handle);fx.emit('bulletTracer',pins);fx.draw(1);
    expect(fx.follow(handle,pins)).toBe(false);
    expect(centre().distanceTo(to)).toBeGreaterThan(.23);
  });
  it('sends exactly one accepted contact and one terminal event per kill',()=>{
    const fx=fixture(),events=new Emitter<Record<string,any>>();
    const notifications:string[]=[];
    events.on('enemy:cut',r=>notifications.push('cut '+r.enemyId));
    events.on('enemy:killed',r=>notifications.push('end '+r.enemyId));
    const impact=new Impact({events});
    impact.accept({...result,killed:false,armourBroken:true},'big',true);
    expect(notifications).toEqual(['cut 17']);
    expect(fx.counts.shieldBreak).toBe(1);
    expect(fx.counts.glitchKill).toBe(0);
    impact.accept(result,'big',false);
    expect(notifications).toEqual(['cut 17','cut 17','end 17']);
    expect(fx.counts.electricArc).toBe(3);
    expect(fx.counts.bigKillShock).toBe(1);expect(fx.counts.glitchKill).toBe(1);
    expect(fx.timeScale).toBe(.06);
    fx.signal.advance(.07);expect(fx.timeScale).toBe(1);
    fx.reset();impact.accept(result,'small',false);
    expect(fx.timeScale).toBe(.08);expect(fx.counts.coreBurst).toBe(0);
    expect(fx.spray.live).toBeGreaterThan(286);
  });
});
