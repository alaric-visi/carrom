import { otherPlayer, type Player } from '../types';
import { QUEEN_POINTS, coinsLeft, colorOf, scoreOf, type BoardState, type RuleSet } from './board';

/** Under standard rules the queen stops counting for a player once they have this many points. */
export const QUEEN_CUTOFF = 22;

export interface MatchSettings {
  readonly rules: RuleSet;
  /** Points needed to win the match, or null for a single board. Casual games are one board. */
  readonly target: number | null;
}

/** What the winner of a board earned. */
export interface BoardResult {
  readonly winner: Player;
  /** Standard: the loser's coins left on the board. Casual: the winner's own coins pocketed. */
  readonly coins: number;
  readonly queen: number;
  readonly points: number;
}

/** A match: boards played until someone reaches the target. */
export interface MatchState {
  readonly settings: MatchSettings;
  readonly points: Readonly<Record<Player, number>>;
  readonly results: readonly BoardResult[];
  /** Who broke the first board, after winning the toss. */
  readonly firstBreaker: Player;
  readonly winner: Player | null;
}

export const createMatch = (settings: MatchSettings, firstBreaker: Player = 1): MatchState => ({
  settings,
  points: { 1: 0, 2: 0 },
  results: [],
  firstBreaker,
  winner: null,
});

/** Breaking alternates from board to board. */
export const nextBreaker = (match: MatchState): Player =>
  match.results.length % 2 === 0 ? match.firstBreaker : otherPlayer(match.firstBreaker);

/**
 * Scores a finished board. Standard: a point for each of the loser's coins
 * left, and 3 for the queen if the winner covered it, unless they already
 * have 22 points. Casual: the winner's own score on the board.
 */
export function scoreBoard(board: BoardState, match: MatchState): BoardResult {
  const { winner } = board;
  if (!winner) throw new Error('The board has no winner yet');
  const coveredByWinner = board.queen.status === 'covered' && board.queen.by === winner;

  if (board.rules === 'casual') {
    const points = scoreOf(board, winner);
    const queen = coveredByWinner ? QUEEN_POINTS : 0;
    return { winner, coins: points - queen, queen, points };
  }
  const loserColor = colorOf(board.player1Color, otherPlayer(winner));
  const coins = loserColor ? coinsLeft(board.pocketed, loserColor) : 0;
  const queen = coveredByWinner && match.points[winner] < QUEEN_CUTOFF ? QUEEN_POINTS : 0;
  return { winner, coins, queen, points: coins + queen };
}

/** Adds a board's result, ending the match once the winner reaches the target. */
export function recordBoard(match: MatchState, result: BoardResult): MatchState {
  const total = match.points[result.winner] + result.points;
  const { target } = match.settings;
  return {
    ...match,
    points: { ...match.points, [result.winner]: total },
    results: [...match.results, result],
    winner: target === null || total >= target ? result.winner : null,
  };
}
