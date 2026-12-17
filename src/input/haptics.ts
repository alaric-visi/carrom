import type { PhysicsEvent } from '../game/physics/world';

/**
 * Short vibrations for touch play, on phones that support them (Android
 * browsers; iOS Safari doesn't). Off with the sound until the settings sheet
 * gives haptics a switch of their own.
 */
export interface Haptics {
  setEnabled(enabled: boolean): void;
  /** The pull is now long enough to shoot. */
  armed(): void;
  /** A shot, stronger the harder it was hit (power 0-1). */
  shot(power: number): void;
  /** What happened on the board this frame. */
  play(events: readonly PhysicsEvent[]): void;
}

export function createHaptics(vibrate: ((pattern: number) => boolean) | null): Haptics {
  let enabled = true;
  const buzz = (milliseconds: number) => {
    if (!enabled || !vibrate) return;
    try {
      vibrate(milliseconds);
    } catch {
      // Some browsers refuse before the page has been touched; that's fine.
    }
  };
  return {
    setEnabled: (value) => {
      enabled = value;
    },
    armed: () => {
      buzz(8);
    },
    shot: (power) => {
      buzz(Math.round(12 + 28 * Math.min(Math.max(power, 0), 1)));
    },
    play: (events) => {
      if (events.some((event) => event.type === 'pocketed')) buzz(18);
    },
  };
}

export const haptics = createHaptics(
  typeof navigator !== 'undefined' && 'vibrate' in navigator
    ? (pattern) => navigator.vibrate(pattern)
    : null,
);
