import { Color, type BufferGeometry } from 'three';
import { shotPower } from '../game/shot';
import type { Vec2 } from '../game/types';

/** The part of the ring not yet filled. */
const TRACK = new Color('#3a2f26');

/** Green for a gentle shot through to red for a full-power one. */
export const powerColour = (power: number): string =>
  power < 0.3 ? '#22c55e' : power < 0.6 ? '#eab308' : power < 0.85 ? '#f97316' : '#ef4444';

/**
 * Whether the ring is filled at `angle` (radians, in the board's x/z plane)
 * for this pull: the fill grows out both ways from the direction of the
 * shot, and closes all the way round at full power. Its length, not just its
 * colour, shows the power.
 */
export function filledAt(angle: number, pull: Vec2): boolean {
  const facing = Math.atan2(pull.z, pull.x);
  const off = Math.abs(Math.atan2(Math.sin(angle - facing), Math.cos(angle - facing)));
  return off <= shotPower(pull) * Math.PI + 1e-9;
}

/** Colours a flat ring's vertices (in the board's x/z plane, centred on its origin) for this pull. */
export function paintRing(ring: BufferGeometry, pull: Vec2): void {
  const fill = new Color(powerColour(shotPower(pull)));
  const positions = ring.getAttribute('position');
  const colours = ring.getAttribute('color');
  for (let i = 0; i < positions.count; i++) {
    const colour = filledAt(Math.atan2(positions.getZ(i), positions.getX(i)), pull) ? fill : TRACK;
    colours.setXYZ(i, colour.r, colour.g, colour.b);
  }
  colours.needsUpdate = true;
}
