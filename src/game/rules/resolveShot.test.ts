import { describe, expect, it } from 'vitest';
import { COIN_LAYOUT, QUEEN_ID } from '../layout';
import type { CoinColor, Player } from '../types';
import {
  createBoardState,
  scoreOf,
  type BoardState,
  type PocketedCoin,
  type QueenState,
} from './board';
import { resolveShot, type Shot } from './resolveShot';

const idsOf = (color: CoinColor) =>
  COIN_LAYOUT.filter((spot) => spot.type === color).map((spot) => spot.id);
const WHITE = idsOf('white');
const BLACK = idsOf('black');
const coin = (color: CoinColor, n: number) => (color === 'white' ? WHITE : BLACK)[n] ?? '';

/** All but the last coin of a colour, pocketed by `by`. */
const allButLast = (color: CoinColor, by: Player): PocketedCoin[] =>
  (color === 'white' ? WHITE : BLACK).slice(0, -1).map((id) => ({ id, by }));

const ON_BOARD: QueenState = { status: 'on-board' };

interface Setup {
  turn?: Player;
  player1Color?: CoinColor | null;
  pocketed?: PocketedCoin[];
  queen?: QueenState;
}

const boardWith = ({
  turn = 1,
  player1Color = 'white',
  pocketed = [],
  queen,
}: Setup = {}): BoardState =>
  Object.freeze({
    ...createBoardState(),
    turn,
    player1Color,
    pocketed: Object.freeze(pocketed),
    queen: queen ?? ON_BOARD,
  });

const shot = (pocketed: string[], strikerPocketed = false): Shot => ({ pocketed, strikerPocketed });

describe('ordinary shots (player 1 is white)', () => {
  it.each([
    { name: 'pocketing nothing passes the turn', pocketed: [], points: 0, turnPasses: true },
    {
      name: 'pocketing your own coin scores and keeps the turn',
      pocketed: [coin('white', 0)],
      points: 1,
      turnPasses: false,
    },
    {
      name: 'pocketing two of your own scores both',
      pocketed: [coin('white', 0), coin('white', 1)],
      points: 2,
      turnPasses: false,
    },
    {
      name: "pocketing only your opponent's coin passes the turn",
      pocketed: [coin('black', 0)],
      points: 0,
      turnPasses: true,
    },
    {
      name: 'pocketing one of each scores yours and keeps the turn',
      pocketed: [coin('black', 0), coin('white', 0)],
      points: 1,
      turnPasses: false,
    },
  ])('$name', ({ pocketed, points, turnPasses }) => {
    const { board, outcome } = resolveShot(boardWith(), shot(pocketed));
    expect(outcome).toMatchObject({
      fouls: [],
      points,
      turnPasses,
      queen: null,
      returned: [],
      winner: null,
    });
    expect(board.turn).toBe(turnPasses ? 2 : 1);
    expect(board.pocketed.map((c) => c.id)).toEqual(pocketed);
  });

  it("doesn't change the board it was given", () => {
    const before = boardWith({ pocketed: [{ id: coin('white', 0), by: 1 }] });
    const copy = structuredClone(before);
    resolveShot(before, shot([coin('white', 1), QUEEN_ID], true));
    expect(before).toEqual(copy);
  });
});

describe('colours', () => {
  it.each([
    { shooter: 1 as const, first: coin('black', 0), player1Color: 'black' },
    { shooter: 1 as const, first: coin('white', 0), player1Color: 'white' },
    { shooter: 2 as const, first: coin('white', 0), player1Color: 'black' },
    { shooter: 2 as const, first: coin('black', 0), player1Color: 'white' },
  ])(
    'player $shooter pocketing $first first gives player 1 $player1Color',
    ({ shooter, first, player1Color }) => {
      const { board, outcome } = resolveShot(
        boardWith({ turn: shooter, player1Color: null }),
        shot([first]),
      );
      expect(board.player1Color).toBe(player1Color);
      expect(outcome.points).toBe(1);
      expect(board.turn).toBe(shooter);
    },
  );

  it('stay unassigned when only the queen goes down', () => {
    const { board } = resolveShot(boardWith({ player1Color: null }), shot([QUEEN_ID]));
    expect(board.player1Color).toBeNull();
  });
});

describe('the queen', () => {
  it('waits for a cover when pocketed alone, and the shooter keeps the turn', () => {
    const { board, outcome } = resolveShot(boardWith(), shot([QUEEN_ID]));
    expect(board.queen).toEqual({ status: 'awaiting-cover', by: 1 });
    expect(outcome).toMatchObject({ queen: 'awaiting-cover', points: 0, turnPasses: false });
  });

  it('is covered at once when pocketed with one of your coins', () => {
    const { board, outcome } = resolveShot(boardWith(), shot([QUEEN_ID, coin('white', 0)]));
    expect(board.queen).toEqual({ status: 'covered', by: 1 });
    expect(outcome).toMatchObject({ queen: 'covered', points: 4, turnPasses: false });
  });

  it('is covered by pocketing one of your coins on the next shot', () => {
    const { board, outcome } = resolveShot(
      boardWith({ queen: { status: 'awaiting-cover', by: 1 } }),
      shot([coin('white', 0)]),
    );
    expect(board.queen).toEqual({ status: 'covered', by: 1 });
    expect(outcome).toMatchObject({ queen: 'covered', points: 4 });
  });

  it.each([
    { name: 'nothing', pocketed: [] },
    { name: "only your opponent's coin", pocketed: [coin('black', 0)] },
  ])('goes back to the centre if the cover shot pockets $name', ({ pocketed }) => {
    const { board, outcome } = resolveShot(
      boardWith({ queen: { status: 'awaiting-cover', by: 1 } }),
      shot(pocketed),
    );
    expect(board.queen).toEqual({ status: 'on-board' });
    expect(outcome).toMatchObject({ queen: 'returned', returned: [QUEEN_ID], turnPasses: true });
  });

  it('can be covered by the coin that decides the colours', () => {
    const { board } = resolveShot(
      boardWith({ player1Color: null, queen: { status: 'awaiting-cover', by: 1 } }),
      shot([coin('black', 0)]),
    );
    expect(board.player1Color).toBe('black');
    expect(board.queen).toEqual({ status: 'covered', by: 1 });
  });
});

