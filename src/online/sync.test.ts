import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MAX_PULL } from '../game/constants';
import { STRIKER_ID } from '../game/layout';
import { getBody } from '../game/physics/world';
import type { Player } from '../game/types';
import { createGameStore } from '../state/gameStore';
import {
  newTable,
  onlineSettings,
  playShot,
  snapshot,
  timeOut,
  type OnlineOptions,
  type Table,
} from './engine';
import type { ServerMessage } from './protocol';
import { TableSync } from './sync';

type Store = ReturnType<typeof createGameStore>;
type Ruling = Extract<ServerMessage, { type: 'shot' | 'timeout' }>;

const CASUAL: OnlineOptions = { rules: 'casual', target: null, shotClock: 30 };
/** Long enough for the opponent's slide, draw and pause before their shot. */
const SHOW_MS = 1500;

let store: Store;
let table: Table;
let sync: TableSync;
let strikes: number[];
let hidden: boolean;

/** This device plays seat `seat`; player 1 breaks. */
function setUp(seat: Player) {
  store = createGameStore(() => 0.5);
  table = newTable(CASUAL, () => 0.5);
  strikes = [];
  hidden = false;
  sync = new TableSync(store, {
    onStrike: (power) => strikes.push(power),
    hidden: () => hidden,
  });
  sync.table(
    {
      type: 'table',
      table: snapshot(table),
      clock: 32_500,
      start: true,
      opponent: 'here',
      players: { 1: null, 2: null },
      rated: false,
    },
    onlineSettings(CASUAL, seat),
    true,
  );
}

/** The server's ruling on a shot by whoever's turn it is. */
function serverShot(x: number, pull: { x: number; z: number }): Ruling {
  const played = playShot(table, table.board.turn, table.turn, x, pull);
  if (!played.ok) throw new Error(played.error);
  return { type: 'shot', ...played.shot, table: snapshot(table), clock: 31_000 };
}

/** Straight up the board from this turn's baseline. */
function upBoard(power: number) {
  const z = getBody(table.world, STRIKER_ID).z;
  return { x: 0, z: -Math.sign(z) * MAX_PULL * power };
}

function runFrames(frames = 10_000) {
  for (let frame = 0; frame < frames && store.getState().phase.kind === 'simulating'; frame++) {
    if (store.getState().awaitingResult) return;
    store.getState().simulate(1 / 60);
  }
}

const coins = () =>
  store.getState().world.bodies.map(({ id, x, z, pocketed }) => ({ id, x, z, pocketed }));

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  sync.stop();
  vi.useRealTimers();
});

describe('showing the table', () => {
  it('starts a new game from the server table', () => {
    setUp(2);
    const state = store.getState();
    expect(state.settings).toMatchObject({ mode: 'online', seat: 2 });
    expect(state.phase.kind).toBe('placing');
    expect(state.turnId).toBe(0);
    expect(state.notice).toMatchObject({ kind: 'break', player: 1, wonToss: false });
    expect(coins()).toEqual(snapshot(table).pieces);
  });

  it('says who won the toss at the start of a standard match', () => {
    store = createGameStore(() => 0.5);
    sync = new TableSync(store, { onStrike: vi.fn(), hidden: () => false });
    const standard = newTable({ rules: 'standard', target: 25, shotClock: 15 }, () => 0.5);
    sync.table(
      {
        type: 'table',
        table: snapshot(standard),
        clock: 0,
        start: true,
        opponent: 'here',
        players: { 1: null, 2: null },
        rated: false,
      },
      onlineSettings({ rules: 'standard', target: 25, shotClock: 15 }, 1),
      true,
    );
    expect(store.getState().notice).toMatchObject({ kind: 'break', wonToss: true });
  });

  it('shows no notice for a table that is not a new start', () => {
    setUp(1);
    sync.table(
      {
        type: 'table',
        table: snapshot(table),
        clock: 0,
        start: false,
        opponent: 'away',
        players: { 1: null, 2: null },
        rated: false,
      },
      onlineSettings(CASUAL, 1),
      false,
    );
    expect(store.getState().notice).toBeNull();
  });
});

describe("this player's own shots", () => {
  it('plays the shot here, then shows the ruling once the pieces stop', () => {
    setUp(1);
    store.getState().aim(upBoard(1));
    store.getState().shoot();
    const ruling = serverShot(0, upBoard(1));
    sync.ruling(ruling);
    // Still moving here: the ruling waits.
    expect(store.getState().turnId).toBe(0);
    runFrames();
    expect(store.getState().awaitingResult).toBe(false);
    expect(store.getState().turnId).toBe(1);
    expect(coins()).toEqual(ruling.table.pieces);
    expect(strikes).toEqual([]);
  });

  it('jumps to the ruling if the shot here falls well behind', () => {
    setUp(1);
    store.getState().aim(upBoard(1));
    store.getState().shoot();
    const ruling = serverShot(0, upBoard(1));
    sync.ruling(ruling);
    runFrames(5);
    expect(store.getState().phase.kind).toBe('simulating');
    vi.advanceTimersByTime(ruling.type === 'shot' ? ruling.seconds * 1000 + 3000 : 0);
    expect(store.getState().turnId).toBe(1);
    expect(coins()).toEqual(ruling.table.pieces);
  });

  it('settles straight away if the ruling arrives after the pieces stopped', () => {
    setUp(1);
    store.getState().aim(upBoard(0.4));
    store.getState().shoot();
    runFrames();
    expect(store.getState().awaitingResult).toBe(true);
    sync.ruling(serverShot(0, upBoard(0.4)));
    expect(store.getState().turnId).toBe(1);
  });
});

