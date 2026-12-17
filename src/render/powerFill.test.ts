import { BufferAttribute, Color, RingGeometry } from 'three';
import { describe, expect, it } from 'vitest';
import { MAX_PULL } from '../game/constants';
import { filledAt, paintRing, powerColour } from './powerFill';

/** A pull straight up the board (-z) at `power`. */
const up = (power: number) => ({ x: 0, z: -MAX_PULL * power });
const UP = -Math.PI / 2;

describe('filledAt', () => {
  it('fills out from the direction of the shot, both ways alike', () => {
    const pull = up(0.25);
    expect(filledAt(UP, pull)).toBe(true);
    expect(filledAt(UP + Math.PI / 5, pull)).toBe(true);
    expect(filledAt(UP - Math.PI / 5, pull)).toBe(true);
    expect(filledAt(UP + Math.PI / 3, pull)).toBe(false);
    expect(filledAt(UP - Math.PI / 3, pull)).toBe(false);
  });

  it('closes the ring at full power, and shows nothing without a pull', () => {
    expect(filledAt(Math.PI / 2, up(1))).toBe(true);
    expect(filledAt(Math.PI / 2, up(0.99))).toBe(false);
    expect(filledAt(UP, { x: 0, z: 0 })).toBe(false);
  });
});

describe('powerColour', () => {
  it('runs from green to red as the power rises', () => {
    expect([0.1, 0.4, 0.7, 0.95].map(powerColour)).toEqual([
      '#22c55e',
      '#eab308',
      '#f97316',
      '#ef4444',
    ]);
  });
});

describe('paintRing', () => {
  it('colours the ring by power ahead of the striker, and leaves the rest as track', () => {
    const ring = new RingGeometry(1, 2, 8, 1).rotateX(-Math.PI / 2);
    const count = ring.getAttribute('position').count;
    ring.setAttribute('color', new BufferAttribute(new Float32Array(count * 3), 3));
    paintRing(ring, up(0.1));
    const positions = ring.getAttribute('position');
    const colours = ring.getAttribute('color');
    const colourAt = (x: number, z: number) => {
      for (let i = 0; i < count; i++) {
        if (Math.abs(positions.getX(i) - x) < 1e-6 && Math.abs(positions.getZ(i) - z) < 1e-6) {
          return new Color(colours.getX(i), colours.getY(i), colours.getZ(i)).getHexString();
        }
      }
      throw new Error('no vertex there');
    };
    expect(`#${colourAt(0, -2)}`).toBe(
      new Color(powerColour(0.1)).getHexString().replace(/^/, '#'),
    );
    expect(colourAt(0, 2)).toBe(new Color('#3a2f26').getHexString());
  });
});
