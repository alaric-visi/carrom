import type { IncomingMessage, ServerResponse } from 'node:http';
import * as z from 'zod/mini';
import { REPORT_KINDS, REPORT_LIMITS, scrubFrame, scrubText } from '../src/online/errorReport';
import {
  hashSecret,
  normaliseEmail,
  SESSION_DAYS,
  type Account,
  type AccountStore,
} from './accounts';
import {
  ATTEMPT_MINUTES,
  authorizeUrl,
  decodeAttempt,
  encodeAttempt,
  identify,
  newAttempt,
  type GoogleConfig,
} from './google';
import { sameToken } from './ids';
import { errorFields, type Logger } from './log';
import { codeEmail, type Mailer } from './mail';
import { KeyedLimiter, TokenBucket } from './rateLimit';
import { fingerprintOf, type ErrorTracker } from './tracker';

/**
 * The HTTP side of the server: signing in with an emailed code or Google,
 * the account, the leaderboard, and the page's error reports. JSON in and
 * out, under /api/.
 *
 * The page is on another origin (the static site), so it calls these with
 * CORS and credentials. Only the site's own origins get CORS headers, and any
 * request that changes something must come from one of them: browsers set
 * `Origin` and pages can't change it. The session is an HttpOnly cookie, so
 * the page's scripts never see it.
 */

export const API_PREFIX = '/api/';

/** Routes the player's browser goes to, rather than the page calling them. */
const NAVIGATIONS = new Set(['GET google', 'GET google/callback']);

/** Longest request body accepted, in bytes. Error reports, with their stacks, may be longer. */
const MAX_BODY = 1024;
const MAX_REPORT = 16 * 1024;
const SESSION_SECONDS = SESSION_DAYS * 24 * 60 * 60;
const TOKEN = /^[A-Za-z0-9_-]{43}$/;

/** Any request, per address: a burst of 30, then 2 a second. */
const REQUESTS = [30, 2] as const;
/** Codes sent, per address: a burst of 10, then one every 30 seconds. */
const SENDS_PER_ADDRESS = [10, 1 / 30] as const;
/** Codes sent to one email address: 3, then one every 10 minutes. */
const SENDS_PER_EMAIL = [3, 1 / 600] as const;
/** Codes tried, and returns from Google, per address: a burst of 10, then one every 6 seconds. */
const TRIES_PER_ADDRESS = [10, 1 / 6] as const;
/** Error reports, per address: a burst of 10, then one every 30 seconds. */
const REPORTS_PER_ADDRESS = [10, 1 / 30] as const;
/** Error reports from everyone: a burst of 60, then one a second, so the log can't be flooded. */
const REPORTS = [60, 1] as const;

/** An email address, forgiving spaces around it. */
const Email = z.pipe(
  z.pipe(
    z.string().check(z.maxLength(320)),
    z.transform((value) => value.trim()),
  ),
  z.email().check(z.maxLength(254)),
);
const SignIn = z.strictObject({ email: Email });
const Verify = z.strictObject({ email: Email, code: z.string().check(z.regex(/^\d{6}$/)) });
const Text = (max: number) => z.string().check(z.maxLength(max));
const Report = z.strictObject({
  kind: z.enum(REPORT_KINDS),
  name: Text(REPORT_LIMITS.name),
  message: Text(REPORT_LIMITS.message),
  stack: z.array(Text(REPORT_LIMITS.frame)).check(z.maxLength(REPORT_LIMITS.frames)),
  path: Text(REPORT_LIMITS.path),
  release: Text(REPORT_LIMITS.release),
  ua: Text(REPORT_LIMITS.ua),
});

/** What the page is told when signing in with Google doesn't work: `#account-error=<code>`. */
type GoogleOutcome = 'cancelled' | 'google' | 'google-email' | 'email-account' | 'rate-limited';

