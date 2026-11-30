import { expect, test } from '@playwright/test';
import { emitVqgJump, enterExtendedWorldGame, vqgJumpMap } from './helpers/extendedWorldVqg';
import { INITIAL_HOME_STORAGE_QUERY, INITIAL_PHYSICAL_QUERY, type PhysicalInventoryView } from '../../src/shared/inventory/physicalInventoryApi';

const api = '/api/dev-lan';
const headers = { 'x-dev-user-id': '11111111-1111-4111-8111-111111111111' };

async function sampleWorldPerformance(page: import('@playwright/test').Page) {
  const cdp = await page.context().newCDPSession(page);
  try {
    await cdp.send('Performance.enable');
    const p95 = await page.evaluate(() => new Promise<number>((resolve) => {
      const intervals: number[] = [];
      let previous: number | undefined;
      function frame(at: number) {
        if (previous !== undefined) intervals.push(at - previous);
        previous = at;
        if (intervals.length < 90) requestAnimationFrame(frame);
        else resolve(intervals.sort((left, right) => left - right)[85]!);
      }
      requestAnimationFrame(frame);
    }));
    const { metrics } = await cdp.send('Performance.getMetrics');
    return { p95Ms: p95, heapMiB: (metrics.find(({ name }) => name === 'JSHeapUsedSize')?.value ?? 0) / 2 ** 20 };
  } finally {
    await cdp.detach();
  }
}

test.use({ trace: 'off', screenshot: 'off', video: 'off' });

