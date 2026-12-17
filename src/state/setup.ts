import { POCKETS, STRIKER_MAX_X } from '../game/constants';
import { COIN_LAYOUT, STRIKER_ID, baselineZ } from '../game/layout';
import { coinsOnBoard, createWorld, getBody, placeBody, type World } from '../game/physics/world';
import { findFreeSpot, findStrikerSpot, isStrikerClear } from '../game/placement';
import { createBoardState, type BoardState } from '../game/rules/board';
import { createMatch, nextBreaker, type MatchState } from '../game/rules/match';
import type { Tuning } from '../game/tuning';
import type { Player } from '../game/types';
import type { GameSettings } from './settings';

/** The rules and length of match that the settings call for. */
export function startMatch(settings: GameSettings, random: () => number): MatchState {
  const standard = settings.mode !== 'practice' && settings.rules === 'standard';
  // Standard rules open with a toss for the break; casual and practice games start with player 1.
  const firstBreaker: Player = standard && random() < 0.5 ? 2 : 1;
  return createMatch(
    { rules: standard ? 'standard' : 'casual', target: standard ? settings.target : null },
    firstBreaker,
  );
}

export function startBoard(match: MatchState, tuning: Tuning): { board: BoardState; world: World } {
  const board = createBoardState(match.settings.rules, nextBreaker(match));
  const world = createWorld(COIN_LAYOUT, { x: 0, z: baselineZ(board.turn) }, tuning);
  return { board, world };
}

/**
 * Puts returned pieces back near the centre and the striker on the next
 * player's baseline, clear of any coin.
 */
export function setUpNextShot(world: World, returned: readonly string[], turn: Player): void {
  for (const id of returned) {
    const piece = getBody(world, id);
    placeBody(piece, findFreeSpot({ x: 0, z: 0 }, piece.radius, coinsOnBoard(world)));
  }
  const z = baselineZ(turn);
  placeBody(getBody(world, STRIKER_ID), { x: findStrikerSpot(0, z, coinsOnBoard(world)), z });
}

/** True when the striker sits where it may be played from: touching no coin. */
export function strikerIsClear(world: World): boolean {
  const striker = getBody(world, STRIKER_ID);
  return isStrikerClear(striker.x, striker.z, coinsOnBoard(world));
}

/**
 * The lesson's set-up: one white coin taken out of the pack and left on the
 * far left pocket's diagonal, a little way out. From the left end of player
 * 1's baseline that's a gentle cut: the coin drops at any power while the
 * striker glances off to the side instead of following it in, and aim a degree
 * or two out still pots it. (A dead-straight shot sends the striker in too.)
 */
export const LESSON = (() => {
  const [pocketX, pocketZ] = POCKETS[0] ?? [0, 0];
  const out = 0.7 * Math.SQRT1_2;
  return {
    coin: 'outer-0',
    strikerX: -STRIKER_MAX_X,
    spot: { x: pocketX - Math.sign(pocketX) * out, z: pocketZ - Math.sign(pocketZ) * out },
  };
})();

export function setUpLesson(world: World): void {
  placeBody(getBody(world, LESSON.coin), LESSON.spot);
}
