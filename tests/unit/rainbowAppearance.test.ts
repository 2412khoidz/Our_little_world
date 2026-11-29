import { describe, expect, it } from 'vitest';
import { RainbowAppearance, RAINBOW_APPEARANCE_MS } from '../../src/shared/world/rainbowAppearance';
import type { WorldEnvironmentPresentation } from '../../src/shared/world/worldEnvironmentPresentation';

const state = (weatherId: WorldEnvironmentPresentation['weatherId'], hour = 12): WorldEnvironmentPresentation =>
  ({ weatherId, hour, season: 'summer', weatherIntensity: 0.65 });

describe('rainbow presentation', () => {
  it('fades in and out within ten real seconds, with no repeated trigger for sustained weather', () => {
    const effect = new RainbowAppearance();
    effect.alpha(state('sunny'), 0, true);
    expect(effect.alpha(state('rainbow'), 250, true)).toBe(0);
    const full = effect.alpha(state('rainbow'), 2000, true);
    expect(full).toBeGreaterThan(0.1);
    expect(full).toBeLessThan(0.4);
    expect(effect.alpha(state('rainbow'), 9000, true)).toBeLessThan(full);
    expect(effect.alpha(state('rainbow'), 250 + RAINBOW_APPEARANCE_MS, true)).toBe(0);
    expect(effect.alpha(state('rainbow'), 100_000, true)).toBe(0);
  });

  it('requires daylight and does not replay on initial snapshots, map rebinding or indoor-to-outdoor transitions', () => {
    const reconnect = new RainbowAppearance();
    expect(reconnect.alpha(state('rainbow'), 0, true)).toBe(0);
    expect(reconnect.alpha(state('rainbow'), 2000, true)).toBe(0);

    const effect = new RainbowAppearance();
    effect.alpha(state('sunny', 22), 0, true);
    effect.alpha(state('rainbow', 22), 100, true);
    expect(effect.alpha(state('rainbow'), 3000, true)).toBe(0);
    effect.alpha(state('rain'), 4000, true);
    effect.alpha(state('sunny'), 4100, true);
    expect(effect.alpha(state('sunny'), 6000, true)).toBeGreaterThan(0);
    effect.cancel();
    expect(effect.alpha(state('sunny'), 7000, true)).toBe(0);
    effect.alpha(state('rainbow'), 7200, false);
    expect(effect.alpha(state('rainbow'), 9000, true)).toBe(0);
  });
});
