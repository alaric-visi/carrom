import { describe, expect, it } from 'vitest';
import { JUDGING_WINDOW, TIERS, judgeTier, startingTier, tierFromSearch } from './quality';

const frames = (fps: number, seconds = JUDGING_WINDOW) =>
  Array.from({ length: Math.ceil(seconds * fps) + 1 }, () => 1 / fps);

describe('quality tiers', () => {
  it('start medium on devices with few cores, high otherwise', () => {
    expect(startingTier(4)).toBe('medium');
    expect(startingTier(8)).toBe('high');
    expect(startingTier(undefined)).toBe('high');
  });

  it('wait until there is enough to judge on', () => {
    expect(judgeTier('high', frames(20, JUDGING_WINDOW / 2))).toBeNull();
  });

  it('step down one tier at a time when frames are slow, and stay put when fast', () => {
    expect(judgeTier('high', frames(30))).toBe('medium');
    expect(judgeTier('medium', frames(30))).toBe('low');
    expect(judgeTier('low', frames(10))).toBe('low');
    expect(judgeTier('high', frames(60))).toBe('high');
  });

  it('let one long pause, such as a tab switch, count only briefly', () => {
    expect(judgeTier('high', [5, ...frames(60)])).toBe('high');
  });

  it('step down on a device whose every frame is very slow', () => {
    expect(
      judgeTier(
        'high',
        Array.from({ length: 6 }, () => 0.5),
      ),
    ).toBe('medium');
  });
});

describe('tierFromSearch', () => {
  it('reads a tier from the URL', () => {
    expect(tierFromSearch('?quality=low')).toBe('low');
    expect(tierFromSearch('?x=1&quality=high')).toBe('high');
  });

  it('ignores anything else', () => {
    expect(tierFromSearch('')).toBeNull();
    expect(tierFromSearch('?quality=ultra')).toBeNull();
    expect(tierFromSearch('?quality=<script>')).toBeNull();
  });
});

describe('TIERS', () => {
  it('only drops features going down a tier', () => {
    const pairs = [
      [TIERS.high, TIERS.medium],
      [TIERS.medium, TIERS.low],
    ] as const;
    for (const [better, worse] of pairs) {
      expect(worse.shadowMap).toBeLessThanOrEqual(better.shadowMap);
      expect(worse.textureSize).toBeLessThanOrEqual(better.textureSize);
      if (worse.reflections) expect(better.reflections).toBe(true);
      if (worse.lacquer) expect(better.lacquer).toBe(true);
      if (worse.particles) expect(better.particles).toBe(true);
    }
  });
});
