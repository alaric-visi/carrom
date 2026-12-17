import { afterEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_TIMING, type AccountsConfig, type ServerConfig } from './config';
import type { Db } from './db';
import type { GoogleConfig } from './google';
import { createLogger, silentLogger, type Logger } from './log';
import type { Mailer } from './mail';
import { startGameServer, type GameServer } from './server';
import type { TrackedError } from './tracker';

// The in-memory database (Postgres in WebAssembly) takes a few seconds to start the
// first time, longer with coverage on.
vi.setConfig({ testTimeout: 20_000 });

const ORIGIN = 'https://carrom.example.com';

const ACCOUNTS: AccountsConfig = {
  databaseUrl: 'memory:',
  smtp: null,
  mailDir: null,
  secureCookies: false,
  retentionDays: 730,
  google: null,
};

const CONFIG: ServerConfig = {
  port: 0,
  host: '127.0.0.1',
  allowedOrigins: [ORIGIN],
  trustProxy: false,
  maxRooms: 10,
  maxConnectionsPerIp: 10,
  logLevel: 'error',
  timing: DEFAULT_TIMING,
  accounts: ACCOUNTS,
  errorTracking: null,
};

let server: GameServer | null = null;
/** Codes "emailed", newest last. */
let mail: { to: string; code: string }[] = [];

const catcher: Mailer = {
  send(email) {
    mail.push({ to: email.to, code: /\d{6}/.exec(email.subject)?.[0] ?? '' });
    return Promise.resolve();
  },
};

interface Deps {
  readonly mailer?: Mailer;
  readonly db?: Db;
  readonly fetcher?: typeof fetch;
  readonly tracker?: { capture: (error: TrackedError) => void };
  readonly log?: Logger;
}

async function start(config: Partial<ServerConfig> = {}, deps: Deps = {}) {
  mail = [];
  server = await startGameServer(
    { ...CONFIG, ...config },
    { log: silentLogger, mailer: catcher, ...deps },
  );
  return server;
}

afterEach(async () => {
  await server?.close();
  server = null;
});

interface Call {
  readonly body?: unknown;
  readonly cookie?: string;
  /** null: send no Origin, as a top-level navigation doesn't. */
  readonly origin?: string | null;
  readonly contentType?: string;
  readonly raw?: string;
}

async function call(method: string, path: string, options: Call = {}) {
  if (!server) throw new Error('No server');
  const origin = options.origin === undefined ? ORIGIN : options.origin;
  const body =
    options.raw ?? (options.body === undefined ? undefined : JSON.stringify(options.body));
  const response = await fetch(`http://127.0.0.1:${String(server.port)}/api/${path}`, {
    method,
    headers: {
      ...(origin ? { Origin: origin } : {}),
      ...(options.cookie ? { Cookie: options.cookie } : {}),
      ...(body !== undefined ? { 'Content-Type': options.contentType ?? 'application/json' } : {}),
    },
    body,
  });
  const text = await response.text();
  return {
    status: response.status,
    headers: response.headers,
    json: (text ? JSON.parse(text) : null) as Record<string, unknown> | null,
  };
}

/** Signs `email` in through the API, returning the cookie to send back. */
async function signIn(email: string): Promise<string> {
  expect((await call('POST', 'sign-in', { body: { email } })).status).toBe(202);
  const code = mail.at(-1)?.code ?? '';
  const verified = await call('POST', 'verify', { body: { email, code } });
  expect(verified.status).toBe(200);
  const cookie = verified.headers.get('set-cookie') ?? '';
  return cookie.split(';')[0] ?? '';
}

describe('without a database', () => {
  it('says there are no accounts, and has nothing else', async () => {
    await start({ accounts: null });
    expect((await call('GET', 'me')).json).toEqual({
      accounts: false,
      google: false,
      account: null,
    });
    expect(await call('GET', 'leaderboard')).toMatchObject({ status: 404, json: { error: 'off' } });
    expect((await call('POST', 'sign-in', { body: { email: 'a@example.com' } })).status).toBe(404);
  });
});

