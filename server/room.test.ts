import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MAX_PULL, POCKETS } from '../src/game/constants';
import { COIN_LAYOUT, QUEEN_ID } from '../src/game/layout';
import { getBody, placeBody } from '../src/game/physics/world';
import type { Player } from '../src/game/types';
import type { OnlineOptions, Table } from '../src/online/engine';
import type { ServerMessage } from '../src/online/protocol';
import type { RoomTiming } from './config';
import { silentLogger } from './log';
import { Room, type Peer, type RatedResult, type SeatAccount } from './room';

/** Short timings, so the clock runs out in a fraction of a second of fake time. */
const TIMING: RoomTiming = {
  turnGraceMs: 100,
  awayGraceMs: 1000,
  waitingMs: 5000,
  betweenBoardsMs: 3000,
  secondMs: 10,
};
const CASUAL: OnlineOptions = { rules: 'casual', target: null, shotClock: 30 };
/** A whole shot clock, with the grace before it. */
const CLOCK_MS = TIMING.turnGraceMs + CASUAL.shotClock * TIMING.secondMs;
/** A gentle shot up the middle, from player 1's side. */
const NUDGE = { x: 0, z: -MAX_PULL * 0.3 };

class FakePeer implements Peer {
  room: Room | null = null;
  seat: Player | null = null;
  readonly sent: ServerMessage[] = [];
  wasReplaced = false;

  constructor(readonly account: SeatAccount | null = null) {}

  send(message: ServerMessage): void {
    this.sent.push(message);
  }

  replaced(): void {
    this.wasReplaced = true;
  }

  /** Messages of one type, oldest first. */
  of<T extends ServerMessage['type']>(type: T): Extract<ServerMessage, { type: T }>[] {
    return this.sent.filter((message): message is Extract<ServerMessage, { type: T }> => {
      return message.type === type;
    });
  }

  last<T extends ServerMessage['type']>(type: T): Extract<ServerMessage, { type: T }> {
    const found = this.of(type).at(-1);
    if (!found) throw new Error(`No ${type} message`);
    return found;
  }

  get token(): string {
    return this.last('joined').token;
  }
}

let closed: Room[];
let tokens: number;
let results: RatedResult[];

function makeRoom(options: OnlineOptions = CASUAL, rated = false): Room {
  return new Room(
    'C'.repeat(22),
    'room-name',
    options,
    {
      timing: TIMING,
      log: silentLogger,
      random: () => 0.5,
      now: () => Date.now(),
      newToken: () => `token-${String(++tokens)}`.padEnd(43, 'x'),
      onClose: (room) => closed.push(room),
      onRated: (result) => results.push(result),
    },
    rated,
  );
}

const ANNA: SeatAccount = { id: 1, name: 'Brisk Heron 42', rating: 1200, games: 0 };
const BEN: SeatAccount = { id: 2, name: 'Calm Otter 17', rating: 1400, games: 40 };

/** A quick match (which can be rated) with both seats taken by these players. */
function ratedRoom(first: SeatAccount | null = ANNA, second: SeatAccount | null = BEN) {
  const room = makeRoom(CASUAL, true);
  const one = new FakePeer(first);
  const two = new FakePeer(second);
  room.sit(one);
  room.sit(two);
  return { room, one, two };
}

/** A room with both seats taken, so the game has started. */
function startedRoom(options?: OnlineOptions) {
  const room = makeRoom(options);
  const one = new FakePeer();
  const two = new FakePeer();
  room.sit(one);
  room.sit(two);
  return { room, one, two };
}

/** The room's game. Tests reach in only to set up a position. */
const tableOf = (room: Room): Table => {
  const table = (room as unknown as { table: Table | null }).table;
  if (!table) throw new Error('Not started');
  return table;
};

/**
 * Leaves player 1 (white) one coin from winning the board: every other white
 * and the queen are theirs, and the last white sits over a pocket, where it
 * drops the moment anything moves.
 */
function oneCoinFromWinning(table: Table) {
  const whites = COIN_LAYOUT.filter((coin) => coin.type === 'white').map((coin) => coin.id);
  const last = whites.at(-1) ?? '';
  for (const id of [...whites.slice(0, -1), QUEEN_ID]) getBody(table.world, id).pocketed = true;
  table.board = {
    ...table.board,
    turn: 1,
    player1Color: 'white',
    pocketed: whites.slice(0, -1).map((id) => ({ id, by: 1 as const })),
    queen: { status: 'covered', by: 1 },
  };
  const [x, z] = POCKETS[0] ?? [0, 0];
  placeBody(getBody(table.world, last), { x, z });
}

