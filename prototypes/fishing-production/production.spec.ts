import { expect, test } from '@playwright/test';

const path = '/prototypes/fishing-production/';
const modes = ['Thư giãn', 'Chuẩn nhịp', 'Bám cá', 'Ghìm dây', 'Dẫn lưỡi'] as const;

for (const mode of modes) {
  test(mode + ' runs in the shared production view', async ({ page, hasTouch, context }, info) => {
    const errors: string[] = [];
    page.on('pageerror', (error) => errors.push(error.message));
    await page.goto(path);
    if (hasTouch) await page.getByLabel('Dùng ngoại hình Nắng').check();
    await page.getByRole('button', { name: mode, exact: true }).click();
    const dialog = page.getByTestId('m3g-fishing-production');
    const canvas = dialog.getByLabel('Mặt nước câu cá');
    const view = dialog.locator('.m3g-fishing');
    const act = dialog.locator('.m3g-fishing__action');
    await expect(canvas).toHaveAttribute('data-assets', 'ready');
    await expect(dialog.locator('select')).toHaveCount(0);
    await expect(canvas).toHaveAttribute('data-pose', 'equipped');
    await act.click();
    if (mode === 'Chuẩn nhịp') {
      await expect(act).toHaveText('Chốt tầm ném');
      await act.click();
    }
    if (mode !== 'Dẫn lưỡi') {
      await expect(view).toHaveAttribute('data-phase', 'bite');
      await act.click();
    }
    await expect(view).toHaveAttribute('data-phase', 'fight');
    if (mode === 'Thư giãn') {
      await expect(dialog.locator('[data-catch]')).toContainText('Cá chép ao');
      await act.click();
    } else if (mode === 'Bám cá' && hasTouch) {
      const box = await act.boundingBox();
      if (!box) throw new Error('Fishing action button is not visible');
      const cdp = await context.newCDPSession(page);
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: box.x + box.width / 2, y: box.y + 8 }] });
      await expect(view).toHaveAttribute('data-holding', 'true');
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchCancel', touchPoints: [] });
      await expect(view).toHaveAttribute('data-holding', 'false');
      if (process.env.M3GB_CAPTURE) await page.screenshot({ path: info.outputPath('mobile.png') });
      await cdp.detach();
    } else if (mode === 'Dẫn lưỡi') {
      await expect(canvas).toHaveAttribute('data-steer', 'true');
    }
    if (await dialog.count()) await dialog.getByRole('button', { name: 'Đóng', exact: true }).click();
    await expect(dialog).toHaveCount(0);
    expect(errors).toEqual([]);
  });
}

test('missing art leaves the production controls usable across repeated mounts', async ({ page, hasTouch }) => {
  test.skip(hasTouch);
  await page.addInitScript(() => {
    const pendingFrames = new Set<number>();
    const listenerSignals = new Set<AbortSignal>();
    const request = window.requestAnimationFrame.bind(window);
    const cancel = window.cancelAnimationFrame.bind(window);
    const addListener = window.addEventListener.bind(window);
    window.requestAnimationFrame = (callback) => {
      const frame = request((now) => { pendingFrames.delete(frame); callback(now); });
      pendingFrames.add(frame);
      return frame;
    };
    window.cancelAnimationFrame = (frame) => { pendingFrames.delete(frame); cancel(frame); };
    window.addEventListener = (event: string, listener: EventListenerOrEventListenerObject, options?: boolean | AddEventListenerOptions) => {
      if (typeof options === 'object' && options.signal && !listenerSignals.has(options.signal)) {
        const signal = options.signal;
        listenerSignals.add(signal);
        signal.addEventListener('abort', () => listenerSignals.delete(signal), { once: true });
      }
      addListener(event, listener, options);
    };
    window.addEventListener('DOMContentLoaded', () => {
      Object.defineProperty(document.body, 'm3gResources', { get: () => [pendingFrames.size, listenerSignals.size].join(',') });
    }, { once: true });
  });
  await page.route('**/assets/farming/m3g-fishing.png', (route) => route.abort());
  await page.route('**/assets/audio/**', (route) => route.abort());
  await page.goto(path);
  const resources = () => page.locator('body').evaluate((body) => Reflect.get(body, 'm3gResources') as string);
  const baseline = await resources();
  expect(baseline).toBe('0,0');
  for (let attempt = 0; attempt < 3; attempt++) {
    await page.getByRole('button', { name: 'Thư giãn', exact: true }).click();
    const dialog = page.getByTestId('m3g-fishing-production');
    await expect(dialog.getByText('Chưa tải đủ hình ảnh.', { exact: false })).toBeVisible();
    await dialog.getByRole('button', { name: 'Quăng câu' }).click();
    await expect(dialog.locator('[data-phase]')).not.toHaveAttribute('data-phase', 'prepare');
    await dialog.getByRole('button', { name: 'Đóng', exact: true }).click();
    await expect(dialog).toHaveCount(0);
    await expect.poll(resources).toBe(baseline);
  }
});