test('J tills, sows and starts fishing from the real equipped slots', async ({ page, request, baseURL }, info) => {
  test.skip(info.project.name !== 'chromium-desktop' || process.env.OLW_DEV_LAN_PHYSICAL_INVENTORY !== '1', 'INV.2 desktop gameplay');
  expect((await request.post(api + '/reset', { data: {} })).ok()).toBe(true);
  const seed = await request.post(api + '/seed-couple', { data: {} });
  const worldId = (await seed.json()).data.world.id as string;
  const readBag = async (storage = false) => {
    const response = await request.get(api + '/inventory/physical', { headers, params: storage ? { worldId, storage: 'home' } : { worldId } });
    expect(response.ok()).toBe(true);
    return (await response.json()).data as PhysicalInventoryView;
  };
  const readFarm = async () => {
    const response = await request.get(api + '/farm', { headers, params: { worldId } });
    expect(response.ok()).toBe(true);
    return (await response.json()).data;
  };

  const canvas = await enterExtendedWorldGame(page, baseURL!);
  await expect.poll(async () => {
    const current = await readBag();
    if (!current.canDrop) await page.keyboard.press('ArrowRight', { delay: 140 });
    return current.canDrop;
  }).toBe(true);
  await emitVqgJump(page, 'home', 1, 10);
  await expect.poll(async () => (await readBag(true)).storage?.kind).toBe('home');
  for (const [index, sku] of ['tool_hoe', 'seed_wheat', 'rod_basic', 'bait_free_worm'].entries()) {
    const current = await readBag(true);
    const source = current.storage!.slots.find(({ stack }) => stack?.itemSku === sku)!;
    const moved = await request.post(api + '/inventory/physical', {
      headers,
      data: {
        worldId, version: current.version, idempotencyKey: 'gear-' + index, query: INITIAL_HOME_STORAGE_QUERY,
        command: { kind: 'move', from: { container: 'home', index: source.index },
          to: { container: 'backpack', index }, qty: source.stack!.qty, stackId: source.stack!.id },
      },
    });
    expect(moved.ok(), await moved.text()).toBe(true);
  }
  const beforeClaim = await readBag();
  expect((await request.post(api + '/inventory/physical', {
    headers, data: { worldId, version: beforeClaim.version, idempotencyKey: 'm3g-starter-tools', query: INITIAL_PHYSICAL_QUERY, command: { kind: 'claim_starter' } },
  })).ok()).toBe(true);
  const initial = await readBag();
  // The tile directly north of plot 0 in farmPlotContract.v1.json.
  await emitVqgJump(page, 'farm', 16, 9);
  await expect(canvas).toHaveAttribute('data-map-id', 'farm');
  const action = page.getByTestId('btn-context-primary');
  await expect(page.getByTestId('physical-hotbar-1')).toHaveAttribute('data-qty', '1');
  await page.keyboard.press('1');
  await expect(page.getByTestId('physical-hotbar-1')).toHaveAttribute('aria-pressed', 'true');
  await expect(action).toContainText('Cuốc');
  await page.keyboard.press('j');
  await expect.poll(async () => (await readFarm()).plots[0].soil).toBe('tilled');
  await page.keyboard.press('2');
  await expect(action).toContainText('Gieo');
  await page.keyboard.press('j');
  await expect.poll(async () => (await readFarm()).plots[0].soil).toBe('planted');
  const planted = await readBag();
  expect(planted.backpack[1]?.stack?.qty).toBe(initial.backpack[1]!.stack!.qty - 1);
  expect(planted.backpack[0]?.stack?.id).toBe(initial.backpack[0]?.stack?.id);
  expect(planted.backpack[2]?.stack?.id).toBe(initial.backpack[2]?.stack?.id);

  await emitVqgJump(page, 'farm', 51, 11);
  await page.keyboard.press('3');
  await expect(page.getByTestId('physical-hotbar-3')).toHaveAttribute('aria-pressed', 'true');
  await expect(action).toContainText(/câu/i);
  await expect(action).toBeEnabled();
  await page.keyboard.press('j');
  const fishing = page.getByTestId('m3g-world-fishing');
  await expect(fishing).toBeVisible();
  await fishing.getByRole('button', { name: 'Quăng cần' }).click();
  const active = page.getByTestId('m3g-fishing-production');
  await expect(active).toBeVisible();
  await expect.poll(async () => (await readBag()).backpack[2]?.stack?.metadata?.reserved).toBe(true);
  await active.getByRole('button', { name: 'Đóng' }).click();
  await expect(active).toBeHidden();
  const final = await readBag();
  expect(final.backpack[2]?.stack?.id).toBe(initial.backpack[2]?.stack?.id);
  expect(final.backpack[2]?.stack?.metadata?.durability).toBeLessThan(80);
  expect(final.backpack[2]?.stack?.metadata?.reserved).toBeUndefined();

  const tooFar = await request.post(api + '/farm/buy-seed', { headers, params: { worldId },
    data: { worldId, seedSku: 'line_flexible', qty: 1, idempotencyKey: 'c12-too-far' } });
  expect(tooFar.status()).toBe(409);
  await vqgJumpMap(page, canvas, 'shop_tool', 8, 9);
  const counter = page.getByTestId('btn-context-primary');
  await expect(counter).toContainText(/dụng cụ/i);
  await page.keyboard.press('j');
  const flexLine = page.getByTestId('nuvora-shop-cell-line_flexible');
  await expect(flexLine).toBeEnabled();
  const purchase = page.waitForRequest((sent) => sent.url().includes('/farm/buy-seed') && sent.method() === 'POST');
  await flexLine.click();
  const purchased = await purchase;
  await expect.poll(async () => (await readBag()).backpack.find(({ stack }) => stack?.itemSku === 'line_flexible')?.stack?.metadata?.instanceId)
    .toBeTruthy();
  const account = await readBag();
  expect(account.coins).toBe(final.coins - 9);
  const retry = await request.post(api + '/farm/buy-seed', { headers, data: purchased.postDataJSON() });
  expect(retry.ok(), await retry.text()).toBe(true);
  expect((await readBag()).backpack).toEqual(account.backpack);
  expect((await readBag()).coins).toBe(account.coins);
  await expect(page.getByTestId('nuvora-shop-cell-rod_coral')).toContainText('Ghìm dây dễ hơn');
  await expect(page.getByTestId('nuvora-shop-cell-rod_swift')).toContainText('Bám cá dễ hơn');
  await page.keyboard.press('Escape');
  await vqgJumpMap(page, canvas, 'farm', 51, 11);
  await page.keyboard.press('3');
  await expect(action).toContainText(/câu/i);
  await page.keyboard.press('j');
  await expect(fishing.getByRole('button', { name: 'Dây câu: Dây đàn hồi' })).toBeVisible();
  await fishing.getByRole('button', { name: 'Dây câu: Dây đàn hồi' }).click();
  await fishing.getByRole('button', { name: 'Dây thường', exact: true }).click();
  await expect(fishing.getByRole('button', { name: 'Dây câu: Dây thường' })).toBeVisible();
});

