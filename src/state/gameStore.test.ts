import { beforeEach, describe, expect, it } from 'vitest';
import {
  BASELINE_Z,
  COIN_RADIUS,
  MAX_PULL,
  POCKETS,
  STRIKER_MAX_X,
  STRIKER_RADIUS,
} from '../game/constants';
import { COIN_LAYOUT, QUEEN_ID, STRIKER_ID } from '../game/layout';
import { getBody, placeBody } from '../game/physics/world';
import { DEFAULT_TUNING } from '../game/tuning';
import { createGameStore, gameInProgress, isMoving } from './gameStore';
import { LESSON } from './setup';

type Store = ReturnType<typeof createGameStore>;

let store: Store;
beforeEach(() => {
  // 0.7 wins the toss for player 1.
  store = createGameStore(() => 0.7);
});

const striker = () => getBody(store.getState().world, STRIKER_ID);
const WHITE = COIN_LAYOUT.filter((coin) => coin.type === 'white').map((coin) => coin.id);

/** Runs the current shot until the pieces stop. */
function playOut() {
  const busy = () => ['simulating', 'replaying'].includes(store.getState().phase.kind);
  for (let frame = 0; frame < 10_000 && busy(); frame++) store.getState().simulate(1 / 60);
}

/** Pulls back so the striker heads straight for (x, z), at `power` from 0 to 1. */
function aimAt(x: number, z: number, power = 1) {
  const from = striker();
  const length = Math.hypot(x - from.x, z - from.z);
  store.getState().aim({
    x: ((x - from.x) / length) * MAX_PULL * power,
    z: ((z - from.z) / length) * MAX_PULL * power,
  });
}

/** A shot that misses every coin and stops short of the pockets. */
function gentleMiss() {
  aimAt(1.2, 0.5, 0.25);
  store.getState().shoot();
  playOut();
}

/** Leaves player 1 (white) one coin from winning the board, with that coin rolling into a pocket. */
function rollInWinningCoin() {
  const { world, board } = store.getState();
  const last = WHITE.at(-1) ?? '';
  for (const id of [...WHITE.slice(0, -1), QUEEN_ID]) getBody(world, id).pocketed = true;
  store.setState({
    board: {
      ...board,
      turn: 1,
      player1Color: 'white',
      pocketed: WHITE.slice(0, -1).map((id) => ({ id, by: 1 as const })),
      queen: { status: 'covered', by: 1 },
    },
    phase: { kind: 'simulating' },
  });
  const [px, pz] = POCKETS[0] ?? [0, 0];
  const coin = getBody(world, last);
  coin.x = px + 0.6;
  coin.z = pz + 0.6;
  coin.vx = coin.vz = -3;
  world.moving = true;
  playOut();
}

/** Runs frames while the phase is `kind`, returning how many it took. */
function runWhile(kind: string) {
  let frames = 0;
  while (frames < 10_000 && store.getState().phase.kind === kind) {
    store.getState().simulate(1 / 60);
    frames++;
  }
  return frames;
}

/**
 * Aims the striker where it must meet the lesson's coin to send it into the
 * far left pocket (the "ghost ball"), at `power`.
 */
function aimLessonShot(power: number) {
  const [px, pz] = POCKETS[0] ?? [0, 0];
  const { spot } = LESSON;
  const toPocket = Math.hypot(px - spot.x, pz - spot.z);
  const reach = (COIN_RADIUS + STRIKER_RADIUS) / toPocket;
  aimAt(spot.x - (px - spot.x) * reach, spot.z - (pz - spot.z) * reach, power);
}

/** Runs frames until the piece drops into a pocket, returning how many it took. */
function framesUntilDropped(id: string) {
  for (let frame = 1; frame < 10_000; frame++) {
    const events = store.getState().simulate(1 / 60);
    if (events.some((event) => event.type === 'pocketed' && event.id === id)) return frame;
  }
  throw new Error(`${id} never dropped`);
}

/** Player 1 (white) shoots their last coin into a pocket, after covering the queen. Returns its id. */
function shootWinningCoin() {
  const { world, board } = store.getState();
  const last = WHITE.at(-1) ?? '';
  for (const id of [...WHITE.slice(0, -1), QUEEN_ID]) getBody(world, id).pocketed = true;
  store.setState({
    board: {
      ...board,
      turn: 1,
      player1Color: 'white',
      pocketed: WHITE.slice(0, -1).map((id) => ({ id, by: 1 as const })),
      queen: { status: 'covered', by: 1 },
    },
  });
  placeBody(getBody(world, last), LESSON.spot);
  store.getState().slideStriker(LESSON.strikerX);
  aimLessonShot(0.6);
  store.getState().shoot();
  return last;
}

