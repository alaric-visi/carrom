import { createHash, randomInt } from 'node:crypto';
import { isUniqueViolation, type Db, type Queries } from './db';
import { newSeatToken, secureRandom } from './ids';
import { randomName } from './names';
import { START_RATING } from './rating';

/** A signed-in player, as their own account screen shows them. */
export interface Account {
  readonly id: number;
  readonly email: string;
  readonly name: string;
  readonly rating: number;
  readonly games: number;
  readonly wins: number;
}

export interface LeaderboardEntry {
  readonly rank: number;
  readonly name: string;
  readonly rating: number;
  readonly games: number;
  readonly wins: number;
}

/** A sign-in that worked: the account, made now if `created`, and its new session. */
export interface SignedIn {
  readonly ok: true;
  readonly account: Account;
  readonly token: string;
  readonly created: boolean;
}

export type VerifyResult =
  SignedIn | { readonly ok: false; readonly error: 'wrong-code' | 'expired' | 'too-many-tries' };

/**
 * Who Google says signed in. `authoritative`: Google runs the address (Gmail,
 * or a Google Workspace domain), so whoever holds this Google account holds
 * the address, and it can be linked to an account made with emailed codes.
 * For any other address, Google only checked it once, when the Google
 * account was made, and it may have changed hands since.
 */
export interface GoogleIdentity {
  readonly sub: string;
  readonly email: string;
  readonly authoritative: boolean;
}

/**
 * `email-account`: an account was made with this address by emailed code,
 * and Google can't vouch that this is the same person.
 */
export type GoogleResult = SignedIn | { readonly ok: false; readonly error: 'email-account' };

/** An account that's about to be removed for not being used, to warn. */
export interface Unused {
  readonly id: number;
  readonly email: string;
  readonly name: string;
  readonly deleteOn: Date;
}

/** Rated games before a player appears on the leaderboard. */
export const PLACEMENT_GAMES = 5;
/** Players on the leaderboard. */
export const LEADERBOARD_SIZE = 50;
/** How long a sign-in code works, and how many wrong tries it allows. */
export const CODE_MINUTES = 10;
export const CODE_TRIES = 5;
/** How long a sign-in lasts on a device. */
export const SESSION_DAYS = 90;
/** Accounts not used for this long are removed, unless set otherwise. */
export const DEFAULT_RETENTION_DAYS = 730;
/** How long before removal the player is emailed a warning. */
export const WARNING_DAYS = 30;

const DAY_MS = 24 * 60 * 60 * 1000;

/** Tokens and codes are stored only as hashes, so a copy of the database can't sign anyone in. */
export const hashSecret = (secret: string): string =>
  createHash('sha256').update(secret).digest('hex');

const codeHash = (email: string, code: string) => hashSecret(`${email}\n${code}`);

/** Six digits, from the operating system's random source. */
export const newCode = (): string => String(randomInt(0, 1_000_000)).padStart(6, '0');

/** An email address as it's stored: trimmed and lower case, so one person has one account. */
export const normaliseEmail = (email: string): string => email.trim().toLowerCase();

const ACCOUNT_COLUMNS = 'id, email, name, rating, games, wins';
const ACCOUNT_COLUMNS_OF_A = ACCOUNT_COLUMNS.split(', ')
  .map((column) => `a.${column}`)
  .join(', ');

export interface AccountStoreOptions {
  readonly now?: () => number;
  /** For made-up names. */
  readonly random?: () => number;
  /** Makes sign-in codes. */
  readonly code?: () => string;
  /** Days unused before an account is removed. */
  readonly retentionDays?: number;
}

/**
 * Accounts, sign-in codes and sessions, and the ratings rated games change.
 * Everything a player has is in `accounts`, and deleting that row deletes
 * the rest.
 */
export class AccountStore {
  private readonly now: () => number;
  private readonly random: () => number;
  private readonly code: () => string;
  private readonly retentionDays: number;

  constructor(
    private readonly db: Db,
    options: AccountStoreOptions = {},
  ) {
    this.now = options.now ?? Date.now;
    this.random = options.random ?? secureRandom;
    this.code = options.code ?? newCode;
    this.retentionDays = options.retentionDays ?? DEFAULT_RETENTION_DAYS;
  }

