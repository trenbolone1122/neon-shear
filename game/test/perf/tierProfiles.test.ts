import {describe,it,expect} from 'vitest';
import {BufferAttribute,BufferGeometry,Group,Mesh,Vector2} from 'three/webgpu';
import {dictionaryFor,installFinishes,packFinishes,selectFinishPack} from '../../src/perf/finishAtlas';
import {installSubmission,pictures,policyFor,submissionPolicy} from '../../src/perf/picture';
import {announceQuality,type GraphicsTier} from '../../src/perf/quality';
import {scaleLadder} from '../../src/perf/calibration';
import {wetMirror} from '../../src/lighting/mirror';

const rows=[
  ['ultra',4096,3072,2048,208,118,80,1,0,1,0],
  ['high',4096,3072,2048,208,118,80,1,0,1,0],
  ['medium',2048,2560,1536,128,72,56,.76,.36,.5,.5],
  ['low',1024,2048,1024,96,54,40,.66,.44,.5,.5],
] as const;
const reduced=(tier:GraphicsTier)=>tier==='medium'||tier==='low';
describe('Fixed display and reflection contracts',()=>{
  for(const [tier,edge,sun,work,width,height,layers,world,detail,mirror,mirrorFloor] of rows) {
    it(tier+': world scale applied exactly once; never shrink the foreground or drop effects',()=>{
      expect(pictures[tier]).toEqual({
        surfaceSize:edge,sun,work,fog:{width,height,layers},world,detail,mirror,mirrorFloor,
        ao:.75,taps:12,field:38912,veil:36864,adaptive:false
      });
      expect(scaleLadder(tier)).toEqual([{scale:1,off:[]}]);
      expect(pictures.high).toBe(pictures.ultra);
      // A new frame must not reuse a caller-mutated list of disabled effects.
      scaleLadder(tier)[0].off.push('ao');
      expect(scaleLadder(tier)).toEqual([{scale:1,off:[]}]);
    });
    it(tier+': full reflected lights on both backends, no proxy on native tiers',()=>{
      for(const backend of ['webgpu','webgl2','unknown']){
        const policy=policyFor(tier,backend);
        expect(policy).toEqual({
          mirror:true,slices:true,scale:0,prepareSlices:false,prepareProxy:false,
          proxy:reduced(tier),cheapLights:false,
          smallPixels:reduced(tier) ? .98 : 0,
        });
      }
    });
    it(tier+': road footprint follows the native drawing buffer, not the reduced world grid',()=>{
      const stop=announceQuality({get:()=>tier,onChange:()=>()=>{}},tier,'Measured test');
      const selected=wetMirror();
      try{
        const grid=selected.footprint;
        if(!reduced(tier)) {
          expect(grid).toBeUndefined();
          return;
        }
        expect(grid).toBeDefined();
        expect(grid!.bias.value).toBe(-1);
        expect(grid!.floor.value).toBe(.5);
        for(const [x,y] of [[1920,1080],[1365,767],[3840,2160]]){
          const size=new Vector2(x,y).multiplyScalar(mirror).floor();
          grid!.fit(size);
          expect(size.toArray()).toEqual([Math.floor(x/2),Math.floor(y/2)]);
          expect(grid!.fraction.value.toArray()).toEqual([1,1]);
          expect(grid!.offset.value.toArray()).toEqual([0,0]);
        }
      } finally {selected.dispose();stop();}
    });
  }
  it('does not let a displaced WebGPU owner revoke a recovered GL profile',()=>{
    const prior=installSubmission('low','webgpu');
    const recovered=installSubmission('low','webgl2');
    try {
      prior();
      expect(submissionPolicy).toEqual(policyFor('low','webgl2'));
      expect(submissionPolicy.cheapLights).toBe(false);
    } finally {recovered();prior();}
    expect(submissionPolicy).toEqual(policyFor('ultra','webgpu'));
  });
});

function district() {
  const root=new Group(),g=new BufferGeometry();
  const positions=new BufferAttribute(new Float32Array([0,1,2,3,4,5,6,7,8]),3);
  const uv=new BufferAttribute(new Float32Array([0,0,0,1,1,1]),2);
  g.setAttribute('position',positions);g.setAttribute('uv',uv);
  g.setAttribute('pigment',new BufferAttribute(new Float32Array([0,.3,5,0,.3,5,-0,.3,5]),3));
  g.setAttribute('alloy',new BufferAttribute(new Float32Array([1,2,3,4,1,2,3,4,1,2,3,4]),4));
  g.setIndex([0,1,2]);
  root.add(new Mesh(g),new Mesh(g));
  return {root,g,positions,uv};
}
describe('Vertex contract and the native review gate',()=>{
  it('can restrict packing to the two reduced tiers without a runtime option',()=>{
    for(const [tier] of rows) {
      expect(dictionaryFor(tier,'all')).toBe(true);
      expect(dictionaryFor(tier,'reduced')).toBe(reduced(tier));
    }
  });
  it('packs each shared source exactly once, preserving signed zero, UV, topology and positions',()=>{
    const drop=installFinishes('medium');
    const {root,g,positions,uv}=district();
    try {
      const original=g.index;
      const storage=packFinishes(root);
      expect(storage).toMatchObject({style:'dictionary',draws:1,vertices:3,entries:2,original:84});
      expect(g.getAttribute('position')).toBe(positions);
      expect(g.getAttribute('uv')).toBe(uv);
      expect(g.index).toBe(original);
      expect(Array.from(g.getAttribute('finishRow').array)).toEqual([0,0,1]);
      expect(g.getAttribute('pigment')).toBeUndefined();
      expect(g.getAttribute('alloy')).toBeUndefined();
    } finally {drop();g.dispose();}
  });
  it('an older scope cannot release an active table; a source session restores both attributes',()=>{
    const history=installFinishes('low');
    const current=installFinishes('medium');
    const {root,g}=district();
    try {
      history();history();
      expect(packFinishes(root)?.entries).toBe(2);
    } finally {current();history();g.dispose();}
    const clean=selectFinishPack('source'),replacement=district();
    try {
      current();
      expect(packFinishes(replacement.root)).toBeUndefined();
      expect(replacement.g.getAttribute('finishRow')).toBeUndefined();
      expect(replacement.g.getAttribute('alloy').count).toBe(3);
      expect(replacement.g.getAttribute('pigment').count).toBe(3);
    } finally {clean();replacement.g.dispose();}
  });
});
