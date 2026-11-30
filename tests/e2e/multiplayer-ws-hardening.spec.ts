import { expect, test } from '@playwright/test';

const pwPort = process.env.PLAYWRIGHT_PORT || '4173';
const BASE = process.env.PLAYWRIGHT_BASE_URL || `http://127.0.0.1:${pwPort}`;
const DEV_LAN = `${BASE}/api/dev-lan`;
const MAY_ID = '11111111-1111-4111-8111-111111111111';

async function openDiagnostics(page: import('@playwright/test').Page) {
  await page.keyboard.press('Control+Shift+N');
}

test.describe('MISSION NET.1 — Two-client WebSocket multiplayer, diagnostics & recovery', () => {
  test.beforeEach(async ({ request }) => {
    const res = await request.post(`${DEV_LAN}/reset`, { data: {} });
    expect(res.ok()).toBe(true);
  });

  test('connects over WebSocket, displays live diagnostics, recovers from offline/reconnect, and syncs map/state', async ({
    browser,
    request,
  }) => {
    const ctxA = await browser.newContext({ viewport: { width: 1280, height: 800 } });
    const ctxB = await browser.newContext({ viewport: { width: 430, height: 932 } });
    const errors: string[] = [];

    try {
      const pageA = await ctxA.newPage();
      const pageB = await ctxB.newPage();
      pageA.on('pageerror', (e) => errors.push(`A:${e.message}`));
      pageB.on('pageerror', (e) => errors.push(`B:${e.message}`));

      await pageA.goto('/');
      await pageA.getByTestId('btn-dev-seed-couple').click();
      await pageA.getByTestId('preset-partner-a').click();
      await expect(pageA.getByTestId('game-canvas-host').locator('canvas')).toHaveAttribute('data-map-id', 'home');

      await pageB.goto('/');
      await pageB.getByTestId('preset-partner-b').click();
      await expect(pageB.getByTestId('game-canvas-host').locator('canvas')).toHaveAttribute('data-map-id', 'home');

      // Open diagnostics overlay on both clients
      await openDiagnostics(pageA);
      await openDiagnostics(pageB);

      await expect(pageA.getByTestId('network-diagnostics-overlay')).toBeVisible();
      await expect(pageB.getByTestId('network-diagnostics-overlay')).toBeVisible();

      await expect(pageA.getByTestId('diag-status')).toHaveText('Connected');
      await expect(pageB.getByTestId('diag-status')).toHaveText('Connected');
      await expect(pageA.getByTestId('diag-transport')).toHaveText('WS');
      await expect(pageB.getByTestId('diag-transport')).toHaveText('WS');
      await expect(pageA.getByTestId('diag-players')).toHaveText('2/2');
      await expect(pageB.getByTestId('diag-players')).toHaveText('2/2');
      await expect(pageA.getByTestId('diag-rtt')).toContainText('ms');
      await expect(pageB.getByTestId('diag-rtt')).toContainText('ms');
      await expect(pageA.getByTestId('diag-remote')).toContainText('home (On map)');
      await expect(pageB.getByTestId('diag-remote')).toContainText('home (On map)');

      // Map transition sync: Mây moves to garden, Nắng sees update and follows
      await pageA.getByTestId('nav-garden').click();
      await expect(pageA.getByTestId('game-canvas-host').locator('canvas')).toHaveAttribute('data-map-id', 'garden');
      await expect(pageB.getByTestId('partner-presence-pill')).toContainText('Mây');
      await expect(pageB.getByTestId('diag-remote')).toContainText('garden (Other)');

      const navGardenB = pageB.getByTestId('nav-garden');
      if (!(await navGardenB.isVisible().catch(() => false))) {
        await pageB.getByTestId('nav-menu').click();
      }
      await navGardenB.click();
      await expect(pageB.getByTestId('diag-remote')).toContainText('garden (On map)');
      await expect(pageA.getByTestId('diag-remote')).toContainText('garden (On map)');

      // Network drop & automatic recovery on client B (simulating mobile transition)
      await ctxB.setOffline(true);
      await expect(pageB.getByTestId('diag-status')).toHaveText(/Offline|Reconnecting/);
      await ctxB.setOffline(false);

      await expect(pageB.getByTestId('diag-status')).toHaveText('Connected', { timeout: 10_000 });
      await expect(pageB.getByTestId('diag-players')).toHaveText('2/2');
      await expect(pageB.getByTestId('diag-local')).toContainText('garden');
      await expect(pageB.getByTestId('diag-remote')).toContainText('garden (On map)');

      // Authoritative state version sync across both clients via server farm mutation
      const stateBeforeB = Number(await pageB.getByTestId('diag-state-version').textContent());
      const worldSnap = await request.get(`${DEV_LAN}/world/snapshot`, {
        headers: { 'x-dev-user-id': MAY_ID },
      });
      const worldId = ((await worldSnap.json()) as { data: { world: { id: string } } }).data.world.id;
      const buy = await request.post(`${DEV_LAN}/farm/buy-seed`, {
        headers: { 'x-dev-user-id': MAY_ID },
        data: { worldId, seedSku: 'seed_wheat', qty: 1, idempotencyKey: 'e2e-net1-buy-seed' },
      });
      expect(buy.ok()).toBe(true);

      await expect
        .poll(async () => Number(await pageB.getByTestId('diag-state-version').textContent()))
        .toBeGreaterThan(stateBeforeB);
      await expect
        .poll(async () => Number(await pageA.getByTestId('diag-state-version').textContent()))
        .toBeGreaterThan(stateBeforeB);

      expect(errors).toEqual([]);
    } finally {
      await Promise.allSettled([ctxB.close(), ctxA.close()]);
    }
  });

  test('paired host creates an invite link and QR from the normal menu', async ({ page, request }) => {
    expect((await request.post(`${DEV_LAN}/seed-couple`, { data: {} })).ok()).toBe(true);
    const link = 'https://invite.example.invalid/__share/fixture';
    await page.route('**/api/dev-lan/remote-share', async (route) => {
      const startsShare = route.request().method() === 'POST';
      await route.fulfill({ json: {
        ok: true,
        data: {
          active: startsShare,
          tunnelStatus: startsShare ? 'ready' : 'idle',
          publicShareUrl: startsShare ? link : null,
        },
      } });
    });

    await page.goto('/');
    await page.getByTestId('preset-partner-a').click();
    await page.getByTestId('nav-menu').click();
    await page.getByTestId('menu-invite').click();
    const invite = page.getByRole('dialog', { name: 'Mời người thương' });
    await expect(invite.getByText(/Ghép cặp ngôi nhà \(2\/2\)/)).toBeVisible();
    await invite.getByTestId('btn-remote-share').click();
    await page.getByTestId('remote-share-start-btn').click();
    await expect(page.getByTestId('remote-share-url-input')).toHaveValue(link);
    await expect(page.getByTestId('remote-share-qr')).toBeVisible();
  });

  test('NET.1.1: clean mobile browser opens /__share/<token> on 1/2 host world, auto-joins as Nắng, connects WS, and preserves session on reload', async ({
    browser,
    request,
  }) => {
    const ctxHost = await browser.newContext({ viewport: { width: 1280, height: 800 } });
    const ctxPhone = await browser.newContext({ viewport: { width: 430, height: 932 } });
    const errors: string[] = [];

    try {
      const pageHost = await ctxHost.newPage();
      const pagePhone = await ctxPhone.newPage();
      pageHost.on('pageerror', (e) => errors.push(`Host:${e.message}`));
      pagePhone.on('pageerror', (e) => errors.push(`Phone:${e.message}`));

      // 1. Mây creates a fresh 1/2 world manually (NOT pre-seeded couple) and enters home
      await pageHost.goto('/');
      await pageHost.getByTestId('preset-partner-a').click();
      await pageHost.getByTestId('btn-create-world').click();
      await expect(pageHost.getByTestId('game-canvas-host').locator('canvas')).toHaveAttribute('data-map-id', 'home');
      await expect(pageHost.getByTestId('btn-top-invite')).toBeVisible();

      // 2. Host opens "Chơi cùng người thương" and waits for the single durable HTTPS tunnel link (never temporary 192.168 LAN IP)
      await pageHost.getByTestId('btn-top-invite').click();
      await pageHost.getByTestId('btn-remote-share').click();
      await expect(pageHost.getByTestId('remote-share-modal')).toBeVisible();
      await pageHost.getByTestId('remote-share-start-btn').click();
      await expect(pageHost.getByTestId('remote-share-url-input')).toBeVisible({ timeout: 25_000 });
      await expect(pageHost.getByTestId('remote-share-url-input')).toHaveValue(/^https:\/\//);
      await expect(pageHost.getByTestId('remote-share-qr')).toBeVisible();
      await pageHost.getByTestId('remote-share-modal').getByRole('button', { name: 'Đóng' }).click();
      await expect(pageHost.getByTestId('partner-presence-pill')).toContainText('Nắng');

      let shareProxyUrl = '';
      await expect
        .poll(async () => {
          const st = await request.get(`${DEV_LAN}/remote-share`);
          const json = (await st.json()) as {
            data?: { active?: boolean; proxyPort?: number; sharePath?: string };
          };
          if (json.data?.active && json.data.proxyPort && json.data.sharePath) {
            shareProxyUrl = `http://127.0.0.1:${json.data.proxyPort}${json.data.sharePath}`;
            return true;
          }
          return false;
        })
        .toBe(true);

      // 3. Clean remote phone (no cookies/storage) opens the /__share/<token> link
      const remoteSocket = pagePhone.waitForEvent('websocket', (socket) => new URL(socket.url()).pathname === '/api/dev-lan/ws');
      await pagePhone.goto(shareProxyUrl);
      await remoteSocket;
      await expect(pagePhone.getByTestId('game-canvas-host').locator('canvas')).toHaveAttribute('data-map-id', 'home', {
        timeout: 15_000,
      });
      await expect(pagePhone.getByTestId('onboarding-error')).toHaveCount(0);

      // Verify remote host-admin action stays blocked (403) from the remote browser session
      const resetStatus = await pagePhone.evaluate(async () => {
        const res = await fetch('/api/dev-lan/reset', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'x-dev-user-id': '22222222-2222-4222-8222-222222222222' },
          body: '{}',
        });
        return res.status;
      });
      expect(resetStatus).toBe(403);

      // 4. The remote partner connects and can see Mây without exposing the host's sharing controls.
      await expect(pagePhone.getByTestId('connection-pill')).toHaveAccessibleName(/Trực tuyến/);
      await expect(pagePhone.getByTestId('partner-presence-pill')).toContainText('Mây');
      await pagePhone.getByTestId('nav-menu').click();
      await pagePhone.getByTestId('menu-invite').click();
      await expect(pagePhone.getByRole('dialog', { name: 'Mời người thương' })).toBeVisible();
      await expect(pagePhone.getByTestId('btn-remote-share')).toHaveCount(0);
      await openDiagnostics(pageHost);
      await expect(pageHost.getByTestId('diag-remote')).toContainText('home (On map)');

      // 5. Refresh preserves partner identity & re-enters world cleanly without onboarding.
      await pagePhone.reload();
      await expect(pagePhone.getByTestId('game-canvas-host').locator('canvas')).toHaveAttribute('data-map-id', 'home', {
        timeout: 15_000,
      });
      await expect(pagePhone.getByTestId('connection-pill')).toHaveAccessibleName(/Trực tuyến/);

      expect(errors).toEqual([]);
    } finally {
      await ctxHost.close().catch(() => {});
      await ctxPhone.close().catch(() => {});
      await request.delete(`${DEV_LAN}/remote-share`).catch(() => {});
    }
  });
});
