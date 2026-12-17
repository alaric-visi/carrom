/**
 * How the AI fares against a player who shoots at random. Slow (minutes), so
 * it isn't part of `npm test`: run `npm run test:ai`.
 */
import { describe, expect, it } from 'vitest';
import { STRIKER_MAX_X } from '../game/constants';
import { COIN_LAYOUT, baselineZ } from '../game/layout';
import { coinsOnBoard, createWorld, type World } from '../game/physics/world';
import { isStrikerClear } from '../game/placement';
import { seededRandom } from '../game/random';
import { createBoardState, type BoardState, type RuleSet } from '../game/rules/board';
import type { Player } from '../game/types';
import { setUpNextShot } from '../state/setup';
import type { Difficulty } from '../state/settings';
import { chooseShot } from './search';
import { trialShot, type AiShot } from './trial';

const AI: Player = 2;
/** A board still going after this many shots counts as a loss for the AI. */
const MAX_SHOTS = 400;

/** Somewhere clear on the baseline, any direction up the board, any strength. */
function randomShot(world: World, board: BoardState, random: () => number): AiShot {
  const z = baselineZ(board.turn);
  let x = 0;
  for (let tries = 0; tries < 50; tries++) {
    x = (random() * 2 - 1) * STRIKER_MAX_X;
    if (isStrikerClear(x, z, coinsOnBoard(world))) break;
  }
  const angle = (random() * 2 - 1) * 1.4;
  return {
    x,
    direction: { x: Math.sin(angle), z: -Math.sign(z) * Math.cos(angle) },
    power: 0.2 + random() * 0.8,
  };
}

function playBoard(rules: RuleSet, difficulty: Difficulty, index: number): Player | null {
  const random = seededRandom(1000 + index);
  const breaker: Player = index % 2 === 0 ? 1 : 2;
  let board = createBoardState(rules, breaker);
  let world = createWorld(COIN_LAYOUT, { x: 0, z: baselineZ(breaker) });
  for (let shots = 0; shots < MAX_SHOTS; shots++) {
    const shot =
      board.turn === AI
        ? chooseShot({ world, board, difficulty, seed: Math.floor(random() * 2 ** 32) })
        : randomShot(world, board, random);
    const trial = trialShot(world, board, shot);
    world = trial.world;
    board = trial.board;
    if (board.winner) return board.winner;
    setUpNextShot(world, trial.outcome.returned, board.turn);
  }
  return null;
}

function winRate(rules: RuleSet, difficulty: Difficulty, boards: number): number {
  let wins = 0;
  for (let i = 0; i < boards; i++) if (playBoard(rules, difficulty, i) === AI) wins++;
  const rate = wins / boards;
  console.log(`${difficulty} AI vs random, ${rules} rules: won ${String(wins)}/${String(boards)}`);
  return rate;
}

describe('the AI against a random player', () => {
  it('wins at least 95% of boards on medium (casual rules)', () => {
    expect(winRate('casual', 'medium', 30)).toBeGreaterThanOrEqual(0.95);
  });

  it('wins at least 95% of boards on medium (standard rules)', () => {
    expect(winRate('standard', 'medium', 20)).toBeGreaterThanOrEqual(0.95);
  });

  it('wins most boards even on easy', () => {
    expect(winRate('casual', 'easy', 20)).toBeGreaterThanOrEqual(0.8);
  });
});
