import { STRIKER_MAX_X, STRIKER_RADIUS, WALL } from './constants';
import type { Vec2 } from './types';

export interface Disc {
  readonly x: number;
  readonly z: number;
  readonly radius: number;
}

const GAP = 0.01;
const ANGLE_STEPS = 12;
const MAX_RINGS = 40;
const BASELINE_STEP = 0.01;

const overlapsAny = (x: number, z: number, radius: number, occupied: readonly Disc[]) =>
  occupied.some((other) => {
    const reach = radius + other.radius + GAP;
    return (x - other.x) ** 2 + (z - other.z) ** 2 < reach * reach;
  });

const fitsAt = (x: number, z: number, radius: number, occupied: readonly Disc[]) =>
  Math.abs(x) <= WALL - radius &&
  Math.abs(z) <= WALL - radius &&
  !overlapsAny(x, z, radius, occupied);

/**
 * Finds the nearest spot to `preferred` where a disc of `radius` overlaps nothing,
 * searching outwards in rings. Used to put returned pieces back near the centre
 * without landing on top of other pieces. Deterministic for the same inputs.
 */
export function findFreeSpot(preferred: Vec2, radius: number, occupied: readonly Disc[]): Vec2 {
  if (fitsAt(preferred.x, preferred.z, radius, occupied)) return { ...preferred };

  for (let ring = 1; ring <= MAX_RINGS; ring++) {
    const distance = ring * radius * 0.5;
    const steps = ANGLE_STEPS * ring;
    for (let step = 0; step < steps; step++) {
      const angle = (step / steps) * Math.PI * 2;
      const x = preferred.x + Math.cos(angle) * distance;
      const z = preferred.z + Math.sin(angle) * distance;
      if (fitsAt(x, z, radius, occupied)) return { x, z };
    }
  }
  // The board can't be this full in a real game; fall back to the preferred spot.
  return { ...preferred };
}

/** True when the striker at (x, z) on its baseline touches no coin. */
export const isStrikerClear = (x: number, z: number, coins: readonly Disc[]): boolean =>
  !overlapsAny(x, z, STRIKER_RADIUS, coins);

/**
 * The nearest x to `preferredX` on the baseline at `z` where the striker
 * touches no coin, searching outwards in both directions.
 */
export function findStrikerSpot(preferredX: number, z: number, coins: readonly Disc[]): number {
  const start = Math.max(-STRIKER_MAX_X, Math.min(STRIKER_MAX_X, preferredX));
  const maxSteps = Math.ceil((2 * STRIKER_MAX_X) / BASELINE_STEP);
  for (let step = 0; step <= maxSteps; step++) {
    for (const x of [start + step * BASELINE_STEP, start - step * BASELINE_STEP]) {
      if (Math.abs(x) <= STRIKER_MAX_X && isStrikerClear(x, z, coins)) return x;
    }
  }
  // Coins cover the whole baseline; keep the requested spot.
  return start;
}
