import type { Difficulty } from '../state/settings';

/** How hard the computer looks for a shot, and how accurately it plays it. */
export interface AiLevel {
  /** Striker spots tried along the baseline for each aimed pot, besides the one that lines it up straight. */
  readonly placements: number;
  /** Shot strengths tried for each aimed pot, from 0 to 1. */
  readonly powers: readonly number[];
  /** Shots tried at random as well, which find bank shots and safe plays. */
  readonly randomShots: number;
  /** Whether it thinks about the position a shot leaves, not just what it pockets. */
  readonly positional: boolean;
  /** The best few shots are tried again with small errors, to prefer ones that still work when slightly off. */
  readonly finalists: number;
  readonly errorSamples: number;
  /** Spread of its aim when it plays the shot, in radians. */
  readonly aimError: number;
  /** Spread of its power, as a fraction of the power. */
  readonly powerError: number;
  /** Longest it spends searching, in milliseconds. */
  readonly timeLimit: number;
}

/**
 * Measured against a random player over whole boards, the computer pockets on
 * about 45% of its shots on easy, 65% on medium and 75% on hard (`npm run test:ai`).
 */
export const AI_LEVELS: Readonly<Record<Difficulty, AiLevel>> = {
  easy: {
    placements: 3,
    powers: [0.4],
    randomShots: 0,
    positional: false,
    finalists: 0,
    errorSamples: 0,
    aimError: 0.012,
    powerError: 0.1,
    timeLimit: 250,
  },
  medium: {
    placements: 7,
    powers: [0.4, 0.65, 0.9],
    randomShots: 40,
    positional: true,
    finalists: 3,
    errorSamples: 2,
    aimError: 0.007,
    powerError: 0.05,
    timeLimit: 700,
  },
  hard: {
    placements: 11,
    powers: [0.35, 0.55, 0.75, 0.95],
    randomShots: 120,
    positional: true,
    finalists: 6,
    errorSamples: 4,
    aimError: 0.002,
    powerError: 0.02,
    timeLimit: 1500,
  },
};