describe("the opponent's shots", () => {
  it('slides and aims as they did, then strikes exactly as they did', () => {
    setUp(2);
    const ruling = serverShot(0.4, { x: 0.05, z: -MAX_PULL * 0.8 });
    sync.ruling(ruling);
    vi.advanceTimersByTime(400);
    expect(getBody(store.getState().world, STRIKER_ID).x).toBeCloseTo(0.4);
    vi.advanceTimersByTime(300);
    expect(store.getState().phase.kind).toBe('aiming');
    expect(sync.strikingFromServer).toBe(false);
    vi.advanceTimersByTime(SHOW_MS);
    expect(store.getState().phase.kind).toBe('simulating');
    expect(strikes).toHaveLength(1);
    expect(strikes[0]).toBeGreaterThan(0);
    expect(store.getState().lastShot?.pull).toEqual(ruling.type === 'shot' ? ruling.pull : null);

    runFrames();
    expect(store.getState().turnId).toBe(1);
    expect(coins()).toEqual(ruling.table.pieces);
  });

  it('shows rulings one after another, in order', () => {
    setUp(2);
    const first = serverShot(0, upBoard(0.3));
    const outcome = timeOut(table);
    if (!outcome) throw new Error('No time-out');
    const second: Ruling = {
      type: 'timeout',
      turn: 1,
      outcome,
      table: snapshot(table),
      clock: 30_000,
    };
    sync.ruling(first);
    sync.ruling(second);
    vi.advanceTimersByTime(SHOW_MS);
    runFrames();
    expect(store.getState().turnId).toBe(2);
    expect(coins()).toEqual(second.table.pieces);
  });

  it('shows the result at once on a page no one is looking at', () => {
    setUp(2);
    hidden = true;
    const ruling = serverShot(0, upBoard(1));
    sync.ruling(ruling);
    expect(store.getState().turnId).toBe(1);
    expect(strikes).toEqual([]);
  });

  it('shows a time-out at once', () => {
    setUp(2);
    const outcome = timeOut(table);
    if (!outcome) throw new Error('No time-out');
    sync.ruling({ type: 'timeout', turn: 0, outcome, table: snapshot(table), clock: 32_500 });
    expect(store.getState().turnId).toBe(1);
    expect(store.getState().board.turn).toBe(2);
  });

  it('catches up if a ruling went missing', () => {
    setUp(2);
    serverShot(0, upBoard(0.3));
    timeOut(table);
    const outcome = timeOut(table);
    if (!outcome) throw new Error('No time-out');
    const later = serverShot(0, upBoard(0.3));
    sync.ruling(later);
    expect(store.getState().turnId).toBe(later.table.turn);
    expect(coins()).toEqual(later.table.pieces);
  });

  it('ignores a ruling it has already moved past', () => {
    setUp(2);
    const ruling = serverShot(0, upBoard(0.3));
    sync.table(
      {
        type: 'table',
        table: snapshot(table),
        clock: 0,
        start: false,
        opponent: 'here',
        players: { 1: null, 2: null },
        rated: false,
      },
      onlineSettings(CASUAL, 2),
      false,
    );
    sync.ruling(ruling);
    vi.advanceTimersByTime(SHOW_MS);
    expect(strikes).toEqual([]);
    expect(store.getState().phase.kind).toBe('placing');
  });

  it('drops a shot being shown when a new table arrives', () => {
    setUp(2);
    sync.ruling(serverShot(0, upBoard(0.3)));
    vi.advanceTimersByTime(200);
    sync.table(
      {
        type: 'table',
        table: snapshot(table),
        clock: 0,
        start: false,
        opponent: 'here',
        players: { 1: null, 2: null },
        rated: false,
      },
      onlineSettings(CASUAL, 2),
      false,
    );
    vi.advanceTimersByTime(SHOW_MS);
    expect(strikes).toEqual([]);
  });

  it('settles at once whatever the board is doing otherwise', () => {
    setUp(2);
    const ruling = serverShot(0, upBoard(0.3));
    store.setState({
      phase: { kind: 'boardOver', result: { winner: 1, coins: 9, queen: 3, points: 12 } },
    });
    sync.ruling(ruling);
    expect(store.getState().turnId).toBe(1);
  });
});
