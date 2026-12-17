import { useEffect, useMemo } from 'react';
import { LatheGeometry, Vector2 } from 'three';
import { BOARD_HALF, BOARD_SIZE } from '../../game/constants';
import { Lacquer, Metal } from '../look/materials';
import { useQuality } from '../look/quality';
import { textureSizes, woodTexture } from '../look/textures';
import type { BoardTheme } from '../themes';
import { FRAME_THICKNESS, RAIL_TOP } from './geometry';
import { frameGeometry } from './shapes';

/** Corner caps sit in the middle of where the rails meet. */
const CAP_AT = BOARD_HALF + FRAME_THICKNESS / 2;

/** A turned brass dome, made by spinning this outline. */
const CAP_PROFILE = [
  [0, 0],
  [0.2, 0],
  [0.2, 0.014],
  [0.175, 0.034],
  [0.12, 0.054],
  [0.06, 0.065],
  [0, 0.068],
].map(([x, y]) => new Vector2(x, y));

/** The rails and cushions, in one piece of lacquered wood, and their brass fittings. */
export const Frame = ({ theme }: { theme: BoardTheme }) => {
  const { textureSize } = useQuality();
  const geometry = useMemo(() => frameGeometry(), []);
  const capGeometry = useMemo(() => new LatheGeometry(CAP_PROFILE, 28), []);
  const texture = useMemo(
    () =>
      woodTexture(theme.rail, {
        width: textureSizes(textureSize).rail[0],
        height: textureSizes(textureSize).rail[1],
        rings: 3,
        seed: 7,
      }),
    [theme.rail, textureSize],
  );
  useEffect(() => () => texture.dispose(), [texture]);
  useEffect(
    () => () => {
      geometry.dispose();
      capGeometry.dispose();
    },
    [geometry, capGeometry],
  );

  return (
    <>
      <mesh geometry={geometry} castShadow receiveShadow>
        <Lacquer map={texture} roughness={0.45} gloss={0.8} />
      </mesh>
      {[-1, 1].flatMap((sx) =>
        [-1, 1].map((sz) => (
          <mesh
            key={`cap-${String(sx)}-${String(sz)}`}
            geometry={capGeometry}
            position={[sx * CAP_AT, RAIL_TOP, sz * CAP_AT]}
            castShadow
          >
            <Metal color={theme.metal} />
          </mesh>
        )),
      )}
      {/* Brass inlays along the near and far rails */}
      {[-1, 1].map((side) => (
        <mesh key={`inlay-${String(side)}`} position={[0, RAIL_TOP + 0.002, side * CAP_AT]}>
          <boxGeometry args={[BOARD_SIZE * 0.5, 0.006, 0.035]} />
          <Metal color={theme.metal} />
        </mesh>
      ))}
    </>
  );
};
