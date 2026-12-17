import { Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { outline, turnedGeometry, type TurnedPiece } from './pieceGeometry';

const COIN: TurnedPiece = { radius: 0.15, height: 0.08, marks: [[0.08, 0.1]], grooves: [0.125] };
const COLOURS = { body: '#ffffff', mark: '#000000' };

describe('outline', () => {
  it('runs from the bottom middle to the top middle within the piece', () => {
    const points = outline(COIN);
    expect(points[0]).toMatchObject({ r: 0, y: -0.04 });
    expect(points.at(-1)).toMatchObject({ r: 0, y: 0.04 });
    for (const point of points) {
      expect(point.r).toBeLessThanOrEqual(0.15);
      expect(Math.abs(point.y)).toBeLessThanOrEqual(0.04);
    }
  });

  it('marks only the inlaid ring', () => {
    const marked = outline(COIN).filter((point) => point.mark);
    expect(marked.length).toBeGreaterThan(0);
    for (const point of marked) {
      expect(point.r).toBeGreaterThanOrEqual(0.08);
      expect(point.r).toBeLessThanOrEqual(0.1);
    }
  });

  it('marks a dot from the middle', () => {
    const dot = outline({ ...COIN, marks: [[0, 0.04]] });
    expect(dot.at(-1)?.mark).toBe(true);
  });

  it('turns grooves into the top face', () => {
    const groove = outline(COIN).find((point) => point.r === 0.125);
    expect(groove?.y).toBeLessThan(0.04);
  });
});

describe('turnedGeometry', () => {
  const geometry = turnedGeometry(COIN, COLOURS, 16);
  const position = geometry.getAttribute('position');
  const normal = geometry.getAttribute('normal');

  it('colours every vertex', () => {
    expect(geometry.getAttribute('color').count).toBe(position.count);
  });

  it('faces outwards: up on top, out at the sides', () => {
    let top = 0;
    let side = 0;
    for (let i = 0; i < position.count; i++) {
      const p = new Vector3().fromBufferAttribute(position, i);
      const n = new Vector3().fromBufferAttribute(normal, i);
      const r = Math.hypot(p.x, p.z);
      if (Math.abs(p.y - 0.04) < 1e-9 && r < 0.05) {
        top++;
        expect(n.y).toBeGreaterThan(0.9);
      }
      if (r > 0.1499 && Math.abs(p.y) < 0.03) {
        side++;
        expect(n.x * p.x + n.z * p.z).toBeGreaterThan(0);
      }
    }
    expect(top).toBeGreaterThan(0);
    expect(side).toBeGreaterThan(0);
  });
});
