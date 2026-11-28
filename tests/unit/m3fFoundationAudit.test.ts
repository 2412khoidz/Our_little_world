// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { createFarm, till, plant, water, harvest } from '../../src/shared/farming/crops';
import { applyFertilizerToPlot, computeEffectiveCropCycle, isPlotCoveredBySprinkler, placeSprinklerOnPlot, removeSprinklerFromPlot } from '../../src/shared/farming/deepCropSimulation';
import { projectFarmPlots, growthClockMs } from '../../src/shared/farming/farmGrowthClock';
import { buildFarmSnapshot, applyFarmAction } from '../../src/shared/farming/serverApply';
import { DEFAULT_CALENDAR_DAY_MS, DAYS_PER_SEASON } from '../../src/shared/world/worldCalendar';
import type { Farm } from '../../src/shared/farming/types';

const env = { worldId: 'm3f-audit', worldEpochMs: 0 };
function planted(at: number, sku = 'carrot'): Farm {
  const t = till({ ...createFarm(11), weatherEpochMs: 0 }, { plotIndex: 0 });
  if (!t.ok) throw new Error(t.messageVi);
  const p = plant(t.farm, { plotIndex: 0, cropSku: sku, nowMs: at });
  if (!p.ok) throw new Error(p.messageVi);
  return p.farm;
}
function view(farm: Farm, now: number) { return projectFarmPlots(farm, now, 1, env)[0]!; }
function duration(farm: Farm, now: number) { return computeEffectiveCropCycle(farm, 0, farm.plots[0]!.crop!, now, env).effectiveCycleMs; }

describe('M3f.0 growth characterization (documents current behavior)', () => {
  it('reproduces a ready carrot becoming unready at the spring-to-summer boundary', () => {
    const boundary = DAYS_PER_SEASON * DEFAULT_CALENDAR_DAY_MS;
    const probe = planted(boundary - 1_000_000);
    const beforeDuration = duration(probe, boundary - 1);
    const afterDuration = duration(probe, boundary);
    expect(afterDuration).toBeGreaterThan(beforeDuration);
    const farm = planted(boundary - Math.floor((beforeDuration + afterDuration) / 2));
    const before = view(farm, boundary - 1), after = view(farm, boundary);
    console.log('M3F_SEASON', JSON.stringify({ boundary, plantedAt: farm.plots[0]!.crop!.plantedAtMs, before: { ready: before.ready, progress: before.growthPermille, eta: before.harvestReadyAtMs }, after: { ready: after.ready, progress: after.growthPermille, eta: after.harvestReadyAtMs } }));
    expect(before.ready).toBe(true);
    expect(after.ready).toBe(false);
    expect(after.growthPermille).toBeLessThan(before.growthPermille);
    expect(buildFarmSnapshot(env.worldId, 1, farm, 0, boundary - 1).plots[0]!.ready).toBe(true);
    expect(buildFarmSnapshot(env.worldId, 1, farm, 0, boundary).plots[0]!.ready).toBe(false);
  });
  it('reproduces retroactive recalculation on a wet-to-dry weather boundary', () => {
    const day = DEFAULT_CALENDAR_DAY_MS;
    let found: { boundary: number; previous: number; next: number } | undefined;
    for (let n = 1; n < 28; n++) {
      const boundary = n * day;
      const f = planted(boundary - 1_000_000);
      const previous = duration(f, boundary - 1), next = duration(f, boundary);
      if (next > previous) { found = { boundary, previous, next }; break; }
    }
    expect(found).toBeDefined();
    const { boundary, previous, next } = found!;
    const farm = planted(boundary - Math.floor((previous + next) / 2));
    console.log('M3F_WEATHER', JSON.stringify({ boundary, before: view(farm, boundary - 1).growthPermille, after: view(farm, boundary).growthPermille, previous, next }));
    expect(view(farm, boundary - 1).ready).toBe(true);
    expect(view(farm, boundary).ready).toBe(false);
  });
  it('removing a sprinkler can lower progress at the same timestamp', () => {
    const f = planted(0);
    const placed = placeSprinklerOnPlot(f, 1, 'sprinkler_basic');
    expect(placed.ok).toBe(true); if (!placed.ok) return;
    const removed = removeSprinklerFromPlot(placed.farm, 1);
    expect(removed.ok).toBe(true); if (!removed.ok) return;
    const now = 300_000;
    expect(view(placed.farm, now).growthPermille).toBeGreaterThan(view(removed.farm, now).growthPermille);
  });
  it('watering late and fertilizing late each change the entire projected cycle', () => {
    const f = planted(0);
    const w = water(f, { plotIndex: 0, nowMs: 300_000 });
    const fert = applyFertilizerToPlot(f, 0, 'fert_speed');
    expect(w.ok && fert.ok).toBe(true); if (!w.ok || !fert.ok) return;
    expect(view(w.farm, 300_000).growthPermille).toBeGreaterThan(view(f, 300_000).growthPermille);
    expect(view(fert.farm, 300_000).growthPermille).toBeGreaterThan(view(f, 300_000).growthPermille);
  });
  it('regrow starts a new cycle on harvest and retains crop identity', () => {
    const f = planted(0, 'blueberry');
    const h = harvest(f, { plotIndex: 0, nowMs: 9_000_000, rng: () => 0.5 });
    expect(h.ok).toBe(true); if (!h.ok) return;
    expect(h.farm.plots[0]!.crop).toMatchObject({ cropSku: 'blueberry', isRegrowCycle: true, plantedAtMs: 9_000_000 });
  });
  it('characterizes the legacy tomato registry override despite deep-regrow data', () => {
    const f = planted(0, 'tomato');
    expect(f.plots[0]!.crop!.regrowRemaining).toBe(0);
    const h = harvest(f, { plotIndex: 0, nowMs: 9_000_000, rng: () => 0.5 });
    expect(h.ok).toBe(true); if (h.ok) expect(h.farm.plots[0]!.soil).toBe('empty');
  });
  it('clamps negative elapsed projection; scaled growth clock is deterministic', () => {
    const f = planted(1_000_000);
    expect(view(f, 999_999).growthPermille).toBe(0);
    expect(growthClockMs(100, 200, 3)).toBe(400);
  });
  it('keeps the crop after long offline intervals and projects from current conditions', () => {
    const f = planted(0);
    const v = view(f, 365 * 86_400_000);
    expect(v.cropSku).toBe('carrot'); expect(v.ready).toBe(true);
  });
  it('separates spring in-season policy from summer slowdown', () => {
    const boundary = DAYS_PER_SEASON * DEFAULT_CALENDAR_DAY_MS;
    const f = planted(boundary - 100_000);
    expect(computeEffectiveCropCycle(f, 0, f.plots[0]!.crop!, boundary - 1, env).seasonMatch).toBe(true);
    expect(computeEffectiveCropCycle(f, 0, f.plots[0]!.crop!, boundary, env).seasonMatch).toBe(false);
  });
});

