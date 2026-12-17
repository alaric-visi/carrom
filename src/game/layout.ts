import { BASELINE_Z, COIN_RADIUS } from './constants';
import type { CoinColor, CoinType, Player } from './types';

export const QUEEN_ID = 'queen';
export const STRIKER_ID = 'striker';

export interface CoinSpot {
  readonly id: string;
  readonly type: CoinType;
  readonly x: number;
  readonly z: number;
}

/** Centre-to-centre spacing of touching coins, with a hair's gap so none start overlapping. */
const SPACING = 2 * COIN_RADIUS + 0.002;
const SIXTH = Math.PI / 3;

const spot = (id: string, type: CoinType, radius: number, angle: number): CoinSpot => ({
  id,
  type,
  x: Math.cos(angle) * radius,
  z: Math.sin(angle) * radius,
});

/** Six coins touching the queen, alternating colours. */
const innerRing = Array.from({ length: 6 }, (_, i) =>
  spot(`inner-${i}`, i % 2 === 0 ? 'white' : 'black', SPACING, i * SIXTH),
);

/**
 * Twelve coins packed round the inner six: one behind each inner coin, in its
 * colour, and one in each gap between two. Each colour ends up in pairs.
 */
const outerRing = Array.from({ length: 12 }, (_, i) => {
  const type = i % 4 === 0 || i % 4 === 3 ? 'white' : 'black';
  const inLine = i % 2 === 0;
  return spot(`outer-${i}`, type, inLine ? 2 * SPACING : Math.sqrt(3) * SPACING, (i * SIXTH) / 2);
});

/** The starting formation: the queen in the centre of a tight hexagonal pack of 18 coins. */
export const COIN_LAYOUT: readonly CoinSpot[] = [
  { id: QUEEN_ID, type: 'queen', x: 0, z: 0 },
  ...innerRing,
  ...outerRing,
];

const typeById = new Map(COIN_LAYOUT.map((coin) => [coin.id, coin.type]));

/** The type of a coin by its id. Throws for an id that isn't a coin, which is a programming error. */
export function coinType(id: string): CoinType {
  const type = typeById.get(id);
  if (!type) throw new Error(`Unknown coin id: ${id}`);
  return type;
}

/** The colour of a white or black coin. Throws for the queen. */
export function coinColor(id: string): CoinColor {
  const type = coinType(id);
  if (type === 'queen') throw new Error('The queen has no colour');
  return type;
}

export const COINS_PER_COLOR: Readonly<Record<CoinColor, number>> = {
  white: COIN_LAYOUT.filter((coin) => coin.type === 'white').length,
  black: COIN_LAYOUT.filter((coin) => coin.type === 'black').length,
};

/** Where each player's striker sits: player 1 at +z, nearest the starting camera. */
export const baselineZ = (player: Player): number => (player === 1 ? BASELINE_Z : -BASELINE_Z);
