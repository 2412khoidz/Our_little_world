// @vitest-environment node
import { expect, it } from 'vitest';
import { BAITS, FISHING_LOCATIONS, HOOKS, LINES, RODS, STARTER_LOADOUT, type FishingLoadout, type FishingLocation, type FishingMode } from '../../src/shared/fishing/progression/catalog';
import { FISHING_HZ, generateFishingEncounter } from '../../src/shared/fishing/progression/encounter';
import { createFishingState, fishingOutcome, isFishingTerminal, stepFishing } from '../../src/shared/fishing/progression/engine';
import { compareStrategies } from '../../src/shared/economy/sim/run';
import { anglerPolicy, type Skill } from './fishingAnglerPolicy';
import { createFishingScenarioForDev } from '../../prototypes/fishing/scenario';

const samples = 512;
const cases: readonly { mode: FishingMode; location: FishingLocation; depth: number; loadout: FishingLoadout }[] = [
  { mode: 'relaxed', location: 'meadow_pond', depth: .18, loadout: STARTER_LOADOUT },
  { mode: 'precision', location: 'meadow_pond', depth: .29, loadout: { ...STARTER_LOADOUT, rod: 'rod_precision', bait: 'bait_dough', durability: 77 } },
  { mode: 'tracking', location: 'east_stream', depth: .36, loadout: { ...STARTER_LOADOUT, rod: 'rod_bamboo', bait: 'bait_insect', durability: 104 } },
  { mode: 'tension', location: 'east_stream', depth: .38, loadout: STARTER_LOADOUT },
  { mode: 'tension', location: 'gull_bay', depth: .72, loadout: { ...STARTER_LOADOUT, rod: 'rod_deep', line: 'line_heavy', hook: 'hook_large', bait: 'bait_deep', durability: 148 } },
  { mode: 'underwater', location: 'gull_bay', depth: .72, loadout: { ...STARTER_LOADOUT, rod: 'rod_deep', line: 'line_flexible', hook: 'hook_deep', bait: 'bait_shrimp', durability: 148 } },
];
const skills: readonly Skill[] = ['beginner', 'casual', 'experienced', 'expert'];
const XP = { common: 8, uncommon: 12, rare: 20, epic: 32, legendary: 60 };

function benchmark(skill: Skill, setup: typeof cases[number]) {
  let wins = 0, rare = 0, rareSeen = 0, legendary = 0, legendarySeen = 0;
  let gross = 0, maintenance = 0, bait = 0, xp = 0, ticks = 0;
  const rod = RODS[setup.loadout.rod];
  const known = new Set<string>();
  for (let index = 0, accepted = 0; accepted < samples && index < samples * 30; index++) {
    const encounter = generateFishingEncounter({
      sessionId: 'bench-' + index, anglerId: 'angler', worldId: 'benchmark', seed: Math.imul(index + 1, 0x9e3779b9) >>> 0,
      location: setup.location, equipment: setup.loadout,
      environment: { weather: index % 3 ? 'clear' : 'rain', light: index % 2 ? 'day' : 'dusk', season: 'summer' },
    }, { location: setup.location, depth: setup.depth });
    if (encounter.mode !== setup.mode) continue;
    accepted++;
    const policy = anglerPolicy(skill, encounter);
    let state = createFishingState();
    while (!isFishingTerminal(state)) state = stepFishing(state, encounter, policy(state));
    const result = fishingOutcome(state, encounter);
    if (!result) throw new Error('Terminal benchmark state missing outcome');
    const rarity = encounter.fish.rarity;
    const rareFish = rarity === 'rare' || rarity === 'epic' || rarity === 'legendary';
    if (rareFish) rareSeen++;
    if (rarity === 'legendary') legendarySeen++;
    if (result.quantity) {
      wins++;
      if (rareFish) rare++;
      if (rarity === 'legendary') legendary++;
      gross += encounter.fish.sellPrice;
      xp += XP[rarity] + (known.has(encounter.fish.sku) ? 0 : 18);
      known.add(encounter.fish.sku);
    }
    const referenceRepair = rod.price ? rod.price * .60 : 28;
    maintenance += result.wear / rod.maximum * referenceRepair
      + (result.lineBroken ? LINES[setup.loadout.line].price : 0)
      + (result.hookBroken ? HOOKS[setup.loadout.hook].price : 0);
    bait += result.baitUnits * BAITS[setup.loadout.bait].price;
    ticks += state.tick;
  }
  const activeSeconds = ticks / FISHING_HZ;
  const minutes = (activeSeconds + samples * 8) / 60;
  const net = gross - maintenance - bait;
  return { skill, mode: setup.mode, location: FISHING_LOCATIONS[setup.location].biome,
    wins, rare, rareSeen, legendary, legendarySeen,
    coinsPerMin: +(net / minutes).toFixed(1),
    uninterrupted: +(net / (activeSeconds / 60)).toFixed(1),
    upkeepPerAttempt: +(maintenance / samples).toFixed(2), baitPerAttempt: +(bait / samples).toFixed(2),
    xpPerMin: +(xp / minutes).toFixed(1),
    rodPaybackMin: net > 0 && rod.price > 0 ? +(rod.price / (net / minutes)).toFixed(1) : null };
}

