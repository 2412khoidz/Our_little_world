import { describe, expect, it } from 'vitest';
import {
  defaultMobileHud, MOBILE_HUD_IDS, normalizeMobileHud, resolveHudBoxes,
} from '../../src/shared/viewport/mobileHudLayout';

describe('mobile HUD geometry', () => {
  it('clamps malformed settings and mirrors handedness', () => {
    const right = defaultMobileHud('portrait');
    const left = defaultMobileHud('portrait', true);
    expect(left.controls.joystick.x).toBeCloseTo(1 - right.controls.joystick.x);
    expect(normalizeMobileHud({ deadzone: 100, controls: { trade: { x: 4, size: 0, opacity: -2 } } }, 'landscape'))
      .toMatchObject({ deadzone: 0.45, controls: { trade: { x: 1, size: 0.85, opacity: 0.35 } } });
  });

  it.each([[300, 530], [690, 240], [300, 200]])('keeps each control clear and in bounds on %i×%i', (width, height) => {
    const landscape = width > height;
    const layout = defaultMobileHud(landscape ? 'landscape' : 'portrait');
    for (const id of MOBILE_HUD_IDS) layout.controls[id] = { x: 1, y: 1, size: 1.45, opacity: 1 };
    const boxes = Object.values(resolveHudBoxes(layout, width, height, landscape));
    boxes.forEach((box, index) => {
      expect(box.x).toBeGreaterThanOrEqual(0);
      expect(box.y).toBeGreaterThanOrEqual(0);
      expect(box.x + box.width).toBeLessThanOrEqual(width);
      expect(box.y + box.height).toBeLessThanOrEqual(height);
      for (const other of boxes.slice(index + 1)) {
        expect(box.x + box.width <= other.x || other.x + other.width <= box.x ||
          box.y + box.height <= other.y || other.y + other.height <= box.y).toBe(true);
      }
    });
  });
});
