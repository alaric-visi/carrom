import { describe, expect, it } from 'vitest';
import { t } from '../i18n/i18n';
import {
  THEME_ORDER,
  boardThemes,
  coinColours,
  mixColours,
  type BoardTheme,
  type BoardThemeName,
} from './themes';

const HEX_COLOUR = /^#[0-9a-f]{6}$/i;

/** WCAG relative luminance of a #rrggbb colour. */
function luminance(hex: string): number {
  const channel = (offset: number) => {
    const value = parseInt(hex.slice(offset, offset + 2), 16) / 255;
    return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * channel(1) + 0.7152 * channel(3) + 0.0722 * channel(5);
}

/** WCAG contrast ratio between two colours, from 1 to 21. */
function contrast(a: string, b: string): number {
  const [light, dark] = [luminance(a), luminance(b)].sort((x, y) => y - x) as [number, number];
  return (light + 0.05) / (dark + 0.05);
}

/** Every colour in a theme, with where it came from. */
function colours(theme: BoardTheme): [string, string][] {
  const found: [string, string][] = [];
  const visit = (value: unknown, path: string) => {
    if (typeof value === 'string' && value.startsWith('#')) found.push([path, value]);
    else if (value && typeof value === 'object') {
      for (const [key, inner] of Object.entries(value)) visit(inner, `${path}.${key}`);
    }
  };
  visit(theme, 'theme');
  return found;
}

describe.each(Object.entries(boardThemes))('%s board theme', (key, theme) => {
  it('has a display name', () => {
    expect(t(`theme.${key as BoardThemeName}`).trim()).not.toBe('');
  });

  it('defines every colour as a 6-digit hex value', () => {
    const found = colours(theme);
    expect(found.length).toBeGreaterThan(20);
    for (const [path, value] of found) expect(value, path).toMatch(HEX_COLOUR);
  });

  it('keeps the main markings readable on the playing surface', () => {
    expect(contrast(theme.ink, theme.surface.base)).toBeGreaterThan(4.5);
  });

  it('tells white and black coins apart by brightness, not just hue', () => {
    expect(contrast(theme.white.body, theme.black.body)).toBeGreaterThan(1.4);
  });

  it.each(['white', 'black', 'queen', 'striker'] as const)(
    'shows the marking on the %s piece',
    (piece) => {
      expect(contrast(theme[piece].body, theme[piece].mark)).toBeGreaterThan(2);
    },
  );

  it('keeps every piece visible on the surface', () => {
    for (const piece of ['white', 'black', 'striker'] as const) {
      expect(contrast(theme[piece].body, theme.surface.base), piece).toBeGreaterThan(1.3);
    }
  });

  it('gives each wood a figure between 0 and 1', () => {
    for (const wood of [theme.surface, theme.rail, theme.table]) {
      expect(wood.figure).toBeGreaterThanOrEqual(0);
      expect(wood.figure).toBeLessThanOrEqual(1);
    }
  });
});

describe('coinColours', () => {
  it("gives each kind of coin its theme's colours", () => {
    const theme = boardThemes.midnight;
    expect(coinColours('white', theme)).toBe(theme.white);
    expect(coinColours('black', theme)).toBe(theme.black);
    expect(coinColours('queen', theme)).toBe(theme.queen);
  });
});

describe('THEME_ORDER', () => {
  it('cycles through every theme once', () => {
    expect([...THEME_ORDER].sort()).toEqual(Object.keys(boardThemes).sort());
  });
});

describe('mixColours', () => {
  it('blends between two colours', () => {
    expect(mixColours('#000000', '#ffffff', 0)).toBe('#000000');
    expect(mixColours('#000000', '#ffffff', 1)).toBe('#ffffff');
    expect(mixColours('#102030', '#305070', 0.5)).toBe('#203850');
  });
});
