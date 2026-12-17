import { describe, expect, it } from 'vitest';
import { BASELINE_Z, COIN_RADIUS, STRIKER_RADIUS, WALL } from '../constants';
import { COIN_LAYOUT, STRIKER_ID } from '../layout';
import { playOut } from './playOut';
import { predictShot } from './predict';
import { step } from './step';
import { cloneWorld, createWorld, getBody, strike, type PhysicsEvent } from './world';

const coinAhead = () => createWorld([{ id: 'coin', x: 0, z: 0 }], { x: 0, z: BASELINE_Z });

describe('predictShot', () => {
  it('follows the striker off a cushion when nothing is in the way', () => {
    const world = createWorld([], { x: 0, z: BASELINE_Z });
    const { path, contact } = predictShot(world, { x: 0, z: -14 });
    expect(contact).toBeNull();
    const furthest = Math.min(...path.map((point) => point.z));
    expect(furthest).toBeCloseTo(-(WALL - STRIKER_RADIUS), 5);
    // It came back down the board after the bounce.
    expect(path.at(-1)?.z).toBeGreaterThan(furthest);
  });

  it('stops at the first coin, with the striker just touching it', () => {
    const { contact } = predictShot(coinAhead(), { x: 0, z: -8 });
    if (!contact) throw new Error('Expected a contact');
    const gap = Math.hypot(contact.striker.x - contact.coin.x, contact.striker.z - contact.coin.z);
    expect(gap).toBeCloseTo(STRIKER_RADIUS + COIN_RADIUS, 2);
  });

  it('sends the coin along the line between the two centres', () => {
    const world = coinAhead();
    getBody(world, STRIKER_ID).x = 0.15;
    const { contact } = predictShot(world, { x: 0, z: -8 });
    if (!contact) throw new Error('Expected a contact');
    const lineX = contact.coin.x - contact.striker.x;
    const lineZ = contact.coin.z - contact.striker.z;
    const length = Math.hypot(lineX, lineZ);
    expect(contact.direction.x).toBeCloseTo(lineX / length, 2);
    expect(contact.direction.z).toBeCloseTo(lineZ / length, 2);
  });

  it('agrees exactly with where the real shot first makes contact', () => {
    const world = createWorld(COIN_LAYOUT, { x: 0.4, z: BASELINE_Z });
    const velocity = { x: -1.2, z: -11 };
    const { contact } = predictShot(world, velocity);

    const real = cloneWorld(world);
    strike(real, velocity);
    const events: PhysicsEvent[] = [];
    while (!events.some((event) => event.type === 'collision')) step(real, events);
    const striker = getBody(real, STRIKER_ID);
    expect(contact?.striker).toEqual({ x: striker.x, z: striker.z });
  });

  it('notices a shot that sends the striker into a pocket', () => {
    const world = createWorld([], { x: 1.2, z: 1.2 });
    expect(predictShot(world, { x: 8, z: 8 }).strikerPocketed).toBe(true);
  });

  it('leaves the real board untouched', () => {
    const world = coinAhead();
    const before = JSON.stringify(world);
    predictShot(world, { x: 0, z: -8 });
    expect(JSON.stringify(world)).toBe(before);
  });
});

describe('playOut', () => {
  it('runs a shot to the end and lists what dropped', () => {
    const world = createWorld([], { x: 1.2, z: 1.2 });
    strike(world, { x: 8, z: 8 });
    expect(playOut(world)).toEqual([STRIKER_ID]);
    expect(world.moving).toBe(false);
  });

  it('gives the same result as playing the shot frame by frame', () => {
    const fast = createWorld(COIN_LAYOUT, { x: 0, z: BASELINE_Z });
    strike(fast, { x: 0.4, z: -18 });
    const slow = cloneWorld(fast);
    const pocketed = playOut(fast);
    const events: PhysicsEvent[] = [];
    while (slow.moving) step(slow, events);
    expect(pocketed).toEqual(
      events.flatMap((event) => (event.type === 'pocketed' ? [event.id] : [])),
    );
    expect(fast.bodies).toEqual(slow.bodies);
  });

  it('gives up on a shot that never settles', () => {
    const world = createWorld([], { x: 0, z: 0 });
    world.tuning = { ...world.tuning, linearDrag: 0, rollingResistance: 0, cushionRestitution: 1 };
    strike(world, { x: 3, z: 2 });
    playOut(world);
    expect(world.moving).toBe(false);
    expect(getBody(world, STRIKER_ID).vx).toBe(0);
  });
});
