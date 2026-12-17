/**
 * A stand-in for Google's sign-in, for the end-to-end tests only: it asks for
 * an email address and vouches for whatever it's given, so the game server's
 * whole Google flow (PKCE, state, nonce, the token swap) runs in a real
 * browser without a Google account. The server is pointed at it with
 * GOOGLE_AUTH_URL and GOOGLE_TOKEN_URL, which it refuses in production.
 */
import { createHash } from 'node:crypto';
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';

const PORT = Number(process.env.PORT ?? 4319);
const CLIENT_ID = 'test-client';
const CLIENT_SECRET = 'test-secret';

const base64url = (value: string | Buffer) => Buffer.from(value).toString('base64url');
const escape = (text: string) => text.replace(/[&<>"']/g, (c) => `&#${String(c.charCodeAt(0))};`);

interface Grant {
  readonly email: string;
  readonly nonce: string;
  readonly challenge: string;
  readonly redirectUri: string;
}

/** Google's sign-in page: an address, and a choice to go on or say no. */
function chooser(query: URLSearchParams, response: ServerResponse) {
  if (query.get('client_id') !== CLIENT_ID || query.get('code_challenge_method') !== 'S256') {
    response.writeHead(400).end('Bad request');
    return;
  }
  const hidden = ['redirect_uri', 'state', 'nonce', 'code_challenge']
    .map((name) => `<input type="hidden" name="${name}" value="${escape(query.get(name) ?? '')}">`)
    .join('');
  response.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' }).end(`<!doctype html>
<html lang="en"><head><title>Sign in – Fake Google</title></head><body>
<h1>Fake Google</h1>
<form action="/choose" method="get">${hidden}
<label>Email <input name="email" type="email" required></label>
<button name="answer" value="allow">Continue</button>
<button name="answer" value="deny" formnovalidate>Cancel</button>
</form></body></html>`);
}

/** Back to the game server, with a code that carries the choice, or a refusal. */
function choose(query: URLSearchParams, response: ServerResponse) {
  const redirectUri = query.get('redirect_uri') ?? '';
  const back = new URL(redirectUri);
  back.searchParams.set('state', query.get('state') ?? '');
  if (query.get('answer') === 'deny') {
    back.searchParams.set('error', 'access_denied');
  } else {
    const grant: Grant = {
      email: query.get('email') ?? '',
      nonce: query.get('nonce') ?? '',
      challenge: query.get('code_challenge') ?? '',
      redirectUri,
    };
    back.searchParams.set('code', base64url(JSON.stringify(grant)));
  }
  response.writeHead(302, { Location: back.href }).end();
}

/** Swaps a code for an ID token, checking everything Google would. */
async function token(request: IncomingMessage, response: ServerResponse) {
  let body = '';
  for await (const chunk of request as AsyncIterable<Buffer>) body += chunk.toString();
  const form = new URLSearchParams(body);
  const refuse = (why: string) =>
    response
      .writeHead(400, { 'Content-Type': 'application/json' })
      .end(JSON.stringify({ error: 'invalid_grant', error_description: why }));
  if (form.get('client_id') !== CLIENT_ID || form.get('client_secret') !== CLIENT_SECRET) {
    refuse('client');
    return;
  }
  let grant: Grant;
  try {
    grant = JSON.parse(Buffer.from(form.get('code') ?? '', 'base64url').toString()) as Grant;
  } catch {
    refuse('code');
    return;
  }
  const verifier = form.get('code_verifier') ?? '';
  if (base64url(createHash('sha256').update(verifier).digest()) !== grant.challenge) {
    refuse('PKCE');
    return;
  }
  if (form.get('redirect_uri') !== grant.redirectUri) {
    refuse('redirect_uri');
    return;
  }
  const claims = {
    iss: 'https://accounts.google.com',
    aud: CLIENT_ID,
    exp: Math.floor(Date.now() / 1000) + 3600,
    nonce: grant.nonce,
    sub: `fake-${createHash('sha256').update(grant.email).digest('hex').slice(0, 20)}`,
    email: grant.email,
    email_verified: true,
    // As for a Google Workspace account, so the address counts as Google's to vouch for.
    hd: grant.email.split('@')[1],
  };
  const idToken = [{ alg: 'none' }, claims]
    .map((part) => base64url(JSON.stringify(part)))
    .join('.');
  response
    .writeHead(200, { 'Content-Type': 'application/json' })
    .end(JSON.stringify({ id_token: `${idToken}.unsigned`, token_type: 'Bearer' }));
}

createServer((request, response) => {
  const url = new URL(request.url ?? '/', `http://localhost:${String(PORT)}`);
  if (request.method === 'GET' && url.pathname === '/auth') chooser(url.searchParams, response);
  else if (request.method === 'GET' && url.pathname === '/choose')
    choose(url.searchParams, response);
  else if (request.method === 'POST' && url.pathname === '/token') void token(request, response);
  else if (url.pathname === '/healthz') response.writeHead(200).end('ok');
  else response.writeHead(404).end();
}).listen(PORT, '127.0.0.1');
