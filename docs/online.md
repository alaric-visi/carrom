# Online play

Two people play one another on their own devices, by invite link or quick
match. Anyone can play as a guest, with nothing about them stored. Players
who sign in, with a code emailed to them, get a rating and a place on the
leaderboard.

- **Invite a Friend** opens a room and shows a link to send. The game starts
  as soon as the friend opens it. These games are never rated.
- **Find an Opponent** pairs you with the next person who asks for the same
  rules, match length and shot clock. A quick match between two signed-in
  players is rated.

Online play only appears when the site is built with a game server address
(`VITE_ONLINE_URL`, below). Without one, the game never connects to anything.

## How it works

```
 Player A's browser ──wss──┐                 ┌──wss── Player B's browser
   (static site)           ▼                 ▼          (static site)
                    ┌─────────────────────────────┐
                    │  Game server (server/)       │
                    │  Node 22, one process        │
                    │  rooms held in memory        │
                    └─────────────────────────────┘
```

**The server is the only judge.** A device sends just the shot it took: where
the striker sat on the baseline and how far, and which way, it was pulled.
The server checks the shot is allowed (whose turn, a striker clear of coins,
a pull within range) and plays it out with the same physics and rules the
game runs in the browser (`src/online/engine.ts`, which reuses `src/game/` and
`src/state/turn.ts`). It then sends both players its ruling with the whole
table: every piece's position, the scores and whose turn it is.

**Both devices still show the shot moving.** The shooter's device plays the
shot as soon as it's taken; the other device slides and draws the striker as
the opponent did, then strikes. The physics are deterministic (a fixed 240 Hz
step using only `+ − × ÷` and `sqrt`), so the browser and the server end
with every coin at exactly the same coordinates; a unit test checks this bit
for bit. When the pieces stop, the server's table is applied anyway, so a
device can never drift. A device that falls more than 3 seconds behind (a
slow phone, or a tab in the background) jumps straight to the result.

**The server keeps the clock.** Each turn's shot clock starts once the last
shot has had time to play out on screen (its own length plus 2.5 seconds).
When it runs out the server passes the turn, and both devices are told.

**Dropped connections come back.** The browser reconnects by itself after a
growing, jittered delay (0.5 s, 1 s, 2 s, up to 8 s), and takes its seat
back with a seat token. The token is kept in `sessionStorage`, so reloading
the tab rejoins the game, but it's gone when the tab closes. The other player
sees "Your opponent lost their connection" and a countdown; a seat is held for
60 seconds before the match goes to the player who stayed. If the same seat
is opened in a second tab (a duplicated tab carries the token), the first is
told the game is open elsewhere and stops.

**Versions are checked.** The site and the server are deployed separately, so
for a while after an update one may be newer than the other. The browser
connects with the message format's version (`?v=2` now); a server on another
version closes the connection with code 4002, and the player is asked to
refresh. Change `PROTOCOL_VERSION` in `src/online/protocol.ts` with any change
to the messages that isn't backwards compatible.

The code:

| Where                          | What                                                          |
| ------------------------------ | ------------------------------------------------------------- |
| `src/online/engine.ts`         | The shared game: tables, shots, time-outs, next board          |
| `src/online/protocol.ts`       | Every message, as zod schemas both ends check against          |
| `src/online/connection.ts`     | The browser's WebSocket: reconnecting, heartbeat, time-outs    |
| `src/online/sync.ts`           | Shows the server's rulings on the board, in order              |
| `src/online/session.ts`        | One online game in the browser, from asking to leaving         |
| `src/app/online.ts`            | The small part in the page's main bundle; loads the rest       |
| `src/online/account.ts`        | The browser's side of the accounts API                         |
| `src/ui/account/screens.tsx`   | Sign in, the account, the leaderboard                          |
| `server/`                      | The game server: rooms, lobby, limits, logs, configuration     |
| `server/accounts.ts`, `api.ts` | Accounts, sign-in codes, sessions, ratings, and their HTTP API |

The browser's online code, with the message schemas, is about 12 KB
(gzipped) in separate chunks, downloaded only when someone picks Play Online;
the account screens add 3.5 KB, downloaded when one opens.

## Accounts and ratings

