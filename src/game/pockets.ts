import { POCKET_HOLE_RADIUS, POCKETS } from './constants';
import type { Vec2 } from './types';

const HOLE_RADIUS_SQUARED = POCKET_HOLE_RADIUS * POCKET_HOLE_RADIUS;

/** The centre of the pocket hole a piece centred at (x, z) is over, or null when it's over none. */
export function pocketUnder(x: number, z: number): Vec2 | null {
  for (const [px, pz] of POCKETS) {
    if ((x - px) ** 2 + (z - pz) ** 2 < HOLE_RADIUS_SQUARED) return { x: px, z: pz };
  }
  return null;
}

/** True when a piece centred at (x, z) is over a pocket hole. */
export const isOverPocket = (x: number, z: number): boolean => pocketUnder(x, z) !== null;
