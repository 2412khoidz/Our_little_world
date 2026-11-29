import { expect, test, type Page } from '@playwright/test';
import type Phaser from 'phaser';
import type { MapId } from '../../src/shared/types';
import { seedDevCouple, emitVqgJump } from './helpers/extendedWorldVqg';

test.use({ trace: 'off', screenshot: 'off', video: 'off' });

type Region = { x: number; y: number; radius: number };

async function sampleLight(page: Page, region?: Region) {
  return page.evaluate(async (region) => {
    const game = (window as unknown as { __OLW_DEV_GAME__: Phaser.Game }).__OLW_DEV_GAME__;
    return new Promise<{ luminance: number; red: number; green: number; blue: number }>((resolve, reject) => game.events.once('postrender', () => {
      const { width, height } = game.canvas;
      const camera = game.scene.getScene('WorldScene').cameras.main;
      const extent = region ? Math.max(2, Math.floor(region.radius * camera.zoom)) : 0;
      const x = region ? Math.floor((region.x - camera.worldView.x) * camera.zoom) - extent : Math.floor(width * 0.3);
      const y = region ? Math.floor((region.y - camera.worldView.y) * camera.zoom) - extent : Math.floor(height * 0.3);
      const w = region ? extent * 2 : Math.floor(width * 0.4);
      const h = region ? extent * 2 : Math.floor(height * 0.4);
      if (x < 0 || y < 0 || x + w > width || y + h > height) {
        reject(new Error(`Lighting sample ${region?.x}, ${region?.y} is outside gameplay camera ${camera.worldView.x}, ${camera.worldView.y} (${width} × ${height}, zoom ${camera.zoom})`));
        return;
      }
      const gl = 'gl' in game.renderer ? game.renderer.gl as WebGLRenderingContext : null;
      const data = new Uint8Array(w * h * 4);
      if (gl) gl.readPixels(x, height - y - h, w, h, gl.RGBA, gl.UNSIGNED_BYTE, data);
      else data.set(game.canvas.getContext('2d')!.getImageData(x, y, w, h).data);
      let red = 0;
      let green = 0;
      let blue = 0;
      for (let i = 0; i < data.length; i += 4) {
        red += data[i] ?? 0;
        green += data[i + 1] ?? 0;
        blue += data[i + 2] ?? 0;
      }
      const pixels = w * h;
      resolve({ luminance: (red * 0.2126 + green * 0.7152 + blue * 0.0722) / pixels,
        red: red / pixels, green: green / pixels, blue: blue / pixels });
    }));
  }, region);
}

async function sceneLight(page: Page) { return (await sampleLight(page)).luminance; }

test('ENV.2 keeps the gameplay clock read-only while previewing weather and lighting', async ({ page, baseURL }) => {
  await seedDevCouple(page.request, baseURL!);
  await page.goto('/?extended-world=1&env-preview=1&vqg-capture=1');
  await page.getByTestId('preset-partner-a').click();
  const panel = page.getByTestId('env-preview');
  await expect(panel).toBeVisible({ timeout: 30_000 });
  await emitVqgJump(page, 'farm', 20, 20);
  await expect(panel).toHaveAttribute('data-atlas', 'spring');
  await expect(page.getByRole('button', { name: /Luôn ban|Theo giờ thật/ })).toHaveCount(0);
  await panel.locator('summary').click();
  const hour = panel.getByRole('slider', { name: /Giờ/ });
  await hour.fill('12');

  const inspectAvatar = () => page.evaluate(() => {
    const game = (window as unknown as { __OLW_DEV_GAME__: Phaser.Game }).__OLW_DEV_GAME__;
    const scene = game.scene.getScene('WorldScene') as Phaser.Scene & { localSprite: Phaser.GameObjects.Sprite };
    const { scaleX, scaleY, frame, anims } = scene.localSprite;
    return { scaleX, scaleY, width: frame.width, height: frame.height, zoom: scene.cameras.main.zoom, clip: anims.currentAnim?.key };
  });

  const original = await inspectAvatar();
  await panel.getByLabel('Thời tiết', { exact: true }).selectOption('rainbow');
  await expect(panel).toHaveAttribute('data-weather', 'rainbow');
  const interrupted = await page.evaluate(() => {
    const game = (window as unknown as { __OLW_DEV_GAME__: Phaser.Game }).__OLW_DEV_GAME__;
    const scene = game.scene.getScene('WorldScene') as Phaser.Scene & {
      localSprite: Phaser.GameObjects.Sprite;
      triggerDonorToolSwing(kind: string, force: boolean, impact: boolean): void;
    };
    const base = scene.localSprite.scaleY;
    scene.triggerDonorToolSwing('plant', true, false);
    return new Promise<boolean>((resolve) => {
      const stopAt = performance.now() + 1500;
      function interrupt() {
        if (scene.localSprite.scaleY < base * 0.98) {
          scene.events.off('postupdate', interrupt);
          scene.triggerDonorToolSwing('hoe', true, false);
          resolve(true);
        } else if (performance.now() > stopAt) {
          scene.events.off('postupdate', interrupt);
          resolve(false);
        }
      }
      scene.events.on('postupdate', interrupt);
    });
  });
  expect(interrupted).toBe(true);
  await expect.poll(inspectAvatar).toEqual(original);
  await panel.getByLabel('Mùa', { exact: true }).selectOption('winter');
  await expect(panel).toHaveAttribute('data-atlas', 'winter');
  await hour.fill('22');
  await expect.poll(inspectAvatar).toEqual(original);
  await expect.poll(() => sceneLight(page)).toBeLessThan(65);
  const night = await sceneLight(page);
  await hour.fill('12');
  await expect.poll(() => sceneLight(page)).toBeGreaterThan(night * 1.3);
  await emitVqgJump(page, 'garden', 8, 8);
  await emitVqgJump(page, 'farm', 20, 20);
  await expect(panel).toHaveAttribute('data-atlas', 'winter');
  await expect.poll(inspectAvatar).toEqual(original);
});