**Signing in.** A player types their email address and is sent a 6-digit
code, which they type back. There are no passwords. The first sign-in makes
the account. A code works once, for 10 minutes, and five wrong tries use it
up; asking again replaces it.

**Or with Google**, if the server is set up for it (below): Continue with
Google takes the player to Google and back, signed in. Google only tells the
server the player's verified email address and an account number; the
server asks for nothing else. The first time makes an account, unless one
already has that address:

- if Google runs the address (a Gmail address, or a Google Workspace one),
  the Google account is linked to it, and either way in works from then on;
- otherwise Google can't vouch that the address is still the player's, so
  the player is asked to use an emailed code instead.

**Unused accounts are removed.** An account nobody has signed in to, or
played with, for two years (`ACCOUNT_RETENTION_DAYS`) is deleted, with
everything kept about it. A month before, the server emails a warning, with
the date; signing in at any time before then keeps the account. An account
is never removed without that warning being sent first: if the email can't
be sent, the server tries again next hour.

**Names are made up, never typed.** Each account gets a name like
"Brisk Heron 42", from fixed lists of friendly words, and can ask for another
at any time. No two players share one. With no free text anywhere, there is
nothing to moderate and nothing to report.

**Staying signed in.** Signing in sets a cookie that scripts can't read
(`HttpOnly`, `SameSite=Lax`, and in production `Secure`, named
`__Host-carrom-session`). It lasts 90 days, and Sign Out ends it. The
WebSocket sends the same cookie when it connects, so the server knows who is
sitting in each seat.

**Ratings.** Everyone starts at 1200. A rated game moves both players' ratings
by the usual Elo sums: beating a stronger player gains more, losing to a
weaker one costs more. Changes are bigger (K = 32) for a player's first 30
rated games, then K = 20, and are never less than 1 point. Leaving a rated
match, or not coming back within 60 seconds, counts as a loss. Both players
see their rating change when the match ends.

**What's rated:** quick matches between two signed-in players, who aren't
the same account. Invite games and games with a guest never are.

**The leaderboard** shows the top 50, by rating, of players with at least 5
rated games, and where the signed-in player stands.

**The player's data.** The account screen shows what's kept, with buttons to
download it all as JSON and to delete the account for good (see Privacy).

## Running it locally

In two terminals:

```bash
npm run dev:server
```

```bash
npm run dev
```

`.env.development` points the dev site at `ws://localhost:8787/play`. Open
the site in two browser windows (one private, so they don't share a tab
session) and invite one from the other.

Locally the server keeps accounts in memory (an in-process PostgreSQL,
PGlite, from the dev dependencies), so they're gone when it stops. Sign-in
emails aren't sent: the code is in the server's log (`mail.dev`), and with
`MAIL_DIR` set each email is also written there as a JSON file.

Google sign-in is off locally unless `GOOGLE_CLIENT_ID`,
`GOOGLE_CLIENT_SECRET` and `PUBLIC_URL=http://localhost:8787` are set, with
`http://localhost:8787/api/google/callback` as a redirect URI on the client.

The end-to-end tests (`npm run test:e2e`) build and start both themselves,
on ports 4317 and 4318, with a stand-in for Google's sign-in on 4319
(`e2e/fakeGoogle.ts`). They read sign-in codes from `e2e/.mail`.

## Settings

### The site (build time)

| Variable          | Example                         | Notes                                                                 |
| ----------------- | ------------------------------- | --------------------------------------------------------------------- |
| `VITE_ONLINE_URL` | `wss://play.carrom.example/play` | The game server. `wss://` only, except `ws://` to localhost. Leave unset for no online play. |
| `VITE_RELEASE`    | `2026-12-17.1`                  | Which build this is, in error reports. Defaults to the host's commit (Netlify's `COMMIT_REF`, GitHub's `GITHUB_SHA`), else the version and date. |

The build adds the server to the Content Security Policy's `connect-src` (in
the `<meta>` tag and `dist/_headers`): its WebSocket origin, and the same host
over HTTPS for the accounts API. It allows nothing else. A malformed or unencrypted address stops the build.

### The server (run time)