describe('who may call', () => {
  it('answers the site, with CORS for it alone', async () => {
    await start();
    const me = await call('GET', 'me');
    expect(me.json).toEqual({ accounts: true, google: false, account: null });
    expect(me.headers.get('access-control-allow-origin')).toBe(ORIGIN);
    expect(me.headers.get('access-control-allow-credentials')).toBe('true');
    expect(me.headers.get('cache-control')).toBe('no-store');
    expect(me.headers.get('x-content-type-options')).toBe('nosniff');
  });

  it('allows the site to ask first', async () => {
    await start();
    const preflight = await call('OPTIONS', 'account');
    expect(preflight.status).toBe(204);
    expect(preflight.headers.get('access-control-allow-methods')).toBe('GET, POST, DELETE');
    expect(preflight.headers.get('access-control-allow-headers')).toBe('Content-Type');
  });

  it('refuses any other website, even to read', async () => {
    await start();
    for (const [method, path] of [
      ['GET', 'me'],
      ['OPTIONS', 'me'],
      ['POST', 'sign-out'],
    ] as const) {
      const refused = await call(method, path, { origin: 'https://evil.example' });
      expect(refused.status).toBe(403);
      expect(refused.headers.get('access-control-allow-origin')).toBeNull();
    }
  });

  it('refuses changes that come from no page at all', async () => {
    await start();
    expect((await call('POST', 'sign-out', { origin: null })).status).toBe(403);
    // Reading is fine: it's how the data download link works.
    expect((await call('GET', 'me', { origin: null })).status).toBe(200);
  });

  it('has nothing else', async () => {
    await start();
    expect(await call('GET', 'admin')).toMatchObject({ status: 404, json: { error: 'not-found' } });
    expect((await call('PUT', 'me')).status).toBe(404);
  });
});

describe('signing in', () => {
  it('emails a code, and signs in with it, setting a cookie scripts cannot read', async () => {
    await start();
    expect(await call('POST', 'sign-in', { body: { email: ' Anna@Example.com ' } })).toMatchObject({
      status: 202,
    });
    expect(mail).toEqual([
      { to: 'anna@example.com', code: expect.stringMatching(/^\d{6}$/) as unknown },
    ]);
    const code = mail[0]?.code ?? '';

    const wrong = String((Number(code) + 1) % 1_000_000).padStart(6, '0');
    expect(
      await call('POST', 'verify', { body: { email: 'anna@example.com', code: wrong } }),
    ).toMatchObject({ status: 400, json: { error: 'wrong-code' } });

    const verified = await call('POST', 'verify', { body: { email: 'ANNA@example.com', code } });
    expect(verified.status).toBe(200);
    expect(verified.json).toMatchObject({ account: { email: 'anna@example.com', rating: 1200 } });
    const cookie = verified.headers.get('set-cookie') ?? '';
    expect(cookie).toMatch(/^carrom-session=[A-Za-z0-9_-]{43}; /);
    expect(cookie).toContain('HttpOnly');
    expect(cookie).toContain('SameSite=Lax');
    expect(cookie).toContain('Path=/');
    expect(cookie).toContain('Max-Age=7776000');
    expect(cookie).not.toContain('Secure');

    const me = await call('GET', 'me', { cookie: cookie.split(';')[0] });
    expect(me.json).toMatchObject({ accounts: true, account: { email: 'anna@example.com' } });
  });

  it('uses a __Host- cookie, over HTTPS only, in production', async () => {
    await start({
      accounts: { ...ACCOUNTS, secureCookies: true },
    });
    await call('POST', 'sign-in', { body: { email: 'anna@example.com' } });
    const verified = await call('POST', 'verify', {
      body: { email: 'anna@example.com', code: mail.at(-1)?.code },
    });
    const cookie = verified.headers.get('set-cookie') ?? '';
    expect(cookie).toMatch(/^__Host-carrom-session=/);
    expect(cookie).toContain('; Secure');
    // The plain name is ignored.
    const plain = cookie.split(';')[0]?.replace('__Host-', '') ?? '';
    expect((await call('GET', 'me', { cookie: plain })).json?.account).toBeNull();
  });

  it.each([
    ['no address', {}],
    ['not an address', { email: 'anna' }],
    ['extra fields', { email: 'anna@example.com', admin: true }],
  ])('refuses %s', async (_, body) => {
    await start();
    expect(await call('POST', 'sign-in', { body })).toMatchObject({
      status: 400,
      json: { error: 'bad-request' },
    });
    expect(mail).toEqual([]);
  });

  it('refuses anything but a small JSON body', async () => {
    await start();
    expect(
      (await call('POST', 'sign-in', { raw: 'email=anna@example.com', contentType: 'text/plain' }))
        .status,
    ).toBe(400);
    expect((await call('POST', 'sign-in', { raw: '{"email":' })).status).toBe(400);
    expect(
      (await call('POST', 'sign-in', { body: { email: `${'a'.repeat(2000)}@example.com` } }))
        .status,
    ).toBe(413);
  });

  it('sends one address only a few codes', async () => {
    await start();
    const send = () => call('POST', 'sign-in', { body: { email: 'anna@example.com' } });
    for (let i = 0; i < 3; i++) expect((await send()).status).toBe(202);
    expect(await send()).toMatchObject({ status: 429, json: { error: 'rate-limited' } });
    expect(mail).toHaveLength(3);
  });

  it('limits guesses at codes', async () => {
    await start();
    const guess = () =>
      call('POST', 'verify', { body: { email: 'anna@example.com', code: '123456' } });
    for (let i = 0; i < 10; i++) expect((await guess()).status).toBe(400);
    expect((await guess()).status).toBe(429);
  });

  it('says so when the email could not be sent', async () => {
    await start(
      {},
      {
        mailer: {
          send: () => Promise.reject(new Error('SMTP is down')),
        },
      },
    );
    expect(await call('POST', 'sign-in', { body: { email: 'anna@example.com' } })).toMatchObject({
      status: 503,
      json: { error: 'mail' },
    });
  });
});

