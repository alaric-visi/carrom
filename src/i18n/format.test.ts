import { describe, expect, it } from 'vitest';
import { format } from './format';

describe('format', () => {
  it('returns plain text as it is, apostrophes included', () => {
    expect(format("Time's up!")).toBe("Time's up!");
  });

  it('fills in values, formatting numbers for the locale', () => {
    expect(format('{name} has {count} coins', { name: 'Ana', count: 1200 })).toBe(
      'Ana has 1,200 coins',
    );
    expect(format('{count}', { count: 1200 }, 'de')).toBe('1.200');
  });

  it('picks the plural form by the CLDR rules, an exact case first, with # as the number', () => {
    const coins = '{n, plural, =0 {no coins} one {# coin} other {# coins}}';
    expect(format(coins, { n: 0 })).toBe('no coins');
    expect(format(coins, { n: 1 })).toBe('1 coin');
    expect(format(coins, { n: 2 })).toBe('2 coins');
    // Polish has a "few" form; without one in the message, "other" is used.
    expect(format('{n, plural, one {#} few {# few} other {# other}}', { n: 3 }, 'pl')).toBe(
      '3 few',
    );
    expect(format('{n, plural, one {#} other {# other}}', { n: 3 }, 'pl')).toBe('3 other');
  });

  it('allows an empty case', () => {
    expect(format('8{q, plural, =0 {} other { + # for the queen}}', { q: 0 })).toBe('8');
    expect(format('8{q, plural, =0 {} other { + # for the queen}}', { q: 3 })).toBe(
      '8 + 3 for the queen',
    );
  });

  it('chooses by value, falling back to "other"', () => {
    const name = '{who, select, you {You} computer {Computer} other {Player {number}}}';
    expect(format(name, { who: 'you', number: 1 })).toBe('You');
    expect(format(name, { who: 'player', number: 2 })).toBe('Player 2');
  });

  it('nests arguments inside cases', () => {
    const message =
      '{who, select, you {You win} other {{name} wins}} with {n, plural, one {# shot} other {# shots}}';
    expect(format(message, { who: 'player', name: 'Player 2', n: 1 })).toBe(
      'Player 2 wins with 1 shot',
    );
  });

  it.each([
    ['an unclosed brace', 'Hello {name', { name: 'x' }],
    ['a missing value', 'Hello {name}', {}],
    ['a plural of a word', '{n, plural, other {#}}', { n: 'many' }],
    ['no "other" case', '{who, select, you {You}}', { who: 'them' }],
    ['an unknown type', '{when, date, short}', { when: 1 }],
  ])('throws on %s', (_case, pattern, params) => {
    expect(() => format(pattern, params)).toThrow();
  });
});
