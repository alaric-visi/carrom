import * as z from 'zod/mini';
import { DEFAULT_RETENTION_DAYS } from './accounts';
import { MEMORY_DB } from './db';
import { GOOGLE_AUTH_URL, GOOGLE_TOKEN_URL, type GoogleConfig } from './google';
import type { Level } from './log';
import { parseDsn } from './tracker';

/** Timings for rooms, in milliseconds. */
export interface RoomTiming {
  /**
   * Added to a shot's own playing time before the next turn's clock starts:
   * time for players to see the shot drawn and read what happened.
   */
  readonly turnGraceMs: number;
  /** How long a player whose connection dropped has to come back. */
  readonly awayGraceMs: number;
  /** How long a room waits for its second player. */
  readonly waitingMs: number;
  /** How long a room waits for both players to be ready for the next board or a rematch. */
  readonly betweenBoardsMs: number;
  /** One second of shot clock. Only tests change it. */
  readonly secondMs: number;
}

export const DEFAULT_TIMING: RoomTiming = {
  turnGraceMs: 2500,
  awayGraceMs: 60_000,
  waitingMs: 15 * 60_000,
  betweenBoardsMs: 5 * 60_000,
  secondMs: 1000,
};

export interface ServerConfig {
  readonly port: number;
  readonly host: string;
  /** Pages allowed to connect: their exact origins, such as https://carrom.example.com. */
  readonly allowedOrigins: readonly string[];
  /**
   * Behind one reverse proxy or load balancer, which sets X-Forwarded-For.
   * Only then is that header believed, for the per-address limits.
   */
  readonly trustProxy: boolean;
  /** Rooms open at once. More are refused with `busy`. */
  readonly maxRooms: number;
  /** Connections at once from one address. */
  readonly maxConnectionsPerIp: number;
  readonly logLevel: Level;
  readonly timing: RoomTiming;
  /** Accounts and the leaderboard need a database. Without one, everyone plays as a guest. */
  readonly accounts: AccountsConfig | null;
  /** Where errors go besides the log: a Sentry-compatible tracker. */
  readonly errorTracking: ErrorTrackingConfig | null;
}

export interface ErrorTrackingConfig {
  readonly dsn: string;
  /** production, staging… as the tracker shows it. */
  readonly environment: string;
  /** Which build of the server, if the host says. */
  readonly release: string | null;
}

export interface AccountsConfig {
  /** A postgres:// address, or `memory:` for a database that lasts until the server stops. */
  readonly databaseUrl: string;
  /** Sends sign-in codes. Null: they go to the log instead (development only). */
  readonly smtp: { readonly url: string; readonly from: string } | null;
  /** Development and tests: also write each email to this folder. */
  readonly mailDir: string | null;
  /** Sign-in cookies only over HTTPS. Always, in production. */
  readonly secureCookies: boolean;
  /** Days an account can go unused before it's removed (after a warning). */
  readonly retentionDays: number;
  /** Signing in with Google, if it's set up. */
  readonly google: GoogleConfig | null;
}

/** Origins the local development and test servers use. */
const DEV_ORIGINS = [
  'http://localhost:5173',
  'http://127.0.0.1:5173',
  'http://localhost:4173',
  'http://localhost:4317',
];

const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1']);

const isOrigin = (value: string): boolean => {
  try {
    const url = new URL(value);
    return (url.protocol === 'https:' || url.protocol === 'http:') && url.origin === value;
  } catch {
    return false;
  }
};

const Whole = (min: number, max: number) =>
  z.pipe(
    z.string(),
    z.transform((value, context) => {
      const number = Number(value);
      if (!Number.isInteger(number) || number < min || number > max) {
        context.issues.push({
          code: 'custom',
          message: `must be a whole number from ${String(min)} to ${String(max)}`,
          input: value,
        });
        return z.NEVER;
      }
      return number;
    }),
  );

const Env = z.object({
  NODE_ENV: z.optional(z.string()),
  PORT: z.optional(Whole(1, 65535)),
  HOST: z.optional(z.string().check(z.minLength(1))),
  ALLOWED_ORIGINS: z.optional(z.string()),
  TRUST_PROXY: z.optional(z.enum(['true', 'false', '1', '0'])),
  MAX_ROOMS: z.optional(Whole(1, 1_000_000)),
  MAX_CONNECTIONS_PER_IP: z.optional(Whole(1, 1000)),
  LOG_LEVEL: z.optional(z.enum(['debug', 'info', 'warn', 'error'])),
  DATABASE_URL: z.optional(z.string().check(z.minLength(1))),
  SMTP_URL: z.optional(z.string().check(z.regex(/^smtps?:\/\/\S+$/))),
  MAIL_FROM: z.optional(z.string().check(z.minLength(3), z.maxLength(200))),
  MAIL_DIR: z.optional(z.string().check(z.minLength(1))),
  ACCOUNT_RETENTION_DAYS: z.optional(Whole(90, 3650)),
  GOOGLE_CLIENT_ID: z.optional(z.string().check(z.minLength(1), z.maxLength(300))),
  GOOGLE_CLIENT_SECRET: z.optional(z.string().check(z.minLength(1), z.maxLength(300))),
  PUBLIC_URL: z.optional(z.string()),
  // Only the end-to-end tests set these, to stand in a fake Google.
  GOOGLE_AUTH_URL: z.optional(z.url()),
  GOOGLE_TOKEN_URL: z.optional(z.url()),
  SENTRY_DSN: z.optional(z.string().check(z.minLength(1))),
  SENTRY_ENVIRONMENT: z.optional(z.string().check(z.regex(/^[\w.-]{1,64}$/))),
  RELEASE: z.optional(z.string().check(z.regex(/^[\w.+-]{1,100}$/))),
});

