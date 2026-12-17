import { COIN_LAYOUT, QUEEN_ID } from '../layout';
import type { BoardState } from './board';
import type { Shot, ShotOutcome } from './resolveShot';

/**
 * Practice: one player and no opponent. Everything you pocket stays down,
 * the striker just comes back, and the board is done when it's empty.
 */
export function resolvePracticeShot(
  board: BoardState,
  shot: Shot,
): { board: BoardState; outcome: ShotOutcome } {
  const coins = shot.pocketed.filter((id) => id !== QUEEN_ID);
  const queenDown = shot.pocketed.includes(QUEEN_ID);
  const pocketed = [...board.pocketed, ...coins.map((id) => ({ id, by: board.turn }))];
  const queen = queenDown ? ({ status: 'covered', by: board.turn } as const) : board.queen;
  const cleared = pocketed.length === COIN_LAYOUT.length - 1 && queen.status === 'covered';
  const winner = cleared ? board.turn : null;

  return {
    board: { ...board, pocketed, queen, winner },
    outcome: {
      shooter: board.turn,
      fouls: shot.strikerPocketed ? ['striker-pocketed'] : [],
      points: coins.length + (queenDown ? 3 : 0),
      coins: coins.length,
      queen: queenDown ? 'covered' : null,
      penalty: null,
      duesPaid: 0,
      returned: [],
      turnPasses: false,
      winner,
    },
  };
}