export type ApiError =
  | 'bad-request'
  | 'forbidden'
  | 'not-found'
  | 'off'
  | 'rate-limited'
  | 'signed-out'
  | 'too-large'
  | 'mail'
  | 'server'
  | 'wrong-code'
  | 'expired'
  | 'too-many-tries';

const STATUS: Record<ApiError, number> = {
  'bad-request': 400,
  forbidden: 403,
  'not-found': 404,
  off: 404,
  'rate-limited': 429,
  'signed-out': 401,
  'too-large': 413,
  mail: 503,
  server: 500,
  'wrong-code': 400,
  expired: 400,
  'too-many-tries': 400,
};

class Refused extends Error {
  constructor(readonly code: ApiError) {
    super(code);
  }
}

export interface ApiDeps {
  /** Null when the server has no database: everyone is a guest. */
  readonly accounts: AccountStore | null;
  readonly mailer: Mailer | null;
  /** Null when Google sign-in isn't set up. */
  readonly google: GoogleConfig | null;
  /** Besides the log, where the page's error reports go. */
  readonly tracker: ErrorTracker | null;
  readonly allowedOrigins: ReadonlySet<string>;
  readonly secureCookies: boolean;
  readonly log: Logger;
  readonly now?: () => number;
  /** Talks to Google. Tests stand in their own. */
  readonly fetcher?: typeof fetch;
}

type Headers = Record<string, string | string[]>;
interface Answer {
  readonly status?: number;
  readonly body: unknown;
  readonly headers?: Headers;
}

/** What a player sees of their own account. */
const ownAccount = (account: Account) => ({
  name: account.name,
  email: account.email,
  rating: account.rating,
  games: account.games,
  wins: account.wins,
});

export class Api {
  private readonly requests: KeyedLimiter;
  private readonly sendsPerAddress: KeyedLimiter;
  private readonly sendsPerEmail: KeyedLimiter;
  private readonly triesPerAddress: KeyedLimiter;
  private readonly reportsPerAddress: KeyedLimiter;
  private readonly reports: TokenBucket;
  private readonly now: () => number;
  private readonly cookie: string;
  /** The Google sign-in under way, while the player is at Google. */
  private readonly googleCookie: string;

  constructor(private readonly deps: ApiDeps) {
    const now = deps.now ?? Date.now;
    this.now = now;
    this.requests = new KeyedLimiter(...REQUESTS, now);
    this.sendsPerAddress = new KeyedLimiter(...SENDS_PER_ADDRESS, now);
    this.sendsPerEmail = new KeyedLimiter(...SENDS_PER_EMAIL, now);
    this.triesPerAddress = new KeyedLimiter(...TRIES_PER_ADDRESS, now);
    this.reportsPerAddress = new KeyedLimiter(...REPORTS_PER_ADDRESS, now);
    this.reports = new TokenBucket(...REPORTS, now);
    // __Host- cookies must be Secure, for this host only, and for every path.
    const prefix = deps.secureCookies ? '__Host-' : '';
    this.cookie = `${prefix}carrom-session`;
    this.googleCookie = `${prefix}carrom-google`;
  }

  /** The signed-in account a request (a WebSocket's, say) carries, if any. */
  async accountFor(request: IncomingMessage): Promise<Account | null> {
    const token = this.token(request);
    if (!token || !this.deps.accounts) return null;
    return this.deps.accounts.fromSession(token);
  }

