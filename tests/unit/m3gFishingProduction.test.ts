// @vitest-environment node
import { readFileSync } from 'node:fs';
import { describe, it, expect } from 'vitest';
import { createRequire } from 'node:module';
import { createFishingScenarioForDev } from '../../prototypes/fishing/scenario';
import { STARTER_LOADOUT } from '../../src/shared/fishing/progression/catalog';
import { createFishingState, type FishingPhase } from '../../src/shared/fishing/progression/engine';
import { PROGRESSION_FISH, RODS } from '../../src/shared/fishing/progression/catalog';
import { fishingGrip, fishingPose } from '../../src/features/fishing/fishingAnimation';
import { fishingHud, fishingSound } from '../../src/features/fishing/fishingHud';
import { fishingRods } from '../../src/features/fishing/fishingScene';

const { PNG } = createRequire(import.meta.url)('pngjs') as {
  PNG: { sync: { read: (input: Buffer) => { width: number; height: number; data: Uint8Array } } };
};

const encounter = createFishingScenarioForDev({
  sessionId: 'test', worldId: 'test', anglerId: 'may', location: 'meadow_pond',
  seed: 23, mode: 'relaxed', depth: .25, equipment: STARTER_LOADOUT,
  environment: { weather: 'clear', light: 'dusk', season: 'summer' },
}, 'carp_pond');

describe('M3g production presentation', () => {
  it('keeps all atlas cells in bounds and maps each encounter species to a distinct nonempty icon', () => {
    const png = PNG.sync.read(readFileSync('public/assets/farming/m3g-fishing.png'));
    const atlas = JSON.parse(readFileSync('public/assets/farming/m3g-fishing.json', 'utf8'));
    expect(atlas.meta.size).toEqual({ w: png.width, h: png.height });
    const positions = new Set<string>();
    for (const entry of Object.values(atlas.frames) as { frame: { x: number; y: number; w: number; h: number }; source: string }[]) {
      const { x, y, w, h } = entry.frame;
      expect(entry.source).toBeTruthy();
      expect(Math.min(x, y)).toBeGreaterThanOrEqual(0);
      expect(Math.min(w, h)).toBeGreaterThan(0);
      expect(x + w).toBeLessThanOrEqual(png.width);
      expect(y + h).toBeLessThanOrEqual(png.height);
    }
    for (const { sku } of PROGRESSION_FISH) {
      const entry = atlas.frames[sku];
      const { x, y, w, h } = entry.frame;
      expect(entry.pivot).toEqual([8, 8]);
      const alpha = Array.from({ length: h }, (_, row) => Array.from({ length: w }, (_, col) =>
        png.data[((y + row) * png.width + x + col) * 4 + 3]));
      expect(alpha.flat().some((pixel) => pixel)).toBe(true);
      positions.add(x + ',' + y);
    }
    expect(positions.size).toBe(PROGRESSION_FISH.length);
    expect(Object.keys(fishingRods)).toEqual(Object.keys(RODS));
    expect(Object.keys(fishingGrip).sort()).toEqual(['down', 'left', 'right', 'up']);
  });

  it('has four bounded, authored swim poses per species with an opaque hook anchor', () => {
    const png = PNG.sync.read(readFileSync('public/assets/farming/m3g-fishing.png'));
    const atlas = JSON.parse(readFileSync('public/assets/farming/m3g-fishing.json', 'utf8'));
    for (const { sku } of PROGRESSION_FISH) {
      for (let index = 0; index < 4; index++) {
        const entry = atlas.frames[sku + '_swim_' + index];
        const { x, y, w, h } = entry.frame;
        const [hookX, hookY] = entry.hook;
        expect(entry.tag).toBe('swim');
        expect(entry.directions).toEqual(['right', 'left-mirrored']);
        expect(entry.sourceFrame).toBe(index);
        expect(entry.durationMs).toBe(105);
        expect(entry.pivot).toEqual([w / 2, h / 2]);
        expect(hookX).toBeLessThan(w);
        expect(hookY).toBeLessThan(h);
        expect(x + w).toBeLessThanOrEqual(png.width);
        expect(y + h).toBeLessThanOrEqual(png.height);
        expect(png.data[((y + hookY) * png.width + x + hookX) * 4 + 3]).toBeGreaterThan(0);
      }
    }
  });

  it('maps encounter phases and keeps a follow-up hook in the fight rather than casting again', () => {
    const start = createFishingState();
    const poses: [FishingPhase, number, string][] = [
      ['prepare', 0, 'equipped'], ['cast', 1, 'wind-up'], ['cast', 9, 'release'], ['cast', 16, 'flight'],
      ['waiting', 0, 'landing'], ['nibble', 0, 'nibble'], ['bite', 0, 'bite'], ['hook', 0, 'hook'],
      ['fight', 0, 'fight'], ['landed', 0, 'lift'], ['escaped', 0, 'escape'],
    ];
    for (const [phase, phaseTicks, pose] of poses) {
      expect(fishingPose({ ...start, phase, phaseTicks })).toBe(pose);
      expect(fishingHud(encounter, { ...start, phase, phaseTicks }).cue).toBeTruthy();
    }
    const hook = { ...start, phase: 'hook' as const, stageIndex: 1 };
    expect(fishingPose(hook)).toBe('fight');
    expect(fishingSound({ ...start, phase: 'fight' }, hook)).toBeNull();
    expect(fishingPose({ ...start, phase: 'equipment_failure', failure: 'line_snap' })).toBe('line-break');
    expect(fishingPose({ ...start, phase: 'equipment_failure', failure: 'rod_break' })).toBe('rod-break');
    expect(fishingPose({ ...start, phase: 'landed' }, 500)).toBe('presentation');
    expect(fishingPose(start, 250, true)).toBe('recovery');
  });
});
