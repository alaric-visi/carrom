import { MAX_PULL } from '../game/constants';
import { shotPower } from '../game/shot';
import type { Vec2 } from '../game/types';

/**
 * Keyboard play, as pure functions so it can be tested without a browser.
 * Directions are as seen on screen: right is right from where the camera
 * sits, so a player sees the striker move the way the arrow points.
 */

/** How far the arrows move the striker, in board units; Shift for small steps. */
export const SLIDE_STEP = 0.05;
export const FINE_SLIDE_STEP = 0.01;
/** How far A and D turn the aim, in radians (2° and 0.5°). */
export const TURN_STEP = Math.PI / 90;
export const FINE_TURN_STEP = Math.PI / 360;
/** How much the up and down arrows change the power. */
export const POWER_STEP = 0.05;
/** Holding Space builds power at this much a second, from nothing to full in 1.25 s. */
export const CHARGE_RATE = 0.8;

/** A keyboard aim: `angle` in radians from straight up the board (positive to the right), `power` from 0 to 1. */
export interface KeyAim {
  readonly angle: number;
  readonly power: number;
}

/** Where a keyboard aim starts: straight up the board at half power, so the guide shows at once. */
export const START_AIM: KeyAim = { angle: 0, power: 0.5 };

export type KeyCommand =
  | { readonly type: 'slide'; readonly by: number }
  | { readonly type: 'turn'; readonly by: number }
  | { readonly type: 'power'; readonly by: number }
  /** Start building power (Space held down). */
  | { readonly type: 'charge' }
  | { readonly type: 'shoot' }
  /** Cancel an aim, or pause when there's none. */
  | { readonly type: 'escape' }
  | { readonly type: 'pause' };

/**
 * The command for a key, by its physical position (`KeyboardEvent.code`), so
 * A and D sit in the same place on any layout.
 */
export function commandFor(code: string, shift: boolean): KeyCommand | null {
  const slide = shift ? FINE_SLIDE_STEP : SLIDE_STEP;
  const turn = shift ? FINE_TURN_STEP : TURN_STEP;
  switch (code) {
    case 'ArrowLeft':
      return { type: 'slide', by: -slide };
    case 'ArrowRight':
      return { type: 'slide', by: slide };
    case 'KeyA':
      return { type: 'turn', by: -turn };
    case 'KeyD':
      return { type: 'turn', by: turn };
    case 'ArrowUp':
    case 'KeyW':
      return { type: 'power', by: POWER_STEP };
    case 'ArrowDown':
    case 'KeyS':
      return { type: 'power', by: -POWER_STEP };
    case 'Space':
      return { type: 'charge' };
    case 'Enter':
    case 'NumpadEnter':
      return { type: 'shoot' };
    case 'Escape':
      return { type: 'escape' };
    case 'KeyP':
      return { type: 'pause' };
    default:
      return null;
  }
}

/** The angle, kept within half a turn either way. */
const wrapped = (angle: number) => Math.atan2(Math.sin(angle), Math.cos(angle));

export const turned = (aim: KeyAim, by: number): KeyAim => ({
  ...aim,
  angle: wrapped(aim.angle + by),
});

export const powered = (aim: KeyAim, by: number): KeyAim => ({
  ...aim,
  power: Math.min(Math.max(aim.power + by, 0), 1),
});

/**
 * The pull (which points the way the shot goes) for a keyboard aim, seen from
 * player 1's side (`side` 1, looking up the board towards -z) or player 2's (-1).
 */
export function pullFor(aim: KeyAim, side: 1 | -1): Vec2 {
  const length = aim.power * MAX_PULL;
  return {
    x: side * Math.sin(aim.angle) * length,
    z: -side * Math.cos(aim.angle) * length,
  };
}

/** The keyboard aim for a pull made some other way (by pointer, say), so the keys carry on from it. */
export function aimFromPull(pull: Vec2, side: 1 | -1): KeyAim {
  const power = shotPower(pull);
  if (power === 0) return START_AIM;
  return { angle: Math.atan2(side * pull.x, -side * pull.z), power };
}
