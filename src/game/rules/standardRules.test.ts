import { describe, expect, it } from 'vitest';
import { COIN_LAYOUT, QUEEN_ID } from '../layout';
import type { CoinColor, Player } from '../types';
import { createBoardState, type BoardState, type PocketedCoin, type QueenState } from './board';
import { resolveShot, type Shot } from './resolveShot';

const idsOf = (color: CoinColor) =>
  COIN_LAYOUT.filter((spot) => spot.type === color).map((spot) => spot.id);
const WHITE = idsOf('white');
const BLACK = idsOf('black');
const white = (n: number) => WHITE[n] ?? '';
const black = (n: number) => BLACK[n] ?? '';

interface Setup {
  breaker?: Player;
  turn?: Player;
  pocketed?: PocketedCoin[];
  queen?: QueenState;
  dues?: Record<Player, number>;
}

const ON_BOARD: QueenState = { status: 'on-board' };

/** A standard-rules board. Player 1 broke, so plays white, unless `breaker` says otherwise. */
const boardWith = ({ breaker = 1, turn, pocketed = [], queen, dues }: Setup = {}): BoardState =>
  Object.freeze({
    ...createBoardState('standard', breaker),
    turn: turn ?? breaker,
    pocketed: Object.freeze(pocketed),
    queen: queen ?? ON_BOARD,
    dues: dues ?? { 1: 0, 2: 0 },
  });

const shot = (pocketed: string[], strikerPocketed = false): Shot => ({ pocketed, strikerPocketed });

describe('standard rules: colours', () => {
  it('give white to whoever breaks, from the start', () => {
    expect(createBoardState('standard', 1)).toMatchObject({ player1Color: 'white', turn: 1 });
    expect(createBoardState('standard', 2)).toMatchObject({ player1Color: 'black', turn: 2 });
  });

  it("don't change when the first coin pocketed is the opponent's", () => {
    const { board, outcome } = resolveShot(boardWith(), shot([black(0)]));
    expect(board.player1Color).toBe('white');
    expect(outcome.turnPasses).toBe(true);
  });
});

describe('standard rules: the queen', () => {
  it('goes back if pocketed before any of your own coins', () => {
    const { board, outcome } = resolveShot(boardWith(), shot([QUEEN_ID]));
    expect(outcome).toMatchObject({ queen: 'too-early', returned: [QUEEN_ID], turnPasses: true });
    expect(board.queen.status).toBe('on-board');
  });

  it('is covered at once when it goes down with your first coin', () => {
    const { outcome } = resolveShot(boardWith(), shot([QUEEN_ID, white(0)]));
    expect(outcome).toMatchObject({ queen: 'covered', turnPasses: false });
  });

  it('waits for a cover once you have a coin down', () => {
    const board = boardWith({ pocketed: [{ id: white(0), by: 1 }] });
    expect(resolveShot(board, shot([QUEEN_ID])).outcome).toMatchObject({
      queen: 'awaiting-cover',
      turnPasses: false,
    });
  });
});

describe('standard rules: penalties', () => {
  it('take back one of your coins for pocketing the striker', () => {
    const board = boardWith({ pocketed: [{ id: white(0), by: 1 }] });
    const { board: next, outcome } = resolveShot(board, shot([], true));
    expect(outcome).toMatchObject({ penalty: 'returned', returned: [white(0)], turnPasses: true });
    expect(next.pocketed).toEqual([]);
  });

  it('are owed when you have no coin to give back', () => {
    const { board, outcome } = resolveShot(boardWith(), shot([], true));
    expect(outcome.penalty).toBe('owed');
    expect(board.dues).toEqual({ 1: 1, 2: 0 });
  });

  it('are paid off with the next coins you pocket, and you still keep the turn', () => {
    const board = boardWith({ dues: { 1: 1, 2: 0 } });
    const { board: next, outcome } = resolveShot(board, shot([white(0), white(1)]));
    expect(outcome).toMatchObject({
      duesPaid: 1,
      coins: 1,
      returned: [white(1)],
      turnPasses: false,
    });
    expect(next.dues).toEqual({ 1: 0, 2: 0 });
    expect(next.pocketed).toEqual([{ id: white(0), by: 1 }]);
  });

  it("also apply to pocketing your opponent's last coin", () => {
    const board = boardWith({
      pocketed: [
        ...BLACK.slice(0, -1).map((id) => ({ id, by: 2 as const })),
        { id: white(0), by: 1 },
      ],
    });
    const { outcome } = resolveShot(board, shot([black(8)]));
    expect(outcome).toMatchObject({
      fouls: ['opponent-last-coin'],
      penalty: 'returned',
      returned: [black(8), white(0)],
    });
  });

  it('also apply to pocketing your last coin before the queen is covered', () => {
    const board = boardWith({ pocketed: WHITE.slice(0, -1).map((id) => ({ id, by: 1 as const })) });
    const { board: next, outcome } = resolveShot(board, shot([white(8)]));
    expect(outcome).toMatchObject({ fouls: ['last-coin-before-queen'], penalty: 'returned' });
    expect(outcome.returned).toHaveLength(2);
    expect(next.pocketed).toHaveLength(7);
  });

  it('are taken only once for a shot with two fouls', () => {
    const board = boardWith({
      pocketed: [
        ...BLACK.slice(0, -1).map((id) => ({ id, by: 2 as const })),
        { id: white(0), by: 1 },
        { id: white(1), by: 1 },
      ],
    });
    const { outcome } = resolveShot(board, shot([black(8)], true));
    expect(outcome.fouls).toEqual(['striker-pocketed', 'opponent-last-coin']);
    expect(outcome.returned).toEqual([white(1), black(8)]);
  });
});

describe('standard rules: winning a board', () => {
  it('needs your last coin down with the queen covered and nothing owed', () => {
    const pocketed = WHITE.slice(0, -1).map((id) => ({ id, by: 1 as const }));
    const queen = { status: 'covered', by: 2 } as const;
    expect(resolveShot(boardWith({ pocketed, queen }), shot([white(8)])).outcome.winner).toBe(1);

    const owing = boardWith({ pocketed, queen, dues: { 1: 1, 2: 0 } });
    expect(resolveShot(owing, shot([white(8)])).outcome).toMatchObject({
      winner: null,
      duesPaid: 1,
    });
  });
});
