import { useStore } from 'zustand';
import { createStore } from 'zustand/vanilla';
import type { RuleSet } from '../game/rules/board';
import { DEFAULT_SETTINGS, type AimAssist, type GameSettings } from './settings';

export const BOARD_THEMES = ['classic', 'royal', 'midnight', 'teak', 'tournament'] as const;
export type BoardThemeName = (typeof BOARD_THEMES)[number];

export const QUALITY_CHOICES = ['auto', 'high', 'medium', 'low'] as const;
export type QualityChoice = (typeof QUALITY_CHOICES)[number];

export const UI_THEMES = ['system', 'light', 'dark'] as const;
/** Light and dark UI, which also set the room: a bright day or a lamp-lit evening. */
export type UiTheme = (typeof UI_THEMES)[number];

export const MOTION_CHOICES = ['system', 'reduce', 'full'] as const;
/** Follow the device's reduced-motion setting, or override it. */
export type MotionChoice = (typeof MOTION_CHOICES)[number];

export const CAMERA_MODES = ['follow', 'fixed', 'overhead'] as const;
/**
 * Follow: the view swings round behind whoever is to shoot. Fixed: it stays
 * behind player 1. Overhead: follows the turn, looking straight down.
 */
export type CameraMode = (typeof CAMERA_MODES)[number];

export const HANDS = ['right', 'left'] as const;
/** Which side of the screen the striker slider and status panel sit on. */
export type Hand = (typeof HANDS)[number];

export const AIM_ASSISTS = ['full', 'basic', 'off'] as const satisfies readonly AimAssist[];

/** How the player likes the game, kept on this device. */
export interface Preferences {
  readonly sound: boolean;
  /** Sound effects volume, from 0 to 1. */
  readonly volume: number;
  readonly haptics: boolean;
  readonly quality: QualityChoice;
  readonly boardTheme: BoardThemeName;
  readonly uiTheme: UiTheme;
  readonly motion: MotionChoice;
  readonly camera: CameraMode;
  readonly hand: Hand;
  readonly aimAssist: AimAssist;
  /** The lesson has been finished or skipped, so the title screen stops offering it first. */
  readonly lessonSeen: boolean;
  /** When something goes wrong, tell the game server what (never who), so it can be fixed. */
  readonly errorReports: boolean;
  /** How the last game was set up, offered again next time. */
  readonly lastGame: GameSettings;
}

export const DEFAULT_PREFERENCES: Preferences = {
  sound: true,
  volume: 0.8,
  haptics: true,
  quality: 'auto',
  boardTheme: 'classic',
  uiTheme: 'system',
  motion: 'system',
  camera: 'follow',
  hand: 'right',
  aimAssist: 'full',
  lessonSeen: false,
  errorReports: true,
  lastGame: DEFAULT_SETTINGS,
};

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

/** `value` if it's one of `allowed`, otherwise the fallback. */
function oneOf<T>(value: unknown, allowed: readonly T[], fallback: T): T {
  return allowed.find((option) => option === value) ?? fallback;
}

const flag = (value: unknown, fallback: boolean): boolean =>
  typeof value === 'boolean' ? value : fallback;

function parseGame(value: unknown): GameSettings {
  if (!isRecord(value)) return DEFAULT_SETTINGS;
  const fallback = DEFAULT_SETTINGS;
  return {
    mode: oneOf(value.mode, ['pass-and-play', 'computer', 'practice'] as const, fallback.mode),
    difficulty: oneOf(value.difficulty, ['easy', 'medium', 'hard'] as const, fallback.difficulty),
    rules: oneOf<RuleSet>(value.rules, ['casual', 'standard'], fallback.rules),
    target: oneOf(value.target, [null, 25, 29] as const, fallback.target),
    shotClock: oneOf(value.shotClock, [null, 15, 30] as const, fallback.shotClock),
    // Online games aren't saved as the last game, so the seat is always the first.
    seat: 1,
  };
}

/**
 * Saved preferences, checked field by field: anything missing, malformed or
 * from another version takes its value from `fallback`.
 */
export function parsePreferences(
  value: unknown,
  fallback: Preferences = DEFAULT_PREFERENCES,
): Preferences {
  if (!isRecord(value)) return fallback;
  const volume = value.volume;
  return {
    sound: flag(value.sound, fallback.sound),
    volume: typeof volume === 'number' && volume >= 0 && volume <= 1 ? volume : fallback.volume,
    haptics: flag(value.haptics, fallback.haptics),
    quality: oneOf(value.quality, QUALITY_CHOICES, fallback.quality),
    boardTheme: oneOf(value.boardTheme, BOARD_THEMES, fallback.boardTheme),
    uiTheme: oneOf(value.uiTheme, UI_THEMES, fallback.uiTheme),
    motion: oneOf(value.motion, MOTION_CHOICES, fallback.motion),
    camera: oneOf(value.camera, CAMERA_MODES, fallback.camera),
    hand: oneOf(value.hand, HANDS, fallback.hand),
    aimAssist: oneOf(value.aimAssist, AIM_ASSISTS, fallback.aimAssist),
    lessonSeen: flag(value.lessonSeen, fallback.lessonSeen),
    errorReports: flag(value.errorReports, fallback.errorReports),
    lastGame: 'lastGame' in value ? parseGame(value.lastGame) : fallback.lastGame,
  };
}

/** Whether to hold back motion, given the setting and the device's own preference. */
export const reducesMotion = (motion: MotionChoice, deviceAsks: boolean): boolean =>
  motion === 'reduce' || (motion === 'system' && deviceAsks);

/** The player's preferences. The app loads and saves them (src/app/preferences.ts). */
export const preferencesStore = createStore<Preferences>()(() => DEFAULT_PREFERENCES);

export const setPreferences = (changes: Partial<Preferences>): void => {
  preferencesStore.setState(changes);
};

/** Reads part of the preferences in a component, re-rendering only when that part changes. */
export const usePreferences = <T>(selector: (preferences: Preferences) => T): T =>
  useStore(preferencesStore, selector);
