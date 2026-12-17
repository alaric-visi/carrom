import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AccountApi, AccountError, accountStore, refreshAccount } from './account';

const ORIGIN = 'https://play.example.com';
const ANNA = {
  name: 'Brisk Heron 42',
  email: 'anna@example.com',
  rating: 1216,
  games: 6,
  wins: 4,
};

interface Sent {
  readonly url: string;
  readonly init: RequestInit;
}

let sent: Sent[];
let reply: () => Promise<Response>;

const json = (status: number, body: unknown) => () =>
  Promise.resolve(new Response(JSON.stringify(body), { status }));

const fetcher = ((url: string, init: RequestInit) => {
  sent.push({ url, init });
  return reply();
}) as typeof fetch;

const api = () => new AccountApi(ORIGIN, fetcher);

/** The error a request fails with. */
async function failure(request: Promise<unknown>): Promise<string> {
  try {
    await request;
  } catch (error) {
    if (error instanceof AccountError) return error.code;
    throw error;
  }
  throw new Error('It worked');
}

beforeEach(() => {
  sent = [];
  reply = json(200, {});
  accountStore.setState({ status: { kind: 'loading' }, google: false });
});

describe('the account API', () => {
  it('sends the session cookie, and JSON, to the game server', async () => {
    reply = json(202, { sent: true });
    await api().sendCode('anna@example.com');
    expect(sent).toHaveLength(1);
    expect(sent[0]?.url).toBe(`${ORIGIN}/api/sign-in`);
    expect(sent[0]?.init).toMatchObject({
      method: 'POST',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'anna@example.com' }),
    });
  });

  it('reads each answer', async () => {
    reply = json(200, { accounts: true, google: false, account: ANNA });
    expect(await api().me()).toEqual({ accounts: true, google: false, account: ANNA });
    reply = json(200, { account: ANNA });
    expect(await api().verify('anna@example.com', '123456')).toEqual(ANNA);
    reply = json(200, { name: 'Calm Otter 17' });
    expect(await api().rename()).toBe('Calm Otter 17');
    const board = {
      top: [{ rank: 1, name: 'Calm Otter 17', rating: 1400, games: 9, wins: 7 }],
      me: { rank: null, rating: 1216, games: 3 },
    };
    reply = json(200, board);
    expect(await api().leaderboard()).toEqual(board);
    reply = json(200, { signedOut: true });
    await api().signOut();
    reply = json(200, { deleted: true });
    await api().deleteAccount();
    expect(
      sent.map(({ url, init }) => `${String(init.method)} ${url.slice(ORIGIN.length)}`),
    ).toEqual([
      'GET /api/me',
      'POST /api/verify',
      'POST /api/account/name',
      'GET /api/leaderboard',
      'POST /api/sign-out',
      'DELETE /api/account',
    ]);
    reply = json(200, { email: 'anna@example.com', ratedGames: 6 });
    expect(JSON.parse(await api().exportData())).toEqual({
      email: 'anna@example.com',
      ratedGames: 6,
    });
    expect(sent.at(-1)?.url).toBe(`${ORIGIN}/api/account/data`);
  });

  it("passes on the server's reason for a refusal", async () => {
    reply = json(400, { error: 'wrong-code' });
    expect(await failure(api().verify('anna@example.com', '000000'))).toBe('wrong-code');
    reply = json(500, 'oops');
    expect(await failure(api().me())).toBe('server');
  });

  it('is offline when the server cannot be reached', async () => {
    reply = () => Promise.reject(new TypeError('Failed to fetch'));
    expect(await failure(api().me())).toBe('offline');
    reply = () => Promise.resolve(new Response('<html>Bad gateway</html>', { status: 502 }));
    expect(await failure(api().me())).toBe('offline');
  });

  it('trusts nothing that does not match what it expects', async () => {
    reply = json(200, {
      accounts: true,
      google: false,
      account: { ...ANNA, name: '<img src=x onerror=alert(1)>' },
    });
    expect(await failure(api().me())).toBe('server');
    reply = () => Promise.resolve(new Response('not json', { status: 200 }));
    expect(await failure(api().me())).toBe('server');
  });
});

describe('who is signed in', () => {
  it.each([
    [{ accounts: false, google: false, account: null }, { kind: 'off' }],
    [{ accounts: true, google: true, account: null }, { kind: 'guest' }],
    [
      { accounts: true, google: false, account: ANNA },
      { kind: 'signed-in', account: ANNA },
    ],
  ])('after %o is %o', async (answer, status) => {
    reply = json(200, answer);
    await refreshAccount(api());
    expect(accountStore.getState()).toEqual({ status, google: answer.google });
  });

  it('sends the player to Google through the game server, to come back to this page', () => {
    expect(api().googleUrl('https://carrom.example.com/play/')).toBe(
      `${ORIGIN}/api/google?back=https%3A%2F%2Fcarrom.example.com%2Fplay%2F`,
    );
  });

  it('says why it could not find out, and tries again from the start', async () => {
    reply = () => Promise.reject(new TypeError('Failed to fetch'));
    await refreshAccount(api());
    expect(accountStore.getState().status).toEqual({ kind: 'failed', error: 'offline' });
    let resolve: (response: Response) => void = () => undefined;
    reply = () =>
      new Promise((done) => {
        resolve = done;
      });
    const refreshing = refreshAccount(api());
    expect(accountStore.getState().status).toEqual({ kind: 'loading' });
    resolve(new Response(JSON.stringify({ accounts: true, google: true, account: null })));
    await refreshing;
    expect(accountStore.getState().status).toEqual({ kind: 'guest' });
  });
});

describe('the server this build plays with', () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.resetModules();
  });

  it('is the online server, over HTTPS', async () => {
    vi.stubEnv('VITE_ONLINE_URL', 'wss://play.example.com/play');
    const { accountApi } = await import('./account');
    const api = accountApi();
    expect(api).toBe(accountApi());
    expect(api).toMatchObject({ origin: 'https://play.example.com' });
  });

  it('is none without one', async () => {
    vi.stubEnv('VITE_ONLINE_URL', '');
    const { accountApi } = await import('./account');
    expect(accountApi()).toBeNull();
  });
});
