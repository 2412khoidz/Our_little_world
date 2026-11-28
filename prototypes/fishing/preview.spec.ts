import { expect, test, type Page } from '@playwright/test';

const prototype = '/prototypes/fishing/';

async function phase(page: Page, expected: string) {
  await expect(page.locator('body')).toHaveAttribute('data-phase', expected, { timeout: 8000 });
}

async function cast(page: Page) {
  await page.locator('#action').click();
}

test('relaxed · desktop or touch input, bite and catch', async ({ page, hasTouch }, info) => {
  const errors: Error[] = [];
  page.on('pageerror', (error) => errors.push(error));
  await page.goto(prototype);
  await phase(page, 'prepare');
  if (hasTouch) await page.locator('#action').tap();
  else await page.locator('#action').press('Space');
  await phase(page, 'nibble');
  await phase(page, 'bite');
  if (hasTouch) await page.locator('#action').tap();
  else await page.locator('#action').press('Space');
  await phase(page, 'landed');
  await expect(page.locator('#cue')).toContainText('Bắt được Cá chép ao');
  await page.screenshot({ path: info.outputPath('relaxed-catch.png') });
  expect(errors).toEqual([]);
  await expect(page.locator('body')).not.toHaveAttribute('data-art-unavailable', 'true');
});

test('precision and tracking · cast and distinct fight affordances', async ({ page }, info) => {
  test.skip(info.project.name !== 'desktop', 'Desktop walkthrough');
  await page.goto(prototype);
  await page.locator('#mode').selectOption('precision');
  await cast(page);
  await phase(page, 'cast');
  await expect(page.locator('#meter-label')).toHaveText('Tầm ném');
  await cast(page);
  await phase(page, 'bite');
  await cast(page);
  await phase(page, 'fight');
  await expect(page.locator('#meter-label')).toHaveText('Nhịp kéo');
  await page.screenshot({ path: info.outputPath('precision.png') });

  await page.locator('#mode').selectOption('tracking');
  await cast(page);
  await phase(page, 'bite');
  await cast(page);
  await phase(page, 'fight');
  await expect(page.locator('#meter-label')).toHaveText('Vị trí cá');
  const before = await page.locator('#safe-zone').evaluate((el) => el.style.left);
  await page.keyboard.down('Space');
  await expect.poll(() => page.locator('#safe-zone').evaluate((el) => el.style.left)).not.toBe(before);
  await page.keyboard.up('Space');
  await page.screenshot({ path: info.outputPath('tracking.png') });
});

test('tracking · rare pond fish with the basic rod renders a 3.75% capture zone', async ({ page }) => {
  await page.goto(prototype);
  await page.locator('#mode').selectOption('tracking');
  await page.locator('#location').selectOption('meadow_pond');
  await page.locator('#fish').selectOption('lotus_trout');
  await page.locator('#rod').selectOption('rod_basic');
  await cast(page);
  await phase(page, 'bite');
  await cast(page);
  await phase(page, 'fight');
  await expect.poll(() => page.locator('#safe-zone').evaluate((zone) => Number.parseFloat(zone.style.width)))
    .toBeCloseTo(3.75, 1);
});

test('tension · hold, pointer cancellation, danger and breakage', async ({ page, context, hasTouch }, info) => {
  await page.goto(prototype);
  await page.locator('#mode').selectOption('tension');
  await page.locator('#location').selectOption('gull_bay');
  await page.locator('#fish').selectOption('fish_golden_koi');
  await cast(page);
  await phase(page, 'bite');
  await cast(page);
  await phase(page, 'fight');
  await expect(page.locator('#meter-label')).toHaveText('Độ căng dây');
  await page.screenshot({ path: info.outputPath('tension.png') });

  if (hasTouch) {
    const action = page.locator('#action');
    await expect(action).toBeInViewport({ ratio: 1 });
    const box = await action.boundingBox();
    if (!box) throw new Error('Missing action button');
    const cdp = await context.newCDPSession(page);
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: box.x + 10, y: box.y + 10 }] });
    await expect(page.locator('body')).toHaveAttribute('data-holding', 'true');
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchCancel', touchPoints: [] });
    await expect(page.locator('body')).toHaveAttribute('data-holding', 'false');
    await cdp.detach();
  } else {
    await page.keyboard.down('Space');
    await expect(page.locator('#instruction')).toContainText('quá căng');
    await phase(page, 'equipment_failure');
    await page.keyboard.up('Space');
    await expect(page.locator('#cue')).toHaveText('Dây đã đứt.');
  }
});

