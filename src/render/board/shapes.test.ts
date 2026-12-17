import { Box3, Triangle, Vector3, type BufferGeometry } from 'three';
import { describe, expect, it } from 'vitest';
import {
  BOARD_HALF,
  BOARD_SIZE,
  POCKET_HOLE_RADIUS,
  POCKETS,
  SURFACE_HEIGHT,
  WALL,
} from '../../game/constants';
import { BOARD_BOTTOM, FRAME_THICKNESS, RAIL_TOP } from './geometry';
import { frameGeometry, surfaceGeometry, surfaceShade } from './shapes';

/** The triangles of a geometry, in world space. */
function triangles(geometry: BufferGeometry): Triangle[] {
  const flat = geometry.index ? geometry.toNonIndexed() : geometry;
  const position = flat.getAttribute('position');
  const found: Triangle[] = [];
  for (let i = 0; i < position.count; i += 3) {
    const corner = (k: number) =>
      new Vector3(position.getX(i + k), position.getY(i + k), position.getZ(i + k));
    found.push(new Triangle(corner(0), corner(1), corner(2)));
  }
  return found;
}

/** Top-face triangles that cover the board point (x, z). */
function topFacesOver(geometry: BufferGeometry, x: number, z: number): Triangle[] {
  return triangles(geometry).filter((triangle) => {
    const { a, b, c } = triangle;
    if (![a, b, c].every((p) => Math.abs(p.y - SURFACE_HEIGHT) < 1e-6)) return false;
    const flat = new Triangle(
      new Vector3(a.x, 0, a.z),
      new Vector3(b.x, 0, b.z),
      new Vector3(c.x, 0, c.z),
    );
    return flat.containsPoint(new Vector3(x, 0, z));
  });
}

describe('surfaceGeometry', () => {
  const surface = surfaceGeometry();

  it('fills the board, from the table side up to the playing height', () => {
    const box = new Box3().setFromBufferAttribute(surface.getAttribute('position') as never);
    expect(box.min.x).toBeCloseTo(-BOARD_HALF);
    expect(box.max.z).toBeCloseTo(BOARD_HALF);
    expect(box.min.y).toBeCloseTo(0);
    expect(box.max.y).toBeCloseTo(SURFACE_HEIGHT);
  });

  it('has a hole at every pocket', () => {
    for (const [x, z] of POCKETS) expect(topFacesOver(surface, x, z)).toHaveLength(0);
  });

  it('has a solid top facing up in the middle', () => {
    const [face] = topFacesOver(surface, 0.01, 0.02);
    expect(face?.getNormal(new Vector3()).y).toBeCloseTo(1);
  });

  it('maps the texture once across the board', () => {
    const uv = surface.getAttribute('uv');
    for (let i = 0; i < uv.count; i++) {
      expect(uv.getX(i)).toBeGreaterThanOrEqual(-1e-6);
      expect(uv.getX(i)).toBeLessThanOrEqual(1 + 1e-6);
    }
  });
});

describe('frameGeometry', () => {
  const frame = frameGeometry();
  const position = frame.getAttribute('position');

  it('stands on the table and rises to the rail tops, within the frame', () => {
    const box = new Box3().setFromBufferAttribute(position as never);
    const outside = BOARD_HALF + FRAME_THICKNESS;
    expect(box.min.y).toBeCloseTo(BOARD_BOTTOM);
    expect(box.max.y).toBeCloseTo(RAIL_TOP);
    expect(box.max.x).toBeLessThanOrEqual(outside + 1e-6);
    expect(box.min.z).toBeGreaterThanOrEqual(-outside - 1e-6);
  });

  it('keeps out of the playing area, so it matches where pieces bounce', () => {
    for (let i = 0; i < position.count; i++) {
      const inside = Math.max(Math.abs(position.getX(i)), Math.abs(position.getZ(i)));
      expect(inside).toBeGreaterThanOrEqual(WALL - 1e-6);
    }
  });

  it('is textured', () => {
    expect(frame.getAttribute('uv').count).toBe(position.count);
  });
});

describe('surfaceShade', () => {
  /** Texture coordinates of a point on the board. */
  const at = (x: number, z: number) =>
    surfaceShade((x + BOARD_HALF) / BOARD_SIZE, (z + BOARD_HALF) / BOARD_SIZE);

  it('leaves the open board unshaded', () => {
    expect(at(0, 0)).toBe(0);
    expect(at(1, -1)).toBe(0);
  });

  it('darkens along the cushions', () => {
    expect(at(0, WALL - 0.02)).toBeGreaterThan(0.2);
    expect(at(-(WALL - 0.02), 0.5)).toBeGreaterThan(0.2);
  });

  it('darkens most at the rim of each pocket hole', () => {
    for (const [x, z] of POCKETS) {
      // Just outside the hole, on the side towards the middle of the board.
      const inwards = 1 - (POCKET_HOLE_RADIUS + 0.01) / Math.hypot(x, z);
      const rim = at(x * inwards, z * inwards);
      expect(rim).toBeGreaterThan(at(0, WALL - 0.02));
      expect(rim).toBeLessThanOrEqual(0.4);
    }
  });
});