| Variable                 | Default               | Notes                                                                       |
| ------------------------ | --------------------- | --------------------------------------------------------------------------- |
| `ALLOWED_ORIGINS`        | local dev sites       | **Required in production.** The site's exact origin(s), comma-separated, such as `https://carrom.example.com`. Connections from any other page are refused. |
| `PORT`                   | `8787`                |                                                                             |
| `HOST`                   | `0.0.0.0`             |                                                                             |
| `TRUST_PROXY`            | `false`               | `true` when behind exactly one proxy or load balancer that sets `X-Forwarded-For`. Only then is that header believed, for the per-address limits. |
| `MAX_ROOMS`              | `5000`                | More are refused with "The game server is busy".                            |
| `MAX_CONNECTIONS_PER_IP` | `20`                  | Open at once from one address.                                              |
| `LOG_LEVEL`              | `info` (prod), `debug` | `debug`, `info`, `warn` or `error`.                                         |
| `NODE_ENV`               | (unset)               | `production` makes `ALLOWED_ORIGINS` required, and accounts need a real database and email. The Docker image sets it. |
| `DATABASE_URL`           | `memory:` (dev), unset (prod) | A PostgreSQL address, `postgres://user:password@host:5432/db`, with `?sslmode=require` for a hosted one. **Unset in production means no accounts**: everyone plays as a guest. `memory:` (development only) keeps accounts in memory; `off` turns them off. |
| `SMTP_URL`               | (unset)               | **Required with accounts in production.** The email service, such as `smtps://user:password@smtp.example.com:465`. |
| `MAIL_FROM`              | (unset)               | **Required with `SMTP_URL`.** Who sign-in emails come from, such as `Carrom <play@carrom.example.com>`: an address the email service is set up to send for. |
| `MAIL_DIR`               | (unset)               | Development only: a folder to write sign-in emails to, as JSON files.       |
| `ACCOUNT_RETENTION_DAYS` | `730`                 | Days an account can go unused before it's deleted, 90 to 3650. The warning goes 30 days before. |
| `GOOGLE_CLIENT_ID`       | (unset)               | Google sign-in's OAuth client, with `GOOGLE_CLIENT_SECRET` (both or neither). Needs accounts. |
| `GOOGLE_CLIENT_SECRET`   | (unset)               | The client's secret.                                                        |
| `PUBLIC_URL`             | (unset)               | **Required with Google.** This server's own address, such as `https://play.carrom.example.com`, which Google sends players back to. `https://` only, except `http://localhost`. |
| `SENTRY_DSN`             | (unset)               | Error tracking (below): the project's DSN, from Sentry, GlitchTip, Bugsink or any tracker that takes Sentry's protocol. Unset: errors go to the log only. |
| `SENTRY_ENVIRONMENT`     | `production` / `development` | What the tracker files errors under, such as `staging`.               |
| `RELEASE`                | (unset)               | Which build of the server, for the tracker.                                 |
| `GOOGLE_AUTH_URL`, `GOOGLE_TOKEN_URL` | Google's  | Tests only, to stand in a fake Google. Refused in production.               |

Bad values stop the server at start-up with a message saying which.
`DATABASE_URL`, `SMTP_URL`, `GOOGLE_CLIENT_SECRET` and `SENTRY_DSN` are
secrets: keep them in the host's secret store, never in the repository or
the image.

## Deploying

The site and the server are hosted separately. Netlify (or any static host)
serves the site; Netlify can't host the server, because its functions can't
hold a WebSocket open.

### The server

Any host that runs a container (or Node 22) and passes WebSockets through
will do. Its needs:

- **HTTPS/WSS** at the edge. The server speaks plain HTTP and WebSocket; the
  host's proxy or load balancer adds TLS.
- **WebSocket upgrades** on `/play`, and idle connections kept open for at
  least 60 seconds (the server pings every 20).
- **A health check** on `GET /healthz`, which answers
  `{"status":"ok","rooms":…,"players":…}`.
- **One instance** (see Scaling).
- **`SIGTERM`** to stop: the server closes every connection with code 1012
  and exits within 10 seconds.
- **For accounts:** a PostgreSQL database and an email (SMTP) service, and a
  domain shared with the site (below).

### Accounts

