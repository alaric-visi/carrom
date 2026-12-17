import { describe, expect, it } from 'vitest';
import {
  ATTEMPT_MINUTES,
  authorizeUrl,
  challengeOf,
  decodeAttempt,
  encodeAttempt,
  identify,
  newAttempt,
  type GoogleConfig,
} from './google';

const CONFIG: GoogleConfig = {
  clientId: 'client-123.apps.googleusercontent.com',
  clientSecret: 'secret',
  redirectUri: 'https://play.example.com/api/google/callback',
  authUrl: 'https://accounts.google.com/o/oauth2/v2/auth',
  tokenUrl: 'https://oauth2.googleapis.com/token',
};
const NOW = Date.UTC(2026, 11, 17, 12);
const BACK = 'https://carrom.example.com/';

const base64url = (value: unknown) => Buffer.from(JSON.stringify(value)).toString('base64url');
const jwt = (claims: Record<string, unknown>) =>
  `${base64url({ alg: 'RS256' })}.${base64url(claims)}.signature`;

const attempt = newAttempt(BACK, NOW);
const CLAIMS = {
  iss: 'https://accounts.google.com',
  aud: CONFIG.clientId,
  exp: NOW / 1000 + 3600,
  nonce: attempt.nonce,
  sub: '1234567890',
  email: 'Anna@Gmail.com',
  email_verified: true,
};

/** A token endpoint that answers with `claims` in its ID token, and records what it was sent. */
function google(claims: Record<string, unknown> = CLAIMS, status = 200) {
  const sent: { url: string; body: URLSearchParams }[] = [];
  const fetcher = ((url: string, init: RequestInit) => {
    sent.push({ url, body: new URLSearchParams(init.body as string) });
    return Promise.resolve(
      new Response(JSON.stringify({ id_token: jwt(claims), access_token: 'x' }), { status }),
    );
  }) as typeof fetch;
  return { fetcher, sent };
}

describe('sending the player to Google', () => {
  it('asks for their address only, with PKCE, a state and a nonce', () => {
    const url = new URL(authorizeUrl(CONFIG, attempt));
    expect(url.origin + url.pathname).toBe(CONFIG.authUrl);
    expect(Object.fromEntries(url.searchParams)).toEqual({
      client_id: CONFIG.clientId,
      redirect_uri: CONFIG.redirectUri,
      response_type: 'code',
      scope: 'openid email',
      state: attempt.state,
      nonce: attempt.nonce,
      code_challenge: challengeOf(attempt.verifier),
      code_challenge_method: 'S256',
      prompt: 'select_account',
    });
    // The verifier itself stays with the server until the code comes back.
    expect(url.href).not.toContain(attempt.verifier);
  });

  it('makes each attempt with fresh random values', () => {
    const other = newAttempt(BACK, NOW);
    expect(other.state).not.toBe(attempt.state);
    expect(other.verifier).not.toBe(attempt.verifier);
    expect(attempt.verifier).toMatch(/^[A-Za-z0-9_-]{43}$/);
  });
});

describe('the attempt kept in a cookie', () => {
  it('reads back as it was written, for ten minutes', () => {
    const cookie = encodeAttempt(attempt);
    expect(decodeAttempt(cookie, NOW + 60_000)).toEqual(attempt);
    expect(decodeAttempt(cookie, NOW + ATTEMPT_MINUTES * 60_000)).toBeNull();
    expect(decodeAttempt(cookie, NOW - 1)).toBeNull();
  });

  it.each([
    ['nothing', null],
    ['not base64 JSON', '%%%'],
    ['the wrong shape', base64url({ state: 'x' })],
    ['extra fields', base64url({ ...attempt, admin: true })],
    ['far too much', 'a'.repeat(3000)],
  ])('is ignored when it is %s', (_, value) => {
    expect(decodeAttempt(value, NOW)).toBeNull();
  });
});

describe('learning who signed in', () => {
  it('swaps the code, with the PKCE verifier, for the player’s verified address', async () => {
    const { fetcher, sent } = google();
    expect(await identify(CONFIG, 'the-code', attempt, fetcher, NOW)).toEqual({
      sub: '1234567890',
      email: 'anna@gmail.com',
      authoritative: true,
    });
    expect(sent[0]?.url).toBe(CONFIG.tokenUrl);
    expect(Object.fromEntries(sent[0]?.body ?? [])).toEqual({
      code: 'the-code',
      client_id: CONFIG.clientId,
      client_secret: CONFIG.clientSecret,
      redirect_uri: CONFIG.redirectUri,
      grant_type: 'authorization_code',
      code_verifier: attempt.verifier,
    });
  });

  it.each([
    ['a Gmail address', { email: 'anna@gmail.com' }, true],
    ['a Google Workspace address', { email: 'anna@school.example', hd: 'school.example' }, true],
    ['any other address', { email: 'anna@example.com' }, false],
  ])('trusts %s to be the player’s: %s', async (_, claims, authoritative) => {
    const result = await identify(
      CONFIG,
      'code',
      attempt,
      google({ ...CLAIMS, ...claims }).fetcher,
      NOW,
    );
    expect(result).toMatchObject({ authoritative });
  });

  it.each([
    ['another issuer', { iss: 'https://evil.example' }],
    ['another app', { aud: 'someone-else' }],
    ['an expired token', { exp: NOW / 1000 - 1 }],
    ['another attempt', { nonce: 'not-this-one' }],
    ['no subject', { sub: '' }],
  ])('refuses a token for %s', async (_, claims) => {
    expect(
      await identify(CONFIG, 'code', attempt, google({ ...CLAIMS, ...claims }).fetcher, NOW),
    ).toBe('google');
  });

  it('accepts an audience list that includes this app', async () => {
    const claims = { ...CLAIMS, aud: ['other', CONFIG.clientId] };
    expect(await identify(CONFIG, 'code', attempt, google(claims).fetcher, NOW)).toMatchObject({
      sub: '1234567890',
    });
  });

  it('refuses an address Google has not verified, or none', async () => {
    for (const claims of [
      { email_verified: false },
      { email_verified: undefined },
      { email: undefined },
    ]) {
      expect(
        await identify(CONFIG, 'code', attempt, google({ ...CLAIMS, ...claims }).fetcher, NOW),
      ).toBe('google-email');
    }
  });

  it('fails when Google refuses the code, or answers nonsense', async () => {
    expect(await identify(CONFIG, 'code', attempt, google(CLAIMS, 400).fetcher, NOW)).toBe(
      'google',
    );
    const nonsense = (() => Promise.resolve(new Response('<html>'))) as typeof fetch;
    expect(await identify(CONFIG, 'code', attempt, nonsense, NOW)).toBe('google');
    const badToken = (() =>
      Promise.resolve(new Response(JSON.stringify({ id_token: 'not.a-jwt' })))) as typeof fetch;
    expect(await identify(CONFIG, 'code', attempt, badToken, NOW)).toBe('google');
    const noPayload = (() =>
      Promise.resolve(new Response(JSON.stringify({ id_token: 'one-part' })))) as typeof fetch;
    expect(await identify(CONFIG, 'code', attempt, noPayload, NOW)).toBe('google');
  });
});
