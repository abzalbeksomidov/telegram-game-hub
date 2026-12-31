import RAPIER from '@dimforge/rapier3d-compat';

let initialized = false;

export interface RapierBallWorld {
  world: RAPIER.World;
  ballBody: RAPIER.RigidBody;
  step(dt: number): void;
  launch(vx: number, vy: number, vz: number, spinY?: number): void;
  dispose(): void;
}

/**
 * Lazy-initialized Rapier3D fixed-timestep world with CCD enabled for sports games
 * (Penalty, Table Tennis, Mini Golf, Bowling, Basketball, Darts).
 */
export async function createRapierBallWorld(radius = 0.28): Promise<RapierBallWorld> {
  if (!initialized) {
    await RAPIER.init();
    initialized = true;
  }
  const world = new RAPIER.World({ x: 0, y: -9.81, z: 0 });
  const groundBody = world.createRigidBody(RAPIER.RigidBodyDesc.fixed());
  world.createCollider(RAPIER.ColliderDesc.cuboid(12, 0.1, 16).setTranslation(0, -0.1, 0), groundBody);

  const ballDesc = RAPIER.RigidBodyDesc.dynamic()
    .setTranslation(0, radius + 0.05, 3.6)
    .setLinearDamping(0.25)
    .setAngularDamping(0.35)
    .setCcdEnabled(true);
  const ballBody = world.createRigidBody(ballDesc);
  world.createCollider(RAPIER.ColliderDesc.ball(radius).setRestitution(0.68).setFriction(0.45), ballBody);

  let spinFactor = 0;
  return {
    world,
    ballBody,
    step(dt: number) {
      // Apply Magnus lateral curve force perpendicular to forward velocity
      const v = ballBody.linvel();
      if (Math.abs(spinFactor) > 0.01) {
        ballBody.addForce({ x: spinFactor * (-v.z) * 0.22, y: 0, z: 0 }, true);
      }
      world.timestep = Math.min(dt, 1 / 30);
      world.step();
    },
    launch(vx: number, vy: number, vz: number, spinY = 0) {
      spinFactor = spinY;
      ballBody.setTranslation({ x: 0, y: radius + 0.05, z: 3.6 }, true);
      ballBody.setLinvel({ x: vx, y: vy, z: vz }, true);
      ballBody.setAngvel({ x: 0, y: spinY * 8, z: 0 }, true);
    },
    dispose() {
      world.free();
    },
  };
}
