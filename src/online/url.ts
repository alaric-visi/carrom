const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]']);

/**
 * The online server's WebSocket address, checked: `wss://` anywhere, or
 * `ws://` to this computer for development. Null for anything else, so the
 * game never talks to a server over an unencrypted connection.
 */
export function onlineUrl(value: unknown): URL | null {
  if (typeof value !== 'string' || value === '') return null;
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    return null;
  }
  if (url.username || url.password || url.hash) return null;
  if (url.protocol === 'wss:') return url;
  if (url.protocol === 'ws:' && LOCAL_HOSTS.has(url.hostname)) return url;
  return null;
}

/**
 * The same server's address for ordinary requests (signing in, the
 * leaderboard): https:// for wss://, and http:// for ws:// to localhost.
 */
export const apiOrigin = (url: URL): string =>
  `${url.protocol === 'wss:' ? 'https:' : 'http:'}//${url.host}`;
