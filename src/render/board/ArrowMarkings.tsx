import { MARKING_Y, type Placement } from './geometry';
import type { BoardTheme } from '../themes';
import { Ink } from '../look/materials';

/** The diagonal arrows towards each pocket and the arrows at each side. */
export const ArrowMarkings = ({ theme }: { theme: BoardTheme }) => {
  // Corner arrow positions and rotations
  const cornerArrows: Placement[] = [
    { pos: [-1.55, -1.55], rot: Math.PI / 4 },
    { pos: [1.55, -1.55], rot: -Math.PI / 4 },
    { pos: [-1.55, 1.55], rot: (3 * Math.PI) / 4 },
    { pos: [1.55, 1.55], rot: (-3 * Math.PI) / 4 },
  ];

  return (
    <>
      {/* ===== CORNER ARROW MARKINGS ===== */}
      {cornerArrows.map((arrow, i) => (
        <group
          key={`arrow-${i}`}
          position={[arrow.pos[0], MARKING_Y + 0.001, arrow.pos[1]]}
          rotation={[-Math.PI / 2, 0, arrow.rot]}
        >
          {/* Arrow body - thicker */}
          <mesh position={[0, 0.18, 0]}>
            <planeGeometry args={[0.05, 0.4]} />
            <Ink color={theme.accent} />
          </mesh>
          {/* Arrow body outline */}
          <mesh position={[0.035, 0.18, 0]}>
            <planeGeometry args={[0.015, 0.4]} />
            <Ink color={theme.inkSecondary} />
          </mesh>
          <mesh position={[-0.035, 0.18, 0]}>
            <planeGeometry args={[0.015, 0.4]} />
            <Ink color={theme.inkSecondary} />
          </mesh>
          {/* Arrow head - larger */}
          <mesh position={[0, 0, 0]} rotation={[0, 0, 0]}>
            <bufferGeometry>
              <bufferAttribute
                attach="attributes-position"
                args={[new Float32Array([-0.1, 0.08, 0, 0.1, 0.08, 0, 0, -0.12, 0]), 3]}
              />
            </bufferGeometry>
            <Ink color={theme.accent} />
          </mesh>
          {/* Decorative circles at arrow base */}
          <mesh position={[0, 0.4, 0]}>
            <ringGeometry args={[0.03, 0.05, 16]} />
            <Ink color={theme.accentSecondary} />
          </mesh>
        </group>
      ))}

      {/* ===== CARDINAL DIRECTION ARROWS ===== */}
      {[0, Math.PI / 2, Math.PI, -Math.PI / 2].map((rotation, i) => (
        <group key={`card-${i}`} rotation={[0, rotation, 0]}>
          {/* Main arrow line */}
          <mesh position={[0, MARKING_Y + 0.001, -1.55]} rotation={[-Math.PI / 2, 0, 0]}>
            <planeGeometry args={[0.035, 0.55]} />
            <Ink color={theme.ink} />
          </mesh>
          {/* Decorative side lines */}
          <mesh position={[0.05, MARKING_Y + 0.001, -1.45]} rotation={[-Math.PI / 2, 0, 0]}>
            <planeGeometry args={[0.012, 0.35]} />
            <Ink color={theme.inkSecondary} />
          </mesh>
          <mesh position={[-0.05, MARKING_Y + 0.001, -1.45]} rotation={[-Math.PI / 2, 0, 0]}>
            <planeGeometry args={[0.012, 0.35]} />
            <Ink color={theme.inkSecondary} />
          </mesh>
          {/* Circle at arrow base */}
          <mesh position={[0, MARKING_Y + 0.001, -1.22]} rotation={[-Math.PI / 2, 0, 0]}>
            <ringGeometry args={[0.05, 0.08, 24]} />
            <Ink color={theme.ink} />
          </mesh>
          <mesh position={[0, MARKING_Y + 0.001, -1.22]} rotation={[-Math.PI / 2, 0, 0]}>
            <circleGeometry args={[0.03, 16]} />
            <Ink color={theme.accent} />
          </mesh>
          {/* Arrow tip circles */}
          <mesh position={[0, MARKING_Y + 0.001, -1.82]} rotation={[-Math.PI / 2, 0, 0]}>
            <circleGeometry args={[0.025, 16]} />
            <Ink color={theme.ink} />
          </mesh>
        </group>
      ))}
    </>
  );
};
