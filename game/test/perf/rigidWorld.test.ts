import {beforeAll,describe,expect,it} from 'vitest';
import R from '@dimforge/rapier3d-compat';
import {createRigidWorld} from '../../src/perf/rigidWorld';

const gravity={x:0,y:-24,z:0};
const v=(x:number,y:number,z:number)=>({x,y,z});
const dt=1/120;
const byteEqual=(a:Uint8Array,b:Uint8Array)=>
  a.byteLength===b.byteLength&&a.every((octet,i)=>octet===b[i]);

function build(world:R.World) {
  world.timestep=dt;
  world.integrationParameters.maxCcdSubsteps=4;
  const add=(desc:R.ColliderDesc,body?:R.RigidBody)=>
    world.createCollider(desc.setActiveEvents(R.ActiveEvents.COLLISION_EVENTS),body);
  const floor=add(R.ColliderDesc.cuboid(8,.09,8).setTranslation(0,-.09,0));
  const parcel=add(R.ColliderDesc.cuboid(.4,.3,.4).setTranslation(0,.3,0));
  const trigger=add(R.ColliderDesc.cuboid(.6,.7,.9).setTranslation(1.75,.7,0).setSensor(true));
  const sensor=world.createRigidBody(R.RigidBodyDesc.kinematicPositionBased().setTranslation(-2,.95,0));
  add(R.ColliderDesc.capsule(.55,.32).setSensor(true)
    .setActiveCollisionTypes(R.ActiveCollisionTypes.ALL),sensor);
  const first=world.createRigidBody(R.RigidBodyDesc.dynamic().setTranslation(-1,3,0).setCcdEnabled(true));
  const second=world.createRigidBody(R.RigidBodyDesc.dynamic().setTranslation(-1,3.5,0).setCcdEnabled(true));
  first.setLinvel(v(2,-60,0),true);
  second.setLinvel(v(2,-60,0),true);
  add(R.ColliderDesc.cuboid(.2,.25,.1).setRestitution(.32),first);
  add(R.ColliderDesc.cuboid(.1,.25,.2).setRestitution(.32),second);
  const joint=world.createImpulseJoint(R.JointData.spherical(v(0,.25,0),v(0,-.25,0)),first,second,true);
  joint.setContactsEnabled(false);
  const queue=new R.EventQueue(true);
  const events:number[]=[];
  return {
    queue,events,
    step(tick:number) {
      if (tick===12) parcel.setEnabled(false);
      if (tick===20) world.removeImpulseJoint(joint,false);
      if (tick===36) parcel.setEnabled(true);
      if (tick===54) first.setEnabled(false);
      if (tick===72) first.setEnabled(true);
      if (tick===84) world.removeRigidBody(second);
      if (tick===96) world.removeCollider(trigger,true);
      if (tick===105) add(R.ColliderDesc.ball(.14).setTranslation(1,.14,1));
      sensor.setNextKinematicTranslation(v(tick*.04-2,.95,0));
      world.step(queue);
      queue.drainCollisionEvents((a,b,started)=>events.push(tick,a,b,Number(started)));
      const hit=world.castRayAndGetNormal(new R.Ray(v(0,2,0),v(0,-1,0)),3,true,
        R.QueryFilterFlags.EXCLUDE_SENSORS);
      return [hit?.collider.handle,hit?.timeOfImpact,hit?.normal.y,
        world.getCollider(floor.handle)===floor,world.bodies.len(),world.colliders.len(),world.impulseJoints.len()];
    }
  };
}

