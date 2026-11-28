import { expect, test, type Locator } from '@playwright/test';
import { enterExtendedWorldGame, emitVqgJump } from './helpers/extendedWorldVqg';
import type { FarmSnapshot } from '../../src/shared/farming/farmSnapshotTypes';

test.use({ trace: 'off', screenshot: 'off', video: 'off' });
test.skip(process.env.OLW_M02_QA !== '1', 'Requires the isolated M0.2 QA save');

const api = '/api/dev-lan';
const headers = { 'x-dev-user-id': '11111111-1111-4111-8111-111111111111' };

async function plotPoint(canvas: Locator, x: number, y: number) {
  return canvas.evaluate((element, tile) => {
    const rect = element.getBoundingClientRect();
    const data = (element as HTMLCanvasElement).dataset;
    const scaleX = rect.width / Number(data.camWidth);
    const scaleY = rect.height / Number(data.camHeight);
    const zoom = Number(data.camZoom);
    return {
      x: rect.left + ((tile.x + 0.5) * 16 - Number(data.camViewX)) * zoom * scaleX,
      y: rect.top + ((tile.y + 0.5) * 16 - Number(data.camViewY)) * zoom * scaleY,
    };
  }, { x, y });
}

test('custom controls support real touch drag, cancel and separate saved orientations', async ({ page, context, baseURL }) => {
  const canvas = await enterExtendedWorldGame(page, baseURL!);
  const openEditor = async () => {
    await page.getByTestId('nav-menu').click();
    await page.getByRole('button', { name: 'Tùy chỉnh điều khiển' }).click();
  };
  const playerBefore = await canvas.getAttribute('data-player-tile-x');
  await openEditor();
  const editor = page.getByTestId('mobile-hud-editor');
  const joystick = editor.getByTestId('hud-preview-joystick');
  await expect(joystick).toBeVisible();
  const savedLeft = await joystick.evaluate((element) => element.style.left);
  const before = (await joystick.boundingBox())!;
  const left = before.x + before.width / 2;
  const top = before.y + before.height / 2;
  const session = await context.newCDPSession(page);
  await session.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: left, y: top, id: 1 }] });
  await session.send('Input.dispatchTouchEvent', {
    type: 'touchMove', touchPoints: [{ x: left + 40, y: top - 34, id: 1 }],
  });
  await session.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  expect((await joystick.boundingBox())!.x).toBeGreaterThan(before.x + 15);
  await expect(canvas).toHaveAttribute('data-player-tile-x', playerBefore!);
  await editor.getByRole('button', { name: 'Hủy', exact: true }).click();
  await page.getByRole('button', { name: 'Tùy chỉnh điều khiển' }).click();
  expect(await joystick.evaluate((element) => element.style.left)).toBe(savedLeft);
  await editor.getByRole('button', { name: 'Thuận tay trái' }).click();
  await editor.getByLabel('Kiểu cần điều khiển').selectOption('floating');
  await editor.getByLabel(/Vùng chết/).fill('0.24');
  await editor.getByLabel(/Độ đậm/).fill('0.65');
  await editor.getByLabel(/Kích thước/).fill('1.2');
  await editor.getByRole('button', { name: 'Màn hình ngang' }).click();
  await editor.getByRole('button', { name: 'Thuận tay phải' }).click();
  await editor.getByRole('button', { name: 'Lưu', exact: true }).click();
  await page.getByTestId('mobile-nav-close').click();

  const live = page.getByTestId('touch-joystick');
  await expect(live).toHaveAttribute('data-joy-mode', 'floating');
  await expect(live).toHaveAttribute('data-joy-deadzone', '0.24');
  const frame = page.locator('.olw-custom-hud-frame');
  await expect(frame.locator('[data-hud-control="joystick"]')).toHaveCSS('opacity', '0.65');
  await expect(frame.locator('[data-hud-control="trade"] button')).toBeVisible();
  await expect(frame.locator('[data-hud-control="backpack"] button')).toBeVisible();
  expect((await live.boundingBox())!.x).toBeGreaterThan(240);
  await page.setViewportSize({ width: 932, height: 430 });
  await expect(live).toHaveAttribute('data-joy-mode', 'fixed');
  expect((await live.boundingBox())!.x).toBeLessThan(110);
  await page.reload();
  await expect(live).toHaveAttribute('data-joy-mode', 'fixed');
  await page.setViewportSize({ width: 430, height: 932 });
  await expect(live).toHaveAttribute('data-joy-mode', 'floating');
  await openEditor();
  await editor.getByRole('button', { name: 'Mặc định' }).click();
  await editor.getByRole('button', { name: 'Lưu', exact: true }).click();
  await page.getByTestId('mobile-nav-close').click();
  await expect(live).toHaveAttribute('data-joy-mode', 'fixed');
  await expect(live).toHaveAttribute('data-joy-deadzone', '0.14');
});

