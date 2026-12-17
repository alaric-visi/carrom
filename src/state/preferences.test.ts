import { describe, expect, it } from 'vitest';
import { DEFAULT_SETTINGS } from './settings';
import {
  DEFAULT_PREFERENCES,
  parsePreferences,
  preferencesStore,
  reducesMotion,
  setPreferences,
} from './preferences';

describe('parsePreferences', () => {
  it('reads back what was saved', () => {
    const saved = {
      ...DEFAULT_PREFERENCES,
      sound: false,
      volume: 0.3,
      boardTheme: 'teak',
      hand: 'left',
      camera: 'overhead',
      lessonSeen: true,
      errorReports: false,
      lastGame: { ...DEFAULT_SETTINGS, mode: 'computer', difficulty: 'hard' },
    };
    expect(parsePreferences(JSON.parse(JSON.stringify(saved)))).toEqual(saved);
  });

  it.each([null, 'on', 42, []])('uses the fallback for anything but an object (%j)', (value) => {
    expect(parsePreferences(value)).toBe(DEFAULT_PREFERENCES);
  });

  it('replaces each bad field with its fallback, keeping the good ones', () => {
    const parsed = parsePreferences({
      sound: 'yes',
      volume: 4,
      quality: 'ultra',
      boardTheme: '<script>',
      hand: 'left',
      lastGame: { mode: 'online', rules: 'standard', target: 100 },
    });
    expect(parsed).toEqual({
      ...DEFAULT_PREFERENCES,
      hand: 'left',
      lastGame: { ...DEFAULT_SETTINGS, rules: 'standard' },
    });
  });

  it('takes missing fields from the fallback it is given', () => {
    const fallback = { ...DEFAULT_PREFERENCES, sound: false };
    expect(parsePreferences({ volume: 0.5 }, fallback)).toEqual({ ...fallback, volume: 0.5 });
  });
});

describe('reducesMotion', () => {
  it.each([
    ['system', false, false],
    ['system', true, true],
    ['reduce', false, true],
    ['full', true, false],
  ] as const)('%s with the device asking: %s → %s', (motion, deviceAsks, expected) => {
    expect(reducesMotion(motion, deviceAsks)).toBe(expected);
  });
});

describe('setPreferences', () => {
  it('changes only what it is given', () => {
    setPreferences({ hand: 'left' });
    expect(preferencesStore.getState()).toEqual({ ...DEFAULT_PREFERENCES, hand: 'left' });
    preferencesStore.setState(DEFAULT_PREFERENCES, true);
  });
});
