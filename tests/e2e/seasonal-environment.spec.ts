import { expect, test, type Page } from '@playwright/test';
import type Phaser from 'phaser';
import { seedDevCouple, vqgJumpMap } from './helpers/extendedWorldVqg';

test.use({ trace: 'off', screenshot: 'off', video: 'off' });

/** Samples only in memory, during Phaser's render event while the framebuffer is valid. */
async function frameMetrics(page: Page, compareWeather = false, point?: { x: number; y: number }) {
  return page.evaluate(async ({ compare, point }) => {
    const game = (window as unknown as { __OLW_DEV_GAME__: Phaser.Game }).__OLW_DEV_GAME__;
    const scene = game.scene.getScene('WorldScene');
    const w = game.canvas.width;
    const h = game.canvas.height;
    const gl = 'gl' in game.renderer ? game.renderer.gl as WebGLRenderingContext : null;
    const sample = () => new Promise<Uint8Array>((resolve) => {
      game.events.once('postrender', () => {
        if (gl) {
          const pixels = new Uint8Array(w * h * 4);
          gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, pixels);
          resolve(pixels);
        } else {
          const pixels = game.canvas.getContext('2d')!.getImageData(0, 0, w, h).data;
          resolve(new Uint8Array(pixels.buffer));
        }
      });
    });
    const active = await sample();
    const effects = compare ? scene.children.getChildren().filter(
      (object): object is Phaser.GameObjects.Particles.ParticleEmitter =>
        'depth' in object && typeof object.depth === 'number' && object.depth >= 9710 && object.depth <= 9725 &&
        'visible' in object && object.visible === true,
    ) : [];
    if (compare) game.events.once('prerender', () => {
      for (const object of effects) object.setVisible(false);
    });
    const plain = compare ? await sample() : active;
    for (const object of effects) object.setVisible(true);
    let total = 0;
    let diff = 0;
    for (let i = 0; i < active.length; i += 16) {
      const r = active[i] ?? 0;
      const g = active[i + 1] ?? 0;
      const b = active[i + 2] ?? 0;
      total += (r + g * 2 + b) / 4;
      if (compare && Math.abs(r - (plain[i] ?? 0)) + Math.abs(g - (plain[i + 1] ?? 0)) + Math.abs(b - (plain[i + 2] ?? 0)) > 38) diff += 1;
    }
    let sampleGreen: number | undefined;
    if (point) {
      const cam = scene.cameras.main;
      const sx = Math.round((point.x - cam.worldView.x) * cam.zoom);
      const sy = Math.round((point.y - cam.worldView.y) * cam.zoom);
      if (sx >= 0 && sx < w && sy >= 0 && sy < h) {
        sampleGreen = active[((gl ? h - 1 - sy : sy) * w + sx) * 4 + 1];
      }
    }
    return { light: total / (active.length / 16), changed: diff / (active.length / 16), sampleGreen };
  }, { compare: compareWeather, point });
}

async function waitForWorldFade(page: Page): Promise<void> {
  await page.waitForFunction(() => {
    const game = (window as unknown as { __OLW_DEV_GAME__: Phaser.Game }).__OLW_DEV_GAME__;
    return !game.scene.getScene('WorldScene').cameras.main.fadeEffect.isRunning;
  });
}

test('DEV panel is reachable and farm seasonal atlas swaps keep the player in place', async ({ page, baseURL }, testInfo) => {
  test.setTimeout(75_000);
  await seedDevCouple(page.request, baseURL!);
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.goto('/?extended-world=1&env-preview=1');
  await page.getByTestId('preset-partner-a').click();
  const canvas = page.getByTestId('game-canvas-host').locator('canvas');
  const panel = page.getByTestId('env-preview');
  await expect(panel).toBeVisible({ timeout: 30_000 });
  await expect(panel).toHaveAttribute('data-weather', 'indoor');
  await expect(panel).toHaveAttribute('data-quality', testInfo.project.name.includes('iphone') ? 'low' : 'high');
  if (testInfo.project.name.includes('iphone')) await page.getByTestId('nav-menu').click();
  await page.getByTestId('nav-farm').click();
  await expect(panel).toHaveAttribute('data-atlas', 'spring');
  await panel.locator('summary').click();
  const season = panel.getByLabel('Mùa', { exact: true });
  const tileX = (await canvas.getAttribute('data-player-tile-x'))!;
  const tileY = (await canvas.getAttribute('data-player-tile-y'))!;
  for (const variant of ['summer', 'fall', 'winter', 'spring']) {
    await season.selectOption(variant);
    await expect(panel).toHaveAttribute('data-atlas', variant);
    await expect(canvas).toHaveAttribute('data-map-id', 'farm');
    await expect(canvas).toHaveAttribute('data-player-tile-x', tileX);
    await expect(canvas).toHaveAttribute('data-player-tile-y', tileY);
  }
  expect(errors).toEqual([]);
});

