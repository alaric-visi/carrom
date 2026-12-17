import * as z from 'zod/mini';
import { BOARD_HALF, MAX_PULL, STRIKER_MAX_X } from '../game/constants';
import { COIN_LAYOUT, STRIKER_ID } from '../game/layout';
import type { ShotOutcome } from '../game/rules/resolveShot';
import type { Player, Vec2 } from '../game/types';
import type { TableSnapshot } from '../state/types';
import type { OnlineOptions } from './engine';

/**
 * The messages between the game and the online server, as JSON over a
 * WebSocket. Both ends check every message against these schemas and drop
 * anything that doesn't match exactly: no extra fields, numbers in range,
 * strings of the expected form.
 */

/**
 * The version of these messages. The site and the server are deployed
 * separately, so for a while after an update one may be newer than the other.
 * The game asks for this version when it connects; a server on any other
 * closes the connection with CLOSE_OUTDATED, and the player is asked to
 * refresh. Change it with any change to the messages that isn't backwards
 * compatible.
 */
export const PROTOCOL_VERSION = 2;

/** WebSocket close codes the server uses, for the game to act on. */
export const CLOSE_REPLACED = 4000;
export const CLOSE_OUTDATED = 4002;

/** The address to connect to: the server's, asking for this version of the messages. */
export function versionedUrl(url: string): string {
  const versioned = new URL(url);
  versioned.searchParams.set('v', String(PROTOCOL_VERSION));
  return versioned.href;
}

/** Longest message either end accepts, in bytes. A table is about 3 KB. */
export const MAX_CLIENT_MESSAGE = 1024;
export const MAX_SERVER_MESSAGE = 16 * 1024;

/** Room codes are 16 random bytes and seat tokens 32, both base64url. */
export const ROOM_CODE_LENGTH = 22;
export const TOKEN_LENGTH = 43;
const base64url = (length: number) =>
  z.string().check(z.length(length), z.regex(/^[A-Za-z0-9_-]+$/));
const RoomCode = base64url(ROOM_CODE_LENGTH);
const Token = base64url(TOKEN_LENGTH);

const Seat = z.union([z.literal(1), z.literal(2)]);
const Count = z.int().check(z.gte(0), z.lte(1_000_000));
const RuleSet = z.enum(['casual', 'standard']);

const Options = z.strictObject({
  rules: RuleSet,
  target: z.nullable(z.union([z.literal(25), z.literal(29)])),
  shotClock: z.union([z.literal(15), z.literal(30)]),
});

const Pull = z.strictObject({
  x: z.number().check(z.gte(-MAX_PULL), z.lte(MAX_PULL)),
  z: z.number().check(z.gte(-MAX_PULL), z.lte(MAX_PULL)),
});
const StrikerX = z.number().check(z.gte(-STRIKER_MAX_X), z.lte(STRIKER_MAX_X));

const coinIds = COIN_LAYOUT.map((coin) => coin.id);
const CoinId = z.enum(coinIds as [string, ...string[]]);
const PieceId = z.enum([STRIKER_ID, ...coinIds] as [string, ...string[]]);

// ---------------------------------------------------------------------------
// From the game to the server

const clientMessage = z.discriminatedUnion('type', [
  /** Opens a room and waits for a friend with the invite link. */
  z.strictObject({ type: z.literal('create'), options: Options }),
  /** Waits for anyone else who asks for a game with the same options. */
  z.strictObject({ type: z.literal('quick'), options: Options }),
  /** Takes the free seat in a room, from an invite link. */
  z.strictObject({ type: z.literal('join'), room: RoomCode }),
  /** Takes back this device's seat after the connection dropped or the page reloaded. */
  z.strictObject({ type: z.literal('resume'), room: RoomCode, token: Token }),
  /** A shot, taken in turn `turn`: the striker at `x` on the baseline, pulled back by `pull`. */
  z.strictObject({ type: z.literal('shoot'), turn: Count, x: StrikerX, pull: Pull }),
  /** Ready for the next board, or a rematch once the match is over. */
  z.strictObject({ type: z.literal('ready') }),
  /** Leaves the room. Mid-match, the other player wins. */
  z.strictObject({ type: z.literal('leave') }),
  /** Checks the connection is still alive. */
  z.strictObject({ type: z.literal('ping') }),
]);