test('four times produce distinct gameplay lighting on all five outdoor maps', async ({ page, baseURL }) => {
  test.setTimeout(90_000);
  await seedDevCouple(page.request, baseURL!);
  await page.goto('/?extended-world=1&env-preview=1&vqg-capture=1');
  await page.getByTestId('preset-partner-a').click();
  const canvas = page.getByTestId('game-canvas-host').locator('canvas');
  const panel = page.getByTestId('env-preview');
  await expect(panel).toBeVisible({ timeout: 30_000 });
  await panel.locator('summary').click();
  const hour = panel.getByRole('slider', { name: /Giờ/ });
  await panel.getByLabel('Mùa', { exact: true }).selectOption('summer');
  const cases: readonly { map: MapId; spawn: readonly [number, number]; unlit: Region; water: Region; lit?: Region }[] = [
    { map: 'garden', spawn: [8, 8], unlit: { x: 190, y: 105, radius: 8 }, water: { x: 155, y: 164, radius: 3 } },
    { map: 'farm', spawn: [35, 9], unlit: { x: 622, y: 163, radius: 12 }, water: { x: 522, y: 88, radius: 5 } },
    { map: 'village', spawn: [41, 31], unlit: { x: 730, y: 528, radius: 8 }, water: { x: 584, y: 456, radius: 4 },
      lit: { x: 681, y: 448, radius: 9 } },
    { map: 'forest', spawn: [19, 10], unlit: { x: 268, y: 205, radius: 10 }, water: { x: 389, y: 146, radius: 4 } },
    { map: 'beach', spawn: [24, 23], unlit: { x: 354, y: 392, radius: 8 }, water: { x: 462, y: 432, radius: 4 } },
  ];
  const ambientRatios: Record<string, number> = {};
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  for (const { map, spawn, unlit, water, lit } of cases) {
    await emitVqgJump(page, map, ...spawn);
    await expect(canvas).toHaveAttribute('data-map-id', map);
    await expect(panel).toHaveAttribute('data-atlas', 'summer');
    await hour.fill('12');
    // The lightmap interpolates after every change. Compare settled frames in the same camera.
    await page.waitForTimeout(680);
    const day = (await sampleLight(page, unlit)).luminance;
    const dayWater = await sampleLight(page, water);
    const dayLit = lit ? await sampleLight(page, lit) : null;
    expect(day, `${map} midday terrain`).toBeGreaterThan(42);
    expect(dayWater.blue, `${map} water region`).toBeGreaterThan(51);

    await hour.fill('22');
    await page.waitForTimeout(680);
    const night = (await sampleLight(page, unlit)).luminance;
    const nightWater = await sampleLight(page, water);
    ambientRatios[map] = night / day;
    expect(night, `${map} unlit terrain at night`).toBeLessThan(day * 0.42);
    expect(nightWater.luminance, `${map} dark water`).toBeLessThan(dayWater.luminance * 0.5);
    expect(nightWater.blue, `${map} blue water at night`).toBeGreaterThan(nightWater.green * 1.1);
    if (lit && dayLit) {
      const nightLit = await sampleLight(page, lit);
      expect(nightLit.luminance / dayLit.luminance).toBeGreaterThan(night / day * 1.5);
      expect(nightLit.red).toBeGreaterThan(nightLit.blue * 1.15);
    }

    for (const time of ['5', '18']) {
      await hour.fill(time);
      await page.waitForTimeout(680);
      const twilight = (await sampleLight(page, unlit)).luminance;
      expect(twilight, `${map} ${time}:00 above night`).toBeGreaterThan(night * 1.23);
      expect(twilight, `${map} ${time}:00 below daylight`).toBeLessThan(day * 0.94);
    }
  }
  expect(ambientRatios.forest!).toBeLessThan(ambientRatios.village! * 0.84);
  expect(errors).toEqual([]);
});
