import { afterEach, describe, expect, it, vi } from 'vitest';
import { WebSocket } from 'ws';
import { MAX_PULL } from '../src/game/constants';
import {
  CLOSE_OUTDATED,
  PROTOCOL_VERSION,
  decodeServerMessage,
  encode,
  type ClientMessage,
  type ServerMessage,
} from '../src/online/protocol';
import { DEFAULT_TIMING, type ServerConfig } from './config';
import { silentLogger } from './log';
import { HEALTH_PATH, PLAY_PATH, REPLACED, startGameServer, type GameServer } from './server';

// The in-memory database (Postgres in WebAssembly) takes a few seconds to start the
// first time, longer with coverage on.
vi.setConfig({ testTimeout: 20_000 });

const ORIGIN = 'https://carrom.example.com';

const CONFIG: ServerConfig = {
  port: 0,
  host: '127.0.0.1',
  allowedOrigins: [ORIGIN],
  trustProxy: false,
  maxRooms: 10,
  maxConnectionsPerIp: 10,
  logLevel: 'error',
  timing: DEFAULT_TIMING,
  accounts: null,
  errorTracking: null,
};

let server: GameServer | null = null;
const sockets: WebSocket[] = [];

async function start(config: Partial<ServerConfig> = {}, heartbeatMs?: number) {
  server = await startGameServer({ ...CONFIG, ...config }, { log: silentLogger, heartbeatMs });
  return server;
}

afterEach(async () => {
  for (const socket of sockets.splice(0)) socket.terminate();
  await server?.close();
  server = null;
});

/** A test player: a WebSocket with an inbox, so no message is missed between awaits. */
class Player {
  private readonly inbox: ServerMessage[] = [];
  private waiting: (() => void) | null = null;
  readonly closed: Promise<{ code: number; reason: string }>;

  constructor(readonly socket: WebSocket) {
    sockets.push(socket);
    socket.on('message', (data: Buffer) => {
      const message = decodeServerMessage(data.toString('utf8'));
      if (!message) throw new Error(`Malformed message: ${data.toString('utf8')}`);
      this.inbox.push(message);
      this.waiting?.();
    });
    this.closed = new Promise((resolve) => {
      socket.on('close', (code, reason) => {
        resolve({ code, reason: reason.toString() });
      });
    });
  }

  send(message: ClientMessage): void {
    this.socket.send(encode(message));
  }

  /** The next message of this type, skipping any others before it. */
  async next<T extends ServerMessage['type']>(
    type: T,
  ): Promise<Extract<ServerMessage, { type: T }>> {
    for (;;) {
      const index = this.inbox.findIndex((message) => message.type === type);
      if (index >= 0) {
        const [found] = this.inbox.splice(0, index + 1).slice(-1);
        return found as Extract<ServerMessage, { type: T }>;
      }
      await new Promise<void>((resolve) => {
        this.waiting = resolve;
      });
    }
  }
}

interface ConnectOptions {
  readonly origin?: string | null;
  readonly path?: string;
  readonly headers?: Record<string, string>;
  /** Answer the server's pings, as browsers do. */
  readonly autoPong?: boolean;
}

/** Opens a connection the way the game does, or tries to. */
function open(options: ConnectOptions = {}): WebSocket {
  if (!server) throw new Error('No server');
  const path = options.path ?? `${PLAY_PATH}?v=${String(PROTOCOL_VERSION)}`;
  const origin = options.origin === undefined ? ORIGIN : options.origin;
  const socket = new WebSocket(`ws://127.0.0.1:${String(server.port)}${path}`, {
    headers: { ...(origin ? { Origin: origin } : {}), ...options.headers },
    autoPong: options.autoPong ?? true,
  });
  // Ending a connection that's still opening, after a test, isn't a failure.
  socket.on('error', () => undefined);
  sockets.push(socket);
  return socket;
}

async function connect(options?: ConnectOptions): Promise<Player> {
  const socket = open(options);
  await new Promise<void>((resolve, reject) => {
    socket.once('open', () => {
      resolve();
    });
    socket.once('error', reject);
  });
  return new Player(socket);
}

/** The HTTP status a refused connection gets. */
function refusal(options?: ConnectOptions): Promise<number> {
  const socket = open(options);
  return new Promise((resolve, reject) => {
    socket.once('unexpected-response', (_, response) => {
      resolve(response.statusCode ?? 0);
    });
    socket.once('open', () => {
      reject(new Error('Connected'));
    });
  });
}

async function httpGet(path: string) {
  if (!server) throw new Error('No server');
  return fetch(`http://127.0.0.1:${String(server.port)}${path}`);
}

