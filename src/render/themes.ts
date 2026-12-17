import type { CoinType } from '../game/types';
import { BOARD_THEMES, type BoardThemeName } from '../state/preferences';

export type { BoardThemeName } from '../state/preferences';

/**
 * Board themes as material presets: the woods, the metal fittings, the ink of
 * the markings and the pieces. The art direction (docs/art-direction.md) is a
 * warm, lamp-lit tabletop in stylised realism; every theme keeps the markings
 * and pieces easy to read first.
 */
/** A wood, drawn as a procedural grain from a base colour and darker grain lines. */
export interface Wood {
  readonly base: string;
  readonly grain: string;
  /** How strongly the grain shows, from 0 (plain) to 1. */
  readonly figure: number;
}

/** A piece's colours: its body, and the marking turned into its face. */
export interface PieceColours {
  readonly body: string;
  /** White coins have rings, black coins a dot, so they differ in shape as well as colour. */
  readonly mark: string;
}

/** Theme names are shown through the message catalogue (`theme.<name>`). */
export interface BoardTheme {
  /** The playing surface, under a clear lacquer. */
  readonly surface: Wood;
  /** The frame rails, with their grain running along each rail. */
  readonly rail: Wood;
  /** Brass, gold, copper or silver: corner caps, pocket rims and inlays. */
  readonly metal: string;
  /** Main markings: baselines, circles, corner arcs. */
  readonly ink: string;
  /** Finer lines. */
  readonly inkSecondary: string;
  /** Red discs, arrows and arrowheads. */
  readonly accent: string;
  readonly accentSecondary: string;
  /** The ring round the centre circle. */
  readonly centreRing: string;
  /** The leather pouches under the pockets. */
  readonly pouch: string;
  /** The table the board rests on. */
  readonly table: Wood;
  readonly white: PieceColours;
  readonly black: PieceColours;
  readonly queen: PieceColours;
  readonly striker: PieceColours;
}

const IVORY: PieceColours = { body: '#f8f3e8', mark: '#9c7c4c' };
const EBONY: PieceColours = { body: '#1f1b18', mark: '#c8c0b4' };
const QUEEN: PieceColours = { body: '#b3122e', mark: '#e8c25a' };
const STRIKER: PieceColours = { body: '#f4eee0', mark: '#b08a3e' };

export const boardThemes: Readonly<Record<BoardThemeName, BoardTheme>> = {
  classic: {
    surface: { base: '#e8cf9e', grain: '#c39a5e', figure: 0.55 },
    rail: { base: '#5a2a17', grain: '#2c120a', figure: 0.8 },
    metal: '#c9a24a',
    ink: '#1d120c',
    inkSecondary: '#4a3222',
    accent: '#8b1a1a',
    accentSecondary: '#c0392b',
    centreRing: '#1f4a2a',
    pouch: '#2a1a12',
    table: { base: '#3a281c', grain: '#24170f', figure: 0.6 },
    white: IVORY,
    black: EBONY,
    queen: QUEEN,
    striker: STRIKER,
  },
  royal: {
    surface: { base: '#d9a066', grain: '#a86d3b', figure: 0.65 },
    rail: { base: '#4a1010', grain: '#220505', figure: 0.75 },
    metal: '#d4af37',
    ink: '#140a08',
    inkSecondary: '#3d1a12',
    accent: '#7a0019',
    accentSecondary: '#b22234',
    centreRing: '#1f2350',
    pouch: '#241210',
    table: { base: '#2e1d16', grain: '#1b100b', figure: 0.6 },
    white: IVORY,
    black: EBONY,
    queen: QUEEN,
    striker: STRIKER,
  },
  midnight: {
    surface: { base: '#22263b', grain: '#161929', figure: 0.5 },
    rail: { base: '#15151f', grain: '#07070c', figure: 0.6 },
    metal: '#b9b4a6',
    ink: '#a7acd6',
    inkSecondary: '#6d72a0',
    accent: '#8b5cf6',
    accentSecondary: '#c084fc',
    centreRing: '#4f7fbf',
    pouch: '#12131d',
    table: { base: '#1a1b24', grain: '#0e0f15', figure: 0.5 },
    // Dark coins would vanish on this board, so they turn sky blue.
    white: { body: '#f1f5f9', mark: '#64748b' },
    black: { body: '#7dd3fc', mark: '#0c4a6e' },
    queen: { body: '#d0245e', mark: '#f5d77a' },
    striker: { body: '#f4f1ea', mark: '#9a93b8' },
  },
  teak: {
    surface: { base: '#c99459', grain: '#93602f', figure: 0.7 },
    rail: { base: '#3f2c20', grain: '#1f150e', figure: 0.75 },
    metal: '#c27a45',
    ink: '#24160d',
    inkSecondary: '#553a24',
    accent: '#1f5f5b',
    accentSecondary: '#2f8f88',
    centreRing: '#7a2e12',
    pouch: '#2b1c12',
    table: { base: '#2f241c', grain: '#1c150f', figure: 0.6 },
    white: IVORY,
    black: EBONY,
    queen: QUEEN,
    striker: STRIKER,
  },
  tournament: {
    surface: { base: '#e3c995', grain: '#c4a46a', figure: 0.4 },
    rail: { base: '#1b1b1b', grain: '#2c2c2c', figure: 0.3 },
    metal: '#c3c7cc',
    ink: '#111111',
    inkSecondary: '#3a3a3a',
    accent: '#b91c1c',
    accentSecondary: '#dc2626',
    centreRing: '#111827',
    pouch: '#161616',
    table: { base: '#2b2622', grain: '#1a1714', figure: 0.5 },
    white: IVORY,
    black: EBONY,
    queen: QUEEN,
    striker: STRIKER,
  },
};

/** The order the Board button cycles through. */
/** The order themes are offered in. */
export const THEME_ORDER: readonly BoardThemeName[] = BOARD_THEMES;

/** A coin's colours on a board. */
export const coinColours = (type: CoinType, theme: BoardTheme): PieceColours => theme[type];

/** The colour `amount` of the way from `from` to `to` (both #rrggbb). */
export function mixColours(from: string, to: string, amount: number): string {
  const channel = (hex: string, offset: number) => parseInt(hex.slice(offset, offset + 2), 16);
  return `#${[1, 3, 5]
    .map((offset) => {
      const value = channel(from, offset) + (channel(to, offset) - channel(from, offset)) * amount;
      return Math.round(value).toString(16).padStart(2, '0');
    })
    .join('')}`;
}
