import { useEffect, useMemo } from 'react';
import { BOARD_HALF } from '../game/constants';
import { BOARD_BOTTOM, FRAME_THICKNESS } from './board/geometry';
import { textureSizes, woodTexture } from './look/textures';
import { mixColours, type Wood } from './themes';

const TABLE_SIZE = textureSizes(0).table;

/** Radius of the visible tabletop; it fades out well before its edge. */
const TABLE_RADIUS = 10;
const BOARD_EDGE = BOARD_HALF + FRAME_THICKNESS;

const smoothstep = (from: number, to: number, x: number) => {
  const t = Math.min(Math.max((x - from) / (to - from), 0), 1);
  return t * t * (3 - 2 * t);
};

/** World x and z of a point on the table texture. */
const world = (u: number, v: number) => [
  (u - 0.5) * 2 * TABLE_RADIUS,
  (v - 0.5) * 2 * TABLE_RADIUS,
];

/** The board's soft shadow on the table, baked into its texture: fainter by day. */
const tableShade = (strength: number) => (u: number, v: number) => {
  const [x = 0, z = 0] = world(u, v);
  const outside = Math.max(Math.abs(x), Math.abs(z)) - BOARD_EDGE;
  return strength * (1 - smoothstep(0, 0.6, outside));
};

/** The tabletop fades into the page around it. */
function tableFade(u: number, v: number): number {
  const reach = Math.hypot(u - 0.5, v - 0.5) * 2;
  return 1 - smoothstep(0.4, 0.95, reach);
}

/** In daylight the table is paler, to sit in a lighter room. */
const daylit = (wood: Wood): Wood => ({
  ...wood,
  base: mixColours(wood.base, '#c9b08b', 0.65),
  grain: mixColours(wood.grain, '#a68a63', 0.65),
});

/** The table the board stands on, fading into the background. */
export const Table = ({ wood, daylight }: { wood: Wood; daylight: boolean }) => {
  const texture = useMemo(
    () =>
      woodTexture(daylight ? daylit(wood) : wood, {
        width: TABLE_SIZE[0],
        height: TABLE_SIZE[1],
        rings: 9,
        seed: 5,
        occlusion: tableShade(daylight ? 0.3 : 0.6),
        alpha: tableFade,
      }),
    [wood, daylight],
  );
  useEffect(() => () => texture.dispose(), [texture]);

  return (
    <mesh position={[0, BOARD_BOTTOM - 0.001, 0]} rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
      <circleGeometry args={[TABLE_RADIUS, 64]} />
      <meshStandardMaterial map={texture} transparent depthWrite={false} roughness={0.8} />
    </mesh>
  );
};
