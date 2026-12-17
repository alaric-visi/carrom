import { describe, expect, it } from 'vitest';
import { createLogger, errorFields } from './log';
import {
  fingerprintOf,
  parseDsn,
  parseFrame,
  sentryEvent,
  sentryTracker,
  trackedLogger,
  type TrackedError,
} from './tracker';

const DSN = 'https://public123@o42.ingest.sentry.io/4567';

/** A tracker that records each envelope instead of sending it. */
function tracker(answer = 200) {
  const envelopes: { url: string; headers: Record<string, string>; lines: unknown[] }[] = [];
  const lines: string[] = [];
  let clock = Date.UTC(2026, 11, 17, 12);
  const instance = sentryTracker({
    dsn: DSN,
    environment: 'production',
    release: 'server-1',
    log: createLogger('warn', (line) => lines.push(line)),
    now: () => clock,
    fetcher: ((url: string, init: RequestInit) => {
      envelopes.push({
        url,
        headers: init.headers as Record<string, string>,
        lines: (init.body as string).split('\n').map((line) => JSON.parse(line) as unknown),
      });
      return answer === 0
        ? Promise.reject(new Error('Network down'))
        : Promise.resolve(new Response(null, { status: answer }));
    }) as typeof fetch,
  });
  return {
    instance,
    envelopes,
    lines,
    tick: (ms: number) => {
      clock += ms;
    },
  };
}

const BROWSER_ERROR: TrackedError = {
  source: 'browser',
  name: 'TypeError',
  message: "Cannot read properties of undefined (reading 'x')",
  frames: ['at drawBoard (/assets/Scene-abc.js:1:2345)', 'at /assets/index-def.js:3:44'],
  fingerprint: 'abc123def456',
  release: 'site-9',
  path: '/',
  ua: 'Mozilla/5.0',
};

const settle = () => new Promise((done) => setTimeout(done, 0));

describe('DSNs', () => {
  it('give where to send, and the key', () => {
    expect(parseDsn(DSN)).toEqual({
      endpoint: 'https://o42.ingest.sentry.io/api/4567/envelope/',
      publicKey: 'public123',
    });
    // A self-hosted tracker under a path, such as GlitchTip.
    expect(parseDsn('https://key@errors.example.com/glitchtip/7')).toEqual({
      endpoint: 'https://errors.example.com/glitchtip/api/7/envelope/',
      publicKey: 'key',
    });
    expect(parseDsn('http://key@localhost:8000/1')?.endpoint).toBe(
      'http://localhost:8000/api/1/envelope/',
    );
  });

  it.each([
    'not a url',
    'https://o42.ingest.sentry.io/4567',
    'https://key@o42.ingest.sentry.io/',
    'https://key@o42.ingest.sentry.io/project',
    'http://key@errors.example.com/1',
  ])('refuses %s', (dsn) => {
    expect(parseDsn(dsn)).toBeNull();
  });
});

describe('stack frames', () => {
  it.each([
    [
      'at drawBoard (https://x/assets/a.js:10:20)',
      { function: 'drawBoard', filename: 'https://x/assets/a.js', lineno: 10, colno: 20 },
    ],
    ['at /assets/a.js:1:2', { filename: '/assets/a.js', lineno: 1, colno: 2 }],
    [
      'drawBoard@https://x/assets/a.js:3:4',
      { function: 'drawBoard', filename: 'https://x/assets/a.js', lineno: 3, colno: 4 },
    ],
    ['@https://x/a.js:3:4', { filename: 'https://x/a.js', lineno: 3, colno: 4 }],
  ])('reads %s', (line, frame) => {
    expect(parseFrame(line)).toEqual({ ...frame, in_app: true });
  });

  it('marks library and Node frames as not the game’s own', () => {
    expect(parseFrame('at f (/app/node_modules/pg/lib/client.js:1:2)')?.in_app).toBe(false);
    expect(parseFrame('at process (node:internal/process:1:2)')?.in_app).toBe(false);
    expect(parseFrame('Error: boom')).toBeNull();
  });
});