beforeEach(() => {
  vi.useFakeTimers();
  closed = [];
  tokens = 0;
  results = [];
});
afterEach(() => {
  vi.useRealTimers();
});

describe('taking seats', () => {
  it('seats the first player and has them wait', () => {
    const room = makeRoom();
    const one = new FakePeer();
    expect(room.sit(one)).toBe(true);
    expect(one.sent.map((message) => message.type)).toEqual(['joined', 'waiting']);
    expect(one.last('joined')).toMatchObject({ seat: 1, options: CASUAL });
    expect(one.room).toBe(room);
    expect(one.seat).toBe(1);
    expect(room.started).toBe(false);
  });

  it('starts the game for both once the second player sits', () => {
    const { room, one, two } = startedRoom();
    expect(two.last('joined').seat).toBe(2);
    expect(one.token).not.toBe(two.token);
    for (const peer of [one, two]) {
      expect(peer.last('table')).toMatchObject({ start: true, clock: CLOCK_MS, opponent: 'here' });
      expect(peer.last('table').table.turn).toBe(0);
    }
    expect(room.started).toBe(true);
    expect(room.players).toBe(2);
  });

  it('has no third seat', () => {
    const { room } = startedRoom();
    expect(room.sit(new FakePeer())).toBe(false);
  });

  it('closes a room no one joins', () => {
    const room = makeRoom();
    const one = new FakePeer();
    room.sit(one);
    vi.advanceTimersByTime(TIMING.waitingMs);
    expect(one.last('over')).toEqual({ type: 'over', reason: 'closed', winner: null });
    expect(closed).toEqual([room]);
    expect(room.sit(new FakePeer())).toBe(false);
  });

  it('closes a room whose only player leaves before anyone joins', () => {
    const room = makeRoom();
    room.sit(new FakePeer());
    room.leave(1);
    expect(closed).toEqual([room]);
  });
});

describe('shots', () => {
  it('rules on a shot and tells both players', () => {
    const { room, one, two } = startedRoom();
    room.takeShot(1, 0, 0, NUDGE);
    for (const peer of [one, two]) {
      const shot = peer.last('shot');
      expect(shot).toMatchObject({ by: 1, turn: 0, x: 0, pull: NUDGE });
      expect(shot.table.turn).toBe(1);
      expect(shot.seconds).toBeGreaterThan(0);
      // The next clock waits for the shot to play out on screen.
      expect(shot.clock).toBe(Math.round(shot.seconds * 1000) + CLOCK_MS);
    }
  });

  it('refuses a shot out of turn, and puts the sender right', () => {
    const { room, one, two } = startedRoom();
    room.takeShot(2, 0, 0, NUDGE);
    expect(two.last('error').code).toBe('not-your-turn');
    expect(two.last('table')).toMatchObject({ start: false });
    expect(one.of('error')).toHaveLength(0);
  });

  it('refuses shots before the game starts', () => {
    const room = makeRoom();
    const one = new FakePeer();
    room.sit(one);
    room.takeShot(1, 0, 0, NUDGE);
    expect(one.last('error').code).toBe('not-now');
  });

  it('passes the turn when the shot clock runs out', () => {
    const { one, two } = startedRoom();
    vi.advanceTimersByTime(CLOCK_MS - 1);
    expect(one.of('timeout')).toHaveLength(0);
    vi.advanceTimersByTime(1);
    for (const peer of [one, two]) {
      const timeout = peer.last('timeout');
      expect(timeout.turn).toBe(0);
      expect(timeout.table.turn).toBe(1);
      expect(timeout.table.board.turn).toBe(2);
      expect(timeout.clock).toBe(CLOCK_MS);
    }
    vi.advanceTimersByTime(CLOCK_MS);
    expect(one.of('timeout')).toHaveLength(2);
  });

  it('ends the board, and the clock with it, on the winning shot', () => {
    const { room, one } = startedRoom();
    oneCoinFromWinning(tableOf(room));
    room.takeShot(1, 0, 0, NUDGE);
    const shot = one.last('shot');
    expect(shot.table.result?.winner).toBe(1);
    expect(shot.clock).toBeNull();
    vi.advanceTimersByTime(CLOCK_MS * 3);
    expect(one.of('timeout')).toHaveLength(0);
    room.takeShot(2, 1, 0, NUDGE);
    expect(one.of('error')).toHaveLength(0);
  });

  it('closes the room if no one is ready for a rematch in time', () => {
    const { room, one, two } = startedRoom();
    oneCoinFromWinning(tableOf(room));
    room.takeShot(1, 0, 0, NUDGE);
    vi.advanceTimersByTime(TIMING.betweenBoardsMs);
    expect(one.last('over').reason).toBe('closed');
    expect(two.last('over').reason).toBe('closed');
    expect(closed).toEqual([room]);
  });
});

