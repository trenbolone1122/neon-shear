import {describe,expect,it} from 'vitest';
import {V,at,frame,localX,localStation} from '../../src/world/blueprint';
import {closedBearing} from '../../src/world/induction';
import {planRoute} from '../../src/world/route';
import {crowns} from '../../src/world/crowns';

describe('Crown bearings and service clearances',()=>{
  it('keeps a sealed through-bore under translation and arbitrary yaw',()=>{
    const base=frame(V(364,-10.4,-579.394),1.347),n=192;
    const shell=closedBearing(base,8.1,12.717,-1.34,1.554,n);
    const {positions:v,indices:t}=shell;
    // Four vertices per radial station. No seam pair duplicated at
    // 360 degrees, no n-gon across the bore and no deformed centre.
    expect(v.length).toBe(12*n);
    expect(t.length).toBe(24*n);
    const side=new Map<number,number>(),edges=new Map<number,number>();
    let maxRadialError=0,maxDepthError=0;
    for(let i=0;i<4*n;i++) {
      const k=i%4;
      const x=localX(base,v[i*3],v[i*3+2]),y=v[i*3+1]-base.origin.y;
      const z=-localStation(base,v[i*3],v[i*3+2]);
      maxRadialError=Math.max(maxRadialError,Math.abs(Math.hypot(x,y)-(k<2?12.717:8.1)));
      maxDepthError=Math.max(maxDepthError,Math.abs(z-(k===0||k===3?-1.34:1.554)));
    }
    expect(maxRadialError).toBeLessThan(.0001);
    expect(maxDepthError).toBeLessThan(.0001);
    for(let i=0;i<t.length;i+=3)for(let j=0;j<3;j++) {
      const a=t[i+j],b=t[i+(j+1)%3];
      const id=Math.min(a,b)*4*n+Math.max(a,b);
      side.set(id,(side.get(id)??0)+(a>b?-1:1));
      edges.set(id,(edges.get(id)??0)+1);
    }
    expect([...side.values()].every(x=>x===0)).toBe(true);
    expect([...edges.values()].every(x=>x===2)).toBe(true);
    expect(v.length/3-edges.size+t.length/3).toBe(0);
  });
  it('rejects degenerate, non-finite or inverted annular dimensions',()=>{
    const f=frame(V(0,0,1),0);
    const rows=[
      [0,3,-1,1,8],[3,3,-1,1,8],[3,1,-1,1,8],[1,3,1,1,8],[1,3,1,-1,8],
      [1,3,-1,1,7],[1,3,-1,1,16.4],[1,NaN,-1,1,32],[1,3,-1,Infinity,32],
    ];
    for(const [inner,outer,back,front,n] of rows) {
      expect(()=>closedBearing(f,inner,outer,back,front,n)).toThrow('Invalid collector section');
    }
  });
  it('has a passive heliostat, one open rotor and an opposed concentric pair',()=>{
    const city=planRoute(998);
    crowns(city);
    const motors=city.props.filter(p=>p.axial);
    expect(motors.map(p=>[p.section,p.type,p.axial])).toEqual([
      [76,'flyRing',-.216],[103,'flyRing',.447],[103,'drive',-.821],
    ]);
    for(const motor of motors) {
      const track=city.solids[motor.ownerId-1];
      expect(track.shape).toBe('mesh');
      expect(track.geometry!.indices.length).toBeGreaterThan(4000);
      expect(track.obstacle).toBe(false);
      const q=city.sections[motor.section],front=at(q,0,0,0);
      expect(localX(q,motor.origin.x,motor.origin.z)).toBeCloseTo(0,6);
      expect(motor.origin.y-front.y).toBeGreaterThan(17);
      expect(Math.abs(localX(q,track.origin.x,track.origin.z))).toBeGreaterThan(2.7);
    }
    expect(city.props.filter(p=>p.type==='heliostat').map(p=>[p.section,p.axial])).toEqual([[71,undefined]]);
    expect(city.props.filter(p=>p.type==='fluxHub').map(p=>p.section)).toEqual([103]);
    for(const section of [70,72,74,76,77,98,100,102,103]) {
      const actors=[...city.breakableProps.values()].filter(p=>p.section===section);
      expect(new Set(actors.map(p=>p.type)).size).toBeGreaterThanOrEqual(5);
    }
    for(const q of city.sections.filter(x=>x.type==='riser')) {
      const rails=city.wiring.filter(a=>a.section===q.id&&a.radius===.072);
      expect(rails.length).toBe(2);
      for(const rail of rails)for(const p of rail.path) {
        const s=localStation(q,p.x,p.z);
        expect(p.y-q.origin.y-q.rise*s/q.length).toBeCloseTo(1.126,4);
      }
    }
  });
});
