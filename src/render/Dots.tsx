import { useLayoutEffect, useRef } from 'react';
import { Matrix4, type InstancedMesh } from 'three';
import type { Vec2 } from '../game/types';

const place = new Matrix4();

/** Small dots at board points, drawn in a single draw call. With no points it draws nothing. */
export const Dots = ({
  points,
  max,
  radius,
  color,
  y,
}: {
  points: readonly Vec2[];
  max: number;
  radius: number;
  color: string;
  y: number;
}) => {
  const mesh = useRef<InstancedMesh>(null);

  useLayoutEffect(() => {
    const dots = mesh.current;
    if (!dots) return;
    const shown = Math.min(points.length, max);
    for (let i = 0; i < shown; i++) {
      const point = points[i];
      if (point) dots.setMatrixAt(i, place.makeTranslation(point.x, y, point.z));
    }
    dots.count = shown;
    dots.instanceMatrix.needsUpdate = true;
  }, [points, max, y]);

  return (
    <instancedMesh ref={mesh} args={[undefined, undefined, max]} frustumCulled={false}>
      <sphereGeometry args={[radius, 8, 8]} />
      <meshBasicMaterial color={color} />
    </instancedMesh>
  );
};
