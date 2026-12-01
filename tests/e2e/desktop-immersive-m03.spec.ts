import { expect, test, type Locator, type Page } from '@playwright/test';
import type Phaser from 'phaser';
import { seedDevCouple, emitVqgJump } from './helpers/extendedWorldVqg';

test.use({ trace: 'off', screenshot: 'off', video: 'off', actionTimeout: 10_000 });
test.skip(({ isMobile }) => isMobile, 'Desktop HUD');

const physical = process.env.OLW_DEV_LAN_PHYSICAL_INVENTORY === '1';
const shell = (page: Page) => page.locator('.app-shell');
const bar = (page: Page) => page.getByTestId(physical ? 'physical-hotbar' : 'game-hotbar');

type DesktopTestWindow = Window & {
  __OLW_DEV_GAME__: Phaser.Game;
};

async function enter(page: Page, devTools = false) {
  await page.goto('/?extended-world=1&vqg-capture=1&living-pet=1' + (devTools ? '&dev-tools=1' : ''));
  await page.getByTestId('preset-partner-a').click();
  const canvas = page.getByTestId('game-canvas-host').locator('canvas');
  await expect(canvas).toHaveAttribute('data-map-id', 'home', { timeout: 30_000 });
  await expect(bar(page)).toBeVisible();
  return canvas;
}

async function settings(page: Page) {
  await page.getByTestId('nav-menu').click();
  await page.getByTestId('menu-settings').click();
  const pane = page.getByTestId('desktop-settings');
  await expect(pane).toBeVisible();
  return pane;
}

async function closeSettings(page: Page, pane: Locator) {
  await pane.getByRole('button', { name: 'Quay lại menu' }).click();
  await page.getByRole('dialog', { name: 'Menu chính' }).getByRole('button', { name: 'Đóng', exact: true }).click();
}

async function frameAvatar(page: Page, offsetFromBottom: number, offsetFromCenter = 0) {
  // Fix the real camera at a deterministic edge case without mocking the hotbar signal.
  await page.evaluate(({ bottom, center }) => {
    const game = (window as unknown as DesktopTestWindow).__OLW_DEV_GAME__;
    const scene = game.scene.getScene('WorldScene') as Phaser.Scene & { localSprite: Phaser.GameObjects.Sprite };
    const camera = scene.cameras.main;
    camera.stopFollow();
    camera.removeBounds();
    camera.centerOn(
      scene.localSprite.x - center / camera.zoom,
      scene.localSprite.y - (camera.height / 2 - bottom) / camera.zoom,
    );
  }, { bottom: offsetFromBottom, center: offsetFromCenter });
}

async function expectFillsViewport(canvas: Locator, width: number, height: number) {
  await expect(canvas).toHaveAttribute('data-cam-width', String(width));
  await expect(canvas).toHaveAttribute('data-cam-height', String(height));
  await expect.poll(() => canvas.boundingBox()).toEqual({ x: 0, y: 0, width, height });
}

test.beforeEach(async ({ request, baseURL }) => seedDevCouple(request, baseURL!));

test('compact floating HUD fits all desktop target sizes and preferences persist', async ({ page }) => {
  const canvas = await enter(page);
  const hud = page.getByTestId('desktop-hud');
  const clock = page.getByTestId('world-clock-hud');
  const menu = page.getByRole('dialog', { name: 'Menu chính' });
  const shortcuts = page.locator('.desktop-hud__left');
  await expect(hud).toBeVisible();
  await expect(page.locator('.top-status-bar, .quick-nav')).toHaveCount(0);
  await expect(page.getByTestId('world-clock-wallet')).toBeVisible();
  await expect(clock).toContainText(/N\d+ .+ · Năm \d+/);
  await expect(clock).toContainText(/\d\d:\d\d/);
  await expect(page.getByTestId('partner-presence-pill')).toContainText('Nắng');
  await expect(page.getByTestId('nav-dev-tools')).toHaveCount(0);
  const initialClockWidth = (await clock.boundingBox())!.width;
  for (const [width, height] of [[1280, 720], [1920, 1080], [2560, 1600]] as const) {
    await page.setViewportSize({ width, height });
    await expectFillsViewport(canvas, width, height);
    const pane = await settings(page);
    await expect(pane.getByRole('slider')).toHaveCount(3);
    await pane.getByLabel('Kích thước HUD').selectOption('1.3');
    await pane.getByLabel('Vị trí thanh vật phẩm').selectOption('top');
    await closeSettings(page, pane);
    await expect(shell(page)).toHaveAttribute('data-hotbar-position', 'top');
    const tray = (await bar(page).boundingBox())!;
    const date = (await clock.boundingBox())!;
    const controls = (await shortcuts.boundingBox())!;
    expect(tray.y).toBeLessThanOrEqual(16);
    expect(tray.x + tray.width / 2).toBeCloseTo(width / 2, 0);
    expect(controls.x + controls.width).toBeLessThan(tray.x);
    expect(tray.x + tray.width).toBeLessThan(date.x);
    expect(date.width).toBeGreaterThan(initialClockWidth * 1.25);
    expect(date.x + date.width).toBeCloseTo(width - 14, 0);
  }
  await page.reload();
  await expect(shell(page)).toHaveAttribute('data-hotbar-position', 'top');
  const pane = await settings(page);
  await expect(pane.getByLabel('Kích thước HUD')).toHaveValue('1.3');
  await pane.getByLabel('Vị trí thanh vật phẩm').selectOption('bottom');
  await closeSettings(page, pane);
  await expect(shell(page)).toHaveAttribute('data-hotbar-position', 'bottom');
  await page.getByTestId('nav-menu').click();
  await expect(menu.getByTestId('menu-invite')).toBeVisible();
  await expect(menu.getByText(/Spike|Dev Console|V0.3 Proto|Thử câu cá|Đặt lại Dev/i)).toHaveCount(0);
});

