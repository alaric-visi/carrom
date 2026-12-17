import { expect, test, type Page } from '@playwright/test';
import { BASELINE_Z } from '../src/game/constants';
import { boardToScreen, canvasOf, openGame, pixelDifference, waitForTurnToResolve } from './game';

interface Point {
  x: number;
  y: number;
}

/** A finger on the screen: real touch events, not a mouse. */
async function fingerOn(page: Page) {
  const cdp = await page.context().newCDPSession(page);
  const touch = (type: 'touchStart' | 'touchMove', point: Point) =>
    cdp.send('Input.dispatchTouchEvent', { type, touchPoints: [point] });
  return {
    /** Puts the finger down at the first point and drags it through the rest. */
    async drag(points: Point[]) {
      const [first, ...rest] = points;
      if (!first) return;
      await touch('touchStart', first);
      for (const point of rest) await touch('touchMove', point);
    },
    async lift() {
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    },
  };
}

/** Drags a finger through the given screen points and lifts it. */
async function swipe(page: Page, points: Point[]) {
  const finger = await fingerOn(page);
  await finger.drag(points);
  await finger.lift();
}

/** Evenly spaced points from a to b, including both. */
const line = (a: Point, b: Point, steps = 8) =>
  Array.from({ length: steps + 1 }, (_, i) => ({
    x: a.x + ((b.x - a.x) * i) / steps,
    y: a.y + ((b.y - a.y) * i) / steps,
  }));

const slider = (page: Page) => page.getByRole('slider', { name: 'Striker position' });

test.describe('touch play', () => {
  test.beforeEach(({ isMobile }) => {
    test.skip(!isMobile, 'Phones only');
  });

  test('the slider under the board places the striker', async ({ page }) => {
    await openGame(page);
    const before = await canvasOf(page).screenshot();
    const box = await slider(page).boundingBox();
    if (!box) throw new Error('No slider');
    const centre = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
    await swipe(page, line(centre, { x: box.x + box.width - 4, y: centre.y }));

    expect(Number(await slider(page).inputValue())).toBeGreaterThan(1);
    await expect
      .poll(async () => pixelDifference(before, await canvasOf(page).screenshot()))
      .toBeGreaterThan(0.001);
  });

  test('dragging sideways anywhere on the board places the striker', async ({ page }) => {
    await openGame(page);
    const from = await boardToScreen(page, -1, BASELINE_Z + 0.4);
    const to = await boardToScreen(page, -1.6, BASELINE_Z + 0.4);
    await swipe(page, line(from, to));
    expect(Number(await slider(page).inputValue())).toBeCloseTo(-0.6, 1);
  });

  test('pulling back from away from the striker aims and shoots', async ({ page }) => {
    await openGame(page);
    // Start well to the side of the striker, so the finger never covers it.
    const from = await boardToScreen(page, 0.8, BASELINE_Z + 0.2);
    const to = await boardToScreen(page, 0.8, BASELINE_Z + 1);
    const finger = await fingerOn(page);
    await finger.drag(line(from, to));
    await expect(page.getByText('Release to shoot!')).toBeVisible();
    await expect(page.getByRole('meter', { name: 'Shot power' })).toBeVisible();

    await finger.lift();
    await expect(page.getByText('Waiting for pieces to stop...')).toBeVisible();
    await waitForTurnToResolve(page);
  });

  test('pulling back and returning to the start cancels the shot', async ({ page }) => {
    await openGame(page);
    const from = await boardToScreen(page, 0.8, BASELINE_Z + 0.2);
    const back = await boardToScreen(page, 0.8, BASELINE_Z + 0.9);
    const finger = await fingerOn(page);
    await finger.drag([...line(from, back), ...line(back, from)]);
    await expect(page.getByText('Pull back further, or let go to cancel')).toBeVisible();

    await finger.lift();
    await expect(page.getByText(/turn - Drag sideways to place/)).toBeVisible();
    await expect(page.getByText('Waiting for pieces to stop...')).toBeHidden();
  });
});
