import { useFrame } from '@react-three/fiber';
import { useLayoutEffect, useMemo, useRef } from 'react';
import { DoubleSide, LatheGeometry, Matrix4, Vector2, type InstancedMesh } from 'three';
import { drops } from '../effects';
import type { BoardTheme } from '../themes';
import { POCKET_POSITIONS } from './geometry';

/** A leather pouch hanging under a pocket hole, from its bottom up to the rim. */
const POUCH_PROFILE = [
  [0, -0.21],
  [0.09, -0.2],
  [0.18, -0.17],
  [0.26, -0.11],
  [0.3, -0.04],
  [0.315, 0],
].map(([x, y]) => new Vector2(x, y));

/** How much deeper, and a little wider, a pouch sags when a piece lands in it. */
const SAG = 0.35;
const SWELL = 0.06;
const place = new Matrix4();

/** The four pocket pouches, in one draw call. Each sags briefly as a piece lands in it. */
export const Pouches = ({ theme }: { theme: BoardTheme }) => {
  const mesh = useRef<InstancedMesh>(null);
  const geometry = useMemo(() => new LatheGeometry(POUCH_PROFILE, 24), []);
  useLayoutEffect(() => () => geometry.dispose(), [geometry]);

  useFrame(({ clock }) => {
    if (!mesh.current) return;
    POCKET_POSITIONS.forEach(([x, , z], i) => {
      const bulge = drops.bulge(i, clock.elapsedTime);
      const wide = 1 + SWELL * bulge;
      mesh.current?.setMatrixAt(
        i,
        place.makeScale(wide, 1 + SAG * bulge, wide).setPosition(x, 0, z),
      );
    });
    mesh.current.instanceMatrix.needsUpdate = true;
  });

  return (
    <instancedMesh
      ref={mesh}
      args={[geometry, undefined, POCKET_POSITIONS.length]}
      frustumCulled={false}
    >
      <meshStandardMaterial color={theme.pouch} roughness={0.85} side={DoubleSide} />
    </instancedMesh>
  );
};