test('season overrides and visible weather follow the camera across outdoor maps', async ({ page, baseURL }) => {
  test.setTimeout(120_000);
  await seedDevCouple(page.request, baseURL!);
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.goto('/?extended-world=1&vqg-capture=1&env-preview=1');
  await page.getByTestId('preset-partner-a').click();
  const canvas = page.getByTestId('game-canvas-host').locator('canvas');
  const panel = page.getByTestId('env-preview');
  await expect(panel).toBeVisible({ timeout: 30_000 });
  await vqgJumpMap(page, canvas, 'farm', 32, 9);
  await expect(panel).toHaveAttribute('data-atlas', 'spring');
  await panel.locator('summary').click();
  await waitForWorldFade(page);

  const season = panel.getByLabel('Mùa', { exact: true });
  const weather = panel.getByLabel('Thời tiết', { exact: true });
  const hour = panel.getByRole('slider', { name: /Giờ/ });
  const intensity = panel.getByRole('slider', { name: /Cường độ/ });
  await season.selectOption('summer');
  await expect(panel).toHaveAttribute('data-atlas', 'summer');
  const pond = { x: 32.5 * 16, y: 5.5 * 16 };
  const dayFrame = await frameMetrics(page, false, pond);
  const day = dayFrame.light;
  expect(day).toBeGreaterThan(40);
  expect(dayFrame.sampleGreen).toBeGreaterThan(70);
  await hour.fill('18.5');
  await expect.poll(async () => (await frameMetrics(page)).light).toBeLessThan(day * 0.93);
  await hour.fill('22');
  await expect.poll(async () => (await frameMetrics(page)).light).toBeLessThan(day * 0.5);
  await expect.poll(async () => (await frameMetrics(page, false, pond)).sampleGreen).toBeLessThan(dayFrame.sampleGreen! * 0.4);
  await hour.fill('12');
  await expect.poll(async () => (await frameMetrics(page)).light).toBeGreaterThan(day * 0.95);
  await intensity.fill('1');
  await weather.selectOption('cloudy');
  await expect.poll(async () => (await frameMetrics(page)).light).toBeLessThan(day * 0.98);

  for (const preset of ['rain', 'storm', 'snow', 'windy', 'fog', 'rainbow'] as const) {
    await weather.selectOption(preset);
    await expect.poll(async () => (await frameMetrics(page, true)).changed, { message: `Frame pixels for ${preset}` }).toBeGreaterThan(0.0011);
  }
  await weather.selectOption('rain');
  await weather.selectOption('sunny');
  await expect.poll(async () => (await frameMetrics(page, true)).changed, { message: 'Rainbow after rain' }).toBeGreaterThan(0.0011);
  await season.selectOption('winter');
  await weather.selectOption('snow');
  for (const [map, x, y] of [['village', 26, 24], ['forest', 9, 29], ['garden', 8, 8], ['beach', 23, 17]] as const) {
    await vqgJumpMap(page, canvas, map, x, y);
    await expect(panel).toHaveAttribute('data-atlas', 'winter');
    await expect(panel).toHaveAttribute('data-weather', 'snow');
    await waitForWorldFade(page);
    await expect.poll(async () => (await frameMetrics(page, true)).changed, { message: `Snow on ${map}` }).toBeGreaterThan(0.001);
    const winterLight = (await frameMetrics(page)).light;
    await season.selectOption('fall');
    await expect(panel).toHaveAttribute('data-atlas', 'fall');
    await season.selectOption('summer');
    await expect(panel).toHaveAttribute('data-atlas', 'summer');
    await expect.poll(async () => Math.abs((await frameMetrics(page)).light - winterLight), { message: `Seasonal pixels on ${map}` }).toBeGreaterThan(0.6);
    await season.selectOption('spring');
    await expect(panel).toHaveAttribute('data-atlas', 'spring');
    await season.selectOption('winter');
  }
  await vqgJumpMap(page, canvas, 'home', 8, 8);
  await expect(panel).toHaveAttribute('data-weather', 'indoor');
  await expect(panel).toHaveAttribute('data-atlas', '');
  await waitForWorldFade(page);
  await expect.poll(async () => (await frameMetrics(page, true)).changed).toBeLessThan(0.003);
  expect(errors).toEqual([]);
});
