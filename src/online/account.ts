import * as z from 'zod/mini';
import { createStore } from 'zustand/vanilla';
import { apiOrigin, onlineUrl } from './url';

/**
 * Signing in, the player's account and the leaderboard, from the game
 * server's HTTP API (server/api.ts). The session is a cookie the page never
 * sees: requests carry it with `credentials: 'include'`. Every answer is
 * checked against a schema before it's used, like the game's messages.
 */

const Rating = z.int().check(z.gte(0), z.lte(10_000));
const Count = z.int().check(z.gte(0), z.lte(10_000_000));
const Name = z.string().check(z.minLength(3), z.maxLength(40), z.regex(/^[A-Za-z0-9 ]+$/));

const OwnAccount = z.strictObject({
  name: Name,
  email: z.string().check(z.maxLength(254)),
  rating: Rating,
  games: Count,
  wins: Count,
});
export type OwnAccount = z.infer<typeof OwnAccount>;

const Me = z.strictObject({
  accounts: z.boolean(),
  /** Whether the server can sign players in with Google. */
  google: z.boolean(),
  account: z.nullable(OwnAccount),
});
const Verified = z.strictObject({ account: OwnAccount });
const Renamed = z.strictObject({ name: Name });

const Entry = z.strictObject({
  rank: z.int().check(z.gte(1)),
  name: Name,
  rating: Rating,
  games: Count,
  wins: Count,
});
export type LeaderboardEntry = z.infer<typeof Entry>;

const Leaderboard = z.strictObject({
  top: z.array(Entry).check(z.maxLength(100)),
  me: z.nullable(
    z.strictObject({ rank: z.nullable(z.int().check(z.gte(1))), rating: Rating, games: Count }),
  ),
});
export type Leaderboard = z.infer<typeof Leaderboard>;

const Failure = z.object({ error: z.string().check(z.maxLength(40)) });

/** Why a request failed: the server's own code, or `offline` when it couldn't be reached. */
export class AccountError extends Error {
  constructor(readonly code: string) {
    super(code);
  }
}

const TIMEOUT_MS = 10_000;

export class AccountApi {
  constructor(
    /** The game server's HTTP origin, such as https://play.example.com. */
    private readonly origin: string,
    private readonly fetcher: typeof fetch = (...args) => fetch(...args),
  ) {}

  async me(): Promise<z.infer<typeof Me>> {
    return this.request(Me, 'GET', 'me');
  }

  /** Emails a sign-in code to `email`. */
  async sendCode(email: string): Promise<void> {
    await this.request(z.unknown(), 'POST', 'sign-in', { email });
  }

  async verify(email: string, code: string): Promise<OwnAccount> {
    return (await this.request(Verified, 'POST', 'verify', { email, code })).account;
  }

  async signOut(): Promise<void> {
    await this.request(z.unknown(), 'POST', 'sign-out');
  }

  /** A new made-up name. */
  async rename(): Promise<string> {
    return (await this.request(Renamed, 'POST', 'account/name')).name;
  }

  async deleteAccount(): Promise<void> {
    await this.request(z.unknown(), 'DELETE', 'account');
  }

  async leaderboard(): Promise<Leaderboard> {
    return this.request(Leaderboard, 'GET', 'leaderboard');
  }

  /**
   * Everything kept about the player, as formatted JSON to save. Fetched
   * rather than linked to, so a lost session shows an error here instead of
   * taking the page away from the game.
   */
  async exportData(): Promise<string> {
    return JSON.stringify(await this.request(z.unknown(), 'GET', 'account/data'), null, 2);
  }

  /**
   * Where to go to sign in with Google: the server, which sends the player on
   * to Google, and back to `back` (this page) afterwards.
   */
  googleUrl(back: string): string {
    return `${this.origin}/api/google?back=${encodeURIComponent(back)}`;
  }

  private async request<T>(
    schema: z.ZodMiniType<T>,
    method: 'GET' | 'POST' | 'DELETE',
    path: string,
    body?: unknown,
  ): Promise<T> {
    let response: Response;
    try {
      response = await this.fetcher(`${this.origin}/api/${path}`, {
        method,
        credentials: 'include',
        headers: body === undefined ? {} : { 'Content-Type': 'application/json' },
        body: body === undefined ? undefined : JSON.stringify(body),
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
    } catch {
      throw new AccountError('offline');
    }
    let value: unknown;
    try {
      value = await response.json();
    } catch {
      throw new AccountError(response.ok ? 'server' : 'offline');
    }
    if (!response.ok) {
      const failure = Failure.safeParse(value);
      throw new AccountError(failure.success ? failure.data.error : 'server');
    }
    const parsed = schema.safeParse(value);
    if (!parsed.success) throw new AccountError('server');
    return parsed.data;
  }
}

/** Coming back from signing in with Google: it worked, or why it didn't. */
export type AccountReturn =
  { readonly kind: 'signed-in' } | { readonly kind: 'failed'; readonly error: string };

export type AccountStatus =
  | { readonly kind: 'loading' }
  /** The server has no accounts: everyone plays as a guest. */
  | { readonly kind: 'off' }
  | { readonly kind: 'guest' }
  | { readonly kind: 'signed-in'; readonly account: OwnAccount }
  | { readonly kind: 'failed'; readonly error: string };

/**
 * Who's signed in here, as far as the screens know, and whether Google
 * sign-in is offered. Checked with the server when they open.
 */
export const accountStore = createStore<{
  readonly status: AccountStatus;
  readonly google: boolean;
}>()(() => ({
  status: { kind: 'loading' },
  google: false,
}));

/** Asks the server who's signed in, and keeps the answer for the screens. */
export async function refreshAccount(api: AccountApi): Promise<void> {
  const current = accountStore.getState().status;
  if (current.kind === 'failed') accountStore.setState({ status: { kind: 'loading' } });
  try {
    const { accounts, google, account } = await api.me();
    accountStore.setState({
      google,
      status: !accounts
        ? { kind: 'off' }
        : account
          ? { kind: 'signed-in', account }
          : { kind: 'guest' },
    });
  } catch (error) {
    accountStore.setState({
      status: { kind: 'failed', error: error instanceof AccountError ? error.code : 'server' },
    });
  }
}

let shared: AccountApi | null = null;

/** The API of the server this build plays online with (VITE_ONLINE_URL). Null without one. */
export function accountApi(): AccountApi | null {
  if (shared) return shared;
  const url = onlineUrl(import.meta.env.VITE_ONLINE_URL);
  shared = url ? new AccountApi(apiOrigin(url)) : null;
  return shared;
}