  /** Makes a sign-in code for `email`, replacing any earlier one, and returns it to send. */
  async newSignInCode(email: string): Promise<string> {
    const code = this.code();
    await this.db.query(
      `INSERT INTO sign_in_codes (email, code_hash, tries, expires_at) VALUES ($1, $2, 0, $3)
       ON CONFLICT (email) DO UPDATE SET code_hash = $2, tries = 0, expires_at = $3`,
      [email, codeHash(email, code), new Date(this.now() + CODE_MINUTES * 60_000)],
    );
    return code;
  }

  /**
   * Checks a sign-in code. Right first time (or within CODE_TRIES), it's used
   * up, the account is made if it's new, and a session starts.
   */
  async verify(email: string, code: string): Promise<VerifyResult> {
    return this.db.transaction(async (tx) => {
      const [row] = await tx.query<{ code_hash: string; tries: number; expires_at: Date }>(
        'SELECT code_hash, tries, expires_at FROM sign_in_codes WHERE email = $1 FOR UPDATE',
        [email],
      );
      if (!row || row.expires_at.getTime() <= this.now()) {
        if (row) await tx.query('DELETE FROM sign_in_codes WHERE email = $1', [email]);
        return { ok: false, error: 'expired' } as const;
      }
      if (row.code_hash !== codeHash(email, code)) {
        if (row.tries + 1 >= CODE_TRIES) {
          await tx.query('DELETE FROM sign_in_codes WHERE email = $1', [email]);
          return { ok: false, error: 'too-many-tries' } as const;
        }
        await tx.query('UPDATE sign_in_codes SET tries = tries + 1 WHERE email = $1', [email]);
        return { ok: false, error: 'wrong-code' } as const;
      }
      await tx.query('DELETE FROM sign_in_codes WHERE email = $1', [email]);
      const [existing] = await tx.query<Account>(
        `SELECT ${ACCOUNT_COLUMNS} FROM accounts WHERE email = $1`,
        [email],
      );
      const account = existing ?? (await this.create(tx, email, null));
      const token = await this.startSession(tx, account.id);
      return { ok: true, account, token, created: !existing } as const;
    });
  }

  /**
   * Signs in a player Google vouches for: to the account linked to their
   * Google account; or to the account with their address, linking it, if
   * Google runs that address; or to a new account.
   */
  async signInWithGoogle(identity: GoogleIdentity): Promise<GoogleResult> {
    return this.db.transaction(async (tx) => {
      const [linked] = await tx.query<Account>(
        `SELECT ${ACCOUNT_COLUMNS} FROM accounts WHERE google_sub = $1`,
        [identity.sub],
      );
      let account = linked;
      if (!account) {
        const [byEmail] = await tx.query<Account>(
          `SELECT ${ACCOUNT_COLUMNS} FROM accounts WHERE email = $1 FOR UPDATE`,
          [identity.email],
        );
        if (byEmail) {
          // Not Google's to vouch for, or linked to some other Google account already.
          if (!identity.authoritative) return { ok: false, error: 'email-account' } as const;
          const linking = await tx.query(
            'UPDATE accounts SET google_sub = $1 WHERE id = $2 AND google_sub IS NULL RETURNING id',
            [identity.sub, byEmail.id],
          );
          if (linking.length === 0) return { ok: false, error: 'email-account' } as const;
          account = byEmail;
        }
      }
      const created = !account;
      account ??= await this.create(tx, identity.email, identity.sub);
      const token = await this.startSession(tx, account.id);
      return { ok: true, account, token, created } as const;
    });
  }

  /**
   * The account a session token belongs to, if it's still signed in. Counts
   * as using the account (once a day is enough to note), which also calls
   * off any warning that it was about to be removed.
   */
  async fromSession(token: string): Promise<Account | null> {
    const now = this.now();
    const [row] = await this.db.query<Account & { last_seen_at: Date }>(
      `SELECT ${ACCOUNT_COLUMNS_OF_A}, a.last_seen_at
       FROM sessions s JOIN accounts a ON a.id = s.account_id
       WHERE s.token_hash = $1 AND s.expires_at > $2`,
      [hashSecret(token), new Date(now)],
    );
    if (!row) return null;
    const { last_seen_at: seen, ...account } = row;
    if (now - seen.getTime() >= DAY_MS) await this.seen(this.db, account.id);
    return account;
  }

