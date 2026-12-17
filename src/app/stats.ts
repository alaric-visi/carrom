import type { Player } from '../game/types';
import type { gameStore } from '../state/gameStore';
import type { Difficulty, GameSettings } from '../state/settings';
import { readJson, writeSetting } from './storage';

const KEY = 'carrom-stats';

export interface Tally {
  readonly played: number;
  readonly won: number;
}

/** Boards played on this device. Kept in the browser only; never sent anywhere. */
export interface Stats {
  readonly versus: Readonly<Record<Difficulty, Tally>>;
  /** Boards in a row won against the computer, now and at best. */
  readonly streak: { readonly current: number; readonly best: number };
  readonly twoPlayer: number;
  /** Boards against people online. */
  readonly online: Tally;
  readonly practice: { readonly cleared: number; readonly fewestShots: number | null };
}

export const EMPTY_STATS: Stats = {
  versus: {
    easy: { played: 0, won: 0 },
    medium: { played: 0, won: 0 },
    hard: { played: 0, won: 0 },
  },
  streak: { current: 0, best: 0 },
  twoPlayer: 0,
  online: { played: 0, won: 0 },
  practice: { cleared: 0, fewestShots: null },
};

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

/** A count, or 0 for anything that isn't one. */
const count = (value: unknown): number =>
  typeof value === 'number' && Number.isSafeInteger(value) && value >= 0 ? value : 0;

function parseTally(value: unknown): Tally {
  if (!isRecord(value)) return { played: 0, won: 0 };
  const played = count(value.played);
  return { played, won: Math.min(count(value.won), played) };
}

/** Saved stats, checked field by field: anything missing or malformed counts as zero. */
export function parseStats(value: unknown): Stats {
  if (!isRecord(value)) return EMPTY_STATS;
  const versus = isRecord(value.versus) ? value.versus : {};
  const practice = isRecord(value.practice) ? value.practice : {};
  const streak = isRecord(value.streak) ? value.streak : {};
  const fewest = count(practice.fewestShots);
  const best = count(streak.best);
  return {
    versus: {
      easy: parseTally(versus.easy),
      medium: parseTally(versus.medium),
      hard: parseTally(versus.hard),
    },
    streak: { current: Math.min(count(streak.current), best), best },
    twoPlayer: count(value.twoPlayer),
    online: parseTally(value.online),
    practice: { cleared: count(practice.cleared), fewestShots: fewest > 0 ? fewest : null },
  };
}

/** The stats with one more board added. */
export function addBoard(
  stats: Stats,
  settings: GameSettings,
  winner: Player,
  shots: number,
): Stats {
  switch (settings.mode) {
    case 'computer': {
      const tally = stats.versus[settings.difficulty];
      const won = winner === 1;
      const current = won ? stats.streak.current + 1 : 0;
      return {
        ...stats,
        streak: { current, best: Math.max(stats.streak.best, current) },
        versus: {
          ...stats.versus,
          [settings.difficulty]: {
            played: tally.played + 1,
            won: tally.won + (winner === 1 ? 1 : 0),
          },
        },
      };
    }
    case 'pass-and-play':
      return { ...stats, twoPlayer: stats.twoPlayer + 1 };
    case 'online':
      return {
        ...stats,
        online: {
          played: stats.online.played + 1,
          won: stats.online.won + (winner === settings.seat ? 1 : 0),
        },
      };
    case 'practice': {
      const best = stats.practice.fewestShots;
      return {
        ...stats,
        practice: {
          cleared: stats.practice.cleared + 1,
          fewestShots: best === null ? shots : Math.min(best, shots),
        },
      };
    }
  }
}

export const loadStats = (): Stats => readJson(KEY, parseStats);

export const saveStats = (stats: Stats): void => {
  writeSetting(KEY, JSON.stringify(stats));
};

/** Adds each finished board to the saved stats. Returns a function that stops it. */
export function startStatsRecorder(store: typeof gameStore): () => void {
  return store.subscribe((state, previous) => {
    // A board's result is added to the match exactly once, when it's won.
    if (state.match.results.length <= previous.match.results.length) return;
    const result = state.match.results.at(-1);
    if (result) saveStats(addBoard(loadStats(), state.settings, result.winner, state.shots));
  });
}
