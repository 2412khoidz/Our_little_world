// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { createFarm, till, plant } from '../../src/shared/farming/crops';
import { computeEffectiveCropCycle, isPlotCoveredBySprinkler } from '../../src/shared/farming/deepCropSimulation';
import { projectFarmPlots, growthClockMs, migrateFarmGrowth } from '../../src/shared/farming/farmGrowthClock';
import { buildFarmSnapshot, applyFarmAction } from '../../src/shared/farming/serverApply';
import { DEFAULT_CALENDAR_DAY_MS, DAYS_PER_SEASON } from '../../src/shared/world/worldCalendar';
import type { FarmApplyParams } from '../../src/shared/farming/farmSnapshotTypes';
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

function apply(farm: Farm, nowMs: number, action: FarmApplyParams['action'], params: Partial<FarmApplyParams> = {}): Farm {
  const inventoryItems = ['tool_watering_can', 'fert_speed', 'sprinkler_basic'].map(itemSku => ({
    itemSku, worldId: env.worldId, ownerScope: 'shared' as const, qty: 1, updatedAt: '',
  }));
  const result = applyFarmAction({
    worldId: env.worldId, farm, farmVersion: 1, walletCoins: 0, inventoryItems, nowMs,
    params: { worldId: env.worldId, action, plotIndex: 0, idempotencyKey: action, ...params },
  });
  if (!result.ok) throw new Error(result.code);
  return result.farm;
}

describe('M3f.0b accumulated growth', () => {
  it.each([
    ['season', DAYS_PER_SEASON * DEFAULT_CALENDAR_DAY_MS],
    ['weather', 3 * DEFAULT_CALENDAR_DAY_MS],
  ])('keeps an already mature crop harvestable through a %s boundary', (_kind, boundary) => {
    const probe = planted(boundary - 1_000_000);
    const beforeDuration = duration(probe, boundary - 1);
    const afterDuration = duration(probe, boundary);
    expect(afterDuration).toBeGreaterThan(beforeDuration);
    const mature = planted(boundary - beforeDuration - 1);
    expect(buildFarmSnapshot(env.worldId, 1, mature, 0, boundary - 1).plots[0]!.ready).toBe(true);
    expect(buildFarmSnapshot(env.worldId, 1, mature, 0, boundary).plots[0]!.ready).toBe(true);
    expect(apply(mature, boundary, 'harvest').plots[0]!.soil).toBe('empty');

    // The first half grows under the previous conditions and the second under the new ones.
    const partial = planted(boundary - beforeDuration / 2);
    expect(view(partial, boundary).growthPermille).toBe(500);
    const eta = view(partial, boundary - 1).harvestReadyAtMs!;
    expect(eta).toBe(boundary + afterDuration / 2);
    expect(view(partial, eta - 1).ready).toBe(false);
    expect(view(partial, eta).ready).toBe(true);
  });

  it('changes sprinkler speed only after placement and removal', () => {
    const farm = planted(0);
    const watered = apply(farm, 180_000, 'place_sprinkler', { plotIndex: 1, sprinklerSku: 'sprinkler_basic' });
    expect(view(watered, 180_000).growthPermille).toBe(200);
    const removed = apply(watered, 315_000, 'remove_sprinkler', { plotIndex: 1 });
    expect(view(removed, 315_000).growthPermille).toBe(400);
    expect(view(removed, 495_000).growthPermille).toBe(600);
  });

  it.each([
    ['water', {}, 135_000],
    ['fertilize', { fertilizerSku: 'fert_speed' }, 138_462],
  ] as const)('applies late %s to the remaining growth', (action, params, elapsed) => {
    const farm = planted(0);
    const changed = apply(farm, 180_000, action, params);
    expect(view(changed, 180_000).growthPermille).toBe(200);
    expect(view(changed, 180_000 + elapsed).growthPermille).toBe(400);
    expect(view(farm, 180_000 + elapsed).growthPermille).toBeLessThan(400);
  });

  it.each(['tomato', 'blueberry'])('starts a fresh canonical %s regrow cycle on harvest', (sku) => {
    const farm = planted(0, sku);
    const harvestAt = view(farm, 0).harvestReadyAtMs!;
    const next = apply(farm, harvestAt, 'harvest');
    expect(next.plots[0]!.crop).toMatchObject({
      cropSku: sku, isRegrowCycle: true, plantedAtMs: harvestAt,
      regrowRemaining: farm.plots[0]!.crop!.regrowRemaining - 1,
      growth: { version: 1, atMs: harvestAt, progress: 0 },
    });
    expect(view(next, harvestAt).ready).toBe(false);
    expect(view(next, view(next, harvestAt).harvestReadyAtMs!).ready).toBe(true);
  });

  it('migrates legacy tomato once and never restores a spent regrowth charge', () => {
    const existing = planted(0, 'tomato');
    const farm = { ...existing, plots: existing.plots.map(p => p.crop ? { ...p, crop: { ...p.crop, regrowRemaining: 0 } } : p) };
    const now = 365 * 86_400_000;
    const migrated = migrateFarmGrowth(farm, env.worldId, now, 1);
    expect(migrated.plots[0]!.crop).toMatchObject({ regrowRemaining: 3, growth: { version: 1, progress: 1 } });
    const reloaded = JSON.parse(JSON.stringify(migrated)) as Farm;
    expect(migrateFarmGrowth(reloaded, env.worldId, now + 1, 1)).toBe(reloaded);
    expect(view(reloaded, now - 10).ready).toBe(true);
    const next = apply(reloaded, now, 'harvest');
    expect(next.plots[0]!.crop!.regrowRemaining).toBe(2);
  });

  it('preserves visible legacy readiness and keeps non-mature crops after long offline time', () => {
    const farm = { ...planted(0), weatherEpochMs: undefined };
    const migrated = migrateFarmGrowth(farm, env.worldId, 900_000, 1);
    expect(view(migrated, 900_000).ready).toBe(true);
    expect(view(planted(1_000_000), 999_999).growthPermille).toBe(0);
    expect(view(planted(1_000_000), 365 * 86_400_000).ready).toBe(true);
    expect(growthClockMs(100, 200, 3)).toBe(400);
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