test('auto hotbar respects horizontal range, hysteresis, dwell time and active gestures', async ({ page }) => {
  const canvas = await enter(page);
  if (physical) {
    await emitVqgJump(page, 'home', 1, 10);
    await expect(page.getByTestId('btn-context-primary')).toContainText('Mở kho nhà');
    await page.keyboard.press('j');
    const storage = page.getByTestId('physical-home-storage-modal');
    const wheat = storage.getByRole('button', { name: /Hạt giống lúa mì/ }).first();
    await expect(wheat).toHaveAttribute('data-qty', '5');
    await wheat.click();
    await storage.getByTestId('physical-backpack-0').click();
    await expect(storage.getByTestId('physical-backpack-0')).toHaveAttribute('data-qty', '5');
    await storage.getByRole('button', { name: 'Đóng', exact: true }).click();
    await page.getByTestId('nav-home').click();
    await expect(shell(page)).toHaveAttribute('data-hotbar-position', 'bottom');
  }
  const active = page.getByTestId(physical ? 'physical-hotbar-1' : 'hotbar-slot-1');
  await expect(active).toHaveAccessibleName(physical ? /Hạt giống lúa mì/i : /Cuốc/i);
  await page.keyboard.press('1');
  await expect(active).toHaveAttribute('aria-pressed', 'true');
  const before = await active.textContent();

  // Moving beside the bar does not count as an overlap.
  await frameAvatar(page, 30, 350);
  await page.waitForTimeout(280);
  await expect(shell(page)).toHaveAttribute('data-hotbar-position', 'bottom');

  await frameAvatar(page, 30);
  await expect(shell(page)).toHaveAttribute('data-hotbar-position', 'bottom');
  await frameAvatar(page, 155);
  await page.waitForTimeout(250);
  await expect(shell(page)).toHaveAttribute('data-hotbar-position', 'bottom');

  await page.keyboard.down('Shift');
  await frameAvatar(page, 30);
  await page.waitForTimeout(270);
  await expect(shell(page)).toHaveAttribute('data-hotbar-position', 'bottom');
  // Cancel the physical backpack's Shift tap with a second key.
  await page.keyboard.press('Tab');
  await page.keyboard.up('Shift');
  await expect(shell(page)).toHaveAttribute('data-hotbar-position', 'top');
  await expect(active).toHaveAttribute('aria-pressed', 'true');
  expect(await active.textContent()).toBe(before);

  const tray = (await bar(page).boundingBox())!;
  await frameAvatar(page, tray.height + 14 + 25);
  await page.waitForTimeout(270);
  await expect(shell(page)).toHaveAttribute('data-hotbar-position', 'top');

  const slot = (await active.boundingBox())!;
  await page.mouse.move(slot.x + slot.width / 2, slot.y + slot.height / 2);
  await page.mouse.down();
  await frameAvatar(page, 155);
  await page.waitForTimeout(270);
  await expect(shell(page)).toHaveAttribute('data-hotbar-position', 'top');
  await page.mouse.up();
  await expect(shell(page)).toHaveAttribute('data-hotbar-position', 'bottom');
  await page.keyboard.press('i');
  const inventory = page.getByTestId(physical ? 'physical-inventory-modal' : 'inventory-modal');
  await expect(inventory).toBeVisible();
  await frameAvatar(page, 30);
  await page.waitForTimeout(270);
  await expect(shell(page)).toHaveAttribute('data-hotbar-position', 'bottom');
  if (physical) {
    const first = inventory.getByTestId('physical-backpack-0');
    const second = inventory.getByTestId('physical-backpack-1');
    await first.dragTo(second);
    await expect(second).toHaveAttribute('data-qty', '5');
    await expect(shell(page)).toHaveAttribute('data-hotbar-position', 'bottom');
    await second.dragTo(first);
    await expect(first).toHaveAttribute('data-qty', '5');
  }
  await inventory.getByRole('button', { name: 'Đóng', exact: true }).click();
  await expect(shell(page)).toHaveAttribute('data-hotbar-position', 'top');

  if (physical) {
    await page.keyboard.press('Shift');
    await expect(bar(page)).toHaveAttribute('data-active-row', '2');
  }
  await page.getByTestId('nav-farm').click();
  await expect(canvas).toHaveAttribute('data-map-id', 'farm');
  await expect(shell(page)).toHaveAttribute('data-hotbar-position', 'bottom');
});

