import { describe, expect, it } from 'vitest';
import { BASELINE_Z, COIN_RADIUS, STRIKER_MAX_X, STRIKER_RADIUS, WALL } from './constants';
import { findFreeSpot, findStrikerSpot, type Disc } from './placement';

const centre = { x: 0, z: 0 };
const overlaps = (spot: { x: number; z: number }, radius: number, others: readonly Disc[]) =>
  others.some((o) => Math.hypot(spot.x - o.x, spot.z - o.z) < radius + o.radius);

describe('findFreeSpot', () => {
  it('uses the preferred spot when it is free', () => {
    expect(findFreeSpot(centre, COIN_RADIUS, [])).toEqual(centre);
  });

  it('moves off a piece sitting on the preferred spot', () => {
    const occupied: Disc[] = [{ x: 0, z: 0, radius: COIN_RADIUS }];
    const spot = findFreeSpot(centre, COIN_RADIUS, occupied);
    expect(overlaps(spot, COIN_RADIUS, occupied)).toBe(false);
    expect(Math.hypot(spot.x, spot.z)).toBeLessThan(COIN_RADIUS * 3);
  });

  it('finds a gap in a crowded centre', () => {
    // A tight ring of coins around the centre, with one on the centre itself.
    const occupied: Disc[] = [{ x: 0, z: 0, radius: COIN_RADIUS }];
    for (let i = 0; i < 6; i++) {
      const angle = (i / 6) * Math.PI * 2;
      occupied.push({ x: Math.cos(angle) * 0.31, z: Math.sin(angle) * 0.31, radius: COIN_RADIUS });
    }
    const spot = findFreeSpot(centre, COIN_RADIUS, occupied);
    expect(overlaps(spot, COIN_RADIUS, occupied)).toBe(false);
  });

  it('never places a piece through a cushion', () => {
    const nearWall = { x: WALL, z: WALL };
    const spot = findFreeSpot(nearWall, COIN_RADIUS, []);
    expect(Math.abs(spot.x)).toBeLessThanOrEqual(WALL - COIN_RADIUS);
    expect(Math.abs(spot.z)).toBeLessThanOrEqual(WALL - COIN_RADIUS);
  });

  it('gives the same answer for the same board', () => {
    const occupied: Disc[] = [{ x: 0, z: 0, radius: COIN_RADIUS }];
    expect(findFreeSpot(centre, COIN_RADIUS, occupied)).toEqual(
      findFreeSpot(centre, COIN_RADIUS, occupied),
    );
  });
});

describe('findStrikerSpot', () => {
  const coinAt = (x: number): Disc => ({ x, z: BASELINE_Z, radius: COIN_RADIUS });

  it('keeps the requested spot when it is clear', () => {
    expect(findStrikerSpot(0.5, BASELINE_Z, [])).toBe(0.5);
  });

  it('keeps the striker inside the baseline', () => {
    expect(findStrikerSpot(5, BASELINE_Z, [])).toBe(STRIKER_MAX_X);
    expect(findStrikerSpot(-5, BASELINE_Z, [])).toBe(-STRIKER_MAX_X);
  });

  it('moves the striker to the nearest clear spot beside a coin on the baseline', () => {
    const x = findStrikerSpot(0, BASELINE_Z, [coinAt(0.05)]);
    expect(Math.abs(x - 0.05)).toBeGreaterThanOrEqual(STRIKER_RADIUS + COIN_RADIUS);
    expect(x).toBeLessThan(0);
  });

  it('keeps the requested spot if coins cover the whole baseline', () => {
    const wall = Array.from({ length: 9 }, (_, i) => coinAt(-1.2 + i * 0.3));
    expect(findStrikerSpot(0, BASELINE_Z, wall)).toBe(0);
  });
});
