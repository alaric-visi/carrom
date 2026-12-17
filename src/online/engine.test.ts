import { describe, expect, it } from 'vitest';
import { MAX_PULL, STRIKER_MAX_X } from '../game/constants';
import { STRIKER_ID } from '../game/layout';
import { getBody, placeBody } from '../game/physics/world';
import { createGameStore } from '../state/gameStore';
import {
  newTable,
  nextBoard,
  onlineSettings,
  playShot,
  snapshot,
  tidyOptions,
  timeOut,
  type OnlineOptions,
} from './engine';

const CASUAL: OnlineOptions = { rules: 'casual', target: null, shotClock: 30 };
const STANDARD: OnlineOptions = { rules: 'standard', target: 25, shotClock: 15 };
/** Straight up the board at full power: the break. */
const BREAK = { x: 0, z: -MAX_PULL };

describe('online options', () => {
  it('always plays casual games as one board', () => {
    expect(tidyOptions({ ...CASUAL, target: 29 })).toEqual(CASUAL);
    expect(tidyOptions(STANDARD)).toEqual(STANDARD);
  });

  it('gives each seat its own settings for the same game', () => {
    expect(onlineSettings(STANDARD, 2)).toMatchObject({
      mode: 'online',
      seat: 2,
      rules: 'standard',
      target: 25,
      shotClock: 15,
    });
  });
});

describe('newTable', () => {
  it('starts at turn 0 with every piece on the board', () => {
    const table = newTable(CASUAL, () => 0.5);
    const shown = snapshot(table);
    expect(shown).toMatchObject({ turn: 0, game: 0, shots: 0, result: null });
    expect(shown.pieces).toHaveLength(20);
    expect(shown.pieces.every((piece) => !piece.pocketed)).toBe(true);
  });

  it('numbers a rematch on from the match before', () => {
    const table = newTable(STANDARD, () => 0.5, { turn: 41, game: 2 });
    expect(table.turn).toBe(42);
    expect(table.game).toBe(3);
  });

  it('lets the toss decide who breaks under standard rules', () => {
    expect(newTable(STANDARD, () => 0.9).board.turn).not.toBe(
      newTable(STANDARD, () => 0.1).board.turn,
    );
  });
});

describe('playShot', () => {
  it('plays a legal shot and moves to the next turn', () => {
    const table = newTable(CASUAL, () => 0.5);
    const played = playShot(table, 1, 0, 0, BREAK);
    if (!played.ok) throw new Error(played.error);
    expect(played.shot).toMatchObject({ by: 1, turn: 0, x: 0, pull: BREAK });
    expect(played.shot.seconds).toBeGreaterThan(0);
    expect(played.shot.pocketed).not.toContain(STRIKER_ID);
    expect(table.turn).toBe(1);
    expect(table.shots).toBe(1);
  });

  it('refuses a shot out of turn', () => {
    const table = newTable(CASUAL, () => 0.5);
    expect(playShot(table, 2, 0, 0, BREAK)).toEqual({ ok: false, error: 'not-your-turn' });
  });

  it('refuses a shot for a turn that has gone', () => {
    const table = newTable(CASUAL, () => 0.5);
    timeOut(table);
    expect(playShot(table, 2, 0, 0, BREAK)).toEqual({ ok: false, error: 'stale' });
  });

  it.each([
    ['off the baseline', STRIKER_MAX_X + 0.01, BREAK],
    ['from nowhere', Number.NaN, BREAK],
    ['with no pull', 0, { x: 0, z: 0 }],
    ['pulled too far', 0, { x: 0, z: -MAX_PULL * 1.01 }],
    ['pulled by nothing', 0, { x: Number.NaN, z: -1 }],
  ])('refuses a shot %s', (_, x, pull) => {
    const table = newTable(CASUAL, () => 0.5);
    expect(playShot(table, 1, 0, x, pull)).toEqual({ ok: false, error: 'bad-shot' });
    expect(table.turn).toBe(0);
  });

  it('refuses a striker placed on a coin', () => {
    const table = newTable(CASUAL, () => 0.5);
    const striker = getBody(table.world, STRIKER_ID);
    const coin = table.world.bodies.find((body) => body.id !== STRIKER_ID);
    if (!coin) throw new Error('No coins');
    placeBody(coin, { x: 0.5, z: striker.z });
    expect(playShot(table, 1, 0, 0.5, BREAK)).toEqual({ ok: false, error: 'blocked' });
  });

  it('refuses every shot once the board is over', () => {
    const table = newTable(CASUAL, () => 0.5);
    table.result = { winner: 1, coins: 9, queen: 0, points: 9 };
    expect(playShot(table, 1, 0, 0, BREAK)).toEqual({ ok: false, error: 'not-now' });
    expect(timeOut(table)).toBeNull();
  });
});

