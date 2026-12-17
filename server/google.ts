import { createHash, randomBytes } from 'node:crypto';
import * as z from 'zod/mini';
import { normaliseEmail, type GoogleIdentity } from './accounts';

/**
 * Signing in with Google, done by this server rather than the page: the page
 * just goes to /api/google, which sends the player to Google, and Google sends
 * them back to /api/google/callback with a one-time code. The server swaps the
 * code for the player's identity, straight with Google, signs them in, and
 * sends them back to the game. So the page loads nothing from Google, and its
 * security policy doesn't change.
 *
 * This is OpenID Connect's authorization code flow, with PKCE, a `state`
 * that ties Google's answer to the browser that asked, and a `nonce` that
 * ties the identity to this attempt. Only the `openid email` scopes are asked
 * for: Google tells us the player's address and nothing else about them.
 */

export const GOOGLE_AUTH_URL = 'https://accounts.google.com/o/oauth2/v2/auth';
export const GOOGLE_TOKEN_URL = 'https://oauth2.googleapis.com/token';
const ISSUERS = new Set(['https://accounts.google.com', 'accounts.google.com']);

/** How long a player has at Google before the attempt runs out. */
export const ATTEMPT_MINUTES = 10;

export interface GoogleConfig {
  /** From the Google Cloud console's OAuth client. */
  readonly clientId: string;
  readonly clientSecret: string;
  /** This server's own callback, as registered with Google: https://play.example.com/api/google/callback. */
  readonly redirectUri: string;
  /** Google's, except in the end-to-end tests, which stand in a fake Google. */
  readonly authUrl: string;
  readonly tokenUrl: string;
}

/**
 * One sign-in attempt, kept in an HttpOnly cookie while the player is at
 * Google. `back` is the page to return to, checked against the allowed sites.
 */
export interface GoogleAttempt {
  readonly state: string;
  readonly verifier: string;
  readonly nonce: string;
  readonly back: string;
  readonly started: number;
}

const random = (bytes: number) => randomBytes(bytes).toString('base64url');
const Random = z.string().check(z.regex(/^[A-Za-z0-9_-]{22,64}$/));

const Attempt = z.strictObject({
  state: Random,
  verifier: Random,
  nonce: Random,
  back: z.string().check(z.maxLength(500)),
  started: z.number(),
});

export const newAttempt = (back: string, now: number): GoogleAttempt => ({
  state: random(32),
  verifier: random(32),
  nonce: random(16),
  back,
  started: now,
});

export const encodeAttempt = (attempt: GoogleAttempt): string =>
  Buffer.from(JSON.stringify(attempt)).toString('base64url');

/** The attempt in the cookie, if it's well formed and hasn't run out. */
export function decodeAttempt(value: string | null, now: number): GoogleAttempt | null {
  if (!value || value.length > 2000) return null;
  try {
    const parsed = Attempt.safeParse(JSON.parse(Buffer.from(value, 'base64url').toString('utf8')));
    if (!parsed.success) return null;
    const age = now - parsed.data.started;
    return age >= 0 && age < ATTEMPT_MINUTES * 60_000 ? parsed.data : null;
  } catch {
    return null;
  }
}

/** PKCE: Google is given a hash of the verifier now, and the verifier itself with the code. */
export const challengeOf = (verifier: string): string =>
  createHash('sha256').update(verifier).digest('base64url');

/** Where to send the player: Google's account chooser, for this attempt. */
export function authorizeUrl(config: GoogleConfig, attempt: GoogleAttempt): string {
  const url = new URL(config.authUrl);
  url.search = new URLSearchParams({
    client_id: config.clientId,
    redirect_uri: config.redirectUri,
    response_type: 'code',
    scope: 'openid email',
    state: attempt.state,
    nonce: attempt.nonce,
    code_challenge: challengeOf(attempt.verifier),
    code_challenge_method: 'S256',
    prompt: 'select_account',
  }).toString();
  return url.href;
}

/** Why a sign-in with Google didn't work, as the page is told. */
export type GoogleFailure = 'google' | 'google-email';

const TokenResponse = z.object({ id_token: z.string().check(z.maxLength(8000)) });
const Claims = z.object({
  iss: z.string(),
  aud: z.union([z.string(), z.array(z.string())]),
  exp: z.number(),
  nonce: z.optional(z.string()),
  sub: z.string().check(z.minLength(1), z.maxLength(255)),
  email: z.optional(z.string().check(z.maxLength(254))),
  email_verified: z.optional(z.union([z.boolean(), z.string()])),
  hd: z.optional(z.string()),
});

/**
 * Swaps Google's one-time code for the player's identity. The ID token comes
 * straight from Google's token endpoint over TLS, which is what OpenID
 * Connect asks for before its signature can be skipped (Core 1.0, 3.1.3.7);
 * its claims are still checked: who issued it, for whom, until when, and for
 * which attempt. Throws if Google can't be reached.
 */
export async function identify(
  config: GoogleConfig,
  code: string,
  attempt: GoogleAttempt,
  fetcher: typeof fetch,
  now: number,
): Promise<GoogleIdentity | GoogleFailure> {
  const response = await fetcher(config.tokenUrl, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      code,
      client_id: config.clientId,
      client_secret: config.clientSecret,
      redirect_uri: config.redirectUri,
      grant_type: 'authorization_code',
      code_verifier: attempt.verifier,
    }).toString(),
    signal: AbortSignal.timeout(10_000),
  });
  if (!response.ok) return 'google';
  const token = TokenResponse.safeParse(await response.json().catch(() => null));
  if (!token.success) return 'google';
  const claims = Claims.safeParse(payloadOf(token.data.id_token));
  if (!claims.success) return 'google';
  const { iss, aud, exp, nonce, sub, email, email_verified: verified, hd } = claims.data;
  const audiences = Array.isArray(aud) ? aud : [aud];
  if (
    !ISSUERS.has(iss) ||
    !audiences.includes(config.clientId) ||
    exp * 1000 <= now ||
    nonce !== attempt.nonce
  ) {
    return 'google';
  }
  if (!email || (verified !== true && verified !== 'true')) return 'google-email';
  const address = normaliseEmail(email);
  return {
    sub,
    email: address,
    authoritative: address.endsWith('@gmail.com') || hd !== undefined,
  };
}

/** A JWT's claims, unverified: the middle part. */
function payloadOf(jwt: string): unknown {
  const [, payload] = jwt.split('.');
  if (!payload) return null;
  try {
    return JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
  } catch {
    return null;
  }
}