describe('the account', () => {
  it('needs signing in', async () => {
    await start();
    for (const [method, path] of [
      ['POST', 'account/name'],
      ['GET', 'account/data'],
      ['DELETE', 'account'],
    ] as const) {
      expect(await call(method, path)).toMatchObject({
        status: 401,
        json: { error: 'signed-out' },
      });
    }
  });

  it('gives a new name, the leaderboard place and the data', async () => {
    await start();
    const cookie = await signIn('anna@example.com');
    const before = (await call('GET', 'me', { cookie })).json?.account as { name: string };

    const renamed = await call('POST', 'account/name', { cookie });
    expect(renamed.json?.name).not.toBe(before.name);

    expect((await call('GET', 'leaderboard', { cookie })).json).toEqual({
      top: [],
      me: { rank: null, rating: 1200, games: 0 },
    });
    expect((await call('GET', 'leaderboard')).json).toEqual({ top: [], me: null });

    // The download link is followed with no Origin, like a link in the page.
    const data = await call('GET', 'account/data', { cookie, origin: null });
    expect(data.headers.get('content-disposition')).toBe(
      'attachment; filename="carrom-account.json"',
    );
    expect(data.json).toMatchObject({ email: 'anna@example.com', name: renamed.json?.name });
  });

  it('signs out', async () => {
    await start();
    const cookie = await signIn('anna@example.com');
    const out = await call('POST', 'sign-out', { cookie });
    expect(out.status).toBe(200);
    expect(out.headers.get('set-cookie')).toMatch(/^carrom-session=; .*Max-Age=0/);
    expect((await call('GET', 'me', { cookie })).json?.account).toBeNull();
    // Signing out when already out is fine.
    expect((await call('POST', 'sign-out')).status).toBe(200);
  });

  it('deletes everything, for good', async () => {
    await start();
    const cookie = await signIn('anna@example.com');
    const deleted = await call('DELETE', 'account', { cookie });
    expect(deleted).toMatchObject({ status: 200, json: { deleted: true } });
    expect(deleted.headers.get('set-cookie')).toContain('Max-Age=0');
    expect((await call('GET', 'me', { cookie })).json?.account).toBeNull();
    // Signing in again starts afresh.
    const again = await signIn('anna@example.com');
    expect((await call('GET', 'me', { cookie: again })).json?.account).toMatchObject({
      games: 0,
    });
  });
});

