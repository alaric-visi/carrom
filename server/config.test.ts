import { describe, expect, it } from 'vitest';
import { DEFAULT_TIMING, configFromEnv } from './config';

describe('configFromEnv', () => {
  it('runs locally with no settings at all', () => {
    const config = configFromEnv({});
    expect(config).toMatchObject({
      port: 8787,
      host: '0.0.0.0',
      trustProxy: false,
      maxRooms: 5000,
      maxConnectionsPerIp: 20,
      logLevel: 'debug',
      timing: DEFAULT_TIMING,
    });
    expect(config.allowedOrigins).toContain('http://localhost:5173');
  });

  it('reads every setting', () => {
    expect(
      configFromEnv({
        NODE_ENV: 'production',
        PORT: '9000',
        HOST: '127.0.0.1',
        ALLOWED_ORIGINS: 'https://carrom.example.com, https://www.carrom.example.com',
        TRUST_PROXY: '1',
        MAX_ROOMS: '100',
        MAX_CONNECTIONS_PER_IP: '4',
        LOG_LEVEL: 'warn',
      }),
    ).toMatchObject({
      port: 9000,
      host: '127.0.0.1',
      allowedOrigins: ['https://carrom.example.com', 'https://www.carrom.example.com'],
      trustProxy: true,
      maxRooms: 100,
      maxConnectionsPerIp: 4,
      logLevel: 'warn',
    });
  });

  it('logs less in production', () => {
    expect(
      configFromEnv({ NODE_ENV: 'production', ALLOWED_ORIGINS: 'https://carrom.example.com' })
        .logLevel,
    ).toBe('info');
  });

  it('will not run in production open to every website', () => {
    expect(() => configFromEnv({ NODE_ENV: 'production' })).toThrow(/ALLOWED_ORIGINS/);
  });

  it.each([
    'carrom.example.com',
    'https://carrom.example.com/',
    'https://carrom.example.com/game',
    '*',
  ])('refuses %s as an origin', (origin) => {
    expect(() => configFromEnv({ ALLOWED_ORIGINS: origin })).toThrow(/ALLOWED_ORIGINS/);
  });

  it.each([
    ['PORT', '0'],
    ['PORT', '70000'],
    ['PORT', 'eighty'],
    ['MAX_ROOMS', '1.5'],
    ['TRUST_PROXY', 'yes'],
    ['LOG_LEVEL', 'verbose'],
    ['HOST', ''],
  ])('stops on a bad %s', (name, value) => {
    expect(() => configFromEnv({ [name]: value })).toThrow(new RegExp(name));
  });

  describe('accounts', () => {
    const PRODUCTION = { NODE_ENV: 'production', ALLOWED_ORIGINS: 'https://carrom.example.com' };
    const SMTP = {
      SMTP_URL: 'smtps://user:secret@smtp.example.com:465',
      MAIL_FROM: 'play@example.com',
    };

    it('keeps accounts in memory locally, with codes in the log', () => {
      expect(configFromEnv({}).accounts).toEqual({
        databaseUrl: 'memory:',
        smtp: null,
        mailDir: null,
        secureCookies: false,
        retentionDays: 730,
        google: null,
      });
      expect(configFromEnv({ MAIL_DIR: 'e2e/.mail' }).accounts?.mailDir).toBe('e2e/.mail');
      expect(configFromEnv({ DATABASE_URL: 'off' }).accounts).toBeNull();
    });

    it('has none in production without a database', () => {
      expect(configFromEnv(PRODUCTION).accounts).toBeNull();
    });

    it('in production, emails codes and keeps cookies to HTTPS', () => {
      const config = configFromEnv({
        ...PRODUCTION,
        ...SMTP,
        DATABASE_URL: 'postgres://carrom:secret@db.example.com:5432/carrom?sslmode=require',
        MAIL_DIR: '/tmp/mail',
      });
      expect(config.accounts).toEqual({
        databaseUrl: 'postgres://carrom:secret@db.example.com:5432/carrom?sslmode=require',
        smtp: { url: SMTP.SMTP_URL, from: SMTP.MAIL_FROM },
        mailDir: null,
        secureCookies: true,
        retentionDays: 730,
        google: null,
      });
    });

    it.each([
      [{ DATABASE_URL: 'postgres://db.example.com/carrom' }, /SMTP_URL/],
      [{ ...SMTP, DATABASE_URL: 'memory:' }, /real database/],
    ])('refuses to run in production with %o', (settings, problem) => {
      expect(() => configFromEnv({ ...PRODUCTION, ...settings })).toThrow(problem);
    });

    it.each([
      [{ DATABASE_URL: 'mysql://db.example.com/carrom' }, /postgres/],
      [{ SMTP_URL: 'http://smtp.example.com' }, /SMTP_URL/],
    ])('refuses %o', (settings, problem) => {
      expect(() => configFromEnv(settings)).toThrow(problem);
    });

    it('keeps unused accounts as long as asked, within reason', () => {
      expect(configFromEnv({ ACCOUNT_RETENTION_DAYS: '365' }).accounts?.retentionDays).toBe(365);
      expect(() => configFromEnv({ ACCOUNT_RETENTION_DAYS: '30' })).toThrow(/ACCOUNT_RETENTION/);
      expect(() => configFromEnv({ ACCOUNT_RETENTION_DAYS: '5000' })).toThrow(/ACCOUNT_RETENTION/);
    });
  });

  describe('Google sign-in', () => {
    const GOOGLE = {
      GOOGLE_CLIENT_ID: 'client-123.apps.googleusercontent.com',
      GOOGLE_CLIENT_SECRET: 'secret',
      PUBLIC_URL: 'https://play.carrom.example.com',
    };
    const PRODUCTION = {
      NODE_ENV: 'production',
      ALLOWED_ORIGINS: 'https://carrom.example.com',
      DATABASE_URL: 'postgres://db.example.com/carrom',
      SMTP_URL: 'smtps://user:secret@smtp.example.com:465',
      MAIL_FROM: 'play@example.com',
    };

    it('is off unless set up', () => {
      expect(configFromEnv({}).accounts?.google).toBeNull();
    });

    it('sends players back to this server, at Google’s own addresses', () => {
      expect(configFromEnv({ ...PRODUCTION, ...GOOGLE }).accounts?.google).toEqual({
        clientId: GOOGLE.GOOGLE_CLIENT_ID,
        clientSecret: 'secret',
        redirectUri: 'https://play.carrom.example.com/api/google/callback',
        authUrl: 'https://accounts.google.com/o/oauth2/v2/auth',
        tokenUrl: 'https://oauth2.googleapis.com/token',
      });
    });

    it('can talk to a stand-in Google locally, for tests', () => {
      const google = configFromEnv({
        ...GOOGLE,
        PUBLIC_URL: 'http://localhost:4318',
        GOOGLE_AUTH_URL: 'http://localhost:4319/auth',
        GOOGLE_TOKEN_URL: 'http://localhost:4319/token',
      }).accounts?.google;
      expect(google).toMatchObject({
        redirectUri: 'http://localhost:4318/api/google/callback',
        authUrl: 'http://localhost:4319/auth',
        tokenUrl: 'http://localhost:4319/token',
      });
    });

    it.each([
      [{ GOOGLE_CLIENT_ID: 'only-the-id' }, /both/],
      [{ GOOGLE_CLIENT_SECRET: 'only-the-secret' }, /both/],
      [{ ...GOOGLE, DATABASE_URL: 'off' }, /DATABASE_URL/],
      [{ ...GOOGLE, PUBLIC_URL: undefined }, /PUBLIC_URL/],
      [{ ...GOOGLE, PUBLIC_URL: 'https://play.example.com/api' }, /PUBLIC_URL/],
      [{ ...GOOGLE, PUBLIC_URL: 'http://play.example.com' }, /PUBLIC_URL/],
    ])('refuses %o', (settings, problem) => {
      expect(() => configFromEnv(settings)).toThrow(problem);
    });

    it('needs https, and Google itself, in production', () => {
      expect(() =>
        configFromEnv({ ...PRODUCTION, ...GOOGLE, PUBLIC_URL: 'http://localhost:4318' }),
      ).toThrow(/PUBLIC_URL/);
      expect(() =>
        configFromEnv({ ...PRODUCTION, ...GOOGLE, GOOGLE_TOKEN_URL: 'https://evil.example/token' }),
      ).toThrow(/only for tests/);
    });
  });

  describe('error tracking', () => {
    const DSN = 'https://public123@o42.ingest.sentry.io/4567';

    it('logs only, unless given a DSN', () => {
      expect(configFromEnv({}).errorTracking).toBeNull();
    });

    it('names the environment and release', () => {
      expect(configFromEnv({ SENTRY_DSN: DSN }).errorTracking).toEqual({
        dsn: DSN,
        environment: 'development',
        release: null,
      });
      expect(
        configFromEnv({
          NODE_ENV: 'production',
          ALLOWED_ORIGINS: 'https://carrom.example.com',
          SENTRY_DSN: DSN,
          RELEASE: 'abc123',
        }).errorTracking,
      ).toEqual({ dsn: DSN, environment: 'production', release: 'abc123' });
      expect(
        configFromEnv({ SENTRY_DSN: DSN, SENTRY_ENVIRONMENT: 'staging' }).errorTracking
          ?.environment,
      ).toBe('staging');
    });

    it.each([
      [{ SENTRY_DSN: 'https://o42.ingest.sentry.io/4567' }, /SENTRY_DSN/],
      [{ SENTRY_DSN: DSN, SENTRY_ENVIRONMENT: 'has spaces' }, /SENTRY_ENVIRONMENT/],
      [{ SENTRY_DSN: DSN, RELEASE: '$(rm -rf)' }, /RELEASE/],
    ])('refuses %o', (settings, problem) => {
      expect(() => configFromEnv(settings)).toThrow(problem);
    });
  });
});
