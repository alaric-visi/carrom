import { BOARD_HALF, SURFACE_HEIGHT } from '../game/constants';
import { BOARD_BOTTOM, FRAME_HEIGHT, FRAME_THICKNESS } from './board/geometry';

/**
 * Where the camera goes so the whole board, frame and pockets included, fills
 * the part of the screen the HUD leaves free. Plain maths with no three.js, so
 * the end-to-end tests can work out where the board is on screen too.
 */

export type Vec3 = readonly [x: number, y: number, z: number];

export interface Size {
  readonly width: number;
  readonly height: number;
}

/** A rectangle on the canvas, in CSS pixels from its top-left corner. */
export interface Rect extends Size {
  readonly x: number;
  readonly y: number;
}

/** How the board is framed; the camera eases between framings when the screen changes shape. */
export interface Framing {
  /** Angle of the view from straight down, in radians. */
  readonly tilt: number;
  /** From the camera to the point it looks at. */
  readonly distance: number;
  /** How far the point looked at sits from the centre, towards the player. */
  readonly shift: number;
}

export interface CameraPose {
  readonly position: Vec3;
  readonly target: Vec3;
  /** Vertical field of view, in degrees. */
  readonly fov: number;
  /** The canvas point, in CSS pixels, that the camera looks straight through. */
  readonly centre: readonly [x: number, y: number];
}

export const FOV = 40;
/** Near top-down on tall screens, where width is short; angled on wide ones, where height is. */
const TALL_TILT = (8 * Math.PI) / 180;
const WIDE_TILT = (38 * Math.PI) / 180;
/** Not quite zero, so the camera still knows which way is up. */
const OVERHEAD_TILT = (1 * Math.PI) / 180;
const TALL_ASPECT = 0.8;
const WIDE_ASPECT = 1.6;
/** Space kept between the board and the edge of the free area, in CSS pixels. */
const MARGIN = 6;

const EXTENT = BOARD_HALF + FRAME_THICKNESS;
/** Above the frame, to include the brass corner caps. */
const TOP = SURFACE_HEIGHT + FRAME_HEIGHT + 0.08;
const CORNERS: readonly Vec3[] = [-1, 1].flatMap((sx) =>
  [-1, 1].flatMap((sz) => [BOARD_BOTTOM, TOP].map((y): Vec3 => [sx * EXTENT, y, sz * EXTENT])),
);
const TARGET_Y = SURFACE_HEIGHT;
const UP: Vec3 = [0, 1, 0];

const sub = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const dot = (a: Vec3, b: Vec3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: Vec3, b: Vec3): Vec3 => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];
const normalise = (a: Vec3): Vec3 => {
  const length = Math.hypot(...a);
  return [a[0] / length, a[1] / length, a[2] / length];
};
const smoothstep = (t: number) => {
  const clamped = Math.min(Math.max(t, 0), 1);
  return clamped * clamped * (3 - 2 * clamped);
};

/** The tilt for a screen of this shape. */
export function tiltFor(screen: Size): number {
  const aspect = screen.width / Math.max(screen.height, 1);
  const t = smoothstep((aspect - TALL_ASPECT) / (WIDE_ASPECT - TALL_ASPECT));
  return TALL_TILT + (WIDE_TILT - TALL_TILT) * t;
}

/**
 * The camera for a framing, seen from `azimuth` (0 behind player 1's
 * baseline, π behind player 2's), looking through the centre of `area`.
 */
export function poseFor(framing: Framing, azimuth: number, area: Rect): CameraPose {
  const towardsPlayer: Vec3 = [Math.sin(azimuth), 0, Math.cos(azimuth)];
  const target: Vec3 = [
    towardsPlayer[0] * framing.shift,
    TARGET_Y,
    towardsPlayer[2] * framing.shift,
  ];
  const across = Math.sin(framing.tilt) * framing.distance;
  const position: Vec3 = [
    target[0] + towardsPlayer[0] * across,
    target[1] + Math.cos(framing.tilt) * framing.distance,
    target[2] + towardsPlayer[2] * across,
  ];
  return {
    position,
    target,
    fov: FOV,
    centre: [area.x + area.width / 2, area.y + area.height / 2],
  };
}

