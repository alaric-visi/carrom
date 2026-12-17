import { describe, expect, it } from 'vitest';
import { BASELINE_Z, PHYSICS_STEP, POCKETS, WALL } from '../constants';
import { COIN_LAYOUT, STRIKER_ID } from '../layout';
import { COIN_MASS, DEFAULT_TUNING } from '../tuning';
import { advance, step } from './step';
import {
  createWorld,
  drawPosition,
  getBody,
  strike,
  type Body,
  type PhysicsEvent,
  type World,
} from './world';

const FAR_AWAY = { x: 0, z: -2 };
const {
  maxShotSpeed: MAX_SHOT_SPEED,
  pieceRestitution: PIECE_RESTITUTION,
  cushionRestitution: CUSHION_RESTITUTION,
  strikerMass: STRIKER_MASS,
} = DEFAULT_TUNING;

/** Runs a shot to completion in frames of `frameSeconds`, returning every event. */
function playOut(world: World, frameSeconds: number): PhysicsEvent[] {
  const events: PhysicsEvent[] = [];
  for (let frame = 0; frame < 100_000 && world.moving; frame++) {
    events.push(...advance(world, frameSeconds));
  }
  return events;
}

/** Steps once, returning that step's events. */
function stepOnce(world: World): PhysicsEvent[] {
  const events: PhysicsEvent[] = [];
  step(world, events);
  return events;
}

const breakShot = () => {
  const world = createWorld(COIN_LAYOUT, { x: 0, z: BASELINE_Z });
  strike(world, { x: 0.4, z: -MAX_SHOT_SPEED });
  return world;
};

const momentum = (bodies: Body[]) => ({
  x: bodies.reduce((sum, body) => sum + body.mass * body.vx, 0),
  z: bodies.reduce((sum, body) => sum + body.mass * body.vz, 0),
});

const kineticEnergy = (bodies: Body[]) =>
  bodies.reduce((sum, body) => sum + 0.5 * body.mass * (body.vx ** 2 + body.vz ** 2), 0);

describe('a single moving piece', () => {
  it('slows to a complete stop and reports it once', () => {
    const world = createWorld([], { x: 0, z: 1 });
    strike(world, { x: 0, z: -3 });

    const events = playOut(world, 1 / 60);
    const striker = getBody(world, STRIKER_ID);

    expect(striker.vx).toBe(0);
    expect(striker.vz).toBe(0);
    expect(striker.z).toBeLessThan(1);
    expect(events.filter((event) => event.type === 'settled')).toHaveLength(1);
    expect(world.moving).toBe(false);
  });

  it('stops in exactly the same place at 30, 60, 120 and 144 frames per second', () => {
    const finalPositions = [30, 60, 120, 144].map((fps) => {
      const world = breakShot();
      playOut(world, 1 / fps);
      return world.bodies.map((body) => [body.id, body.x, body.z, body.pocketed]);
    });

    for (const positions of finalPositions.slice(1)) expect(positions).toEqual(finalPositions[0]);
  });

  it('plays out identically with uneven frame times', () => {
    const steady = breakShot();
    playOut(steady, 1 / 60);

    const jittery = breakShot();
    const frames = [0.004, 0.031, 0.016, 0.009, 0.05, 0.012];
    for (let i = 0; jittery.moving; i++) advance(jittery, frames[i % frames.length] ?? 0);

    expect(jittery.bodies).toEqual(steady.bodies);
  });
});

describe('advance', () => {
  it('does nothing while every piece is at rest', () => {
    const world = createWorld(COIN_LAYOUT, { x: 0, z: BASELINE_Z });
    const before = structuredClone(world.bodies);
    expect(advance(world, 1)).toEqual([]);
    expect(world.bodies).toEqual(before);
  });

  it('catches up at most a tenth of a second after a long pause', () => {
    const world = createWorld([], { x: 0, z: 0 });
    strike(world, { x: 1, z: 0 });
    advance(world, 5);
    expect(getBody(world, STRIKER_ID).x).toBeLessThan(0.1);
  });

  it('ignores negative frame times', () => {
    const world = createWorld([], { x: 0, z: 0 });
    strike(world, { x: 1, z: 0 });
    advance(world, -1);
    expect(getBody(world, STRIKER_ID).x).toBe(0);
  });
});

