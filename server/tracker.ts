import { createHash, randomBytes } from 'node:crypto';
import { REPORT_LIMITS, scrubFrame, scrubText } from '../src/online/errorReport';
import { errorFields, type Fields, type Logger } from './log';
import { TokenBucket } from './rateLimit';

/**
 * Error tracking. Every error, the page's and the server's own, is logged as
 * JSON, for whatever log store the host has. With SENTRY_DSN set, they also
 * go to an error tracker that speaks Sentry's protocol: Sentry itself, or
 * GlitchTip or Bugsink, which can be hosted anywhere. The server sends them,
 * not the page, so the page talks to no one new, and the tracker never sees
 * a player's address.
 */

export interface TrackedError {
  readonly source: 'browser' | 'server';
  readonly name: string;
  readonly message: string;
  /** Stack lines, innermost first. */
  readonly frames: readonly string[];
  /** Groups the same fault together, however often it happens. */
  readonly fingerprint: string;
  readonly release?: string | null;
  /** The page's path, for the browser's errors. */
  readonly path?: string;
  /** The browser, for the browser's errors. */
  readonly ua?: string;
  /** The log event, for the server's errors. */
  readonly event?: string;
}

export interface ErrorTracker {
  capture(error: TrackedError): void;
}

/** A short name for a fault: the same error from the same place gets the same one. */
export const fingerprintOf = (name: string, message: string, frame = ''): string =>
  createHash('sha256')
    .update(`${name}\n${message.replace(/\d+/g, 'N')}\n${frame}`)
    .digest('hex')
    .slice(0, 12);

/**
 * Where a DSN says to send events: `https://<key>@<host>[/<path>]/<project>`
 * becomes `https://<host>[/<path>]/api/<project>/envelope/`, with the key.
 */
export function parseDsn(dsn: string): { endpoint: string; publicKey: string } | null {
  let url: URL;
  try {
    url = new URL(dsn);
  } catch {
    return null;
  }
  const secure = url.protocol === 'https:';
  const local = url.protocol === 'http:' && ['localhost', '127.0.0.1'].includes(url.hostname);
  const parts = url.pathname.split('/').filter(Boolean);
  const project = parts.pop();
  if ((!secure && !local) || !url.username || !project || !/^\d+$/.test(project)) return null;
  const prefix = parts.length > 0 ? `/${parts.join('/')}` : '';
  return {
    endpoint: `${url.protocol}//${url.host}${prefix}/api/${project}/envelope/`,
    publicKey: decodeURIComponent(url.username),
  };
}

interface Frame {
  readonly function?: string;
  readonly filename: string;
  readonly lineno: number;
  readonly colno: number;
  readonly in_app: boolean;
}

/** A stack line as a frame: V8's `at f (file:1:2)` or `at file:1:2`, or `f@file:1:2`. */
export function parseFrame(line: string): Frame | null {
  const v8 = /^\s*at\s+(?:(.+?)\s+\()?(.+?):(\d+):(\d+)\)?\s*$/.exec(line);
  const other = v8 ? null : /^\s*(.*?)@(.+?):(\d+):(\d+)\s*$/.exec(line);
  const match = v8 ?? other;
  if (!match) return null;
  const [, fn, filename = '', lineno = '0', colno = '0'] = match;
  return {
    ...(fn ? { function: fn } : {}),
    filename,
    lineno: Number(lineno),
    colno: Number(colno),
    in_app: !filename.includes('node_modules') && !filename.startsWith('node:'),
  };
}

/** The event Sentry's protocol expects. Nothing about the player: no user, no address. */
export function sentryEvent(
  error: TrackedError,
  options: { environment: string; release: string | null; eventId: string; now: number },
): Record<string, unknown> {
  // Oldest call first, as the protocol has it.
  const frames = error.frames.flatMap((line) => parseFrame(line) ?? []).reverse();
  return {
    event_id: options.eventId,
    timestamp: options.now / 1000,
    platform: error.source === 'browser' ? 'javascript' : 'node',
    level: 'error',
    logger: error.source,
    environment: options.environment,
    ...((error.release ?? options.release) ? { release: error.release ?? options.release } : {}),
    exception: {
      values: [
        {
          type: error.name,
          value: error.message,
          ...(frames.length > 0 ? { stacktrace: { frames } } : {}),
        },
      ],
    },
    tags: {
      source: error.source,
      ...(error.path ? { path: error.path } : {}),
      ...(error.event ? { event: error.event } : {}),
    },
    fingerprint: [error.fingerprint],
    ...(error.ua ? { request: { headers: { 'User-Agent': error.ua } } } : {}),
  };
}