  async signOut(token: string): Promise<void> {
    await this.db.query('DELETE FROM sessions WHERE token_hash = $1', [hashSecret(token)]);
  }

  /** Gives the account a new made-up name, and returns it. */
  async rename(accountId: number): Promise<string> {
    return this.withFreeName(async (name) => {
      try {
        // Not the name they have already.
        const changed = await this.db.query(
          'UPDATE accounts SET name = $1 WHERE id = $2 AND name <> $1 RETURNING id',
          [name, accountId],
        );
        return changed.length > 0;
      } catch (error) {
        // Someone was given the same name a moment ago.
        if (isUniqueViolation(error)) return false;
        throw error;
      }
    });
  }

  /** The top of the leaderboard, and where `accountId` stands if it's given. */
  async leaderboard(accountId: number | null): Promise<{
    top: LeaderboardEntry[];
    me: { rank: number | null; rating: number; games: number } | null;
  }> {
    const rows = await this.db.query<Omit<LeaderboardEntry, 'rank'>>(
      `SELECT name, rating, games, wins FROM accounts WHERE games >= $1
       ORDER BY rating DESC, id ASC LIMIT $2`,
      [PLACEMENT_GAMES, LEADERBOARD_SIZE],
    );
    const top = rows.map((row, index) => ({ rank: index + 1, ...row }));
    if (accountId === null) return { top, me: null };
    const [mine] = await this.db.query<{ rating: number; games: number; rank: number | null }>(
      `SELECT a.rating, a.games,
         CASE WHEN a.games >= $2 THEN (
           SELECT count(*)::int + 1 FROM accounts o
           WHERE o.games >= $2 AND (o.rating > a.rating OR (o.rating = a.rating AND o.id < a.id))
         ) END AS rank
       FROM accounts a WHERE a.id = $1`,
      [accountId, PLACEMENT_GAMES],
    );
    return { top, me: mine ?? null };
  }

  /**
   * A rated game's result. Each change was worked out by the room from the
   * ratings it knew, and is added to the rating as it is now.
   */
  async recordResult(
    winner: { id: number; change: number },
    loser: { id: number; change: number },
  ): Promise<void> {
    await this.db.transaction(async (tx) => {
      await tx.query(
        `UPDATE accounts SET rating = GREATEST(100, rating + $2), games = games + 1, wins = wins + 1
         WHERE id = $1`,
        [winner.id, winner.change],
      );
      await tx.query(
        `UPDATE accounts SET rating = GREATEST(100, rating + $2), games = games + 1 WHERE id = $1`,
        [loser.id, loser.change],
      );
    });
  }

  /** Everything stored about an account, for the player to download. */
  async exportData(accountId: number): Promise<Record<string, unknown> | null> {
    const [account] = await this.db.query<
      Account & {
        created_at: Date;
        last_seen_at: Date;
        google_sub: string | null;
        warned_at: Date | null;
      }
    >(
      `SELECT ${ACCOUNT_COLUMNS}, created_at, last_seen_at, google_sub, warned_at
       FROM accounts WHERE id = $1`,
      [accountId],
    );
    if (!account) return null;
    const sessions = await this.db.query<{ created_at: Date; expires_at: Date }>(
      'SELECT created_at, expires_at FROM sessions WHERE account_id = $1 ORDER BY created_at',
      [accountId],
    );
    return {
      email: account.email,
      name: account.name,
      rating: account.rating,
      ratedGames: account.games,
      ratedWins: account.wins,
      createdAt: account.created_at.toISOString(),
      lastUsedAt: account.last_seen_at.toISOString(),
      googleAccountId: account.google_sub,
      removalWarningSentAt: account.warned_at?.toISOString() ?? null,
      signedInDevices: sessions.map((session) => ({
        signedInAt: session.created_at.toISOString(),
        expiresAt: session.expires_at.toISOString(),
      })),
    };
  }

  /** Deletes an account and everything with it: its sessions and any pending code. */
  async deleteAccount(accountId: number): Promise<void> {
    await this.db.transaction(async (tx) => {
      const [row] = await tx.query<{ email: string }>(
        'DELETE FROM accounts WHERE id = $1 RETURNING email',
        [accountId],
      );
      if (row) await tx.query('DELETE FROM sign_in_codes WHERE email = $1', [row.email]);
    });
  }

