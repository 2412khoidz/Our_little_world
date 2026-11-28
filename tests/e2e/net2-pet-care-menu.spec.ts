import { expect, test } from '@playwright/test';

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
