import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MAX_PULL } from '../src/game/constants';
import type { Player } from '../src/game/types';
import type { OnlineOptions } from '../src/online/engine';
import type { ServerMessage } from '../src/online/protocol';
import { DEFAULT_TIMING } from './config';
import { Lobby, type Client } from './lobby';
import { createLogger } from './log';
import type { Room, SeatAccount } from './room';

const CASUAL: OnlineOptions = { rules: 'casual', target: null, shotClock: 30 };
const STANDARD: OnlineOptions = { rules: 'standard', target: 25, shotClock: 30 };

class FakeClient implements Client {
  room: Room | null = null;
  seat: Player | null = null;
  queued: string | null = null;
  readonly sent: ServerMessage[] = [];

  constructor(
    readonly ip = '203.0.113.7',
    readonly account: SeatAccount | null = null,
  ) {}

  send(message: ServerMessage): void {
    this.sent.push(message);
  }

  replaced(): void {
    this.room = null;
  }

  get types(): string[] {
    return this.sent.map((message) => message.type);
  }

  lastError(): string | undefined {
    const error = this.sent.findLast((message) => message.type === 'error');
    return error?.type === 'error' ? error.code : undefined;
  }

  joined(): Extract<ServerMessage, { type: 'joined' }> {
    const joined = this.sent.findLast((message) => message.type === 'joined');
    if (joined?.type !== 'joined') throw new Error('Not joined');
    return joined;
  }
}

let codes: number;
let lines: string[];
let lobby: Lobby;

function makeLobby(maxRooms = 10) {
  return new Lobby({
    timing: DEFAULT_TIMING,
    maxRooms,
    log: createLogger('debug', (line) => lines.push(line)),
    random: () => 0.5,
    now: () => Date.now(),
    newCode: () => `room-${String(++codes)}`.padEnd(22, 'r'),
  });
}

beforeEach(() => {
  vi.useFakeTimers();
  codes = 0;
  lines = [];
  lobby = makeLobby();
});
afterEach(() => {
  vi.useRealTimers();
});

describe('invites', () => {
  it('opens a room for a friend to join with its code', () => {
    const host = new FakeClient();
    lobby.handle(host, { type: 'create', options: CASUAL });
    expect(host.types).toEqual(['joined', 'waiting']);
    const friend = new FakeClient('198.51.100.2');
    lobby.handle(friend, { type: 'join', room: host.joined().room });
    expect(friend.joined().seat).toBe(2);
    expect(host.types.at(-1)).toBe('table');
    expect(lobby.roomCount).toBe(1);
    expect(lobby.playerCount).toBe(2);
  });

  it('says so when the room does not exist', () => {
    const friend = new FakeClient();
    lobby.handle(friend, { type: 'join', room: 'missing'.padEnd(22, 'x') });
    expect(friend.lastError()).toBe('not-found');
  });

  it('says so when the room is full', () => {
    const host = new FakeClient();
    lobby.handle(host, { type: 'create', options: CASUAL });
    const room = host.joined().room;
    lobby.handle(new FakeClient(), { type: 'join', room });
    const late = new FakeClient();
    lobby.handle(late, { type: 'join', room });
    expect(late.lastError()).toBe('full');
  });

  it('turns players away once the server holds all the rooms it can', () => {
    lobby = makeLobby(1);
    lobby.handle(new FakeClient(), { type: 'create', options: CASUAL });
    const second = new FakeClient();
    lobby.handle(second, { type: 'create', options: CASUAL });
    expect(second.lastError()).toBe('busy');
  });

  it('never logs room codes or addresses', () => {
    const host = new FakeClient();
    lobby.handle(host, { type: 'create', options: CASUAL });
    const log = lines.join('\n');
    expect(log).toContain('room.opened');
    expect(log).not.toContain(host.joined().room);
    expect(log).not.toContain(host.ip);
  });
});

describe('quick match', () => {
  it('pairs two players who want the same game', () => {
    const first = new FakeClient('198.51.100.1');
    const second = new FakeClient('198.51.100.2');
    lobby.handle(first, { type: 'quick', options: CASUAL });
    expect(first.types).toEqual(['waiting']);
    expect(lobby.playerCount).toBe(1);
    lobby.handle(second, { type: 'quick', options: { ...CASUAL, target: 29 } });
    expect(first.joined().seat).toBe(1);
    expect(second.joined().seat).toBe(2);
    expect(first.queued).toBeNull();
    expect(lobby.roomCount).toBe(1);
  });

  it('keeps players who want different games apart', () => {
    const casual = new FakeClient();
    const standard = new FakeClient();
    lobby.handle(casual, { type: 'quick', options: CASUAL });
    lobby.handle(standard, { type: 'quick', options: STANDARD });
    expect(casual.types).toEqual(['waiting']);
    expect(standard.types).toEqual(['waiting']);
    expect(lobby.roomCount).toBe(0);
  });

  it('forgets a player who stops waiting', () => {
    const first = new FakeClient();
    lobby.handle(first, { type: 'quick', options: CASUAL });
    lobby.handle(first, { type: 'leave' });
    const second = new FakeClient();
    lobby.handle(second, { type: 'quick', options: CASUAL });
    expect(second.types).toEqual(['waiting']);
  });

  it('forgets a player whose connection closed while waiting', () => {
    const first = new FakeClient();
    lobby.handle(first, { type: 'quick', options: CASUAL });
    lobby.disconnect(first);
    expect(lobby.playerCount).toBe(0);
  });

  it('says busy rather than pair players when there is no room to be had', () => {
    lobby = makeLobby(0);
    lobby.handle(new FakeClient(), { type: 'quick', options: CASUAL });
    const second = new FakeClient();
    lobby.handle(second, { type: 'quick', options: CASUAL });
    expect(second.lastError()).toBe('busy');
  });
});