test('customized players have distinct rendered avatar palettes', async ({ page, hasTouch }) => {
  test.skip(hasTouch);
  await page.goto(path);
  const palette = async (partner: boolean) => {
    if (partner) await page.getByLabel('Dùng ngoại hình Nắng').check();
    await page.getByRole('button', { name: 'Thư giãn', exact: true }).click();
    const dialog = page.getByTestId('m3g-fishing-production');
    const canvas = dialog.getByLabel('Mặt nước câu cá');
    await expect(canvas).toHaveAttribute('data-assets', 'ready');
    const colors = await canvas.evaluate(async (node, x) => {
      await new Promise(requestAnimationFrame);
      const pixels = (node as HTMLCanvasElement).getContext('2d')!.getImageData(x, 31, 22, 18).data;
      const colors = new Set<string>();
      for (let index = 0; index < pixels.length; index += 4) {
        const color = pixels.slice(index, index + 3);
        if (Math.max(...color) < 150) colors.add(color.join(','));
      }
      return [...colors].sort();
    }, partner ? 263 : 35);
    await dialog.getByRole('button', { name: 'Đóng', exact: true }).click();
    await expect(dialog).toHaveCount(0);
    return colors;
  };
  const first = await palette(false);
  const second = await palette(true);
  expect(first.length).toBeGreaterThan(3);
  expect(second.length).toBeGreaterThan(3);
  expect(first).not.toEqual(second);
});

test('follow-up stages and reconnect preserve the production canvas and release a held input', async ({ page, hasTouch }) => {
  test.skip(hasTouch);
  await page.goto(path);
  await page.getByRole('button', { name: 'Hai chặng', exact: true }).click();
  const dialog = page.getByTestId('m3g-fishing-production');
  const canvas = dialog.getByLabel('Mặt nước câu cá');
  const action = dialog.locator('.m3g-fishing__action');
  await expect(dialog.locator('[data-stage]')).toHaveText('Thư giãn · 1/2');
  await canvas.evaluate((node) => { node.dataset.originalCanvas = 'yes'; });
  await action.click();
  await expect(dialog.locator('[data-phase]')).toHaveAttribute('data-phase', 'bite');
  await action.click();
  await expect(dialog.locator('[data-stage]')).toHaveText('Chuẩn nhịp · 2/2');
  await expect(dialog.locator('[data-phase]')).toHaveAttribute('data-phase', 'fight');
  await action.focus();
  await page.keyboard.down('Space');
  await expect(dialog.locator('[data-holding]')).toHaveAttribute('data-holding', 'true');
  await page.evaluate(() => window.dispatchEvent(new Event('m3g-acceptance-resume')));
  await expect(dialog.locator('[data-holding]')).toHaveAttribute('data-holding', 'false');
  await page.keyboard.up('Space');
  await expect(canvas).toHaveAttribute('data-original-canvas', 'yes');
  await expect(dialog.locator('[data-stage]')).toHaveText('Chuẩn nhịp · 2/2');
});