describe('when the database fails', () => {
  it('answers with a plain error, and lets the player go on as a guest', async () => {
    const broken: Db = {
      query: () => Promise.reject(new Error('connection refused')),
      transaction: () => Promise.reject(new Error('connection refused')),
      close: () => Promise.resolve(),
    };
    await start({}, { db: broken });
    expect(await call('GET', 'me', { cookie: `carrom-session=${'x'.repeat(43)}` })).toMatchObject({
      status: 500,
      json: { error: 'server' },
    });
  });
});

describe('signing in with Google', () => {
  const GOOGLE: GoogleConfig = {
    clientId: 'client-123',
    clientSecret: 'secret',
    redirectUri: 'https://play.example.com/api/google/callback',
    authUrl: 'https://accounts.google.com/o/oauth2/v2/auth',
    tokenUrl: 'https://oauth2.googleapis.com/token',
  };
  const BACK = `${ORIGIN}/play/`;

  /** Who Google says signed in, and how its token endpoint answers. */
  let google: { claims: Record<string, unknown>; status: number; down: boolean };
  const token = (claims: Record<string, unknown>) =>
    ['{"alg":"RS256"}', JSON.stringify(claims)]
      .map((part) => Buffer.from(part).toString('base64url'))
      .join('.') + '.signature';
  const fetcher = (() =>
    google.down
      ? Promise.reject(new Error('Google is down'))
      : Promise.resolve(
          new Response(JSON.stringify({ id_token: token(google.claims) }), {
            status: google.status,
          }),
        )) as typeof fetch;

  async function startWithGoogle(deps: Deps = {}) {
    google = { claims: {}, status: 200, down: false };
    return start({ accounts: { ...ACCOUNTS, google: GOOGLE } }, { fetcher, ...deps });
  }

  /** Goes to a route as the browser would: no Origin, not following redirects. */
  async function go(path: string, cookie?: string) {
    if (!server) throw new Error('No server');
    const response = await fetch(`http://127.0.0.1:${String(server.port)}/api/${path}`, {
      redirect: 'manual',
      headers: cookie ? { Cookie: cookie } : {},
    });
    const cookies = response.headers.getSetCookie();
    return {
      status: response.status,
      location: response.headers.get('location') ?? '',
      cookies,
      /** name=value of each cookie set, for sending back. */
      jar: cookies.map((set) => set.split(';')[0] ?? '').filter((pair) => !pair.endsWith('=')),
    };
  }

  /** Off to Google and back again as `email`, returning where the player ends up. */
  async function roundTrip(email: string, claims: Record<string, unknown> = {}) {
    const away = await go(`google?back=${encodeURIComponent(BACK)}`);
    const sentTo = new URL(away.location);
    google.claims = {
      iss: 'https://accounts.google.com',
      aud: GOOGLE.clientId,
      exp: Date.now() / 1000 + 600,
      nonce: sentTo.searchParams.get('nonce'),
      sub: `google-${email}`,
      email,
      email_verified: true,
      ...claims,
    };
    const state = sentTo.searchParams.get('state') ?? '';
    return go(`google/callback?code=the-code&state=${state}`, away.jar.join('; '));
  }

  it('says when it’s offered', async () => {
    await startWithGoogle();
    expect((await call('GET', 'me')).json).toMatchObject({ accounts: true, google: true });
  });

  it('sends the player to Google, remembering the attempt in a cookie only the server reads', async () => {
    await startWithGoogle();
    const away = await go(`google?back=${encodeURIComponent(BACK)}`);
    expect(away.status).toBe(302);
    const sentTo = new URL(away.location);
    expect(sentTo.origin + sentTo.pathname).toBe(GOOGLE.authUrl);
    expect(sentTo.searchParams.get('redirect_uri')).toBe(GOOGLE.redirectUri);
    expect(away.cookies).toEqual([
      expect.stringMatching(/^carrom-google=[\w-]+; Path=\/; HttpOnly; SameSite=Lax; Max-Age=600$/),
    ]);
  });

  it('signs the player in, and sends them back to the game', async () => {
    await startWithGoogle();
    const back = await roundTrip('anna@gmail.com');
    expect(back.status).toBe(303);
    expect(back.location).toBe(`${BACK}#account=google`);
    // The attempt is forgotten, and the session begins.
    expect(back.cookies[0]).toMatch(/^carrom-google=; .*Max-Age=0/);
    expect(back.jar).toEqual([expect.stringMatching(/^carrom-session=[\w-]{43}$/)]);
    const me = await call('GET', 'me', { cookie: back.jar[0] });
    expect(me.json).toMatchObject({ account: { email: 'anna@gmail.com', rating: 1200 } });
  });

  it('only sends players back to the game’s own site', async () => {
    await startWithGoogle();
    for (const back of [
      'https://evil.example/',
      'https://user:pass@carrom.example.com/',
      'not a url',
      `${ORIGIN}/${'x'.repeat(600)}`,
      '',
    ]) {
      expect((await go(`google?back=${encodeURIComponent(back)}`)).status).toBe(400);
    }
    // Whatever was after the # is dropped.
    const away = await go(`google?back=${encodeURIComponent(`${ORIGIN}/?a=1#join=abc`)}`);
    expect(away.status).toBe(302);
  });

  it('says why, on the way back, when it doesn’t work', async () => {
    await startWithGoogle();
    const failed = async (claims: Record<string, unknown>) =>
      (await roundTrip('anna@gmail.com', claims)).location;
    expect(await failed({ email_verified: false })).toBe(`${BACK}#account-error=google-email`);
    expect(await failed({ aud: 'someone-else' })).toBe(`${BACK}#account-error=google`);
    google.status = 400;
    expect(await failed({})).toBe(`${BACK}#account-error=google`);
    google.status = 200;
    google.down = true;
    expect(await failed({})).toBe(`${BACK}#account-error=google`);
  });

  it('will not sign into an email account Google can’t vouch for', async () => {
    await startWithGoogle();
    await signIn('anna@example.com');
    const back = await roundTrip('anna@example.com');
    expect(back.location).toBe(`${BACK}#account-error=email-account`);
    expect(back.jar).toEqual([]);
  });

  it('notices the player turning Google down', async () => {
    await startWithGoogle();
    const away = await go(`google?back=${encodeURIComponent(BACK)}`);
    const state = new URL(away.location).searchParams.get('state') ?? '';
    const back = await go(`google/callback?error=access_denied&state=${state}`, away.jar[0]);
    expect(back.location).toBe(`${BACK}#account-error=cancelled`);
  });

  it('refuses a return it didn’t start, from another browser or a forged link', async () => {
    await startWithGoogle();
    const away = await go(`google?back=${encodeURIComponent(BACK)}`);
    // No cookie: sent to the game's first site, signed in to nothing.
    const noCookie = await go('google/callback?code=x&state=y');
    expect(noCookie).toMatchObject({ status: 303, location: `${ORIGIN}/#account-error=google` });
    expect(noCookie.jar).toEqual([]);
    // The wrong state.
    const forged = await go('google/callback?code=x&state=forged', away.jar[0]);
    expect(forged.location).toBe(`${BACK}#account-error=google`);
    expect(forged.jar).toEqual([]);
  });

  it('accepts the navigations whatever they say they come from', async () => {
    await startWithGoogle();
    if (!server) throw new Error('No server');
    const response = await fetch(
      `http://127.0.0.1:${String(server.port)}/api/google?back=${encodeURIComponent(BACK)}`,
      { redirect: 'manual', headers: { Origin: 'null' } },
    );
    expect(response.status).toBe(302);
  });

  it('limits tries from one address', async () => {
    await startWithGoogle();
    const away = await go(`google?back=${encodeURIComponent(BACK)}`);
    const state = new URL(away.location).searchParams.get('state') ?? '';
    const results = [];
    for (let i = 0; i < 11; i++) {
      results.push((await go(`google/callback?code=x&state=${state}`, away.jar[0])).location);
    }
    expect(results.at(-1)).toBe(`${BACK}#account-error=rate-limited`);
  });

  it('is off unless set up', async () => {
    await start();
    expect((await go(`google?back=${encodeURIComponent(BACK)}`)).status).toBe(404);
    expect((await go('google/callback?code=x&state=y')).status).toBe(404);
  });
});

describe('error reports', () => {
  const REPORT = {
    kind: 'error',
    name: 'TypeError',
    message: 'Failed for anna@example.com',
    stack: ['at drawBoard (/assets/Scene-abc.js:1:2345)'],
    path: '/',
    release: 'abc123',
    ua: 'Mozilla/5.0',
  };

  async function startCollecting() {
    const lines: string[] = [];
    const tracked: TrackedError[] = [];
    await start(
      {},
      {
        log: createLogger('info', (line) => lines.push(line)),
        tracker: { capture: (error) => tracked.push(error) },
      },
    );
    return { lines, tracked };
  }

  const report = (body: unknown, options: Partial<Call> = {}) =>
    call('POST', 'errors', { raw: JSON.stringify(body), contentType: 'text/plain', ...options });

  it('logs what failed, scrubbed again, and passes it to the tracker', async () => {
    const { lines, tracked } = await startCollecting();
    expect(await report(REPORT)).toMatchObject({ status: 202, json: { received: true } });
    const logged = lines.map((line) => JSON.parse(line) as Record<string, unknown>);
    expect(logged.find((line) => line.event === 'client.error')).toMatchObject({
      level: 'warn',
      kind: 'error',
      name: 'TypeError',
      message: 'Failed for [email]',
      stack: 'at drawBoard (/assets/Scene-abc.js:1:2345)',
      fingerprint: expect.stringMatching(/^[0-9a-f]{12}$/) as unknown,
    });
    expect(tracked).toEqual([
      expect.objectContaining({
        source: 'browser',
        message: 'Failed for [email]',
        release: 'abc123',
      }),
    ]);
    expect(lines.join('\n')).not.toContain('anna');
  });

  it('takes no account, even with a session', async () => {
    const { lines } = await startCollecting();
    const cookie = await signIn('ben@example.com');
    expect((await report(REPORT, { cookie })).status).toBe(202);
    const logged = lines.find((line) => line.includes('client.error')) ?? '';
    expect(logged).not.toMatch(/ben|account/);
  });

  it('works with or without a database', async () => {
    await start({ accounts: null });
    expect((await report(REPORT)).status).toBe(202);
  });

  it('accepts only reports from the game, as it sends them', async () => {
    await startCollecting();
    expect((await report(REPORT, { origin: 'https://evil.example' })).status).toBe(403);
    expect((await report(REPORT, { origin: null })).status).toBe(403);
    expect((await report({ ...REPORT, kind: 'other' })).status).toBe(400);
    expect((await report({ ...REPORT, extra: true })).status).toBe(400);
    expect((await report({ ...REPORT, message: 'x'.repeat(501) })).status).toBe(400);
    expect((await report(REPORT, { contentType: 'text/html' })).status).toBe(400);
    expect((await report({ ...REPORT, stack: Array(31).fill('x') as string[] })).status).toBe(400);
    expect((await report({ ...REPORT, ua: 'x'.repeat(20_000) })).status).toBe(413);
    expect((await call('POST', 'errors', { body: REPORT })).status).toBe(202);
  });

  it('takes only so many from one address', async () => {
    await startCollecting();
    const statuses = [];
    for (let i = 0; i < 12; i++) statuses.push((await report(REPORT)).status);
    expect(statuses.slice(0, 10).every((status) => status === 202)).toBe(true);
    expect(statuses.at(-1)).toBe(429);
  });
});
