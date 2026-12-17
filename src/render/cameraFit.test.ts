import { describe, expect, it } from 'vitest';
import { BOARD_HALF } from '../game/constants';
import { FRAME_THICKNESS } from './board/geometry';
import { fitFraming, poseFor, project, tiltFor, type Rect, type Size } from './cameraFit';

const EXTENT = BOARD_HALF + FRAME_THICKNESS;
const CORNERS = [-1, 1].flatMap((sx) =>
  [-1, 1].flatMap((sz) => [0, 0.3].map((y) => [sx * EXTENT, y, sz * EXTENT] as const)),
);

/** Screens from a small phone to 4K, in both orientations, with a HUD-sized gap. */
const SCREENS: { canvas: Size; area: Rect }[] = [
  [320, 568],
  [412, 839],
  [390, 844],
  [768, 1024],
  [1280, 720],
  [1920, 1080],
  [3840, 2160],
].flatMap(([width = 0, height = 0]) =>
  [
    { width, height },
    { width: height, height: width },
  ].map((canvas) => {
    const tall = canvas.height > canvas.width;
    const area = tall
      ? { x: 8, y: 110, width: canvas.width - 16, height: canvas.height - 220 }
      : { x: 200, y: 8, width: canvas.width - 400, height: canvas.height - 16 };
    return { canvas, area };
  }),
);

describe('fitFraming', () => {
  it.each(SCREENS)(
    'fits the whole board inside the free area: $canvas.width×$canvas.height',
    ({ canvas, area }) => {
      const pose = poseFor(fitFraming(canvas, area), 0, area);
      const points = CORNERS.map((corner) => project(pose, canvas, corner));
      for (const { x, y } of points) {
        expect(x).toBeGreaterThanOrEqual(area.x);
        expect(x).toBeLessThanOrEqual(area.x + area.width);
        expect(y).toBeGreaterThanOrEqual(area.y);
        expect(y).toBeLessThanOrEqual(area.y + area.height);
      }
      // As large as it can be: it fills the area across or down, less a 6 px margin each side.
      const width = Math.max(...points.map((p) => p.x)) - Math.min(...points.map((p) => p.x));
      const height = Math.max(...points.map((p) => p.y)) - Math.min(...points.map((p) => p.y));
      expect(Math.max(width / (area.width - 12), height / (area.height - 12))).toBeGreaterThan(
        0.99,
      );
    },
  );

  it('centres the board in the free area', () => {
    const canvas = { width: 412, height: 839 };
    const area = { x: 8, y: 150, width: 396, height: 500 };
    const pose = poseFor(fitFraming(canvas, area), 0, area);
    const points = CORNERS.map((corner) => project(pose, canvas, corner));
    const xs = points.map((p) => p.x);
    const ys = points.map((p) => p.y);
    expect((Math.min(...xs) + Math.max(...xs)) / 2).toBeCloseTo(area.x + area.width / 2, 0);
    expect((Math.min(...ys) + Math.max(...ys)) / 2).toBeCloseTo(area.y + area.height / 2, 0);
  });

  it('looks nearly straight down on tall screens and at an angle on wide ones', () => {
    const tall = tiltFor({ width: 400, height: 700 });
    const square = tiltFor({ width: 600, height: 600 });
    const wide = tiltFor({ width: 1200, height: 600 });
    expect(tall).toBeLessThan((10 * Math.PI) / 180);
    expect(square).toBeGreaterThan(tall);
    expect(wide).toBeGreaterThan(square);
  });

  it("shows player 2's baseline at the bottom when seen from their side", () => {
    const canvas = { width: 1280, height: 720 };
    const area = { x: 0, y: 0, ...canvas };
    const framing = fitFraming(canvas, area);
    const nearPlayer2 = (azimuth: number) =>
      project(poseFor(framing, azimuth, area), canvas, [0, 0, -2]).y;
    expect(nearPlayer2(Math.PI)).toBeGreaterThan(nearPlayer2(0));
  });
});
