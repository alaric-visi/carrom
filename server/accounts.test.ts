import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import {
  AccountStore,
  CODE_MINUTES,
  DEFAULT_RETENTION_DAYS,
  WARNING_DAYS,
  CODE_TRIES,
  LEADERBOARD_SIZE,
  PLACEMENT_GAMES,
  SESSION_DAYS,
  hashSecret,
  newCode,
  normaliseEmail,
  type Account,
} from './accounts';
import { MEMORY_DB, openDb, type Db } from './db';
import { NAME_PATTERN } from './names';

const DAY_MS = 24 * 60 * 60 * 1000;

let db: Db;
let clock: number;
let codes: string[];
let store: AccountStore;

beforeAll(async () => {
  db = await openDb(MEMORY_DB);
});
afterAll(async () => {
  await db.close();
});
beforeEach(async () => {
  await db.query('TRUNCATE accounts, sessions, sign_in_codes RESTART IDENTITY CASCADE');
  clock = Date.UTC(2026, 11, 17, 12);
  codes = ['111111', '222222', '333333', '444444', '555555', '666666'];
  let seed = 0;
  store = new AccountStore(db, {
    now: () => clock,
    // Names from a fixed sequence, so clashes can be arranged.
    random: () => (seed = (seed * 9301 + 49297) % 233280) / 233280,
    code: () => codes.shift() ?? '999999',
  });
});

/** Signs `email` in, returning the account and its session token. */
async function signIn(email: string) {
  const code = await store.newSignInCode(email);
  const result = await store.verify(email, code);
  if (!result.ok) throw new Error(result.error);
  return result;
}

/** An account with a rating and enough games to be on the leaderboard. */
async function placed(email: string, rating: number, games = PLACEMENT_GAMES): Promise<Account> {
  const { account } = await signIn(email);
  await db.query('UPDATE accounts SET rating = $1, games = $2 WHERE id = $3', [
    rating,
    games,
    account.id,
  ]);
  return { ...account, rating, games };
}

describe('sign-in codes', () => {
  it('makes an account the first time, with a made-up name', async () => {
    const result = await signIn('anna@example.com');
    expect(result.created).toBe(true);
    expect(result.account).toMatchObject({
      email: 'anna@example.com',
      rating: 1200,
      games: 0,
      wins: 0,
    });
    expect(result.account.name).toMatch(NAME_PATTERN);
    expect(result.token).toMatch(/^[A-Za-z0-9_-]{43}$/);
  });

  it('signs the same person into the same account next time', async () => {
    const first = await signIn('anna@example.com');
    const second = await signIn('anna@example.com');
    expect(second.created).toBe(false);
    expect(second.account.id).toBe(first.account.id);
    expect(second.token).not.toBe(first.token);
  });

  it('works once only', async () => {
    const code = await store.newSignInCode('anna@example.com');
    expect((await store.verify('anna@example.com', code)).ok).toBe(true);
    expect(await store.verify('anna@example.com', code)).toEqual({ ok: false, error: 'expired' });
  });

  it('refuses a wrong code, and gives up after too many', async () => {
    const code = await store.newSignInCode('anna@example.com');
    for (let tries = 1; tries < CODE_TRIES; tries++) {
      expect(await store.verify('anna@example.com', '000000')).toEqual({
        ok: false,
        error: 'wrong-code',
      });
    }
    expect(await store.verify('anna@example.com', '000000')).toEqual({
      ok: false,
      error: 'too-many-tries',
    });
    // Even the right code is no good now.
    expect(await store.verify('anna@example.com', code)).toEqual({ ok: false, error: 'expired' });
  });

  it('runs out', async () => {
    const code = await store.newSignInCode('anna@example.com');
    clock += CODE_MINUTES * 60_000;
    expect(await store.verify('anna@example.com', code)).toEqual({ ok: false, error: 'expired' });
  });

  it('only works for the address it was sent to, and a new one replaces the old', async () => {
    const first = await store.newSignInCode('anna@example.com');
    expect((await store.verify('ben@example.com', first)).ok).toBe(false);
    const second = await store.newSignInCode('anna@example.com');
    expect(await store.verify('anna@example.com', first)).toEqual({
      ok: false,
      error: 'wrong-code',
    });
    expect((await store.verify('anna@example.com', second)).ok).toBe(true);
  });

  it('stores codes and sessions only as hashes', async () => {
    const { token } = await signIn('anna@example.com');
    await store.newSignInCode('anna@example.com');
    const stored = JSON.stringify([
      await db.query('SELECT * FROM sign_in_codes'),
      await db.query('SELECT * FROM sessions'),
    ]);
    expect(stored).not.toContain('222222');
    expect(stored).not.toContain(token);
    expect(stored).toContain(hashSecret(token));
  });
});

