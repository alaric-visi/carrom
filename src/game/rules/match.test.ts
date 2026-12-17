import { describe, expect, it } from 'vitest';
import { COIN_LAYOUT, QUEEN_ID } from '../layout';
import { createBoardState, type BoardState } from './board';
import { createMatch, nextBreaker, recordBoard, scoreBoard, type MatchState } from './match';
import { resolvePracticeShot } from './practice';

const BLACK = COIN_LAYOUT.filter((spot) => spot.type === 'black').map((spot) => spot.id);
const WHITE = COIN_LAYOUT.filter((spot) => spot.type === 'white').map((spot) => spot.id);

/** A standard board player 1 (white) has just won, with `blackLeft` black coins still on it. */
const wonBoard = (blackLeft: number, queenBy: 1 | 2 = 1): BoardState => ({
  ...createBoardState('standard', 1),
  pocketed: [
    ...WHITE.map((id) => ({ id, by: 1 as const })),
    ...BLACK.slice(blackLeft).map((id) => ({ id, by: 2 as const })),
  ],
  queen: { status: 'covered', by: queenBy },
  winner: 1,
});

const toTwentyFive = (): MatchState => createMatch({ rules: 'standard', target: 25 });

describe('scoring a standard board', () => {
  it("gives the winner a point per opponent's coin left, plus 3 for the queen they covered", () => {
    expect(scoreBoard(wonBoard(4), toTwentyFive())).toEqual({
      winner: 1,
      coins: 4,
      queen: 3,
      points: 7,
    });
  });

  it("doesn't give the queen to a winner who didn't cover it", () => {
    expect(scoreBoard(wonBoard(4, 2), toTwentyFive()).queen).toBe(0);
  });

  it('stops counting the queen once the winner has 22 points', () => {
    const match = { ...toTwentyFive(), points: { 1: 22, 2: 0 } };
    expect(scoreBoard(wonBoard(2), match)).toMatchObject({ queen: 0, points: 2 });
  });

  it('refuses a board nobody has won yet', () => {
    expect(() => scoreBoard(createBoardState('standard'), toTwentyFive())).toThrow(/no winner/);
  });
});

describe('scoring a casual board', () => {
  it('gives the winner their own score on the board', () => {
    const board: BoardState = {
      ...createBoardState('casual'),
      player1Color: 'white',
      pocketed: WHITE.map((id) => ({ id, by: 1 as const })),
      queen: { status: 'covered', by: 1 },
      winner: 1,
    };
    const match = createMatch({ rules: 'casual', target: null });
    expect(scoreBoard(board, match)).toEqual({ winner: 1, coins: 9, queen: 3, points: 12 });
  });
});

describe('a match', () => {
  it('carries on until someone reaches the target', () => {
    let match = recordBoard(toTwentyFive(), { winner: 2, coins: 9, queen: 3, points: 12 });
    expect(match).toMatchObject({ points: { 1: 0, 2: 12 }, winner: null });
    match = recordBoard(match, { winner: 2, coins: 10, queen: 3, points: 13 });
    expect(match).toMatchObject({ points: { 1: 0, 2: 25 }, winner: 2 });
    expect(match.results).toHaveLength(2);
  });

  it('ends after one board when there is no target', () => {
    const single = createMatch({ rules: 'standard', target: null });
    expect(recordBoard(single, { winner: 1, coins: 1, queen: 0, points: 1 }).winner).toBe(1);
  });

  it('alternates the break, starting with the toss winner', () => {
    let match = createMatch({ rules: 'standard', target: 25 }, 2);
    expect(nextBreaker(match)).toBe(2);
    match = recordBoard(match, { winner: 2, coins: 1, queen: 0, points: 1 });
    expect(nextBreaker(match)).toBe(1);
  });
});

describe('practice', () => {
  it('keeps everything pocketed and never passes the turn', () => {
    const { board, outcome } = resolvePracticeShot(createBoardState(), {
      pocketed: [WHITE[0] ?? '', QUEEN_ID],
      strikerPocketed: true,
    });
    expect(outcome).toMatchObject({ turnPasses: false, returned: [], fouls: ['striker-pocketed'] });
    expect(board.pocketed).toHaveLength(1);
    expect(board.queen.status).toBe('covered');
  });

  it('ends when the board is empty', () => {
    const everything = COIN_LAYOUT.map((spot) => spot.id);
    const { outcome } = resolvePracticeShot(createBoardState(), {
      pocketed: everything,
      strikerPocketed: false,
    });
    expect(outcome.winner).toBe(1);
  });
});