/** Two players in a started game. */
async function game() {
  const host = await connect();
  host.send({ type: 'create', options: { rules: 'casual', target: null, shotClock: 30 } });
  const seat = await host.next('joined');
  const friend = await connect();
  friend.send({ type: 'join', room: seat.room });
  await host.next('table');
  await friend.next('table');
  return { host, friend, seat };
}

describe('HTTP', () => {
  it('answers the health check, saying nothing it should not', async () => {
    await start();
    const response = await httpGet(HEALTH_PATH);
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ status: 'ok', rooms: 0, players: 0 });
    expect(response.headers.get('cache-control')).toBe('no-store');
    expect(response.headers.get('x-content-type-options')).toBe('nosniff');
    expect(response.headers.get('content-security-policy')).toContain("default-src 'none'");
  });

  it('has nothing else to serve', async () => {
    await start();
    expect((await httpGet('/')).status).toBe(404);
    expect((await httpGet(`${HEALTH_PATH}/../admin`)).status).toBe(404);
  });
});

describe('connecting', () => {
  it('lets the game in from its own site', async () => {
    await start();
    const player = await connect();
    player.send({ type: 'ping' });
    await player.next('pong');
    expect(server?.stats().connections).toBe(1);
  });

  it('turns away other websites, and anything with no origin', async () => {
    await start();
    expect(await refusal({ origin: 'https://evil.example.com' })).toBe(403);
    expect(await refusal({ origin: null })).toBe(403);
  });

  it('has nothing at any other path', async () => {
    await start();
    expect(await refusal({ path: '/admin' })).toBe(404);
  });

  it('asks a page from another version of the game to refresh', async () => {
    await start();
    const old = new Player(open({ path: PLAY_PATH }));
    expect((await old.closed).code).toBe(CLOSE_OUTDATED);
    const newer = new Player(open({ path: `${PLAY_PATH}?v=${String(PROTOCOL_VERSION + 1)}` }));
    expect((await newer.closed).code).toBe(CLOSE_OUTDATED);
  });

  it('limits connections from one address at once', async () => {
    await start({ maxConnectionsPerIp: 2 });
    await connect();
    const second = await connect();
    expect(await refusal()).toBe(429);
    second.socket.close();
    await second.closed;
    await connect();
  });

  it('believes a proxy about addresses only when told to', async () => {
    await start({ maxConnectionsPerIp: 1 });
    await connect({ headers: { 'X-Forwarded-For': '198.51.100.1' } });
    expect(await refusal({ headers: { 'X-Forwarded-For': '198.51.100.2' } })).toBe(429);
  });

  it('counts each player behind a trusted proxy on their own', async () => {
    await start({ maxConnectionsPerIp: 1, trustProxy: true });
    await connect({ headers: { 'X-Forwarded-For': '198.51.100.1' } });
    // A forged first address doesn't help: only the proxy's own entry counts.
    await connect({ headers: { 'X-Forwarded-For': '198.51.100.1, 198.51.100.2' } });
    expect(await refusal({ headers: { 'X-Forwarded-For': '203.0.113.5, 198.51.100.2' } })).toBe(
      429,
    );
  });
});

describe('messages', () => {
  it('plays a game between two connections', async () => {
    await start();
    const { host, friend } = await game();
    host.send({ type: 'shoot', turn: 0, x: 0, pull: { x: 0, z: -MAX_PULL } });
    const seen = await host.next('shot');
    expect(await friend.next('shot')).toEqual(seen);
    expect(seen.table.turn).toBe(1);
    expect(server?.stats()).toMatchObject({ rooms: 1, players: 2, connections: 2 });
  });

  it('answers a malformed message, and cuts off a connection that keeps sending them', async () => {
    await start();
    const player = await connect();
    player.socket.send('{"type":"shoot","turn":0,"x":0,"pull":{"x":0,"z":-99}}');
    expect((await player.next('error')).code).toBe('bad-request');
    for (let i = 0; i < 4; i++) player.socket.send('nonsense');
    expect((await player.closed).code).toBe(1008);
  });

  it('accepts text only', async () => {
    await start();
    const player = await connect();
    player.socket.send(Buffer.from([1, 2, 3]));
    expect((await player.closed).code).toBe(1003);
  });

  it('cuts off a connection that floods the server', async () => {
    await start();
    const player = await connect();
    for (let i = 0; i < 40; i++) player.send({ type: 'ping' });
    expect((await player.closed).code).toBe(1008);
  });

  it('refuses a message too long to be a real one', async () => {
    await start();
    const player = await connect();
    player.socket.send(`{"type":"ping","pad":"${'x'.repeat(2000)}"}`);
    expect((await player.closed).code).toBe(1009);
  });
});

