import {Rng} from 'kiln-engine/core';
import type {Vec3} from '../../src/shared/contracts';
import {at,districts,tint,V,type District} from '../../src/world/blueprint';
import {makeDistrict} from '../../src/world/district';
import {Irradiance} from '../../src/vfx/irradiance';

// Independent, unoptimised reference: the complete original CityPhysics
// loop. In particular the owner test happens BEFORE the distance check.
export function scan(plan:District,p:Vec3,probe:{color:Vec3;intensity:number}) {
  const color=probe.color;
  let r=0.095,g=0.18,b=0.245;
  for (let i=0;i<plan.lamps.length;i++) {
    const spot=plan.lamps[i], q=spot.position;
    if(spot.ownerId&&plan.unpowered(spot.ownerId)) continue;
    const d2=(q.x-p.x)**2+(q.y-p.y)**2+(q.z-p.z)**2;
    const reach2=spot.range*spot.range*2.25;
    if (d2>=reach2) continue;
    const weight=(1-d2/reach2)**2*spot.strength/(d2+4)*0.38;
    const t=tint(spot.tint);
    r+=weight*t.x; g+=weight*t.y; b+=weight*t.z;
  }
  const scale=probe.intensity=Math.max(r,g,b);
  color.x=r/scale; color.y=g/scale; color.z=b/scale;
  return probe;
}

export function probeCorpus(perDistrict:number,route='sluice') {
  const root=new Rng(route),rng=root.fork('sample-ambient-check');
  const plan=makeDistrict(root.fork('world').seed);
  const positions:Vec3[]=[];
  const coverage=districts.map((name,index)=>{
    const district=plan.sections.filter(s=>s.district===index);
    if(!district.length)throw Error('Empty district '+index);
    for(let j=0;j<perDistrict;j++){
      const q=district[Math.floor(rng.next()*district.length)];
      const station=rng.range(-1,q.length+1);
      const p=at(q,rng.range(-.71,.71)*q.width,q.rise*station/q.length+rng.range(-.38,7.04),station);
      if(j%8===0)p.z=4*Math.round(p.z/4);
      if(j%8===1)p.x=4*Math.round(p.x/4);
      if(j%8===2)p.y=q.origin.y+.007;
      positions.push(p);
    }
    return {name,sections:district.length,random:perDistrict};
  });
  const radiusSamples=Math.min(perDistrict,plan.lamps.length);
  for(let i=0;i<radiusSamples;i++) {
    const lamp=plan.lamps[Math.floor(i/radiusSamples*plan.lamps.length)];
    const {x,y,z}=lamp.position;
    positions.push(lamp.position);
    for(const e of [-1e-9,0,1e-9]){
      const radius=lamp.range*1.5+e;
      positions.push(V(x+radius,y,z),V(x,y,z-radius),V(x-radius*.6,y+radius*.8,z));
    }
  }
  for(const s of plan.enemySpawns){
    const {x,y,z}=s.position;
    positions.push(V(x,y+1,z));
  }
  for(const s of plan.ambientSpots)if(s.kind==='petals')positions.push(s.position);
  positions.push(V(-65536,-500,22400),V(0,0,0),V(-.000001,-5,.000001));
  const field=new Irradiance(plan);
  const before={color:V(),intensity:0},after={color:V(),intensity:0};
  let compared=0;
  function compare(p:Vec3) {
    const a=scan(plan,p,before),b=field.sample(p,after);
    if(!Object.is(a.color.x,b.color.x)||!Object.is(a.color.y,b.color.y)||
      !Object.is(a.color.z,b.color.z)||!Object.is(a.intensity,b.intensity)||
      !Number.isFinite(b.intensity)||b!==after) {
      throw Error('Probe mismatch '+JSON.stringify({p,a,b,compared}));
    }
    compared++;
  }
  function verify() {
    for(const p of positions)compare(p);
    let broken=0,switched=0;
    const toggled=new Set<number>();
    for(const lamp of plan.lamps) {
      const owner=lamp.ownerId;
      if(!owner||toggled.has(owner))continue;
      const parent=plan.solids[owner-1],wire=plan.signals.get(owner);
      if(!wire&&!plan.breakableProps.has(owner))continue;
      toggled.add(owner);
      const wasBroken=parent.broken;
      const enabled=wire?.on;
      try {
        if(wire) {wire.on=false;switched++;}
        else {parent.broken=true;broken++;}
        compare(lamp.position);
        if(wire)wire.on=true;
        parent.broken=false;
        compare(lamp.position);
      } finally {
        parent.broken=wasBroken;
        if(wire)wire.on=!!enabled;
      }
      compare(lamp.position);
    }
    return {seed:plan.seed,lamps:plan.lamps.length,coverage,broken,switched,
      compared,channels:4*compared,mismatches:0};
  }
  return {plan,field,positions,verify};
}
