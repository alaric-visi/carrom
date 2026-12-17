import { beforeEach, describe, expect, it, vi } from 'vitest';
import { MIGRATIONS, openDb } from './db';

/**
 * The path a real PostgreSQL takes, through the `pg` pool, with `pg` replaced
 * by a stand-in that records what it's asked. (The SQL itself is run against
 * a real Postgres, PGlite, in the other database tests.)
 */

const log: string[] = [];
let failOn: string | null = null;
let ended = false;
let released = 0;

const run = (sql: string) => {
  log.push(sql.trim().split(/\s+/).slice(0, 3).join(' '));
  if (failOn && sql.includes(failOn)) return Promise.reject(new Error(`Refused: ${failOn}`));
  // As if nothing has been migrated yet, and every query returns one row.
  return Promise.resolve({
    rows: sql.includes('schema_migrations') && sql.startsWith('SELECT') ? [] : [{ n: 1 }],
  });
};

vi.mock('pg', () => ({
  default: {
    Pool: class {
      constructor(readonly options: { connectionString: string }) {
        log.push(`pool ${options.connectionString}`);
      }
      query = run;
      connect = () =>
        Promise.resolve({
          query: run,
          release: () => {
            released++;
          },
        });
      end = () => {
        ended = true;
        return Promise.resolve();
      };
    },
  },
}));

beforeEach(() => {
  log.length = 0;
  failOn = null;
  ended = false;
  released = 0;
});

describe('a PostgreSQL database', () => {
  it('connects through a pool, and brings the tables up to date', async () => {
    const db = await openDb('postgres://carrom@db.example.com/carrom');
    expect(log[0]).toBe('pool postgres://carrom@db.example.com/carrom');
    expect(log).toContain('LOCK TABLE schema_migrations');
    expect(log.filter((sql) => sql.startsWith('INSERT INTO schema_migrations'))).toHaveLength(
      MIGRATIONS.length,
    );
    expect(released).toBe(1);
    await db.close();
    expect(ended).toBe(true);
  });

  it('commits a transaction that works, and gives the connection back', async () => {
    const db = await openDb('postgres://db.example.com/carrom');
    log.length = 0;
    const rows = await db.transaction((tx) => tx.query('SELECT 1 AS n'));
    expect(rows).toEqual([{ n: 1 }]);
    expect(log).toEqual(['BEGIN', 'SELECT 1 AS', 'COMMIT']);
    expect(await db.query('SELECT 2')).toEqual([{ n: 1 }]);
  });

  it('rolls back a transaction that fails, and still gives the connection back', async () => {
    const db = await openDb('postgres://db.example.com/carrom');
    log.length = 0;
    released = 0;
    failOn = 'UPDATE';
    await expect(
      db.transaction((tx) => tx.query('UPDATE accounts SET rating = 1')),
    ).rejects.toThrow('Refused: UPDATE');
    expect(log).toEqual(['BEGIN', 'UPDATE accounts SET', 'ROLLBACK']);
    expect(released).toBe(1);
  });
});
