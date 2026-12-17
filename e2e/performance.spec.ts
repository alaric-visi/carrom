import { expect, test } from '@playwright/test';
import { canvasOf, measureFrames, openGame, startAiming, waitForTurnToResolve } from './game';

/** Draw-call budgets per frame, from the improvement plan. */
const HIGH_TIER_BUDGET = 40;
const LOW_TIER_BUDGET = 25;

test.describe('rendering performance', () => {
  test('an idle board draws nothing', async ({ page }) => {
    await openGame(page);
    await page.waitForTimeout(500); // let the camera settle
    const idle = await measureFrames(page, () => page.waitForTimeout(1_000));
    expect(idle.drawnFrames).toBe(0);
  });

  test('aiming stays within the draw-call budget', async ({ page }) => {
    await openGame(page);
    const aiming = await measureFrames(page, () => startAiming(page));
    expect(aiming.drawnFrames).toBeGreaterThan(0);
    expect(aiming.maxDrawCalls).toBeLessThan(HIGH_TIER_BUDGET);
  });

  for (const [tier, budget] of [
    ['high', HIGH_TIER_BUDGET],
    ['medium', HIGH_TIER_BUDGET],
    ['low', LOW_TIER_BUDGET],
  ] as const) {
    test(`the ${tier} tier stays within ${String(budget)} draw calls, aiming and shooting`, async ({
      page,
    }, testInfo) => {
      test.skip(testInfo.project.name !== 'desktop-chrome', 'The tiers draw the same everywhere');
      await openGame(page, `/?quality=${tier}`);
      const shot = await measureFrames(page, async () => {
        await startAiming(page);
        await page.mouse.up();
        await waitForTurnToResolve(page);
      });
      testInfo.annotations.push({ type: 'draw calls', description: String(shot.maxDrawCalls) });
      expect(shot.drawnFrames).toBeGreaterThan(10);
      expect(shot.maxDrawCalls).toBeLessThan(budget);
    });
  }

  test('a slow phone starts at medium quality and drops to low, which is cheaper still', async ({
    page,
  }, testInfo) => {
    test.skip(!testInfo.project.name.startsWith('android'), 'Needs a high-density phone screen');
    // A four-core phone whose frames take 40 ms (25 fps) until told otherwise.
    await page.addInitScript(() => {
      Object.defineProperty(navigator, 'hardwareConcurrency', { get: () => 4 });
      const nextFrame = window.requestAnimationFrame.bind(window);
      const cancelFrame = window.cancelAnimationFrame.bind(window);
      const slow = { on: true };
      Object.assign(window, { slow });
      const cancels = new Map<number, () => void>();
      let lastHandle = 0;
      window.requestAnimationFrame = (callback) => {
        const handle = ++lastHandle;
        const request = () => {
          const frame = nextFrame((time) => {
            cancels.delete(handle);
            callback(time);
          });
          cancels.set(handle, () => {
            cancelFrame(frame);
          });
        };
        if (slow.on) {
          const timer = window.setTimeout(request, 40);
          cancels.set(handle, () => {
            window.clearTimeout(timer);
          });
        } else request();
        return handle;
      };
      window.cancelAnimationFrame = (handle) => {
        cancels.get(handle)?.();
        cancels.delete(handle);
      };
    });
    await openGame(page);
    const pixelRatio = () =>
      canvasOf(page).evaluate((canvas: HTMLCanvasElement) => canvas.width / canvas.clientWidth);
    expect(await pixelRatio()).toBeCloseTo(1.5, 1);

    // The frame rate is judged while pieces move.
    await startAiming(page);
    await page.mouse.up();
    await expect.poll(pixelRatio, { timeout: 30_000 }).toBe(1);
    await page.evaluate(() => {
      (window as unknown as { slow: { on: boolean } }).slow.on = false;
    });
    await waitForTurnToResolve(page);

    const aiming = await measureFrames(page, () => startAiming(page));
    expect(aiming.maxDrawCalls).toBeLessThan(LOW_TIER_BUDGET);
  });

  test('the board comes back after the graphics context is lost', async ({ page }) => {
    await openGame(page);
    // Both calls must go through the same extension object, so it's kept on the canvas.
    const context = (action: 'loseContext' | 'restoreContext') =>
      canvasOf(page).evaluate((canvas: HTMLCanvasElement, action) => {
        const holder = canvas as HTMLCanvasElement & { lost?: WEBGL_lose_context | null };
        holder.lost ??= canvas.getContext('webgl2')?.getExtension('WEBGL_lose_context');
        if (!holder.lost) throw new Error('No WEBGL_lose_context');
        holder.lost[action]();
      }, action);

    await context('loseContext');
    await expect(page.getByRole('alert')).toContainText('Restoring the graphics');

    await context('restoreContext');
    await expect(page.getByRole('alert')).toBeHidden();
    // And the board is drawn again: a blank canvas compresses to a tiny PNG.
    await expect
      .poll(async () => (await canvasOf(page).screenshot()).length, { timeout: 10_000 })
      .toBeGreaterThan(20_000);
  });
});