describe('M3f.0 benchmark (informational, no pass/fail budget)', () => {
  it('measures projection, snapshot, mutation and serialized 184-plot state', () => {
    const one = planted(0); const crop = one.plots[0]!.crop!;
    const farm: Farm = { ...one, plots: one.plots.map((p, i) => i % 8 === 1 ? { ...p, soil: 'tilled' as const, crop: undefined, sprinkler: 'sprinkler_iridium' as const } : { ...p, soil: 'planted' as const, crop: { ...crop } }) };
    const empty = createFarm(11);
    const inventory = [{ worldId: env.worldId, ownerScope: 'shared' as const, itemSku: 'tool_hoe', qty: 1, updatedAt: '' }];
    const checkMutation = applyFarmAction({ worldId: env.worldId, farm: empty, farmVersion: 1, inventoryItems: inventory, walletCoins: 0, nowMs: 600_000, params: { worldId: env.worldId, idempotencyKey: 'benchmark', action: 'till', plotIndex: 0 } });
    expect(checkMutation.ok).toBe(true);
    const iterations = 100;
    const run = (fn: () => unknown) => { for (let i=0;i<10;i++) fn(); const start=performance.now(); for (let i=0;i<iterations;i++) fn(); return (performance.now()-start)/iterations; };
    const result = { plots: farm.plots.length, sprinklers: farm.plots.filter(p => p.sprinkler).length, iterations,
      projectionMs: run(() => projectFarmPlots(farm, 600_000, 1, env)),
      snapshotMs: run(() => buildFarmSnapshot(env.worldId, 1, farm, 0, 600_000)),
      coverageMs: run(() => { for (const plot of farm.plots) isPlotCoveredBySprinkler(farm, plot.plotId); }),
      mutationMs: run(() => applyFarmAction({ worldId: env.worldId, farm: empty, farmVersion: 1, inventoryItems: inventory, walletCoins: 0, nowMs: 600_000, params: { worldId: env.worldId, idempotencyKey: 'benchmark', action: 'till', plotIndex: 0 } })),
      farmBytes: Buffer.byteLength(JSON.stringify(farm)), snapshotBytes: Buffer.byteLength(JSON.stringify(buildFarmSnapshot(env.worldId, 1, farm, 0, 600_000))) };
    console.log('M3F_BENCH', JSON.stringify(result)); expect(result.plots).toBe(184);
  });
});