describe('connections that end', () => {
  it('tells the other player when a connection drops, and gives the seat back', async () => {
    await start();
    const { host, friend, seat } = await game();
    host.socket.close();
    expect(await friend.next('opponent')).toEqual({
      type: 'opponent',
      status: 'away',
      graceMs: DEFAULT_TIMING.awayGraceMs,
    });
    const back = await connect();
    back.send({ type: 'resume', room: seat.room, token: seat.token });
    expect((await back.next('table')).table.turn).toBe(0);
    expect(await friend.next('opponent')).toEqual({ type: 'opponent', status: 'here' });
  });

  it('ends an older connection when the same seat connects again', async () => {
    await start();
    const host = await connect();
    host.send({ type: 'create', options: { rules: 'casual', target: null, shotClock: 30 } });
    const joined = await host.next('joined');
    const tab = await connect();
    tab.send({ type: 'resume', room: joined.room, token: joined.token });
    expect((await tab.next('joined')).seat).toBe(1);
    expect((await host.closed).code).toBe(REPLACED);
  });

  it('closes connections that stop answering', async () => {
    await start({}, 50);
    // A connection whose other end has vanished answers no pings.
    const player = await connect({ autoPong: false });
    expect((await player.closed).code).toBe(1006);
    await vi.waitFor(() => {
      expect(server?.stats().connections).toBe(0);
    });
  });

  it('tells everyone when it shuts down', async () => {
    const running = await start();
    const { host } = await game();
    const closing = running.close();
    expect((await host.closed).code).toBe(1012);
    await closing;
    server = null;
  });
});

describe('signed-in players', () => {
  const QUICK = { rules: 'casual', target: null, shotClock: 30 } as const;
  let codes: string[] = [];

  async function startWithAccounts() {
    codes = [];
    server = await startGameServer(
      {
        ...CONFIG,
        accounts: {
          databaseUrl: 'memory:',
          smtp: null,
          mailDir: null,
          secureCookies: false,
          retentionDays: 730,
          google: null,
        },
      },
      {
        log: silentLogger,
        mailer: {
          send: (email) => {
            codes.push(/\d{6}/.exec(email.subject)?.[0] ?? '');
            return Promise.resolve();
          },
        },
      },
    );
  }

  const api = (
    path: string,
    init: { method?: string; body?: string; headers?: Record<string, string> } = {},
  ) => {
    if (!server) throw new Error('No server');
    return fetch(`http://127.0.0.1:${String(server.port)}/api/${path}`, {
      ...init,
      headers: { Origin: ORIGIN, 'Content-Type': 'application/json', ...init.headers },
    });
  };

  /** Signs in, returning the cookie the browser would keep. */
  async function signIn(email: string): Promise<string> {
    await api('sign-in', { method: 'POST', body: JSON.stringify({ email }) });
    const verified = await api('verify', {
      method: 'POST',
      body: JSON.stringify({ email, code: codes.at(-1) }),
    });
    return verified.headers.get('set-cookie')?.split(';')[0] ?? '';
  }

  it('play as their accounts, and a quick match between two of them is rated', async () => {
    await startWithAccounts();
    const anna = await connect({ headers: { Cookie: await signIn('anna@example.com') } });
    const benCookie = await signIn('ben@example.com');
    const ben = await connect({ headers: { Cookie: benCookie } });
    anna.send({ type: 'quick', options: QUICK });
    await anna.next('waiting');
    ben.send({ type: 'quick', options: QUICK });

    const table = await ben.next('table');
    expect(table.rated).toBe(true);
    expect(table.players[1]?.rating).toBe(1200);
    expect(table.players[2]?.name).toMatch(/^[A-Z][a-z]+ [A-Z][a-z]+ \d+$/);

    // Ben walks out: Anna wins, and both ratings move.
    ben.send({ type: 'leave' });
    expect((await anna.next('rated')).changes).toEqual({
      1: { before: 1200, after: 1216 },
      2: { before: 1200, after: 1184 },
    });
    expect(await anna.next('over')).toMatchObject({ reason: 'forfeit', winner: 1 });

    await vi.waitFor(async () => {
      const me = (await (await api('me', { headers: { Cookie: benCookie } })).json()) as {
        account: { rating: number; games: number; wins: number };
      };
      expect(me.account).toMatchObject({ rating: 1184, games: 1, wins: 0 });
    });
  });

  it('play as guests without a session, unrated', async () => {
    await startWithAccounts();
    const anna = await connect({ headers: { Cookie: await signIn('anna@example.com') } });
    const guest = await connect({ headers: { Cookie: `carrom-session=${'x'.repeat(43)}` } });
    anna.send({ type: 'quick', options: QUICK });
    await anna.next('waiting');
    guest.send({ type: 'quick', options: QUICK });
    const table = await guest.next('table');
    expect(table.rated).toBe(false);
    expect(table.players[2]).toBeNull();
    expect(table.players[1]).not.toBeNull();
  });
});
