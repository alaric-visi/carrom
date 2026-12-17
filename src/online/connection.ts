import {
  CLOSE_OUTDATED,
  CLOSE_REPLACED,
  decodeServerMessage,
  encode,
  versionedUrl,
  type ClientMessage,
  type ServerMessage,
} from './protocol';

/** The parts of a browser WebSocket used here, so tests can stand in for one. */
export interface SocketLike {
  readonly readyState: number;
  send(data: string): void;
  close(code?: number, reason?: string): void;
  onopen: ((event: Event) => void) | null;
  onmessage: ((event: MessageEvent) => void) | null;
  onclose: ((event: CloseEvent) => void) | null;
  onerror: ((event: Event) => void) | null;
}

export interface ConnectionEvents {
  /** Connected; `again` after a dropped connection came back. */
  opened(again: boolean): void;
  message(message: ServerMessage): void;
  /** A working connection dropped. It is being made again. */
  dropped(): void;
  /**
   * Gave up: the server can't be reached, the seat was opened somewhere
   * else, or the server runs a different version of the game.
   */
  failed(reason: 'offline' | 'elsewhere' | 'outdated'): void;
}

export interface ConnectionDeps {
  readonly open: (url: string) => SocketLike;
  readonly now: () => number;
  readonly random: () => number;
}

const OPEN = 1;
const CLOSED = 3;
/** Tries before giving up: a few for a server that never answered, more for one that dropped. */
const FIRST_TRIES = 3;
const LATER_TRIES = 10;
const FIRST_DELAY_MS = 500;
const MAX_DELAY_MS = 8000;
/** A ping this often; a connection silent for longer than SILENT_MS is treated as dropped. */
const PING_MS = 15_000;
const SILENT_MS = 40_000;
/** A connection not made in this time is given up and tried again. */
const CONNECT_TIMEOUT_MS = 10_000;

const browserDeps: ConnectionDeps = {
  open: (url) => new WebSocket(url),
  now: () => performance.now(),
  random: Math.random,
};

/**
 * A WebSocket to the game server that comes back by itself. A dropped
 * connection is made again after a growing, jittered delay (0.5 s, 1 s,
 * 2 s... up to 8 s), so many players reconnecting at once don't all hit the
 * server together. Messages are checked before they're passed on.
 */
export class Connection {
  private socket: SocketLike | null = null;
  private tries = 0;
  private everOpened = false;
  private ended = false;
  private retry: ReturnType<typeof setTimeout> | null = null;
  private heartbeat: ReturnType<typeof setInterval> | null = null;
  private connecting: ReturnType<typeof setTimeout> | null = null;
  private lastHeard = 0;

  constructor(
    private readonly url: string,
    private readonly events: ConnectionEvents,
    private readonly deps: ConnectionDeps = browserDeps,
  ) {}

  connect(): void {
    if (this.ended) return;
    let socket: SocketLike;
    try {
      socket = this.deps.open(versionedUrl(this.url));
    } catch {
      this.scheduleRetry();
      return;
    }
    this.socket = socket;
    // Each socket ends once, however the browser reports it.
    let over = false;
    const lost = (code: number) => {
      if (over) return;
      over = true;
      this.stopConnecting();
      this.stopHeartbeat();
      if (this.socket === socket) this.socket = null;
      if (this.ended) return;
      if (code === CLOSE_REPLACED || code === CLOSE_OUTDATED) {
        this.ended = true;
        this.events.failed(code === CLOSE_REPLACED ? 'elsewhere' : 'outdated');
        return;
      }
      if (this.tries === 0 && this.everOpened) this.events.dropped();
      this.scheduleRetry();
    };
    this.connecting = setTimeout(() => {
      this.connecting = null;
      socket.onclose = null;
      socket.close();
      lost(0);
    }, CONNECT_TIMEOUT_MS);
    socket.onopen = () => {
      this.stopConnecting();
      const again = this.everOpened;
      this.tries = 0;
      this.everOpened = true;
      this.lastHeard = this.deps.now();
      this.startHeartbeat();
      this.events.opened(again);
    };
    socket.onmessage = (event) => {
      this.lastHeard = this.deps.now();
      if (typeof event.data !== 'string') return;
      const message = decodeServerMessage(event.data);
      if (message) this.events.message(message);
    };
    socket.onclose = (event) => {
      lost(event.code);
    };
    // Usually a close follows an error. Not always: a connection the page's
    // security policy blocks is closed at once, and never reports a close.
    socket.onerror = () => {
      if (socket.readyState === CLOSED) lost(0);
    };
  }

  /** Sends a message. False if there's no connection just now. */
  send(message: ClientMessage): boolean {
    if (this.socket?.readyState !== OPEN) return false;
    this.socket.send(encode(message));
    return true;
  }

  /** Closes the connection for good. */
  close(): void {
    this.ended = true;
    if (this.retry) clearTimeout(this.retry);
    this.retry = null;
    this.stopConnecting();
    this.stopHeartbeat();
    const socket = this.socket;
    this.socket = null;
    socket?.close(1000, 'Done');
  }

  private scheduleRetry(): void {
    if (this.tries >= (this.everOpened ? LATER_TRIES : FIRST_TRIES)) {
      this.ended = true;
      this.events.failed('offline');
      return;
    }
    const delay = Math.min(MAX_DELAY_MS, FIRST_DELAY_MS * 2 ** this.tries);
    this.tries++;
    this.retry = setTimeout(
      () => {
        this.retry = null;
        this.connect();
      },
      delay + this.deps.random() * delay * 0.5,
    );
  }

  private startHeartbeat(): void {
    this.stopHeartbeat();
    this.heartbeat = setInterval(() => {
      if (this.deps.now() - this.lastHeard > SILENT_MS) {
        // Quiet too long: the connection is dead, though the browser may not
        // notice for minutes. Let it go and make a new one.
        const dead = this.socket;
        this.socket = null;
        this.stopHeartbeat();
        if (dead) {
          dead.onclose = null;
          dead.onerror = null;
          dead.onmessage = null;
          dead.close(4001, 'Silent');
        }
        this.events.dropped();
        this.scheduleRetry();
        return;
      }
      this.send({ type: 'ping' });
    }, PING_MS);
  }

  private stopConnecting(): void {
    if (this.connecting) clearTimeout(this.connecting);
    this.connecting = null;
  }

  private stopHeartbeat(): void {
    if (this.heartbeat) clearInterval(this.heartbeat);
    this.heartbeat = null;
  }
}
