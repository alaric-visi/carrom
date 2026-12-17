import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MAX_PULL } from '../game/constants';
import { STRIKER_ID } from '../game/layout';
import { getBody } from '../game/physics/world';
import { onAnnounce } from '../state/announcer';
import { createGameStore } from '../state/gameStore';
import { OFFLINE, onlineStore } from '../state/online';
import type { SocketLike } from './connection';
import { newTable, playShot, snapshot, timeOut, type OnlineOptions, type Table } from './engine';
import {
  CLOSE_REPLACED,
  decodeClientMessage,
  encode,
  type ClientMessage,
  type ServerMessage,
} from './protocol';
import {
  OnlineSession,
  leaveOnline,
  readyOnline,
  startOnline,
  type OnlineRequest,
  type SavedSeat,
  type SessionDeps,
} from './session';

const OPTIONS: OnlineOptions = { rules: 'casual', target: null, shotClock: 30 };
const ROOM = 'R'.repeat(22);
const TOKEN = 'T'.repeat(43);
const NOW = 5000;

class FakeSocket implements SocketLike {
  readyState = 0;
  readonly sent: ClientMessage[] = [];
  onopen: ((event: Event) => void) | null = null;
  onmessage: ((event: MessageEvent) => void) | null = null;
  onclose: ((event: CloseEvent) => void) | null = null;
  onerror: ((event: Event) => void) | null = null;

  send(data: string): void {
    const message = decodeClientMessage(data);
    if (!message) throw new Error(`Sent a malformed message: ${data}`);
    this.sent.push(message);
  }

  close(): void {
    this.readyState = 3;
  }

  open(): void {
    this.readyState = 1;
    this.onopen?.(new Event('open'));
  }

  receive(message: ServerMessage): void {
    this.onmessage?.({ data: encode(message) } as MessageEvent);
  }

  drop(code = 1006): void {
    this.readyState = 3;
    this.onclose?.({ code } as CloseEvent);
  }
}

let sockets: FakeSocket[];
let saved: (SavedSeat | null)[];
let strikes: number[];
let heard: string[];
let stopListening: () => void;
let store: ReturnType<typeof createGameStore>;
let table: Table;

function deps(): SessionDeps {
  return {
    url: 'wss://play.example.com/play',
    inviteLink: (room) => `https://carrom.example.com/#join=${room}`,
    onStrike: (power) => strikes.push(power),
    save: (seat) => saved.push(seat),
    store,
    connection: {
      open: () => {
        const socket = new FakeSocket();
        sockets.push(socket);
        return socket;
      },
      now: () => Date.now(),
      random: () => 0,
    },
    hidden: () => false,
    now: () => NOW,
  };
}

const socket = () => {
  const latest = sockets.at(-1);
  if (!latest) throw new Error('No socket');
  return latest;
};
const status = () => onlineStore.getState().status;

/** Starts a session and opens its connection. */
function begin(request: OnlineRequest): OnlineSession {
  const session = new OnlineSession(request, deps());
  socket().open();
  return session;
}

/** Takes seat `seat` and starts the game, as the server does. */
function seated(seat: 1 | 2 = 1) {
  socket().receive({ type: 'joined', room: ROOM, seat, token: TOKEN, options: OPTIONS });
  socket().receive({
    type: 'table',
    table: snapshot(table),
    clock: 32_500,
    start: true,
    opponent: 'here',
    players: { 1: null, 2: null },
    rated: false,
  });
}

beforeEach(() => {
  vi.useFakeTimers();
  onlineStore.setState(OFFLINE);
  sockets = [];
  saved = [];
  strikes = [];
  heard = [];
  stopListening = onAnnounce((message) => heard.push(message));
  store = createGameStore(() => 0.5);
  table = newTable(OPTIONS, () => 0.5);
});
afterEach(() => {
  leaveOnline();
  stopListening();
  vi.useRealTimers();
});

