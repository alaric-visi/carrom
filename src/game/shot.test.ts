import { describe, expect, it } from 'vitest';
import { MAX_PULL, MIN_PULL } from './constants';
import { isShot, shotPower, shotVelocity } from './shot';

describe('shots from a pull', () => {
  it('go the way the striker is pulled, at the pulled share of top speed', () => {
    expect(shotVelocity({ x: 0, z: -MAX_PULL / 2 }, 18)).toEqual({ x: 0, z: -9 });
    const angled = shotVelocity({ x: 0.3, z: 0.4 }, 12);
    expect(Math.hypot(angled.x, angled.z)).toBeCloseTo((0.5 / MAX_PULL) * 12);
    expect(angled.x / angled.z).toBeCloseTo(0.75);
  });

  it('top out at full power', () => {
    expect(shotPower({ x: 0, z: 5 })).toBe(1);
  });

  it("don't count a tiny pull, and give no speed for none", () => {
    expect(isShot({ x: 0, z: MIN_PULL * 0.9 })).toBe(false);
    expect(isShot({ x: 0, z: MIN_PULL })).toBe(true);
    expect(shotVelocity({ x: 0, z: 0 }, 18)).toEqual({ x: 0, z: 0 });
  });
});
