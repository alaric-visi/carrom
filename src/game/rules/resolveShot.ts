import { QUEEN_ID, coinColor, coinType } from '../layout';
import { otherColor, otherPlayer, type CoinColor, type Player } from '../types';
import {
  coinsLeft,
  colorOf,
  scoreOf,
  type BoardState,
  type PocketedCoin,
  type QueenState,
} from './board';

export type Foul =
  | 'striker-pocketed'
  /** Your last coin went down while the queen was still uncovered. */
  | 'last-coin-before-queen'
  /** You pocketed the last of your opponent's coins. */
  | 'opponent-last-coin';

export interface Shot {
  /** Coins pocketed during the shot, the queen included, in the order they went down. */
  readonly pocketed: readonly string[];
  readonly strikerPocketed: boolean;
}

export interface ShotOutcome {
  readonly shooter: Player;
  readonly fouls: readonly Foul[];
  /** Change in the shooter's casual score; negative when a foul costs a point. */
  readonly points: number;
  /** The shooter's own coins pocketed and kept down this shot. */
  readonly coins: number;
  /** `too-early`: returned because the shooter had none of their own coins down yet (standard). */
  readonly queen: 'awaiting-cover' | 'covered' | 'returned' | 'too-early' | null;
  /** `owed`: the shooter had no coin to give back, so they owe one (standard). */
  readonly penalty: 'returned' | 'owed' | null;
  /** Coins handed back this shot to pay off penalties owed from earlier fouls. */
  readonly duesPaid: number;
  /** Pieces to put back near the centre of the board, the queen included. */
  readonly returned: readonly string[];
  readonly turnPasses: boolean;
  readonly winner: Player | null;
}

/**
 * Applies the rules to a finished shot. Pure: the same board and shot always
 * give the same result.
 */
export function resolveShot(
  board: BoardState,
  shot: Shot,
): { board: BoardState; outcome: ShotOutcome } {
  const shooter = board.turn;
  const standard = board.rules === 'standard';
  const coinsDown = shot.pocketed.filter((id) => id !== QUEEN_ID);
  const queenDown = shot.pocketed.includes(QUEEN_ID);

  // Casual rules: the first coin anyone pockets decides the colours.
  const firstCoin = coinsDown[0];
  const player1Color =
    board.player1Color ??
    (firstCoin === undefined ? null : colorFor(coinColor(firstCoin), shooter));
  const own = colorOf(player1Color, shooter);
  const ownDown = coinsDown.filter((id) => coinType(id) === own);
  const hadOwnDown = own !== null && board.pocketed.some((coin) => coinType(coin.id) === own);

  let pocketed: readonly PocketedCoin[] = [
    ...board.pocketed,
    ...coinsDown.map((id) => ({ id, by: shooter })),
  ];
  let queen: QueenState = board.queen;
  let queenResult: ShotOutcome['queen'] = null;
  let penalty: ShotOutcome['penalty'] = null;
  const dues = { ...board.dues };
  const fouls: Foul[] = [];
  const returned: string[] = [];

  const isDown = (id: string) => pocketed.some((coin) => coin.id === id);
  const returnCoin = (id: string) => {
    pocketed = pocketed.filter((coin) => coin.id !== id);
    returned.push(id);
  };
  const returnQueen = (result: 'returned' | 'too-early' = 'returned') => {
    queen = { status: 'on-board' };
    queenResult = result;
    returned.push(QUEEN_ID);
  };
  // One of your pocketed coins comes back, preferably one you scored, so the
  // foul costs a point. Under standard rules, with none to give, you owe one.
  const takePenalty = () => {
    if (penalty) return;
    const coin = pickPenaltyCoin(pocketed, own, shooter);
    if (coin) {
      returnCoin(coin);
      penalty = 'returned';
    } else if (standard) {
      dues[shooter] += 1;
      penalty = 'owed';
    }
  };

  if (shot.strikerPocketed) {
    fouls.push('striker-pocketed');
    ownDown.forEach(returnCoin);
    takePenalty();
    if (queenDown || queen.status === 'awaiting-cover') returnQueen();
  } else if (queenDown || (queen.status === 'awaiting-cover' && queen.by === shooter)) {
    if (ownDown.length > 0) {
      queen = { status: 'covered', by: shooter };
      queenResult = 'covered';
    } else if (queenDown && standard && !hadOwnDown) {
      returnQueen('too-early');
    } else if (queenDown) {
      queen = { status: 'awaiting-cover', by: shooter };
      queenResult = 'awaiting-cover';
    } else {
      returnQueen();
    }
  }

  if (own) {
    // Pocketing the opponent's last coin is a foul, and the coin comes back.
    const theirs = otherColor(own);
    const theirLast = lastOf(coinsDown, theirs);
    if (theirLast && coinsLeft(pocketed, theirs) === 0) {
      fouls.push('opponent-last-coin');
      returnCoin(theirLast);
    }
    // So is pocketing your own last coin before the queen is covered.
    const ownLast = lastOf(ownDown.filter(isDown), own);
    if (ownLast && coinsLeft(pocketed, own) === 0 && queen.status !== 'covered') {
      fouls.push('last-coin-before-queen');
      returnCoin(ownLast);
    }
  }
  if (standard && fouls.length > 0) takePenalty();

  const keptOwn = ownDown.filter(isDown);
  // Coins you pocket while you owe penalties go back to pay them off.
  let duesPaid = 0;
  if (fouls.length === 0) {
    for (const id of keptOwn.toReversed()) {
      if (dues[shooter] === 0) break;
      returnCoin(id);
      dues[shooter] -= 1;
      duesPaid += 1;
    }
  }

  const won =
    fouls.length === 0 &&
    own !== null &&
    coinsLeft(pocketed, own) === 0 &&
    queen.status === 'covered';
  const continues = fouls.length === 0 && (keptOwn.length > 0 || queenResult === 'awaiting-cover');
  const winner = won ? shooter : null;

  const next: BoardState = {
    ...board,
    turn: continues || won ? shooter : otherPlayer(shooter),
    player1Color,
    pocketed,
    queen,
    dues,
    winner,
  };

  return {
    board: next,
    outcome: {
      shooter,
      fouls,
      points: scoreOf(next, shooter) - scoreOf(board, shooter),
      coins: keptOwn.length - duesPaid,
      queen: queenResult,
      penalty,
      duesPaid,
      returned,
      turnPasses: next.turn !== shooter,
      winner,
    },
  };
}

const colorFor = (color: CoinColor, player: Player): CoinColor =>
  player === 1 ? color : otherColor(color);

const lastOf = (ids: readonly string[], color: CoinColor): string | undefined =>
  ids.findLast((id) => coinType(id) === color);

function pickPenaltyCoin(
  pocketed: readonly PocketedCoin[],
  own: CoinColor | null,
  shooter: Player,
): string | undefined {
  if (!own) return undefined;
  const ownColored = pocketed.filter((coin) => coinType(coin.id) === own);
  return (ownColored.findLast((coin) => coin.by === shooter) ?? ownColored.at(-1))?.id;
}