  /** Deletes sessions and codes that have run out. Call now and then. */
  async sweep(): Promise<void> {
    const now = new Date(this.now());
    await this.db.query('DELETE FROM sessions WHERE expires_at <= $1', [now]);
    await this.db.query('DELETE FROM sign_in_codes WHERE expires_at <= $1', [now]);
  }

  /**
   * Accounts unused for long enough that they'll be removed in WARNING_DAYS,
   * whose players haven't been warned yet. A few at a time, oldest first.
   */
  async dueForWarning(limit = 50): Promise<Unused[]> {
    const now = this.now();
    const rows = await this.db.query<{ id: number; email: string; name: string }>(
      `SELECT id, email, name FROM accounts
       WHERE warned_at IS NULL AND last_seen_at < $1
       ORDER BY last_seen_at LIMIT $2`,
      [new Date(now - (this.retentionDays - WARNING_DAYS) * DAY_MS), limit],
    );
    return rows.map((row) => ({ ...row, deleteOn: new Date(now + WARNING_DAYS * DAY_MS) }));
  }

  /** Notes that the player has been emailed the warning, starting its WARNING_DAYS. */
  async markWarned(accountId: number): Promise<void> {
    await this.db.query('UPDATE accounts SET warned_at = $2 WHERE id = $1', [
      accountId,
      new Date(this.now()),
    ]);
  }

  /**
   * Removes accounts unused for the retention period whose players were
   * warned at least WARNING_DAYS ago, with everything of theirs. An account
   * is never removed without a warning first. Returns how many went.
   */
  async removeUnused(): Promise<number> {
    const now = this.now();
    return this.db.transaction(async (tx) => {
      const removed = await tx.query<{ email: string }>(
        `DELETE FROM accounts WHERE last_seen_at < $1 AND warned_at <= $2 RETURNING email`,
        [new Date(now - this.retentionDays * DAY_MS), new Date(now - WARNING_DAYS * DAY_MS)],
      );
      if (removed.length > 0) {
        await tx.query('DELETE FROM sign_in_codes WHERE email = ANY($1)', [
          removed.map((row) => row.email),
        ]);
      }
      return removed.length;
    });
  }

  /** A new session on `accountId`, which counts as using it. Returns the session's token. */
  private async startSession(tx: Queries, accountId: number): Promise<string> {
    await this.seen(tx, accountId);
    const token = newSeatToken();
    await tx.query(
      'INSERT INTO sessions (token_hash, account_id, expires_at) VALUES ($1, $2, $3)',
      [hashSecret(token), accountId, new Date(this.now() + SESSION_DAYS * DAY_MS)],
    );
    return token;
  }

  /** Notes the account was used now, and calls off any warning it was about to be removed. */
  private async seen(db: Queries, accountId: number): Promise<void> {
    await db.query('UPDATE accounts SET last_seen_at = $2, warned_at = NULL WHERE id = $1', [
      accountId,
      new Date(this.now()),
    ]);
  }

  private async create(tx: Queries, email: string, googleSub: string | null): Promise<Account> {
    let account: Account | undefined;
    await this.withFreeName(async (name) => {
      // DO NOTHING rather than an error, which would end the transaction.
      [account] = await tx.query<Account>(
        `INSERT INTO accounts (email, name, rating, google_sub, last_seen_at)
         VALUES ($1, $2, $3, $4, $5)
         ON CONFLICT (name) DO NOTHING RETURNING ${ACCOUNT_COLUMNS}`,
        [email, name, START_RATING, googleSub, new Date(this.now())],
      );
      return account !== undefined;
    });
    if (!account) throw new Error('The account was not made');
    return account;
  }

  /** Tries made-up names until `take` gets one that's free, with longer numbers as it goes. */
  private async withFreeName(take: (name: string) => Promise<boolean>): Promise<string> {
    for (let attempt = 0; attempt < 12; attempt++) {
      const name = randomName(this.random, 2 + Math.floor(attempt / 4));
      if (await take(name)) return name;
    }
    throw new Error('No free name found');
  }
}
