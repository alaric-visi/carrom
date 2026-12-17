import { writeFile, mkdir } from 'node:fs/promises';
import { test } from '@playwright/test';
import { measureFrames, openGame, startAiming } from './game';

// Records how the game looks and performs, so later phases can be compared to it.
// Run with: CAPTURE_BASELINE=1 npx playwright test baseline
// CAPTURE_BASELINE=phase-4 writes to docs/baseline/phase-4 instead, keeping the original.
test('capture baseline screenshot and metrics', async ({ page }, testInfo) => {
  const capture = process.env.CAPTURE_BASELINE;
  test.skip(!capture, 'Set CAPTURE_BASELINE=1 to refresh docs/baseline');
  const dir =
    capture && /^[\w-]+$/.test(capture) && capture !== '1'
      ? `docs/baseline/${capture}`
      : 'docs/baseline';
  await mkdir(dir, { recursive: true });

  await openGame(page);
  await page.waitForTimeout(1_000); // let the turn camera settle

  const project = testInfo.project.name;
  await page.screenshot({ path: `${dir}/${project}.png` });
  const viewport = page.viewportSize();
  // Frames are only drawn while something changes, so measure while aiming.
  const { maxDrawCalls } = await measureFrames(page, () => startAiming(page));
  await page.mouse.up();
  const metrics = { project, viewport, drawCallsPerFrame: maxDrawCalls };
  await writeFile(`${dir}/${project}.json`, JSON.stringify(metrics, null, 2) + '\n');
});