1. **A database.** Any PostgreSQL 14 or later: Neon, Supabase, AWS RDS,
   Fly Postgres, Render, or one on a VPS. Create an empty database and set
   `DATABASE_URL`. The server makes its tables on start-up, and adds to them
   after an update, holding a lock while it does. There are three small
   tables: `accounts`, `sessions` and `sign_in_codes`.
2. **An email service** that sends over SMTP: Postmark, Amazon SES, Resend,
   Mailgun, SendGrid, Brevo, or the email host's own. Set `SMTP_URL` and
   `MAIL_FROM`, and set up SPF and DKIM for the sending domain in its DNS, as
   the service explains, so the codes don't land in spam.
3. **One domain for the site and the server.** The sign-in cookie only
   reaches the server if the site and the server share a registrable domain,
   such as `carrom.example.com` and `play.carrom.example.com`. A site on
   `*.netlify.app` with the server on another host can't keep players signed
   in (browsers treat them as different sites and block the cookie), so give
   both a custom domain. Playing as a guest works either way.
4. **A privacy policy** that says what's kept and why (see Privacy), linked
   from wherever the site links its other pages.
5. **Google sign-in (optional).** In the Google Cloud console, under
   **Google Auth Platform**:
   - **Branding:** the game's name, a support email, the site's home page
     and privacy policy, and its domain under *Authorised domains*.
   - **Audience:** *External*, then *Publish app* (while it's *Testing*,
     only listed test users can sign in).
   - **Clients → Create client → Web application**, with the authorised
     redirect URI `https://play.carrom.example.com/api/google/callback`
     (the server's address, `PUBLIC_URL`, then `/api/google/callback`).
   - Set `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` and `PUBLIC_URL` on the
     server. The site needs no change: Continue with Google appears once
     the server says it's set up.

   The game asks only for `openid` and `email`, which Google counts as
   non-sensitive, so it needs no security review; Google may ask to verify
   the name and domain before showing them to players. Google's guidelines
   for the button are followed (its "G" and colours, in light and dark).

Without `DATABASE_URL` the server runs as before, with guests only; the site
shows "This game server doesn't have accounts" on the account screen.

### Error tracking

When something goes wrong in a player's browser (an error nothing caught, a
promise that failed with no one waiting, or a part of the screen React had
to give up on), the page sends a short report to the game server, at
`POST /api/errors`: what failed, where in the code, the page's path, the
build (`VITE_RELEASE`) and the browser's own description of itself. Never
who: no cookies are sent, and email addresses, room codes, tokens and long
numbers are taken out of the text before it's sent and again when it
arrives. Players can turn reports off in Settings → Error reports; the
switch shows only in a build with a server.

