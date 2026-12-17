import { DecorativeDot } from './primitives';
import { MARKING_Y } from './geometry';
import { mixColours, type BoardTheme } from '../themes';
import { Ink } from '../look/materials';

/** Each player's striker baseline with its circles and crescents. */
export const Baselines = ({ theme }: { theme: BoardTheme }) => {
  return (
    <>
      {/* ===== STRIKER BASELINES WITH FULL DECORATIONS ===== */}
      {[-1, 1].map((side) => (
        <group key={side}>
          {/* Main baseline - thicker */}
          <mesh position={[0, MARKING_Y + 0.001, side * 1.82]} rotation={[-Math.PI / 2, 0, 0]}>
            <planeGeometry args={[2.9, 0.035]} />
            <Ink color={theme.ink} />
          </mesh>

          {/* Parallel inner lines */}
          <mesh position={[0, MARKING_Y + 0.001, side * 1.68]} rotation={[-Math.PI / 2, 0, 0]}>
            <planeGeometry args={[2.5, 0.02]} />
            <Ink color={theme.ink} />
          </mesh>
          <mesh position={[0, MARKING_Y + 0.001, side * 1.58]} rotation={[-Math.PI / 2, 0, 0]}>
            <planeGeometry args={[2.2, 0.012]} />
            <Ink color={theme.inkSecondary} />
          </mesh>

          {/* Center striker circle - outer ring */}
          <mesh position={[0, MARKING_Y + 0.002, side * 1.82]} rotation={[-Math.PI / 2, 0, 0]}>
            <ringGeometry args={[0.14, 0.18, 32]} />
            <Ink color={theme.ink} />
          </mesh>
          {/* Center striker circle - inner */}
          <mesh position={[0, MARKING_Y + 0.002, side * 1.82]} rotation={[-Math.PI / 2, 0, 0]}>
            <circleGeometry args={[0.12, 32]} />
            <Ink color={mixColours(theme.surface.base, theme.accentSecondary, 0.4)} />
          </mesh>
          <mesh position={[0, MARKING_Y + 0.002, side * 1.82]} rotation={[-Math.PI / 2, 0, 0]}>
            <ringGeometry args={[0.08, 0.1, 32]} />
            <Ink color={theme.accent} />
          </mesh>

          {/* Moon/crescent shapes at baseline ends - enhanced */}
          {[-1.35, 1.35].map((x, i) => (
            <group key={`moon-${side}-${i}`}>
              {/* Outer arc */}
              <mesh position={[x, MARKING_Y + 0.002, side * 1.82]} rotation={[-Math.PI / 2, 0, 0]}>
                <ringGeometry args={[0.14, 0.18, 32, 1, x > 0 ? Math.PI : 0, Math.PI]} />
                <Ink color={theme.ink} />
              </mesh>
              {/* Inner arc */}
              <mesh position={[x, MARKING_Y + 0.002, side * 1.82]} rotation={[-Math.PI / 2, 0, 0]}>
                <ringGeometry args={[0.08, 0.1, 32, 1, x > 0 ? Math.PI : 0, Math.PI]} />
                <Ink color={theme.inkSecondary} />
              </mesh>
              {/* End dots */}
              <mesh
                position={[x * 0.85, MARKING_Y + 0.002, side * 1.82]}
                rotation={[-Math.PI / 2, 0, 0]}
              >
                <circleGeometry args={[0.04, 16]} />
                <Ink color={theme.ink} />
              </mesh>
              <mesh
                position={[x * 0.85, MARKING_Y + 0.002, side * 1.82]}
                rotation={[-Math.PI / 2, 0, 0]}
              >
                <circleGeometry args={[0.02, 16]} />
                <Ink color={theme.accent} />
              </mesh>
            </group>
          ))}

          {/* Additional decorative dots along baseline */}
          {[-0.6, -0.3, 0.3, 0.6].map((x, i) => (
            <DecorativeDot
              key={`baseline-dot-${side}-${i}`}
              position={[x, MARKING_Y + 0.002, side * 1.68]}
              radius={0.018}
              color={theme.inkSecondary}
            />
          ))}
        </group>
      ))}
    </>
  );
};