test('two Dev LAN players keep independent encounters across reload and cancellation', async ({ browser, page, request, baseURL }, info) => {
  test.skip(info.project.name !== 'chromium-desktop' || process.env.OLW_DEV_LAN_PHYSICAL_INVENTORY !== '1', 'Two-client INV.2 world');
  expect((await request.post(api + '/reset', { data: {} })).ok()).toBe(true);
  const seed = await request.post(api + '/seed-couple', { data: {} });
  const worldId = (await seed.json()).data.world.id as string;
  test.setTimeout(45_000);
  const partner = await browser.newContext();
  try {
    const other = await partner.newPage();
    const cues: { mapId?: string; anglerUserId: string; waterTarget?: { x: number; y: number } }[] = [];
    page.on('websocket', (socket) => socket.on('framereceived', ({ payload }) => {
      const frame = JSON.parse(String(payload));
      if (frame.type === 'donor_fishing_sync') cues.push(frame.session);
    }));
    const entries = await Promise.all([
      enterExtendedWorldGame(page, baseURL!),
      (async () => {
        await other.goto(baseURL + '/?extended-world=1&vqg-capture=1');
        await other.getByTestId('preset-partner-b').click();
        const canvas = other.getByTestId('game-canvas-host').locator('canvas');
        await expect(canvas).toBeVisible();
        return canvas;
      })(),
    ]);
    const secondHeaders = { 'x-dev-user-id': '22222222-2222-4222-8222-222222222222' };
    const bag = async (identity: typeof headers) => {
      const response = await request.get(api + '/inventory/physical', { headers: identity, params: { worldId } });
      expect(response.ok(), await response.text()).toBe(true);
      return (await response.json()).data as PhysicalInventoryView;
    };
    const session = async (identity: typeof headers) => {
      const response = await request.get(api + '/fishing', { headers: identity, params: { worldId } });
      expect(response.ok(), await response.text()).toBe(true);
      return (await response.json()).data.session;
    };
    const practice = async (client: typeof page, identity: typeof headers, player: string) => {
      await emitVqgJump(client, 'home', 1, 10);
      await expect.poll(async () => (await bag(identity)).atHome).toBe(true);
      const response = await request.post(api + '/inventory/physical', { headers: identity, data: {
        worldId, version: (await bag(identity)).version, idempotencyKey: 'm3g-starter-' + player,
        query: INITIAL_PHYSICAL_QUERY, command: { kind: 'claim_starter' },
      } });
      expect(response.ok(), await response.text()).toBe(true);
      const rod = (await bag(identity)).backpack.find(({ stack }) => stack?.itemSku === 'rod_basic')!;
      await vqgJumpMap(client, client.getByTestId('game-canvas-host').locator('canvas'), 'farm', 51, 11);
      const quick = client.getByTestId('physical-hotbar-' + (rod.index + 1));
      await expect(quick).toHaveAttribute('data-qty', '1');
      await quick.click();
      await expect(quick).toHaveAttribute('aria-pressed', 'true');
      return rod.index;
    };
    const startFishing = async (client: typeof page) => {
      const active = client.getByTestId('btn-context-primary');
      await expect(active).toContainText(/câu/i);
      await client.keyboard.press('j');
      await client.getByTestId('m3g-world-fishing').getByRole('button', { name: 'Quăng cần' }).click();
      await expect(client.getByTestId('m3g-fishing-production')).toBeVisible();
    };
    const firstIndex = await practice(page, headers, 'first');
    const secondIndex = await practice(other, secondHeaders, 'second');
    const profile = process.env.OLW_M3G_C_PROFILE === '1';
    const baseline = profile ? await sampleWorldPerformance(page) : null;
    await startFishing(page);
    const first = await session(headers);
    expect(first.encounter.version).toBe(11);
    expect(['common', 'uncommon']).toContain(first.encounter.fish.rarity);
    await startFishing(other);
    const second = await session(secondHeaders);
    expect(first.encounter.sessionId).not.toBe(second.encounter.sessionId);
    await expect.poll(() => cues.find((cue) => cue.anglerUserId === secondHeaders['x-dev-user-id'] && cue.waterTarget))
      .toMatchObject({ mapId: 'farm', waterTarget: { x: 824, y: 168 } });
    expect(await session(headers)).toMatchObject({ encounter: { sessionId: first.encounter.sessionId } });
    expect(await session(secondHeaders)).toMatchObject({ encounter: { sessionId: second.encounter.sessionId } });
    expect((await bag(headers)).backpack[firstIndex]?.stack?.metadata?.reserved).toBe(true);
    if (profile) console.log('M3g-C sampled Chromium', JSON.stringify({ world: baseline, bothFishing: await sampleWorldPerformance(page) }));

    const disabled = await request.post(api + '/donor/fishing/start', { headers, params: { worldId }, data: {} });
    expect(disabled.status()).toBe(404);
    const override = await request.post(api + '/fishing', { headers, params: { worldId },
      data: { kind: 'resume', sessionId: first.encounter.sessionId, seed: 9 } });
    expect(override.status()).toBe(422);

    await other.reload();
    await expect(other.getByTestId('game-canvas-host').locator('canvas')).toBeVisible();
    await vqgJumpMap(other, entries[1], 'farm', 51, 11);
    const restoredQuick = other.getByTestId('physical-hotbar-' + (secondIndex + 1));
    await expect(restoredQuick).toHaveAttribute('data-qty', '1');
    await restoredQuick.click();
    await expect(restoredQuick).toHaveAttribute('aria-pressed', 'true');
    await expect(other.getByTestId('btn-context-primary')).toContainText(/câu/i);
    await other.keyboard.press('j');
    const otherFishing = other.getByTestId('m3g-fishing-production');
    await expect(otherFishing).toBeVisible();
    expect(await session(secondHeaders)).toMatchObject({ encounter: { sessionId: second.encounter.sessionId } });
    await otherFishing.getByRole('button', { name: 'Đóng' }).click();
    await expect(otherFishing).toBeHidden();
    expect((await bag(secondHeaders)).backpack[secondIndex]?.stack?.metadata?.durability).toBeLessThan(80);
    const ownFishing = page.getByTestId('m3g-fishing-production');
    await page.keyboard.press('Escape');
    await expect(ownFishing).toBeHidden();
    expect((await bag(headers)).backpack[firstIndex]?.stack?.metadata?.reserved).toBeUndefined();
    await expect(entries[0]).toHaveAttribute('data-map-id', 'farm');
  } finally {
    await partner.close();
  }
});

