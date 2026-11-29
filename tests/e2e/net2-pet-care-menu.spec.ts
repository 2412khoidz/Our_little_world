import { expect, test, type Page } from '@playwright/test';

test.use({ trace: 'off', screenshot: 'off', video: 'off' });

test('only the caregiver can enter the 3D pet menu, and exiting releases Quýt', async ({ browser, request }) => {
  test.setTimeout(80_000);
  const headers = { 'x-dev-user-id': '11111111-1111-4111-8111-111111111111' };
  const reset = await request.post('/api/dev-lan/reset', { data: {} });
  expect(reset.ok()).toBe(true);
  const seed = await request.post('/api/dev-lan/seed-couple', { data: {} });
  const worldId = (await seed.json()).data.world.id;
  const adopted = await request.post('/api/dev-lan/pet/adopt-or-rename', {
    headers, data: { worldId, name: 'Quýt', idempotencyKey: 'net2-browser-adopt' },
  });
  expect(adopted.ok()).toBe(true);
  const a = await browser.newContext();
  const b = await browser.newContext();
  try {
    const pageA = await a.newPage();
    const pageB = await b.newPage();
    await Promise.all([pageA.goto('/?living-pet=1'), pageB.goto('/?living-pet=1')]);
    await pageA.getByTestId('preset-partner-a').click();
    await pageB.getByTestId('preset-partner-b').click();
    await Promise.all([pageA, pageB].map(page =>
      expect(page.getByTestId('game-canvas-host').locator('canvas')).toHaveAttribute('data-map-id', 'home', { timeout: 30_000 })));
    await Promise.all([pageA, pageB].map(page =>
      expect(page.getByTestId('living-pet-telemetry')).toHaveAttribute('data-visible', '1')));
    const open = (page: typeof pageA) => page.evaluate(() => window.dispatchEvent(new Event('olw-dev-enter-pet-care')));
    await open(pageA);
    await expect(pageA.getByTestId('pet-care-overlay')).toBeVisible({ timeout: 17_000 });
    await expect.poll(async () => pageA.getByTestId('game-canvas-host').locator('canvas').getAttribute('data-pet-care-rig')).toBe('portrait');
    await expect(pageB.getByTestId('call-quyt')).toHaveAttribute('aria-label', /đang được chăm sóc/);
    await open(pageB);
    await expect(pageB.getByText('Quýt đang chơi với người kia.')).toBeVisible();
    await expect(pageB.getByTestId('pet-care-overlay')).toHaveCount(0);
    await pageA.getByTestId('pet-care-exit').click();
    await expect(pageA.getByTestId('pet-care-overlay')).toHaveCount(0);
    await expect(async () => {
      await open(pageB);
      await expect(pageB.getByTestId('pet-care-overlay')).toBeVisible({ timeout: 1000 });
    }).toPass({ timeout: 16_000, intervals: [500, 1000] });
  } finally {
    await Promise.all([a.close(), b.close()]);
  }
});


async function expectRecallClear(page: Page) {
  const recall = page.getByTestId('call-quyt');
  await expect(recall).toBeVisible();
  expect(await recall.textContent()).toBe('');
  const overlapping = await recall.evaluate(button => {
    const box = button.getBoundingClientRect();
    const controls = document.querySelectorAll([
      '[data-hud-control]:not([data-hud-control="recall"])',
      '[data-testid="touch-joystick"]', '[data-testid="btn-context-primary"]',
      '[data-testid="btn-context-secondary"]', '[data-testid="couple-emote-fab"]',
      '[data-testid="game-hotbar"]', '[data-testid="physical-hotbar"]',
      '.physical-trade-trigger', '[data-testid="couple-quick-exit-btn"]',
    ].join(','));
    return Array.from(controls).filter(element => {
      const rect = element.getBoundingClientRect();
      return rect.width > 0 && rect.height > 0 && box.right > rect.left && box.left < rect.right &&
        box.top < rect.bottom && box.bottom > rect.top;
    }).map(element => element.getAttribute('data-testid') ?? element.getAttribute('data-hud-control') ?? element.className);
  });
  expect(overlapping).toEqual([]);
}