describe('sessions', () => {
  it('finds the account a session belongs to', async () => {
    const { token, account } = await signIn('anna@example.com');
    expect(await store.fromSession(token)).toEqual(account);
    expect(await store.fromSession('x'.repeat(43))).toBeNull();
  });

  it('ends when signed out, or after its time', async () => {
    const one = await signIn('anna@example.com');
    const two = await signIn('anna@example.com');
    await store.signOut(one.token);
    expect(await store.fromSession(one.token)).toBeNull();
    expect(await store.fromSession(two.token)).not.toBeNull();
    clock += SESSION_DAYS * DAY_MS;
    expect(await store.fromSession(two.token)).toBeNull();
  });

  it('sweeps away sessions and codes that have run out', async () => {
    await signIn('anna@example.com');
    await store.newSignInCode('ben@example.com');
    clock += SESSION_DAYS * DAY_MS;
    await store.sweep();
    expect(await db.query('SELECT 1 FROM sessions')).toEqual([]);
    expect(await db.query('SELECT 1 FROM sign_in_codes')).toEqual([]);
  });
});

describe('names', () => {
  it('gives a new made-up name on request', async () => {
    const { account, token } = await signIn('anna@example.com');
    const name = await store.rename(account.id);
    expect(name).toMatch(NAME_PATTERN);
    expect(name).not.toBe(account.name);
    expect((await store.fromSession(token))?.name).toBe(name);
  });

  it('never gives two players the same name', async () => {
    // The same sequence of random numbers would give Ben Anna's name.
    const random = () => 0.42;
    const sameNames = new AccountStore(db, { now: () => clock, random, code: () => '123456' });
    const anna = await sameNames.verify(
      'anna@example.com',
      await sameNames.newSignInCode('anna@example.com'),
    );
    const ben = await sameNames.verify(
      'ben@example.com',
      await sameNames.newSignInCode('ben@example.com'),
    );
    if (!anna.ok || !ben.ok) throw new Error('Not signed in');
    expect(ben.account.name).not.toBe(anna.account.name);
    // A new name is never the old one, nor anyone else's.
    const renamed = await sameNames.rename(anna.account.id);
    expect([anna.account.name, ben.account.name]).not.toContain(renamed);
  });
});

describe('leaderboard', () => {
  it('lists placed players by rating, and says where this player stands', async () => {
    const anna = await placed('anna@example.com', 1300);
    await placed('ben@example.com', 1500);
    await placed('cat@example.com', 1300);
    const dev = await placed('dev@example.com', 1700, PLACEMENT_GAMES - 1);

    const board = await store.leaderboard(anna.id);
    expect(board.top.map((entry) => [entry.rank, entry.rating])).toEqual([
      [1, 1500],
      [2, 1300],
      [3, 1300],
    ]);
    // Equal ratings: the older account first.
    expect(board.top[1]?.name).toBe(anna.name);
    expect(board.me).toEqual({ rank: 2, rating: 1300, games: PLACEMENT_GAMES });
    // Not enough games yet: no rank.
    expect((await store.leaderboard(dev.id)).me).toEqual({
      rank: null,
      rating: 1700,
      games: PLACEMENT_GAMES - 1,
    });
    expect((await store.leaderboard(null)).me).toBeNull();
  });

  it(`shows the top ${String(LEADERBOARD_SIZE)} only`, async () => {
    for (let i = 0; i <= LEADERBOARD_SIZE; i++) await placed(`p${String(i)}@example.com`, 1000 + i);
    const board = await store.leaderboard(1);
    expect(board.top).toHaveLength(LEADERBOARD_SIZE);
    expect(board.me?.rank).toBe(LEADERBOARD_SIZE + 1);
  });
});

