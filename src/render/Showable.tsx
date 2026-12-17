import { useThree, type ThreeElements } from '@react-three/fiber';
import { useLayoutEffect, useRef } from 'react';
import type { InstancedMesh } from 'three';

/**
 * A mesh that costs no draw call while hidden, yet has its shader compiled
 * with the rest of the scene so it appears without a stall. It's a one-off
 * instanced mesh, and three.js skips drawing instanced meshes with no
 * instances but still prepares them.
 */
export const Showable = ({
  shown,
  ...props
}: { shown: boolean } & Omit<ThreeElements['instancedMesh'], 'args' | 'ref'>) => {
  const mesh = useRef<InstancedMesh>(null);
  const invalidate = useThree((state) => state.invalidate);
  useLayoutEffect(() => {
    if (!mesh.current) return;
    mesh.current.count = shown ? 1 : 0;
    invalidate();
  }, [shown, invalidate]);
  return (
    <instancedMesh ref={mesh} args={[undefined, undefined, 1]} frustumCulled={false} {...props} />
  );
};
