import { MAX_PULL, MIN_PULL } from './constants';
import type { Vec2 } from './types';

/** How far the striker is drawn back. */
export const pullLength = ({ x, z }: Vec2): number => Math.sqrt(x * x + z * z);

/** Shot power from 0 to 1 for a pull. Pulls shorter than MIN_PULL don't count as shots. */
export const shotPower = (pull: Vec2): number => Math.min(pullLength(pull), MAX_PULL) / MAX_PULL;

export const isShot = (pull: Vec2): boolean => pullLength(pull) >= MIN_PULL;

/** The striker's starting velocity for a pull: the pull's direction, at the pull's share of top speed. */
export function shotVelocity(pull: Vec2, maxShotSpeed: number): Vec2 {
  const length = pullLength(pull);
  if (length === 0) return { x: 0, z: 0 };
  const speed = shotPower(pull) * maxShotSpeed;
  return { x: (pull.x / length) * speed, z: (pull.z / length) * speed };
}
