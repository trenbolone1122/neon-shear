import { describe,expect,it } from 'vitest';
import * as T from 'three/webgpu';
import { uniform } from 'three/tsl';
import { District,frame,at,V,sweep,type Section } from '../../src/world/blueprint';
import { weather } from '../../src/lighting/weather';
import { curtains,count,seedRain,fallingWater,opacityLimit,shutterSeconds } from '../../src/lighting/rain-lens';
import {drainStamp} from '../../src/world/drainage';
import { storms,linkedDrops,landingQuery } from '../../src/lighting/rain-events';
import { groundMask,moisture,sampleByte } from '../../src/lighting/puddles';
import { Skin } from '../../src/world/fabricator';
import { gutter } from '../../src/world/concourse';
import { brinkDepth,cassetteDepth } from '../../src/world/transfer';

function street() {
  const c=new District(1789731);
  Object.assign(c.boundsMin,V(-22,-3,-22));
  Object.assign(c.boundsMax,V(22,22,22));
  const q:Section={...frame(V(0,0,8),0),type:'pier',id:0,district:0,length:16,width:18,rise:0,
    distance:0,travel:16,turn:0,side:0,curve:0,branch:0,solids:[],checkpoints:[],
    end:V(0,0,-8),exitYaw:0,name:'wet apron'};
  c.sections.push(q,q,q,q);
  c.block(q,'surface',0,-.5,8,18,1,16,'floor','wetAsphalt');
  c.block(q,'awning',-5.1,3.5,9,5.1,.14,5.6);
  c.add(q,'roof',V(4,3.7,-1),V(4,.23,2),'wall','metal',0xcedeff,Math.PI*.25);
  c.block(q,'shell',0,14.7,6,16,3,14);
  c.block(q,'prop',0,.367,5,1.1,.734,.723,'breakable');
  const ramp=c.block(q,'riser',0,0,13,3,.415,6,'grate');
  ramp.shape='mesh';
  ramp.geometry=sweep(q,1,.415,t=>[at(q,-1.5,t*3,10+6*t),at(q,1.5,t*3,10+6*t)]);
  return c;
}

