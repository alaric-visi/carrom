import { describe, expect, it } from 'vitest';
import { apiOrigin, onlineUrl } from './url';

describe('onlineUrl', () => {
  it.each([
    'wss://play.example.com/play',
    'wss://play.example.com:8443/play',
    'ws://localhost:8787/play',
    'ws://127.0.0.1:8787/play',
    'ws://[::1]:8787/play',
  ])('accepts %s', (value) => {
    expect(onlineUrl(value)?.href).toBe(value);
  });

  it.each([
    ['nothing', undefined],
    ['an empty setting', ''],
    ['something other than text', 8787],
    ['not an address', 'play.example.com'],
    ['an unencrypted connection to another computer', 'ws://play.example.com/play'],
    ['a web page', 'https://play.example.com/play'],
    ['a name and password', 'wss://player:secret@play.example.com/play'],
    ['a fragment', 'wss://play.example.com/play#room'],
    ['a script', 'javascript:alert(1)'],
  ])('refuses %s', (_, value) => {
    expect(onlineUrl(value)).toBeNull();
  });
});

describe('apiOrigin', () => {
  it('is the same server over HTTPS, or HTTP to this computer', () => {
    expect(apiOrigin(new URL('wss://play.example.com:8443/play'))).toBe(
      'https://play.example.com:8443',
    );
    expect(apiOrigin(new URL('ws://localhost:8787/play'))).toBe('http://localhost:8787');
  });
});