describe('cushions', () => {
  it('keep the set fraction of speed into the cushion and leave sliding speed alone', () => {
    const world = createWorld([], { x: WALL - 0.21, z: 0 });
    strike(world, { x: 4, z: 1 });

    const events = stepOnce(world);
    const striker = getBody(world, STRIKER_ID);

    expect(striker.x).toBe(WALL - striker.radius);
    expect(events).toContainEqual({ type: 'cushion', id: STRIKER_ID, speed: 4 });
    // Drag and rolling resistance apply on top, so compare before slowing down.
    const slowing = Math.hypot(striker.vx, striker.vz) / Math.hypot(4 * CUSHION_RESTITUTION, 1);
    expect(striker.vx / slowing).toBeCloseTo(-4 * CUSHION_RESTITUTION, 10);
    expect(striker.vz / slowing).toBeCloseTo(1, 10);
  });

  it('never let a piece leave the board, even at full power', () => {
    const world = createWorld([], { x: 0, z: 0 });
    strike(world, { x: MAX_SHOT_SPEED * 0.6, z: MAX_SHOT_SPEED * 0.8 });
    while (world.moving) {
      stepOnce(world);
      const striker = getBody(world, STRIKER_ID);
      if (striker.pocketed) break;
      expect(Math.abs(striker.x)).toBeLessThanOrEqual(WALL - striker.radius);
      expect(Math.abs(striker.z)).toBeLessThanOrEqual(WALL - striker.radius);
    }
  });
});

describe('collisions', () => {
  const headOn = (strikerSpeed: number) => {
    const world = createWorld([{ id: 'coin', x: 0, z: -0.36 }], { x: 0, z: 0 });
    strike(world, { x: 0, z: -strikerSpeed });
    const before = momentum(world.bodies);
    const energyBefore = kineticEnergy(world.bodies);
    // Step until the first hit, without the friction of later steps.
    let events: PhysicsEvent[] = [];
    while (!events.some((event) => event.type === 'collision')) events = stepOnce(world);
    return { world, before, energyBefore, events };
  };

  it('conserve momentum, allowing for the drag in that one step', () => {
    const { world, before } = headOn(6);
    const after = momentum(world.bodies);
    expect(after.x).toBeCloseTo(before.x, 6);
    expect(after.z / before.z).toBeGreaterThan(0.99);
    expect(after.z / before.z).toBeLessThanOrEqual(1);
  });

  it('send pieces apart at the restitution fraction of their closing speed', () => {
    const { world, events } = headOn(6);
    const striker = getBody(world, STRIKER_ID);
    const coin = getBody(world, 'coin');
    const hit = events.find((event) => event.type === 'collision');
    if (hit?.type !== 'collision') throw new Error('No collision');
    const separating = striker.vz - coin.vz;
    expect(separating / hit.speed).toBeCloseTo(PIECE_RESTITUTION, 2);
  });

  it('let the heavier striker carry on forwards after a head-on hit', () => {
    expect(STRIKER_MASS).toBeGreaterThan(COIN_MASS);
    const { world } = headOn(6);
    expect(getBody(world, STRIKER_ID).vz).toBeLessThan(0);
    expect(getBody(world, 'coin').vz).toBeLessThan(getBody(world, STRIKER_ID).vz);
  });

  it('never add energy', () => {
    const { world, energyBefore } = headOn(MAX_SHOT_SPEED);
    expect(kineticEnergy(world.bodies)).toBeLessThan(energyBefore);
  });

  it('push overlapping pieces apart without speeding them up', () => {
    const world = createWorld([{ id: 'coin', x: 0.1, z: 0 }], { x: 0, z: 0 });
    const coin = getBody(world, 'coin');
    // Moving across the line between them, so they aren't closing.
    coin.vz = 1;
    world.moving = true;
    stepOnce(world);
    const striker = getBody(world, STRIKER_ID);
    expect(Math.hypot(coin.x - striker.x, coin.z - striker.z)).toBeCloseTo(
      striker.radius + coin.radius,
      10,
    );
    expect([striker.vx, striker.vz, coin.vx]).toEqual([0, 0, 0]);
  });

  it('send the lighter coin off faster than the striker that hit it', () => {
    const { world } = headOn(6);
    const coinSpeed = -getBody(world, 'coin').vz;
    const strikerSpeed = -getBody(world, STRIKER_ID).vz;
    // Head-on, the coin leaves at (1 + e)·m/(m + 1) of the striker's speed.
    const expected = ((1 + PIECE_RESTITUTION) * STRIKER_MASS) / (STRIKER_MASS + COIN_MASS);
    expect(coinSpeed).toBeGreaterThan(strikerSpeed);
    expect(coinSpeed / 6).toBeCloseTo(expected, 1);
  });

  it('are never missed at full power', () => {
    const world = createWorld([{ id: 'coin', x: 0, z: -2 }], { x: 0, z: BASELINE_Z });
    strike(world, { x: 0, z: -MAX_SHOT_SPEED });
    const events = playOut(world, 1 / 30);
    const hitCoin = events.some(
      (event) => event.type === 'collision' && [event.a, event.b].includes('coin'),
    );
    expect(hitCoin).toBe(true);
  });
});