test('LAN HTTP supports casting, hold and drag without obstructing the HUD', async ({ page, context, hasTouch }) => {
  const base = process.env.OLW_FISHING_LAN_TEST_URL;
  test.skip(!hasTouch || !base);
  await page.goto(new URL(path, base).href);
  expect(await page.evaluate(() => ({ secure: isSecureContext, uuid: typeof crypto.randomUUID, bytes: typeof crypto.getRandomValues })))
    .toEqual({ secure: false, uuid: 'undefined', bytes: 'function' });
  const cdp = await context.newCDPSession(page);
  const dialog = page.getByTestId('m3g-fishing-production');
  const view = dialog.locator('.m3g-fishing');
  const action = dialog.locator('.m3g-fishing__action');
  const touch = async (type: 'touchStart' | 'touchMove' | 'touchEnd' | 'touchCancel', points: { x: number; y: number }[] = []) => {
    await cdp.send('Input.dispatchTouchEvent', { type, touchPoints: points });
  };
  await page.getByRole('button', { name: 'Ghìm dây', exact: true }).tap();
  await action.tap();
  await expect(view).toHaveAttribute('data-phase', 'bite');
  await action.tap();
  await expect(view).toHaveAttribute('data-phase', 'fight');
  const button = (await action.boundingBox())!;
  await touch('touchStart', [{ x: button.x + 15, y: button.y + 14 }]);
  await expect(view).toHaveAttribute('data-holding', 'true');
  await touch('touchEnd');
  await expect(view).toHaveAttribute('data-holding', 'false');
  await dialog.getByRole('button', { name: 'Đóng', exact: true }).tap();
  await expect(dialog).toHaveCount(0);

  await page.setViewportSize({ width: 932, height: 430 });
  await page.getByRole('button', { name: 'Dẫn lưỡi', exact: true }).tap();
  await action.tap();
  const pad = dialog.getByLabel('Analog dẫn lưỡi câu');
  await expect(pad).toBeVisible();
  const bounds = (await pad.boundingBox())!;
  const scene = (await dialog.getByLabel('Mặt nước câu cá').boundingBox())!;
  expect(bounds.x).toBeGreaterThan(scene.x + scene.width);
  expect(bounds.y + bounds.height).toBeLessThan(430);
  const originalScroll = await page.evaluate(() => scrollY);
  await touch('touchStart', [{ x: bounds.x + 16, y: bounds.y + 12 }]);
  await touch('touchMove', [{ x: bounds.x + bounds.width - 14, y: bounds.y + bounds.height - 10 }]);
  await expect(view).toHaveAttribute('data-aiming', 'true');
  await expect(pad.locator('span')).not.toHaveCSS('transform', 'none');
  await touch('touchCancel');
  await expect(view).not.toHaveAttribute('data-aiming', 'true');
  await expect(pad.locator('span')).toHaveCSS('transform', 'none');
  expect(await page.evaluate(() => scrollY)).toBe(originalScroll);
  await dialog.getByRole('button', { name: 'Đóng', exact: true }).tap();
  await expect(dialog).toHaveCount(0);

  await page.setViewportSize({ width: 430, height: 932 });
  await page.getByRole('button', { name: 'Ghìm hướng', exact: true }).tap();
  await action.tap();
  await expect(view).toHaveAttribute('data-phase', 'bite');
  await action.tap();
  const sideStick = dialog.getByLabel('Analog ghìm hướng');
  await expect(sideStick).toBeVisible();
  const side = (await sideStick.boundingBox())!;
  await touch('touchStart', [{ x: side.x + side.width / 2, y: side.y + side.height / 2 }]);
  await touch('touchMove', [{ x: side.x + side.width - 5, y: side.y + side.height / 2 }]);
  await expect(sideStick.locator('span')).not.toHaveCSS('transform', 'none');
  await touch('touchEnd');
  await expect(sideStick.locator('span')).toHaveCSS('transform', 'none');
  await expect(view).not.toHaveAttribute('data-aiming', 'true');
  await cdp.detach();
});
