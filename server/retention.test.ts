import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { AccountStore, DEFAULT_RETENTION_DAYS, WARNING_DAYS } from './accounts';
import { MEMORY_DB, openDb, type Db } from './db';
import { createLogger } from './log';
import type { Email, Mailer } from './mail';
import { tidyAccounts } from './retention';

const DAY = 24 * 60 * 60 * 1000;

let db: Db;
let clock: number;
let store: AccountStore;
let sent: Email[];
let lines: string[];
const log = createLogger('info', (line) => lines.push(line));
const mailer: Mailer = {
  send(email) {
    sent.push(email);
    return Promise.resolve();
  },
};

beforeAll(async () => {
  db = await openDb(MEMORY_DB);
});
afterAll(async () => {
  await db.close();
});
beforeEach(async () => {
  await db.query('TRUNCATE accounts, sessions, sign_in_codes RESTART IDENTITY CASCADE');
  clock = Date.UTC(2026, 11, 17, 12);
  store = new AccountStore(db, { now: () => clock });
  sent = [];
  lines = [];
});

async function account(email: string) {
  const result = await store.verify(email, await store.newSignInCode(email));
  if (!result.ok) throw new Error(result.error);
  return result.account;
}

describe('the hourly tidy', () => {
  it('warns players a month ahead, then removes their accounts', async () => {
    const anna = await account('anna@example.com');
    clock += (DEFAULT_RETENTION_DAYS - WARNING_DAYS) * DAY + DAY;
    expect(await tidyAccounts(store, mailer, log)).toEqual({ warned: 1, removed: 0 });
    expect(sent).toEqual([
      expect.objectContaining({
        to: 'anna@example.com',
        subject: 'Your Carrom account will be deleted on 17 December 2028',
      }),
    ]);
    expect(sent[0]?.text).toContain(anna.name);
    // Warned once only.
    expect(await tidyAccounts(store, mailer, log)).toEqual({ warned: 0, removed: 0 });
    clock += WARNING_DAYS * DAY;
    expect(await tidyAccounts(store, mailer, log)).toEqual({ warned: 0, removed: 1 });
    expect(await store.exportData(anna.id)).toBeNull();
    // The log says how many, never who.
    expect(lines.join('\n')).toContain('"event":"accounts.tidied"');
    expect(lines.join('\n')).not.toContain('anna');
  });

  it('removes no one it could not warn, and tries again next time', async () => {
    await account('anna@example.com');
    clock += DEFAULT_RETENTION_DAYS * DAY + DAY;
    const down: Mailer = { send: () => Promise.reject(new Error('SMTP is down')) };
    expect(await tidyAccounts(store, down, log)).toEqual({ warned: 0, removed: 0 });
    expect(lines.join('\n')).toContain('"purpose":"warning"');
    clock += WARNING_DAYS * DAY;
    expect(await tidyAccounts(store, down, log)).toEqual({ warned: 0, removed: 0 });
    expect(await tidyAccounts(store, mailer, log)).toEqual({ warned: 1, removed: 0 });
  });

  it('sweeps run-out sessions and codes too, with or without email', async () => {
    await account('anna@example.com');
    await store.newSignInCode('ben@example.com');
    clock += 100 * DAY;
    await tidyAccounts(store, null, log);
    expect(await db.query('SELECT 1 FROM sessions')).toEqual([]);
    expect(await db.query('SELECT 1 FROM sign_in_codes')).toEqual([]);
  });
});
