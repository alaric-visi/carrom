import { POCKET_HOLE_RADIUS, SURFACE_HEIGHT } from '../../game/constants';
import { Metal } from '../look/materials';
import type { BoardTheme } from '../themes';
import { POCKET_POSITIONS } from './geometry';

/** A brass ring round the edge of each pocket hole. */
export const PocketRims = ({ theme }: { theme: BoardTheme }) => (
  <>
    {POCKET_POSITIONS.map(([x, , z], i) => (
      <mesh key={i} position={[x, SURFACE_HEIGHT + 0.0015, z]} rotation={[-Math.PI / 2, 0, 0]}>
        <ringGeometry args={[POCKET_HOLE_RADIUS, POCKET_HOLE_RADIUS + 0.035, 40]} />
        <Metal color={theme.metal} />
      </mesh>
    ))}
  </>
);
