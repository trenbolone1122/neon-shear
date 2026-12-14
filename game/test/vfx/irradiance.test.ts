import {describe,it,expect} from 'vitest';
import {probeCorpus} from './probe-parity';
import {District,V} from '../../src/world/blueprint';
import {Irradiance} from '../../src/vfx/irradiance';

describe('CPU irradiance broad phase',()=>{
  it('matches the old scan bit-for-bit, all districts, every live circuit change',()=>{
    const summary=probeCorpus(36).verify();
    expect(summary.coverage.length).toBe(12);
    expect(summary.mismatches).toBe(0);
    expect(summary.broken).toBeGreaterThan(0);
    expect(summary.switched).toBeGreaterThan(0);
  });
  it('excludes the out-of-range owner before resolving power and reuses caller storage',()=>{
    const district=new District(6133);
    district.lamps.push({position:V(-4,0,12),section:0,tint:0xffffff,range:4,strength:9,ownerId:1});
    const field=new Irradiance(district),probe={color:V(),intensity:-1};
    let reads=0;
    district.unpowered=()=>{reads++;return true;};
    expect(field.sample(V(25,9,-1),probe)).toBe(probe);
    field.sample(V(-4,6,12),probe);
    expect(reads).toBe(0);
    field.sample(V(-4,6-1e-9,12),probe);
    expect(reads).toBe(1);
    expect(probe.intensity).toBe(.245);
  });
});
