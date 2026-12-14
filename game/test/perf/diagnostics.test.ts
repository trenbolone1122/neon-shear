import {describe,expect,it} from 'vitest';
import {Group,LineSegments} from 'three/webgpu';
import {diagnostics,surveyGeometry} from '../../src/perf/diagnostics';
import {V,at,frame,tint,cyan,type Solid,type District} from '../../src/world/blueprint';

function plan() {
  const floor={...frame(V(1,2,3),.27),size:V(4,5,6),movingLeaf:true,
    surface:{kind:'floor'}} as Solid;
  const bank={...frame(V(0,0,0),0),surface:{kind:'surfRamp'},geometry:{
    positions:new Float32Array([-3,1,3,1,1,-4,-2,3,-1,5,1,0]),
    indices:new Uint32Array([0,1,2,1,3,2]),topCount:6,
  }} as Solid;
  const city={solids:[floor,bank],sections:[],branches:[],enemySpawns:[],checkpoints:[]} as unknown as District;
  return {city,floor,bank};
}

describe('flag-gated diagnostic buffers',()=>{
  it('does not read the manifest or add any drawables in a normal launch',()=>{
    const root=new Group();
    const city=new Proxy({} as District,{get(){throw new Error('Allocation in retail path');}});
    expect(diagnostics(false,root,city)).toBeNull();
    expect(root.children).toHaveLength(0);
  });
  it('retains each endpoint in authored order, including repeated triangle edges',()=>{
    const {city,floor,bank}=plan();
    const {geometry:g,edges,bytes}=surveyGeometry(city);
    const index=g.index!,p=g.attributes.position,c=g.attributes.color;
    let i=0;
    const check=(v:{x:number;y:number;z:number},rgb:number)=>{
      const k=index.getX(i++),color=tint(rgb);
      expect([p.getX(k),p.getY(k),p.getZ(k)]).toEqual([v.x,v.y,v.z].map(Math.fround));
      expect([c.getX(k),c.getY(k),c.getZ(k)]).toEqual([color.x,color.y,color.z].map(Math.fround));
    };
    const corner=(m:number)=>at(floor,(m&1?1:-1)*2,(m&2?1:-1)*2.5,(m&4?1:-1)*3);
    for (let m=0;m<8;m++) for (const n of [1,2,4]) if (!(m&n)) {
      check(corner(m),0x49ff28);check(corner(m|n),0x49ff28);
    }
    const a=bank.geometry!.positions;
    for (const k of [0,1,1,2,2,0,1,3,3,2,2,1]) check(V(a[k*3],a[k*3+1],a[k*3+2]),cyan);
    expect(i).toBe(36);expect(edges).toBe(18);
    expect(bytes).toBeLessThan(2*36*24);
  });
  it('moves only the live gate span and shares the same geometry for both diagnostics',()=>{
    const {city,floor}=plan(),root=new Group();
    const overlay=diagnostics(true,root,city)!;
    const [collision,surfaces]=root.children[0].children as LineSegments[];
    expect(collision.geometry).toBe(surfaces.geometry);
    const pos=collision.geometry.attributes.position;
    const old=pos.getY(0),other=pos.getY(9);
    floor.origin.y+=2;
    overlay.update();
    expect(pos.getY(0)).toBe(old);
    overlay.set('surfaces');overlay.update();
    expect(collision.visible).toBe(false);expect(surfaces.visible).toBe(true);
    expect(pos.getY(0)).toBe(old+2);
    expect(pos.getY(9)).toBe(other);
    expect(('updateRanges' in pos)&&pos.updateRanges).toEqual([{start:0,count:24}]);
    overlay.set('collision');
    expect(collision.visible).toBe(true);expect(surfaces.visible).toBe(false);
  });
});
