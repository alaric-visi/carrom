import { MAX_PULL, STRIKER_MAX_X } from '../game/constants';
import { STRIKER_ID } from '../game/layout';
import { playOutTimed } from '../game/physics/playOut';
import { coinsOnBoard, getBody, placeBody, strike, type World } from '../game/physics/world';
import { isStrikerClear } from '../game/placement';
import type { BoardState, RuleSet } from '../game/rules/board';
import type { BoardResult, MatchState } from '../game/rules/match';
import type { ShotOutcome } from '../game/rules/resolveShot';
import { isShot, pullLength, shotVelocity } from '../game/shot';
import { DEFAULT_TUNING } from '../game/tuning';
import type { Player, Vec2 } from '../game/types';
import { DEFAULT_SETTINGS, type GameSettings } from '../state/settings';
import { startBoard, startMatch } from '../state/setup';
import { settleShot } from '../state/turn';
import type { TableSnapshot } from '../state/types';

/** What an online game is played with. Online games always have a shot clock. */
export interface OnlineOptions {
  readonly rules: RuleSet;
  /** Standard rules: points to win the match, or null for one board. Always null for casual. */
  readonly target: 25 | 29 | null;
  readonly shotClock: 15 | 30;
}

/** The same options, tidied: casual games are always one board. */
export const tidyOptions = (options: OnlineOptions): OnlineOptions => ({
  rules: options.rules,
  target: options.rules === 'standard' ? options.target : null,
  shotClock: options.shotClock,
});

/** The game settings for one seat at an online game. */
export const onlineSettings = (options: OnlineOptions, seat: Player): GameSettings => ({
  ...DEFAULT_SETTINGS,
  ...tidyOptions(options),
  mode: 'online',
  seat,
});

/**
 * One room's game, as the server keeps it. The server is the only judge:
 * players send it the shots they take, and it plays each one out with the
 * same physics and rules as the game on their devices.
 */
export interface Table {
  turn: number;
  game: number;
  match: MatchState;
  board: BoardState;
  world: World;
  shots: number;
  result: BoardResult | null;
}

/** A new match. `random` decides the toss under standard rules. */
export function newTable(
  options: OnlineOptions,
  random: () => number,
  previous?: Pick<Table, 'turn' | 'game'>,
): Table {
  const match = startMatch(onlineSettings(options, 1), random);
  const { board, world } = startBoard(match, DEFAULT_TUNING);
  return {
    turn: previous ? previous.turn + 1 : 0,
    game: previous ? previous.game + 1 : 0,
    match,
    board,
    world,
    shots: 0,
    result: null,
  };
}

/** The table as players are sent it. */
export const snapshot = (table: Table): TableSnapshot => ({
  turn: table.turn,
  game: table.game,
  match: table.match,
  board: table.board,
  shots: table.shots,
  result: table.result,
  pieces: table.world.bodies.map(({ id, x, z, pocketed }) => ({ id, x, z, pocketed })),
});

export type ShotError =
  /** The board is over: no shots until the next one starts. */
  | 'not-now'
  /** The shot was aimed at a turn that has already gone (a time-out got there first). */
  | 'stale'
  | 'not-your-turn'
  /** The striker would start touching a coin. */
  | 'blocked'
  /** Off the baseline, or pulled too little or too far: no real device sends this. */
  | 'bad-shot';

/** A shot the server has played out and ruled on. */
export interface PlayedShot {
  readonly by: Player;
  /** The turn it was taken in. */
  readonly turn: number;
  readonly x: number;
  readonly pull: Vec2;
  /** Coins pocketed, in order, without the striker. */
  readonly pocketed: readonly string[];
  readonly outcome: ShotOutcome;
  /** How long the shot takes to play out on screen. */
  readonly seconds: number;
}

/** A little slack on the longest pull, for rounding on the way. */
const MAX_PULL_SLACK = 1e-9;

/**
 * Plays `by`'s shot from `x` on their baseline with `pull`, if it's allowed,
 * and moves the table on to the next turn.
 */
export function playShot(
  table: Table,
  by: Player,
  turn: number,
  x: number,
  pull: Vec2,
): { ok: true; shot: PlayedShot } | { ok: false; error: ShotError } {
  if (table.result) return { ok: false, error: 'not-now' };
  if (turn !== table.turn) return { ok: false, error: 'stale' };
  if (by !== table.board.turn) return { ok: false, error: 'not-your-turn' };
  if (
    !(Math.abs(x) <= STRIKER_MAX_X) ||
    !isShot(pull) ||
    pullLength(pull) > MAX_PULL + MAX_PULL_SLACK
  ) {
    return { ok: false, error: 'bad-shot' };
  }
  const { world } = table;
  const striker = getBody(world, STRIKER_ID);
  if (!isStrikerClear(x, striker.z, coinsOnBoard(world))) return { ok: false, error: 'blocked' };

  placeBody(striker, { x, z: striker.z });
  strike(world, shotVelocity(pull, world.tuning.maxShotSpeed));
  const { pocketed, seconds } = playOutTimed(world);
  const coins = pocketed.filter((id) => id !== STRIKER_ID);
  const settled = settleShot(
    table.board,
    table.match,
    world,
    { pocketed: coins, strikerPocketed: pocketed.includes(STRIKER_ID) },
    false,
  );
  table.board = settled.board;
  table.match = settled.match;
  table.result = settled.result;
  table.turn += 1;
  table.shots += 1;
  return {
    ok: true,
    shot: { by, turn, x, pull, pocketed: coins, outcome: settled.outcome, seconds },
  };
}

/** The shot clock ran out: the turn passes as if nothing was pocketed. Null if there's no turn to time out. */
export function timeOut(table: Table): ShotOutcome | null {
  if (table.result) return null;
  const settled = settleShot(
    table.board,
    table.match,
    table.world,
    { pocketed: [], strikerPocketed: false },
    false,
  );
  table.board = settled.board;
  table.match = settled.match;
  table.result = settled.result;
  table.turn += 1;
  return settled.outcome;
}

/** Sets up the next board of a match that isn't over. Returns false if there isn't one to start. */
export function nextBoard(table: Table): boolean {
  if (!table.result || table.match.winner) return false;
  const { board, world } = startBoard(table.match, DEFAULT_TUNING);
  table.board = board;
  table.world = world;
  table.result = null;
  table.shots = 0;
  table.turn += 1;
  return true;
}
