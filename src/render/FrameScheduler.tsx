import { useFrame, useThree } from '@react-three/fiber';
import { useEffect, useRef } from 'react';
import { gameStore, isMoving } from '../state/gameStore';
import { judgeTier, type QualityTier } from './quality';

const moving = () => isMoving(gameStore.getState());

/**
 * The canvas only draws when asked (`frameloop="demand"`), so an idle board
 * costs nothing. This asks for a frame whenever the game changes; the physics
 * and the camera ask for more while they're moving.
 */
export const FrameScheduler = () => {
  const invalidate = useThree((state) => state.invalidate);
  useEffect(
    () =>
      gameStore.subscribe(() => {
        invalidate();
      }),
    [invalidate],
  );
  return null;
};

/** Watches the frame rate while pieces move and steps quality down if it's too slow. */
export const QualityGovernor = ({
  tier,
  onChange,
}: {
  tier: QualityTier;
  onChange: (tier: QualityTier) => void;
}) => {
  const frames = useRef<number[] | null>(null);
  useFrame((_, delta) => {
    if (!moving()) {
      frames.current = null;
      return;
    }
    // The first frame of a movement spans the idle time before it: skip it.
    if (frames.current === null) {
      frames.current = [];
      return;
    }
    frames.current.push(delta);
    const next = judgeTier(tier, frames.current);
    if (next === null) return;
    frames.current = [];
    if (next !== tier) onChange(next);
  });
  return null;
};