describe('playing', () => {
  function started() {
    const host = new FakeClient();
    const friend = new FakeClient();
    lobby.handle(host, { type: 'create', options: CASUAL });
    lobby.handle(friend, { type: 'join', room: host.joined().room });
    return { host, friend };
  }

  it('passes shots and readiness to the room', () => {
    const { host, friend } = started();
    lobby.handle(host, { type: 'shoot', turn: 0, x: 0, pull: { x: 0, z: -MAX_PULL / 2 } });
    expect(friend.types).toContain('shot');
    lobby.handle(host, { type: 'ready' });
    expect(host.lastError()).toBe('not-now');
  });

  it('refuses shots and readiness from a player in no room', () => {
    const stray = new FakeClient();
    lobby.handle(stray, { type: 'shoot', turn: 0, x: 0, pull: { x: 0, z: -1 } });
    expect(stray.lastError()).toBe('not-now');
    lobby.handle(stray, { type: 'ready' });
    expect(stray.lastError()).toBe('not-now');
    lobby.handle(stray, { type: 'leave' });
  });

  it('answers pings', () => {
    const client = new FakeClient();
    lobby.handle(client, { type: 'ping' });
    expect(client.types).toEqual(['pong']);
  });

  it('will not let a player in a room open or join another', () => {
    const { host } = started();
    lobby.handle(host, { type: 'create', options: CASUAL });
    expect(host.lastError()).toBe('not-now');
    expect(lobby.roomCount).toBe(1);
  });

  it('gives a dropped player their seat back with their token', () => {
    const { host, friend } = started();
    lobby.disconnect(host);
    expect(friend.types.at(-1)).toBe('opponent');
    const back = new FakeClient();
    lobby.handle(back, { type: 'resume', room: host.joined().room, token: host.joined().token });
    expect(back.joined().seat).toBe(1);
  });

  it('refuses a token that does not fit the room', () => {
    const { host } = started();
    const stranger = new FakeClient();
    lobby.handle(stranger, { type: 'resume', room: host.joined().room, token: 'z'.repeat(43) });
    expect(stranger.lastError()).toBe('not-found');
  });

  it('forgets a room once it closes', () => {
    const { host } = started();
    lobby.handle(host, { type: 'leave' });
    expect(lobby.roomCount).toBe(0);
  });

  it('closes every room for a shutdown', () => {
    started();
    lobby.handle(new FakeClient(), { type: 'quick', options: STANDARD });
    lobby.closeAll();
    expect(lobby.roomCount).toBe(0);
    expect(lobby.playerCount).toBe(0);
  });
});

describe('limits', () => {
  it('slows down one address opening room after room', () => {
    const client = new FakeClient();
    for (let i = 0; i < 20; i++) {
      lobby.handle(client, { type: 'join', room: `nowhere-${String(i)}`.padEnd(22, 'x') });
    }
    expect(client.lastError()).toBe('not-found');
    lobby.handle(client, { type: 'join', room: 'nowhere'.padEnd(22, 'x') });
    expect(client.lastError()).toBe('rate-limited');
    // Another address is not held back.
    const other = new FakeClient('198.51.100.9');
    lobby.handle(other, { type: 'create', options: CASUAL });
    expect(other.types).toEqual(['joined', 'waiting']);
    // And the first recovers in time.
    vi.advanceTimersByTime(2000);
    lobby.sweep();
    lobby.handle(client, { type: 'create', options: CASUAL });
    expect(client.types.at(-1)).toBe('waiting');
  });
});

describe('ratings', () => {
  const anna = { id: 1, name: 'Brisk Heron 42', rating: 1200, games: 3 };
  const ben = { id: 2, name: 'Calm Otter 17', rating: 1200, games: 3 };

  const lastTable = (client: FakeClient) => {
    const table = client.sent.findLast((message) => message.type === 'table');
    if (table?.type !== 'table') throw new Error('No table');
    return table;
  };

  it('rates quick matches between signed-in players, and hands on the result', () => {
    const results: unknown[] = [];
    lobby = new Lobby({
      timing: DEFAULT_TIMING,
      maxRooms: 10,
      log: createLogger('error', () => undefined),
      random: () => 0.5,
      onRated: (result) => results.push(result),
    });
    const one = new FakeClient('203.0.113.1', anna);
    const two = new FakeClient('203.0.113.2', ben);
    lobby.handle(one, { type: 'quick', options: CASUAL });
    lobby.handle(two, { type: 'quick', options: CASUAL });
    expect(lastTable(one).rated).toBe(true);
    lobby.handle(two, { type: 'leave' });
    expect(results).toEqual([{ winner: { id: 1, change: 16 }, loser: { id: 2, change: -16 } }]);
  });

  it('never rates a game with a friend', () => {
    const host = new FakeClient('203.0.113.1', anna);
    lobby.handle(host, { type: 'create', options: CASUAL });
    const friend = new FakeClient('203.0.113.2', ben);
    lobby.handle(friend, { type: 'join', room: host.joined().room });
    expect(lastTable(friend).rated).toBe(false);
    expect(lastTable(friend).players[1]?.name).toBe(anna.name);
  });
});