test('the recall HUD fits desktop, portrait, landscape and a saved custom layout', async ({ browser, request }) => {
  test.setTimeout(50_000);
  const headers = { 'x-dev-user-id': '11111111-1111-4111-8111-111111111111' };
  expect((await request.post('/api/dev-lan/reset', { data: {} })).ok()).toBe(true);
  const { data } = await (await request.post('/api/dev-lan/seed-couple', { data: {} })).json();
  expect((await request.post('/api/dev-lan/pet/adopt-or-rename', {
    headers, data: { worldId: data.world.id, name: 'Quýt', idempotencyKey: 'net21-hud-cat' },
  })).ok()).toBe(true);
  const desktop = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  const mobile = await browser.newContext({ viewport: { width: 430, height: 932 }, hasTouch: true, isMobile: true });
  try {
    const a = await desktop.newPage();
    const b = await mobile.newPage();
    await a.addInitScript(() => localStorage.setItem('olw.time-of-day', 'night'));
    await b.addInitScript(() => localStorage.setItem('olw.time-of-day', 'day'));
    await a.goto('/?living-pet=1');
    await a.getByTestId('preset-partner-a').click();
    await expect(a.getByTestId('call-quyt')).toHaveAttribute('aria-disabled', 'false');
    await b.goto('/?living-pet=1');
    await b.getByTestId('preset-partner-b').click();
    await expect(b.getByTestId('call-quyt')).toHaveAttribute('aria-disabled', 'false');

    await expectRecallClear(a);
    await expectRecallClear(b);
    await expect(a.getByTestId('call-quyt')).toHaveAttribute('title', 'Gọi Quýt');
    const desktopIcon = a.getByTestId('world-clock-hud').locator('img[src$="/sun.png"], img[src$="/moon.png"]').first();
    const mobileIcon = b.getByTestId('mobile-clock-toggle').locator('img').first();
    await expect(mobileIcon).toHaveAttribute('src', (await desktopIcon.getAttribute('src'))!);
    await expect(a.getByTestId('world-clock-hud')).toContainText(/N\d+ .*Năm \d+/);
    await expect(b.getByTestId('mobile-clock-toggle')).toContainText(/N\d+ .*Năm \d+/);
    await expect(a.getByRole('button', { name: /Luôn ban|Theo giờ thật/ })).toHaveCount(0);
    await b.getByTestId('mobile-clock-toggle').click();
    await expect(b.getByRole('dialog', { name: 'Lịch và thời tiết' }).getByRole('button')).toHaveCount(0);
    await b.getByTestId('mobile-clock-toggle').click();

    await expect(b.getByTestId('living-pet-telemetry')).toHaveAttribute('data-visible', '1');
    await a.getByTestId('call-quyt').click();
    await expect(b.getByTestId('call-quyt')).toHaveAttribute('aria-label', /gọi lại/);
    await a.getByTestId('nav-outdoor').click();
    await a.getByTestId('outdoor-nav-village').click();
    const canvas = a.getByTestId('game-canvas-host').locator('canvas');
    await expect(canvas).toHaveAttribute('data-map-id', 'village');
    await expect(a.getByTestId('living-pet-telemetry')).toHaveAttribute('data-visible', '1');
    await expect(b.getByTestId('living-pet-telemetry')).toHaveCount(0);

    await b.setViewportSize({ width: 932, height: 430 });
    await expect(b.locator('.app-shell')).toHaveAttribute('data-hud-mode', 'mobile-landscape');
    await expectRecallClear(b);
    await b.setViewportSize({ width: 430, height: 932 });
    await expect(b.locator('.app-shell')).toHaveAttribute('data-hud-mode', 'mobile-portrait');
    await b.getByTestId('nav-menu').click();
    await b.getByRole('button', { name: 'Tùy chỉnh điều khiển' }).click();
    const editor = b.getByTestId('mobile-hud-editor');
    const preview = editor.getByTestId('hud-preview-recall');
    await preview.click();
    const savedLeft = await preview.evaluate(element => element.style.left);
    const box = (await preview.boundingBox())!;
    await b.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await b.mouse.down();
    await b.mouse.move(box.x - 48, box.y + box.height + 24, { steps: 3 });
    await b.mouse.up();
    expect(await preview.evaluate(element => element.style.left)).not.toBe(savedLeft);
    await editor.getByLabel(/Độ đậm/).fill('0.65');
    await editor.getByLabel(/Kích thước/).fill('1.25');
    await editor.getByRole('button', { name: 'Màn hình ngang' }).click();
    await preview.click();
    await editor.getByLabel(/Độ đậm/).fill('0.85');
    await editor.getByRole('button', { name: 'Lưu', exact: true }).click();
    await b.getByTestId('mobile-nav-close').click();
    const custom = b.locator('.olw-custom-hud-frame [data-hud-control="recall"]');
    await expect(custom).toHaveCSS('opacity', '0.65');
    await expect(custom).toHaveCSS('width', '60px');
    await expectRecallClear(b);
    await b.setViewportSize({ width: 932, height: 430 });
    await expect(custom).toHaveCSS('opacity', '0.85');
    await expectRecallClear(b);
  } finally {
    await Promise.all([desktop.close(), mobile.close()]);
  }
});