describe('Downpour • shelter, material and motion agreement',()=>{
  it('preserves stone variation while carrying runoff towards the true gutter after each turn',()=>{
    for(const yaw of [0,Math.PI/2,Math.PI,-Math.PI/2]) {
      const q=frame(V(-111.176,5.27,348.1),yaw);
      for(const x of [-12.14,-.21,0,3.34,19.84])for(const drain of [-2.319,0,.314]) {
        for(let n=0;n<32;n++) {
          const stamped=Math.fround(drainStamp(q,x,drain,n));
          const restored=Math.floor(stamped+.49);
          const code=(stamped-restored)*16;
          expect(restored).toBe(n);
          if(x===drain){expect(code).toBe(0);continue;}
          const world=at(q,x,0,7),target=at(q,drain,0,7);
          const [dx,dz]=[[0,0],[1,0],[-1,0],[0,1],[0,-1]][code];
          const towards=(target.x-world.x)*dx+(target.z-world.z)*dz;
          expect(towards).toBeCloseTo(Math.abs(drain-x),8);
        }
      }
    }
  });
  it('rasterizes rotated roofs and swept ramps but never invisible shells or a broken prop',()=>{
    const r=weather(street());
    expect(r.shelter.roofs).toBe(3);
    expect(r.shelter.faces).toBe(2);
    expect(r.heightAt(.25,3.25)).toBeCloseTo(.022,3);
    expect(r.exposureAt(-5.25,1.62,-1)).toBe(0);
    expect(r.exposureAt(-5.25,3.58,-1)).toBe(1);
    expect(r.exposureAt(-2.25,.07,-1)).toBe(1);
    expect(r.exposureAt(4.25,1.62,-1.25)).toBe(0);
    expect(r.exposureAt(5.75,1.62,.75)).toBe(1);
    expect(r.heightAt(.25,-5.25)).toBeCloseTo(1.625,3);
    expect(r.exposureAt(.25,1,-5.25)).toBe(0);
    expect(r.exposureAt(.25,1.625,-5.25)).toBe(1);
    expect(r.heightAt(-68,-71)).toBeNull();
    expect(r.exposureAt(-68,.71,-71)).toBe(1);
    r.dispose();
  });
  it('integrates wind independently of frame rate, keeps shutter speed finite and forgets large cuts',()=>{
    const r=weather(street()),eye=new T.Vector3(0,1.62,0);
    r.update(3279,0,eye);
    const before=r.travelNode.value.clone();
    expect(r.velocity.value.length()).toBe(0);
    eye.z-=.981;
    r.update(3279.001,.001,eye);
    const diff=r.travelNode.value.clone().sub(before).multiplyScalar(1000);
    expect(diff.x).toBeCloseTo(r.wind.x,2);
    expect(diff.y).toBeCloseTo(r.wind.z,2);
    expect(r.velocity.value.z).toBeLessThan(-1);
    expect(r.velocity.value.length()).toBeLessThanOrEqual(53.0001);
    eye.x=428;r.update(3279.01,.009,eye);
    expect(r.velocity.value.length()).toBe(0);
    r.update(0,.001,eye);
    expect(r.velocity.value.length()).toBe(0);
    r.dispose();
  });
  it('ages a bounded pressure field with the game clock and cannot retain expired shocks',()=>{
    const r=weather(street()),eye=new T.Vector3();
    r.update(2,1,eye);
    r.disturb(V(NaN,0,0),.5,.6,.9);r.disturb(V(0,0,0),1,0,.98);
    expect(r.pressureSlots.value).toBe(0);
    for(let i=0;i<12;i++)r.disturb(V(i,0,0),.91,.6,.96);
    expect(r.disturbances).toBe(12);
    expect(r.pressureSlots.value).toBe(8);
    r.update(2.31,.31,eye);expect(r.pressureSlots.value).toBe(8);
    r.update(2.62,.31,eye);expect(r.pressureSlots.value).toBe(0);
    r.disturb(V(0,0,0),.42,.21,.84);
    r.update(0,1,eye);expect(r.pressureSlots.value).toBe(0);
    r.dispose();
  });
  it('uses three deterministic depth banks and a single transparent depth-tested draw',()=>{
    const city=street(),rain=weather(city),s=seedRain(city),t=seedRain(city);
    expect(s.seed.length).toBe(4*count);expect(count).toBe(80768);
    expect(curtains[1].speed*shutterSeconds).toBeGreaterThanOrEqual(.16);
    expect(curtains[1].speed*shutterSeconds).toBeLessThanOrEqual(.18);
    expect(opacityLimit).toBeLessThan(.3);
    let k=0;
    for(const tier of curtains) {
      for(let i=0;i<tier.count;i++,k+=4) {
        if(s.lens[k]!==t.lens[k]||s.seed[k]!==t.seed[k]||Math.abs(s.lens[k]-tier.range)>.0001
          ||s.seed[k+3]<4||s.seed[k+3]>14.5||s.lens[k+2]<=0||s.lens[k+3]>.6)throw Error('Optical seed '+k);
      }
    }
    const scene=new T.Scene();
    const field=fallingWater(city,scene,new T.PerspectiveCamera(),uniform(0),rain);
    expect(field.state()).toMatchObject({draws:1,triangles:161536,drops:80768,refraction:true,linkedDrops:3352});
    const mesh=scene.children[0] as T.Mesh<T.InstancedBufferGeometry,T.Material>;
    expect(mesh.material.depthTest).toBe(true);expect(mesh.material.depthWrite).toBe(false);
    expect(mesh.material.blending).toBe(T.NormalBlending);
    field.dispose();rain.dispose();expect(scene.children.length).toBe(0);
  });
  it('reuses only edge slots when the eye crosses a cell, including negative quadrant turns',()=>{
    expect(linkedDrops).toBeLessThan(curtains[0].count);
    for(const b of storms) {
      const slots=b.cells,half=slots/2;
      const c=Math.cos(b.chord),s=Math.sin(b.chord);
      const cell=(o:number,i:number)=>i-slots*Math.floor((i-(Math.floor(o)-half))/slots);
      for(const q of [-1038.31,-14,0,.477,1578.03]) {
        const list=new Set<number>();
        for(let j=0;j<slots;j++) {
          const a=cell(q,j),next=cell(q+1,j);
          if(a!==next)expect(Math.abs(a+.5-q)).toBeGreaterThanOrEqual(half-1.2);
          list.add(a);
          for(let k=0;k<slots;k++) {
            const z=cell(-q,k);
            const u=(a+.5-.209-b.offset)/b.scale,v=(z+.5+.209-b.offset)/b.scale;
            const x=u*c+v*s,y=v*c-u*s;
            if(a!==Math.floor((x*c-y*s)*b.scale+b.offset)||
              z!==Math.floor((x*s+y*c)*b.scale+b.offset))throw Error('landing grid mismatch');
          }
        }
        expect(list.size).toBe(slots);
      }
    }
  });
  it('hands the sheets a stable interval of NEW world contacts without consuming a shared stream',()=>{
    const flat=landingQuery(()=>.022),p=V(0,1.62,0);
    const sample=flat(1,1/240,p),buffer=sample.data;
    expect(buffer.length).toBe(320);
    expect(sample.count).toBeGreaterThan(0);
    const snapshot=buffer.slice(0,sample.count*5);
    const key=(x:number,z:number,h:number)=>[x,z,h].join('/');
    const collect=(t:number,dt:number)=>{
      const {count,data}=flat(t,dt,p);
      const set=new Set<string>();
      expect(count).toBeLessThan(64);
      for(let i=0;i<count*5;i+=5) {
        expect(data[i+1]).toBe(0);
        expect(data[i+3]).toBeGreaterThanOrEqual(0);
        expect(data[i+3]).toBeLessThan(1);
        expect(data[i+4]).toBeGreaterThanOrEqual(0);
        expect(data[i+4]).toBeLessThanOrEqual(dt+1e-6);
        set.add(key(data[i],data[i+2],data[i+3]));
      }
      expect(set.size).toBe(count);
      return set;
    };
    const wide=collect(1,1/120),early=collect(1-1/240,1/240),late=collect(1,1/240);
    expect(wide.size).toBe(early.size+late.size);
    expect(new Set([...early,...late])).toEqual(wide);
    flat(1,.017,V(905,1.62,-734));
    expect(flat(1,1/240,p)).toBe(sample);expect(sample.data).toBe(buffer);
    expect(buffer.slice(0,sample.count*5)).toEqual(snapshot);
    expect(flat(1,0,p).count).toBe(0);
    expect(flat(0,1/60,p).count).toBe(0);
    expect(flat(1,1/60,V(NaN,0,1)).count).toBe(0);
    expect(landingQuery(()=>null)(1,1/60,p).count).toBe(0);
    expect(landingQuery(()=>19)(1,1/60,p).count).toBe(0);
    expect(landingQuery(()=>-18)(1,1/60,p).count).toBe(0);
  });
  it('keys each crown to the just-completed GPU event and never the next event',()=>{
    // Independent integer inversion from the returned coordinates. Match
    // the whole word including strength, not just x,z in the same cell.
    const query=landingQuery(()=>1.022);
    function scramble(word:number) {
      word=Math.imul(word^(word>>>16),0x7feb352d);
      word=Math.imul(word^(word>>>15),0x846ca68b);
      return (word^(word>>>16))>>>0;
    }
    let matched=0;
    for(const t of [.2481,5.181,213.47,3361.343]) {
      const {data,count}=query(t,.016667,V(-37.15,2.62,-911.91));
      for(let k=0;k<count*5;k+=5) {
        const x=data[k],z=data[k+2],strength=data[k+3],age=data[k+4];
        const valid=storms.some(b=>{
          const c=Math.cos(b.chord),s=Math.sin(b.chord);
          const u=(x*c-z*s)*b.scale+b.offset,v=(z*c+x*s)*b.scale+b.offset;
          const i=Math.floor(u),j=Math.floor(v);
          const tap=scramble(Math.imul(i,1500450271)^Math.imul(j,661920113)^b.seed);
          const rate=((tap&2047)/2048*.571+.771)*b.period;
          const phase=(tap>>>11&2047)/2048;
          const number=Math.round((t-age)*rate+phase);
          if(Math.abs(number-(t-age)*rate-phase)>.0018)return false;
          const spot=scramble(tap+Math.imul(number,2246822519));
          const du=(spot%2048/2048-.5)*.418;
          const dv=((spot>>>11)%2048/2048-.5)*.418;
          return Math.abs(i+.5+du-u)<.001&&Math.abs(j+.5+dv-v)<.001&&
            strength===(spot>>>22)/1024;
        });
        if(!valid)throw Error('Crown / drop mismatch at '+[x,z,t,age].join(','));
        matched++;
      }
    }
    expect(matched).toBeGreaterThan(113);
  });
  it('keeps the relief lanes over a real drop wet, never the missing bridge between them',()=>{
    const city=street(),q=city.sections[0];
    q.solids=[];q.id=13;
    const p={image:{data:Uint8Array.from([255,255,255,255]),width:1,height:1}};
    const a=city.add(q,'siding',V(17,-.175,2),V(3,.35,5),'grate','metal',0x625950,.753);
    city.add(q,'siding',at(a,0,0,8),V(3,.35,5),'grate','metal',0x625950,.753);
    const mask=groundMask(city,{fields:p,drops:p});
    const sample=(x:number,z:number)=>{const pt=at(a,x,0,z);return mask(pt.x,pt.z);};
    expect(sample(-1.49,-2.49)).toBeCloseTo(.46);
    expect(sample(1.49,2.49)).toBeCloseTo(.46);
    expect(sample(1.51,2.49)).toBe(0);
    expect(sample(0,4.03)).toBe(0);
    expect(sample(0,7.31)).toBeCloseTo(.46);
    expect(mask(NaN,0)).toBe(0);
  });
  it('follows cassette variations, slot edges, trench margins and the cut outer fascia',()=>{
    const city=street(),q=city.sections[0];
    const p={image:{data:Uint8Array.from([255,255,255,255]),width:1,height:1}};
    q.id=4;
    const s=q.length-brinkDepth-cassetteDepth*.5;
    for(let i=0;i<6;i++) {
      city.props.push({...frame(at(q,2*i-6,0,s),0),variation:i,type:'tread',tint:0,ownerId:1,section:4});
    }
    const mask=groundMask(city,{fields:p,drops:p}),z=q.origin.z-s;
    const wet=moisture(p.image,p.image,0,0,Skin.Bank);
    expect(mask(-6,z)).toBeCloseTo(wet);
    expect(mask(-5.05,z)).toBeCloseTo(.46);
    expect(mask(-4,z)).toBeCloseTo(wet);
    expect(mask(-2,z)).toBeCloseTo(.46);
    expect(mask(0,z)).toBeCloseTo(.46);
    expect(mask(2,z)).toBeCloseTo(.46);
    expect(mask(4,z)).toBeCloseTo(wet);
    expect(mask(4.753,z)).toBeCloseTo(.46);
    expect(mask(0,q.origin.z-q.length+.5)).toBeCloseTo(.46);
    q.id=8;q.district=1;
    const hall=groundMask(city,{fields:p,drops:p}),x=gutter(q);
    expect(hall(x,0)).toBeCloseTo(.46);
    expect(hall(x+1.39,0)).toBeCloseTo(.46);
    expect(hall(x+2.57,0)).toBeCloseTo(1);
    expect(hall(q.width*.5-1.07,0)).toBeCloseTo(.46);
    expect(hall(q.width*.5+.07,0)).toBe(0);
  });
  it('wraps the same bilinear field at negative world coordinates and keeps runoff wet',()=>{
    const p={width:2,height:2,data:Uint8Array.from([31,51,161,127,72,126,91,135,
      145,147,33,0,228,193,106,248])};
    expect(sampleByte(p,-.25,.25,0)).toBeCloseTo(72/255,9);
    expect(sampleByte(p,.25,-.25,0)).toBeCloseTo(145/255,9);
    expect(sampleByte(p,0,0,0)).toBeCloseTo((31+72+145+228)/1020,9);
    for(let n=0;n<183;n++) {
      const x=-356.921+n*.713,z=-17.038+n*6.731;
      const v=moisture(p,p,x,z,Skin.Pavement),bank=moisture(p,p,x,z,Skin.Bank);
      expect(v).toBeGreaterThanOrEqual(0);expect(v).toBeLessThanOrEqual(1);
      expect(bank).toBeCloseTo(.142+.78*v,9);
      expect(moisture(p,p,x,z,Skin.Runoff)).toBe(.99);
    }
  });
});
