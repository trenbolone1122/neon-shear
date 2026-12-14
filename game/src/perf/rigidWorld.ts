import type R from '@dimforge/rapier3d-compat';

/**
 * The 0.21.0 binding calls World.mapNewSoftBodies() after every pipeline
 * step. That walks *all* rigid handles to wrap proxies created by tearing,
 * walks them again to unmap destroyed proxies, and allocates a temporary
 * array of all collider wrappers. Even a stationary map with zero soft
 * bodies pays that cost at the full 120 Hz.
 *
 * Only skip that reconciliation inside a rigid-only native step. The native
 * step itself, including time integration, gravity, CCD, collision events,
 * joints, body sleeping, query acceleration and the hooks passed to it, is
 * unchanged. Normal create/remove APIs maintain their own JS maps. The
 * district's fractured parts are pooled rigid bodies, not soft-body tears.
 *
 * Deliberately do not patch World.prototype or replace the physics pipeline.
 * Explicit reconciliation outside a step still works. If a future object is
 * soft, handle both creation and the last proxy disappearing during a step.
 * A binding change opts out until verified against the new implementation.
 */
export function createRigidWorld(lib:typeof R,gravity:R.Vector):R.World {
  if (lib.version()!=='0.21.0') return new lib.World(gravity);
  class DistrictWorld extends lib.World {
    private rigidPass=false;

    override step(queue?:R.EventQueue,hooks?:R.PhysicsHooks):void {
      this.rigidPass=this.softBodies.len()===0;
      try {
        super.step(queue,hooks);
      } finally {
        this.rigidPass=false;
      }
    }

    override mapNewSoftBodies():void {
      if (!this.rigidPass||this.softBodies.len()!==0) super.mapNewSoftBodies();
    }
  }
  return new DistrictWorld(gravity);
}
