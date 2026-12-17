import { useFrame } from '@react-three/fiber';
import { useEffect, useMemo, useRef } from 'react';
import { Matrix4, type InstancedMesh } from 'three';
import { PHYSICS_STEP, SURFACE_HEIGHT } from '../game/constants';
import { drawPosition } from '../game/physics/world';
import { gameStore } from '../state/gameStore';
import { flatQuad, spotTexture } from './look/textures';
import { HIDDEN } from './piecePose';

/** Just above the markings, so the shadows lie over them. */
const SHADOW_Y = SURFACE_HEIGHT + 0.007;
/** Shadows spread a little wider than the piece. */
const SPREAD = 2.5;
const place = new Matrix4();

/**
 * Soft shadows right under each piece, where it touches the board. They
 * ground the pieces on every tier, shadow map or not, for one draw call.
 */
export const ContactShadows = () => {
  const mesh = useRef<InstancedMesh>(null);
  const texture = useMemo(() => spotTexture('black'), []);
  const quad = useMemo(() => flatQuad(), []);
  useEffect(
    () => () => {
      texture.dispose();
      quad.dispose();
    },
    [texture, quad],
  );
  const count = gameStore.getState().world.bodies.length;

  useFrame(() => {
    if (!mesh.current) return;
    const { world } = gameStore.getState();
    const alpha = world.accumulator / PHYSICS_STEP;
    world.bodies.forEach((body, i) => {
      if (body.pocketed) {
        mesh.current?.setMatrixAt(i, HIDDEN);
        return;
      }
      const { x, z } = drawPosition(body, alpha);
      const size = body.radius * SPREAD;
      mesh.current?.setMatrixAt(i, place.makeScale(size, 1, size).setPosition(x, SHADOW_Y, z));
    });
    mesh.current.instanceMatrix.needsUpdate = true;
  });

  return (
    <instancedMesh ref={mesh} args={[quad, undefined, count]} frustumCulled={false}>
      <meshBasicMaterial map={texture} transparent opacity={0.55} depthWrite={false} />
    </instancedMesh>
  );
};
