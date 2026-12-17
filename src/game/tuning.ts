/**
 * The physics settings that shape how the game feels. Kept apart from the
 * board's geometry so they can be tuned live in development builds.
 */
export interface Tuning {
  /** Speed lost per second in proportion to speed (cloth and air drag), as a rate. */
  readonly linearDrag: number;
  /** Speed lost per second whatever the speed, so pieces come to a clean stop. In units/s². */
  readonly rollingResistance: number;
  /** Fraction of closing speed kept when two pieces hit. */
  readonly pieceRestitution: number;
  /** Fraction of speed into a cushion that a piece keeps as it bounces off. */
  readonly cushionRestitution: number;
  /** The striker's mass, where a coin weighs 1. A real striker weighs about three coins. */
  readonly strikerMass: number;
  /**
   * Pieces reaching a pocket faster than this, in units per second, and off to
   * one side of it, hit the pocket's jaw and rattle out instead of dropping.
   */
  readonly jawSpeed: number;
  /** Striker speed for a full-power shot, in units per second. */
  readonly maxShotSpeed: number;
}

export const DEFAULT_TUNING: Tuning = {
  linearDrag: 1.2,
  rollingResistance: 0.3,
  pieceRestitution: 0.8,
  cushionRestitution: 0.65,
  strikerMass: 3,
  jawSpeed: 7,
  maxShotSpeed: 18,
};

export const COIN_MASS = 1;
