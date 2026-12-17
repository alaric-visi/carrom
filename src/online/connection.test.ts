import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Connection, type ConnectionEvents, type SocketLike } from './connection';
import { CLOSE_OUTDATED, CLOSE_REPLACED, PROTOCOL_VERSION, encode } from './protocol';

const URL = 'wss://play.example.com/play';

/** Stands in for a browser WebSocket. Tests open, message and close it by hand. */
class FakeSocket implements SocketLike {
  readyState = 0;
  readonly sent: string[] = [];
  closedWith: number | undefined;
  onopen: ((event: Event) => void) | null = null;
  onmessage: ((event: MessageEvent) => void) | null = null;
  onclose: ((event: CloseEvent) => void) | null = null;
  onerror: ((event: Event) => void) | null = null;

  constructor(readonly url: string) {}

  send(data: string): void {
    this.sent.push(data);
  }

  close(code?: number): void {
    this.closedWith = code;
    this.readyState = 3;
  }

  open(): void {
    this.readyState = 1;
    this.onopen?.(new Event('open'));
  }

  receive(data: unknown): void {
    this.onmessage?.({ data } as MessageEvent);
  }

  drop(code = 1006): void {
    this.readyState = 3;
    this.onclose?.({ code } as CloseEvent);
  }

  /** How a browser reports a connection its security policy blocked: an error, and no close. */
  block(): void {
    this.readyState = 3;
    this.onerror?.(new Event('error'));
  }
}

let sockets: FakeSocket[];
let events: { [K in keyof ConnectionEvents]: ReturnType<typeof vi.fn> };
let throwOnOpen: boolean;

function connection() {
  const made = new Connection(URL, events as unknown as ConnectionEvents, {
    open: (url) => {
      if (throwOnOpen) throw new Error('Blocked');
      const socket = new FakeSocket(url);
      sockets.push(socket);
      return socket;
    },
    now: () => Date.now(),
    // No jitter, so delays are exact.
    random: () => 0,
  });
  made.connect();
  return made;
}

const latest = () => {
  const socket = sockets.at(-1);
  if (!socket) throw new Error('No socket');
  return socket;
};

beforeEach(() => {
  vi.useFakeTimers();
  sockets = [];
  throwOnOpen = false;
  events = { opened: vi.fn(), message: vi.fn(), dropped: vi.fn(), failed: vi.fn() };
});
afterEach(() => {
  vi.useRealTimers();
});

