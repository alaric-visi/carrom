import { describe, expect, it } from 'vitest';
import { alongPath } from './path';

describe('alongPath', () => {
  it('spaces points evenly, carrying the spacing round corners', () => {
    const points = alongPath(
      [
        { x: 0, z: 0 },
        { x: 0.25, z: 0 },
        { x: 0.25, z: 0.25 },
      ],
      0.1,
    );
    expect(points.map((p) => [+p.x.toFixed(3), +p.z.toFixed(3)])).toEqual([
      [0.1, 0],
      [0.2, 0],
      [0.25, 0.05],
      [0.25, 0.15],
      [0.25, 0.25],
    ]);
  });

  it('gives nothing for a path with no length', () => {
    expect(alongPath([{ x: 1, z: 1 }], 0.1)).toEqual([]);
  });
});
