import {describe,expect,it} from 'vitest';
import {Box3,BufferGeometry,Frustum,Matrix4,MeshStandardNodeMaterial,PerspectiveCamera,
  StreamDrawUsage,Vector3} from 'three/webgpu';
import {float} from 'three/tsl';
import {RangeTrack} from '../../src/perf/distance';
import {PopAudit} from '../../src/perf/visibility';
import {watchChanges} from '../../src/perf/continuity';
import {mirrorFrustum} from '../../src/perf/passBounds';
import {covered,Weights} from '../../src/perf/coverage';
import {transmissionBound} from '../../src/lighting/atmosphere';

const frustum=()=>new Frustum().setFromProjectionMatrix(new PerspectiveCamera(65,16/9,.06,640).projectionMatrix);
const point=(z:number)=>new Vector3(0,0,z);
function leaf(near=39) {
  const track=new RangeTrack('Interlock',new Box3(),near);
  // The distant authoring master stops over a metre behind the nearer
  // sill. Its top is different as well. No level-specific frustum tests
  // may make a gap while a player crosses that disagreement.
  track.include(new Box3(new Vector3(-3,-.3,-3),new Vector3(3,10,0)),0);
  track.include(new Box3(new Vector3(-3,0,-2),new Vector3(3,7,-1.17)),1);
  return track;
}

describe('world range continuity',()=>{
  for (const speed of [4,15,60]) {
    it('reaches all original close distances at '+speed+' m/s',()=>{
      for (const near of [33,39,57]) {
        const track=leaf(near);
        const dt=1/60,camera=frustum();
        let visibleSteps=0,fully=0;
        for (let f=0;f<Math.ceil(24/(dt*speed));f++) {
          const d=near+21-f*speed*dt;
          track.update(point(d),camera,dt,!f);
          const hi=track.blend.weight(0),lo=track.blend.weight(1);
          expect(Math.abs(hi)+Math.abs(lo)).toBeCloseTo(1,7);
          if (track.blend.active) {
            visibleSteps++;
            expect(track.caster).toBe(true);
          }
          if (hi===1&&!fully) fully=d;
          if (d<=near) expect(hi).toBe(1);
        }
        expect(visibleSteps).toBeGreaterThanOrEqual(10);
        expect(fully).toBeGreaterThanOrEqual(near);
      }
    });
  }
  it('keeps the swept gate rail and both masters under one distance identity',()=>{
    const track=leaf();
    expect(track.bounds.max.y).toBe(10);
    const eye=point(38.3);
    eye.y=10;
    track.update(eye,frustum(),1/60,false);
    expect(track.blend.weight(0)).toBe(1);
    expect(track.blend.weight(1)).toBe(0);
    eye.y=0;
    track.update(eye,frustum(),1/60,false);
    expect(track.blend.active).toBe(false);
  });
  it('continues blending and casting during a turn away from the object',()=>{
    const track=leaf(),front=frustum(),back=frustum();
    const camera=new PerspectiveCamera(65,16/9,.06,640);
    const matrix=new Matrix4().multiplyMatrices(camera.projectionMatrix,new Matrix4().makeRotationY(Math.PI));
    back.setFromProjectionMatrix(matrix);
    track.update(point(58),front,1/60,true);
    for (let i=0;i<20;i++) track.update(point(57-i),back,1/60,false);
    expect(track.display).toBe(false);
    expect(track.caster).toBe(true);
    expect(track.blend.weight(0)).toBe(1);
    track.update(point(38),front,1/60,false);
    expect(track.blend.active).toBe(false);
  });
  it('braking and bob after a fast approach do not undo a promotion',()=>{
    const track=leaf(),fr=frustum();
    for (let i=0;i<=9;i++) track.update(point(55-i),fr,1/60,!i);
    for (let i=0;i<90;i++) track.update(point(46+.13*Math.cos(i)),fr,1/60,false);
    expect(track.blend.weight(0)).toBe(1);
    track.update(point(48),fr,1/60,false);
    expect(track.blend.active).toBe(true);
    track.update(point(78),fr,1/60,true);
    expect(track.blend.weight(1)).toBe(1);
    expect(track.caster).toBe(false);
  });
  it('submits and retires the union only behind the opaque radial wall',()=>{
    const track=leaf(),camera=new PerspectiveCamera(65,16/9,.06,640);
    const survey=new PopAudit([],transmissionBound);
    const stop=watchChanges(survey.add);
    try {
      const test=frustum();
      for (const z of [218,211,206,207,209,211,212,213]) {
        camera.position.z=z;
        survey.eye.use(camera);
        track.update(camera.position,test,1/60,false);
      }
    } finally {stop();}
    expect(survey.changes.map(x=>x.metres)).toEqual([206,213]);
    expect(survey.changes.every(x=>x.transmission===0&&!x.flag)).toBe(true);
  });
  it('reflects without clipping objects that only appear in wet surfaces',()=>{
    const a=frustum(),b=new Frustum();
    const raised=new Vector3(2,21,-12);
    expect(a.containsPoint(raised)).toBe(false);
    expect(mirrorFrustum(a,b,10)?.containsPoint(raised)).toBe(true);
    expect(a.containsPoint(raised)).toBe(false);
    expect(mirrorFrustum(a,b,-4096)).toBeUndefined();
  });
});

describe('resident signed coverage stream',()=>{
  it('copies authored mask nodes only on instanced graphs',()=>{
    const source=new MeshStandardNodeMaterial();
    source.maskNode=float(.5).greaterThan(0);
    const base=source.maskNode,masked=covered(source);
    expect(masked).not.toBe(source);
    expect(source.maskNode).toBe(base);
    expect(masked.maskNode).not.toBe(base);
    expect(masked.maskShadowNode).not.toBeNull();
    expect(source.maskShadowNode).toBeNull();
  });
  it('merges pending ranges and never retransfers an unchanged appearance',()=>{
    const g=new BufferGeometry(),w=new Weights(g,100);
    expect(w.attribute.usage).toBe(StreamDrawUsage);
    expect(w.attribute.version).toBe(0);
    w.set(19,1);w.commit();
    expect(w.attribute.version).toBe(0);
    w.set(51,-.43);w.commit();
    w.set(9,.57);w.commit();
    expect(w.attribute.updateRanges).toEqual([{start:9,count:43}]);
    const v=w.attribute.version;
    w.attribute.clearUpdateRanges();
    w.set(51,-.43);w.set(9,.57);w.commit();
    expect(w.attribute.version).toBe(v);
    expect(w.attribute.updateRanges).toEqual([]);
    w.set(21,1/3);w.commit();
    expect(w.attribute.updateRanges).toEqual([{start:21,count:1}]);
  });
});