describe('pockets', () => {
  it('swallow a piece that reaches one, which then stays put', () => {
    const [px, pz] = POCKETS[3] ?? [0, 0];
    const world = createWorld([{ id: 'coin', x: px - 1, z: pz - 1 }], FAR_AWAY);
    const coin = getBody(world, 'coin');
    coin.vx = coin.vz = 4;
    world.moving = true;

    const events = playOut(world, 1 / 60);

    expect(events).toContainEqual({ type: 'pocketed', id: 'coin' });
    expect(coin.pocketed).toBe(true);
    const restingPlace = [coin.x, coin.z];
    world.moving = true;
    playOut(world, 1 / 60);
    expect([coin.x, coin.z]).toEqual(restingPlace);
  });

  it('swallow a fast piece heading straight in', () => {
    const [px, pz] = POCKETS[3] ?? [0, 0];
    const world = createWorld([{ id: 'coin', x: px - 1, z: pz - 1 }], FAR_AWAY);
    const coin = getBody(world, 'coin');
    coin.vx = coin.vz = 12;
    world.moving = true;
    expect(playOut(world, 1 / 60)).toContainEqual({ type: 'pocketed', id: 'coin' });
  });

  it('let a fast piece arriving off to one side rattle out off the jaw', () => {
    const [px, pz] = POCKETS[3] ?? [0, 0];
    // Heading across the mouth of the pocket, clipping its edge.
    const world = createWorld([{ id: 'coin', x: px - 1.2, z: pz - 0.25 }], FAR_AWAY);
    const coin = getBody(world, 'coin');
    coin.vx = 14;
    coin.vz = 1;
    world.moving = true;
    const events: PhysicsEvent[] = [];
    for (let i = 0; i < 2000 && !events.some((event) => event.type !== 'cushion'); i++) {
      events.push(...stepOnce(world));
    }
    expect(events.map((event) => event.type)).toContain('rattle');
    expect(coin.pocketed).toBe(false);
  });

  it('can swallow the striker', () => {
    const world = createWorld([], { x: 1.2, z: 1.2 });
    strike(world, { x: 8, z: 8 });
    expect(playOut(world, 1 / 60)).toContainEqual({ type: 'pocketed', id: STRIKER_ID });
  });
});

describe('the break shot', () => {
  it('scatters the coins the same way every time', () => {
    const world = breakShot();
    playOut(world, 1 / 60);
    const rounded = world.bodies.map(
      (body) =>
        `${body.id} ${body.x.toFixed(4)} ${body.z.toFixed(4)}${body.pocketed ? ' pocketed' : ''}`,
    );
    expect(rounded).toMatchSnapshot();
  });
});

describe('drawPosition', () => {
  it('blends between the last two stepped positions', () => {
    const world = createWorld([], { x: 0, z: 0 });
    strike(world, { x: 2.4, z: 0 });
    advance(world, PHYSICS_STEP * 1.5);
    const striker = getBody(world, STRIKER_ID);
    expect(drawPosition(striker, 0).x).toBe(striker.prevX);
    expect(drawPosition(striker, 1).x).toBe(striker.x);
    expect(drawPosition(striker, world.accumulator / PHYSICS_STEP).x).toBeCloseTo(
      (striker.prevX + striker.x) / 2,
      10,
    );
  });

  it('holds still once the shot has settled', () => {
    const world = createWorld([], { x: 0, z: 0 });
    strike(world, { x: 1, z: 0 });
    playOut(world, 1 / 60);
    const striker = getBody(world, STRIKER_ID);
    expect(drawPosition(striker, 0.5)).toEqual({ x: striker.x, z: striker.z });
  });
});
