import { describe, expect, it } from 'vitest';
import { COIN_RADIUS, POCKET_HOLE_RADIUS, POCKETS, STRIKER_RADIUS, WALL } from './constants';
import { isOverPocket, pocketUnder } from './pockets';

/** The furthest a piece's centre can get into a corner before both cushions stop it. */
const deepestPointInCorner = ([px, pz]: readonly [number, number], radius: number) =>
  [Math.sign(px) * (WALL - radius), Math.sign(pz) * (WALL - radius)] as const;

describe('pockets', () => {
  it('has one pocket in each corner', () => {
    const corners = POCKETS.map(([x, z]) => `${Math.sign(x)},${Math.sign(z)}`);
    expect(new Set(corners)).toEqual(new Set(['-1,-1', '1,-1', '-1,1', '1,1']));
  });

  it.each(POCKETS)('catches a coin driven into the corner at (%f, %f)', (px, pz) => {
    const [x, z] = deepestPointInCorner([px, pz], COIN_RADIUS);
    expect(isOverPocket(x, z)).toBe(true);
  });

  it.each(POCKETS)('catches the striker driven into the corner at (%f, %f)', (px, pz) => {
    const [x, z] = deepestPointInCorner([px, pz], STRIKER_RADIUS);
    expect(isOverPocket(x, z)).toBe(true);
  });

  it('catches a coin sliding along a cushion before it reaches the corner', () => {
    const x = WALL - COIN_RADIUS;
    const [, pz] = POCKETS[3] ?? [0, 0];
    expect(isOverPocket(x, pz - POCKET_HOLE_RADIUS * 0.8)).toBe(true);
  });

  it('leaves a coin resting against the middle of a cushion on the board', () => {
    expect(isOverPocket(WALL - COIN_RADIUS, 0)).toBe(false);
    expect(isOverPocket(0, -(WALL - COIN_RADIUS))).toBe(false);
  });

  it.each(POCKETS)('uses exactly the drawn hole at (%f, %f) as the capture area', (px, pz) => {
    // Step from the pocket centre straight towards the middle of the board.
    const pointAt = (distance: number) =>
      [
        px - (Math.sign(px) * distance) / Math.SQRT2,
        pz - (Math.sign(pz) * distance) / Math.SQRT2,
      ] as const;
    expect(isOverPocket(...pointAt(POCKET_HOLE_RADIUS * 0.99))).toBe(true);
    expect(isOverPocket(...pointAt(POCKET_HOLE_RADIUS * 1.01))).toBe(false);
  });
});

describe('pocketUnder', () => {
  it('gives the centre of the pocket a piece is over', () => {
    const [px, pz] = POCKETS[1] ?? [0, 0];
    expect(pocketUnder(px - 0.1, pz + 0.1)).toEqual({ x: px, z: pz });
    expect(pocketUnder(0, 0)).toBeNull();
  });
});