test('underwater · drag changes hook position in landscape', async ({ page, context, hasTouch }, info) => {
  await page.setViewportSize({ width: 932, height: 430 });
  await page.goto(prototype);
  await page.locator('#mode').selectOption('underwater');
  await page.locator('#rod').selectOption('rod_deep');
  await page.locator('#hook').selectOption('hook_deep');
  await page.locator('#fish').selectOption('fish_puffer');
  await cast(page);
  await phase(page, 'fight');
  await expect(page.locator('#meter-label')).toHaveText('Bám lưỡi');
  const canvas = page.locator('#water');
  const box = await canvas.boundingBox();
  if (!box) throw new Error('Missing water view');
  const start = { x: box.x + box.width * .52, y: box.y + box.height * .17 };
  const end = { x: box.x + box.width * .50, y: box.y + box.height * .46 };
  if (hasTouch) {
    const cdp = await context.newCDPSession(page);
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [start] });
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [end] });
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await cdp.detach();
  } else {
    await page.mouse.move(start.x, start.y);
    await page.mouse.down();
    await page.mouse.move(end.x, end.y, { steps: 6 });
    await page.mouse.up();
  }
  await expect.poll(() => canvas.getAttribute('data-hook-target')).toBe('128,117');
  await expect.poll(async () => Number(await canvas.getAttribute('data-hook-depth'))).toBeGreaterThan(.19);
  await page.screenshot({ path: info.outputPath('underwater.png') });
});

test('two open previews have independent local encounters', async ({ page, context }, info) => {
  test.skip(info.project.name !== 'desktop', 'Independent engine instances');
  const second = await context.newPage();
  await page.goto(prototype);
  await second.goto(prototype);
  await second.locator('#fish').selectOption('fish_minnow');
  await Promise.all([cast(page), cast(second)]);
  await Promise.all([phase(page, 'bite').then(() => cast(page)), phase(second, 'bite').then(() => cast(second))]);
  await Promise.all([phase(page, 'landed'), phase(second, 'landed')]);
  await expect(page.locator('#cue')).toContainText('Cá chép ao');
  await expect(second.locator('#cue')).toContainText('Cá bống nhỏ');
  await second.close();
});

test('tension and precision · two stages land the legendary encounter', async ({ page }, info) => {
  test.skip(info.project.name !== 'desktop', 'Long desktop walkthrough');
  test.setTimeout(65_000);
  await page.goto(prototype);
  await page.locator('#mode').selectOption('tension');
  await page.locator('#location').selectOption('gull_bay');
  await page.locator('#fish').selectOption('fish_golden_koi');
  await page.locator('#rod').selectOption('rod_deep');
  await page.locator('#line').selectOption('line_heavy');
  await page.locator('#hook').selectOption('hook_large');
  await page.locator('#follow-up').selectOption('precision');
  await cast(page);
  await phase(page, 'bite');
  await cast(page);
  await phase(page, 'fight');
  const timer = await page.evaluate(() => {
    const zone = document.querySelector<HTMLElement>('#safe-zone');
    const marker = document.querySelector<HTMLElement>('#marker');
    let holding = false;
    return window.setInterval(() => {
      if (document.body.dataset.phase !== 'fight') return;
      const low = Number.parseFloat(zone?.style.left ?? '');
      const high = low + Number.parseFloat(zone?.style.width ?? '');
      const tension = Number.parseFloat(marker?.style.left ?? '');
      if (document.querySelector('#meter-label')?.textContent === 'Nhịp kéo') {
        if (holding) window.dispatchEvent(new KeyboardEvent('keyup', { code: 'Space' }));
        holding = false;
        if (Math.abs(tension - (low + high) / 2) < (high - low) * .35) {
          document.querySelector<HTMLButtonElement>('#action')?.click();
        }
        return;
      }
      const reel = tension < (holding ? high - 5 : (low + high) * .49);
      if (reel === holding) return;
      holding = reel;
      window.dispatchEvent(new KeyboardEvent(reel ? 'keydown' : 'keyup', { code: 'Space' }));
    }, 20);
  });
  try {
    await expect(page.locator('body')).toHaveAttribute('data-phase', /^(landed|escaped|equipment_failure)$/, { timeout: 52_000 });
    await expect(page.locator('#cue')).toContainText('Bắt được Cá koi hoàng kim');
  } finally {
    await page.evaluate((id) => window.clearInterval(id), timer);
  }
  await expect(page.locator('#cue')).toContainText('Bắt được Cá koi hoàng kim');
  await page.screenshot({ path: info.outputPath('legendary-catch.png') });
});

test('tension panel stays hidden outside tension fights and after reset', async ({ page }, info) => {
  test.skip(info.project.name !== 'desktop', 'Desktop mode isolation check');
  const panel = page.locator('#tension-panel');
  await page.goto(prototype);
  await expect(panel).toBeHidden();

  for (const mode of ['relaxed', 'precision', 'tracking', 'underwater']) {
    await page.locator('#mode').selectOption(mode);
    await expect(panel).toBeHidden();
  }

  await page.locator('#mode').selectOption('tension');
  await expect(panel).toBeHidden();
  await cast(page);
  await phase(page, 'bite');
  await expect(panel).toBeHidden();
  await cast(page);
  await phase(page, 'fight');
  await expect(panel).toBeVisible();

  await page.locator('#reset').click();
  await phase(page, 'prepare');
  await expect(panel).toBeHidden();

  await page.locator('#mode').selectOption('tracking');
  await expect(panel).toBeHidden();
});