The server logs each report as `client.error` at `warn`, with a short
`fingerprint` that is the same for the same fault. Its own errors are
logged at `error`, as before. That is all, until `SENTRY_DSN` is set: then
the server also sends both, scrubbed, to that tracker. Any tracker that
takes Sentry's protocol will do: [Sentry](https://sentry.io),
[GlitchTip](https://glitchtip.com) (open source, hosted or your own) or
[Bugsink](https://www.bugsink.com) (your own). Because the server sends
them, the site's security policy doesn't change and the tracker never sees
players' addresses.

Limits keep a fault that repeats from flooding anything: a page sends 5
different reports at most, each once; the server takes 10 from one address,
then one every 30 seconds, and 60 from everyone, then one a second; and it
sends the tracker 20, then one every 30 seconds, and the same fault once in
10 minutes. A tracker that is down or refuses is noted in the log at
`warn`, and nothing else changes.

Stacks point into the minified build. To read them in the tracker, build
the site with hidden source maps (`build.sourcemap: 'hidden'`) and upload
them with the tracker's command-line tool, rather than publishing them.

With Docker:

```bash
docker build -t carrom-server .
```

```bash
docker run -p 8787:8787 -e ALLOWED_ORIGINS=https://carrom.example.com carrom-server
```

The image is two stages: the server is bundled into one file
(`dist-server/server.js`), and the final image is `node:22-alpine` with that
file only, run as the unprivileged `node` user, with a Docker `HEALTHCHECK`.
Without Docker: `npm ci && npm run build:server`, then
`node dist-server/server.js` anywhere with Node 22.

Fly.io, Render, Railway, Google Cloud Run, Azure Container Apps and a small
VPS behind Caddy or nginx all meet these needs. Set `TRUST_PROXY=true` when
the host puts one proxy in front (most do). Cloud Run ends WebSocket
requests at its request time-out (60 minutes at most); the browser
reconnects and carries on, but set the time-out to the maximum.

### The site on Netlify

1. Deploy the server first, and note its address, such as
   `wss://play.carrom.example/play`.
2. In Netlify, **Site configuration → Environment variables**, add
   `VITE_ONLINE_URL` with that address, then redeploy. The build puts the
   server in the security policy by itself.
3. Set the server's `ALLOWED_ORIGINS` to the site's address, such as
   `https://carrom.example.com` (and the `*.netlify.app` address too, if you
   use it).

Other static hosts: set `VITE_ONLINE_URL` in their build settings the same
way. `dist/_headers` carries the updated policy for hosts that read it;
others need the new `Content-Security-Policy` value copied into their own
header settings (see [hosting.md](hosting.md)).

### Updates

Deploy the server and the site together. A live game ends when the server
restarts (its rooms are only in memory); players see "The game ended while
you were away". Pages left open from before an update are asked to refresh
if the message format changed. Accounts, ratings and sign-ins are in the
database, so they survive restarts.

## Scaling

One server process holds every room in memory. A room is a few kilobytes,
and a shot takes about 1.5 ms of CPU to play out (10 ms at worst, measured
over 200 varied shots), so a single small instance can run thousands of
games at once. The largest message, a ruling with the whole table, is about
2.3 KB.

Accounts add a few small queries: one when a player connects (who's
signed in), and one when a rated match ends. The server keeps a pool of up
to 10 database connections, and clears out expired codes and sessions every
hour.

More than one instance would need both players of a room on the same
instance (routing by room code) and a shared quick-match queue, such as
Redis. That isn't built: it's worth doing only if one instance stops being
enough. Accounts already live in the database, so they'd need no change.

## Security

- **Only the site can connect.** The server checks each connection's `Origin`
  against `ALLOWED_ORIGINS` (browsers set it, and pages can't change it), and
  refuses others with 403. It answers nothing but `/play`, `/healthz` and
  the accounts API under `/api/`.
- **Encrypted only.** The game refuses any server address but `wss://`
  (`ws://` only to localhost), and the policy allows connections to that
  server and nowhere else.
- **Every message is checked** against a strict schema at both ends (zod):
  exact fields, numbers within range (a striker on the baseline, a pull no
  longer than the longest possible), strings of the expected length and
  alphabet. Messages over 1 KB from a player close the connection; binary
  messages are refused; five malformed messages close it.
- **The server decides everything.** A device can only send where it put
  the striker and how it pulled; the server checks it's that player's turn
  and the shot is legal, and plays it itself. Scores, fouls and turns are
  never taken from a device.
- **Rooms can't be guessed.** Room codes are 128 random bits; seat tokens are
  256, compared in constant time. Each seat's token is known only to the
  device holding the seat.
- **Rate limits.** Per address: 20 open connections, new connections in a
  burst of 30 then one a second, and opening or joining rooms in a burst of
  20 then one every 2 seconds. Per connection: messages in a burst of 20
  then 10 a second, or the connection is closed. These are generous because
  many players can share one address (a school, an office, a mobile network);
  room codes can't be guessed, so the limits only need to stop one address
  flooding the server. The total number of rooms is capped too.
- **Rooms don't linger.** A room waiting for a second player closes after 15
  minutes, and one waiting between boards after 5.
- **Sign-in codes** are 6 random digits, stored only as a hash, used once,
  good for 10 minutes and for 5 tries. Guessing is limited per address too
  (a burst of 10, then one every 6 seconds), so a code can't be guessed in
  its lifetime. Codes are never logged or sent to the browser.
- **Sessions** are 256 random bits, stored only as a hash, so a copy of the
  database can't be used to sign in. They're carried in an `HttpOnly`,
  `SameSite=Lax`, `Secure`, `__Host-` cookie that page scripts can't read.
  Signing in always makes a new session; signing out and deleting the
  account end them on the server.
- **The API answers the site only.** Every response names the one allowed
  origin for CORS. Requests from any other page are refused (403), and so
  are requests that change anything without an allowed `Origin`, which,
  with `SameSite` cookies, stops cross-site request forgery. Bodies are JSON
  only, 1 KB at most, and checked against strict schemas.
- **Emails can't be used to pester someone.** Codes go to one address at
  most 3 times in quick succession, then once every 10 minutes, and from one
  network address 10 times, then once every 30 seconds. The answer is the
  same whether or not the address has an account, so the form can't be
  used to find out who plays.
- **Every account action needs the session**; a player can only see, rename,
  export or delete their own account. Ratings are worked out by the server
  from results it decided itself.
- **Google sign-in** is OpenID Connect's authorisation-code flow, run by the
  server with PKCE, a random `state` and a `nonce`. The attempt is kept in
  a 10-minute `HttpOnly` cookie, so only the browser that set off can come
  back signed in, and Google's code is swapped for the player's identity
  straight from Google's token endpoint over TLS, with the client secret.
  The token's issuer, audience, expiry and nonce are checked, and only a
  verified address is accepted. Google only sends players back to the
  server's own address, and the server only sends them on to a page on an
  allowed origin. No Google script runs in the game, and the security
  policy doesn't change. Returns are rate-limited like code guesses.
- **Error reports** carry no cookies (`credentials: 'omit'`), are checked
  against a strict schema (16 KB at most), scrubbed again on arrival, and
  rate-limited per address and in all.
- **Secrets:** the database and email passwords, in `DATABASE_URL` and
  `SMTP_URL`, Google's client secret and the tracker's DSN. Keep them in the
  host's secret store, never in the image or the repository.

**Guests:** nothing is stored about them. Rooms live in memory and vanish
when they close. The only thing kept on the device is the seat token, in
`sessionStorage`, which the browser deletes when the tab closes.

**Signed-in players:** the server keeps, for each account,

- the email address, to send sign-in codes to;
- the made-up name, rating, and counts of rated games played and won;
- when the account was made, and when it was last used (to the day), so
  unused accounts can be removed;
- for a player who signs in with Google, Google's number for their Google
  account, to find the account next time;
- when the removal warning was sent, if it has been;
- a hash of each signed-in device's session, with when it was made and when
  it ends (90 days later).

That's all. No game histories, no opponents, no IP addresses, no tracking.
While a code is waiting to be used, a hash of it is kept for 10 minutes.
Expired codes and sessions are deleted every hour, and accounts unused for
two years (after a warning a month before).

- **See and take it:** the account screen shows it, and Download My Data
  saves all of it as a JSON file.
- **Delete it:** Delete Account removes the account, its sessions and any
  waiting code at once, for good. Signing in again later starts a new
  account.
- **Logs hold no personal data.** No email addresses, IP addresses, codes or
  account ids; room codes only as a short one-way hash, so a log reader
  can't join a game. Logs are one JSON object per line on standard output,
  for the host's log store.
- **Cookies:** the session cookie, set only when a player signs in, and,
  while a Google sign-in is under way, a 10-minute cookie holding that
  attempt. Both are strictly necessary for the sign-in the player asked
  for, which generally needs no consent banner under the UK and EU rules,
  but the privacy policy should name them.
- **Error reports** hold no personal data (see Error tracking), and are
  kept as long as the host keeps its logs, and the tracker its events.
  Players can turn them off in Settings.
- Online boards played and won are counted in the local stats, on the
  device, like other modes.

The email address is personal data, so whoever runs the site is its data
controller under UK and EU GDPR: they need a privacy policy saying what's
kept, why (to run the account the player asked for), for how long (until
they delete it, or two years unused), and who processes it (the database
and email services, the error tracker if there is one, and where they are).
Signing in with Google is between the player and Google, under Google's own
terms; the policy should say what the game receives from it (the email
address and Google's account number). Download and Delete cover the rights
to access, portability and erasure.

## Not built yet

These need decisions first, and are listed in the improvement plan:

- **Signing in with Apple.** It would follow Google's server-side flow, but
  Apple's client secret is a signed token that must be renewed every six
  months, and Apple can hide players' real addresses behind its relay.
- **Analytics.** Privacy-friendly analytics would need a consent prompt
  and add a third-party origin to the security policy.
- **More than one server instance** (see Scaling).
