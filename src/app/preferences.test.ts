import { afterEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_PREFERENCES } from '../state/preferences';
import { isDarkTheme, loadPreferences, savePreferences } from './preferences';

const stubStorage = (items: Record<string, string>) => {
  vi.stubGlobal('localStorage', {
    getItem: (key: string) => items[key] ?? null,
    setItem: (key: string, value: string) => {
      items[key] = value;
    },
  });
  return items;
};

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('isDarkTheme', () => {
  it.each([
    ['dark', false, true],
    ['light', true, false],
    ['system', true, true],
    ['system', false, false],
  ] as const)('%s on a device that is dark: %s → %s', (theme, deviceDark, expected) => {
    expect(isDarkTheme(theme, deviceDark)).toBe(expected);
  });
});

describe('saved preferences', () => {
  it('keeps the colours under their own key, for the script that runs before the page paints', () => {
    const items = stubStorage({});
    savePreferences({ ...DEFAULT_PREFERENCES, uiTheme: 'dark', hand: 'left' });
    expect(items['carrom-theme']).toBe('dark');
    expect(JSON.parse(items['carrom-preferences'] ?? '')).not.toHaveProperty('uiTheme');
    expect(loadPreferences()).toEqual({ ...DEFAULT_PREFERENCES, uiTheme: 'dark', hand: 'left' });
  });

  it('starts from the defaults, keeping the sound and colours chosen before preferences existed', () => {
    stubStorage({ 'carrom-sound': 'off', 'carrom-theme': 'light' });
    expect(loadPreferences()).toEqual({ ...DEFAULT_PREFERENCES, sound: false, uiTheme: 'light' });
  });

  it('ignores saved preferences that are not JSON', () => {
    stubStorage({ 'carrom-preferences': '{oops' });
    expect(loadPreferences()).toEqual(DEFAULT_PREFERENCES);
  });
});
