import { POCKETS } from '../game/constants';
import { QUEEN_ID, STRIKER_ID, baselineZ, coinType } from '../game/layout';
import { playOut } from '../game/physics/playOut';
import {
  cloneWorld,
  coinsOnBoard,
  getBody,
  placeBody,
  strike,
  type World,
} from '../game/physics/world';
import { colorOf, type BoardState } from '../game/rules/board';
import { resolveShot, type ShotOutcome } from '../game/rules/resolveShot';
import { otherPlayer, type CoinColor, type Vec2 } from '../game/types';

/** A shot as the computer plans it: where to put the striker, which way to send it and how hard. */
export interface AiShot {
  readonly x: number;
  /** A unit vector. */
  readonly direction: Vec2;
  /** From 0 to 1. */
  readonly power: number;
}

export interface Trial {
  /** Pieces that went down, in order, the striker included. */
  readonly pocketed: readonly string[];
  readonly outcome: ShotOutcome;
  readonly board: BoardState;
  readonly world: World;
}

/** Plays a shot on a copy of the world and applies the rules to it. */
export function trialShot(world: World, board: BoardState, shot: AiShot): Trial {
  const trial = cloneWorld(world);
  placeBody(getBody(trial, STRIKER_ID), { x: shot.x, z: baselineZ(board.turn) });
  const speed = shot.power * trial.tuning.maxShotSpeed;
  strike(trial, { x: shot.direction.x * speed, z: shot.direction.z * speed });
  const pocketed = playOut(trial);
  const result = resolveShot(board, {
    pocketed: pocketed.filter((id) => id !== STRIKER_ID),
    strikerPocketed: pocketed.includes(STRIKER_ID),
  });
  return { ...result, pocketed, world: trial };
}

/** Coins this close to a pocket are easy pots for whoever shoots next. */
const NEAR_POCKET = 0.9;

const nearPockets = (world: World, color: CoinColor | null) =>
  coinsOnBoard(world).filter(
    (coin) =>
      color !== null &&
      coin.id !== QUEEN_ID &&
      coinType(coin.id) === color &&
      POCKETS.some(([px, pz]) => Math.hypot(coin.x - px, coin.z - pz) < NEAR_POCKET),
  ).length;

/** How good a trial shot is for the player who took it. Higher is better. */
export function scoreTrial(
  { pocketed, outcome, board, world }: Trial,
  positional: boolean,
): number {
  const shooter = outcome.shooter;
  if (outcome.winner === shooter) return 10_000;

  let score = outcome.coins * 10 - outcome.fouls.length * 20;
  if (outcome.penalty) score -= 10;
  if (outcome.queen === 'covered') score += 25;
  if (outcome.queen === 'awaiting-cover') score += 12;
  if (outcome.queen === 'returned') score -= 8;
  if (!outcome.turnPasses) score += 6;

  // Pocketing your opponent's coins does their work for them.
  const theirs = colorOf(board.player1Color, otherPlayer(shooter));
  const theirsDown = pocketed.filter(
    (id) => id !== QUEEN_ID && id !== STRIKER_ID && coinType(id) === theirs,
  ).length;
  score -= theirsDown * 4;

  if (positional) {
    const mine = colorOf(board.player1Color, shooter);
    score += outcome.turnPasses ? -2 * nearPockets(world, theirs) : 2 * nearPockets(world, mine);
  }
  return score;
}
