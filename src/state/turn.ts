import type { World } from '../game/physics/world';
import type { BoardState } from '../game/rules/board';
import { recordBoard, scoreBoard, type BoardResult, type MatchState } from '../game/rules/match';
import { resolvePracticeShot } from '../game/rules/practice';
import { resolveShot, type Shot, type ShotOutcome } from '../game/rules/resolveShot';
import { setUpNextShot } from './setup';

export interface SettledShot {
  readonly board: BoardState;
  readonly match: MatchState;
  readonly outcome: ShotOutcome;
  /** What the board's winner earned, when this shot won it. */
  readonly result: BoardResult | null;
}

/**
 * Applies the rules to a finished (or timed-out) shot, scores the board if
 * that won it, and sets the pieces up for the next shot: returned pieces go
 * back near the centre and the striker onto the next shooter's baseline.
 * Changes `world`. The game on this device and the online server both settle
 * every shot through here, so they always agree.
 */
export function settleShot(
  board: BoardState,
  match: MatchState,
  world: World,
  shot: Shot,
  practice: boolean,
): SettledShot {
  const resolved = practice ? resolvePracticeShot(board, shot) : resolveShot(board, shot);
  setUpNextShot(world, resolved.outcome.returned, resolved.board.turn);
  if (!resolved.board.winner) return { ...resolved, match, result: null };
  const result = scoreBoard(resolved.board, match);
  return { ...resolved, match: recordBoard(match, result), result };
}
