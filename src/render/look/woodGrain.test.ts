import { describe, expect, it } from 'vitest';
import type { Wood } from '../themes';
import { grainAt, grainField, paintWood, rgbOf } from './woodGrain';

const OPTIONS = { rings: 6, seed: 4 };
const WOOD: Wood = { base: '#c08040', grain: '#402010', figure: 1 };

describe('grainAt', () => {
  it('stays between 0 and 1', () => {
    for (let i = 0; i < 300; i++) {
      const value = grainAt((i * 0.017) % 1, (i * 0.031) % 1, OPTIONS);
      expect(value).toBeGreaterThanOrEqual(0);
      expect(value).toBeLessThanOrEqual(1);
    }
  });

  it('tiles without a seam in both directions', () => {
    for (const t of [0.2, 0.5, 0.9]) {
      expect(grainAt(0, t, OPTIONS)).toBeCloseTo(grainAt(1, t, OPTIONS));
      expect(grainAt(t, 0, OPTIONS)).toBeCloseTo(grainAt(t, 1, OPTIONS));
    }
  });

  it('runs along u: it changes far more across the grain than along it', () => {
    let along = 0;
    let across = 0;
    for (let i = 0; i < 200; i++) {
      const u = (i * 0.0137) % 1;
      const v = (i * 0.0291) % 1;
      along += Math.abs(grainAt(u + 0.01, v, OPTIONS) - grainAt(u, v, OPTIONS));
      across += Math.abs(grainAt(u, v + 0.01, OPTIONS) - grainAt(u, v, OPTIONS));
    }
    expect(across).toBeGreaterThan(along * 2);
  });
});

describe('paintWood', () => {
  const field = grainField(16, 8, OPTIONS);

  it('makes four bytes a pixel', () => {
    expect(paintWood(field, WOOD)).toHaveLength(16 * 8 * 4);
  });

  it('shows the plain base colour where the wood has no figure', () => {
    const pixels = paintWood(field, { ...WOOD, figure: 0 });
    expect([...pixels.slice(0, 4)]).toEqual([...rgbOf(WOOD.base), 255]);
  });

  it('darkens where shade is baked in, and fades where asked', () => {
    const plain = paintWood(field, WOOD);
    const shaded = paintWood(field, WOOD, { occlusion: () => 0.5, alpha: () => 0.5 });
    expect(shaded[0]).toBeCloseTo((plain[0] ?? 0) / 2, -0.5);
    expect(shaded[3]).toBe(128);
  });
});