describe('results', () => {
  it('adds each rated result to both players', async () => {
    const anna = await placed('anna@example.com', 1200, 0);
    const ben = await placed('ben@example.com', 1400, 10);
    await store.recordResult({ id: anna.id, change: 24 }, { id: ben.id, change: -15 });
    const rows = await db.query<{ rating: number; games: number; wins: number }>(
      'SELECT rating, games, wins FROM accounts ORDER BY id',
    );
    expect(rows).toEqual([
      { rating: 1224, games: 1, wins: 1 },
      { rating: 1385, games: 11, wins: 0 },
    ]);
  });

  it('never takes a rating below 100', async () => {
    const anna = await placed('anna@example.com', 105);
    const ben = await placed('ben@example.com', 1400);
    await store.recordResult({ id: ben.id, change: 1 }, { id: anna.id, change: -30 });
    expect((await store.leaderboard(anna.id)).me?.rating).toBe(100);
  });
});

describe('the player’s data', () => {
  it('can be downloaded', async () => {
    const { account } = await signIn('anna@example.com');
    const data = await store.exportData(account.id);
    expect(data).toEqual({
      email: 'anna@example.com',
      name: account.name,
      rating: 1200,
      ratedGames: 0,
      ratedWins: 0,
      createdAt: expect.any(String) as unknown,
      lastUsedAt: new Date(clock).toISOString(),
      googleAccountId: null,
      removalWarningSentAt: null,
      signedInDevices: [
        { signedInAt: expect.any(String) as unknown, expiresAt: expect.any(String) as unknown },
      ],
    });
    expect(await store.exportData(999)).toBeNull();
  });

  it('is all deleted with the account', async () => {
    const { account, token } = await signIn('anna@example.com');
    await store.newSignInCode('anna@example.com');
    await signIn('ben@example.com');
    await store.deleteAccount(account.id);
    expect(await store.fromSession(token)).toBeNull();
    const left = await db.query<{ email: string }>(
      `SELECT email FROM accounts UNION ALL SELECT email FROM sign_in_codes
       UNION ALL SELECT a.email FROM sessions s JOIN accounts a ON a.id = s.account_id`,
    );
    expect(left.map((row) => row.email).sort()).toEqual(['ben@example.com', 'ben@example.com']);
  });
});

describe('helpers', () => {
  it('makes six-digit codes', () => {
    for (let i = 0; i < 50; i++) expect(newCode()).toMatch(/^\d{6}$/);
  });

  it('stores one address however it is typed', () => {
    expect(normaliseEmail('  Anna@Example.COM ')).toBe('anna@example.com');
  });
});

describe('signing in with Google', () => {
  const google = (email: string, sub = `g-${email}`, authoritative = true) => ({
    sub,
    email,
    authoritative,
  });

  it('makes an account the first time, and signs into it after', async () => {
    const first = await store.signInWithGoogle(google('anna@gmail.com'));
    if (!first.ok) throw new Error(first.error);
    expect(first.created).toBe(true);
    expect(first.account).toMatchObject({ email: 'anna@gmail.com', rating: 1200 });
    expect(await store.fromSession(first.token)).toEqual(first.account);

    const again = await store.signInWithGoogle(google('anna@gmail.com'));
    expect(again).toMatchObject({ ok: true, created: false, account: { id: first.account.id } });
    expect((await store.exportData(first.account.id))?.googleAccountId).toBe('g-anna@gmail.com');
  });

  it('finds the account by Google account, even if its address has changed', async () => {
    const first = await store.signInWithGoogle(google('anna@gmail.com', 'g-1'));
    const renamed = await store.signInWithGoogle(google('anna.new@gmail.com', 'g-1'));
    if (!first.ok || !renamed.ok) throw new Error('Not signed in');
    expect(renamed.account.id).toBe(first.account.id);
  });

  it('links to the account made by emailed code, when Google runs the address', async () => {
    const { account } = await signIn('anna@gmail.com');
    const result = await store.signInWithGoogle(google('anna@gmail.com'));
    expect(result).toMatchObject({ ok: true, created: false, account: { id: account.id } });
    // Both ways in still work.
    expect((await signIn('anna@gmail.com')).account.id).toBe(account.id);
  });

  it('never links to an account Google cannot vouch for', async () => {
    await signIn('anna@example.com');
    expect(await store.signInWithGoogle(google('anna@example.com', 'g-1', false))).toEqual({
      ok: false,
      error: 'email-account',
    });
    // Nor to one already linked to another Google account.
    await store.signInWithGoogle(google('ben@gmail.com', 'g-2'));
    expect(await store.signInWithGoogle(google('ben@gmail.com', 'g-3'))).toEqual({
      ok: false,
      error: 'email-account',
    });
  });
});

