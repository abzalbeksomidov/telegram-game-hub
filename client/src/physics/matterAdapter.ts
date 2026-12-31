import Matter from 'matter-js';

export interface MatterTableWorld {
  engine: Matter.Engine;
  puck: Matter.Body;
  step(dtMs: number): void;
  dispose(): void;
}

/**
 * Matter.js 2D fixed-timestep physics adapter for client-side prediction & interpolation
 * on Air Hockey and Billiards (synchronized with authoritative Colyseus server state).
 */
export function createMatterTableWorld(w = 100, h = 180): MatterTableWorld {
  const engine = Matter.Engine.create({ gravity: { x: 0, y: 0, scale: 0 } });
  const walls = [
    Matter.Bodies.rectangle(w / 2, -5, w, 10, { isStatic: true, restitution: 0.92 }),
    Matter.Bodies.rectangle(w / 2, h + 5, w, 10, { isStatic: true, restitution: 0.92 }),
    Matter.Bodies.rectangle(-5, h / 2, 10, h, { isStatic: true, restitution: 0.92 }),
    Matter.Bodies.rectangle(w + 5, h / 2, 10, h, { isStatic: true, restitution: 0.92 }),
  ];
  const puck = Matter.Bodies.circle(w / 2, h / 2, 4.5, {
    restitution: 0.94,
    frictionAir: 0.008,
    friction: 0,
  });
  Matter.World.add(engine.world, [...walls, puck]);

  return {
    engine,
    puck,
    step(dtMs: number) {
      Matter.Engine.update(engine, Math.min(dtMs, 33.3));
    },
    dispose() {
      Matter.World.clear(engine.world, false);
      Matter.Engine.clear(engine);
    },
  };
}
