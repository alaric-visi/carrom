import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import type { AddressInfo } from 'node:net';
import type { Duplex } from 'node:stream';
import { WebSocketServer, type WebSocket } from 'ws';
import type { Player } from '../src/game/types';
import {
  CLOSE_OUTDATED,
  CLOSE_REPLACED,
  decodeClientMessage,
  encode,
  MAX_CLIENT_MESSAGE,
  PROTOCOL_VERSION,
  type ServerMessage,
} from '../src/online/protocol';
import { AccountStore } from './accounts';
import { Api, API_PREFIX } from './api';
import type { ServerConfig } from './config';
import { openDb, type Db } from './db';
import { Lobby, type Client } from './lobby';
import { errorFields, type Logger } from './log';
import { devMailer, smtpMailer, type Mailer } from './mail';
import { KeyedLimiter, TokenBucket } from './rateLimit';
import { tidyAccounts } from './retention';
import type { Room, SeatAccount } from './room';
import type { ErrorTracker } from './tracker';

/** The WebSocket's path. Everything else but the health check is a 404. */
export const PLAY_PATH = '/play';
export const HEALTH_PATH = '/healthz';

/** Messages from one connection: a burst of 20, then 10 a second. Shots and pings need far fewer. */
const MESSAGE_BURST = 20;
const MESSAGES_PER_SECOND = 10;
/** New connections per address: a burst of 30, then one a second. */
const CONNECT_BURST = 30;
const CONNECTS_PER_SECOND = 1;
/** Malformed messages a connection may send before it's cut off. */
const MAX_BAD_MESSAGES = 5;
/** How often connections are checked for life; one that misses a check is closed. */
const HEARTBEAT_MS = 20_000;
/**
 * How often run-out sessions and sign-in codes are deleted, and long-unused
 * accounts warned and removed.
 */
const SWEEP_MS = 60 * 60 * 1000;

/** WebSocket close codes. */
const POLICY_VIOLATION = 1008;
const UNSUPPORTED_DATA = 1003;
const SERVICE_RESTART = 1012;
/** Our own: this seat was taken over by a newer connection (the same player, on another tab). */
export const REPLACED = CLOSE_REPLACED;

export interface GameServer {
  readonly port: number;
  stats(): { rooms: number; players: number; connections: number };
  /** Stops taking connections, tells everyone the server is restarting, and closes. */
  close(): Promise<void>;
}

export interface ServerDeps {
  readonly log: Logger;
  readonly random?: () => number;
  readonly now?: () => number;
  /** How often to check connections are alive. Only tests change it. */
  readonly heartbeatMs?: number;
  /** Tests: catch sign-in emails instead of sending them. */
  readonly mailer?: Mailer;
  /** Tests: a database already open. */
  readonly db?: Db;
  /** Where errors go besides the log. */
  readonly tracker?: ErrorTracker;
  /** Tests: stand in for Google. */
  readonly fetcher?: typeof fetch;
}

const headers = {
  'Content-Type': 'application/json; charset=utf-8',
  'Cache-Control': 'no-store',
  'X-Content-Type-Options': 'nosniff',
  'Content-Security-Policy': "default-src 'none'; frame-ancestors 'none'",
};

function respond(response: ServerResponse, status: number, body: unknown): void {
  response.writeHead(status, headers);
  response.end(JSON.stringify(body));
}

/** Refuses an upgrade before it becomes a WebSocket. */
function refuseUpgrade(socket: Duplex, status: number, reason: string): void {
  socket.end(
    `HTTP/1.1 ${String(status)} ${reason}\r\nConnection: close\r\nContent-Length: 0\r\n\r\n`,
  );
}

/**
 * The caller's address. Behind a trusted proxy that's the last address it
 * added to X-Forwarded-For; anything earlier in the header could be forged.
 */
export function clientAddress(request: IncomingMessage, trustProxy: boolean): string {
  const forwarded = request.headers['x-forwarded-for'];
  if (trustProxy && typeof forwarded === 'string') {
    const last = forwarded.split(',').at(-1)?.trim();
    if (last) return last;
  }
  return request.socket.remoteAddress ?? 'unknown';
}