  /** Answers a request under /api/. `address` is only for rate limits. */
  async handle(request: IncomingMessage, response: ServerResponse, address: string): Promise<void> {
    const origin = request.headers.origin;
    const allowed = origin !== undefined && this.deps.allowedOrigins.has(origin);
    const cors: Record<string, string> = allowed
      ? {
          'Access-Control-Allow-Origin': origin,
          'Access-Control-Allow-Credentials': 'true',
          Vary: 'Origin',
        }
      : { Vary: 'Origin' };
    const send = (status: number, body: unknown, extra: Headers = {}) => {
      response.writeHead(status, { ...JSON_HEADERS, ...cors, ...extra });
      response.end(body === null ? undefined : JSON.stringify(body));
    };

    try {
      const url = new URL(request.url ?? '/', 'http://server');
      const route = `${request.method ?? ''} ${url.pathname.slice(API_PREFIX.length)}`;
      // A page on any other site: no CORS, and nothing that changes anything. Going
      // to and coming back from Google are the player's own navigations, which may
      // say they come from nowhere (`Origin: null`); the attempt's cookie guards them.
      if (origin !== undefined && !allowed && !NAVIGATIONS.has(route)) {
        throw new Refused('forbidden');
      }
      if (request.method === 'OPTIONS') {
        send(204, null, {
          'Access-Control-Allow-Methods': 'GET, POST, DELETE',
          'Access-Control-Allow-Headers': 'Content-Type',
          'Access-Control-Max-Age': '600',
        });
        return;
      }
      const changes = request.method !== 'GET';
      if (changes && !allowed) throw new Refused('forbidden');
      if (!this.requests.take(address)) throw new Refused('rate-limited');
      const result = await this.route(route, request, url.searchParams, address);
      send(result.status ?? 200, result.body, result.headers);
    } catch (error) {
      if (error instanceof Refused) {
        if (error.code === 'rate-limited') this.deps.log.warn('limit.api');
        send(STATUS[error.code], { error: error.code });
        return;
      }
      this.deps.log.error('api.failed', errorFields(error));
      send(500, { error: 'server' });
    }
  }

  /** Forgets idle rate-limit records. Call now and then. */
  sweep(): void {
    this.requests.sweep();
    this.sendsPerAddress.sweep();
    this.sendsPerEmail.sweep();
    this.triesPerAddress.sweep();
    this.reportsPerAddress.sweep();
  }

  private async route(
    route: string,
    request: IncomingMessage,
    query: URLSearchParams,
    address: string,
  ): Promise<Answer> {
    const { accounts, google } = this.deps;
    if (route === 'GET me') {
      const account = await this.accountFor(request);
      return {
        body: {
          accounts: accounts !== null,
          google: accounts !== null && google !== null,
          account: account && ownAccount(account),
        },
      };
    }
    if (route === 'POST errors') return this.errorReport(request, address);
    if (!accounts) throw new Refused('off');

    switch (route) {
      case 'POST sign-in': {
        const { email } = checked(SignIn, await readJson(request));
        const normal = normaliseEmail(email);
        if (!this.sendsPerAddress.take(address) || !this.sendsPerEmail.take(hashSecret(normal))) {
          throw new Refused('rate-limited');
        }
        const code = await accounts.newSignInCode(normal);
        try {
          await this.deps.mailer?.send(codeEmail(normal, code));
        } catch (error) {
          this.deps.log.error('mail.failed', errorFields(error));
          throw new Refused('mail');
        }
        return { status: 202, body: { sent: true } };
      }
      case 'POST verify': {
        if (!this.triesPerAddress.take(address)) throw new Refused('rate-limited');
        const { email, code } = checked(Verify, await readJson(request));
        const result = await accounts.verify(normaliseEmail(email), code);
        if (!result.ok) throw new Refused(result.error);
        this.deps.log.info('account.signed-in', { created: result.created, method: 'email' });
        return {
          body: { account: ownAccount(result.account) },
          headers: { 'Set-Cookie': this.setCookie(this.cookie, result.token, SESSION_SECONDS) },
        };
      }
      case 'POST sign-out': {
        const token = this.token(request);
        if (token) await accounts.signOut(token);
        return { status: 200, body: { signedOut: true }, headers: this.clearCookie() };
      }
      case 'POST account/name': {
        const account = await this.signedIn(request);
        return { body: { name: await accounts.rename(account.id) } };
      }
      case 'GET account/data': {
        const account = await this.signedIn(request);
        return {
          body: await accounts.exportData(account.id),
          headers: { 'Content-Disposition': 'attachment; filename="carrom-account.json"' },
        };
      }
      case 'DELETE account': {
        const account = await this.signedIn(request);
        await accounts.deleteAccount(account.id);
        this.deps.log.info('account.deleted');
        return { status: 200, body: { deleted: true }, headers: this.clearCookie() };
      }
      case 'GET leaderboard': {
        const account = await this.accountFor(request);
        return { body: await accounts.leaderboard(account?.id ?? null) };
      }
      case 'GET google':
        return this.toGoogle(query);
      case 'GET google/callback':
        return this.fromGoogle(accounts, request, query, address);
      default:
        throw new Refused('not-found');
    }
  }

