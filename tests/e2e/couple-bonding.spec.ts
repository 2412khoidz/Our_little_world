import { expect, test, type Page } from '@playwright/test';
import { emitVqgJump, expectCanvasMapId, seedDevCouple, waitForGameCanvasReady } from './helpers/extendedWorldVqg';

test.use({ actionTimeout: 10_000 });

const actions = [
  ['hold-hands', 'hold_hands', 4],
  ['hug', 'hug', 3],
  ['lean_shoulder', 'lean_shoulder', 3],
  ['kiss_cheek', 'kiss_cheek', 5],
  ['kiss', 'kiss', 5],
  ['kiss_deep', 'kiss_deep', 5],
] as const;

async function join(page: Page, preset: 'a' | 'b') {
  await page.goto('/?extended-world=1&vqg-capture=1');
  await page.getByTestId('preset-partner-' + preset).click();
  const canvas = page.getByTestId('game-canvas-host').locator('canvas');
  await expect(canvas).toBeVisible({ timeout: 30_000 });
  await waitForGameCanvasReady(canvas);
  await emitVqgJump(page, 'home', preset === 'a' ? 8 : 9, 9);
  await expectCanvasMapId(canvas, 'home');
  return canvas;
}

async function observeContact(page: Page, kind: string) {
  const moment = await page.waitForFunction((kind) => {
    const canvas = document.querySelector<HTMLCanvasElement>('[data-couple-bonding]');
    if (canvas?.dataset.coupleBonding !== kind || canvas.dataset.coupleBondingHeart !== 'true') return null;
    return { at: Date.now(), frame: Number(canvas.dataset.coupleBondingFrame) };
  }, kind, { timeout: 6500 });
  const sample = await moment.jsonValue();
  if (!sample) throw new Error('Contact heart disappeared before it was sampled.');
  return sample;
}

async function observeNativeFrame(page: Page, kind: string, frame: 1 | 8) {
  await page.waitForFunction(({ kind, frame }) => {
    const canvas = document.querySelector<HTMLCanvasElement>('[data-couple-bonding]');
    return canvas?.dataset.coupleBonding === kind &&
      Number(canvas.dataset.coupleBondingFrame) === frame &&
      canvas.dataset.coupleBondingNative === 'true';
  }, { kind, frame }, { timeout: 6500 });
}

test('two players consent, see all six contact hearts, and can cancel or separate', async ({
  page: a, browser, request, baseURL,
}, testInfo) => {
  test.setTimeout(90_000);
  const second = await browser.newContext({
    baseURL,
    viewport: testInfo.project.use.viewport,
    hasTouch: testInfo.project.use.hasTouch,
    isMobile: testInfo.project.use.isMobile,
  });
  try {
    await seedDevCouple(request, baseURL!);
    const b = await second.newPage();
    const canvasA = await join(a, 'a');
    const canvasB = await join(b, 'b');
    await a.getByTestId('couple-emote-fab').click();

    const toast = b.getByTestId('couple-hug-invite-toast');
    const hug = a.getByTestId('couple-hug-btn');
    await expect(hug).toBeEnabled();
    await hug.click();
    await expect(toast).toBeVisible();
    await b.getByTestId('couple-hug-decline').click();
    await expect(hug).toBeEnabled();
    await expect(canvasA).not.toHaveAttribute('data-couple-bonding', 'hug');

    for (const [button, kind, firstContact] of actions) {
      await test.step(kind, async () => {
        await a.getByTestId('couple-' + button + '-btn').click();
        await expect(toast).toBeVisible();
        await expect(canvasA).not.toHaveAttribute('data-couple-bonding', kind);
        await expect(canvasB).not.toHaveAttribute('data-couple-bonding', kind);

        const [left, right] = await Promise.all([
          observeContact(a, kind),
          observeContact(b, kind),
          observeNativeFrame(a, kind, 1),
          observeNativeFrame(b, kind, 1),
          b.getByTestId('couple-hug-accept').click(),
        ]);
        expect(left.frame, kind).toBe(firstContact);
        expect(right.frame, kind).toBe(firstContact);
        expect(Math.abs(left.at - right.at), kind).toBeLessThan(250);

        const endFrames = Promise.all([observeNativeFrame(a, kind, 8), observeNativeFrame(b, kind, 8)]);
        if (kind === 'hold_hands') {
          await endFrames;
          await Promise.all([canvasA, canvasB].map((canvas) =>
            expect(canvas).toHaveAttribute('data-couple-hand-facing', 'down')));
          for (const [driver, key, direction] of [[a, 'ArrowRight', 'right'], [b, 'ArrowLeft', 'left']] as const) {
            await driver.keyboard.down(key);
            try {
              await Promise.all([canvasA, canvasB].map((canvas) =>
                expect(canvas).toHaveAttribute('data-couple-hand-facing', direction)));
            } finally {
              await driver.keyboard.up(key);
            }
            await Promise.all([canvasA, canvasB].map((canvas) => expect(canvas).toHaveAttribute('data-couple-phase', 'idle')));
          }
          await b.getByTestId('couple-quick-exit-btn').click();
        } else {
          const release = kind === 'hug' || kind === 'lean_shoulder' ? b.getByTestId('couple-quick-exit-btn').click() : null;
          await Promise.all([endFrames, release]);
        }
        await expect(canvasA).toHaveAttribute('data-local-posture', 'none');
        await expect(canvasB).toHaveAttribute('data-local-posture', 'none');
        await expect(hug).toBeEnabled();
      });
    }

    await hug.click();
    await expect(toast).toBeVisible();
    await b.getByTestId('couple-hug-accept').click();
    await expect(canvasB).toHaveAttribute('data-couple-bonding', 'hug');
    await b.keyboard.down('ArrowLeft');
    try {
      await expect(canvasB).toHaveAttribute('data-local-posture', 'none');
    } finally {
      await b.keyboard.up('ArrowLeft');
    }
    await expect(canvasA).toHaveAttribute('data-local-posture', 'none');
  } finally {
    await second.close();
  }
});
