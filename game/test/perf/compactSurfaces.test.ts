import {describe,expect,it} from 'vitest';
import {BufferAttribute,BufferGeometry,Group,Mesh,type WebGPURenderer} from 'three/webgpu';
import {compactCoordinates,compactNormal,compactSurfaces,coordinateBound,packSurfaceData,surfaceContext}
  from '../../src/perf/compactSurfaces';

function fixture() {
  const g=new BufferGeometry();
  const floats=(a:number[],k:number)=>new BufferAttribute(new Float32Array(a),k);
  g.setAttribute('position',floats([0,0,0,.123456789,0,0,0,1,0],3));
  g.setAttribute('normal',floats([-.15,.23,1,0,-1,0,0,0,-1],3));
  g.setAttribute('uv',floats([0,0,1,0,.654321,1],2));
  g.setAttribute('pigment',floats([.01234,.212,.789,1,.6,.99,.012,.6,.67],3));
  g.setAttribute('alloy',floats([12,1,2,3,21,0,0,0,25,1,2,3],4));
  g.setIndex([0,1,2]);
  const root=new Group();
  root.add(new Mesh(g),new Mesh(g));
  return {root,g};
}
const integer=(lane:number)=>Math.floor(Math.fround(Math.fround(lane/65535)*65535)+.5);

describe('bounded reduced-tier surface channels',()=>{
  it('round-trips the integer lanes of every normalized 16-bit input',()=>{
    for(let i=0;i<=65535;i++)if(integer(i)!==i)throw Error('Integer round-trip: '+i);
  });
  it('covers both hemispheres, zero, signed axes and directions by the octahedral seams',()=>{
    const raw=[0,0,0,1,0,0,0,1,0,0,0,1,0,0,-1,-1e-9,-1e-9,-1];
    for(let i=0;i<1021;i++) {
      const angle=i*2.399963229728653;
      const z=i/510-1,r=Math.sqrt(Math.max(0,1-z*z));
      raw.push(r*Math.cos(angle),r*Math.sin(angle),z);
    }
    const encoded=compactNormal(new Float32Array(raw));
    expect(encoded.data.byteLength).toBe(raw.length/3*4);
    expect(encoded.degrees).toBeLessThan(.01);
    expect(encoded.zeros).toBe(1);
    expect([...encoded.data.slice(0,2)]).toEqual([-32767,-32767]);
    expect([...encoded.data.slice(8,10)]).toEqual([32767,32767]);
    expect([...encoded.data.slice(10,12)]).not.toEqual([-32767,-32767]);
  });
  it('preserves local signed and repeated coordinates with independent range and residuals',()=>{
    const source=new Float32Array([-.014,.03,.111111,.75,1,1,17.7411,4.375]);
    const p=compactCoordinates(source,new Float32Array(12).fill(.175));
    expect(p.uv?.byteLength).toBe(16);
    expect(p.colors?.byteLength).toBe(32);
    const {x,y,z,w}=p.range;
    expect(z).not.toBe(w);
    for(let i=0;i<4;i++) {
      const bits=integer(p.colors![i*4+3]);
      const loU=bits>>>8,loV=bits&255;
      const u=Math.fround(x+z*(integer(p.uv![2*i])*256+loU));
      const v=Math.fround(y+w*(integer(p.uv![2*i+1])*256+loV));
      expect(Math.abs(u-source[2*i])*coordinateBound).toBeLessThan(.24);
      expect(Math.abs(v-source[2*i+1])*coordinateBound).toBeLessThan(.24);
    }
  });
  it('keeps an unsafe UV range at FP32, fails closed on malformed values',()=>{
    const source=new Float32Array([0,0,144,2]);
    expect(compactCoordinates(source,new Float32Array(6)).uv).toBeNull();
    source[1]=NaN;
    expect(()=>compactCoordinates(source,new Float32Array(6))).toThrow();
    expect(()=>compactNormal(new Float32Array([0,0,NaN]))).toThrow();
    expect(()=>compactNormal(new Float32Array(2))).toThrow();
  });
  it('keeps both complete FP32 streams on an out-of-range finish without clipping',()=>{
    for(const value of [-.01,1.0001,1.94]) {
      const {root,g}=fixture();
      const source=g.getAttribute('pigment'),uv=g.getAttribute('uv');
      source.setY(1,value);
      const before=Array.from(source.array);
      const result=packSurfaceData(root);
      expect(result.exactPigment).toBe(3);
      expect(result.exactUv).toBe(3);
      expect(result.original-result.packed).toBe(24);
      expect(result.exceptions[0].reason).toBe('pigment');
      expect(g.getAttribute('pigment')).toBe(source);
      expect(g.getAttribute('uv')).toBe(uv);
      expect(g.hasAttribute('districtHue')||g.hasAttribute('districtUv')).toBe(false);
      expect(Array.from(source.array)).toEqual(before);
      const context={getAttribute:(_name:string,_builder:object)=>'original'};
      const release=surfaceContext({contextNode:{value:context}} as unknown as WebGPURenderer);
      expect(context.getAttribute('pigment',{geometry:g})).toBe('original');
      expect(context.getAttribute('uv',{geometry:g})).toBe('original');
      expect(context.getAttribute('normal',{geometry:g})).not.toBe('original');
      release();
    }
    const p=new Float32Array([1.5,0,0,0,0,NaN]);
    expect(()=>compactCoordinates(new Float32Array(4),p)).toThrow(/Non-finite/);
  });
  it('retains source FP32 positions, material IDs, topology, and a single shared octahedral upload',()=>{
    const {root,g}=fixture();
    const position=g.getAttribute('position'),alloy=g.getAttribute('alloy'),index=g.index;
    const result=packSurfaceData(root);
    expect(result.draws).toBe(1);expect(result.vertices).toBe(3);
    expect(result.original-result.packed).toBe(48);
    expect(result.texture).toBe(0);
    expect(g.getAttribute('normal')).toBe(g.getAttribute('districtOct'));
    expect(g.getAttribute('position')).toBe(position);
    expect(g.getAttribute('alloy')).toBe(alloy);
    expect(g.index).toBe(index);
  });
  it('bypasses non-district meshes and restores the original TSL attribute context',()=>{
    const old=()=> 'ordinary';
    const context={getAttribute:old} as {getAttribute:(name:string,builder:object)=>unknown};
    const renderer={contextNode:{value:context}} as unknown as WebGPURenderer;
    const {root,g}=fixture();
    expect(compactSurfaces(root,renderer)).toBeUndefined();
    expect(g.hasAttribute('districtOct')).toBe(false);
    const release=surfaceContext(renderer);
    expect(context.getAttribute('normal',{geometry:g})).toBe('ordinary');
    packSurfaceData(root);
    for(const name of ['normal','pigment','uv'])
      expect(context.getAttribute(name,{geometry:g})).not.toBe('ordinary');
    expect(context.getAttribute('position',{geometry:g})).toBe('ordinary');
    release();expect(context.getAttribute).toBe(old);
  });
});