describe('a new game', () => {
  it('starts as a casual two-player game, player 1 to break from the middle of the baseline', () => {
    const state = store.getState();
    expect(state.settings).toMatchObject({ mode: 'pass-and-play', rules: 'casual' });
    expect(state.phase).toEqual({ kind: 'placing' });
    expect(state.notice).toEqual({ kind: 'break', player: 1, wonToss: false });
    expect([striker().x, striker().z]).toEqual([0, BASELINE_Z]);
    expect(state.world.bodies.filter((body) => body.kind === 'coin')).toHaveLength(19);
  });

  it.each([
    [0.7, 1, 'white'],
    [0.2, 2, 'black'],
  ] as const)('under standard rules, tosses for the break (%f: player %i)', (roll, breaker, p1) => {
    store = createGameStore(() => roll);
    store.getState().newGame({ rules: 'standard', target: 25 });
    const { board, notice } = store.getState();
    expect(board).toMatchObject({ rules: 'standard', breaker, turn: breaker, player1Color: p1 });
    expect(notice).toEqual({ kind: 'break', player: breaker, wonToss: true });
    expect(striker().z).toBe(breaker === 1 ? BASELINE_Z : -BASELINE_Z);
  });

  it('plays practice by the casual rules, whatever is chosen', () => {
    store.getState().newGame({ mode: 'practice', rules: 'standard' });
    expect(store.getState().board.rules).toBe('casual');
  });

  it('starts over from scratch, even in the middle of a shot', () => {
    aimAt(0, 0);
    store.getState().shoot();
    store.getState().simulate(0.5);
    const { gameId, world } = store.getState();
    store.getState().newGame();
    const state = store.getState();
    expect(state.gameId).toBe(gameId + 1);
    expect(state.world).not.toBe(world);
    expect(state.phase).toEqual({ kind: 'placing' });
    expect(state.lastShot).toBeNull();
  });
});

describe('placing the striker', () => {
  it('slides it along the baseline, no further than its ends', () => {
    store.getState().slideStriker(0.7);
    expect(striker().x).toBe(0.7);
    store.getState().slideStriker(9);
    expect(striker().x).toBe(STRIKER_MAX_X);
    expect(striker().z).toBe(BASELINE_Z);
  });

  it("won't let the striker be played while it touches a coin", () => {
    const coin = getBody(store.getState().world, 'outer-0');
    coin.x = 0.5;
    coin.z = BASELINE_Z;
    store.getState().slideStriker(0.55);
    expect(store.getState().strikerClear).toBe(false);
    store.getState().aim({ x: 0, z: -1 });
    expect(store.getState().phase.kind).toBe('placing');

    store.getState().slideStriker(-0.5);
    expect(store.getState().strikerClear).toBe(true);
    store.getState().aim({ x: 0, z: -1 });
    expect(store.getState().phase.kind).toBe('aiming');
  });

  it('is locked while pieces are moving', () => {
    aimAt(0, 0);
    store.getState().shoot();
    const x = striker().x;
    store.getState().slideStriker(1);
    expect(striker().x).toBe(x);
  });
});

describe('aiming and shooting', () => {
  it('records the pull, capped at full power, and can be cancelled', () => {
    store.getState().aim({ x: 0, z: 5 });
    expect(store.getState().phase).toEqual({ kind: 'aiming', pull: { x: 0, z: MAX_PULL } });
    store.getState().cancelAim();
    expect(store.getState().phase).toEqual({ kind: 'placing' });
  });

  it('treats a very short pull as a change of mind', () => {
    store.getState().aim({ x: 0, z: -0.05 });
    expect(store.getState().shoot()).toBe(0);
    expect(store.getState().phase).toEqual({ kind: 'placing' });
  });

  it('sends the striker the way it was pulled, as hard as it was pulled', () => {
    store.getState().aim({ x: 0, z: -MAX_PULL / 2 });
    expect(store.getState().shoot()).toBeCloseTo(0.5);
    expect(store.getState().phase.kind).toBe('simulating');
    expect(striker().vz).toBeCloseTo(-DEFAULT_TUNING.maxShotSpeed / 2);
    expect(store.getState().lastShot?.before.moving).toBe(false);
  });

  it('ignores aiming, shooting and simulating at the wrong moments', () => {
    expect(store.getState().shoot()).toBe(0);
    expect(store.getState().simulate(1)).toEqual([]);
    aimAt(0, 0);
    store.getState().shoot();
    store.getState().aim({ x: 0, z: 1 });
    store.getState().cancelAim();
    expect(store.getState().phase.kind).toBe('simulating');
  });
});

