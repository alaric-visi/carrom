import type { Vec2 } from '../types';
import type { Body } from './world';

/** Approaches further than this from straight at the pocket's centre can catch the jaw. */
const GLANCING_COS = Math.cos((30 * Math.PI) / 180);
/** Fraction of speed a piece keeps when it rattles off a jaw. */
const JAW_RESTITUTION = 0.5;
/** A piece this slow over a pocket topples in, whichever way it's going. */
const TOPPLE_SPEED = 0.5;

export type PocketEntry = 'drops' | 'rattles' | 'passes';

/**
 * Decides what a piece over a pocket hole does this step. Slow pieces and
 * pieces heading straight in drop. Fast ones arriving at a glancing angle hit
 * the jaw: they bounce back out, slowed, and this changes their velocity.
 * A piece already heading out, after a rattle, carries on unless it has
 * almost stopped.
 */
export function enterPocket(body: Body, pocket: Vec2, jawSpeed: number): PocketEntry {
  const dx = pocket.x - body.x;
  const dz = pocket.z - body.z;
  const distance = Math.sqrt(dx * dx + dz * dz);
  const speed = Math.sqrt(body.vx * body.vx + body.vz * body.vz);
  if (distance === 0) return 'drops';

  const nx = dx / distance;
  const nz = dz / distance;
  const inwards = body.vx * nx + body.vz * nz;
  if (inwards <= 0) return speed < TOPPLE_SPEED ? 'drops' : 'passes';
  if (speed <= jawSpeed || inwards >= speed * GLANCING_COS) return 'drops';

  // Bounce off the jaw: reverse the part of the velocity heading into the pocket.
  body.vx = (body.vx - 2 * inwards * nx) * JAW_RESTITUTION;
  body.vz = (body.vz - 2 * inwards * nz) * JAW_RESTITUTION;
  return 'rattles';
}
