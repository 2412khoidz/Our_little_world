// @vitest-environment node
import { expect, it } from 'vitest';
import { resolveFishingSite } from '../../src/server/fishing/devLanFishingSite';
import { findFishingShopItem } from '../../src/shared/fishing/fishingShop';
import { fishingV10Width } from '../../src/shared/fishing/progression/balanceV10';
import { PROGRESSION_FISH, RODS, STARTER_LOADOUT, type FishingLoadout } from '../../src/shared/fishing/progression/catalog';
import { buildFishingEncounter, getFishingSpeciesWeights, type FishingCastContext, type FishingSimVersion } from '../../src/shared/fishing/progression/encounter';

const NOW = Date.UTC(2026, 10, 29);
const beach = { mapId: 'beach', x: 552, y: 264, atMs: NOW };
const kit = { ...STARTER_LOADOUT, rod: 'rod_sturdy', durability: 134.14, hook: 'hook_deep', bait: 'bait_dough' } as const;
const deep = { ...STARTER_LOADOUT, rod: 'rod_deep', durability: 148, line: 'line_reinforced', hook: 'hook_deep', bait: 'bait_deep' } as const;
const scene = (equipment: FishingLoadout): FishingCastContext => ({
  worldId: 'world', anglerId: 'player', sessionId: 'preview', seed: 23,
  location: 'gull_bay', environment: { weather: 'clear', light: 'day', season: 'summer' }, equipment,
});
const castDepth = (equipment: FishingLoadout, far: boolean) =>
  resolveFishingSite(beach, NOW, 'gull_bay', RODS[equipment.rod].range, [], undefined, far ? 1 : 0).depth;

function odds(equipment: FishingLoadout, far: boolean, version: FishingSimVersion = 11) {
  const weights = getFishingSpeciesWeights(scene(equipment), castDepth(equipment, far), version);
  const total = weights.reduce((sum, item) => sum + item.weight, 0);
  return Object.fromEntries(weights.map(({ value, weight }) => [value.sku, weight / total]));
}

it('increases rare bites and suppresses common bites with the Gull Bay loadout shown in playtest', () => {
  const prior = odds(kit, false, 10);
  const near = odds(kit, false);
  const far = odds(kit, true);
  const starter = odds(STARTER_LOADOUT, false);
  const better = odds(deep, true);
  if (process.env.OLW_M3G_V11_REPORT === '1') console.log(JSON.stringify({ prior, starter, near, far, better }));
  expect(starter.fish_puffer).toBe(0);
  expect(prior.fish_puffer).toBe(0);
  expect(near.fish_puffer).toBeGreaterThan(.18);
  expect(far.fish_puffer).toBeGreaterThan(near.fish_puffer!);
  expect(near.fish_minnow).toBeLessThan(prior.fish_minnow! * .65);
  expect(far.fish_minnow).toBeLessThan(near.fish_minnow!);
  expect(far.fish_swordfish).toBe(0);
  expect(far.fish_golden_koi).toBe(0);

  expect(better.fish_swordfish).toBeGreaterThan(.15);
  expect(better.fish_golden_koi).toBeGreaterThan(0);
  expect(better.fish_minnow).toBeLessThan(far.fish_minnow!);
});

it('keeps artificial lure useful for bass while live bait is more attractive to rare fish', () => {
  const lure = { ...kit, bait: 'bait_lure' } as const;
  const shrimp = { ...kit, bait: 'bait_shrimp' } as const;
  expect(odds(lure, true).fish_puffer).toBeGreaterThan(0);
  expect(odds(shrimp, true).fish_puffer).toBeGreaterThan(odds(lure, true).fish_puffer! * 1.6);
  expect(odds(lure, false).fish_bass).toBeGreaterThan(odds(shrimp, false).fish_bass!);
});

it('gives equally priced specialist rods different advantages and keeps their bonuses out of old simulation versions', () => {
  const coral = { ...deep, rod: 'rod_coral', durability: RODS.rod_coral.maximum } as const;
  const swift = { ...deep, rod: 'rod_swift', durability: RODS.rod_swift.maximum } as const;
  const fish = PROGRESSION_FISH.find(({ sku }) => sku === 'fish_puffer')!;
  const encounter = (equipment: FishingLoadout, version: FishingSimVersion) =>
    buildFishingEncounter(scene(equipment), .5, fish, ['tension'], version);
  for (const [equipment, mode, other] of [[coral, 'tension', 'tracking'], [swift, 'tracking', 'tension']] as const) {
    const current = encounter(equipment, 11);
    const previous = encounter(equipment, 10);
    expect(fishingV10Width(current, mode) - fishingV10Width(previous, mode)).toBeCloseTo(.04);
    expect(fishingV10Width(current, other)).toBe(fishingV10Width(previous, other));
    expect(findFishingShopItem(equipment.rod)?.buyPrice).toBe(findFishingShopItem('rod_deep')?.buyPrice);
    expect(RODS[equipment.rod].rank).toBe(RODS.rod_deep.rank);
  }
  expect(fishingV10Width(encounter(coral, 11), 'tension')).toBeGreaterThan(fishingV10Width(encounter(deep, 11), 'tension'));
  expect(fishingV10Width(encounter(swift, 11), 'tracking')).toBeGreaterThan(fishingV10Width(encounter(coral, 11), 'tracking'));
  expect(RODS.rod_coral.range).toBeLessThan(RODS.rod_deep.range);
  expect(RODS.rod_swift.maximum).toBeLessThan(RODS.rod_deep.maximum);
});