describe('when the pieces stop', () => {
  it('passes the turn after a shot that pockets nothing', () => {
    gentleMiss();
    const state = store.getState();
    expect(state.phase).toEqual({ kind: 'placing' });
    expect(state.board.turn).toBe(2);
    expect(state.notice).toMatchObject({ kind: 'outcome', outcome: { turnPasses: true } });
    expect(striker().z).toBe(-BASELINE_Z);
    expect(state.strikerClear).toBe(true);
  });

  it('calls a foul for pocketing the striker and puts it back for the next player', () => {
    store.getState().slideStriker(STRIKER_MAX_X);
    const [px, pz] = POCKETS[3] ?? [0, 0];
    aimAt(px, pz);
    store.getState().shoot();
    playOut();
    const { notice, board } = store.getState();
    expect(notice).toMatchObject({ outcome: { fouls: ['striker-pocketed'] } });
    expect(striker().pocketed).toBe(false);
    expect(striker().z).toBe(-BASELINE_Z);
    expect(board.turn).toBe(2);
  });

  it('keeps the pieces on the board in step with the rules after a break', () => {
    aimAt(0.05, 0);
    store.getState().shoot();
    playOut();
    const { world, board } = store.getState();
    const offBoard = world.bodies.filter((body) => body.pocketed).map((body) => body.id);
    const expected = [
      ...board.pocketed.map((coin) => coin.id),
      ...(board.queen.status === 'on-board' ? [] : [QUEEN_ID]),
    ];
    expect(offBoard.sort()).toEqual(expected.sort());
  });

  it('ends a casual game when a player clears their coins after covering the queen', () => {
    rollInWinningCoin();
    const { phase, match } = store.getState();
    expect(phase).toMatchObject({ kind: 'boardOver', result: { winner: 1, points: 12 } });
    expect(match.winner).toBe(1);
  });
});

describe('a standard match', () => {
  beforeEach(() => {
    store.getState().newGame({ rules: 'standard', target: 25 });
  });

  it('scores each board and carries on with the other player breaking', () => {
    rollInWinningCoin();
    expect(store.getState().match).toMatchObject({ points: { 1: 12, 2: 0 }, winner: null });

    store.getState().nextBoard();
    const { board, phase, world, notice } = store.getState();
    expect(phase.kind).toBe('placing');
    expect(board).toMatchObject({ breaker: 2, turn: 2, player1Color: 'black', pocketed: [] });
    expect(notice).toEqual({ kind: 'break', player: 2, wonToss: false });
    expect(world.bodies.every((body) => !body.pocketed)).toBe(true);
  });

  it("won't start another board before this one is over", () => {
    const { board } = store.getState();
    store.getState().nextBoard();
    expect(store.getState().board).toBe(board);
  });
});

describe('the shot clock running out', () => {
  it('passes the turn without a shot', () => {
    store.getState().aim({ x: 0, z: -1 });
    store.getState().timeOut();
    const { board, notice, phase, turnId } = store.getState();
    expect(board.turn).toBe(2);
    expect(phase.kind).toBe('placing');
    expect(notice).toMatchObject({ kind: 'outcome', timedOut: true });
    expect(turnId).toBe(1);
  });

  it("doesn't apply in practice, or to the computer", () => {
    store.getState().newGame({ mode: 'practice' });
    store.getState().timeOut();
    expect(store.getState().notice?.kind).toBe('break');

    store.getState().newGame({ mode: 'computer' });
    store.setState({ board: { ...store.getState().board, turn: 2 } });
    store.getState().timeOut();
    expect(store.getState().board.turn).toBe(2);
  });
});

describe('replaying the last shot', () => {
  it('plays it again, then puts the board back as it was', () => {
    store.getState().replay();
    expect(store.getState().phase.kind).toBe('placing');

    gentleMiss();
    const { world } = store.getState();
    const after = JSON.stringify(world.bodies);
    store.getState().replay();
    expect(store.getState().phase.kind).toBe('replaying');
    expect(store.getState().world).not.toBe(world);
    playOut();
    expect(store.getState().world).toBe(world);
    expect(JSON.stringify(world.bodies)).toBe(after);
    expect(store.getState().board.turn).toBe(2);
  });
});

describe('practice', () => {
  it('never passes the turn, and counts the shots', () => {
    store.getState().newGame({ mode: 'practice' });
    gentleMiss();
    gentleMiss();
    expect(store.getState().board.turn).toBe(1);
    expect(store.getState().shots).toBe(2);
  });
});

