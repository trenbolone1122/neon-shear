import { describe,expect,it } from 'vitest';
import { Matrix4,Quaternion,Vector3,BoxGeometry,CylinderGeometry,type BufferGeometry } from 'three/webgpu';
import { buildIslands } from '../../src/enemies/data';
import { Cutter,Sections,pullPlane } from '../../src/combat/section';

function solids(parts:BufferGeometry[],single=false) {
  const position:number[]=[],idx:number[]=[],spans:number[]=[];
  for (const geometry of parts) {
    const off=position.length/3;
    const p=geometry.getAttribute('position');
    for (let i=0;i<p.count;i++) position.push(p.getX(i),p.getY(i),p.getZ(i));
    const list=geometry.index!;
    for (let i=0;i<list.count;i++) idx.push(list.getX(i)+off);
    spans.push(list.count/3);
    geometry.dispose();
  }
  return buildIslands(Float32Array.from(position),Uint32Array.from(idx),
    new Uint8Array(position.length/3*4),single?[idx.length/3]:spans,1);
}
const section={x:0,y:1,z:0,w:0};

describe('paired bind-space cross sections',()=>{
  it('transforms the signed distance without losing the heavy scale',()=>{
    const skin=new Matrix4().compose(new Vector3(17,-2,6),
      new Quaternion().setFromAxisAngle(new Vector3(3,1,4).normalize(),1.073),new Vector3().setScalar(1.277));
    const at=new Vector3(17,-1.9,5.54);
    const normal=new Vector3(-.73,.43,.11).normalize();
    const p={x:0,y:0,z:0,w:0};
    pullPlane(skin,at,normal,p);
    for (let i=-50;i<=50;i++) {
      const pt=new Vector3(i*.033,Math.sin(i),-i*.182);
      const d=pt.x*p.x+pt.y*p.y+pt.z*p.z+p.w;
      expect(d).toBeCloseTo(pt.applyMatrix4(skin).sub(at).dot(normal),10);
    }
  });
  it('meets both independent half transforms without filling a bore',()=>{
    const part=solids([new BoxGeometry(2,2,2),new BoxGeometry(1,2,1)],true);
    const cut=new Sections(512);
    cut.add(part,0,section,3,35);
    cut.upload();
    expect(cut.sides).toBe(3);expect(cut.area).toBeCloseTo(3,5);
    expect(cut.openBands+cut.overflow).toBe(0);
    expect(cut.geometry.drawRange.count).toBe(cut.triangles*6);
    for (let i=0;i<cut.triangles;i++) {
      const x=i*18,y=i*24,a=cut.positions,m=cut.details;
      const cx=(a[x]+a[x+3]+a[x+6])/3,cz=(a[x+2]+a[x+5]+a[x+8])/3;
      expect(Math.max(Math.abs(cx),Math.abs(cz))).toBeGreaterThan(.49999);
      expect(a[x+1]).toBeLessThan(0);expect(a[x+10]).toBeGreaterThan(0);
      expect(m[y]).toBe(3);expect(m[y+12]).toBe(35);
      expect(a[x]).toBeCloseTo(a[x+9],6);
      expect(a[x+3]).toBeCloseTo(a[x+15],6);
    }
    cut.clear();expect(cut.geometry.drawRange.count).toBe(0);cut.dispose();
  });
  it('preserves an oblique lumen on an arbitrary plane, even across UV seams',()=>{
    const part=solids([new CylinderGeometry(.28,.28,2,112)]);
    part.cross[0]=4;
    const cut=new Sections(2048);
    const n=new Vector3(.47,.91,-.12).normalize();
    cut.add(part,0,{x:n.x,y:n.y,z:n.z,w:-.035},7,39);
    expect(cut.groups[4]).toBe(1);
    expect(cut.area).toBeCloseTo(.28*.28*56*Math.sin(Math.PI/56)/n.y,5);
    expect(cut.overflow+cut.openBands).toBe(0);
    for (let i=0;i<cut.triangles*6;i++) {
      const p=new Vector3().fromArray(cut.positions,i*3);
      expect(Math.abs(p.dot(n)-.035)).toBeLessThan(.00024);
      expect(Math.floor(cut.details[i*4+3])).toBe(4);
    }
    cut.dispose();
  });
  it('does not manufacture geometry between disconnected machine elements',()=>{
    const part=solids([new BoxGeometry(.1,.1,.1).translate(0,1,0),
      new BoxGeometry(.14,.7,.11).translate(0,-2,0)]);
    const cut=new Sections(128);
    cut.add(part,0,section,0,32);
    expect(cut.sides).toBe(3);expect(cut.triangles).toBe(0);
    expect(cut.tested).toBe(0);
    cut.add(part,0,{x:0,y:1,z:0,w:-4},0,32);
    expect(cut.sides).toBe(2);
    cut.dispose();
  });
  it('reports finite-pool saturation rather than silently replacing a cut',()=>{
    const part=solids([new BoxGeometry(2,2,2)]);
    const cut=new Sections(1);
    cut.add(part,0,section,0,32);cut.upload();
    expect(cut.overflow).toBeGreaterThan(0);
    expect(cut.geometry.drawRange.count).toBe(6);
    cut.dispose();
  });
  it('preserves parity at both K-77 bevels when a tangent straddles an event column',()=>{
    // Coordinates relative to the preceding contour knot in the two
    // failing K-77 columns, in nanometres. Model the contour directly
    // to retain sufficient precision for this failure mode.
    const pairs=[
      [[0,0],[13.87255,-407.4695],[16.82706,-421.7186],[20.31164,-62.1067]],
      [[0,0],[10.73251,32.74966],[16.84073,46.65930],[21.74,-41.593]],
    ];
    const work=new Cutter();
    const probe=new Sections(256,work);
    work.frame({x:0,y:1,z:0,w:0},0,32);
    // Use the actual edge interpolator by intersecting a tiny vertical
    // edge with the slice; the precise u,v chord is then presented to
    // the exact same segment queue as production geometry.
    for (const knots of pairs) {
      work.begin();probe.clear();
      const loop=[[-5100000,-1200000],...knots,[6100000,-2700000],[4100000,-6300000]];
      const span=(pair:number[],slot:number)=>{
        const p=new Vector3().addScaledVector(work.u,pair[0]*1e-9).addScaledVector(work.v,pair[1]*1e-9);
        const raw=Float32Array.of(p.x,-1,p.z,p.x,1,p.z);
        work.edge(raw,0,3,-1,1,slot);
      };
      for (let i=0;i<loop.length;i++) {
        span(loop[i],0);span(loop[(i+1)%loop.length],2);
        work.segment(probe);
      }
      work.fill(probe,1,0,0);
      expect(probe.segments).toBe(loop.length);
      expect(probe.triangles).toBeGreaterThan(0);
      expect(probe.openBands+probe.overflow).toBe(0);
      expect(probe.stitches).toBe(0);
    }
    probe.dispose();
  });
});