it.skipIf(process.env.OLW_M3G_BALANCE !== '1')('samples M3g skills, equipment, economy and progression for handover', () => {
  const rows = skills.flatMap((skill) => cases.map((setup) => benchmark(skill, setup)));
  console.table(rows);
  const reference = compareStrategies({ profileId: 'v021', personaId: 'optimizer', seed: 23, days: 30 });
  console.log('Farming simulator v021 on seed 23', reference);
  const select = (skill: Skill, mode: FishingMode, location: string) => rows.find((row) => row.skill === skill && row.mode === mode && row.location === location)!;
  expect(select('beginner', 'relaxed', 'pond').wins).toBeGreaterThan(samples / 2);
  expect(select('experienced', 'tension', 'coast').wins).toBeLessThan(samples);
  expect(select('expert', 'tension', 'coast').legendary).toBeGreaterThan(0);
});

it.skipIf(process.env.OLW_M3G_BALANCE !== '1')('compares skill and rod power on repeatable legendary fights', () => {
  const setup = cases.find((entry) => entry.mode === 'tension' && entry.location === 'gull_bay')!;
  const rods = [
    { ...STARTER_LOADOUT, rod: 'rod_coastal', durability: 114 },
    { ...setup.loadout },
  ] as const;
  const rows = skills.flatMap((skill) => rods.map((loadout) => {
    let legendary = 0, regular = 0, wear = 0, fightTicks = 0;
    for (let seed = 1; seed <= 128; seed++) {
      for (const sku of ['fish_bass', 'fish_golden_koi']) {
        const encounter = createFishingScenarioForDev({
          sessionId: 'challenge', anglerId: 'angler', worldId: 'benchmark', seed,
          mode: setup.mode, location: setup.location, depth: setup.depth, equipment: loadout,
          environment: { weather: 'clear', light: 'dusk', season: 'summer' },
        }, sku);
        const policy = anglerPolicy(skill, encounter);
        let state = createFishingState();
        while (!isFishingTerminal(state)) state = stepFishing(state, encounter, policy(state));
        const result = fishingOutcome(state, encounter);
        if (!result) throw new Error('Missing legendary challenge outcome');
        if (sku === 'fish_bass') regular += result.quantity;
        else {
          legendary += result.quantity;
          wear += result.wear;
          fightTicks += state.tick;
        }
      }
    }
    return { skill, rod: loadout.rod, regular, legendary,
      avgWear: +(wear / 128).toFixed(2), avgSeconds: +(fightTicks / (128 * FISHING_HZ)).toFixed(1) };
  }));
  console.table(rows);
  for (const row of rows.filter((entry) => entry.skill === 'beginner' || (entry.skill === 'casual' && entry.rod === 'rod_coastal'))) {
    expect(row.legendary).toBeLessThan(row.regular);
  }
  expect(rows.find((row) => row.skill === 'beginner' && row.rod === 'rod_deep')?.legendary).toBeLessThan(64);
  expect(rows.find((row) => row.skill === 'expert' && row.rod === 'rod_deep')?.legendary).toBeGreaterThan(64);
});
