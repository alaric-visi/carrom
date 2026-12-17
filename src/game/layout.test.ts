import { describe, expect, it } from 'vitest';
import { BASELINE_Z, COIN_RADIUS, WALL } from './constants';
import { COIN_LAYOUT, COINS_PER_COLOR, QUEEN_ID, baselineZ, coinColor, coinType } from './layout';

describe('COIN_LAYOUT', () => {
  it('sets up 9 white coins, 9 black coins and 1 queen', () => {
    expect(COIN_LAYOUT).toHaveLength(19);
    expect(COINS_PER_COLOR).toEqual({ white: 9, black: 9 });
    expect(COIN_LAYOUT.filter((coin) => coin.type === 'queen')).toHaveLength(1);
  });

  it('places the queen at the centre of the board', () => {
    expect(COIN_LAYOUT.find((coin) => coin.id === QUEEN_ID)).toMatchObject({ x: 0, z: 0 });
  });

  it('gives every coin a unique id', () => {
    expect(new Set(COIN_LAYOUT.map((coin) => coin.id)).size).toBe(COIN_LAYOUT.length);
  });

  it('never places two coins overlapping', () => {
    COIN_LAYOUT.forEach((a, i) => {
      COIN_LAYOUT.slice(i + 1).forEach((b) => {
        expect(Math.hypot(a.x - b.x, a.z - b.z), `${a.id} overlaps ${b.id}`).toBeGreaterThanOrEqual(
          2 * COIN_RADIUS,
        );
      });
    });
  });

  it('keeps every coin inside the cushions', () => {
    for (const coin of COIN_LAYOUT) {
      expect(Math.abs(coin.x)).toBeLessThan(WALL - COIN_RADIUS);
      expect(Math.abs(coin.z)).toBeLessThan(WALL - COIN_RADIUS);
    }
  });
});

describe('coin lookups', () => {
  it('find the type and colour of a coin by id', () => {
    expect(coinType(QUEEN_ID)).toBe('queen');
    expect(coinType('inner-0')).toBe('white');
    expect(coinColor('inner-1')).toBe('black');
  });

  it('reject ids that are not coins, and the queen as a colour', () => {
    expect(() => coinType('striker')).toThrow(/Unknown coin/);
    expect(() => coinColor(QUEEN_ID)).toThrow(/no colour/);
  });
});

describe('baselineZ', () => {
  it('puts player 1 nearest the starting camera and player 2 opposite', () => {
    expect(baselineZ(1)).toBe(BASELINE_Z);
    expect(baselineZ(2)).toBe(-BASELINE_Z);
  });
});

describe('the break formation', () => {
  const distance = (a: { x: number; z: number }, b: { x: number; z: number }) =>
    Math.hypot(a.x - b.x, a.z - b.z);

  it('packs every coin tightly against its neighbours', () => {
    for (const coin of COIN_LAYOUT) {
      const touching = COIN_LAYOUT.filter(
        (other) => other !== coin && distance(coin, other) < 2 * COIN_RADIUS + 0.01,
      );
      // The queen and the inner coins have six neighbours; the outer coins at least two.
      expect(touching.length, coin.id).toBeGreaterThanOrEqual(coin.id.startsWith('outer') ? 2 : 6);
    }
  });

  it('fits inside the centre circle of the board', () => {
    const reach = Math.max(...COIN_LAYOUT.map((coin) => Math.hypot(coin.x, coin.z)));
    expect(reach + COIN_RADIUS).toBeLessThan(0.8);
  });

  it('is balanced: each colour mirrors the other through the centre', () => {
    for (const coin of COIN_LAYOUT.filter((c) => c.type !== 'queen')) {
      const opposite = COIN_LAYOUT.find((c) => distance(c, { x: -coin.x, z: -coin.z }) < 1e-9);
      expect(opposite?.type, coin.id).toBe(coin.type === 'white' ? 'black' : 'white');
    }
  });
});
