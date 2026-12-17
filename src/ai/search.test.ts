import { describe, expect, it } from 'vitest';
import { BASELINE_Z, POCKETS } from '../game/constants';
import { COIN_LAYOUT, baselineZ } from '../game/layout';
import { createWorld } from '../game/physics/world';
import { createBoardState, type BoardState } from '../game/rules/board';
import { candidateShots } from './candidates';
import { AI_LEVELS } from './levels';
import { chooseShot } from './search';
import { scoreTrial, trialShot } from './trial';
import { seededRandom } from '../game/random';
import type { Difficulty } from '../state/settings';

/** Time never passes, so the search never stops early and results don't depend on machine speed. */
const FROZEN_CLOCK = () => 0;

const WHITE_TO_SHOOT: BoardState = { ...createBoardState('casual'), player1Color: 'white' };

/** A white coin with the far-right pocket behind it, in line with a spot on player 1's baseline. */
function straightPot() {
  const [px, pz] = POCKETS[1] ?? [0, 0];
  const from = { x: 0.8, z: BASELINE_Z };
  const coin = { id: 'inner-0', x: from.x + 0.6 * (px - from.x), z: from.z + 0.6 * (pz - from.z) };
  const world = createWorld([coin, { id: 'inner-1', x: -1.4, z: -0.6 }], { x: 0, z: BASELINE_Z });
  return { world, board: WHITE_TO_SHOOT };
}

/** A long cut into the far-right pocket. */
function cutShot() {
  const world = createWorld(
    [
      { id: 'inner-0', x: 1.6, z: -0.8 },
      { id: 'inner-1', x: -1.4, z: -0.6 },
      { id: 'outer-1', x: -0.5, z: 0.9 },
    ],
    { x: 0, z: BASELINE_Z },
  );
  return { world, board: WHITE_TO_SHOOT };
}

const potRate = (setup: ReturnType<typeof cutShot>, difficulty: Difficulty, tries: number) => {
  let potted = 0;
  for (let seed = 1; seed <= tries; seed++) {
    const shot = chooseShot({ ...setup, difficulty, seed }, FROZEN_CLOCK);
    if (trialShot(setup.world, setup.board, shot).outcome.coins === 1) potted++;
  }
  return potted / tries;
};

describe('chooseShot', () => {
  it('reliably takes a straight pot, even on easy', () => {
    expect(potRate(straightPot(), 'easy', 10)).toBeGreaterThanOrEqual(0.8);
  });

  it('aims less accurately and searches less the easier it is', () => {
    const [easy, medium, hard] = (['easy', 'medium', 'hard'] as const).map((d) => AI_LEVELS[d]);
    if (!easy || !medium || !hard) throw new Error('A difficulty is missing');
    expect(easy.aimError).toBeGreaterThan(medium.aimError);
    expect(medium.aimError).toBeGreaterThan(hard.aimError);
    expect(easy.powerError).toBeGreaterThan(medium.powerError);
    expect(medium.powerError).toBeGreaterThan(hard.powerError);
    expect(easy.randomShots).toBeLessThan(medium.randomShots);
    expect(medium.randomShots).toBeLessThan(hard.randomShots);
    expect(easy.timeLimit).toBeLessThan(medium.timeLimit);
    expect(medium.timeLimit).toBeLessThan(hard.timeLimit);
  });

  it('makes the same choice for the same seed', () => {
    const { world, board } = cutShot();
    const first = chooseShot({ world, board, difficulty: 'medium', seed: 7 }, FROZEN_CLOCK);
    const second = chooseShot({ world, board, difficulty: 'medium', seed: 7 }, FROZEN_CLOCK);
    expect(second).toEqual(first);
  });

  it('stops searching when time runs out, and still returns a shot', () => {
    const world = createWorld(COIN_LAYOUT, { x: 0, z: BASELINE_Z });
    let time = 0;
    const slowClock = () => (time += 10_000);
    const shot = chooseShot(
      { world, board: createBoardState(), difficulty: 'hard', seed: 1 },
      slowClock,
    );
    expect(Math.hypot(shot.direction.x, shot.direction.z)).toBeCloseTo(1);
    expect(shot.power).toBeGreaterThan(0);
  });

  it('plays from its own baseline, up the board', () => {
    const world = createWorld(COIN_LAYOUT, { x: 0, z: -BASELINE_Z });
    const board = { ...createBoardState('standard', 2) };
    const shot = chooseShot({ world, board, difficulty: 'easy', seed: 3 }, FROZEN_CLOCK);
    expect(shot.direction.z).toBeGreaterThan(0);
  });

  it('falls back to a plain shot when there is nothing to aim at', () => {
    const world = createWorld([], { x: 0, z: BASELINE_Z });
    const shot = chooseShot(
      { world, board: createBoardState(), difficulty: 'easy', seed: 1 },
      FROZEN_CLOCK,
    );
    expect(shot.direction.z).toBeLessThan(0);
  });
});

describe('candidateShots', () => {
  it('include the shot that lines the striker, coin and pocket up', () => {
    const { world, board } = cutShot();
    const shots = candidateShots(world, board, AI_LEVELS.easy, seededRandom(1));
    const [px, pz] = POCKETS[1] ?? [0, 0];
    const lined = shots.find((shot) => {
      const toPocketX = px - 1.6;
      const toPocketZ = pz + 0.8;
      const length = Math.hypot(toPocketX, toPocketZ);
      return (
        shot.direction.x * (toPocketX / length) + shot.direction.z * (toPocketZ / length) > 0.999
      );
    });
    expect(lined).toBeDefined();
  });

  it("only aim at the shooter's own colour and the queen once colours are decided", () => {
    const world = createWorld(COIN_LAYOUT, { x: 0, z: baselineZ(1) });
    const board: BoardState = { ...createBoardState('casual'), player1Color: 'black' };
    const level = { ...AI_LEVELS.easy, placements: 1, randomShots: 0 };
    const all = candidateShots(world, { ...board, player1Color: null }, level, seededRandom(1));
    const own = candidateShots(world, board, level, seededRandom(1));
    expect(own.length).toBeLessThan(all.length);
  });
});

describe('scoreTrial', () => {
  it('ranks winning over pocketing, pocketing over nothing, and nothing over a foul', () => {
    const { world, board } = cutShot();
    const win = { ...trialShot(world, board, { x: 0, direction: { x: 0, z: -1 }, power: 0.1 }) };
    const nothing = scoreTrial(win, true);
    const pot = scoreTrial(
      { ...win, outcome: { ...win.outcome, coins: 1, turnPasses: false } },
      true,
    );
    const foul = scoreTrial(
      { ...win, outcome: { ...win.outcome, fouls: ['striker-pocketed'], penalty: 'returned' } },
      true,
    );
    const won = scoreTrial({ ...win, outcome: { ...win.outcome, winner: 1 } }, true);
    expect(won).toBeGreaterThan(pot);
    expect(pot).toBeGreaterThan(nothing);
    expect(nothing).toBeGreaterThan(foul);
  });
});
