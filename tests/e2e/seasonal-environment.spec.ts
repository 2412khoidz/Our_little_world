import { expect, test } from '@playwright/test';
import { seedDevCouple, vqgJumpMap } from './helpers/extendedWorldVqg';

test.use({ trace: 'off', screenshot: 'off', video: 'off' });

test('farm seasons swap in place, weather stays local, and interiors stay dry', async ({ page, baseURL }, testInfo) => {
  test.setTimeout(90_000);
  await seedDevCouple(page.request, baseURL!);
  const errors: string[] = [];
  const atlasRequests: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('request', (request) => {
    if (request.resourceType() === 'image' && /\/farm-(spring|fall|winter)\.png(?:\?|$)/.test(request.url())) {
      atlasRequests.push(request.url());
    }
  });

  await page.goto('/?extended-world=1&vqg-capture=1&env-preview=1');
  await page.getByTestId('preset-partner-a').click();
  const canvas = page.getByTestId('game-canvas-host').locator('canvas');
  const panel = page.getByTestId('env-preview');
  await expect(panel).toBeVisible({ timeout: 30_000 });
  await expect(panel).toHaveAttribute('data-weather', 'indoor');
  await expect(panel).toHaveAttribute('data-quality', testInfo.project.name.includes('iphone') ? 'low' : 'high');
  expect(atlasRequests).toHaveLength(0);
  await vqgJumpMap(page, canvas, 'farm', 60, 22);
  await expect(panel).toHaveAttribute('data-atlas', 'spring');
  expect(atlasRequests).toHaveLength(1);
  await panel.locator('summary').click();

  const season = panel.getByLabel('Mùa', { exact: true });
  const weather = panel.getByLabel('Thời tiết', { exact: true });
  const tileX = (await canvas.getAttribute('data-player-tile-x'))!;
  const tileY = (await canvas.getAttribute('data-player-tile-y'))!;
  for (const variant of ['summer', 'fall', 'winter', 'spring']) {
    await season.selectOption(variant);
    await expect(panel).toHaveAttribute('data-atlas', variant);
    await expect(canvas).toHaveAttribute('data-map-id', 'farm');
    await expect(canvas).toHaveAttribute('data-player-tile-x', tileX);
    await expect(canvas).toHaveAttribute('data-player-tile-y', tileY);
  }
  expect(atlasRequests.some((url) => url.includes('farm-winter.png'))).toBe(true);
  expect(atlasRequests.some((url) => url.includes('farm-fall.png'))).toBe(true);

  await season.selectOption('winter');
  await season.selectOption('fall');
  await season.selectOption('summer');
  await expect(panel).toHaveAttribute('data-atlas', 'summer');
  await panel.getByRole('slider', { name: /Giờ/ }).fill('22');
  await panel.getByRole('slider', { name: /Cường độ/ }).fill('1');
  await panel.getByLabel('Hiệu ứng', { exact: true }).selectOption('low');
  for (const value of ['cloudy', 'rain', 'snow', 'windy', 'fog', 'rainbow', 'storm']) {
    await weather.selectOption(value);
    await expect(panel).toHaveAttribute('data-weather', value);
  }
  await expect(panel).toHaveAttribute('data-quality', 'low');
  await vqgJumpMap(page, canvas, 'home', 8, 8);
  await expect(panel).toHaveAttribute('data-weather', 'indoor');
  await expect(panel).toHaveAttribute('data-atlas', '');
  await vqgJumpMap(page, canvas, 'farm', 60, 22);
  await expect(panel).toHaveAttribute('data-atlas', 'summer');
  await expect(panel).toHaveAttribute('data-weather', 'storm');
  expect(errors).toEqual([]);
});
