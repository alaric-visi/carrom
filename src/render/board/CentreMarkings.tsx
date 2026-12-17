import { DecorativeDot, PetalShape } from './primitives';
import { MARKING_Y } from './geometry';
import type { BoardTheme } from '../themes';
import { Ink } from '../look/materials';

/** Border lines and the central circles, petals and diagonals. */
export const CentreMarkings = ({ theme }: { theme: BoardTheme }) => {
  return (
    <>
      {/* ===== OUTER DECORATIVE BORDERS ===== */}

      {/* Outermost border - thick */}
      <mesh position={[0, MARKING_Y, 0]} rotation={[-Math.PI / 2, 0, Math.PI / 4]}>
        <ringGeometry args={[2.02, 2.08, 4]} />
        <Ink color={theme.inkSecondary} />
      </mesh>

      {/* Second border line */}
      <mesh position={[0, MARKING_Y, 0]} rotation={[-Math.PI / 2, 0, Math.PI / 4]}>
        <ringGeometry args={[1.92, 1.95, 4]} />
        <Ink color={theme.ink} />
      </mesh>

      {/* Inner playing area border - double line */}
      <mesh position={[0, MARKING_Y, 0]} rotation={[-Math.PI / 2, 0, Math.PI / 4]}>
        <ringGeometry args={[1.78, 1.82, 4]} />
        <Ink color={theme.ink} />
      </mesh>
      <mesh position={[0, MARKING_Y, 0]} rotation={[-Math.PI / 2, 0, Math.PI / 4]}>
        <ringGeometry args={[1.72, 1.74, 4]} />
        <Ink color={theme.inkSecondary} />
      </mesh>

      {/* ===== CENTER DESIGN - Multiple concentric circles ===== */}

      {/* Outermost center circle */}
      <mesh position={[0, MARKING_Y + 0.001, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <ringGeometry args={[1.05, 1.1, 64]} />
        <Ink color={theme.ink} />
      </mesh>

      {/* Second outer circle */}
      <mesh position={[0, MARKING_Y + 0.001, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <ringGeometry args={[0.92, 0.95, 64]} />
        <Ink color={theme.inkSecondary} />
      </mesh>

      {/* Third circle with accent tint */}
      <mesh position={[0, MARKING_Y + 0.001, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <ringGeometry args={[0.78, 0.82, 64]} />
        <Ink color={theme.centreRing} />
      </mesh>

      {/* Fourth circle */}
      <mesh position={[0, MARKING_Y + 0.001, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <ringGeometry args={[0.65, 0.68, 64]} />
        <Ink color={theme.ink} />
      </mesh>

      {/* Fifth circle - decorative */}
      <mesh position={[0, MARKING_Y + 0.001, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <ringGeometry args={[0.52, 0.55, 64]} />
        <Ink color={theme.inkSecondary} />
      </mesh>

      {/* Inner circles for queen placement */}
      <mesh position={[0, MARKING_Y + 0.002, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <ringGeometry args={[0.28, 0.32, 64]} />
        <Ink color={theme.ink} />
      </mesh>

      {/* Queen circle - outer */}
      <mesh position={[0, MARKING_Y + 0.003, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <ringGeometry args={[0.15, 0.2, 64]} />
        <Ink color={theme.accent} />
      </mesh>

      {/* Queen circle - inner filled */}
      <mesh position={[0, MARKING_Y + 0.003, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <circleGeometry args={[0.12, 64]} />
        <Ink color={theme.accentSecondary} />
      </mesh>

      {/* Center dot */}
      <mesh position={[0, MARKING_Y + 0.004, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <circleGeometry args={[0.03, 32]} />
        <Ink color={theme.ink} />
      </mesh>

      {/* ===== CENTER DECORATIVE PETALS ===== */}
      {Array.from({ length: 8 }, (_, i) => (
        <PetalShape
          key={`center-petal-${i}`}
          position={[0, MARKING_Y + 0.002, 0]}
          rotation={(i * Math.PI) / 4}
          scale={2.8}
          color={theme.inkSecondary}
        />
      ))}

      {/* Small decorative dots around center */}
      {Array.from({ length: 8 }, (_, i) => {
        const angle = (i * Math.PI) / 4 + Math.PI / 8;
        const radius = 0.42;
        return (
          <DecorativeDot
            key={`center-dot-${i}`}
            position={[Math.cos(angle) * radius, MARKING_Y + 0.002, Math.sin(angle) * radius]}
            radius={0.025}
            color={theme.accent}
          />
        );
      })}

      {/* ===== DIAGONAL LINES FROM CENTER TO CORNERS ===== */}
      {[Math.PI / 4, (3 * Math.PI) / 4, -Math.PI / 4, (-3 * Math.PI) / 4].map((angle, i) => (
        <group key={`diag-${i}`} rotation={[0, angle, 0]}>
          {/* Main diagonal line */}
          <mesh position={[0, MARKING_Y + 0.001, -1.4]} rotation={[-Math.PI / 2, 0, 0]}>
            <planeGeometry args={[0.03, 0.65]} />
            <Ink color={theme.ink} />
          </mesh>
          {/* Parallel decorative lines */}
          <mesh position={[0.06, MARKING_Y + 0.001, -1.35]} rotation={[-Math.PI / 2, 0, 0]}>
            <planeGeometry args={[0.015, 0.5]} />
            <Ink color={theme.inkSecondary} />
          </mesh>
          <mesh position={[-0.06, MARKING_Y + 0.001, -1.35]} rotation={[-Math.PI / 2, 0, 0]}>
            <planeGeometry args={[0.015, 0.5]} />
            <Ink color={theme.inkSecondary} />
          </mesh>
        </group>
      ))}
    </>
  );
};
