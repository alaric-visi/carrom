import { PHYSICS_STEP } from '../constants';
import { step } from './step';
import type { PhysicsEvent, World } from './world';

/** A safety net: real shots settle in a few seconds of simulated time. */
const MAX_STEPS = Math.ceil(30 / PHYSICS_STEP);

/**
 * Plays the current shot to the end at once, without drawing it. Returns the
 * ids of the pieces pocketed, in order, and how long the shot takes to play
 * out on screen, in seconds. Changes `world`.
 */
export function playOutTimed(world: World): { pocketed: string[]; seconds: number } {
  const pocketed: string[] = [];
  const events: PhysicsEvent[] = [];
  let steps = 0;
  for (; steps < MAX_STEPS && world.moving; steps++) {
    events.length = 0;
    step(world, events);
    for (const event of events) if (event.type === 'pocketed') pocketed.push(event.id);
  }
  if (world.moving) {
    for (const body of world.bodies) body.vx = body.vz = 0;
    world.moving = false;
  }
  return { pocketed, seconds: steps * PHYSICS_STEP };
}

/** Plays the current shot to the end at once and returns the ids of the pieces pocketed, in order. */
export const playOut = (world: World): string[] => playOutTimed(world).pocketed;
