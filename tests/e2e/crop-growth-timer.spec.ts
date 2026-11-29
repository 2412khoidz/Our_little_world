import { expect, test, type Locator } from '@playwright/test';
import { emitVqgJump, enterExtendedWorldGame } from './helpers/extendedWorldVqg';

test.use({ trace: 'off', screenshot: 'off', video: 'off' });
test.skip(process.env.OLW_M02_QA !== '1', 'Requires a fresh isolated M0.2 save at normal growth speed');

async function cropPoint(canvas: Locator, x: number, y: number) {
  return canvas.evaluate((element, tile) => {
    const rect = element.getBoundingClientRect();
    const { camWidth, camHeight, camViewX, camViewY, camZoom } = (element as HTMLCanvasElement).dataset;
    return {
      x: rect.left + ((tile.x + 0.5) * 16 - Number(camViewX)) * Number(camZoom) * rect.width / Number(camWidth),
      y: rect.top + ((tile.y + 0.5) * 16 - Number(camViewY)) * Number(camZoom) * rect.height / Number(camHeight),
    };
  }, { x, y });
}

test('shows one live crop timer on hover or tap and keeps it clear of the HUD', async ({
  baseURL, page, isMobile,
}) => {
  const canvas = await enterExtendedWorldGame(page, baseURL!);
  await emitVqgJump(page, 'farm', 20, 20);
  await expect(canvas).toHaveAttribute('data-map-id', 'farm');
  await expect(canvas).toHaveAttribute('data-player-tile-x', '20');
  const timer = page.getByTestId('crop-growth-timer');
  await expect(timer).toHaveCount(0);
  const choose = async (x: number) => {
    const p = await cropPoint(canvas, x, 19);
    if (isMobile) await page.touchscreen.tap(p.x, p.y);
    else await page.mouse.move(p.x, p.y);
  };
  await choose(20);
  await expect(timer).toBeVisible();
  await expect(timer).toHaveAttribute('data-plot-id', '112');
  await expect(timer).toContainText('Bắp cải');
  const digits = timer.locator('time');
  await expect(digits).toHaveText(/^\d{2,}:\d{2}$/);
  const initial = await digits.textContent();
  await expect(digits).not.toHaveText(initial!, { timeout: 2500 });
  await expect(timer.locator('.crop-timer__track')).toBeVisible();
  await expect(timer.locator('.crop-timer__digit').first()).toHaveCSS('background-image', /data:image\/png/);

  const bounds = (await timer.boundingBox())!;
  const hotbar = (await page.getByTestId('physical-hotbar').boundingBox())!;
  expect(bounds.x >= hotbar.x + hotbar.width || bounds.x + bounds.width <= hotbar.x ||
    bounds.y >= hotbar.y + hotbar.height || bounds.y + bounds.height <= hotbar.y).toBeTruthy();
  if (isMobile) {
    const joystick = (await page.getByTestId('touch-joystick').boundingBox())!;
    expect(bounds.x >= joystick.x + joystick.width || bounds.x + bounds.width <= joystick.x ||
      bounds.y >= joystick.y + joystick.height || bounds.y + bounds.height <= joystick.y).toBeTruthy();
  } else {
    await choose(21);
    await expect(timer).toHaveAttribute('data-ready', 'true');
    await expect(timer).toContainText('Đã chín');
  }

  await choose(19);
  await expect(timer).toHaveCount(0);
});
