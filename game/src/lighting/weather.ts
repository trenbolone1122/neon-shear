/** One clock and one top-down depth atlas for the rain simulation. The CPU
 * emitter hooks use exactly the same nearest texel and tolerance as the
 * material nodes do. This matters at the lip of a shelter or a wet ramp. */
import * as T from 'three/webgpu';
import * as tsl from 'three/tsl';
import type { Vec3 } from '../shared/contracts';
import type { District } from '../world/blueprint';
import { rainShadow } from './rain-shadow';
import { landingQuery } from './rain-events';

type Node=any;
const {uniform,textureLoad,ivec2,vec2,floor,clamp,smoothstep,uniformArray}=tsl as Node;
export type RainState=ReturnType<typeof weather>;
export function weather(city:District) {
  const shelter=rainShadow(city);
  const domain=uniform(shelter.worldToUv),wind=new T.Vector2(-.67,.24);
  const rateNode=uniform(.897),windNode=uniform(wind);
  const speed=new T.Vector3(),last=new T.Vector3(),velocity=uniform(speed);
  const drift=new T.Vector2(),travelNode=uniform(drift);
  const shock=Array.from({length:8},()=>new T.Vector4(0,-8192,0,0));
  const pressure=Array.from({length:8},()=>new T.Vector4(0,0,0,0));
  const fronts=uniformArray(shock),waves=uniformArray(pressure);
  const pressureSlots=uniform(0,'int');
  const windXZ={x:wind.x,z:wind.y};
  let cursor=0,now=0,first=true;
  const nil=city.boundsMin.y-83;
  const texel=vec2(shelter.width,shelter.height);
  function height(position:Node) {
    const uv=position.xz.sub(domain.xy).mul(domain.zw);
    const location=ivec2(floor(clamp(uv,0,.999999).mul(texel)));
    return textureLoad(shelter.texture,location).r;
  }
  function heightAt(x:number,z:number) {
    const y=shelter.heightAt(x,z);
    return Number.isFinite(y)&&y>nil?y:null;
  }
  const landings=landingQuery(heightAt);
  function exposureAt(x:number,y:number,z:number) {
    const top=heightAt(x,z);
    if (top===null) return 1;
    const v=Math.max(0,Math.min(1,(y-top+.203)/.179));
    return v*v*(3-2*v);
  }
  function exposure(position:Node) {
    return smoothstep(-.203,-.024,position.y.sub(height(position)));
  }
  function disturb(p:Vec3,radius:number,duration:number,energy:number) {
    if(!(energy>0&&duration>0&&radius>0&&Number.isFinite(p.x+p.y+p.z+radius+duration+energy))) return;
    const i=cursor++%shock.length;
    shock[i].set(p.x,p.y,p.z,radius);
    pressure[i].set(now,1/duration,0,Math.min(3.7,energy));
    pressureSlots.value=Math.max(pressureSlots.value,i+1);
  }
  function update(t:number,dt:number,eye:T.Vector3) {
    const elapsed=t-now;
    now=t;
    const gust=Math.sin(t*.711-.959)+.593*Math.cos(t*1.783+.766);
    rateNode.value=.841+.082*Math.sin(t*.569+.769)+.044*Math.sin(t*1.863+.268);
    // Analytic integrals; multiplying an instantaneous gust by time causes
    // the entire city to accelerate violently late in a long play session.
    wind.set(-1.129-.723*gust,.246+.537*Math.sin(t*.819+1.55));
    drift.set(-1.129*t+.723*Math.cos(t*.711-.959)/.711-.723*.593*Math.sin(t*1.783+.766)/1.783,
      .246*t-.537*Math.cos(t*.819+1.55)/.819);
    windXZ.x=wind.x;windXZ.z=wind.y;
    if(first||elapsed<0||dt>.25||last.distanceToSquared(eye)>49) speed.set(0,0,0);
    else if(dt>0) {
      const a=1-Math.exp(-dt*19.3);
      speed.multiplyScalar(1-a);
      speed.x+=(eye.x-last.x)*a/dt;
      speed.y+=(eye.y-last.y)*a/dt;
      speed.z+=(eye.z-last.z)*a/dt;
      speed.clampLength(0,53);
    }
    last.copy(eye);first=false;
    pressureSlots.value=0;
    for(let i=0;i<shock.length;i++) {
      const k=pressure[i];
      if(!k.w) continue;
      k.z=(now-k.x)*k.y;
      if(k.z>=1||k.z<0) {k.w=0;shock[i].w=0;}
      else pressureSlots.value=i+1;
    }
  }
  return {shelter,wind:windXZ,rateNode,windNode,travelNode,velocity,fronts,waves,pressureSlots,
    height,heightAt,exposure,exposureAt,disturb,update,landings,
    get intensity():number {return rateNode.value;},
    get disturbances(){return cursor;},
    dispose(){shelter.texture.dispose();}};
}
