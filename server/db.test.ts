import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { isUniqueViolation, MEMORY_DB, migrate, MIGRATIONS, openDb, type Db } from './db';

let db: Db;
beforeAll(async () => {
  db = await openDb(MEMORY_DB);
});
afterAll(async () => {
  await db.close();
});

describe('the database', () => {
  it('runs each change to the tables once', async () => {
    await migrate(db);
    const rows = await db.query<{ version: number }>('SELECT version FROM schema_migrations');
    expect(rows.map((row) => row.version)).toEqual(MIGRATIONS.map((_, index) => index + 1));
  });

  it('keeps all of a transaction, or none of it', async () => {
    await expect(
      db.transaction(async (tx) => {
        await tx.query(
          "INSERT INTO accounts (email, name) VALUES ('a@example.com', 'Calm Owl 10')",
        );
        throw new Error('Changed my mind');
      }),
    ).rejects.toThrow('Changed my mind');
    expect(await db.query('SELECT 1 FROM accounts')).toEqual([]);

    await db.transaction(async (tx) => {
      await tx.query("INSERT INTO accounts (email, name) VALUES ('a@example.com', 'Calm Owl 10')");
    });
    expect(await db.query('SELECT 1 FROM accounts')).toHaveLength(1);
  });

  it('tells a clash with a unique value from other errors', async () => {
    const clash = await db
      .query("INSERT INTO accounts (email, name) VALUES ('a@example.com', 'Calm Owl 11')")
      .catch((error: unknown) => error);
    expect(isUniqueViolation(clash)).toBe(true);
    expect(isUniqueViolation(new Error('other'))).toBe(false);
    expect(isUniqueViolation(null)).toBe(false);
  });
});
