import { MAX_PULL } from '../game/constants';
import type { Vec2 } from '../game/types';

/** How far the pointer must move before the gesture counts as a slide or an aim. */
export const DECIDE_DISTANCE = 0.05;
/** A drag is a slide when it is this much more sideways than forwards or back. */
export const SLIDE_RATIO = 1.5;
/** Below this pointer speed, in board units a second, the aim turns slowly for fine adjustment... */
export const PRECISION_SPEED = 0.4;
/** ...at this fraction of the pointer's movement. */
export const PRECISION_GAIN = 0.3;
/** A pause longer than this, in milliseconds, counts as only this long when measuring speed. */
const LONGEST_GAP_MS = 100;

/** What the pointer is doing to the striker. Board coordinates throughout; times in milliseconds. */
export type Gesture =
  | { readonly kind: 'idle' }
  /** Pressed; not yet clear whether this is a slide or an aim. */
  | { readonly kind: 'pressed'; readonly start: Vec2; readonly striker: Vec2 }
  | { readonly kind: 'sliding'; readonly start: Vec2; readonly striker: Vec2 }
  | {
      readonly kind: 'aiming';
      readonly pull: Vec2;
      /** Where the pointer was last, and when. */
      readonly last: Vec2;
      readonly time: number;
    };

export type GestureInput =
  | {
      readonly type: 'down';
      readonly point: Vec2;
      readonly striker: Vec2;
      readonly canPlay: boolean;
    }
  | { readonly type: 'move'; readonly point: Vec2; readonly time: number }
  | { readonly type: 'up' }
  | { readonly type: 'cancel' };

export type GestureCommand =
  /** Start following this pointer, even off the board. */
  | { readonly type: 'grab' }
  | { readonly type: 'slide'; readonly x: number }
  | { readonly type: 'aim'; readonly pull: Vec2 }
  | { readonly type: 'shoot' }
  | { readonly type: 'cancel' };

export const IDLE: Gesture = { kind: 'idle' };

const limited = (pull: Vec2): Vec2 => {
  const length = Math.hypot(pull.x, pull.z);
  const scale = length > MAX_PULL ? MAX_PULL / length : 1;
  return { x: pull.x * scale, z: pull.z * scale };
};

/** The aim after the pointer moves from `gesture.last` to `point`: slower when the pointer is. */
function pulled(gesture: Extract<Gesture, { kind: 'aiming' }>, point: Vec2, time: number): Vec2 {
  const dx = point.x - gesture.last.x;
  const dz = point.z - gesture.last.z;
  const gap = Math.min(Math.max(time - gesture.time, 1), LONGEST_GAP_MS) / 1000;
  const gain = Math.hypot(dx, dz) / gap < PRECISION_SPEED ? PRECISION_GAIN : 1;
  return limited({ x: gesture.pull.x - dx * gain, z: gesture.pull.z - dz * gain });
}

/**
 * The gesture state machine. Press anywhere, then drag sideways to slide the
 * striker along the baseline, or back to aim, like drawing a catapult: the
 * aim is the drag from where the press began, so a finger never has to cover
 * the striker. Moving slowly turns the aim slowly. Release to shoot, or let go
 * near where you started to cancel. Pure, so it can be tested without a browser.
 */
export function nextGesture(
  gesture: Gesture,
  input: GestureInput,
): { gesture: Gesture; command: GestureCommand | null } {
  switch (input.type) {
    case 'down': {
      if (gesture.kind !== 'idle' || !input.canPlay) return { gesture, command: null };
      return {
        gesture: { kind: 'pressed', start: input.point, striker: input.striker },
        command: { type: 'grab' },
      };
    }

    case 'move': {
      const { point, time } = input;
      if (gesture.kind === 'pressed') {
        const dx = point.x - gesture.start.x;
        const dz = point.z - gesture.start.z;
        if (Math.max(Math.abs(dx), Math.abs(dz)) <= DECIDE_DISTANCE) {
          return { gesture, command: null };
        }
        if (Math.abs(dx) > Math.abs(dz) * SLIDE_RATIO) {
          const sliding = { ...gesture, kind: 'sliding' } as const;
          return { gesture: sliding, command: { type: 'slide', x: gesture.striker.x + dx } };
        }
        const pull = limited({ x: -dx, z: -dz });
        return {
          gesture: { kind: 'aiming', pull, last: point, time },
          command: { type: 'aim', pull },
        };
      }
      if (gesture.kind === 'sliding') {
        return {
          gesture,
          command: { type: 'slide', x: gesture.striker.x + point.x - gesture.start.x },
        };
      }
      if (gesture.kind === 'aiming') {
        const pull = pulled(gesture, point, time);
        return { gesture: { ...gesture, pull, last: point, time }, command: { type: 'aim', pull } };
      }
      return { gesture, command: null };
    }

    case 'up':
      return { gesture: IDLE, command: gesture.kind === 'aiming' ? { type: 'shoot' } : null };

    case 'cancel':
      return { gesture: IDLE, command: gesture.kind === 'aiming' ? { type: 'cancel' } : null };
  }
}
