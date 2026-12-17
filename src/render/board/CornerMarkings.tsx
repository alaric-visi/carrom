import { DecorativeDot } from './primitives';
import { MARKING_Y, POCKET_POSITIONS, type Placement } from './geometry';
import type { BoardTheme } from '../themes';
import { Ink } from '../look/materials';

/** Brackets and arcs by each pocket, and ornaments at the middle of each side. */
export const CornerMarkings = ({ theme }: { theme: BoardTheme }) => {
  return (
    <>
      {/* ===== CORNER DECORATIVE AREAS ===== */}
      {POCKET_POSITIONS.map((pos, i) => {
        const xSign = pos[0] > 0 ? 1 : -1;
        const zSign = pos[2] > 0 ? 1 : -1;
        return (
          <group key={`corner-dec-${i}`}>
            {/* Corner bracket lines - enhanced */}
            <mesh
              position={[pos[0] - xSign * 0.45, MARKING_Y + 0.001, pos[2]]}
              rotation={[-Math.PI / 2, 0, 0]}
            >
              <planeGeometry args={[0.35, 0.03]} />
              <Ink color={theme.ink} />
            </mesh>
            <mesh
              position={[pos[0], MARKING_Y + 0.001, pos[2] - zSign * 0.45]}
              rotation={[-Math.PI / 2, 0, 0]}
            >
              <planeGeometry args={[0.03, 0.35]} />
              <Ink color={theme.ink} />
            </mesh>

            {/* Corner decorative arcs */}
            <mesh
              position={[pos[0] - xSign * 0.35, MARKING_Y + 0.001, pos[2] - zSign * 0.35]}
              rotation={[-Math.PI / 2, 0, 0]}
            >
              <ringGeometry
                args={[
                  0.15,
                  0.18,
                  32,
                  1,
                  i === 0 ? Math.PI : i === 1 ? Math.PI / 2 : i === 2 ? -Math.PI / 2 : 0,
                  Math.PI / 2,
                ]}
              />
              <Ink color={theme.accent} />
            </mesh>

            {/* Small corner dots */}
            <DecorativeDot
              position={[pos[0] - xSign * 0.5, MARKING_Y + 0.001, pos[2] - zSign * 0.5]}
              radius={0.025}
              color={theme.ink}
            />
          </group>
        );
      })}

      {/* ===== MID-SIDE DECORATIVE ELEMENTS ===== */}
      {(
        [
          { pos: [0, -1.95], rot: 0 },
          { pos: [0, 1.95], rot: Math.PI },
          { pos: [-1.95, 0], rot: -Math.PI / 2 },
          { pos: [1.95, 0], rot: Math.PI / 2 },
        ] satisfies Placement[]
      ).map((side, i) => (
        <group
          key={`mid-dec-${i}`}
          position={[side.pos[0], MARKING_Y + 0.001, side.pos[1]]}
          rotation={[-Math.PI / 2, 0, side.rot]}
        >
          {/* Central ornament */}
          <mesh>
            <circleGeometry args={[0.06, 6]} />
            <Ink color={theme.accentSecondary} />
          </mesh>
          <mesh>
            <ringGeometry args={[0.06, 0.08, 6]} />
            <Ink color={theme.ink} />
          </mesh>
          {/* Side dots */}
          <mesh position={[-0.15, 0, 0]}>
            <circleGeometry args={[0.025, 16]} />
            <Ink color={theme.ink} />
          </mesh>
          <mesh position={[0.15, 0, 0]}>
            <circleGeometry args={[0.025, 16]} />
            <Ink color={theme.ink} />
          </mesh>
        </group>
      ))}
    </>
  );
};