/**
 * Where a world point appears relative to the pose's centre, in normalised
 * units (1 is half the canvas height), or null if it's behind the camera.
 */
function fromCentre(pose: CameraPose, canvas: Size, point: Vec3): readonly [number, number] | null {
  const forward = normalise(sub(pose.target, pose.position));
  const right = normalise(cross(forward, UP));
  const up = cross(right, forward);
  const offset = sub(point, pose.position);
  const depth = dot(offset, forward);
  if (depth <= 0) return null;
  const focal = 1 / Math.tan((pose.fov * Math.PI) / 360);
  const aspect = canvas.width / canvas.height;
  return [(dot(offset, right) * focal) / aspect / depth, (dot(offset, up) * focal) / depth];
}

/** Where a world point appears on the canvas, in CSS pixels from its top-left corner. */
export function project(pose: CameraPose, canvas: Size, point: Vec3): { x: number; y: number } {
  const ndc = fromCentre(pose, canvas, point) ?? [Infinity, Infinity];
  return {
    x: pose.centre[0] + (ndc[0] * canvas.width) / 2,
    y: pose.centre[1] - (ndc[1] * canvas.height) / 2,
  };
}

interface Bounds {
  readonly halfWidth: number;
  readonly top: number;
  readonly bottom: number;
}

/** The board's extent on screen, relative to the centre, or null if any of it is behind the camera. */
function boundsOf(pose: CameraPose, canvas: Size): Bounds | null {
  let halfWidth = 0;
  let top = -Infinity;
  let bottom = Infinity;
  for (const corner of CORNERS) {
    const point = fromCentre(pose, canvas, corner);
    if (!point) return null;
    halfWidth = Math.max(halfWidth, Math.abs(point[0]));
    top = Math.max(top, point[1]);
    bottom = Math.min(bottom, point[1]);
  }
  return { halfWidth, top, bottom };
}

/** The smallest x in [low, high] for which `test` holds, given it holds from some point on. */
function bisect(low: number, high: number, test: (x: number) => boolean): number {
  for (let i = 0; i < 48; i++) {
    const middle = (low + high) / 2;
    if (test(middle)) high = middle;
    else low = middle;
  }
  return high;
}

/**
 * The framing that makes the board as large as possible inside `area` on a
 * canvas of size `canvas`, centred in it, at a tilt to suit the screen (or
 * looking straight down, for the overhead camera).
 */
export function fitFraming(canvas: Size, area: Rect, overhead = false): Framing {
  const tilt = overhead ? OVERHEAD_TILT : tiltFor(canvas);
  const allowed = {
    halfWidth: Math.max(area.width / 2 - MARGIN, 1) / (canvas.width / 2),
    halfHeight: Math.max(area.height / 2 - MARGIN, 1) / (canvas.height / 2),
  };
  const boundsAt = (distance: number, shift: number) =>
    boundsOf(poseFor({ tilt, distance, shift }, 0, area), canvas);

  // Moving the view towards the player lifts the board on screen; find the
  // shift that centres it vertically.
  const centredShift = (distance: number) =>
    bisect(-EXTENT, EXTENT, (shift) => {
      const bounds = boundsAt(distance, shift);
      return bounds !== null && bounds.top + bounds.bottom >= 0;
    });

  const fits = (distance: number) => {
    const bounds = boundsAt(distance, centredShift(distance));
    return (
      bounds !== null &&
      bounds.halfWidth <= allowed.halfWidth &&
      (bounds.top - bounds.bottom) / 2 <= allowed.halfHeight
    );
  };
  const distance = bisect(EXTENT, 500, fits);
  return { tilt, distance, shift: centredShift(distance) };
}