describe('pocketing the striker', () => {
  it('is a foul that passes the turn', () => {
    const { board, outcome } = resolveShot(boardWith(), shot([], true));
    expect(outcome).toMatchObject({ fouls: ['striker-pocketed'], turnPasses: true, returned: [] });
    expect(board.turn).toBe(2);
  });

  it('returns your coins from that shot and one more as a penalty, costing a point', () => {
    const earlier = { id: coin('white', 0), by: 1 as const };
    const { board, outcome } = resolveShot(
      boardWith({ pocketed: [earlier] }),
      shot([coin('white', 1)], true),
    );
    expect(outcome.returned).toEqual([coin('white', 1), coin('white', 0)]);
    expect(outcome.points).toBe(-1);
    expect(board.pocketed).toEqual([]);
  });

  it('takes as the penalty a coin you scored rather than one your opponent pocketed', () => {
    const scored = { id: coin('white', 0), by: 1 as const };
    const theirs = { id: coin('white', 1), by: 2 as const };
    const { outcome } = resolveShot(boardWith({ pocketed: [scored, theirs] }), shot([], true));
    expect(outcome.returned).toEqual([scored.id]);
  });

  it("leaves your opponent's coins from that shot pocketed", () => {
    const { board } = resolveShot(boardWith(), shot([coin('black', 0)], true));
    expect(board.pocketed).toEqual([{ id: coin('black', 0), by: 1 }]);
  });

  it.each([
    { name: 'pocketed on the same shot', queen: undefined, pocketed: [QUEEN_ID] },
    {
      name: 'waiting for a cover',
      queen: { status: 'awaiting-cover', by: 1 } as const,
      pocketed: [],
    },
  ])('brings back the queen when it was $name', ({ queen, pocketed }) => {
    const { board, outcome } = resolveShot(boardWith({ queen }), shot(pocketed, true));
    expect(board.queen).toEqual({ status: 'on-board' });
    expect(outcome.returned).toContain(QUEEN_ID);
    expect(outcome.queen).toBe('returned');
  });
});

describe('the last coin', () => {
  it('is a foul to pocket before the queen is covered, and comes back', () => {
    const { board, outcome } = resolveShot(
      boardWith({ pocketed: allButLast('white', 1) }),
      shot([coin('white', 8)]),
    );
    expect(outcome).toMatchObject({
      fouls: ['last-coin-before-queen'],
      returned: [coin('white', 8)],
      winner: null,
      turnPasses: true,
    });
    expect(board.pocketed).toHaveLength(8);
  });

  it('wins the game once the queen is covered', () => {
    const { board, outcome } = resolveShot(
      boardWith({ pocketed: allButLast('white', 1), queen: { status: 'covered', by: 2 } }),
      shot([coin('white', 8)]),
    );
    expect(outcome.winner).toBe(1);
    expect(board.winner).toBe(1);
  });

  it('wins the game when it covers the queen on the same shot', () => {
    const { outcome } = resolveShot(
      boardWith({ pocketed: allButLast('white', 1) }),
      shot([QUEEN_ID, coin('white', 8)]),
    );
    expect(outcome).toMatchObject({ queen: 'covered', winner: 1, fouls: [] });
  });

  it('wins the game when it covers a queen pocketed on the shot before', () => {
    const { outcome } = resolveShot(
      boardWith({ pocketed: allButLast('white', 1), queen: { status: 'awaiting-cover', by: 1 } }),
      shot([coin('white', 8)]),
    );
    expect(outcome).toMatchObject({ queen: 'covered', winner: 1 });
  });

  it("of your opponent's is a foul to pocket, comes back, and doesn't win them the game", () => {
    const { board, outcome } = resolveShot(
      boardWith({ pocketed: allButLast('black', 2), queen: { status: 'covered', by: 2 } }),
      shot([coin('black', 8)]),
    );
    expect(outcome).toMatchObject({
      fouls: ['opponent-last-coin'],
      returned: [coin('black', 8)],
      winner: null,
      turnPasses: true,
    });
    expect(board.winner).toBeNull();
  });
});

describe('scores', () => {
  it('give nobody a point for a coin pocketed by the wrong player', () => {
    const board = boardWith({ pocketed: [{ id: coin('white', 0), by: 2 }] });
    expect(scoreOf(board, 1)).toBe(0);
    expect(scoreOf(board, 2)).toBe(0);
  });

  it('add the queen to whoever covered it', () => {
    const board = boardWith({
      pocketed: [{ id: coin('black', 0), by: 2 }],
      queen: { status: 'covered', by: 2 },
    });
    expect(scoreOf(board, 2)).toBe(4);
  });

  it('are zero before colours are decided', () => {
    expect(scoreOf(boardWith({ player1Color: null }), 1)).toBe(0);
  });
});
