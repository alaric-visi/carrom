import { useMemo } from 'react';
import { Shape } from 'three';
import { Ink } from '../look/materials';

// Decorative petal/leaf shape for center and corners
export const PetalShape = ({
  position,
  rotation,
  scale = 1,
  color = '#1a0f0a',
}: {
  position: [number, number, number];
  rotation: number;
  scale?: number;
  color?: string;
}) => {
  const petalShape = useMemo(() => {
    const shape = new Shape();
    shape.moveTo(0, 0);
    shape.bezierCurveTo(0.03 * scale, 0.08 * scale, 0.05 * scale, 0.12 * scale, 0, 0.18 * scale);
    shape.bezierCurveTo(-0.05 * scale, 0.12 * scale, -0.03 * scale, 0.08 * scale, 0, 0);
    return shape;
  }, [scale]);

  return (
    <mesh position={position} rotation={[-Math.PI / 2, 0, rotation]}>
      <shapeGeometry args={[petalShape]} />
      <Ink color={color} />
    </mesh>
  );
};

// Small decorative dot
export const DecorativeDot = ({
  position,
  radius = 0.02,
  color = '#1a0f0a',
}: {
  position: [number, number, number];
  radius?: number;
  color?: string;
}) => (
  <mesh position={position} rotation={[-Math.PI / 2, 0, 0]}>
    <circleGeometry args={[radius, 16]} />
    <Ink color={color} />
  </mesh>
);
