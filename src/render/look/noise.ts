/**
 * Smooth value noise that repeats exactly, for textures that tile. Pure and
 * deterministic: the same inputs always give the same picture.
 */

/** A pseudo-random value in [0, 1) for a lattice point. */
function hash(x: number, y: number, seed: number): number {
  let h = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(seed, 2147483647);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

const smooth = (t: number) => t * t * (3 - 2 * t);
const wrap = (value: number, period: number) => ((value % period) + period) % period;

/**
 * Noise in [0, 1) at (x, y) that repeats every `periodX` along x and
 * `periodY` along y (whole numbers).
 */
export function periodicNoise(
  x: number,
  y: number,
  periodX: number,
  periodY: number,
  seed = 0,
): number {
  const x0 = Math.floor(x);
  const y0 = Math.floor(y);
  const tx = smooth(x - x0);
  const ty = smooth(y - y0);
  const ax = wrap(x0, periodX);
  const bx = wrap(x0 + 1, periodX);
  const ay = wrap(y0, periodY);
  const by = wrap(y0 + 1, periodY);
  const top = hash(ax, ay, seed) + (hash(bx, ay, seed) - hash(ax, ay, seed)) * tx;
  const bottom = hash(ax, by, seed) + (hash(bx, by, seed) - hash(ax, by, seed)) * tx;
  return top + (bottom - top) * ty;
}

/**
 * Layered noise over the unit square that tiles: `octaves` layers, each twice
 * the detail and half the strength of the one before. In [0, 1).
 */
export function tilingFbm(
  u: number,
  v: number,
  [cellsX, cellsY]: readonly [number, number],
  octaves: number,
  seed = 0,
): number {
  let total = 0;
  let weight = 0.5;
  let scale = 1;
  for (let octave = 0; octave < octaves; octave++) {
    const px = cellsX * scale;
    const py = cellsY * scale;
    total += weight * periodicNoise(u * px, v * py, px, py, seed + octave);
    weight /= 2;
    scale *= 2;
  }
  return total / (1 - 2 ** -octaves);
}
