import { PHYSICS_STEP } from '../constants';
import { STRIKER_ID } from '../layout';
import type { Vec2 } from '../types';
import { step } from './step';
import { cloneWorld, getBody, strike, type Body, type PhysicsEvent, type World } from './world';

/** How far ahead to look. Long enough for a full-power shot to cross the board twice. */
const MAX_STEPS = Math.ceil(4 / PHYSICS_STEP);
/** Record the striker's position this often, in steps, between bounces. */
const SAMPLE_EVERY = 6;

export interface Prediction {
  /** The striker's path, from where it starts until it first hits a coin, drops or stops. */
  readonly path: readonly Vec2[];
  /** Where the striker first touches a coin, and the way that coin is sent off. */
  readonly contact: {
    readonly striker: Vec2;
    readonly coin: Vec2;
    readonly direction: Vec2;
  } | null;
  readonly strikerPocketed: boolean;
}

const at = (body: Body): Vec2 => ({ x: body.x, z: body.z });

/**
 * Where a shot would take the striker, worked out with the real physics on a
 * copy of the world, so the guide always agrees with what then happens.
 */
export function predictShot(world: World, velocity: Vec2): Prediction {
  const trial = cloneWorld(world);
  strike(trial, velocity);
  const striker = getBody(trial, STRIKER_ID);
  const path: Vec2[] = [at(striker)];
  const events: PhysicsEvent[] = [];

  for (let i = 1; i <= MAX_STEPS && trial.moving; i++) {
    events.length = 0;
    step(trial, events);
    for (const event of events) {
      if (event.type === 'collision' && (event.a === STRIKER_ID || event.b === STRIKER_ID)) {
        const coin = getBody(trial, event.a === STRIKER_ID ? event.b : event.a);
        const speed = Math.hypot(coin.vx, coin.vz) || 1;
        path.push(at(striker));
        return {
          path,
          contact: {
            striker: at(striker),
            coin: at(coin),
            direction: { x: coin.vx / speed, z: coin.vz / speed },
          },
          strikerPocketed: false,
        };
      }
      if (event.type === 'pocketed' && event.id === STRIKER_ID) {
        path.push(at(striker));
        return { path, contact: null, strikerPocketed: true };
      }
      if ((event.type === 'cushion' || event.type === 'rattle') && event.id === STRIKER_ID) {
        path.push(at(striker));
      }
    }
    if (i % SAMPLE_EVERY === 0) path.push(at(striker));
  }
  path.push(at(striker));
  return { path, contact: null, strikerPocketed: false };
}