describe('Rigid-only Rapier reconciliation',()=>{
  beforeAll(async()=>{await R.init();});
  it('retains bit-identical native snapshots, handles, cast results and queued events',()=>{
    const plain=new R.World(gravity),fast=createRigidWorld(R,gravity);
    const a=build(plain),b=build(fast);
    try {
      for (let tick=0;tick<120;tick++) {
        expect(a.step(tick)).toEqual(b.step(tick));
        expect(byteEqual(plain.takeSnapshot(),fast.takeSnapshot()),'native state at '+tick).toBe(true);
      }
      expect(a.events.length).toBeGreaterThan(0);
      expect(b.events).toEqual(a.events);
    } finally {
      a.queue.free();b.queue.free();plain.free();fast.free();
    }
  });
  it('tracks a translated solid gate and a kinematic blocker through the entire travel',()=>{
    function setup(world:R.World) {
      world.timestep=dt;
      const events:number[]=[];
      const eventQueue=new R.EventQueue(true);
      const fixed=world.createCollider(R.ColliderDesc.cuboid(4,1.4,.12).setTranslation(0,1.4,-2));
      const actor=world.createRigidBody(R.RigidBodyDesc.kinematicPositionBased().setTranslation(0,1.4,-5));
      const moving=world.createCollider(R.ColliderDesc.cuboid(4,1.4,.15),actor);
      world.createCollider(R.ColliderDesc.cuboid(5,.12,7).setTranslation(0,-.12,-2));
      const box=world.createRigidBody(R.RigidBodyDesc.dynamic().setTranslation(0,.5,1).setCcdEnabled(true));
      box.setLinvel(v(0,0,-14),true);
      world.createCollider(R.ColliderDesc.cuboid(.24,.35,.22)
        .setActiveEvents(R.ActiveEvents.COLLISION_EVENTS),box);
      const query=new R.Ray(v(1.3,1.62,0),v(0,0,-1));
      return {
        events,eventQueue,
        tick(frame:number) {
          // Fixed barrier opens first. The kinematic barrier follows,
          // leaving a clear ray. Both close and block again on reset.
          const lift=(at:number)=>Math.max(0,Math.min(1,(frame-at)/20,(100-frame)/20))*3.9;
          fixed.setTranslation(v(0,1.4+lift(25),-2));
          actor.setNextKinematicTranslation(v(0,1.4+lift(53),-5));
          world.step(eventQueue);
          eventQueue.drainCollisionEvents((a,b,started)=>events.push(frame,a,b,+started));
          const hit=world.castRay(query,8,true);
          return [hit?.collider===fixed?'fixed':hit?.collider===moving?'kinematic':'clear',
            hit?.timeOfImpact,box.translation().z,world.colliders.len()];
        },
      };
    }
    const plain=new R.World(gravity),fast=createRigidWorld(R,gravity);
    const a=setup(plain),b=setup(fast);
    const seen=new Set();
    try {
      for (let frame=0;frame<120;frame++) {
        const before=a.tick(frame),after=b.tick(frame);
        seen.add(after[0]);
        expect(after).toEqual(before);
        expect(after[3]).toBe(4);
        expect(byteEqual(plain.takeSnapshot(),fast.takeSnapshot()),'gate tick '+frame).toBe(true);
      }
      expect([...seen]).toEqual(['fixed','kinematic','clear']);
      expect(a.events.length).toBeGreaterThan(0);
      expect(b.events).toEqual(a.events);
    } finally {
      a.eventQueue.free();b.eventQueue.free();
      plain.free();fast.free();
    }
  });
  it('skips only the redundant walk, not explicit calls or a changed Rapier release',()=>{
    let calls=0;
    class CountingWorld extends R.World {
      override mapNewSoftBodies() {calls++;super.mapNewSoftBodies();}
    }
    const lib={...R,World:CountingWorld};
    const fast=createRigidWorld(lib,gravity);
    const fallback=createRigidWorld({...lib,version:()=>'unreviewed'},gravity);
    try {
      fast.step();
      expect(calls).toBe(0);
      fast.mapNewSoftBodies();
      expect(calls).toBe(1);
      fallback.step();
      expect(calls).toBe(2);
    } finally {fast.free();fallback.free();}
  });
  it('reconciles if topology exists on either side of the step',()=>{
    let calls=0;
    class CountingWorld extends R.World {
      override mapNewSoftBodies() {calls++;}
    }
    const fast=createRigidWorld({...R,World:CountingWorld},gravity);
    try {
      // Simulate the last proxy disappearing and the first proxy appearing,
      // without mutating native topology during a rigid-only solver event.
      const len=fast.softBodies.len;
      const states=[1,0,1,0,0];
      fast.softBodies.len=()=>states.shift()??0;
      fast.step();
      expect(calls).toBe(1);
      fast.step();
      expect(calls).toBe(2);
      fast.step();
      expect(calls).toBe(2);
      fast.softBodies.len=len;
    } finally {fast.free();}
  });
});