export type ClientMessage =
  | { readonly type: 'create' | 'quick'; readonly options: OnlineOptions }
  | { readonly type: 'join'; readonly room: string }
  | { readonly type: 'resume'; readonly room: string; readonly token: string }
  | { readonly type: 'shoot'; readonly turn: number; readonly x: number; readonly pull: Vec2 }
  | { readonly type: 'ready' | 'leave' | 'ping' };

// ---------------------------------------------------------------------------
// From the server to the game

const Coord = z.number().check(z.gte(-BOARD_HALF), z.lte(BOARD_HALF));
const Colour = z.enum(['white', 'black']);
const PerPlayer = z.strictObject({ '1': Count, '2': Count });
const BoardResult = z.strictObject({ winner: Seat, coins: Count, queen: Count, points: Count });

const Board = z.strictObject({
  rules: RuleSet,
  breaker: Seat,
  turn: Seat,
  player1Color: z.nullable(Colour),
  pocketed: z.array(z.strictObject({ id: CoinId, by: Seat })).check(z.maxLength(coinIds.length)),
  queen: z.discriminatedUnion('status', [
    z.strictObject({ status: z.literal('on-board') }),
    z.strictObject({ status: z.literal('awaiting-cover'), by: Seat }),
    z.strictObject({ status: z.literal('covered'), by: Seat }),
  ]),
  dues: PerPlayer,
  winner: z.nullable(Seat),
});

const Match = z.strictObject({
  settings: z.strictObject({ rules: RuleSet, target: z.nullable(Count) }),
  points: PerPlayer,
  results: z.array(BoardResult).check(z.maxLength(1000)),
  firstBreaker: Seat,
  winner: z.nullable(Seat),
});

const Table = z.strictObject({
  turn: Count,
  game: Count,
  match: Match,
  board: Board,
  pieces: z
    .array(z.strictObject({ id: PieceId, x: Coord, z: Coord, pocketed: z.boolean() }))
    .check(z.length(coinIds.length + 1)),
  shots: Count,
  result: z.nullable(BoardResult),
});

const Outcome = z.strictObject({
  shooter: Seat,
  fouls: z
    .array(z.enum(['striker-pocketed', 'last-coin-before-queen', 'opponent-last-coin']))
    .check(z.maxLength(3)),
  points: z.int().check(z.gte(-100), z.lte(100)),
  coins: Count,
  queen: z.nullable(z.enum(['awaiting-cover', 'covered', 'returned', 'too-early'])),
  penalty: z.nullable(z.enum(['returned', 'owed'])),
  duesPaid: Count,
  returned: z.array(PieceId).check(z.maxLength(coinIds.length + 1)),
  turnPasses: z.boolean(),
  winner: z.nullable(Seat),
});

/** Milliseconds until the turn's shot clock runs out, counted from when the message is sent. */
const Clock = z.nullable(z.int().check(z.gte(0), z.lte(10 * 60 * 1000)));
const Presence = z.enum(['here', 'away']);

/** A signed-in player: their made-up name and rating. Guests are null. */
const Rating = z.int().check(z.gte(0), z.lte(10_000));
const PlayerInfo = z.strictObject({
  name: z.string().check(z.minLength(3), z.maxLength(40), z.regex(/^[A-Za-z0-9 ]+$/)),
  rating: Rating,
});
const Players = z.strictObject({ '1': z.nullable(PlayerInfo), '2': z.nullable(PlayerInfo) });
const RatingChange = z.strictObject({ before: Rating, after: Rating });

export const ERROR_CODES = [
  'bad-request',
  'not-found',
  'full',
  'busy',
  'rate-limited',
  'not-now',
  'stale',
  'not-your-turn',
  'blocked',
  'bad-shot',
  'server',
] as const;
export type ErrorCode = (typeof ERROR_CODES)[number];

export const OVER_REASONS = ['forfeit', 'abandoned', 'left', 'closed'] as const;
export type OverReason = (typeof OVER_REASONS)[number];