test('app fullscreen survives inventory, fishing, billiards, pet care and map changes', async ({ page, request }) => {
  test.setTimeout(75_000);
  const seed = await request.post('/api/dev-lan/seed-couple', { data: {} });
  const worldId = (await seed.json()).data.world.id;
  const adopted = await request.post('/api/dev-lan/pet/adopt-or-rename', {
    headers: { 'x-dev-user-id': '11111111-1111-4111-8111-111111111111' },
    data: { worldId, name: 'Quýt', idempotencyKey: 'm03-browser-adopt' },
  });
  expect(adopted.ok()).toBe(true);
  const canvas = await enter(page, true);
  const fullscreen = page.getByTestId('btn-global-fullscreen');
  const nativeAppFullscreen = () => page.evaluate(() => document.fullscreenElement?.matches('.app-shell') ?? false);
  await page.setViewportSize({ width: 1280, height: 720 });
  await expectFillsViewport(canvas, 1280, 720);
  await fullscreen.click();
  await expect.poll(nativeAppFullscreen).toBe(true);
  const client = await page.context().newCDPSession(page);
  await client.send('Emulation.setDeviceMetricsOverride', {
    width: 1920, height: 1080, deviceScaleFactor: 1, mobile: false,
  });
  await expectFillsViewport(canvas, 1920, 1080);

  await page.keyboard.press('i');
  const inventory = page.getByTestId(physical ? 'physical-inventory-modal' : 'inventory-modal');
  await expect(inventory).toBeVisible();
  await inventory.getByRole('button', { name: 'Đóng', exact: true }).click();
  await expect.poll(nativeAppFullscreen).toBe(true);

  // Exercise the isolated entry point while the app owns native fullscreen.
  await page.getByTestId('nav-dev-tools').click();
  await page.getByTestId('menu-donor-fishing').click();
  const fishing = page.getByTestId(physical ? 'm3g-world-fishing' : 'donor-fishing-modal');
  await expect(physical ? fishing.getByRole('button', { name: 'Quăng cần' }) : fishing.getByTestId('tidefall-cast-btn')).toBeVisible();
  await expect(fishing.getByTestId('fishing-fullscreen-btn')).toHaveCount(0);
  await fishing.getByRole('button', { name: 'Đóng', exact: true }).click();
  await expect.poll(nativeAppFullscreen).toBe(true);

  await page.getByTestId('nav-menu').click();
  await page.getByTestId('menu-billiards').click();
  await page.getByTestId('billiards-close').click();
  await expect.poll(nativeAppFullscreen).toBe(true);

  await page.evaluate(() => window.dispatchEvent(new Event('olw-dev-enter-pet-care')));
  await expect(page.getByTestId('pet-care-overlay')).toBeVisible({ timeout: 20_000 });
  await page.getByTestId('pet-care-exit').click();
  await expect(page.getByTestId('pet-care-overlay')).toHaveCount(0);
  await expect.poll(nativeAppFullscreen).toBe(true);

  await emitVqgJump(page, 'farm', 20, 20);
  await expect(canvas).toHaveAttribute('data-map-id', 'farm');
  await expect.poll(nativeAppFullscreen).toBe(true);
  await page.keyboard.press('Escape');
  await expect.poll(nativeAppFullscreen).toBe(false);
  await expect(fullscreen).toHaveAttribute('aria-pressed', 'false');
  await client.send('Emulation.clearDeviceMetricsOverride');
  await client.detach();
  await page.setViewportSize({ width: 1280, height: 720 });
  await expectFillsViewport(canvas, 1280, 720);
  await page.keyboard.press('F11');
  await expect.poll(nativeAppFullscreen).toBe(true);
  await page.keyboard.press('F11');
  await expect.poll(nativeAppFullscreen).toBe(false);
});
