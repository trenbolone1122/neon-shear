import { Box3,PerspectiveCamera,Matrix4,Vector3 } from 'three/webgpu';
import { describe,it,expect } from 'vitest';
import { Coverage } from '../../src/lighting/coverage';

describe('Wet road screen gate',()=>{
  const c=new Coverage(),cam=new PerspectiveCamera(90,1,.01,250),clip=new Matrix4();
  const looking=(x:number,y:number,z:number)=>{
    cam.position.set(0,2,0);cam.lookAt(x,y,z);cam.updateMatrixWorld();
    clip.multiplyMatrices(cam.projectionMatrix,cam.matrixWorldInverse);
  };
  it('clips the deck in front of the eye, ignoring a deck behind it',()=>{
    looking(0,2,-1);
    const deck=new Box3(new Vector3(-2,-.2,1),new Vector3(2,.5,23));
    expect(c.fraction(deck,0,clip)).toBe(0);
    deck.min.z=-6;deck.max.z=-3;
    // Trapezoid in NDC: widths 4/3 and 4/6, height 1/3.
    expect(c.fraction(deck,0,clip)).toBeCloseTo(1/12,8);
    deck.min.z=-100;deck.max.z=10;deck.min.x=-100;deck.max.x=100;
    expect(c.fraction(deck,0,clip)).toBeCloseTo(.49,8);
    looking(0,0,-.001);
    expect(c.fraction(deck,0,clip)).toBeCloseTo(1,6);
  });
  it('rejects the original landing from the lift-side view',()=>{
    cam.position.set(-1.411,1.62,-78.38);cam.aspect=16/9;cam.fov=77;cam.updateProjectionMatrix();
    cam.lookAt(4.792,-2.433,-95.69);cam.updateMatrixWorld();
    clip.multiplyMatrices(cam.projectionMatrix,cam.matrixWorldInverse);
    const deck=new Box3(new Vector3(-10.5,-1,-77),new Vector3(10.5,.01,-40));
    expect(c.fraction(deck,0,clip)).toBe(0);
  });
});