describe('tuning', () => {
  it('changes how the current board plays, including the striker weight', () => {
    const tuning = { ...DEFAULT_TUNING, strikerMass: 5 };
    store.getState().setTuning(tuning);
    expect(store.getState().world.tuning).toBe(tuning);
    expect(striker().mass).toBe(5);
    store.getState().newGame();
    expect(store.getState().world.tuning).toBe(tuning);
  });
});

describe('pausing', () => {
  it('puts an aim down, and holds the player and the clock until resumed', () => {
    aimAt(0, 0);
    store.getState().pause();
    expect(store.getState()).toMatchObject({ paused: true, phase: { kind: 'placing' } });
    store.getState().slideStriker(1);
    aimAt(0, 0);
    store.getState().timeOut();
    expect(striker().x).toBe(0);
    expect(store.getState()).toMatchObject({ phase: { kind: 'placing' }, board: { turn: 1 } });

    store.getState().resume();
    aimAt(0, 0);
    expect(store.getState().phase.kind).toBe('aiming');
  });

  it('freezes a shot in flight', () => {
    aimAt(0, 0);
    store.getState().shoot();
    store.getState().simulate(0.1);
    const frozen = JSON.stringify(store.getState().world.bodies);
    store.getState().pause();
    expect(isMoving(store.getState())).toBe(false);
    expect(store.getState().simulate(1)).toEqual([]);
    expect(JSON.stringify(store.getState().world.bodies)).toBe(frozen);
    store.getState().resume();
    expect(isMoving(store.getState())).toBe(true);
  });

  it('is refused once the board is over, and cleared by a new game', () => {
    rollInWinningCoin();
    store.getState().pause();
    expect(store.getState().paused).toBe(false);
    store.getState().newGame();
    store.getState().pause();
    store.getState().newGame();
    expect(store.getState().paused).toBe(false);
  });
});

describe('a game in progress', () => {
  it('starts with the first shot and ends with the board', () => {
    expect(gameInProgress(store.getState())).toBe(false);
    gentleMiss();
    expect(gameInProgress(store.getState())).toBe(true);
    rollInWinningCoin();
    expect(gameInProgress(store.getState())).toBe(false);
  });
});

describe('celebrating a won board', () => {
  it('replays the winning shot in slow motion, then shows the result', () => {
    const coin = shootWinningCoin();
    const shotFrames = framesUntilDropped(coin);
    runWhile('simulating');
    const { phase, match } = store.getState();
    expect(phase).toMatchObject({
      kind: 'replaying',
      celebration: true,
      after: { kind: 'boardOver', result: { winner: 1 } },
    });
    expect(match.winner).toBe(1);
    expect(framesUntilDropped(coin)).toBeGreaterThan(shotFrames * 2);
    runWhile('replaying');
    expect(store.getState().phase.kind).toBe('boardOver');
  });

  it('can be skipped, leaving the board as the shot left it', () => {
    shootWinningCoin();
    runWhile('simulating');
    const { phase } = store.getState();
    if (phase.kind !== 'replaying') throw new Error('expected a celebration');
    store.getState().skipReplay();
    expect(store.getState().phase.kind).toBe('boardOver');
    expect(store.getState().world).toBe(phase.resume);
  });

  it('is left out when celebrations are off', () => {
    store.getState().setCelebrations(false);
    shootWinningCoin();
    runWhile('simulating');
    expect(store.getState().phase.kind).toBe('boardOver');
  });
});

describe('the lesson', () => {
  it('is practice with one coin lined up for a pocket', () => {
    store.getState().startLesson();
    const state = store.getState();
    expect(state).toMatchObject({ lesson: true, notice: null, settings: { mode: 'practice' } });
    expect(getBody(state.world, LESSON.coin)).toMatchObject(LESSON.spot);
    store.getState().newGame();
    expect(store.getState().lesson).toBe(false);
  });

  it.each([0.35, 0.5, 0.65, 0.8, 1])(
    'pots that coin cleanly from the end of the baseline at %f power',
    (power) => {
      store.getState().startLesson();
      store.getState().slideStriker(LESSON.strikerX);
      aimLessonShot(power);
      store.getState().shoot();
      playOut();
      const { board, notice } = store.getState();
      expect(board.pocketed.map((coin) => coin.id)).toEqual([LESSON.coin]);
      expect(notice).toMatchObject({ kind: 'outcome', outcome: { fouls: [] } });
    },
  );
});
