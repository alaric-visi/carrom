import { describe, expect, it } from 'vitest';
import { ROOM_CODE_LENGTH, TOKEN_LENGTH } from '../src/online/protocol';
import { logName, newRoomCode, newSeatToken, sameToken, secureRandom } from './ids';

describe('ids', () => {
  it('makes room codes and tokens in the form the game expects', () => {
    expect(newRoomCode()).toMatch(new RegExp(`^[A-Za-z0-9_-]{${String(ROOM_CODE_LENGTH)}}$`));
    expect(newSeatToken()).toMatch(new RegExp(`^[A-Za-z0-9_-]{${String(TOKEN_LENGTH)}}$`));
  });

  it('never makes the same code twice in practice', () => {
    const codes = new Set(Array.from({ length: 1000 }, newRoomCode));
    expect(codes.size).toBe(1000);
  });

  it('compares tokens', () => {
    const token = newSeatToken();
    expect(sameToken(token, token)).toBe(true);
    expect(sameToken(token, newSeatToken())).toBe(false);
    expect(sameToken(token, token.slice(1))).toBe(false);
  });

  it('names rooms in logs by a short hash that does not reveal the code', () => {
    const code = newRoomCode();
    const name = logName(code);
    expect(name).toMatch(/^[0-9a-f]{10}$/);
    expect(name).toBe(logName(code));
    expect(code).not.toContain(name);
  });

  it('draws random numbers from 0 up to 1', () => {
    for (let i = 0; i < 100; i++) {
      const value = secureRandom();
      expect(value).toBeGreaterThanOrEqual(0);
      expect(value).toBeLessThan(1);
    }
  });
});
