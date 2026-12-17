/**
 * Quality tiers: lower tiers draw fewer pixels and drop the costlier parts of
 * the look, for phones that can't keep up. The game starts high (medium on
 * small devices) and steps down when moving pieces render too slowly; it never
 * steps back up, so the picture doesn't keep changing. `?quality=low` (or
 * medium, high) on the URL fixes the tier.
 */
export type QualityTier = 'high' | 'medium' | 'low';

export interface TierSettings {
  /** Device pixel ratio range for the canvas. */
  readonly dpr: number | [number, number];
  /** Shadow map size in texels, or 0 for none. The soft shadows under pieces always show. */
  readonly shadowMap: number;
  /** Reflections of a lamp-lit room in the lacquer and metal. */
  readonly reflections: boolean;
  /** A clear lacquer coat on the board and pieces: a costlier material. */
  readonly lacquer: boolean;
  /** Size of the generated wood textures, in pixels. */
  readonly textureSize: number;
  /** Sparks on hard hits and a trail behind a fast striker. */
  readonly particles: boolean;
}

export const TIERS: Readonly<Record<QualityTier, TierSettings>> = {
  high: {
    dpr: [1, 2],
    shadowMap: 2048,
    reflections: true,
    lacquer: true,
    textureSize: 512,
    particles: true,
  },
  medium: {
    dpr: [1, 1.5],
    shadowMap: 1024,
    reflections: true,
    lacquer: true,
    textureSize: 512,
    particles: true,
  },
  low: {
    dpr: 1,
    shadowMap: 0,
    reflections: false,
    lacquer: false,
    textureSize: 256,
    particles: false,
  },
};

/** The tier asked for with `?quality=` on the URL, if it names one. */
export function tierFromSearch(search: string): QualityTier | null {
  const asked = new URLSearchParams(search).get('quality');
  return asked === 'high' || asked === 'medium' || asked === 'low' ? asked : null;
}

const LOWER: Readonly<Record<QualityTier, QualityTier>> = {
  high: 'medium',
  medium: 'low',
  low: 'low',
};

/** Seconds of moving pieces to judge the frame rate over. */
export const JUDGING_WINDOW = 1.5;
/** Below this many frames a second, step down a tier. */
export const MIN_FPS = 40;
/**
 * Frames count for at most this long, so one pause (a tab switch, say) can't
 * outweigh the rest; a device that's always this slow still steps down.
 */
const LONGEST_FRAME = 0.25;

/** The tier to start at: medium on devices with few cores. */
export const startingTier = (cores: number | undefined): QualityTier =>
  cores !== undefined && cores <= 4 ? 'medium' : 'high';

/**
 * The tier to use after watching frames go by, given their durations in
 * seconds. Null while there isn't yet enough to judge on.
 */
export function judgeTier(tier: QualityTier, frames: readonly number[]): QualityTier | null {
  const total = frames.reduce((sum, seconds) => sum + Math.min(seconds, LONGEST_FRAME), 0);
  if (total < JUDGING_WINDOW) return null;
  const fps = frames.length / total;
  return fps < MIN_FPS ? LOWER[tier] : tier;
}