export interface SentryOptions {
  readonly dsn: string;
  readonly environment: string;
  readonly release: string | null;
  /** Problems sending are logged here, as warnings: never as errors, which would be sent too. */
  readonly log: Logger;
  readonly fetcher?: typeof fetch;
  readonly now?: () => number;
}

/** Errors sent: a burst of 20, then one every 30 seconds. */
const SENDS = [20, 1 / 30] as const;
/** The same fault is sent at most once in this long. */
const REPEAT_MS = 10 * 60_000;
const MAX_REMEMBERED = 500;

/**
 * Sends errors to a Sentry-compatible tracker. Each fault once in ten
 * minutes, and only so many in all, so a storm of errors can't use up the
 * tracker's quota. Sending never throws and never waits.
 */
export function sentryTracker(options: SentryOptions): ErrorTracker {
  const target = parseDsn(options.dsn);
  if (!target) throw new Error('SENTRY_DSN is not a valid DSN.');
  const now = options.now ?? Date.now;
  const fetcher = options.fetcher ?? ((...args: Parameters<typeof fetch>) => fetch(...args));
  const sends = new TokenBucket(...SENDS, now);
  const lastSent = new Map<string, number>();
  const auth = `Sentry sentry_version=7, sentry_key=${target.publicKey}, sentry_client=carrom-server/1.0`;

  return {
    capture(error) {
      const at = now();
      const last = lastSent.get(error.fingerprint);
      if (last !== undefined && at - last < REPEAT_MS) return;
      if (!sends.take()) return;
      if (lastSent.size >= MAX_REMEMBERED) lastSent.clear();
      lastSent.set(error.fingerprint, at);

      const eventId = randomBytes(16).toString('hex');
      const event = JSON.stringify(
        sentryEvent(error, {
          environment: options.environment,
          release: options.release,
          eventId,
          now: at,
        }),
      );
      const body = [
        JSON.stringify({ event_id: eventId, sent_at: new Date(at).toISOString() }),
        JSON.stringify({ type: 'event', length: Buffer.byteLength(event) }),
        event,
      ].join('\n');
      fetcher(target.endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-sentry-envelope', 'X-Sentry-Auth': auth },
        body,
        signal: AbortSignal.timeout(5000),
      })
        .then((response) => {
          if (!response.ok) options.log.warn('tracker.failed', { status: response.status });
        })
        .catch((failure: unknown) => {
          options.log.warn('tracker.failed', errorFields(failure));
        });
    },
  };
}

/**
 * The server's own logger, with every error also sent to the tracker: a
 * failed request, a crash, a failed email. The log event names the fault;
 * its `error` and `stack` fields (from errorFields) say what and where.
 */
export function trackedLogger(log: Logger, tracker: ErrorTracker): Logger {
  return {
    ...log,
    error(event: string, fields: Fields = {}) {
      log.error(event, fields);
      // Server errors can quote what they were working on: scrub them like the page's.
      const message = scrubText(
        typeof fields.error === 'string' ? fields.error : event,
        REPORT_LIMITS.message,
      );
      const frames =
        typeof fields.stack === 'string'
          ? fields.stack
              .split(' | ')
              .filter((line) => /:\d+:\d+\)?$/.test(line.trim()))
              .map((line) => scrubFrame(line.trim(), REPORT_LIMITS.frame))
          : [];
      tracker.capture({
        source: 'server',
        name: event,
        message,
        frames,
        fingerprint: fingerprintOf(event, message, frames[0]),
        event,
      });
    },
  };
}
