import { apiOrigin, onlineUrl } from '../src/online/url.ts';

/**
 * Security headers for the production site: the one place to change them.
 *
 * Used three ways, so every host and every test sees the same policy:
 *  - a Content-Security-Policy <meta> tag in the built index.html, which works
 *    on any static host, even one that can't set headers;
 *  - dist/_headers, read by Netlify and Cloudflare Pages (see docs/hosting.md
 *    for other hosts);
 *  - the `vite preview` server, so the end-to-end tests run under them.
 */

/** Directives the browser ignores when the policy is delivered in a <meta> tag. */
const HEADER_ONLY_DIRECTIVES = new Set(['frame-ancestors']);

type Directives = Readonly<Record<string, readonly string[]>>;

/**
 * Everything the game loads is served from its own origin. There are no inline
 * scripts or styles, no third-party requests and no eval. The one exception
 * is online play, which connects to its game server: see `securityPolicy`.
 */
export const CSP_DIRECTIVES: Directives = {
  'default-src': ["'self'"],
  'script-src': ["'self'"],
  'style-src': ["'self'"],
  'img-src': ["'self'"],
  'font-src': ["'self'"],
  'connect-src': ["'self'"],
  'media-src': ["'self'"],
  'object-src': ["'none'"],
  'base-uri': ["'none'"],
  'form-action': ["'none'"],
  'frame-ancestors': ["'none'"],
};

const formatCsp = (directives: Directives, include: (directive: string) => boolean) =>
  Object.entries(directives)
    .filter(([directive]) => include(directive))
    .map(([directive, sources]) => `${directive} ${sources.join(' ')}`)
    .join('; ');

/** The policy for the Content-Security-Policy response header. */
export const CSP_HEADER = formatCsp(CSP_DIRECTIVES, () => true);

/** The same policy for a <meta> tag, minus the directives a meta tag can't carry. */
export const CSP_META = formatCsp(
  CSP_DIRECTIVES,
  (directive) => !HEADER_ONLY_DIRECTIVES.has(directive),
);

const OTHER_HEADERS: Readonly<Record<string, string>> = {
  'X-Content-Type-Options': 'nosniff',
  // For old browsers that don't support frame-ancestors.
  'X-Frame-Options': 'DENY',
  'Referrer-Policy': 'strict-origin-when-cross-origin',
  'Permissions-Policy':
    'accelerometer=(), camera=(), geolocation=(), gyroscope=(), magnetometer=(), microphone=(), payment=(), usb=(), fullscreen=(self)',
  'Cross-Origin-Opener-Policy': 'same-origin',
  'Cross-Origin-Resource-Policy': 'same-origin',
  // One year. Add `includeSubDomains; preload` only once every subdomain serves HTTPS.
  'Strict-Transport-Security': 'max-age=31536000',
};

export const SECURITY_HEADERS: Readonly<Record<string, string>> = {
  'Content-Security-Policy': CSP_HEADER,
  ...OTHER_HEADERS,
};

/**
 * The online game server's origins, from the build's VITE_ONLINE_URL, for
 * the policy to allow: its WebSocket (wss://) and its HTTP API (https://).
 * Null when the build has no online play. Throws, failing the build, for an
 * address the game would refuse to use.
 */
export function onlineOrigin(value: string | undefined): string | null {
  if (value === undefined || value === '') return null;
  const url = onlineUrl(value);
  if (!url) {
    throw new Error(
      `VITE_ONLINE_URL must be a wss:// address, or ws:// to localhost for development. Got "${value}".`,
    );
  }
  return `${url.origin} ${apiOrigin(url)}`;
}

export interface SecurityPolicy {
  readonly directives: Directives;
  /** The Content-Security-Policy header. */
  readonly header: string;
  /** The same policy for the page's <meta> tag. */
  readonly meta: string;
  /** Every security header, the policy included. */
  readonly headers: Readonly<Record<string, string>>;
}

/**
 * The headers for a build. With online play, the page may also connect to
 * the game server's origins (see `onlineOrigin`), and to nowhere else.
 */
export function securityPolicy(online: string | null = null): SecurityPolicy {
  if (!online) {
    return {
      directives: CSP_DIRECTIVES,
      header: CSP_HEADER,
      meta: CSP_META,
      headers: SECURITY_HEADERS,
    };
  }
  const directives: Directives = {
    ...CSP_DIRECTIVES,
    'connect-src': [...(CSP_DIRECTIVES['connect-src'] ?? []), ...online.split(' ')],
  };
  const header = formatCsp(directives, () => true);
  return {
    directives,
    header,
    meta: formatCsp(directives, (directive) => !HEADER_ONLY_DIRECTIVES.has(directive)),
    headers: { 'Content-Security-Policy': header, ...OTHER_HEADERS },
  };
}

/** Vite puts content-hashed files in /assets, so they can be cached forever. */
export const IMMUTABLE_CACHE = 'public, max-age=31536000, immutable';

/** The `_headers` file format shared by Netlify and Cloudflare Pages. */
export function headersFile(headers: Readonly<Record<string, string>> = SECURITY_HEADERS): string {
  const block = (path: string, headers: Readonly<Record<string, string>>) => [
    path,
    ...Object.entries(headers).map(([name, value]) => `  ${name}: ${value}`),
  ];
  return [
    '# Generated at build time from config/securityHeaders.ts. Edit that file, not this one.',
    ...block('/*', headers),
    '',
    ...block('/assets/*', { 'Cache-Control': IMMUTABLE_CACHE }),
    '',
  ].join('\n');
}