const serverMessage = z.discriminatedUnion('type', [
  /** You have a seat. Keep the token: it takes the seat back after a dropped connection. */
  z.strictObject({
    type: z.literal('joined'),
    room: RoomCode,
    seat: Seat,
    token: Token,
    options: Options,
  }),
  /** Your seat is ready; no one is in the other one yet. */
  z.strictObject({ type: z.literal('waiting') }),
  /** The table as it is. `start`: a new board or match has just begun. */
  z.strictObject({
    type: z.literal('table'),
    table: Table,
    clock: Clock,
    start: z.boolean(),
    opponent: Presence,
    /** Who's in each seat, if they're signed in; and whether the match changes ratings. */
    players: Players,
    rated: z.boolean(),
  }),
  /** A shot was taken and ruled on; `table` is how it left the board. */
  z.strictObject({
    type: z.literal('shot'),
    by: Seat,
    turn: Count,
    x: StrikerX,
    pull: Pull,
    pocketed: z.array(CoinId).check(z.maxLength(coinIds.length)),
    /** How long the pieces took to stop, in seconds of play. */
    seconds: z.number().check(z.gte(0), z.lte(60)),
    outcome: Outcome,
    table: Table,
    clock: Clock,
  }),
  /** The shot clock ran out in turn `turn`. */
  z.strictObject({
    type: z.literal('timeout'),
    turn: Count,
    outcome: Outcome,
    table: Table,
    clock: Clock,
  }),
  /** Your opponent's connection dropped (`away`, with how long they have to come back) or came back. */
  z.strictObject({
    type: z.literal('opponent'),
    status: Presence,
    graceMs: z.optional(Count),
  }),
  /** A player is ready for the next board or a rematch. */
  z.strictObject({ type: z.literal('ready'), seat: Seat }),
  /** A rated match is over: each player's rating before and after. */
  z.strictObject({
    type: z.literal('rated'),
    changes: z.strictObject({ '1': RatingChange, '2': RatingChange }),
  }),
  /**
   * The room has closed. `forfeit`: the other player left mid-match, so you
   * win. `abandoned`: they didn't come back in time, so you win. `left`: they
   * left after the match. `closed`: the room sat idle too long.
   */
  z.strictObject({
    type: z.literal('over'),
    reason: z.enum(OVER_REASONS),
    winner: z.nullable(Seat),
  }),
  z.strictObject({ type: z.literal('error'), code: z.enum(ERROR_CODES) }),
  z.strictObject({ type: z.literal('pong') }),
]);

export type Presence = 'here' | 'away';

export interface PlayerInfo {
  readonly name: string;
  readonly rating: number;
}

export interface RatingChange {
  readonly before: number;
  readonly after: number;
}

/** One thing for each seat. */
export interface PerSeat<T> {
  readonly 1: T;
  readonly 2: T;
}

export type ServerMessage =
  | {
      readonly type: 'joined';
      readonly room: string;
      readonly seat: Player;
      readonly token: string;
      readonly options: OnlineOptions;
    }
  | { readonly type: 'waiting' }
  | {
      readonly type: 'table';
      readonly table: TableSnapshot;
      readonly clock: number | null;
      readonly start: boolean;
      readonly opponent: Presence;
      readonly players: PerSeat<PlayerInfo | null>;
      readonly rated: boolean;
    }
  | {
      readonly type: 'shot';
      readonly by: Player;
      readonly turn: number;
      readonly x: number;
      readonly pull: Vec2;
      readonly pocketed: readonly string[];
      readonly seconds: number;
      readonly outcome: ShotOutcome;
      readonly table: TableSnapshot;
      readonly clock: number | null;
    }
  | {
      readonly type: 'timeout';
      readonly turn: number;
      readonly outcome: ShotOutcome;
      readonly table: TableSnapshot;
      readonly clock: number | null;
    }
  | { readonly type: 'opponent'; readonly status: Presence; readonly graceMs?: number }
  | { readonly type: 'ready'; readonly seat: Player }
  | { readonly type: 'rated'; readonly changes: PerSeat<RatingChange> }
  | { readonly type: 'over'; readonly reason: OverReason; readonly winner: Player | null }
  | { readonly type: 'error'; readonly code: ErrorCode }
  | { readonly type: 'pong' };

/** Reads one message as JSON and checks it against `schema`. Null for anything else. */
function decode<T>(schema: z.ZodMiniType<T>, raw: string, limit: number): T | null {
  if (raw.length > limit) return null;
  let value: unknown;
  try {
    value = JSON.parse(raw);
  } catch {
    return null;
  }
  const parsed = schema.safeParse(value);
  return parsed.success ? parsed.data : null;
}

/** A message from a player, checked. Null if it's malformed in any way. */
export const decodeClientMessage = (raw: string): ClientMessage | null =>
  decode<ClientMessage>(clientMessage, raw, MAX_CLIENT_MESSAGE);

/** A message from the server, checked. Null if it's malformed in any way. */
export const decodeServerMessage = (raw: string): ServerMessage | null =>
  decode<ServerMessage>(serverMessage, raw, MAX_SERVER_MESSAGE);

export const encode = (message: ClientMessage | ServerMessage): string => JSON.stringify(message);