describe('the same shot on a device and on the server', () => {
  it('ends with every piece in exactly the same place', () => {
    const table = newTable(STANDARD, () => 0.5);
    const breaker = table.board.turn;
    const store = createGameStore(() => 0.5);
    store.getState().showTable(onlineSettings(STANDARD, breaker), snapshot(table), null, true);

    // A slightly off-centre break, so the coins scatter every which way,
    // from whichever baseline the toss gave.
    const up = -Math.sign(getBody(table.world, STRIKER_ID).z);
    const x = 0.037;
    const pull = { x: 0.03 * up, z: 1.19 * up };
    expect(store.getState().strikeFrom(x, pull)).toBeGreaterThan(0);
    for (let frame = 0; frame < 10_000 && !store.getState().awaitingResult; frame++) {
      store.getState().simulate(1 / 60);
    }
    const played = playShot(table, breaker, 0, x, pull);
    if (!played.ok) throw new Error(played.error);

    expect(store.getState().awaitingResult).toBe(true);
    // Exactly equal, not close: the two must never drift apart. (The striker
    // differs: the server has already put it back on the next baseline.)
    const coins = (pieces: readonly { id: string; x: number; z: number; pocketed: boolean }[]) =>
      pieces
        .filter((piece) => piece.id !== STRIKER_ID)
        .map(({ id, x, z, pocketed }) => ({ id, x, z, pocketed }));
    const shown = snapshot(table);
    expect(coins(store.getState().world.bodies)).toEqual(coins(shown.pieces));
    expect(played.shot.pocketed.length).toBeGreaterThan(0);

    // Then the server's ruling takes over, and the two tables are the same.
    store.getState().settleFromServer(shown, played.shot.outcome, false, played.shot.pocketed);
    const state = store.getState();
    expect(state.awaitingResult).toBe(false);
    expect(state.turnId).toBe(shown.turn);
    expect(state.board).toEqual(shown.board);
    expect(state.world.bodies.map(({ id, x, z, pocketed }) => ({ id, x, z, pocketed }))).toEqual(
      shown.pieces,
    );
  });
});

describe('timeOut', () => {
  it('passes the turn and moves on', () => {
    const table = newTable(CASUAL, () => 0.5);
    const outcome = timeOut(table);
    expect(outcome?.turnPasses).toBe(true);
    expect(table.board.turn).toBe(2);
    expect(table.turn).toBe(1);
    expect(table.shots).toBe(0);
  });
});

describe('nextBoard', () => {
  it('has nothing to start while a board is being played', () => {
    expect(nextBoard(newTable(STANDARD, () => 0.5))).toBe(false);
  });

  it('starts a fresh board of a match that goes on', () => {
    const table = newTable(STANDARD, () => 0.5);
    playShot(table, table.board.turn, 0, 0, BREAK);
    table.result = { winner: 1, coins: 3, queen: 0, points: 3 };
    expect(nextBoard(table)).toBe(true);
    expect(table.result).toBeNull();
    expect(table.shots).toBe(0);
    expect(table.turn).toBe(2);
    expect(snapshot(table).pieces.every((piece) => !piece.pocketed)).toBe(true);
  });

  it('has no next board once the match is won', () => {
    const table = newTable(STANDARD, () => 0.5);
    table.result = { winner: 1, coins: 9, queen: 3, points: 25 };
    table.match = { ...table.match, winner: 1 };
    expect(nextBoard(table)).toBe(false);
  });
});
