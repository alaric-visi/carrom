import { useThree } from '@react-three/fiber';
import { useEffect, useLayoutEffect, useMemo } from 'react';
import { BufferAttribute, RingGeometry } from 'three';
import { STRIKER_RADIUS, SURFACE_HEIGHT } from '../game/constants';
import { STRIKER_ID } from '../game/layout';
import { getBody } from '../game/physics/world';
import { gameStore, useGame } from '../state/gameStore';
import { paintRing } from './powerFill';
import { Showable } from './Showable';

const INNER = STRIKER_RADIUS + 0.03;
const OUTER = STRIKER_RADIUS + 0.075;
const SEGMENTS = 64;

/**
 * A ring round the striker while it's drawn back, filling with the shot's
 * power. One draw call, and only while aiming.
 */
export const PowerRing = () => {
  const pull = useGame((state) => (state.phase.kind === 'aiming' ? state.phase.pull : null));

  const geometry = useMemo(() => {
    const ring = new RingGeometry(INNER, OUTER, SEGMENTS, 1).rotateX(-Math.PI / 2);
    const count = ring.getAttribute('position').count;
    ring.setAttribute('color', new BufferAttribute(new Float32Array(count * 3), 3));
    return ring;
  }, []);
  useEffect(() => () => geometry.dispose(), [geometry]);

  const invalidate = useThree((state) => state.invalidate);
  // Before the frame is drawn, so the ring never shows the last pull's fill.
  useLayoutEffect(() => {
    if (!pull) return;
    paintRing(geometry, pull);
    invalidate();
  }, [pull, geometry, invalidate]);

  // The striker can't move while it's drawn back.
  const striker = pull ? getBody(gameStore.getState().world, STRIKER_ID) : null;

  return (
    <Showable
      shown={pull !== null}
      position={[striker?.x ?? 0, SURFACE_HEIGHT + 0.012, striker?.z ?? 0]}
    >
      <primitive object={geometry} attach="geometry" />
      <meshBasicMaterial vertexColors toneMapped={false} />
    </Showable>
  );
};