describe('starting', () => {
  it('opens a room and shows the invite link', () => {
    begin({ kind: 'invite', options: OPTIONS });
    expect(socket().sent).toEqual([{ type: 'create', options: OPTIONS }]);
    socket().receive({ type: 'joined', room: ROOM, seat: 1, token: TOKEN, options: OPTIONS });
    expect(saved).toEqual([{ room: ROOM, token: TOKEN }]);
    socket().receive({ type: 'waiting' });
    expect(status()).toEqual({
      kind: 'inviting',
      link: `https://carrom.example.com/#join=${ROOM}`,
    });
  });

  it('says it is connecting until the server answers', () => {
    new OnlineSession({ kind: 'join', room: ROOM }, deps());
    expect(status()).toEqual({ kind: 'connecting', purpose: 'join' });
  });

  it('looks for an opponent', () => {
    begin({ kind: 'quick', options: OPTIONS });
    expect(socket().sent).toEqual([{ type: 'quick', options: OPTIONS }]);
    socket().receive({ type: 'waiting' });
    expect(status()).toEqual({ kind: 'searching' });
  });

  it("joins a friend's room and starts playing", () => {
    begin({ kind: 'join', room: ROOM });
    expect(socket().sent).toEqual([{ type: 'join', room: ROOM }]);
    seated(2);
    expect(status()).toEqual({ kind: 'playing' });
    expect(store.getState().settings).toMatchObject({ mode: 'online', seat: 2 });
    expect(onlineStore.getState().clock).toEqual({ turn: 0, endsAt: NOW + 32_500 });
  });

  it('takes back its seat after a reload', () => {
    begin({ kind: 'resume', room: ROOM, token: TOKEN });
    expect(socket().sent).toEqual([{ type: 'resume', room: ROOM, token: TOKEN }]);
  });

  it.each([
    ['not-found', 'not-found'],
    ['full', 'full'],
    ['busy', 'busy'],
    ['rate-limited', 'rate-limited'],
    ['server', 'server'],
  ] as const)('says why it could not start: %s', (code, error) => {
    begin({ kind: 'join', room: ROOM });
    socket().receive({ type: 'error', code });
    expect(status()).toEqual({ kind: 'failed', error });
    expect(saved.at(-1)).toBeNull();
  });

  it('says the game was lost when its seat is gone', () => {
    begin({ kind: 'resume', room: ROOM, token: TOKEN });
    socket().receive({ type: 'error', code: 'not-found' });
    expect(status()).toEqual({ kind: 'failed', error: 'lost' });
  });

  it('says so when the server cannot be reached', () => {
    new OnlineSession({ kind: 'quick', options: OPTIONS }, deps());
    for (let tries = 0; tries < 4; tries++) {
      socket().drop();
      vi.advanceTimersByTime(10_000);
    }
    expect(status()).toEqual({ kind: 'failed', error: 'offline' });
  });
});

