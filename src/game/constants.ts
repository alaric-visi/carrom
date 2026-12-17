/**
 * Board geometry, the single source of truth for both drawing and physics.
 *
 * World units. The board lies in the x/z plane, centred on the origin, with
 * player 1's baseline at +z (nearest the starting camera).
 */

/** Edge length of the square playing surface. */
export const BOARD_SIZE = 5;
export const BOARD_HALF = BOARD_SIZE / 2;
export const SURFACE_HEIGHT = 0.05;

/** The raised cushion strip along each edge. Pieces bounce off its inner face. */
export const CUSHION_WIDTH = 0.12;
export const CUSHION_HEIGHT = 0.08;

/** Distance from the centre to each cushion's inner face: where pieces bounce. */
export const WALL = BOARD_HALF - CUSHION_WIDTH;

export const COIN_RADIUS = 0.15;
export const COIN_HEIGHT = 0.08;
export const COIN_Y = 0.1;

export const STRIKER_RADIUS = 0.2;
export const STRIKER_HEIGHT = 0.1;
export const STRIKER_Y = 0.12;

/** How far each pocket's centre sits in from the board's corner, on both axes. */
export const POCKET_INSET = 0.2;

/** Radius of the dark inner ring drawn round each pocket. */
export const POCKET_RADIUS = 0.25;

/** Radius of the drawn pocket hole. A piece whose centre is over it falls in. */
export const POCKET_HOLE_RADIUS = POCKET_RADIUS + 0.05;

const POCKET_OFFSET = BOARD_HALF - POCKET_INSET;

/** Pocket centres as [x, z]. */
export const POCKETS: readonly (readonly [x: number, z: number])[] = [
  [-POCKET_OFFSET, -POCKET_OFFSET],
  [POCKET_OFFSET, -POCKET_OFFSET],
  [-POCKET_OFFSET, POCKET_OFFSET],
  [POCKET_OFFSET, POCKET_OFFSET],
];

/** Cushions run between pocket centres. */
export const CUSHION_LENGTH = 2 * POCKET_OFFSET;

/** Distance from the centre to each player's striker baseline. */
export const BASELINE_Z = 1.8;

/** How far either side of centre the striker may be placed along its baseline. */
export const STRIKER_MAX_X = 1.2;

/** Physics runs in fixed steps of this many seconds, whatever the frame rate. */
export const PHYSICS_STEP = 1 / 240;

/** Furthest the striker can be pulled back, in world units. A full pull is a full-power shot. */
export const MAX_PULL = 1.2;

/** Shorter pulls than this are treated as a change of mind, not a shot. */
export const MIN_PULL = 0.2;
