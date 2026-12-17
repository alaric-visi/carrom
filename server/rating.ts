/**
 * Elo ratings for rated games. Everyone starts at 1200. A win against a
 * stronger player gains more than one against a weaker one, and the first
 * games move a rating faster, so new players find their level quickly.
 */
export const START_RATING = 1200;
const FLOOR = 100;
/** Games after which a rating settles down. */
const SETTLING_GAMES = 30;

export interface Rated {
  readonly rating: number;
  readonly games: number;
}

const kFactor = (player: Rated): number => (player.games < SETTLING_GAMES ? 32 : 20);

/** The chance `player` beats `opponent`, by their ratings. */
export const expectedScore = (player: number, opponent: number): number =>
  1 / (1 + 10 ** ((opponent - player) / 400));

/** How much each player's rating changes when `winner` beats `loser`. */
export function ratingChanges(winner: Rated, loser: Rated): { winner: number; loser: number } {
  const expected = expectedScore(winner.rating, loser.rating);
  const gain = Math.max(1, Math.round(kFactor(winner) * (1 - expected)));
  const loss = Math.max(1, Math.round(kFactor(loser) * (1 - expected)));
  return { winner: gain, loser: 0 - Math.min(loss, loser.rating - FLOOR) };
}
