import { describe, expect, it } from 'vitest';
import { expectedScore, ratingChanges, START_RATING } from './rating';

const player = (rating: number, games = 50) => ({ rating, games });

describe('ratings', () => {
  it('start at 1200', () => {
    expect(START_RATING).toBe(1200);
  });

  it('give even players an even chance', () => {
    expect(expectedScore(1500, 1500)).toBe(0.5);
    expect(expectedScore(1700, 1500) + expectedScore(1500, 1700)).toBeCloseTo(1);
  });

  it('move as much each way between settled, even players', () => {
    expect(ratingChanges(player(1500), player(1500))).toEqual({ winner: 10, loser: -10 });
  });

  it('reward beating a stronger player more than a weaker one', () => {
    const upset = ratingChanges(player(1300), player(1700));
    const expected = ratingChanges(player(1700), player(1300));
    expect(upset.winner).toBeGreaterThan(expected.winner);
    expect(upset.winner).toBe(18);
    expect(expected.winner).toBe(2);
  });

  it('move faster for players still finding their level', () => {
    expect(ratingChanges(player(1200, 0), player(1200, 0))).toEqual({ winner: 16, loser: -16 });
  });

  it('always move by at least a point', () => {
    expect(ratingChanges(player(3000), player(1000))).toEqual({ winner: 1, loser: -1 });
  });

  it('never take a rating below 100', () => {
    expect(ratingChanges(player(105, 0), player(105, 0)).loser).toBe(-5);
    expect(ratingChanges(player(100, 0), player(100, 0)).loser).toBe(0);
  });
});
