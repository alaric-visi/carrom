import { expect, type Locator, type Page } from '@playwright/test';
import { PNG } from 'pngjs';
import { BASELINE_Z, COIN_Y } from '../src/game/constants';
import { fitFraming, poseFor, project, type Vec3 } from '../src/render/cameraFit';

/** The title screen shown when the game loads. */
export const titleScreen = (page: Page): Locator => page.getByRole('dialog', { name: 'Carrom' });

/**
 * Chooses a mode on the title screen, picks any options (by their labels) in
 * the New Game dialog that follows, and starts.
 */
export async function startFromTitle(
  page: Page,
  mode: 'Two Players' | 'Play the Computer' = 'Two Players',
  options: readonly string[] = [],
): Promise<void> {
  await titleScreen(page).getByRole('button', { name: mode }).click();
  const dialog = page.getByRole('dialog', { name: 'New Game' });
  for (const option of options) await dialog.getByText(option, { exact: true }).click();
  await dialog.getByRole('button', { name: 'Start' }).click();
  await expect(dialog).toBeHidden();
}

/** Starts each page load with these preferences saved, as a returning player would have. */
export async function withPreferences(
  page: Page,
  preferences: Readonly<Record<string, unknown>>,
): Promise<void> {
  await page.addInitScript((saved) => {
    localStorage.setItem('carrom-preferences', JSON.stringify(saved));
  }, preferences);
}

/**
 * Loads the game, starts a two-player game from the title screen, and waits
 * until the 3D board has actually been drawn.
 */
export async function openGame(page: Page, path = '/'): Promise<void> {
  await page.goto(path);
  await startFromTitle(page);
  await boardDrawn(page);
}

/** Waits until the 3D board has actually been drawn. */
export async function boardDrawn(page: Page): Promise<void> {
  const canvas = page.locator('canvas');
  await expect(canvas).toBeVisible();
  // A blank canvas compresses to a tiny PNG; a drawn board is far larger.
  await expect
    .poll(async () => (await canvas.screenshot()).length, { timeout: 20_000 })
    .toBeGreaterThan(20_000);
}

/**
 * Projects a world point to screen pixels, using the same camera fit as the
 * game at the start of player 1's turn.
 */
export async function worldToScreen(page: Page, point: Vec3): Promise<{ x: number; y: number }> {
  const canvas = await page.locator('canvas').boundingBox();
  const area = await page.locator('[data-play-area]').boundingBox();
  if (!canvas || !area) throw new Error('The game canvas or play area has no layout box');

  const size = { width: canvas.width, height: canvas.height };
  const free = {
    x: area.x - canvas.x,
    y: area.y - canvas.y,
    width: area.width,
    height: area.height,
  };
  const pose = poseFor(fitFraming(size, free), 0, free);
  const screen = project(pose, size, point);
  return { x: canvas.x + screen.x, y: canvas.y + screen.y };
}

/** A point on the board (x, z), at the height of the invisible plane that receives pointer input. */
export const boardToScreen = (page: Page, x: number, z: number) =>
  worldToScreen(page, [x, COIN_Y, z]);

async function moveTo(page: Page, x: number, z: number, steps = 8) {
  const point = await boardToScreen(page, x, z);
  await page.mouse.move(point.x, point.y, { steps });
}

/**
 * Presses on player 1's striker (at the centre of the baseline) and pulls back
 * to the board point `pullTo`. The shot will go in the opposite direction.
 * The first movement is straight back, which tells the game this is an aim and
 * not a sideways placement.
 */
export async function aimFrom(page: Page, pullTo: readonly [x: number, z: number]) {
  await moveTo(page, 0, BASELINE_Z, 1);
  await page.mouse.down();
  await moveTo(page, 0, BASELINE_Z + 0.2, 4);
  await moveTo(page, ...pullTo);
}

/** Pulls straight back from the striker, aiming up the board into the coins. */
export async function startAiming(page: Page): Promise<void> {
  await aimFrom(page, [-0.02, BASELINE_Z + 0.4]);
}

/** Fraction of pixels (0-1) that differ noticeably between two PNG screenshots. */
export function pixelDifference(a: Buffer, b: Buffer): number {
  const first = PNG.sync.read(a);
  const second = PNG.sync.read(b);
  if (first.width !== second.width || first.height !== second.height) return 1;
  let differing = 0;
  for (let i = 0; i < first.data.length; i += 4) {
    const delta = Math.max(
      Math.abs((first.data[i] ?? 0) - (second.data[i] ?? 0)),
      Math.abs((first.data[i + 1] ?? 0) - (second.data[i + 1] ?? 0)),
      Math.abs((first.data[i + 2] ?? 0) - (second.data[i + 2] ?? 0)),
    );
    if (delta > 32) differing++;
  }
  return differing / (first.width * first.height);
}

