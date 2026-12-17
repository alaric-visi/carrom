import { describe, expect, it } from 'vitest';
import {
  CSP_DIRECTIVES,
  CSP_HEADER,
  CSP_META,
  IMMUTABLE_CACHE,
  SECURITY_HEADERS,
  headersFile,
  onlineOrigin,
  securityPolicy,
} from './securityHeaders';

describe('Content Security Policy', () => {
  it('never allows inline code or eval', () => {
    expect(CSP_HEADER).not.toMatch(/unsafe-inline|unsafe-eval|unsafe-hashes|\*/);
  });

  it('only allows the site itself, or nothing, for every directive', () => {
    const allowed = new Set(["'self'", "'none'"]);
    for (const sources of Object.values(CSP_DIRECTIVES)) {
      for (const source of sources) expect(allowed).toContain(source);
    }
  });

  it('blocks plugins, base-tag hijacking and form posts', () => {
    expect(CSP_HEADER).toContain("object-src 'none'");
    expect(CSP_HEADER).toContain("base-uri 'none'");
    expect(CSP_HEADER).toContain("form-action 'none'");
  });

  it('forbids framing in the header but leaves it out of the meta tag, which ignores it', () => {
    expect(CSP_HEADER).toContain("frame-ancestors 'none'");
    expect(CSP_META).not.toContain('frame-ancestors');
  });

  it('is otherwise the same policy in the meta tag and the header', () => {
    expect(CSP_HEADER.startsWith(CSP_META)).toBe(true);
  });
});

describe('headersFile', () => {
  const lines = headersFile().split('\n');

  it('applies every security header to every path', () => {
    const block = lines.slice(lines.indexOf('/*') + 1, lines.indexOf(''));
    expect(block).toEqual(
      Object.entries(SECURITY_HEADERS).map(([name, value]) => `  ${name}: ${value}`),
    );
  });

  it('caches hashed assets forever', () => {
    const assets = lines.indexOf('/assets/*');
    expect(assets).toBeGreaterThan(0);
    expect(lines[assets + 1]).toBe(`  Cache-Control: ${IMMUTABLE_CACHE}`);
  });

  it('puts paths at the start of a line and headers indented beneath them', () => {
    for (const line of lines) {
      if (line === '' || line.startsWith('#')) continue;
      expect(line).toMatch(/^(\/\S*| {2}[A-Za-z-]+: \S.*)$/);
    }
  });
});

describe('online play', () => {
  it('has no online server unless the build names one', () => {
    expect(onlineOrigin(undefined)).toBeNull();
    expect(onlineOrigin('')).toBeNull();
    expect(securityPolicy(null).headers).toBe(SECURITY_HEADERS);
  });

  it('allows connections to the game server, and to nowhere else', () => {
    const policy = securityPolicy(onlineOrigin('wss://play.example.com/play'));
    // The game over a WebSocket, and signing in and the leaderboard over HTTPS.
    const allowed = "connect-src 'self' wss://play.example.com https://play.example.com;";
    expect(policy.header).toContain(allowed);
    expect(policy.meta).toContain(allowed);
    expect(policy.headers['Content-Security-Policy']).toBe(policy.header);
    const others = Object.entries(policy.directives).filter(([name]) => name !== 'connect-src');
    expect(Object.fromEntries(others)).toEqual(
      Object.fromEntries(Object.entries(CSP_DIRECTIVES).filter(([name]) => name !== 'connect-src')),
    );
  });

  it('writes the same policy into _headers', () => {
    const policy = securityPolicy('wss://play.example.com');
    expect(headersFile(policy.headers)).toContain(`  Content-Security-Policy: ${policy.header}`);
  });

  it.each([
    'ws://play.example.com/play',
    'https://play.example.com',
    'wss://user:secret@play.example.com/play',
    'not a url',
  ])('stops the build for %s, which the game would refuse', (value) => {
    expect(() => onlineOrigin(value)).toThrow(/VITE_ONLINE_URL/);
  });

  it('allows unencrypted ws:// to this computer, for development', () => {
    expect(onlineOrigin('ws://localhost:8787/play')).toBe(
      'ws://localhost:8787 http://localhost:8787',
    );
  });
});
