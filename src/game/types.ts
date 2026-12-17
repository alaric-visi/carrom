export type Player = 1 | 2;
export type CoinColor = 'white' | 'black';
export type CoinType = CoinColor | 'queen';

/** A board position: x across the board, z towards player 1. */
export interface Vec2 {
  readonly x: number;
  readonly z: number;
}

export const otherPlayer = (player: Player): Player => (player === 1 ? 2 : 1);
export const otherColor = (color: CoinColor): CoinColor => (color === 'white' ? 'black' : 'white');