test('mobile world withdraws the same rod, casts over HTTP, and releases touch input on cancellation', async ({ page, request, baseURL }, info) => {
  test.skip(info.project.name !== 'chromium-iphone-16-pro-max' || process.env.OLW_DEV_LAN_PHYSICAL_INVENTORY !== '1', 'Touch INV.2 world');
  test.setTimeout(45_000);
  expect((await request.post(api + '/reset', { data: {} })).ok()).toBe(true);
  const seed = await request.post(api + '/seed-couple', { data: {} });
  const worldId = (await seed.json()).data.world.id as string;
  const onLan = !['localhost', '127.0.0.1'].includes(new URL(baseURL!).hostname);
  if (!onLan) {
    // Exercise the same missing browser API even when this suite runs on loopback.
    await page.addInitScript(() => Object.defineProperty(crypto, 'randomUUID', { value: undefined }));
  }
  const canvas = await enterExtendedWorldGame(page, baseURL!);
  expect(await page.evaluate(() => typeof crypto.randomUUID)).toBe('undefined');
  if (onLan) expect(await page.evaluate(() => isSecureContext)).toBe(false);
  const bag = async (storage = false) => {
    const response = await request.get(api + '/inventory/physical', { headers, params: storage ? { worldId, storage: 'home' } : { worldId } });
    expect(response.ok(), await response.text()).toBe(true);
    return (await response.json()).data as PhysicalInventoryView;
  };
  await emitVqgJump(page, 'home', 1, 10);
  await expect.poll(async () => (await bag(true)).storage?.kind).toBe('home');
  const from = (await bag(true)).storage!.slots.find(({ stack }) => stack?.itemSku === 'rod_basic')!;
  expect(from.stack).toBeTruthy();
  const cabinetPrompt = page.getByTestId('main-game-touch-actions').getByTestId('btn-context-primary');
  await expect(cabinetPrompt).toContainText('Kho nhà');
  await cabinetPrompt.tap();
  const cabinet = page.getByTestId('physical-home-storage-modal');
  const inventoryWrite = (kind: string) => page.waitForResponse((response) => {
    const sent = response.request();
    return sent.method() === 'POST' && new URL(sent.url()).pathname === api + '/inventory/physical'
      && sent.postDataJSON()?.command?.kind === kind;
  }, { timeout: 5000 });
  await cabinet.getByTestId('physical-home-' + from.index).tap();
  const [withdraw] = await Promise.all([
    inventoryWrite('transfer'),
    cabinet.getByRole('button', { name: 'Lấy vào ba lô' }).tap(),
  ]);
  expect(withdraw.ok(), await withdraw.text()).toBe(true);
  const withdrawKey = withdraw.request().postDataJSON().idempotencyKey as string;
  expect(withdrawKey).toMatch(/^[\da-f]{8}-[\da-f]{4}-4[\da-f]{3}-[89ab][\da-f]{3}-[\da-f]{12}$/);
  const stored = await bag(true);
  expect(stored.storage?.slots.some(({ stack }) => stack?.id === from.stack!.id)).toBe(false);
  const rod = stored.backpack.find(({ stack }) => stack?.id === from.stack!.id)!;
  expect(rod.stack?.itemSku).toBe('rod_basic');
  expect(rod.stack?.metadata?.instanceId).toBe(from.stack?.metadata?.instanceId);
  const [claim] = await Promise.all([
    inventoryWrite('claim_starter'),
    cabinet.getByRole('button', { name: /Nhận dụng cụ cơ bản/ }).tap(),
  ]);
  expect(claim.ok(), await claim.text()).toBe(true);
  expect(claim.request().postDataJSON().idempotencyKey).not.toBe(withdrawKey);
  await cabinet.getByRole('button', { name: 'Đóng' }).tap();
  await vqgJumpMap(page, canvas, 'farm', 51, 11);
  const context = page.getByTestId('main-game-touch-actions').getByTestId('btn-context-primary');
  await expect(context).toContainText(/câu/i);
  await context.tap();
  const preparation = page.getByTestId('m3g-world-fishing');
  await expect(preparation.locator('select')).toHaveCount(0);
  await expect(preparation.getByText(/Mồi giun: còn \d+ · trừ 1 khi lượt kết thúc\./)).toBeVisible();
  await preparation.getByRole('button', { name: 'Tầm ném: gần bờ' }).tap();
  await expect(preparation.getByText(/Nhắm vùng nước xa nhất/)).toBeVisible();
  await preparation.getByRole('button', { name: 'Tầm ném: xa bờ' }).tap();
  await preparation.getByRole('button', { name: /Cần câu: Cần câu gỗ/ }).tap();
  const rodPicker = preparation.getByRole('group', { name: 'Chọn cần câu' });
  await expect(rodPicker.getByText(/Độ bền/)).toBeVisible();
  await rodPicker.getByRole('button', { name: 'Cần câu gỗ' }).tap();

  const checkpoints: Array<[number, 0 | 1, number, number]> = [];
  page.on('request', (sent) => {
    if (!sent.url().includes(api + '/fishing?') || !sent.postData()) return;
    const data = sent.postDataJSON();
    if (data.kind === 'checkpoint') checkpoints.push(...data.changes);
  });
  await page.getByTestId('m3g-world-fishing').getByRole('button', { name: 'Quăng cần' }).tap();
  const fishing = page.getByTestId('m3g-fishing-production');
  const input = fishing.locator('.m3g-fishing__action');
  await expect(input).toBeEnabled();
  await page.context().setOffline(true);
  try {
    await expect(fishing.getByText('Mất kết nối · Lượt câu đang tạm dừng.')).toBeVisible();
  } finally {
    await page.context().setOffline(false);
  }
  const cdp = await page.context().newCDPSession(page);
  const rect = await input.boundingBox();
  expect(rect).toBeTruthy();
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart',
    touchPoints: [{ x: rect!.x + rect!.width / 2, y: rect!.y + rect!.height / 2 }] });
  await expect.poll(() => checkpoints.filter(([, pressed]) => pressed === 1).length).toBeGreaterThan(0);
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchCancel', touchPoints: [] });
  await expect.poll(() => checkpoints.at(-1)?.[1]).toBe(0);
  await page.setViewportSize({ width: 932, height: 430 });
  await expect(input).toBeInViewport();
  await expect(fishing.locator('[data-condition]')).toBeInViewport();
  expect(await page.evaluate(() => scrollY)).toBe(0);
  await expect(fishing.locator('.m3g-fishing')).toHaveAttribute('data-phase', /^(escaped|equipment_failure)$/, { timeout: 15_000 });
  await fishing.getByRole('button', { name: 'Xong' }).tap();
  await expect(fishing).toBeHidden();
  expect((await bag()).backpack[rod.index]?.stack?.metadata?.reserved).toBeUndefined();
});