describe('playing', () => {
  it("sends this player's shots as they take them", () => {
    begin({ kind: 'join', room: ROOM });
    seated(1);
    store.getState().slideStriker(0.25);
    store.getState().aim({ x: 0.1, z: -MAX_PULL });
    store.getState().shoot();
    const shot = store.getState().lastShot;
    if (!shot) throw new Error('No shot');
    // Exactly what was struck here, so the server's playout matches this one.
    expect(socket().sent.at(-1)).toEqual({
      type: 'shoot',
      turn: 0,
      x: getBody(shot.before, STRIKER_ID).x,
      pull: shot.pull,
    });
  });

  it("does not send back the opponent's shots", () => {
    begin({ kind: 'join', room: ROOM });
    seated(2);
    const sent = socket().sent.length;
    const played = playShot(table, 1, 0, 0, { x: 0, z: -MAX_PULL });
    if (!played.ok) throw new Error(played.error);
    socket().receive({ type: 'shot', ...played.shot, table: snapshot(table), clock: 31_000 });
    vi.advanceTimersByTime(2000);
    expect(strikes).toHaveLength(1);
    expect(socket().sent).toHaveLength(sent);
  });

  it('keeps a shot taken while the connection is down, and sends it on return', () => {
    begin({ kind: 'join', room: ROOM });
    seated(1);
    socket().drop();
    expect(onlineStore.getState().reconnecting).toBe(true);
    expect(heard.at(-1)).toMatch(/connect/i);
    store.getState().aim({ x: 0, z: -MAX_PULL });
    store.getState().shoot();
    vi.advanceTimersByTime(500);
    socket().open();
    expect(socket().sent.map((message) => message.type)).toEqual(['resume', 'shoot']);
    socket().receive({ type: 'joined', room: ROOM, seat: 1, token: TOKEN, options: OPTIONS });
    socket().receive({
      type: 'table',
      table: snapshot(table),
      clock: 20_000,
      start: false,
      opponent: 'here',
      players: { 1: null, 2: null },
      rated: false,
    });
    expect(onlineStore.getState().reconnecting).toBe(false);
  });

  it('keeps the clock and readiness up to date with each ruling', () => {
    begin({ kind: 'join', room: ROOM });
    seated(2);
    const outcome = timeOut(table);
    if (!outcome) throw new Error('No time-out');
    socket().receive({ type: 'timeout', turn: 0, outcome, table: snapshot(table), clock: 32_000 });
    expect(onlineStore.getState().clock).toEqual({ turn: 1, endsAt: NOW + 32_000 });
    socket().receive({
      type: 'timeout',
      turn: 1,
      outcome,
      table: { ...snapshot(table), result: { winner: 1, coins: 9, queen: 3, points: 12 } },
      clock: null,
    });
    expect(onlineStore.getState().clock).toBeNull();
    expect(onlineStore.getState().ready).toEqual({ me: false, opponent: false });
  });

  it('shows when the opponent drops out and comes back', () => {
    begin({ kind: 'join', room: ROOM });
    seated(1);
    socket().receive({ type: 'opponent', status: 'away', graceMs: 60_000 });
    expect(onlineStore.getState().opponent).toEqual({ here: false, until: NOW + 60_000 });
    expect(heard.at(-1)).toContain('60');
    socket().receive({ type: 'opponent', status: 'here' });
    expect(onlineStore.getState().opponent).toEqual({ here: true, until: null });
  });

  it('counts who is ready for the next board', () => {
    const session = begin({ kind: 'join', room: ROOM });
    seated(1);
    socket().receive({ type: 'ready', seat: 2 });
    expect(onlineStore.getState().ready).toEqual({ me: false, opponent: true });
    session.ready();
    expect(socket().sent.at(-1)).toEqual({ type: 'ready' });
    expect(onlineStore.getState().ready).toEqual({ me: true, opponent: true });
    socket().receive({ type: 'ready', seat: 1 });
    expect(onlineStore.getState().ready).toEqual({ me: true, opponent: true });
  });

  it('ignores refusals mid-game: the table that follows puts things right', () => {
    begin({ kind: 'join', room: ROOM });
    seated(1);
    socket().receive({ type: 'error', code: 'stale' });
    socket().receive({ type: 'error', code: 'busy' });
    expect(status()).toEqual({ kind: 'playing' });
  });

  it('says the game was lost if its room has gone on reconnecting', () => {
    begin({ kind: 'join', room: ROOM });
    seated(1);
    socket().drop();
    vi.advanceTimersByTime(500);
    socket().open();
    socket().receive({ type: 'error', code: 'not-found' });
    expect(status()).toEqual({ kind: 'failed', error: 'lost' });
  });

  it('stops when the same seat is opened in another tab', () => {
    begin({ kind: 'join', room: ROOM });
    seated(1);
    socket().drop(CLOSE_REPLACED);
    expect(status()).toEqual({ kind: 'failed', error: 'elsewhere' });
  });

  it('starts afresh for a rematch', () => {
    begin({ kind: 'join', room: ROOM });
    seated(1);
    const gameId = store.getState().gameId;
    const rematch = newTable(OPTIONS, () => 0.5, table);
    socket().receive({
      type: 'table',
      table: snapshot(rematch),
      clock: 32_500,
      start: true,
      opponent: 'here',
      players: { 1: null, 2: null },
      rated: false,
    });
    expect(store.getState().gameId).toBe(gameId + 1);
    expect(onlineStore.getState().ready).toEqual({ me: false, opponent: false });
  });
});

