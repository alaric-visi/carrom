import { useSyncExternalStore } from 'react';
import { reducesMotion, usePreferences } from '../../state/preferences';

const QUERY = '(prefers-reduced-motion: reduce)';

const media = () =>
  typeof window !== 'undefined' && 'matchMedia' in window ? window.matchMedia(QUERY) : null;

/** Whether the player has asked their device for less motion. */
export const prefersReducedMotion = (): boolean => media()?.matches ?? false;

const subscribe = (onChange: () => void) => {
  const list = media();
  list?.addEventListener('change', onChange);
  return () => list?.removeEventListener('change', onChange);
};

/** Whether to hold back motion: the Motion setting, or the device's own when set to follow it. */
export function useReducedMotion(): boolean {
  const choice = usePreferences((preferences) => preferences.motion);
  const deviceAsks = useSyncExternalStore(subscribe, prefersReducedMotion, () => false);
  return reducesMotion(choice, deviceAsks);
}
