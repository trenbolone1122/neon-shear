import { beforeAll,describe,expect,it } from 'vitest';
import { openEdges,signedVolume,type GeoArrays } from 'kiln-engine/kit';
import { type District,type TriangleShell,at,localStation,localX } from '../../src/world/blueprint';
import { makeDistrict } from '../../src/world/district';
import { Press,Skin } from '../../src/world/fabricator';
import { upperBay } from '../../src/world/shops';
import { livedIn } from '../../src/world/tenants';
import { facesAcross,faceSize,numberOfRooms,tenantTypes,variants } from '../../src/lighting/tenement';

describe('Inhabited skyline',()=>{
  let city:District;
  beforeAll(()=>{city=makeDistrict(489935321);});
  it('fits the side walls, ceiling, floor and layers on one resident page',()=>{
    expect(tenantTypes.length).toBe(12);
    expect(variants).toBeGreaterThanOrEqual(4);
    expect(numberOfRooms).toBe(tenantTypes.length*variants);
    const cells=numberOfRooms*8;
    expect(cells%facesAcross).toBe(0);
    expect(Math.max(cells/facesAcross,facesAcross)*faceSize).toBeLessThanOrEqual(4096);
  });
  it('has twelve different, full depth 3D sets with lighting fixed to the room, not the eye',()=>{
    const signatures=new Set<number>();
    for(let id=0;id<tenantTypes.length;id++) {
      const p=new Press();
      p.local(16.1,1.3,14.8,.631,()=>livedIn(p,-.1,.514,.172,4.217,3.009,2.481,id));
      const g=p.finish();
      try {
        const data=g.getAttribute('alloy'),uv=g.getAttribute('uv'),position=g.getAttribute('position');
        expect(position.array.every(Number.isFinite)).toBe(true);
        expect(g.index?.count).toBeGreaterThan(900);
        signatures.add(p.count);
        let count=0,back=1,near=0,low=1,high=0,wrong=0;
        for(let i=0;i<data.count;i++) {
          if(data.getX(i)!==Skin.Indoor) continue;
          const z=data.getZ(i)-id;
          if(z<=0||z>=1) wrong++;
          count++;
          near=Math.max(near,z);back=Math.min(back,z);
          high=Math.max(high,uv.getY(i));low=Math.min(low,uv.getY(i));
        }
        expect(count).toBeGreaterThan(96);
        expect(wrong).toBe(0);
        expect(back).toBeLessThan(.09);
        expect(near).toBeGreaterThan(.9);
        expect(high-low).toBeGreaterThan(.99);
      } finally {g.dispose();}
    }
    expect(signatures.size).toBe(tenantTypes.length);
  });
  it('switches the same sash from open geometry to a room ray, never an opaque white plane',()=>{
    for(let variant=0;variant<15;variant++) {
      if(variant%5===2) continue; // service storey
      const close=new Press(),remote=new Press(1);
      upperBay(close,variant);upperBay(remote,variant);
      expect(close.panes.length).toBeGreaterThanOrEqual(3);
      expect(remote.panes.length).toBe(0);
      const m=remote.finish();
      try {
        const a=m.getAttribute('alloy'),dims=m.getAttribute('pigment'),ids=new Set<number>();
        for(let i=0;i<a.count;i++) if(a.getX(i)===Skin.Room) {
          ids.add(a.getZ(i));
          expect(dims.getX(i)).toBeGreaterThan(1);
          expect(dims.getY(i)).toBeGreaterThan(1);
        }
        expect(ids.size).toBe(close.panes.length);
      } finally {m.dispose();}
    }
  });
  it('keeps the office and bar volumes clear of unrelated skyline towers',()=>{
    const q=city.sections[4];
    const towers=city.solids.filter(o=>o.feature==='tower');
    for(const x of [14.04,15.22,16.53]) for(const s of [15.3,16.88,18.9,20.91]) {
      const p=at(q,x,1.7,s);
      expect(towers.some(t=>Math.abs(localX(t,p.x,p.z))<t.size.x*.5&&
        Math.abs(localStation(t,p.x,p.z))<t.size.z*.5)).toBe(false);
    }
    expect(q.solids.some(o=>o.feature==='facade'&&o.origin.x>0)).toBe(true);
    expect(city.props.some(p=>p.type==='escapeFlight')).toBe(true);
    expect(city.props.some(p=>p.type==='highCrossing')).toBe(true);
  });
  it('closes every occupied mass, pitched stair pan and handrail; terraces face the rain',()=>{
    const stairIds=new Set(city.props.filter(p=>p.type==='escapeFlight').map(p=>p.ownerId));
    let masses=0,flights=0;
    const check=(shell:TriangleShell,id:number)=>{
      const {positions:p,indices:t,topCount}=shell;
      const shape:GeoArrays={positions:p,indices:t,vertexCount:p.length/3,triangleCount:t.length/3,
        normals:new Float32Array(0),colors:null,uvs:new Float32Array(0)};
      if(openEdges(shape)||signedVolume(shape)<=.02) throw new Error('Open or inverted building part '+id);
      for(let i=0;i<topCount*3;i+=3) {
        const a=3*t[i],b=3*t[i+1],c=3*t[i+2];
        const rise=(p[b+2]-p[a+2])*(p[c]-p[a])-(p[b]-p[a])*(p[c+2]-p[a+2]);
        if(rise<=0) throw new Error('Inverted or empty roof triangle '+id+' / '+i);
      }
    };
    for(const solid of city.solids) {
      if(solid.feature==='tower') {
        masses++;
        expect(solid.shape).toBe('mesh');
        expect(solid.geometry!.topCount).toBeGreaterThanOrEqual(26);
        check(solid.geometry!,solid.id);
      } else if(solid.geometry&&stairIds.has(solid.surface.ownerId)) {
        check(solid.geometry,solid.id);flights++;
      }
    }
    expect(masses).toBeGreaterThan(150);
    expect(flights).toBe(stairIds.size*2);
  });
});
