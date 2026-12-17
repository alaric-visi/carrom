import { describe, expect, it } from 'vitest';
import { TIERS } from '../quality';
import { boardThemes } from '../themes';
import { Vector3 } from 'three';
import { flatQuad, spotTexture, textureBytes, textureSizes, woodTexture } from './textures';

const MB = 1024 * 1024;
/** Image-texture budgets from the improvement plan. Shadow maps and reflections are render targets, counted apart. */
const BUDGET = { high: 3 * MB, medium: 3 * MB, low: 1 * MB };

describe('texture memory', () => {
  it.each(Object.entries(BUDGET) as [keyof typeof TIERS, number][])(
    'the %s tier stays within its budget',
    (tier, budget) => {
      const sizes = textureSizes(TIERS[tier].textureSize);
      // One of each, plus a second spot texture for the powder puffs.
      const total =
        textureBytes(sizes.surface) +
        textureBytes(sizes.rail) +
        textureBytes(sizes.table) +
        2 * textureBytes(sizes.spot);
      expect(total).toBeLessThanOrEqual(budget);
    },
  );

  it('makes wood and spot textures at the sizes it budgets for', () => {
    const [width, height] = textureSizes(256).rail;
    const wood = woodTexture(boardThemes.classic.rail, { width, height, rings: 3, seed: 7 });
    expect([wood.image.width, wood.image.height]).toEqual([width, height]);
    expect(wood.image.data).toHaveLength(width * height * 4);
    const spot = spotTexture('black');
    expect([spot.image.width, spot.image.height]).toEqual(textureSizes(256).spot);
  });

  it('fades spots from solid in the middle to clear at the edge', () => {
    const size = 64;
    const { data } = spotTexture('white', size).image as { data: Uint8Array };
    const alpha = (x: number, y: number) => data[(y * size + x) * 4 + 3];
    expect(alpha(size / 2, size / 2)).toBeGreaterThan(240);
    expect(alpha(0, 0)).toBe(0);
    expect(data[0]).toBe(255);
  });
});

describe('woodTexture', () => {
  it('paints the same grain in each theme, and only the colours differ', () => {
    const spec = { width: 32, height: 8, rings: 3, seed: 7 };
    const classic = woodTexture(boardThemes.classic.rail, spec).image.data as Uint8Array;
    const again = woodTexture(boardThemes.classic.rail, spec).image.data as Uint8Array;
    const royal = woodTexture(boardThemes.royal.rail, spec).image.data as Uint8Array;
    expect(again).toEqual(classic);
    expect(royal).not.toEqual(classic);
  });
});

describe('flatQuad', () => {
  it('is a unit square lying flat and facing up', () => {
    const quad = flatQuad();
    quad.computeBoundingBox();
    const size = quad.boundingBox?.getSize(new Vector3());
    expect(size?.x).toBeCloseTo(1);
    expect(size?.y).toBeCloseTo(0);
    expect(size?.z).toBeCloseTo(1);
    const normal = quad.getAttribute('normal');
    expect(normal.getY(0)).toBeCloseTo(1);
  });
});
