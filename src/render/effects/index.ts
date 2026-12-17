import { STRIKER_RADIUS } from '../../game/constants';
import { STRIKER_ID } from '../../game/layout';
import { getBody, type PhysicsEvent, type World } from '../../game/physics/world';
import { createDrops } from './drops';
import { createShake } from './shake';
import { createSparks } from './sparks';

/** The effects shown on the board. Each is a small clock-driven model the scene reads every frame. */
export const drops = createDrops();
export const sparks = createSparks();
export const shake = createShake();

export interface EffectOptions {
  /** Sparks and the striker trail, which lower quality tiers leave out. */
  readonly particles: boolean;
  /** The player asked for less motion: no falling, shaking or sparks. */
  readonly reducedMotion: boolean;
}

/** Collisions slower than this, in units a second, make no sparks; this fast makes the most. */
const SPARK_FROM = 3;
const SPARK_FULL = 12;
/** Collisions faster than this shake the camera. */
const SHAKE_FROM = 9;
/** The striker leaves a trail when faster than this. */
const TRAIL_FROM = 4;

/** Starts the effects for one frame's physics events. `time` is the scene clock, in seconds. */
export function playEffects(
  events: readonly PhysicsEvent[],
  world: World,
  time: number,
  { particles, reducedMotion }: EffectOptions,
): void {
  if (reducedMotion) return;
  for (const event of events) {
    if (event.type === 'pocketed') {
      const body = getBody(world, event.id);
      drops.start(event.id, { x: body.x, z: body.z }, time);
    } else if (event.type === 'collision') {
      if (particles && event.speed > SPARK_FROM) {
        const a = getBody(world, event.a);
        const b = getBody(world, event.b);
        const strength = Math.min((event.speed - SPARK_FROM) / (SPARK_FULL - SPARK_FROM), 1);
        // Where they touch: between the centres, in proportion to their sizes.
        const share = a.radius / (a.radius + b.radius);
        sparks.burst(a.x + (b.x - a.x) * share, a.z + (b.z - a.z) * share, strength, time);
      }
      if (event.speed > SHAKE_FROM) shake.kick((event.speed - SHAKE_FROM) / 10, time);
    }
  }
  if (particles) {
    const striker = getBody(world, STRIKER_ID);
    if (!striker.pocketed && Math.hypot(striker.vx, striker.vz) > TRAIL_FROM) {
      sparks.trail(striker.x, striker.z, STRIKER_RADIUS, time);
    }
  }
}

/** Whether any effect still needs frames drawn. */
export const effectsActive = (time: number): boolean =>
  drops.active(time) || sparks.live(time).length > 0 || shake.active(time);

/** Stops every effect, for a new game. */
export function clearEffects(): void {
  drops.clear();
  sparks.clear();
  shake.clear();
}
