# Hosting

The game is a static site: one HTML page plus hashed JavaScript, CSS and font
files. It needs no server code, database or environment variables, so any
static host can serve it.

Online play is optional and needs a small game server of its own, hosted
anywhere that runs a container; the site then needs one build setting,
`VITE_ONLINE_URL`. Accounts need that server to have a PostgreSQL database
and an email service, and the site and server to share a domain (such as
`carrom.example.com` and `play.carrom.example.com`), so a site on a
`*.netlify.app` address needs a custom domain for players to stay signed in.
See [online.md](online.md). Everything below is about the static site.

| Setting          | Value                         |
| ---------------- | ----------------------------- |
| Node version     | 22 (from `.nvmrc`)            |
| Install command  | `npm ci`                      |
| Build command    | `npm run build`               |
| Output folder    | `dist`                        |
| Single-page app? | No: there is only `/`, so no rewrite rules are needed |

The build uses relative URLs (`base: './'`), so it also works from a
sub-folder such as `example.com/games/carrom/`.

## Security headers

All security settings live in [`config/securityHeaders.ts`](../config/securityHeaders.ts).
Change them there and nowhere else. Each build turns them into:

1. **A Content-Security-Policy `<meta>` tag in `dist/index.html`.** This works on
   every host, even ones that can't set headers.
2. **`dist/_headers`**, a plain-text list of every header. Netlify and
   Cloudflare Pages read it automatically. For other hosts, copy the values
   from it (see below).
3. **The headers on `npm run preview`**, so the end-to-end tests check the real
   policy.

The policy only allows files from the site's own origin, plus, in a build
with online play, connections to the game server (its WebSocket origin, and
the same host over HTTPS for accounts, both taken from `VITE_ONLINE_URL`). It allows no inline
scripts or styles, no `eval`, no third-party requests and no framing by other
sites. Google sign-in and error tracking need no change to it: the game
server talks to Google and to the error tracker, and the page only talks to
the game server. If a later change needs something from elsewhere (an
analytics script, say), add that origin to the right directive in
`config/securityHeaders.ts`.
`npm run test:e2e` fails if the page breaks the policy.

The dev server (`npm run dev`) sends no security headers, because hot
reloading needs inline scripts.

### Netlify

Nothing to set up. `netlify.toml` gives the build command, output folder and
Node version, and Netlify applies `dist/_headers` itself.

### Cloudflare Pages

Set the build command to `npm run build` and the output folder to `dist`.
Pages applies `dist/_headers` itself.

### Vercel

Vercel ignores `_headers`. Add a `vercel.json` with a `headers` entry for the
source `/(.*)` listing each header from `dist/_headers`, and one for
`/assets/(.*)` with the `Cache-Control` value.

### nginx, Apache, Caddy, S3 with CloudFront, Azure Static Web Apps, Firebase

Serve `dist` as the site root and add each header from `dist/_headers` in the
host's own configuration. Give `/assets/*` the long-lived `Cache-Control`
header; those file names change whenever their content does.

### GitHub Pages and other hosts that can't set headers

The `<meta>` policy still protects the page. You lose `frame-ancestors`
(blocking other sites from framing the game) and the other headers. That's
acceptable for a game with no logins or personal data, but prefer a host that
can set headers.

## HTTPS and HSTS

Serve the site over HTTPS only. `Strict-Transport-Security` is set to one
year. Add `includeSubDomains; preload` only once every subdomain of your domain
serves HTTPS.

## Checking a deploy

After deploying, check the live headers with your browser's developer tools
(Network tab, select the page request), or with a header-checking site such as
securityheaders.com.
