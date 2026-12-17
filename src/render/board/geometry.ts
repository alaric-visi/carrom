import { POCKETS, SURFACE_HEIGHT } from '../../game/constants';

/** Height of the flat markings, just above the playing surface. */
export const MARKING_Y = SURFACE_HEIGHT + 0.002;

export const FRAME_THICKNESS = 0.45;
export const FRAME_HEIGHT = 0.18;

export const POCKET_POSITIONS = POCKETS.map(([x, z]): [number, number, number] => [x, 0, z]);

/** A flat decoration placed at (x, z) on the board with a rotation about the vertical axis. */
export interface Placement {
  pos: [number, number];
  rot: number;
}

/** Where the frame stands on the table, below the playing surface. */
export const BOARD_BOTTOM = -0.25;
/** Top of the frame rails. */
export const RAIL_TOP = SURFACE_HEIGHT + FRAME_HEIGHT;
