import { describe, expect, it } from 'vitest';
import { periodicNoise, tilingFbm } from './noise';

describe('periodicNoise', () => {
  it('stays between 0 and 1', () => {
    for (let i = 0; i < 500; i++) {
      const value = periodicNoise(i * 0.37, i * 0.91, 8, 8, 3);
      expect(value).toBeGreaterThanOrEqual(0);
      expect(value).toBeLessThan(1);
    }
  });

  it('repeats after its period on both axes', () => {
    expect(periodicNoise(0.3, 0.7, 4, 6)).toBeCloseTo(periodicNoise(4.3, 6.7, 4, 6));
    expect(periodicNoise(-1.2, 2.5, 4, 6)).toBeCloseTo(periodicNoise(2.8, 2.5, 4, 6));
  });

  it('changes smoothly', () => {
    expect(Math.abs(periodicNoise(1.5, 1.5, 8, 8) - periodicNoise(1.501, 1.5, 8, 8))).toBeLessThan(
      0.01,
    );
  });

  it('gives different patterns for different seeds', () => {
    expect(periodicNoise(1.5, 2.5, 8, 8, 1)).not.toBeCloseTo(periodicNoise(1.5, 2.5, 8, 8, 2));
  });
});

describe('tilingFbm', () => {
  it('matches across the edges of the unit square, so textures tile without a seam', () => {
    for (const t of [0.1, 0.45, 0.8]) {
      expect(tilingFbm(0, t, [3, 5], 3)).toBeCloseTo(tilingFbm(1, t, [3, 5], 3));
      expect(tilingFbm(t, 0, [3, 5], 3)).toBeCloseTo(tilingFbm(t, 1, [3, 5], 3));
    }
  });

  it('stays between 0 and 1', () => {
    for (let i = 0; i < 200; i++) {
      const value = tilingFbm((i * 0.013) % 1, (i * 0.029) % 1, [4, 4], 4);
      expect(value).toBeGreaterThanOrEqual(0);
      expect(value).toBeLessThan(1);
    }
  });
});
