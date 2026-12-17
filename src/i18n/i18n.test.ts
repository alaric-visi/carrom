import { afterEach, describe, expect, it } from 'vitest';
import { en, type MessageKey } from './en';
import { format } from './format';
import { pseudoLocalise, setLocale, t } from './i18n';

afterEach(() => {
  setLocale('en');
});

/** Values that satisfy any message: 2 is a number for plurals, and picks "other" in a select. */
const anything = new Proxy({}, { get: () => 2 });

describe('the English catalogue', () => {
  it.each(Object.keys(en) as MessageKey[])('%s is a well-formed message', (key) => {
    expect(() => format(en[key], anything)).not.toThrow();
  });
});

describe('t', () => {
  it('formats a message from the catalogue', () => {
    expect(t('status.power', { percent: 40 })).toBe('Power: 40%');
    expect(t('player.name', { who: 'player', number: 2 })).toBe('Player 2');
  });

  it('falls back to English for a locale with no catalogue', () => {
    setLocale('xx');
    expect(t('common.close')).toBe('Close');
  });
});

describe('pseudoLocalise', () => {
  it('accents the vowels and brackets the text', () => {
    expect(pseudoLocalise('Pause the game')).toBe('[Páúsé thé gámé ···]');
  });
});
