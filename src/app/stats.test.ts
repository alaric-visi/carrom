import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createGameStore } from '../state/gameStore';
import { DEFAULT_SETTINGS, type GameSettings } from '../state/settings';
import {
  EMPTY_STATS,
  addBoard,
  loadStats,
  parseStats,
  saveStats,
  startStatsRecorder,
} from './stats';

const computer = (difficulty: GameSettings['difficulty']): GameSettings => ({
  ...DEFAULT_SETTINGS,
  mode: 'computer',
  difficulty,
});

describe('parseStats', () => {
  it('reads back what was saved', () => {
    const stats = addBoard(EMPTY_STATS, computer('hard'), 1, 30);
    expect(parseStats(JSON.parse(JSON.stringify(stats)))).toEqual(stats);
  });

  it.each([null, 'text', 42, [], { versus: 'x' }])('treats %o as no stats', (value) => {
    expect(parseStats(value)).toEqual(EMPTY_STATS);
  });

  it('zeroes fields that are missing, negative, fractional or absurd', () => {
    const stats = parseStats({
      versus: { easy: { played: 3, won: 9 }, medium: { played: -1, won: 0 }, hard: null },
      twoPlayer: 2.5,
      practice: { cleared: 1e300, fewestShots: 0 },
    });
    expect(stats).toEqual({
      versus: {
        easy: { played: 3, won: 3 },
        medium: { played: 0, won: 0 },
        hard: { played: 0, won: 0 },
      },
      streak: { current: 0, best: 0 },
      twoPlayer: 0,
      online: { played: 0, won: 0 },
      practice: { cleared: 0, fewestShots: null },
    });
  });

  it('counts online boards, and wins from the seat this device played', () => {
    const online = { ...DEFAULT_SETTINGS, mode: 'online', seat: 2 } as const;
    const once = addBoard(EMPTY_STATS, online, 2, 12);
    expect(addBoard(once, online, 1, 9).online).toEqual({ played: 2, won: 1 });
  });

  it('never has a current streak longer than the best', () => {
    expect(parseStats({ streak: { current: 9, best: 4 } }).streak).toEqual({ current: 4, best: 4 });
  });
});

describe('addBoard', () => {
  it('counts boards against each difficulty, and wins by the player', () => {
    let stats = addBoard(EMPTY_STATS, computer('easy'), 1, 10);
    stats = addBoard(stats, computer('easy'), 2, 10);
    expect(stats.versus.easy).toEqual({ played: 2, won: 1 });
    expect(stats.versus.hard).toEqual({ played: 0, won: 0 });
  });

  it('keeps the current and best winning streak against the computer', () => {
    const results = [1, 1, 1, 2, 1] as const;
    const stats = results.reduce(
      (so, winner) => addBoard(so, computer('medium'), winner, 10),
      EMPTY_STATS,
    );
    expect(stats.streak).toEqual({ current: 1, best: 3 });
  });

  it('counts two-player boards and keeps the best practice clear', () => {
    let stats = addBoard(EMPTY_STATS, DEFAULT_SETTINGS, 2, 40);
    const practice = { ...DEFAULT_SETTINGS, mode: 'practice' } as const;
    stats = addBoard(addBoard(addBoard(stats, practice, 1, 30), practice, 1, 25), practice, 1, 28);
    expect(stats.twoPlayer).toBe(1);
    expect(stats.practice).toEqual({ cleared: 3, fewestShots: 25 });
  });
});

describe('saved stats', () => {
  const saved = new Map<string, string>();
  beforeEach(() => {
    vi.stubGlobal('localStorage', {
      getItem: (key: string) => saved.get(key) ?? null,
      setItem: (key: string, value: string) => saved.set(key, value),
    });
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    saved.clear();
  });

  it('survive a round trip, and corrupt data reads as none', () => {
    const stats = addBoard(EMPTY_STATS, DEFAULT_SETTINGS, 1, 5);
    saveStats(stats);
    expect(loadStats()).toEqual(stats);
    saved.set('carrom-stats', '{not json');
    expect(loadStats()).toEqual(EMPTY_STATS);
  });

  it('are added to once each time a board ends', () => {
    const store = createGameStore();
    const stop = startStatsRecorder(store);
    const result = { winner: 1, coins: 9, queen: 3, points: 12 } as const;
    const won = () => {
      const { match } = store.getState();
      store.setState({
        match: { ...match, results: [result] },
        phase: { kind: 'boardOver', result },
      });
    };
    won();
    // Replaying the winning shot and coming back to the summary doesn't count it again.
    store.setState({ shots: 2, phase: { kind: 'placing' } });
    store.setState({ phase: { kind: 'boardOver', result } });
    stop();
    store.getState().newGame();
    won();
    expect(loadStats().twoPlayer).toBe(1);
  });
});
