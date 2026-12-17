import { STRIKER_MAX_X } from '../game/constants';
import { baselineZ } from '../game/layout';
import { coinsOnBoard, type World } from '../game/physics/world';
import { findStrikerSpot } from '../game/placement';
import { gaussian, seededRandom } from '../game/random';
import type { BoardState } from '../game/rules/board';
import type { Difficulty } from '../state/settings';
import { candidateShots } from './candidates';
import { AI_LEVELS, type AiLevel } from './levels';
import { scoreTrial, trialShot, type AiShot } from './trial';

export interface AiRequest {
  readonly world: World;
  readonly board: BoardState;
  readonly difficulty: Difficulty;
  /** Seeds the computer's randomness, so a choice can be repeated exactly. */
  readonly seed: number;
}

/** The shot played as a person would: slightly off in aim and power. */
function withError(shot: AiShot, level: AiLevel, random: () => number): AiShot {
  const turn = gaussian(random) * level.aimError;
  const cos = Math.cos(turn);
  const sin = Math.sin(turn);
  return {
    x: shot.x,
    direction: {
      x: shot.direction.x * cos - shot.direction.z * sin,
      z: shot.direction.x * sin + shot.direction.z * cos,
    },
    power: Math.min(1, Math.max(0.05, shot.power * (1 + gaussian(random) * level.powerError))),
  };
}

/**
 * Picks the computer's shot by trying candidates on copies of the board with
 * the real physics and rules, within the level's time limit. Pure apart from
 * the clock, and repeatable for the same seed.
 */
export function chooseShot(
  request: AiRequest,
  now: () => number = () => performance.now(),
): AiShot {
  const { world, board } = request;
  const level = AI_LEVELS[request.difficulty];
  const random = seededRandom(request.seed);
  const started = now();
  const outOfTime = () => now() - started > level.timeLimit;
  const score = (shot: AiShot) => scoreTrial(trialShot(world, board, shot), level.positional);

  const scored: { shot: AiShot; score: number }[] = [];
  for (const shot of candidateShots(world, board, level, random)) {
    if (scored.length > 0 && outOfTime()) break;
    scored.push({ shot, score: score(shot) });
  }
  scored.sort((a, b) => b.score - a.score);

  // Prefer shots that still work when played slightly off.
  const finalists = scored.slice(0, level.finalists).map(({ shot, score: exact }) => {
    let total = exact;
    for (let i = 0; i < level.errorSamples; i++) total += score(withError(shot, level, random));
    return { shot, score: total / (level.errorSamples + 1) };
  });
  finalists.sort((a, b) => b.score - a.score);

  const best = finalists[0]?.shot ?? scored[0]?.shot ?? fallbackShot(world, board);
  return withError(best, level, random);
}

/** With nothing better found (the baseline blocked, say), a firm shot straight up the board. */
function fallbackShot(world: World, board: BoardState): AiShot {
  const z = baselineZ(board.turn);
  const x = findStrikerSpot(0, z, coinsOnBoard(world));
  return {
    x: Math.max(-STRIKER_MAX_X, Math.min(STRIKER_MAX_X, x)),
    direction: { x: 0, z: -Math.sign(z) },
    power: 0.6,
  };
}