test('touch gestures use the equipped INV.2 slots, check range and isolate two fingers', async ({
  page, request, context, baseURL,
}) => {
  const setup = await request.post(api + '/seed-couple', { data: {} });
  expect(setup.ok()).toBe(true);
  const worldId = (await setup.json()).data.world.id as string;
  const read = async (): Promise<FarmSnapshot> => {
    const response = await request.get(api + '/farm', { headers, params: { worldId } });
    expect(response.ok()).toBe(true);
    return (await response.json()).data;
  };
  const canvas = await enterExtendedWorldGame(page, baseURL!);
  const cdp = await context.newCDPSession(page);
  const touch = (type: 'touchStart' | 'touchMove' | 'touchEnd' | 'touchCancel', ...touchPoints: { x: number; y: number; id: number }[]) =>
    cdp.send('Input.dispatchTouchEvent', { type, touchPoints });
  const onPlot = async (x: number, y = 19, id = 2) => ({ ...(await plotPoint(canvas, x, y)), id });
  const jump = async (x: number, y: number) => {
    await emitVqgJump(page, 'farm', x, y);
    await expect(canvas).toHaveAttribute('data-player-tile-x', String(x));
    await expect(canvas).toHaveAttribute('data-player-tile-y', String(y));
  };
  const equip = async (slot: number) => {
    await page.getByTestId(`physical-hotbar-${slot}`).tap();
    await expect(page.getByTestId(`physical-hotbar-${slot}`)).toHaveAttribute('aria-pressed', 'true');
  };
  await jump(16, 19);
  await equip(1);
  const initial = await read();
  expect(initial.plots[112]).toMatchObject({ ready: false, waterCount: 0 });
  expect(initial.plots[113]).toMatchObject({ ready: true });
  const before = initial.version;
  const cancelled = await onPlot(16);
  await touch('touchStart', cancelled);
  await touch('touchCancel');
  await expect(canvas).not.toHaveAttribute('data-touch-farm-tile', '16,19');
  expect((await read()).version).toBe(before);

  const joystick = page.getByTestId('touch-joystick');
  const bounds = (await joystick.boundingBox())!;
  const stick = { x: bounds.x + bounds.width / 2, y: bounds.y + bounds.height / 2, id: 1 };
  await touch('touchStart', stick);
  const moving = { ...stick, x: stick.x + 7 };
  await touch('touchMove', moving);
  await expect(joystick).toHaveAttribute('data-joy-active', '1');
  await touch('touchStart', moving, await onPlot(16));
  await expect(canvas).toHaveAttribute('data-touch-farm-tile', '16,19');
  await expect.poll(async () => (await read()).plots[108]!.soil).toBe('tilled');
  await touch('touchMove', moving, await onPlot(17));
  await expect(canvas).toHaveAttribute('data-touch-farm-tile', '17,19');
  await expect.poll(async () => (await read()).plots[109]!.soil).toBe('tilled');
  expect((await read()).version).toBe(before + 2);
  await expect(joystick).toHaveAttribute('data-joy-active', '1');
  await touch('touchEnd');
  await expect(joystick).toHaveAttribute('data-joy-active', '0');

  await jump(18, 20);
  await equip(4);
  let point = await onPlot(18);
  await page.touchscreen.tap(point.x, point.y);
  await expect.poll(async () => (await read()).plots[110]!.fertilizer).toBe('fert_compost');
  await equip(3);
  point = await onPlot(18);
  await page.touchscreen.tap(point.x, point.y);
  await expect.poll(async () => (await read()).plots[110]!.soil).toBe('planted');
  await expect(page.getByTestId('physical-hotbar-3')).toHaveAttribute('data-qty', '19');

  await jump(20, 20);
  await equip(2);
  point = await onPlot(20);
  await page.touchscreen.tap(point.x, point.y);
  await expect.poll(async () => (await read()).plots[112]!.waterCount).toBe(1);
  const first = await read();
  await jump(21, 20);
  point = await onPlot(21);
  await page.touchscreen.tap(point.x, point.y);
  await expect.poll(async () => (await read()).plots[113]!.soil).toBe('empty');
  expect((await read()).version).toBe(first.version + 1);

  await jump(20, 20);
  await equip(1);
  const far = await onPlot(23);
  const pathStarted = Date.now();
  await page.touchscreen.tap(far.x, far.y);
  expect((await read()).plots[115]!.soil).toBe('empty');
  await expect.poll(async () => (await read()).plots[115]!.soil).toBe('tilled');
  expect(Date.now() - pathStarted).toBeGreaterThan(150);
  expect(Number(await canvas.getAttribute('data-player-tile-x'))).toBeGreaterThanOrEqual(22);
});