/** Waits for the pieces to stop and the next turn's prompt to appear. */
export async function waitForTurnToResolve(page: Page): Promise<void> {
  await expect(page.getByText(/turn - Drag sideways to place/)).toBeVisible({ timeout: 20_000 });
}

export const canvasOf = (page: Page): Locator => page.locator('canvas');

/** The message over the board saying what the last shot did. */
export const toast = (page: Page): Locator => page.locator('[data-toast]');

/** The pause menu. */
export const pauseMenu = (page: Page): Locator => page.getByRole('dialog', { name: 'Paused' });

/** Opens the pause menu, if it isn't open already, and returns one of its buttons. */
export async function menuItem(page: Page, name: string | RegExp): Promise<Locator> {
  const menu = pauseMenu(page);
  if (!(await menu.isVisible())) await page.getByRole('button', { name: 'Pause' }).click();
  return menu.getByRole('button', { name });
}

/**
 * Changes settings from the pause menu, each by its question and the option's
 * label (say `{ Board: 'Teak & Copper' }`), then goes back to the game.
 */
export async function changeSettings(
  page: Page,
  choices: Readonly<Record<string, string>>,
): Promise<void> {
  await (await menuItem(page, 'Settings')).click();
  const sheet = page.getByRole('dialog', { name: 'Settings' });
  for (const [question, option] of Object.entries(choices)) {
    // The radio button itself is hidden behind its label, styled as a button.
    const group = sheet.getByRole('group', { name: question });
    await group.getByText(option, { exact: true }).click();
    await expect(group.getByRole('radio', { name: option, exact: true })).toBeChecked();
  }
  await sheet.getByRole('button', { name: 'Close' }).click();
  await pauseMenu(page).getByRole('button', { name: 'Resume' }).click();
  await expect(pauseMenu(page)).toBeHidden();
}

export interface FrameStats {
  /** Frames in which anything was drawn. */
  readonly drawnFrames: number;
  /** The most WebGL draw calls made in any one frame. */
  readonly maxDrawCalls: number;
}

/**
 * Counts what the game draws while `action` runs. The canvas only draws when
 * something changes, so an idle board should draw nothing at all.
 */
export async function measureFrames(
  page: Page,
  action: () => Promise<unknown>,
): Promise<FrameStats> {
  await page.evaluate(() => {
    const proto = WebGL2RenderingContext.prototype;
    // Wrapped with a Proxy below, so each call still runs with the right `this`.
    // eslint-disable-next-line @typescript-eslint/unbound-method
    const { drawElements, drawArrays, drawElementsInstanced, drawArraysInstanced } = proto;
    const stats = { calls: 0, drawnFrames: 0, maxDrawCalls: 0, running: true };
    const counting = <T extends (...args: never[]) => void>(method: T): T =>
      new Proxy(method, {
        apply(target, thisArg, args) {
          stats.calls++;
          return Reflect.apply(target, thisArg, args) as unknown;
        },
      });
    proto.drawElements = counting(drawElements);
    proto.drawArrays = counting(drawArrays);
    proto.drawElementsInstanced = counting(drawElementsInstanced);
    proto.drawArraysInstanced = counting(drawArraysInstanced);

    // Everything drawn between two animation frames belongs to one frame.
    const tick = () => {
      if (stats.calls > 0) {
        stats.drawnFrames++;
        stats.maxDrawCalls = Math.max(stats.maxDrawCalls, stats.calls);
      }
      stats.calls = 0;
      if (stats.running) requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);

    const stop = () => {
      stats.running = false;
      Object.assign(proto, {
        drawElements,
        drawArrays,
        drawElementsInstanced,
        drawArraysInstanced,
      });
      return { drawnFrames: stats.drawnFrames, maxDrawCalls: stats.maxDrawCalls };
    };
    Object.assign(window, { stopMeasuringFrames: stop });
  });
  await action();
  // Let the last frame finish before reading.
  await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(resolve)));
  return page.evaluate(() =>
    (window as unknown as { stopMeasuringFrames: () => FrameStats }).stopMeasuringFrames(),
  );
}