type Values = z.infer<typeof Env>;

/**
 * Google sign-in, if GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET are set. It
 * needs accounts, and PUBLIC_URL: this server's own address, which Google
 * sends players back to.
 */
function googleConfig(values: Values, production: boolean, accounts: boolean): GoogleConfig | null {
  const { GOOGLE_CLIENT_ID: clientId, GOOGLE_CLIENT_SECRET: clientSecret } = values;
  if (!clientId && !clientSecret) return null;
  if (!clientId || !clientSecret) {
    throw new Error('Set both GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET, or neither.');
  }
  if (!accounts) throw new Error('Google sign-in needs accounts: set DATABASE_URL too.');
  const publicUrl = values.PUBLIC_URL ?? '';
  const url = isOrigin(publicUrl) ? new URL(publicUrl) : null;
  if (!url || (url.protocol !== 'https:' && (production || !LOCAL_HOSTS.has(url.hostname)))) {
    throw new Error(
      "PUBLIC_URL must be this server's https:// origin, such as https://play.carrom.example.com.",
    );
  }
  if (production && (values.GOOGLE_AUTH_URL || values.GOOGLE_TOKEN_URL)) {
    throw new Error('GOOGLE_AUTH_URL and GOOGLE_TOKEN_URL are only for tests.');
  }
  return {
    clientId,
    clientSecret,
    redirectUri: `${url.origin}/api/google/callback`,
    authUrl: values.GOOGLE_AUTH_URL ?? GOOGLE_AUTH_URL,
    tokenUrl: values.GOOGLE_TOKEN_URL ?? GOOGLE_TOKEN_URL,
  };
}

function errorTrackingConfig(values: Values, production: boolean): ErrorTrackingConfig | null {
  if (!values.SENTRY_DSN) return null;
  if (!parseDsn(values.SENTRY_DSN)) {
    throw new Error(
      'SENTRY_DSN must be a DSN like https://key@o123.ingest.sentry.io/456, as the tracker gives it.',
    );
  }
  return {
    dsn: values.SENTRY_DSN,
    environment: values.SENTRY_ENVIRONMENT ?? (production ? 'production' : 'development'),
    release: values.RELEASE ?? null,
  };
}

/**
 * Accounts are on when there's a database. In development there always is,
 * in memory, unless DATABASE_URL is `off`. In production, sign-in codes must
 * be emailed, so SMTP_URL and MAIL_FROM are required too.
 */
function accountsConfig(values: Values, production: boolean): AccountsConfig | null {
  const databaseUrl = values.DATABASE_URL ?? (production ? undefined : MEMORY_DB);
  if (!databaseUrl || databaseUrl === 'off') {
    googleConfig(values, production, false);
    return null;
  }
  if (databaseUrl !== MEMORY_DB && !/^postgres(ql)?:\/\/\S+$/.test(databaseUrl)) {
    throw new Error('DATABASE_URL must be a postgres:// address.');
  }
  if (production && databaseUrl === MEMORY_DB) {
    throw new Error('DATABASE_URL must be a real database in production, not memory:.');
  }
  const smtp =
    values.SMTP_URL && values.MAIL_FROM ? { url: values.SMTP_URL, from: values.MAIL_FROM } : null;
  if (production && !smtp) {
    throw new Error('Set SMTP_URL and MAIL_FROM, so sign-in codes can be emailed.');
  }
  return {
    databaseUrl,
    smtp,
    mailDir: production ? null : (values.MAIL_DIR ?? null),
    secureCookies: production,
    retentionDays: values.ACCOUNT_RETENTION_DAYS ?? DEFAULT_RETENTION_DAYS,
    google: googleConfig(values, production, true),
  };
}

/**
 * Reads the server's settings from environment variables, failing fast on
 * anything malformed. In production ALLOWED_ORIGINS is required: without it
 * any website could open games on this server.
 */
export function configFromEnv(env: Readonly<Record<string, string | undefined>>): ServerConfig {
  const parsed = Env.safeParse(env);
  if (!parsed.success) {
    const problems = parsed.error.issues.map(
      (issue) => `${issue.path.join('.')}: ${issue.message}`,
    );
    throw new Error(`Bad server settings. ${problems.join('; ')}`);
  }
  const values = parsed.data;
  const production = values.NODE_ENV === 'production';
  const origins = (values.ALLOWED_ORIGINS ?? '')
    .split(',')
    .map((origin) => origin.trim())
    .filter(Boolean);
  const bad = origins.filter((origin) => !isOrigin(origin));
  if (bad.length > 0) {
    throw new Error(
      `ALLOWED_ORIGINS must be origins like https://carrom.example.com, not: ${bad.join(', ')}`,
    );
  }
  if (production && origins.length === 0) {
    throw new Error('Set ALLOWED_ORIGINS to the address of the site the game is served from.');
  }
  return {
    port: values.PORT ?? 8787,
    host: values.HOST ?? '0.0.0.0',
    allowedOrigins: origins.length > 0 ? origins : DEV_ORIGINS,
    trustProxy: values.TRUST_PROXY === 'true' || values.TRUST_PROXY === '1',
    maxRooms: values.MAX_ROOMS ?? 5000,
    maxConnectionsPerIp: values.MAX_CONNECTIONS_PER_IP ?? 20,
    logLevel: values.LOG_LEVEL ?? (production ? 'info' : 'debug'),
    timing: DEFAULT_TIMING,
    accounts: accountsConfig(values, production),
    errorTracking: errorTrackingConfig(values, production),
  };
}