describe('events', () => {
  it('carry the fault and where, and nothing about the player', () => {
    const event = sentryEvent(BROWSER_ERROR, {
      environment: 'production',
      release: 'server-1',
      eventId: 'e'.repeat(32),
      now: 1_800_000_000_000,
    });
    expect(event).toEqual({
      event_id: 'e'.repeat(32),
      timestamp: 1_800_000_000,
      platform: 'javascript',
      level: 'error',
      logger: 'browser',
      environment: 'production',
      release: 'site-9',
      exception: {
        values: [
          {
            type: 'TypeError',
            value: "Cannot read properties of undefined (reading 'x')",
            stacktrace: {
              frames: [
                { filename: '/assets/index-def.js', lineno: 3, colno: 44, in_app: true },
                {
                  function: 'drawBoard',
                  filename: '/assets/Scene-abc.js',
                  lineno: 1,
                  colno: 2345,
                  in_app: true,
                },
              ],
            },
          },
        ],
      },
      tags: { source: 'browser', path: '/' },
      fingerprint: ['abc123def456'],
      request: { headers: { 'User-Agent': 'Mozilla/5.0' } },
    });
    expect(JSON.stringify(event)).not.toMatch(/user|ip_address/);
  });

  it('fall back to the server’s release, and leave out what they lack', () => {
    const event = sentryEvent(
      { source: 'server', name: 'api.failed', message: 'boom', frames: [], fingerprint: 'f' },
      { environment: 'staging', release: null, eventId: 'e', now: 0 },
    );
    expect(event).not.toHaveProperty('release');
    expect(event).not.toHaveProperty('request');
    expect(event.platform).toBe('node');
    expect(event.exception).toEqual({ values: [{ type: 'api.failed', value: 'boom' }] });
  });

  it('group the same fault, whatever the numbers in it', () => {
    expect(fingerprintOf('E', 'index 5 of 9', 'at f (a.js:1:2)')).toBe(
      fingerprintOf('E', 'index 17 of 20', 'at f (a.js:1:2)'),
    );
    expect(fingerprintOf('E', 'boom')).not.toBe(fingerprintOf('E', 'bang'));
  });
});

describe('sending to the tracker', () => {
  it('posts an envelope with the key', async () => {
    const { instance, envelopes } = tracker();
    instance.capture(BROWSER_ERROR);
    await settle();
    expect(envelopes).toHaveLength(1);
    const [envelope] = envelopes;
    expect(envelope?.url).toBe('https://o42.ingest.sentry.io/api/4567/envelope/');
    expect(envelope?.headers['X-Sentry-Auth']).toContain('sentry_key=public123');
    expect(envelope?.headers['Content-Type']).toBe('application/x-sentry-envelope');
    const [header, item, event] = envelope?.lines ?? [];
    expect(header).toMatchObject({ event_id: (event as { event_id: string }).event_id });
    expect(item).toMatchObject({ type: 'event' });
    expect(event).toMatchObject({ exception: { values: [{ type: 'TypeError' }] } });
  });

  it('sends the same fault once in ten minutes', async () => {
    const { instance, envelopes, tick } = tracker();
    instance.capture(BROWSER_ERROR);
    instance.capture(BROWSER_ERROR);
    tick(9 * 60_000);
    instance.capture(BROWSER_ERROR);
    tick(60_000);
    instance.capture(BROWSER_ERROR);
    await settle();
    expect(envelopes).toHaveLength(2);
  });

  it('sends only so many in a storm', async () => {
    const { instance, envelopes } = tracker();
    for (let i = 0; i < 100; i++) instance.capture({ ...BROWSER_ERROR, fingerprint: String(i) });
    await settle();
    expect(envelopes).toHaveLength(20);
  });

  it('notes a failure to send as a warning, never an error, and never throws', async () => {
    for (const answer of [429, 0]) {
      const { instance, lines } = tracker(answer);
      expect(() => {
        instance.capture(BROWSER_ERROR);
      }).not.toThrow();
      await settle();
      expect(lines).toHaveLength(1);
      expect(lines[0]).toContain('"level":"warn"');
      expect(lines[0]).toContain('tracker.failed');
    }
  });

  it('will not start with a bad DSN', () => {
    expect(() =>
      sentryTracker({ dsn: 'nope', environment: 'x', release: null, log: createLogger() }),
    ).toThrow('SENTRY_DSN');
  });
});

describe('the server’s own errors', () => {
  it('are logged as before, and tracked, scrubbed', () => {
    const lines: string[] = [];
    const captured: TrackedError[] = [];
    const log = trackedLogger(
      createLogger('debug', (line) => lines.push(line)),
      {
        capture: (error) => captured.push(error),
      },
    );
    log.info('server.started');
    log.warn('limit.api');
    log.error('api.failed', errorFields(new Error('No account for anna@example.com')));
    log.error('sweep.failed');
    expect(lines).toHaveLength(4);
    expect(captured).toHaveLength(2);
    expect(captured[0]).toMatchObject({
      source: 'server',
      name: 'api.failed',
      message: 'No account for [email]',
      event: 'api.failed',
    });
    expect(captured[0]?.frames.length).toBeGreaterThan(0);
    expect(captured[0]?.frames[0]).toMatch(/^at .*:\d+:\d+\)?$/);
    expect(captured[1]).toMatchObject({
      name: 'sweep.failed',
      message: 'sweep.failed',
      frames: [],
    });
  });
});
