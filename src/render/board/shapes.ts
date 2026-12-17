import { ExtrudeGeometry, Shape, type BufferGeometry } from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import {
  BOARD_HALF,
  BOARD_SIZE,
  CUSHION_HEIGHT,
  CUSHION_WIDTH,
  POCKETS,
  POCKET_HOLE_RADIUS,
  POCKET_INSET,
  SURFACE_HEIGHT,
  WALL,
} from '../../game/constants';
import { BOARD_BOTTOM, FRAME_THICKNESS, RAIL_TOP } from './geometry';

/** Pocket centres sit this far from the middle on both axes. */
const POCKET_AT = BOARD_HALF - POCKET_INSET;

/**
 * Adds an arc round a pocket, from the current point to `to`, on the side
 * facing the middle of the board: the notch a pocket cuts into the edge.
 */
function notch(
  shape: Shape,
  [cx, cy]: [number, number],
  from: [number, number],
  to: [number, number],
) {
  const start = Math.atan2(from[1] - cy, from[0] - cx);
  const end = Math.atan2(to[1] - cy, to[0] - cx);
  const inward = Math.atan2(-cy, -cx);
  // Going anticlockwise from start, do we pass the inward direction before the end?
  const turn = (angle: number) => (((angle - start) % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI);
  const clockwise = turn(inward) > turn(end);
  shape.absarc(cx, cy, POCKET_HOLE_RADIUS, start, end, clockwise);
}

/**
 * The playing surface's outline, in board x and z: a square with a round
 * notch at each corner where the pocket hole crosses the edge.
 */
export function surfaceOutline(): Shape {
  const reach = Math.sqrt(POCKET_HOLE_RADIUS ** 2 - (BOARD_HALF - POCKET_AT) ** 2);
  const near = POCKET_AT - reach;
  const h = BOARD_HALF;
  const shape = new Shape();
  shape.moveTo(-near, -h);
  shape.lineTo(near, -h);
  notch(shape, [POCKET_AT, -POCKET_AT], [near, -h], [h, -near]);
  shape.lineTo(h, near);
  notch(shape, [POCKET_AT, POCKET_AT], [h, near], [near, h]);
  shape.lineTo(-near, h);
  notch(shape, [-POCKET_AT, POCKET_AT], [-near, h], [-h, near]);
  shape.lineTo(-h, -near);
  notch(shape, [-POCKET_AT, -POCKET_AT], [-h, -near], [-near, -h]);
  return shape;
}

/**
 * Extrudes a shape drawn in board x and z downwards from `top`, so its top
 * face points up. Bevels round off the top edges.
 */
function standUp(shape: Shape, top: number, bottom: number, bevel: number): BufferGeometry {
  const geometry = new ExtrudeGeometry(shape, {
    depth: top - bottom - 2 * bevel,
    bevelEnabled: bevel > 0,
    bevelThickness: bevel,
    bevelSize: bevel,
    bevelSegments: 3,
    curveSegments: 24,
  });
  geometry.rotateX(Math.PI / 2);
  geometry.translate(0, top - bevel, 0);
  return geometry;
}

/** Sets texture coordinates from position: u along x, v across. */
function mapAlong(geometry: BufferGeometry, uScale: number, vScale: number) {
  const position = geometry.getAttribute('position');
  const uv = geometry.getAttribute('uv');
  for (let i = 0; i < position.count; i++) {
    uv.setXY(i, position.getX(i) * uScale, (position.getY(i) + position.getZ(i)) * vScale);
  }
  uv.needsUpdate = true;
}

/** The playing surface: a lacquered panel with a hole for each pocket. Texture covers it once. */
export function surfaceGeometry(): BufferGeometry {
  const geometry = standUp(surfaceOutline(), SURFACE_HEIGHT, 0, 0);
  const position = geometry.getAttribute('position');
  const uv = geometry.getAttribute('uv');
  for (let i = 0; i < position.count; i++) {
    uv.setXY(
      i,
      (position.getX(i) + BOARD_HALF) / BOARD_SIZE,
      (position.getZ(i) + BOARD_HALF) / BOARD_SIZE,
    );
  }
  return geometry;
}

const RAIL_BEVEL = 0.03;
const CUSHION_BEVEL = 0.02;

/** One rail, along the near (+z) edge, mitred at 45 degrees at both ends. */
function nearRail(): BufferGeometry {
  const inner = BOARD_HALF + RAIL_BEVEL;
  const outer = BOARD_HALF + FRAME_THICKNESS - RAIL_BEVEL;
  // Mitre lines are x = ±z, moved in so the bevel doesn't overlap the next rail.
  const mitre = RAIL_BEVEL * Math.SQRT2;
  const shape = new Shape();
  shape.moveTo(-(inner - mitre), inner);
  shape.lineTo(inner - mitre, inner);
  shape.lineTo(outer - mitre, outer);
  shape.lineTo(-(outer - mitre), outer);
  shape.closePath();
  const geometry = standUp(shape, RAIL_TOP, BOARD_BOTTOM, RAIL_BEVEL);
  mapAlong(geometry, 0.35, 1.4);
  return geometry;
}

/**
 * The cushion along the near edge: the strip pieces bounce off, with a
 * rounded top. It stops where the pocket holes begin.
 */
function nearCushion(): BufferGeometry {
  const middle = BOARD_HALF - CUSHION_WIDTH / 2;
  const end = POCKET_AT - Math.sqrt(POCKET_HOLE_RADIUS ** 2 - (middle - POCKET_AT) ** 2);
  const shape = new Shape();
  const inside = WALL + CUSHION_BEVEL;
  const outside = BOARD_HALF - CUSHION_BEVEL;
  shape.moveTo(-end, inside);
  shape.lineTo(end, inside);
  shape.lineTo(end, outside);
  shape.lineTo(-end, outside);
  shape.closePath();
  const geometry = standUp(
    shape,
    SURFACE_HEIGHT + CUSHION_HEIGHT,
    SURFACE_HEIGHT - 0.01,
    CUSHION_BEVEL,
  );
  mapAlong(geometry, 0.35, 1.4);
  return geometry;
}

/** All four rails and cushions in one geometry, the grain running along each. */
export function frameGeometry(): BufferGeometry {
  const pieces: BufferGeometry[] = [];
  for (let quarter = 0; quarter < 4; quarter++) {
    for (const piece of [nearRail(), nearCushion()]) {
      piece.rotateY((quarter * Math.PI) / 2);
      pieces.push(piece);
    }
  }
  const merged = mergeGeometries(pieces) as BufferGeometry | null;
  for (const piece of pieces) piece.dispose();
  // The pieces are all made here with the same attributes, so this can't happen.
  /* v8 ignore next */
  if (!merged) throw new Error('Could not merge the frame');
  return merged;
}

const smoothstep = (from: number, to: number, x: number) => {
  const t = Math.min(Math.max((x - from) / (to - from), 0), 1);
  return t * t * (3 - 2 * t);
};

/**
 * Shade baked into the surface (ambient occlusion): darker along the cushions
 * and round the pocket holes, where less light reaches.
 */
export function surfaceShade(u: number, v: number): number {
  const x = u * BOARD_SIZE - BOARD_HALF;
  const z = v * BOARD_SIZE - BOARD_HALF;
  let shade = 0.3 * (1 - smoothstep(0, 0.3, WALL - Math.max(Math.abs(x), Math.abs(z))));
  for (const [px, pz] of POCKETS) {
    const gap = Math.hypot(x - px, z - pz) - POCKET_HOLE_RADIUS;
    shade = Math.max(shade, 0.4 * (1 - smoothstep(0, 0.12, gap)));
  }
  return shade;
}