describe('ending', () => {
  it('shows how the game ended, and forgets the seat', () => {
    begin({ kind: 'join', room: ROOM });
    seated(2);
    socket().receive({ type: 'over', reason: 'forfeit', winner: 2 });
    expect(status()).toEqual({ kind: 'over', reason: 'forfeit', winner: 2 });
    expect(saved.at(-1)).toBeNull();
    // Nothing more from this connection counts.
    socket().receive({ type: 'opponent', status: 'away', graceMs: 1000 });
    expect(onlineStore.getState().opponent.here).toBe(true);
  });

  it('leaves when asked', () => {
    const session = begin({ kind: 'join', room: ROOM });
    seated(1);
    session.leave();
    expect(socket().sent.at(-1)).toEqual({ type: 'leave' });
    expect(onlineStore.getState()).toEqual(OFFLINE);
  });

  it('names signed-in players, and says how a rated match moved this player', () => {
    begin({ kind: 'quick', options: OPTIONS });
    socket().receive({ type: 'joined', room: ROOM, seat: 2, token: TOKEN, options: OPTIONS });
    socket().receive({
      type: 'table',
      table: snapshot(table),
      clock: 32_500,
      start: true,
      opponent: 'here',
      players: {
        1: { name: 'Calm Otter 17', rating: 1400 },
        2: { name: 'Brisk Heron 42', rating: 1200 },
      },
      rated: true,
    });
    expect(onlineStore.getState()).toMatchObject({
      seat: 2,
      rated: true,
      players: { 1: { name: 'Calm Otter 17' } },
      ratings: null,
    });
    const changes = { 1: { before: 1400, after: 1385 }, 2: { before: 1200, after: 1224 } };
    socket().receive({ type: 'rated', changes });
    expect(onlineStore.getState().ratings).toEqual(changes);
    expect(heard.at(-1)).toBe('Your rating: 1200 → 1224 (+24).');
    socket().receive({ type: 'over', reason: 'forfeit', winner: 2 });
    // The change stays to be read on the results.
    expect(onlineStore.getState().ratings).toEqual(changes);
  });

  it('shows a fall in rating with a minus sign', () => {
    begin({ kind: 'quick', options: OPTIONS });
    seated(1);
    socket().receive({
      type: 'rated',
      changes: { 1: { before: 1216, after: 1204 }, 2: { before: 1184, after: 1196 } },
    });
    expect(heard.at(-1)).toBe('Your rating: 1216 → 1204 (−12).');
  });

  it('answers pings quietly', () => {
    begin({ kind: 'join', room: ROOM });
    socket().receive({ type: 'pong' });
    expect(status()).toEqual({ kind: 'connecting', purpose: 'join' });
  });
});

describe('the one session at a time', () => {
  it('starts, readies and leaves the current session', () => {
    startOnline({ kind: 'join', room: ROOM }, deps());
    socket().open();
    seated(1);
    readyOnline();
    expect(socket().sent.at(-1)).toEqual({ type: 'ready' });
    startOnline({ kind: 'quick', options: OPTIONS }, deps());
    expect(sockets[0]?.sent.at(-1)).toEqual({ type: 'leave' });
    leaveOnline();
    expect(status()).toEqual({ kind: 'idle' });
  });
});