/** Starts the game server: a health check over HTTP and the game itself over a WebSocket. */
export async function startGameServer(config: ServerConfig, deps: ServerDeps): Promise<GameServer> {
  const { log } = deps;
  const now = deps.now ?? Date.now;
  const allowed = new Set(config.allowedOrigins);

  // Accounts, if there's a database.
  const db = config.accounts ? (deps.db ?? (await openDb(config.accounts.databaseUrl))) : null;
  const accounts = db
    ? new AccountStore(db, { now, retentionDays: config.accounts?.retentionDays })
    : null;
  const mailer = !config.accounts
    ? null
    : (deps.mailer ??
      (config.accounts.smtp
        ? smtpMailer(config.accounts.smtp.url, config.accounts.smtp.from)
        : devMailer(log, config.accounts.mailDir)));
  const api = new Api({
    accounts,
    mailer,
    google: config.accounts?.google ?? null,
    tracker: deps.tracker ?? null,
    allowedOrigins: allowed,
    secureCookies: config.accounts?.secureCookies ?? false,
    log,
    now,
    fetcher: deps.fetcher,
  });

  const lobby = new Lobby({
    timing: config.timing,
    maxRooms: config.maxRooms,
    log,
    random: deps.random,
    now,
    onRated: (result) => {
      accounts?.recordResult(result.winner, result.loser).catch((error: unknown) => {
        log.error('rating.failed', errorFields(error));
      });
    },
  });
  const connectLimits = new KeyedLimiter(CONNECT_BURST, CONNECTS_PER_SECOND, now);
  const openPerAddress = new Map<string, number>();
  const sockets = new Set<WebSocket>();

  const http = createServer((request, response) => {
    const path = new URL(request.url ?? '/', 'http://server').pathname;
    if (request.method === 'GET' && path === HEALTH_PATH) {
      respond(response, 200, { status: 'ok', rooms: lobby.roomCount, players: lobby.playerCount });
    } else if (path.startsWith(API_PREFIX)) {
      void api.handle(request, response, clientAddress(request, config.trustProxy));
    } else {
      respond(response, 404, { error: 'not found' });
    }
  });

  const wss = new WebSocketServer({
    noServer: true,
    maxPayload: MAX_CLIENT_MESSAGE,
    // Compression costs memory per connection, for messages a few hundred bytes long.
    perMessageDeflate: false,
  });

  http.on('upgrade', (request: IncomingMessage, socket: Duplex, head: Buffer) => {
    const path = new URL(request.url ?? '/', 'http://server').pathname;
    if (path !== PLAY_PATH) {
      refuseUpgrade(socket, 404, 'Not Found');
      return;
    }
    // Browsers always send Origin with a WebSocket, and pages can't fake it:
    // this is what stops other websites using the server.
    const origin = request.headers.origin;
    if (!origin || !allowed.has(origin)) {
      log.warn('connection.refused', { reason: 'origin' });
      refuseUpgrade(socket, 403, 'Forbidden');
      return;
    }
    const address = clientAddress(request, config.trustProxy);
    const open = openPerAddress.get(address) ?? 0;
    if (open >= config.maxConnectionsPerIp || !connectLimits.take(address)) {
      log.warn('connection.refused', { reason: 'rate' });
      refuseUpgrade(socket, 429, 'Too Many Requests');
      return;
    }
    const version = new URL(request.url ?? '/', 'http://server').searchParams.get('v');
    // The sign-in cookie comes with the connection: the player plays as their account.
    void signedIn(request).then((account) => {
      if (socket.destroyed) return;
      wss.handleUpgrade(request, socket, head, (ws) => {
        // A page from an older or newer deploy: tell it, so it can ask the player to refresh.
        if (version !== String(PROTOCOL_VERSION)) {
          log.info('connection.refused', { reason: 'version' });
          ws.close(CLOSE_OUTDATED, 'Different version');
          return;
        }
        accept(ws, address, account);
      });
    });
  });

  /** The account signed in on a connection. If that can't be checked, the player plays as a guest. */
  async function signedIn(request: IncomingMessage): Promise<SeatAccount | null> {
    try {
      const account = await api.accountFor(request);
      return (
        account && {
          id: account.id,
          name: account.name,
          rating: account.rating,
          games: account.games,
        }
      );
    } catch (error) {
      log.error('connection.account', errorFields(error));
      return null;
    }
  }

  function accept(ws: WebSocket, address: string, account: SeatAccount | null): void {
    sockets.add(ws);
    openPerAddress.set(address, (openPerAddress.get(address) ?? 0) + 1);
    const messages = new TokenBucket(MESSAGE_BURST, MESSAGES_PER_SECOND, now);
    let badMessages = 0;
    let alive = true;

    const client: Client & { alive: () => boolean; ping: () => void } = {
      ip: address,
      account,
      queued: null,
      room: null as Room | null,
      seat: null as Player | null,
      send(message: ServerMessage) {
        if (ws.readyState === ws.OPEN) ws.send(encode(message));
      },
      replaced() {
        ws.close(REPLACED, 'Seat taken by another connection');
      },
      alive: () => alive,
      ping() {
        alive = false;
        ws.ping();
      },
    };
    heartbeats.set(ws, client);

    ws.on('pong', () => {
      alive = true;
    });
    ws.on('message', (data, isBinary) => {
      alive = true;
      if (isBinary) {
        ws.close(UNSUPPORTED_DATA, 'Text only');
        return;
      }
      if (!messages.take()) {
        log.warn('limit.messages');
        ws.close(POLICY_VIOLATION, 'Too many messages');
        return;
      }
      const message = decodeClientMessage(Buffer.isBuffer(data) ? data.toString('utf8') : '');
      if (!message) {
        badMessages++;
        client.send({ type: 'error', code: 'bad-request' });
        if (badMessages >= MAX_BAD_MESSAGES) ws.close(POLICY_VIOLATION, 'Malformed messages');
        return;
      }
      try {
        lobby.handle(client, message);
      } catch (error) {
        log.error('message.failed', { type: message.type, ...errorFields(error) });
        client.send({ type: 'error', code: 'server' });
      }
    });
    ws.on('close', () => {
      sockets.delete(ws);
      heartbeats.delete(ws);
      const left = (openPerAddress.get(address) ?? 1) - 1;
      if (left > 0) openPerAddress.set(address, left);
      else openPerAddress.delete(address);
      try {
        lobby.disconnect(client);
      } catch (error) {
        log.error('disconnect.failed', errorFields(error));
      }
    });
    ws.on('error', (error) => {
      log.warn('connection.error', errorFields(error));
    });
  }

  // Closes connections that have gone quiet without closing (a phone that lost signal).
  const heartbeats = new Map<WebSocket, { alive: () => boolean; ping: () => void }>();
  const heartbeat = setInterval(() => {
    for (const [ws, client] of heartbeats) {
      if (!client.alive()) ws.terminate();
      else client.ping();
    }
    lobby.sweep();
    connectLimits.sweep();
    api.sweep();
  }, deps.heartbeatMs ?? HEARTBEAT_MS);
  heartbeat.unref();
  const sweep = setInterval(() => {
    if (!accounts) return;
    tidyAccounts(accounts, mailer, log).catch((error: unknown) => {
      log.error('sweep.failed', errorFields(error));
    });
  }, SWEEP_MS);
  sweep.unref();

  await new Promise<void>((resolve, reject) => {
    http.once('error', reject);
    http.listen(config.port, config.host, () => {
      http.off('error', reject);
      resolve();
    });
  });
  const { port } = http.address() as AddressInfo;

  return {
    port,
    stats: () => ({
      rooms: lobby.roomCount,
      players: lobby.playerCount,
      connections: sockets.size,
    }),
    close: async () => {
      clearInterval(heartbeat);
      clearInterval(sweep);
      lobby.closeAll();
      for (const ws of sockets) ws.close(SERVICE_RESTART, 'Server restarting');
      await new Promise<void>((resolve) => {
        wss.close(() => {
          resolve();
        });
      });
      for (const ws of sockets) ws.terminate();
      await new Promise<void>((resolve) => {
        http.close(() => {
          resolve();
        });
        http.closeAllConnections();
      });
      // A database the tests opened is theirs to close.
      if (db && !deps.db) await db.close();
    },
  };
}
