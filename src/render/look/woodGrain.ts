import type { Wood } from '../themes';
import { tilingFbm } from './noise';

/**
 * Procedural wood grain: no image files to download, any colour, any size.
 * The grain runs along u (the texture's x axis); it tiles in both directions.
 */
export interface GrainOptions {
  /** Grain lines across the texture's height. A whole number, so it tiles. */
  readonly rings: number;
  readonly seed: number;
}

/** How dark the grain is at (u, v), from 0 (base colour) to 1 (grain colour). */
export function grainAt(u: number, v: number, { rings, seed }: GrainOptions): number {
  const warp = tilingFbm(u, v, [2, 3], 3, seed);
  const line = 0.5 + 0.5 * Math.cos(2 * Math.PI * (v * rings + (warp - 0.5) * 2.4));
  const streak = tilingFbm(u, v, [3, 64], 2, seed + 11);
  return Math.min(Math.max(line ** 4 * 0.75 + (streak - 0.5) * 0.6 + 0.15, 0), 1);
}

export interface GrainField {
  readonly width: number;
  readonly height: number;
  readonly values: Float32Array;
}

/** The grain at the centre of every pixel. The slow part, so it's kept separate from the colours. */
export function grainField(width: number, height: number, options: GrainOptions): GrainField {
  const values = new Float32Array(width * height);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      values[y * width + x] = grainAt((x + 0.5) / width, (y + 0.5) / height, options);
    }
  }
  return { width, height, values };
}

/** [r, g, b] bytes of a #rrggbb colour. */
export const rgbOf = (hex: string): [number, number, number] => [
  parseInt(hex.slice(1, 3), 16),
  parseInt(hex.slice(3, 5), 16),
  parseInt(hex.slice(5, 7), 16),
];

export interface PaintOptions {
  /** Shade baked into the wood, from 0 (none) to 1 (black), at (u, v). */
  readonly occlusion?: (u: number, v: number) => number;
  /** Opacity at (u, v), from 0 to 1. Opaque if left out. */
  readonly alpha?: (u: number, v: number) => number;
}

/** RGBA pixels (sRGB) of a grain field in a wood's colours. */
export function paintWood(field: GrainField, wood: Wood, options: PaintOptions = {}): Uint8Array {
  const { width, height, values } = field;
  const base = rgbOf(wood.base);
  const grain = rgbOf(wood.grain);
  const pixels = new Uint8Array(width * height * 4);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = y * width + x;
      const u = (x + 0.5) / width;
      const v = (y + 0.5) / height;
      const amount = (values[i] ?? 0) * wood.figure;
      const light = 1 - (options.occlusion?.(u, v) ?? 0);
      for (let c = 0; c < 3; c++) {
        const from = base[c] ?? 0;
        pixels[i * 4 + c] = Math.round((from + ((grain[c] ?? 0) - from) * amount) * light);
      }
      pixels[i * 4 + 3] = Math.round(255 * (options.alpha?.(u, v) ?? 1));
    }
  }
  return pixels;
}
