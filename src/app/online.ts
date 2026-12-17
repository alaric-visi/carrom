import { audio } from '../audio/audioEngine';
import type { AccountReturn } from '../online/account';
import type * as Session from '../online/session';
import type { OnlineRequest, SavedSeat } from '../online/session';
import { onlineUrl } from '../online/url';
import { OFFLINE, onlineStore } from '../state/online';

export type { AccountReturn };

/**
 * The online server's address, set when the site is built (VITE_ONLINE_URL;
 * see docs/online.md). Without one, online play doesn't appear at all and the
 * game never connects to anything.
 */
export const ONLINE_URL: string | null = onlineUrl(import.meta.env.VITE_ONLINE_URL)?.href ?? null;

const SAVED_KEY = 'carrom-online';
const CODE = /^[A-Za-z0-9_-]{22}$/;
const TOKEN = /^[A-Za-z0-9_-]{43}$/;

/**
 * An invite link: this page with the room after `#join=`. After the `#`, so
 * the code never reaches the web server hosting the page, or its logs.
 */
export const inviteLink = (room: string): string =>
  `${location.origin}${location.pathname}#join=${room}`;

/** The room in an invite link this page was opened from, taken off the address so a reload doesn't reuse it. */
export function takeInvite(): string | null {
  const match = /^#join=(.+)$/.exec(location.hash);
  const code = match?.[1];
  if (!code) return null;
  history.replaceState(null, '', `${location.pathname}${location.search}`);
  return CODE.test(code) ? code : null;
}

const RETURN_ERRORS = new Set([
  'cancelled',
  'google',
  'google-email',
  'email-account',
  'rate-limited',
]);

/**
 * How signing in with Google went, if this page was opened coming back from
 * it (the server says so after the `#`), taken off the address so a reload
 * doesn't show it again.
 */
export function takeAccountReturn(): AccountReturn | null {
  const match = /^#account(-error)?=(.+)$/.exec(location.hash);
  if (!match) return null;
  history.replaceState(null, '', `${location.pathname}${location.search}`);
  const [, failed, value = ''] = match;
  if (!failed) return value === 'google' ? { kind: 'signed-in' } : null;
  return { kind: 'failed', error: RETURN_ERRORS.has(value) ? value : 'other' };
}

/** The seat this tab had in a game before it reloaded, if any. */
export function savedSeat(): SavedSeat | null {
  try {
    const value: unknown = JSON.parse(sessionStorage.getItem(SAVED_KEY) ?? 'null');
    if (typeof value !== 'object' || value === null) return null;
    const { room, token } = value as Record<string, unknown>;
    return typeof room === 'string' &&
      CODE.test(room) &&
      typeof token === 'string' &&
      TOKEN.test(token)
      ? { room, token }
      : null;
  } catch {
    return null;
  }
}

/** Keeps the seat for this tab only: sessionStorage ends with the tab, unlike localStorage. */
function saveSeat(seat: SavedSeat | null): void {
  try {
    if (seat) sessionStorage.setItem(SAVED_KEY, JSON.stringify(seat));
    else sessionStorage.removeItem(SAVED_KEY);
  } catch {
    // Storage is off: a reload just won't rejoin.
  }
}

let loaded: typeof Session | null = null;

/** Starts online play. The networking code loads only now, so other modes never download it. */
export async function goOnline(request: OnlineRequest): Promise<void> {
  if (!ONLINE_URL) return;
  const url = ONLINE_URL;
  onlineStore.setState({ ...OFFLINE, status: { kind: 'connecting', purpose: request.kind } });
  try {
    loaded ??= await import('../online/session');
  } catch {
    onlineStore.setState({ status: { kind: 'failed', error: 'offline' } });
    return;
  }
  loaded.startOnline(request, {
    url,
    inviteLink,
    onStrike: (power) => {
      audio.strike(power);
    },
    save: saveSeat,
  });
}

/** Ready for the next board, or a rematch. */
export const onlineReady = (): void => {
  loaded?.readyOnline();
};

/** Leaves online play, whatever stage it's at. */
export function leaveOnline(): void {
  loaded?.leaveOnline();
  saveSeat(null);
  onlineStore.setState(OFFLINE);
}
