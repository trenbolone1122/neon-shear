import {describe,it,expect} from 'vitest';
import * as T from 'three/webgpu';
import {CircuitGrid,first,stride,capacity} from '../../src/lighting/circuit-grid';
import {ReflectionCones,coneAddress,radiusInWidths} from '../../src/lighting/reflection-cones';
import {SourcePose} from '../../src/lighting/emitters';

const sequence=(state:number)=>()=>{
  state=(Math.imul(state,1664525)+1013904223)>>>0;
  return state/4294967296;
};
const unit=(random:()=>number)=>new T.Vector3().setFromSphericalCoords(1,
  Math.acos(2*random()-1),random()*2*Math.PI);
const points=()=>Array.from({length:capacity},()=>({light:new T.PointLight(0xe98b59,13,8,2),pose:new SourcePose()}));
describe('Optics • cluster bounds and analytic support',()=>{
  it('keeps every live light inside its true sphere at and beyond the grid edge',()=>{
    const data=points(),field=new CircuitGrid(data),random=sequence(74892);
    const eye=new T.Vector3(),p=new T.Vector3();
    let seen=0,missed=0,excess=0;
    for(let k=0;k<29;k++) {
      eye.set(Math.floor(random()*278)*1.5,-15+random()*320,-20-random()*2370);
      for(let j=0;j<capacity;j++) {
        const l=data[j].light;
        l.distance=.01+random()*24.99;
        l.position.copy(eye).addScaledVector(unit(random),random()*72);
        l.intensity=j===0?0:random()*15+.00001;
      }
      field.update(eye);
      for(let m=0;m<201;m++) {
        const l=data[m%capacity].light;
        p.copy(l.position).addScaledVector(unit(random),l.distance*(m%2===0?1:random()));
        const bits=field.candidates(p);
        for(let j=0;j<capacity;j++) {
          const lamp=data[j].light,active=!!(bits&(1<<j));
          if(!j&&active)throw Error('Retired point in cell');
          if(!(lamp.intensity>0&&lamp.position.distanceTo(p)<=lamp.distance+.000001)) {
            if(active)excess++;
            continue;
          }
          seen++;
          if(!active)missed++;
        }
      }
    }
    expect(seen).toBeGreaterThan(5100);
    expect(excess).toBeLessThan(20000);
    expect(missed).toBe(0);
  });
  it('never leaves the old lens visible after an electrical break or a released fill',()=>{
    const source=points(),grid=new CircuitGrid(source),eye=new T.Vector3();
    const {light,pose}=source[15];
    pose.centre.set(2.061,1.593,-4,.581);
    pose.arm.set(.1,1.88,.32,.007);
    grid.update(eye);
    const row=first+stride*15;
    expect(grid.rows[row+2].w).toBe(.581);
    expect(grid.rows[row+4].x).toBeCloseTo(.1**2+1.88**2+.32**2,8);
    expect(grid.candidates(eye)).toBe(65535);
    pose.centre.set(0,0,0,0);grid.update(eye);
    expect(grid.rows[row+2].w).toBe(0);
    expect(grid.rows[row+1].w).toBe(.223);
    light.intensity=0;grid.update(eye);
    expect(grid.candidates(eye)).toBe(32767);
    light.intensity=.01;light.position.set(-71,30,1);grid.update(eye);
    expect(grid.candidates(eye)).toBe(32767);
    expect(grid.candidates(light.position)&32768).toBe(32768);
  });
  it('retains all intersecting envelope supports on sloped, horizontal and near-normal receivers',()=>{
    const cones=new ReflectionCones(),random=sequence(73219);
    const eye=new T.Vector3(-385.312,1.62,-1604.216);
    const positions:T.Vector4[]=[],arms:T.Vector4[]=[],values:T.Vector4[]=[];
    const d=new T.Vector3(),arm=new T.Vector3(),xAxis=new T.Vector3();
    const zero=new T.Vector3(),point=new T.Vector3(),ray=new T.Vector3();
    for(let i=0;i<40;i++) {
      point.copy(eye).addScaledVector(unit(random),random()*25);
      positions.push(new T.Vector4(point.x,point.y,point.z,random()*.16+.015));
      const u=unit(random).multiplyScalar(.07+random()*3.27);
      arms.push(new T.Vector4(u.x,u.y,u.z,i%2));
      values.push(new T.Vector4(1,0,0,radiusInWidths(random()*.8)));
    }
    cones.build(eye,positions,arms,values,40);
    let misses=0,visible=0,wide=0;
    for(let j=0;j<2417;j++) {
      const N=j%4?unit(random):new T.Vector3(0,1,0),v=unit(random);
      const range=.07+random()*42.1,shift=.156*(random()-.5);
      point.copy(eye).addScaledVector(v,-range);
      ray.copy(v).negate().reflect(N);
      xAxis.crossVectors(N,v).normalize();
      const q=(2*N.dot(v)**2-1)*range;
      if(q>9||xAxis.lengthSq()<.99998)continue;
      const mask=cones.masks[coneAddress(xAxis)];
      if(q>0)wide++;
      for(let i=0;i<40;i++) {
        const p=positions[i],a=arms[i];
        d.set(p.x,p.y,p.z).sub(point);
        arm.set(a.x,a.y,a.z);
        const h=d.dot(N),depth=d.dot(ray);
        if(h<=-.031||depth+Math.abs(arm.dot(ray))<=.042) continue;
        const reach=Math.max(.1,depth);
        const sx=.963*p.w+.00931*reach+.0183*a.w+.0152;
        if(Math.abs(d.dot(xAxis)+shift*reach)-Math.abs(arm.dot(xAxis))>=sx*values[i].w)continue;
        const bits=i>=20?(q>0?mask.w:mask.y):(q>0?mask.z:mask.x);
        if(!(bits&(1<<(i%20))))misses++;
        visible++;
      }
    }
    expect(visible).toBeGreaterThan(800);
    expect(wide).toBeGreaterThan(100);
    expect(misses).toBe(0);
    expect(cones.average).toBeLessThan(29);
    cones.build(zero,positions,arms,values,0);
    expect(cones.average).toBe(0);
    expect(cones.masks.some(p=>p.x||p.y||p.z||p.w)).toBe(false);
  });
});