describe('unused accounts', () => {
  const DAY = 24 * 60 * 60 * 1000;
  const untilWarning = (DEFAULT_RETENTION_DAYS - WARNING_DAYS) * DAY;

  it('are warned a month before they would go', async () => {
    const { account } = await signIn('anna@example.com');
    await signIn('ben@example.com');
    clock += untilWarning - DAY;
    expect(await store.dueForWarning()).toEqual([]);
    clock += 2 * DAY;
    const due = await store.dueForWarning();
    expect(due.map((unused) => unused.email)).toEqual(['anna@example.com', 'ben@example.com']);
    expect(due[0]).toEqual({
      id: account.id,
      email: 'anna@example.com',
      name: account.name,
      deleteOn: new Date(clock + WARNING_DAYS * DAY),
    });
    await store.markWarned(account.id);
    expect((await store.dueForWarning()).map((unused) => unused.email)).toEqual([
      'ben@example.com',
    ]);
  });

  it('go, with everything of theirs, only once warned a month ago', async () => {
    const anna = await signIn('anna@example.com');
    const ben = await signIn('ben@example.com');
    clock += DEFAULT_RETENTION_DAYS * DAY + DAY;
    // Long unused, but not warned: kept.
    expect(await store.removeUnused()).toBe(0);
    await store.markWarned(anna.account.id);
    await store.newSignInCode('anna@example.com');
    clock += WARNING_DAYS * DAY - DAY;
    expect(await store.removeUnused()).toBe(0);
    clock += DAY;
    expect(await store.removeUnused()).toBe(1);
    expect(await store.exportData(anna.account.id)).toBeNull();
    expect(await db.query('SELECT 1 FROM sign_in_codes')).toEqual([]);
    expect(
      await db.query('SELECT 1 FROM sessions WHERE account_id = $1', [anna.account.id]),
    ).toEqual([]);
    expect(await store.exportData(ben.account.id)).not.toBeNull();
  });

  it('are kept by playing: using a session, or signing in, calls off the warning', async () => {
    const { account, token } = await signIn('anna@example.com');
    clock += untilWarning + DAY;
    await store.markWarned(account.id);
    expect((await store.exportData(account.id))?.removalWarningSentAt).not.toBeNull();
    // A session lasts 90 days, so sign in again, as a returning player would.
    expect(await store.fromSession(token)).toBeNull();
    await signIn('anna@example.com');
    const data = await store.exportData(account.id);
    expect(data).toMatchObject({
      lastUsedAt: new Date(clock).toISOString(),
      removalWarningSentAt: null,
    });
    clock += WARNING_DAYS * DAY;
    expect(await store.removeUnused()).toBe(0);
  });

  it('note use from a session at most once a day', async () => {
    const { account, token } = await signIn('anna@example.com');
    const signedInAt = clock;
    clock += DAY / 2;
    await store.fromSession(token);
    expect((await store.exportData(account.id))?.lastUsedAt).toBe(
      new Date(signedInAt).toISOString(),
    );
    clock += DAY;
    await store.fromSession(token);
    expect((await store.exportData(account.id))?.lastUsedAt).toBe(new Date(clock).toISOString());
  });
});