describe('between boards', () => {
  it('refuses ready while a board is being played', () => {
    const { room, one } = startedRoom();
    room.ready(1);
    expect(one.last('error').code).toBe('not-now');
  });

  it('starts a rematch once both players are ready', () => {
    const { room, one, two } = startedRoom();
    oneCoinFromWinning(tableOf(room));
    room.takeShot(1, 0, 0, NUDGE);

    room.ready(2);
    room.ready(2);
    expect(one.of('ready')).toEqual([{ type: 'ready', seat: 2 }]);
    expect(one.of('table').filter((message) => message.start)).toHaveLength(1);

    room.ready(1);
    const rematch = one.last('table');
    expect(rematch.start).toBe(true);
    expect(rematch.table.game).toBe(1);
    expect(rematch.table.turn).toBe(2);
    expect(rematch.table.result).toBeNull();
    expect(two.last('table').table.game).toBe(1);
    // A new clock, and no expiry: the room stays open past the between-boards wait.
    vi.advanceTimersByTime(TIMING.betweenBoardsMs);
    expect(one.of('over')).toHaveLength(0);
    expect(one.of('timeout').length).toBeGreaterThan(0);
  });

  it('starts the next board of a match that goes on', () => {
    const { room, one } = startedRoom({ rules: 'standard', target: 25, shotClock: 15 });
    const table = tableOf(room);
    table.result = { winner: 1, coins: 2, queen: 0, points: 2 };
    room.ready(1);
    room.ready(2);
    const next = one.last('table');
    expect(next.start).toBe(true);
    expect(next.table.game).toBe(0);
    expect(next.table.result).toBeNull();
    expect(next.table.shots).toBe(0);
  });
});

describe('leaving', () => {
  it('gives the match to the player who stays', () => {
    const { room, one, two } = startedRoom();
    room.leave(1);
    expect(two.last('over')).toEqual({ type: 'over', reason: 'forfeit', winner: 2 });
    expect(one.of('over')).toHaveLength(0);
    expect(closed).toEqual([room]);
    expect(two.room).toBeNull();
  });

  it('just says goodbye once the match is over', () => {
    const { room, two } = startedRoom();
    oneCoinFromWinning(tableOf(room));
    room.takeShot(1, 0, 0, NUDGE);
    room.leave(1);
    expect(two.last('over')).toEqual({ type: 'over', reason: 'left', winner: null });
  });
});

describe('dropped connections', () => {
  it('tells the other player, and holds the seat', () => {
    const { room, one, two } = startedRoom();
    room.disconnect(1, one);
    expect(two.last('opponent')).toEqual({
      type: 'opponent',
      status: 'away',
      graceMs: TIMING.awayGraceMs,
    });
    expect(room.players).toBe(1);
    expect(closed).toHaveLength(0);
  });

  it('gives the seat back to the same player, with the game as it is', () => {
    const { room, one, two } = startedRoom();
    room.takeShot(1, 0, 0, NUDGE);
    room.disconnect(1, one);
    const back = new FakePeer();
    expect(room.resume(one.token, back)).toBe(true);
    expect(back.last('joined')).toMatchObject({ seat: 1, token: one.token });
    expect(back.last('table')).toMatchObject({ start: false, opponent: 'here' });
    expect(back.last('table').table.turn).toBe(1);
    expect(two.last('opponent')).toEqual({ type: 'opponent', status: 'here' });
    vi.advanceTimersByTime(TIMING.awayGraceMs);
    expect(closed).toHaveLength(0);
  });

  it('says who was ready when a player comes back between boards', () => {
    const { room, one } = startedRoom();
    oneCoinFromWinning(tableOf(room));
    room.takeShot(1, 0, 0, NUDGE);
    room.ready(2);
    room.disconnect(1, one);
    const back = new FakePeer();
    room.resume(one.token, back);
    expect(back.of('ready')).toEqual([{ type: 'ready', seat: 2 }]);
  });

  it('gives the match away if the player does not come back in time', () => {
    const { room, one, two } = startedRoom();
    room.disconnect(1, one);
    vi.advanceTimersByTime(TIMING.awayGraceMs);
    expect(two.last('over')).toEqual({ type: 'over', reason: 'abandoned', winner: 2 });
    expect(closed).toEqual([room]);
  });

  it('closes the room when both players have gone', () => {
    const { room, one, two } = startedRoom();
    room.disconnect(1, one);
    room.disconnect(2, two);
    vi.advanceTimersByTime(TIMING.awayGraceMs);
    expect(closed).toEqual([room]);
  });

  it('holds a waiting player seat, and waits again when they return', () => {
    const room = makeRoom();
    const one = new FakePeer();
    room.sit(one);
    room.disconnect(1, one);
    const back = new FakePeer();
    expect(room.resume(one.token, back)).toBe(true);
    expect(back.sent.map((message) => message.type)).toEqual(['joined', 'waiting']);
  });

  it('closes a waiting room whose only player does not come back', () => {
    const room = makeRoom();
    const one = new FakePeer();
    room.sit(one);
    room.disconnect(1, one);
    vi.advanceTimersByTime(TIMING.awayGraceMs);
    expect(closed).toEqual([room]);
  });

  it('hands the seat to a newer connection, ending the older one', () => {
    const { room, one } = startedRoom();
    const tab = new FakePeer();
    expect(room.resume(one.token, tab)).toBe(true);
    expect(one.wasReplaced).toBe(true);
    expect(one.room).toBeNull();
    expect(tab.seat).toBe(1);
    // The older connection closing afterwards changes nothing.
    room.disconnect(1, one);
    expect(room.players).toBe(2);
  });

  it('refuses a token it did not give out', () => {
    const { room } = startedRoom();
    expect(room.resume('x'.repeat(43), new FakePeer())).toBe(false);
  });

  it('refuses every seat once closed', () => {
    const { room, one } = startedRoom();
    room.close('closed');
    room.close('closed');
    expect(closed).toEqual([room]);
    expect(room.resume(one.token, new FakePeer())).toBe(false);
  });
});