describe('Connection', () => {
  it('asks the server for this version of the messages', () => {
    connection();
    expect(latest().url).toBe(`${URL}?v=${String(PROTOCOL_VERSION)}`);
  });

  it('says when it is open, and sends messages', () => {
    const made = connection();
    expect(made.send({ type: 'ping' })).toBe(false);
    latest().open();
    expect(events.opened).toHaveBeenCalledWith(false);
    expect(made.send({ type: 'ready' })).toBe(true);
    expect(latest().sent).toEqual([encode({ type: 'ready' })]);
  });

  it('passes on messages that check out, and drops the rest', () => {
    connection();
    latest().open();
    latest().receive(encode({ type: 'pong' }));
    latest().receive('{"type":"pong","extra":1}');
    latest().receive('not json');
    latest().receive(new ArrayBuffer(4));
    expect(events.message).toHaveBeenCalledTimes(1);
    expect(events.message).toHaveBeenCalledWith({ type: 'pong' });
  });

  it('tries a few times to reach a server that never answers, then gives up', () => {
    connection();
    latest().drop();
    vi.advanceTimersByTime(500);
    expect(sockets).toHaveLength(2);
    latest().drop();
    vi.advanceTimersByTime(999);
    expect(sockets).toHaveLength(2);
    vi.advanceTimersByTime(1);
    expect(sockets).toHaveLength(3);
    latest().drop();
    vi.advanceTimersByTime(2000);
    latest().drop();
    expect(events.failed).toHaveBeenCalledWith('offline');
    expect(events.dropped).not.toHaveBeenCalled();
    vi.advanceTimersByTime(60_000);
    expect(sockets).toHaveLength(4);
  });

  it('comes back after a working connection drops', () => {
    connection();
    latest().open();
    latest().drop();
    expect(events.dropped).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(500);
    latest().drop();
    vi.advanceTimersByTime(1000);
    latest().open();
    expect(events.opened).toHaveBeenLastCalledWith(true);
    expect(events.dropped).toHaveBeenCalledTimes(1);
  });

  it('waits longer between tries, up to a limit', () => {
    connection();
    latest().open();
    let waited = 0;
    for (let tries = 0; tries < 10; tries++) {
      const before = sockets.length;
      latest().drop();
      let ms = 0;
      while (sockets.length === before) {
        vi.advanceTimersByTime(100);
        ms += 100;
      }
      waited = ms;
    }
    expect(waited).toBe(8000);
    latest().drop();
    expect(events.failed).toHaveBeenCalledWith('offline');
  });

  it('stops for good when the seat is taken by another tab', () => {
    connection();
    latest().open();
    latest().drop(CLOSE_REPLACED);
    expect(events.failed).toHaveBeenCalledWith('elsewhere');
    vi.advanceTimersByTime(60_000);
    expect(sockets).toHaveLength(1);
  });

  it('stops for good when the server runs another version', () => {
    connection();
    latest().drop(CLOSE_OUTDATED);
    expect(events.failed).toHaveBeenCalledWith('outdated');
  });

  it('notices a connection the browser blocked, which never reports closing', () => {
    connection();
    latest().block();
    latest().drop();
    vi.advanceTimersByTime(500);
    expect(sockets).toHaveLength(2);
  });

  it('ignores an error that a close will follow', () => {
    connection();
    latest().open();
    latest().readyState = 2;
    latest().onerror?.(new Event('error'));
    expect(events.dropped).not.toHaveBeenCalled();
  });

  it('tries again if the socket cannot even be made', () => {
    throwOnOpen = true;
    connection();
    throwOnOpen = false;
    vi.advanceTimersByTime(500);
    expect(sockets).toHaveLength(1);
  });

  it('gives up on a connection that takes too long to open', () => {
    connection();
    vi.advanceTimersByTime(10_000);
    expect(sockets[0]?.closedWith).toBeUndefined();
    expect(sockets[0]?.readyState).toBe(3);
    vi.advanceTimersByTime(500);
    expect(sockets).toHaveLength(2);
  });

  it('pings to keep the connection alive', () => {
    connection();
    latest().open();
    vi.advanceTimersByTime(15_000);
    expect(latest().sent).toEqual([encode({ type: 'ping' })]);
  });

  it('treats a connection that has gone silent as dropped', () => {
    connection();
    const first = latest();
    first.open();
    vi.advanceTimersByTime(45_000);
    expect(events.dropped).toHaveBeenCalledTimes(1);
    expect(first.closedWith).toBe(4001);
    vi.advanceTimersByTime(500);
    expect(sockets).toHaveLength(2);
    // The old socket closing late changes nothing.
    first.drop();
    expect(events.dropped).toHaveBeenCalledTimes(1);
  });

  it('stays quiet while messages keep coming', () => {
    connection();
    latest().open();
    for (let i = 0; i < 10; i++) {
      vi.advanceTimersByTime(14_000);
      latest().receive(encode({ type: 'pong' }));
    }
    expect(events.dropped).not.toHaveBeenCalled();
  });

  it('closes for good when asked', () => {
    const made = connection();
    latest().open();
    made.close();
    expect(latest().closedWith).toBe(1000);
    latest().drop(1000);
    vi.advanceTimersByTime(60_000);
    expect(sockets).toHaveLength(1);
    expect(events.dropped).not.toHaveBeenCalled();
    made.connect();
    expect(sockets).toHaveLength(1);
  });

  it('cancels a planned retry when closed', () => {
    const made = connection();
    latest().drop();
    made.close();
    vi.advanceTimersByTime(60_000);
    expect(sockets).toHaveLength(1);
  });
});
