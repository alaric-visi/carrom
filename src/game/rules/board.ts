import { COINS_PER_COLOR, coinType } from '../layout';
import { otherColor, type CoinColor, type Player } from '../types';

/**
 * Casual: the first coin pocketed decides the colours, and you score a point
 * for each of your coins and 3 for the queen. Standard (ICF-style): the
 * breaker plays white, the queen needs one of your coins down first, every
 * foul costs a penalty coin, and boards are scored towards a match total.
 */
export type RuleSet = 'casual' | 'standard';

/** Points for covering the queen. */
export const QUEEN_POINTS = 3;

export interface PocketedCoin {
  readonly id: string;
  readonly by: Player;
}

export type QueenState =
  | { readonly status: 'on-board' }
  /** Pocketed, but only counts once the same player pockets one of their own coins. */
  | { readonly status: 'awaiting-cover'; readonly by: Player }
  | { readonly status: 'covered'; readonly by: Player };

/**
 * One board: play from the break until someone clears their coins. Scores
 * are worked out from it, never stored.
 */
export interface BoardState {
  readonly rules: RuleSet;
  /** Who broke. Under standard rules they play white. */
  readonly breaker: Player;
  readonly turn: Player;
  /** Under casual rules, unset until the first coin is pocketed; the shooter then takes that colour. */
  readonly player1Color: CoinColor | null;
  /** Coins (not the queen) off the board, in the order they went down. */
  readonly pocketed: readonly PocketedCoin[];
  readonly queen: QueenState;
  /** Penalty coins owed for fouls made before the player had a coin to give back (standard rules). */
  readonly dues: Readonly<Record<Player, number>>;
  readonly winner: Player | null;
}

export const createBoardState = (rules: RuleSet = 'casual', breaker: Player = 1): BoardState => ({
  rules,
  breaker,
  turn: breaker,
  player1Color: rules === 'standard' ? (breaker === 1 ? 'white' : 'black') : null,
  pocketed: [],
  queen: { status: 'on-board' },
  dues: { 1: 0, 2: 0 },
  winner: null,
});

export function colorOf(player1Color: CoinColor | null, player: Player): CoinColor | null {
  if (!player1Color) return null;
  return player === 1 ? player1Color : otherColor(player1Color);
}

/** Coins of `color` still on the board. */
export const coinsLeft = (pocketed: readonly PocketedCoin[], color: CoinColor): number =>
  COINS_PER_COLOR[color] - pocketed.filter((coin) => coinType(coin.id) === color).length;

/**
 * A player's score on this board under casual rules: 1 for each of their own
 * coins they pocketed, plus the queen if they covered it.
 */
export function scoreOf(board: BoardState, player: Player): number {
  const own = colorOf(board.player1Color, player);
  const coins = board.pocketed.filter(
    (coin) => coin.by === player && coinType(coin.id) === own,
  ).length;
  const queen = board.queen.status === 'covered' && board.queen.by === player ? QUEEN_POINTS : 0;
  return coins + queen;
}