describe('rated matches', () => {
  it('names signed-in players, and says the match is rated', () => {
    const { one, two } = ratedRoom();
    for (const peer of [one, two]) {
      expect(peer.last('table')).toMatchObject({
        players: {
          1: { name: ANNA.name, rating: 1200 },
          2: { name: BEN.name, rating: 1400 },
        },
        rated: true,
      });
    }
  });

  it.each([
    ['a guest plays', ratedRoom(ANNA, null)],
    ['both seats are the same account', ratedRoom(ANNA, ANNA)],
  ])('is not rated when %s', (_, { room, one, two }) => {
    expect(room.rated).toBe(false);
    expect(one.last('table').rated).toBe(false);
    room.leave(1);
    expect(results).toEqual([]);
    expect(two.of('rated')).toEqual([]);
  });

  it('is never rated between friends', () => {
    const room = makeRoom();
    room.sit(new FakePeer(ANNA));
    room.sit(new FakePeer(BEN));
    expect(room.rated).toBe(false);
  });

  it('counts leaving mid-match as a loss, and tells the winner before the room closes', () => {
    const { room, one, two } = ratedRoom();
    room.leave(2);
    // Ben was the stronger player, so Anna gains a lot, and Ben's settled rating moves less.
    expect(results).toEqual([{ winner: { id: 1, change: 24 }, loser: { id: 2, change: -15 } }]);
    expect(one.sent.map((message) => message.type).slice(-2)).toEqual(['rated', 'over']);
    expect(one.last('rated').changes).toEqual({
      1: { before: 1200, after: 1224 },
      2: { before: 1400, after: 1385 },
    });
    expect(two.of('over')).toEqual([]);
  });

  it('counts not coming back as a loss', () => {
    const { room, one, two } = ratedRoom();
    room.disconnect(1, one);
    vi.advanceTimersByTime(TIMING.awayGraceMs);
    // Ben was expected to win, so gains little; Anna is new, so her rating moves more.
    expect(results).toEqual([{ winner: { id: 2, change: 5 }, loser: { id: 1, change: -8 } }]);
    expect(two.last('over')).toMatchObject({ reason: 'abandoned', winner: 2 });
  });

  it('settles a match won at the board once, and rates the rematch from the new ratings', () => {
    const { room, one, two } = ratedRoom();
    oneCoinFromWinning(tableOf(room));
    room.takeShot(1, 0, 0, NUDGE);
    expect(tableOf(room).match.winner).toBe(1);
    expect(results).toHaveLength(1);
    expect(two.last('rated').changes[1]).toEqual({ before: 1200, after: 1224 });

    // Leaving after the match is over costs nothing more.
    room.ready(1);
    room.ready(2);
    expect(one.last('table').players[1]).toEqual({ name: ANNA.name, rating: 1224 });
    room.leave(1);
    expect(results).toHaveLength(2);
    expect(results[1]?.winner.id).toBe(2);
    expect(results[1]?.loser).toEqual({ id: 1, change: -9 });
  });

  it('does not settle twice when a won match is left', () => {
    const { room } = ratedRoom();
    oneCoinFromWinning(tableOf(room));
    room.takeShot(1, 0, 0, NUDGE);
    room.leave(2);
    expect(results).toHaveLength(1);
  });
});
