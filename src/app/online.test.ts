import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../audio/audioEngine', () => ({ audio: {} }));

const { takeAccountReturn } = await import('./online');

/** The page's address, as the browser has it. */
let address: URL;
const replaceState = vi.fn((_state: unknown, _unused: string, url: string) => {
  address = new URL(url, address);
});

beforeEach(() => {
  vi.stubGlobal('location', {
    get hash() {
      return address.hash;
    },
    get pathname() {
      return address.pathname;
    },
    get search() {
      return address.search;
    },
  });
  vi.stubGlobal('history', { replaceState });
});
afterEach(() => {
  vi.unstubAllGlobals();
  replaceState.mockClear();
});

describe('coming back from Google', () => {
  it.each([
    ['#account=google', { kind: 'signed-in' }],
    ['#account-error=cancelled', { kind: 'failed', error: 'cancelled' }],
    ['#account-error=email-account', { kind: 'failed', error: 'email-account' }],
    ['#account-error=<script>', { kind: 'failed', error: 'other' }],
    ['#account=something-else', null],
  ])('%s is %o, and leaves the address', (hash, result) => {
    address = new URL(`https://carrom.example.com/play/?lang=en${hash}`);
    expect(takeAccountReturn()).toEqual(result);
    expect(address.href).toBe('https://carrom.example.com/play/?lang=en');
  });

  it('leaves any other address alone', () => {
    for (const hash of ['', '#join=abc', '#settings']) {
      address = new URL(`https://carrom.example.com/${hash}`);
      expect(takeAccountReturn()).toBeNull();
    }
    expect(replaceState).not.toHaveBeenCalled();
  });
});
