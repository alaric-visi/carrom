import { expect, test, type Page } from '@playwright/test';
import { PNG } from 'pngjs';
import { BOARD_HALF, SURFACE_HEIGHT } from '../src/game/constants';
import { FRAME_HEIGHT, FRAME_THICKNESS } from '../src/render/board/geometry';
import { openGame, worldToScreen } from './game';

/** From a small phone to 4K, in both orientations. */
const SCREENS = [
  [320, 568],
  [390, 844],
  [768, 1024],
  [1280, 720],
  [1920, 1080],
  [3840, 2160],
].flatMap(([width = 0, height = 0]) => [
  { width, height },
  { width: height, height: width },
]);

/** Just inside each outer corner of the frame, on top of it. */
const EDGE = (BOARD_HALF + FRAME_THICKNESS) * 0.97;
const FRAME_CORNERS = [-1, 1].flatMap((sx) =>
  [-1, 1].map((sz) => [sx * EDGE, SURFACE_HEIGHT + FRAME_HEIGHT, sz * EDGE] as const),
);

/** The colour on screen at one point. */
async function colourAt(
  page: Page,
  point: { x: number; y: number },
): Promise<[number, number, number]> {
  const shot = await page.screenshot({
    clip: { x: Math.round(point.x), y: Math.round(point.y), width: 1, height: 1 },
  });
  const { data } = PNG.sync.read(shot);
  return [data[0] ?? 0, data[1] ?? 0, data[2] ?? 0];
}

const overlaps = (
  a: { x: number; y: number; width: number; height: number },
  b: { x: number; y: number; width: number; height: number },
) => a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;

test.describe('the whole board is on screen', () => {
  for (const screen of SCREENS) {
    test(`at ${screen.width}×${screen.height}`, async ({ page }, testInfo) => {
      test.skip(
        testInfo.project.name !== 'desktop-chrome',
        'One browser is enough: sizes are set here',
      );
      await page.setViewportSize(screen);
      await openGame(page);

      // The HUD keeps clear of the play area.
      const area = await page.locator('[data-play-area]').boundingBox();
      const header = await page.locator('header').boundingBox();
      const footer = await page.locator('footer').boundingBox();
      if (!area || !header || !footer) throw new Error('Missing layout');
      expect(overlaps(area, header)).toBe(false);
      expect(overlaps(area, footer)).toBe(false);

      for (const corner of FRAME_CORNERS) {
        const point = await worldToScreen(page, corner);
        // Inside the play area, and actually drawn there (not the white page behind).
        expect(point.x).toBeGreaterThanOrEqual(area.x);
        expect(point.x).toBeLessThanOrEqual(area.x + area.width);
        expect(point.y).toBeGreaterThanOrEqual(area.y);
        expect(point.y).toBeLessThanOrEqual(area.y + area.height);
        const [r, g, b] = await colourAt(page, point);
        expect(Math.min(r, g, b), `colour at ${corner.join(', ')}`).toBeLessThan(200);
      }
    });
  }
});