  /**
   * Sends the player to Google, remembering the attempt in a cookie. `back`
   * is the page to return them to, which must be on one of the allowed sites.
   */
  private toGoogle(query: URLSearchParams): Answer {
    const { google } = this.deps;
    if (!google) throw new Refused('off');
    const back = this.backTo(query.get('back'));
    if (!back) throw new Refused('bad-request');
    const attempt = newAttempt(back, this.now());
    return {
      status: 302,
      body: null,
      headers: {
        Location: authorizeUrl(google, attempt),
        'Set-Cookie': this.setCookie(
          this.googleCookie,
          encodeAttempt(attempt),
          ATTEMPT_MINUTES * 60,
        ),
      },
    };
  }

  /**
   * Google sends the player back here. If it's the same browser that set off
   * (the state matches its cookie) and Google vouches for them, they're signed
   * in. Either way they go back to the game, which reads how it went from
   * the address: `#account=google`, or `#account-error=<why>`.
   */
  private async fromGoogle(
    accounts: AccountStore,
    request: IncomingMessage,
    query: URLSearchParams,
    address: string,
  ): Promise<Answer> {
    const { google } = this.deps;
    if (!google) throw new Refused('off');
    const attempt = decodeAttempt(this.cookieValue(request, this.googleCookie), this.now());
    const back =
      (attempt && this.backTo(attempt.back)) ?? `${[...this.deps.allowedOrigins][0] ?? ''}/`;
    const forget = this.setCookie(this.googleCookie, '', 0);
    const done = (fragment: string, cookies: string[] = []): Answer => ({
      status: 303,
      body: null,
      headers: { Location: `${back}#${fragment}`, 'Set-Cookie': [forget, ...cookies] },
    });
    const failed = (why: GoogleOutcome) => done(`account-error=${why}`);

    const state = query.get('state') ?? '';
    if (!attempt || !sameToken(state, attempt.state)) return failed('google');
    const error = query.get('error');
    if (error) return failed(error === 'access_denied' ? 'cancelled' : 'google');
    if (!this.triesPerAddress.take(address)) return failed('rate-limited');
    const code = query.get('code') ?? '';
    if (code === '' || code.length > 2048) return failed('google');

    let identity: Awaited<ReturnType<typeof identify>>;
    try {
      identity = await identify(google, code, attempt, this.fetcher, this.now());
    } catch (problem) {
      this.deps.log.error('google.failed', errorFields(problem));
      return failed('google');
    }
    if (typeof identity === 'string') return failed(identity);
    const result = await accounts.signInWithGoogle(identity);
    if (!result.ok) return failed(result.error);
    this.deps.log.info('account.signed-in', { created: result.created, method: 'google' });
    return done('account=google', [this.setCookie(this.cookie, result.token, SESSION_SECONDS)]);
  }

