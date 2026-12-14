import { describe,expect,it } from 'vitest';
import { transmissionBound } from '../../src/lighting/atmosphere';
import { blocked,climate,PracticalField } from '../../src/lighting/light-field';
import { boundary,blueNoise,layer,limit,qualities } from '../../src/lighting/strata';
import { District,V,frame,type Section } from '../../src/world/blueprint';
import { setPiece } from '../../src/world/landing';
import { Press } from '../../src/world/fabricator';

function fixture() {
  const city=new District(3967295);
  Object.assign(city.boundsMin,V(-12,-8,-8));
  Object.assign(city.boundsMax,V(12,8,8));
  const q:Section={...frame(V(0,0,8),0),type:'pier',id:0,district:0,length:16,width:8,rise:0,
    distance:0,travel:16,turn:0,side:0,curve:0,branch:0,solids:[],checkpoints:[],
    end:V(0,0,-8),exitYaw:0,name:'wall'};
  city.sections.push(q);
  return {city,q};
}
describe('District air',()=>{
  it('inverts its logarithmic layers at all four quality levels',()=>{
    for(const {layers} of Object.values(qualities)) {
      for(let i=0;i<=layers;i++) expect(layer(boundary(i,layers),layers)).toBeCloseTo(i,9);
      expect(boundary(layers,layers)).toBeCloseTo(limit,9);
      expect(boundary(1,layers)).toBeLessThan(.5);
    }
  });
  it('has exactly zero contribution at the visibility retirement radius',()=>{
    expect(transmissionBound(0)).toBe(1);
    for(let i=1;i<=230;i++) expect(transmissionBound(i)).toBeLessThanOrEqual(transmissionBound(i-1));
    expect(transmissionBound(184)).toBeGreaterThan(0);
    expect(transmissionBound(205)).toBe(0);
  });
  it('uses all ranks equally, and suppresses low-frequency dither clusters',()=>{
    const tile=blueNoise(374,32);
    for(let c=0;c<3;c++) {
      const hist=new Uint16Array(256);
      let near=0;
      for(let i=0;i<1024;i++) {
        const a=tile.data[4*i+c],b=tile.data[4*(i-i%32+((i+1)%32))+c];
        hist[a]++;if(a<32&&b<32) near++;
      }
      expect(hist.every(h=>h===4)).toBe(true);
      expect(near).toBeLessThan(6);
    }
  });
  it('keeps a thin rotated wall opaque in the source-to-froxel direction',()=>{
    const {city,q}=fixture();
    const wall=city.add(q,'facade',V(),V(5,2,.121),'wall','metal',0x343434,.8);
    expect(blocked(0,0,-2,0,0,4,wall)).toBe(true);
    expect(blocked(0,1.1,-2,0,0,4,wall)).toBe(false);
    expect(blocked(0,0,-2,0,0,1.71,wall)).toBe(false);
    expect(blocked(-2,0,0,4,0,0,wall)).toBe(true);
  });
  it('meters the emission of an actual tube and updates only its pages on fracture and respawn',()=>{
    const {city,q}=fixture();
    const panel=setPiece(city,q,frame(V(0,1,0),.52),'lamp',0,0xff3344,[0,0,0,1.1,.63,.07],'breakable','neon');
    const cloud=new PracticalField(city);
    const b=new Press();b.light(0xff2139,5).box(0,0,0,1.16,.24,.27);
    const g=b.finish();
    cloud.capture(g,[panel]);cloud.bake();g.dispose();
    expect(cloud.stats().meteredAreaLights).toBeGreaterThan(0);
    expect(cloud.stats().dynamic).toBe(1);
    let total=0;
    const visit=(p:{data:Uint8Array})=>{
      for(let i=0;i<p.data.length;i+=4) total+=p.data[i];
    };
    expect(cloud.update(visit)).toBe(0);
    city.solids[panel.ownerId-1].broken=true;
    const n=cloud.update(visit);
    expect(n).toBeGreaterThan(0);expect(total).toBe(0);
    city.solids[panel.ownerId-1].broken=false;
    expect(cloud.update(visit)).toBe(n);expect(total).toBeGreaterThan(0);
    expect(cloud.update(visit)).toBe(0);
  });
  it('preserves stronger extinction over the chasm than above the roofs',()=>{
    const {city,q}=fixture();
    q.district=4;const clear=climate(city);
    q.district=8;const thick=climate(city);
    const i=4*(Math.floor(clear.width/2)+Math.floor(clear.height/2)*clear.width);
    expect(thick.data[i+1]).toBeGreaterThan(2*clear.data[i+1]);
    expect(thick.data[i+3]).toBeGreaterThan(2*clear.data[i+3]);
  });
});
