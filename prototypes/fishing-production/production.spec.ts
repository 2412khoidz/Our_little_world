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
    const canvas = dialog.locator('canvas');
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
    const canvas = dialog.locator('canvas');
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
  const canvas = dialog.locator('canvas');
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
