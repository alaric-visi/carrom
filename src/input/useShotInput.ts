import type { ThreeEvent } from '@react-three/fiber';
import { useRef } from 'react';
import { Plane, Vector3 } from 'three';
import { audio } from '../audio/audioEngine';
import { COIN_Y } from '../game/constants';
import { STRIKER_ID } from '../game/layout';
import { isShot } from '../game/shot';
import { getBody } from '../game/physics/world';
import type { Vec2 } from '../game/types';
import { gameStore } from '../state/gameStore';
import { playsHere } from '../state/settings';
import { IDLE, nextGesture, type Gesture, type GestureInput } from './gesture';
import { haptics } from './haptics';

/** Pointer input is read where the pointer's ray meets this horizontal plane. */
const INPUT_PLANE = new Plane(new Vector3(0, 1, 0), -COIN_Y);

/**
 * The board point under the pointer. Taken from the pointer's current ray, not
 * the hit point, which stays frozen at the press while the pointer is captured.
 */
function boardPointOf(event: ThreeEvent<PointerEvent>): Vec2 | null {
  const hit = event.ray.intersectPlane(INPUT_PLANE, new Vector3());
  return hit ? { x: hit.x, z: hit.z } : null;
}

/**
 * Routes this pointer's events to the board until release, even off the board
 * or the canvas. The React Three Fiber event target is a capture handle at
 * runtime, though typed as a plain DOM event target.
 */
function capturePointer(event: ThreeEvent<PointerEvent>) {
  const target = event.target as Partial<Pick<Element, 'setPointerCapture'>> | null;
  try {
    target?.setPointerCapture?.(event.pointerId);
  } catch {
    // The browser refuses if the pointer is already gone. The drag still works
    // for as long as the pointer stays over the board.
  }
}

/** Pointer handlers for the board: drag sideways to slide the striker, pull back to aim, release to shoot. */
export function useShotInput() {
  const gesture = useRef<Gesture>(IDLE);

  // The turn a gesture began on. If the turn moves on mid-gesture (the shot
  // clock ran out, say), the rest of the gesture is ignored.
  const turn = useRef<number | null>(null);

  const handle = (input: GestureInput, event?: ThreeEvent<PointerEvent>) => {
    if (turn.current !== null && turn.current !== gameStore.getState().turnId) {
      gesture.current = IDLE;
      turn.current = null;
      if (input.type !== 'down') return;
    }
    const { gesture: next, command } = nextGesture(gesture.current, input);
    gesture.current = next;
    turn.current = next.kind === 'idle' ? null : gameStore.getState().turnId;
    if (!command) return;

    const game = gameStore.getState();
    switch (command.type) {
      case 'grab':
        if (event) capturePointer(event);
        audio.unlock();
        break;
      case 'slide':
        game.slideStriker(command.x);
        break;
      case 'aim': {
        const before = game.phase.kind === 'aiming' && isShot(game.phase.pull);
        game.aim(command.pull);
        const { phase } = gameStore.getState();
        if (!before && phase.kind === 'aiming' && isShot(phase.pull)) haptics.armed();
        break;
      }
      case 'shoot': {
        const power = game.shoot();
        if (power > 0) {
          audio.strike(power);
          haptics.shot(power);
        }
        break;
      }
      case 'cancel':
        game.cancelAim();
        break;
    }
  };

  return {
    onPointerDown: (event: ThreeEvent<PointerEvent>) => {
      event.stopPropagation();
      const point = boardPointOf(event);
      if (!point) return;
      const { phase, world, settings, board } = gameStore.getState();
      const striker = getBody(world, STRIKER_ID);
      const canPlay = phase.kind === 'placing' && playsHere(settings, board.turn);
      handle({ type: 'down', point, striker: { x: striker.x, z: striker.z }, canPlay }, event);
    },
    onPointerMove: (event: ThreeEvent<PointerEvent>) => {
      event.stopPropagation();
      const point = boardPointOf(event);
      if (point) handle({ type: 'move', point, time: event.timeStamp });
    },
    onPointerUp: () => {
      handle({ type: 'up' });
    },
    onPointerCancel: () => {
      handle({ type: 'cancel' });
    },
  };
}