  /**
   * An error the page ran into. Logged without anything that could identify
   * the player (scrubbed again here: the page's own scrubbing can't be
   * relied on), and passed to the error tracker if there is one.
   */
  private async errorReport(request: IncomingMessage, address: string): Promise<Answer> {
    // text/plain, so the page needn't ask first (no CORS preflight) and can send as it closes.
    const report = checked(Report, await readJson(request, MAX_REPORT, ['text/plain']));
    if (!this.reportsPerAddress.take(address) || !this.reports.take()) {
      throw new Refused('rate-limited');
    }
    const message = scrubText(report.message, REPORT_LIMITS.message);
    const frames = report.stack.map((frame) => scrubFrame(frame, REPORT_LIMITS.frame));
    const name = scrubText(report.name, REPORT_LIMITS.name);
    const fingerprint = fingerprintOf(name, message, frames[0]);
    const path = scrubText(report.path, REPORT_LIMITS.path);
    this.deps.log.warn('client.error', {
      kind: report.kind,
      name,
      message,
      stack: frames.slice(0, 6).join(' | '),
      path,
      release: report.release,
      ua: report.ua,
      fingerprint,
    });
    this.deps.tracker?.capture({
      source: 'browser',
      name,
      message,
      frames,
      fingerprint,
      release: report.release,
      path,
      ua: report.ua,
    });
    return { status: 202, body: { received: true } };
  }

  /** `value` as a page on one of the allowed sites, without anything after `#`, or null. */
  private backTo(value: string | null): string | null {
    if (!value || value.length > 500) return null;
    try {
      const url = new URL(value);
      if (!this.deps.allowedOrigins.has(url.origin) || url.username || url.password) return null;
      return `${url.origin}${url.pathname}${url.search}`;
    } catch {
      return null;
    }
  }

  private get fetcher(): typeof fetch {
    return this.deps.fetcher ?? ((...args: Parameters<typeof fetch>) => fetch(...args));
  }

  private async signedIn(request: IncomingMessage): Promise<Account> {
    const account = await this.accountFor(request);
    if (!account) throw new Refused('signed-out');
    return account;
  }

  private token(request: IncomingMessage): string | null {
    const value = this.cookieValue(request, this.cookie);
    return value && TOKEN.test(value) ? value : null;
  }

  private cookieValue(request: IncomingMessage, name: string): string | null {
    const header = request.headers.cookie;
    if (!header) return null;
    for (const part of header.split(';')) {
      const [key, value] = part.trim().split('=', 2);
      if (key === name && value) return value;
    }
    return null;
  }

  private setCookie(name: string, value: string, maxAge: number): string {
    const secure = this.deps.secureCookies ? '; Secure' : '';
    return `${name}=${value}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${String(maxAge)}${secure}`;
  }

  private clearCookie(): Headers {
    return { 'Set-Cookie': this.setCookie(this.cookie, '', 0) };
  }
}

const JSON_HEADERS = {
  'Content-Type': 'application/json; charset=utf-8',
  'Cache-Control': 'no-store',
  'X-Content-Type-Options': 'nosniff',
  'Content-Security-Policy': "default-src 'none'; frame-ancestors 'none'",
  // Google's code is in the address coming back: never pass it on.
  'Referrer-Policy': 'no-referrer',
};

/** `value` if it matches `schema` exactly; a 400 if not. */
function checked<T>(schema: z.ZodMiniType<T>, value: unknown): T {
  const parsed = schema.safeParse(value);
  if (!parsed.success) throw new Refused('bad-request');
  return parsed.data;
}

/** The request's JSON body, at most `max` bytes, sent as JSON or as one of `alsoAs`. */
async function readJson(
  request: IncomingMessage,
  max = MAX_BODY,
  alsoAs: readonly string[] = [],
): Promise<unknown> {
  const type = request.headers['content-type'] ?? '';
  if (![...alsoAs, 'application/json'].some((allowed) => type.startsWith(allowed))) {
    throw new Refused('bad-request');
  }
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of request as AsyncIterable<Buffer>) {
    size += chunk.length;
    if (size > max) throw new Refused('too-large');
    chunks.push(chunk);
  }
  try {
    return JSON.parse(Buffer.concat(chunks).toString('utf8'));
  } catch {
    throw new Refused('bad-request');
  }
}
