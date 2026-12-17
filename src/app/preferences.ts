import { useSyncExternalStore } from 'react';
import { audio } from '../audio/audioEngine';
import { haptics } from '../input/haptics';
import { prefersReducedMotion } from '../render/effects/motion';
import { gameStore } from '../state/gameStore';
import {
  DEFAULT_PREFERENCES,
  UI_THEMES,
  parsePreferences,
  preferencesStore,
  reducesMotion,
  usePreferences,
  type Preferences,
  type UiTheme,
} from '../state/preferences';
import { readJson, readSetting, writeSetting } from './storage';

const KEY = 'carrom-preferences';
/** Kept apart, and read by public/theme-init.js before the page first paints. */
const THEME_KEY = 'carrom-theme';
/** Where the sound switch was saved before there were preferences. */
const OLD_SOUND_KEY = 'carrom-sound';

const DARK_QUERY = '(prefers-color-scheme: dark)';
const darkMedia = () =>
  typeof window !== 'undefined' && 'matchMedia' in window ? window.matchMedia(DARK_QUERY) : null;
const deviceIsDark = (): boolean => darkMedia()?.matches ?? false;

/** Whether the UI (and the room) is dark, given the setting and the device's own theme. */
export const isDarkTheme = (theme: UiTheme, deviceDark: boolean): boolean =>
  theme === 'dark' || (theme === 'system' && deviceDark);

/** The saved preferences, or the defaults for anything missing or unreadable. */
export function loadPreferences(): Preferences {
  const fallback: Preferences = {
    ...DEFAULT_PREFERENCES,
    sound: readSetting(OLD_SOUND_KEY, ['on', 'off'], 'on') === 'on',
    uiTheme: readSetting(THEME_KEY, UI_THEMES, 'system'),
  };
  const saved = parsePreferences(
    readJson(KEY, (value) => value),
    fallback,
  );
  // The UI theme lives under its own key only.
  return { ...saved, uiTheme: fallback.uiTheme };
}

export function savePreferences(preferences: Preferences): void {
  const { uiTheme, ...rest } = preferences;
  writeSetting(KEY, JSON.stringify(rest));
  writeSetting(THEME_KEY, uiTheme);
}

/** Makes the page, the sound and the game follow the preferences. */
function apply(preferences: Preferences): void {
  audio.setMuted(!preferences.sound);
  audio.setVolume(preferences.volume);
  haptics.setEnabled(preferences.haptics);
  const reduced = reducesMotion(preferences.motion, prefersReducedMotion());
  gameStore.getState().setCelebrations(!reduced);
  const root = document.documentElement;
  root.classList.toggle('dark', isDarkTheme(preferences.uiTheme, deviceIsDark()));
  root.classList.toggle('reduce-motion', reduced);
  root.dataset.hand = preferences.hand;
}

/**
 * Loads the saved preferences, then keeps the page in step with them and saves
 * every change. Also follows the device's own dark and reduced-motion
 * settings while the preferences say to. Returns a function that stops it.
 */
export function startPreferences(): () => void {
  preferencesStore.setState(loadPreferences(), true);
  apply(preferencesStore.getState());
  const unsubscribe = preferencesStore.subscribe((preferences) => {
    savePreferences(preferences);
    apply(preferences);
  });
  const follow = () => {
    apply(preferencesStore.getState());
  };
  const dark = darkMedia();
  const motion =
    'matchMedia' in window ? window.matchMedia('(prefers-reduced-motion: reduce)') : null;
  dark?.addEventListener('change', follow);
  motion?.addEventListener('change', follow);
  return () => {
    unsubscribe();
    dark?.removeEventListener('change', follow);
    motion?.removeEventListener('change', follow);
  };
}

const subscribeDark = (onChange: () => void) => {
  const media = darkMedia();
  media?.addEventListener('change', onChange);
  return () => media?.removeEventListener('change', onChange);
};

/** Whether the UI is dark right now, following the device when set to. */
export function useIsDark(): boolean {
  const theme = usePreferences((preferences) => preferences.uiTheme);
  const deviceDark = useSyncExternalStore(subscribeDark, deviceIsDark, () => false);
  return isDarkTheme(theme, deviceDark);
}
