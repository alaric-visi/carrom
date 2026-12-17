import pg from 'pg';

/**
 * The database, as the server uses it: parameterised queries only, and
 * transactions. Production uses PostgreSQL through `pg`. Development and
 * tests can use PGlite, PostgreSQL compiled to WebAssembly and held in
 * memory, so they need nothing installed.
 */
export interface Db {
  query<Row>(sql: string, params?: readonly unknown[]): Promise<Row[]>;
  /** Runs `work` in one transaction: all of it happens, or none of it. */
  transaction<T>(work: (db: Queries) => Promise<T>): Promise<T>;
  close(): Promise<void>;
}

export type Queries = Pick<Db, 'query'>;

/** The address that means "PostgreSQL in memory, for development and tests". */
export const MEMORY_DB = 'memory:';

/** PostgreSQL's code for a broken unique constraint. */
export const UNIQUE_VIOLATION = '23505';

export const isUniqueViolation = (error: unknown): boolean =>
  typeof error === 'object' && error !== null && 'code' in error && error.code === UNIQUE_VIOLATION;

/** Opens the database at `url`: a postgres:// address, or MEMORY_DB. */
export async function openDb(url: string): Promise<Db> {
  const db = url === MEMORY_DB ? await memoryDb() : postgresDb(url);
  await migrate(db);
  return db;
}

function postgresDb(url: string): Db {
  const pool = new pg.Pool({ connectionString: url, max: 10, idleTimeoutMillis: 30_000 });
  return {
    async query<Row>(sql: string, params: readonly unknown[] = []) {
      const result = await pool.query(sql, [...params]);
      return result.rows as Row[];
    },
    async transaction<T>(work: (db: Queries) => Promise<T>) {
      const client = await pool.connect();
      try {
        await client.query('BEGIN');
        const result = await work({
          async query<Row>(sql: string, params: readonly unknown[] = []) {
            return (await client.query(sql, [...params])).rows as Row[];
          },
        });
        await client.query('COMMIT');
        return result;
      } catch (error) {
        await client.query('ROLLBACK');
        throw error;
      } finally {
        client.release();
      }
    },
    close: () => pool.end(),
  };
}

/**
 * PGlite, loaded only when asked for: it isn't in the server's bundle or its
 * Docker image, which always use a real PostgreSQL.
 */
async function memoryDb(): Promise<Db> {
  const { PGlite } = await import('@electric-sql/pglite');
  const lite = await PGlite.create();
  return {
    async query<Row>(sql: string, params: readonly unknown[] = []) {
      return (await lite.query<Row>(sql, [...params])).rows;
    },
    transaction: <T>(work: (db: Queries) => Promise<T>) =>
      lite.transaction((tx) =>
        work({
          async query<Row>(sql: string, params: readonly unknown[] = []) {
            return (await tx.query<Row>(sql, [...params])).rows;
          },
        }),
      ),
    close: () => lite.close(),
  };
}

/**
 * Changes to the tables, in order. Each runs once, in a transaction, and is
 * recorded in `schema_migrations`. Never edit one that has shipped: add
 * another.
 */
export const MIGRATIONS: readonly string[] = [
  `
  CREATE TABLE accounts (
    id INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    email TEXT NOT NULL UNIQUE,
    name TEXT NOT NULL UNIQUE,
    rating INTEGER NOT NULL DEFAULT 1200,
    games INTEGER NOT NULL DEFAULT 0,
    wins INTEGER NOT NULL DEFAULT 0,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
  );
  CREATE INDEX accounts_leaderboard ON accounts (rating DESC, id) WHERE games >= 5;

  CREATE TABLE sessions (
    token_hash TEXT PRIMARY KEY,
    account_id INTEGER NOT NULL REFERENCES accounts (id) ON DELETE CASCADE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    expires_at TIMESTAMPTZ NOT NULL
  );
  CREATE INDEX sessions_account ON sessions (account_id);
  CREATE INDEX sessions_expiry ON sessions (expires_at);

  CREATE TABLE sign_in_codes (
    email TEXT PRIMARY KEY,
    code_hash TEXT NOT NULL,
    tries INTEGER NOT NULL DEFAULT 0,
    expires_at TIMESTAMPTZ NOT NULL
  );
  `,
  // When each account was last used, so long-unused ones can be warned, then
  // removed; and the Google account each is linked to, if any.
  `
  ALTER TABLE accounts ADD COLUMN last_seen_at TIMESTAMPTZ NOT NULL DEFAULT now();
  ALTER TABLE accounts ADD COLUMN warned_at TIMESTAMPTZ;
  ALTER TABLE accounts ADD COLUMN google_sub TEXT UNIQUE;
  CREATE INDEX accounts_last_seen ON accounts (last_seen_at);
  `,
];

/** Brings the tables up to date. A lock stops two servers starting at once from both doing it. */
export async function migrate(db: Db): Promise<void> {
  await db.query(
    `CREATE TABLE IF NOT EXISTS schema_migrations (
      version INTEGER PRIMARY KEY,
      applied_at TIMESTAMPTZ NOT NULL DEFAULT now()
    )`,
  );
  await db.transaction(async (tx) => {
    await tx.query('LOCK TABLE schema_migrations IN EXCLUSIVE MODE');
    const rows = await tx.query<{ version: number }>('SELECT version FROM schema_migrations');
    const applied = new Set(rows.map((row) => row.version));
    for (const [index, sql] of MIGRATIONS.entries()) {
      const version = index + 1;
      if (applied.has(version)) continue;
      for (const statement of sql.split(';').map((part) => part.trim())) {
        if (statement) await tx.query(statement);
      }
      await tx.query('INSERT INTO schema_migrations (version) VALUES ($1)', [version]);
    }
  });
}
