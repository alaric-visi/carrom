import { describe, expect, it } from 'vitest';
import { NAME_PATTERN, randomName } from './names';

describe('made-up names', () => {
  it('are an adjective, a noun and a number', () => {
    let seed = 1;
    const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    for (let i = 0; i < 200; i++) expect(randomName(random)).toMatch(NAME_PATTERN);
  });

  it('use longer numbers when asked', () => {
    expect(randomName(() => 0, 2)).toMatch(/ 10$/);
    expect(randomName(() => 0.999, 2)).toMatch(/ 99$/);
    expect(randomName(() => 0, 4)).toMatch(/ 1000$/);
  });

  it('come from the whole of both lists', () => {
    const first = randomName(() => 0);
    const last = randomName(() => 0.9999);
    expect(first.split(' ')[0]).not.toBe(last.split(' ')[0]);
    expect(first.split(' ')[1]).not.toBe(last.split(' ')[1]);
  });
});
