import { useFrame } from '@react-three/fiber';
import { useEffect, useRef } from 'react';
import { audio } from '../audio/audioEngine';
import { haptics } from '../input/haptics';
import { gameStore, isMoving, useGame } from '../state/gameStore';
import { clearEffects, effectsActive, playEffects } from './effects';
import { useReducedMotion } from './effects/motion';
import { useQuality } from './look/quality';

/** Runs before the default (0) frame callbacks, so pieces are drawn where physics just put them. */
const BEFORE_DRAWING = -1;
/** The first frame after the board was still spans the idle time; only this much of it is simulated. */
const FIRST_FRAME = 1 / 60;

const moving = () => isMoving(gameStore.getState());

/**
 * Steps the physics each frame, plays the sounds, buzzes and effects of what
 * happened, and keeps frames coming while pieces move or effects play out.
 */
export const PhysicsDriver = () => {
  const wasMoving = useRef(false);
  const { particles } = useQuality();
  const reducedMotion = useReducedMotion();
  const gameId = useGame((state) => state.gameId);
  useEffect(() => {
    clearEffects();
  }, [gameId]);

  useFrame(({ invalidate, clock }, delta) => {
    const events = gameStore
      .getState()
      .simulate(wasMoving.current ? delta : Math.min(delta, FIRST_FRAME));
    if (events.length > 0) {
      audio.play(events);
      haptics.play(events);
    }
    const time = clock.elapsedTime;
    wasMoving.current = moving();
    if (wasMoving.current || events.length > 0) {
      playEffects(events, gameStore.getState().world, time, { particles, reducedMotion });
    }
    if (wasMoving.current || effectsActive(time)) invalidate();
  }, BEFORE_DRAWING);
  return null;
};
