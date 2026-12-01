// @vitest-environment node
import { expect, it } from 'vitest';
import { BAITS, HOOKS, LINES, PROGRESSION_FISH, RODS, STARTER_LOADOUT, type FishingLoadout } from '../../src/shared/fishing/progression/catalog';
import { FISHING_ROD_ECONOMY, FISHING_V20, FISHING_V21, INITIAL_FISHING_CAREER, fishingCatchXp, fishingLevel, fishingRepairCost, fishingTackleRequirements } from '../../src/shared/fishing/progression/career';
import { fishingRodStats } from '../../src/shared/fishing/progression/balanceV19';
import { buildFishingEncounter, generateFishingEncounter, getFishingSpeciesWeights, type FishingCastContext } from '../../src/shared/fishing/progression/encounter';
import { createFishingState, fishingOutcome, NEUTRAL_CONTROLS, stepFishing, type FishingControls, type FishingState } from '../../src/shared/fishing/progression/engine';
import { startV19Tension, stepV19Tension, v19TensionParameters } from '../../src/shared/fishing/progression/tensionV19';
import { startSidePressure, stepSidePressure } from '../../src/shared/fishing/progression/sidePressure';
import { fishingInputChange, replayFishing, type FishingInputChange } from '../../src/shared/fishing/progression/replay';

const context: FishingCastContext = { sessionId: 'fixture', worldId: 'w', anglerId: 'a', seed: 23, location: 'gull_bay',
  environment: { weather: 'clear', light: 'day', season: 'summer' }, equipment: STARTER_LOADOUT };
const carp = PROGRESSION_FISH.find(({ sku }) => sku === 'carp_pond')!;
const koi = PROGRESSION_FISH.find(({ sku }) => sku === 'fish_golden_koi')!;

it('applies the V20 economy, gear thresholds and the exact 168-coin deep rod repair example', () => {
  expect(fishingLevel(1099)).toBe(11);
  expect(fishingLevel(1100)).toBe(12);
  expect(fishingLevel(3400)).toBe(18);
  expect(fishingLevel(5000)).toBe(20);
  expect(FISHING_ROD_ECONOMY.rod_basic.price).toBe(0);
  expect(FISHING_ROD_ECONOMY.rod_deep.price).toBe(6000);
  expect(fishingRepairCost('rod_deep', 148 * .65, 148)).toBe(168);
  expect(fishingRepairCost('rod_basic', 0, 80)).toBe(0);
  expect(fishingRodStats('rod_deep', FISHING_V20).reelSpeed).toBe(1.06);
  expect(fishingRodStats('rod_deep', 11).reelSpeed).toBe(1.17);
  expect(fishingCatchXp(carp, 'relaxed', 1, true)).toBe(12);
  expect(fishingCatchXp(koi, 'tracking', 2, false)).toBe(70);
  const career = { ...INITIAL_FISHING_CAREER, xp: 5000, modeCatches: { tension: 15, tracking: 14 }, locationCatches: { gull_bay: 10 } };
  const journal = Object.fromEntries(PROGRESSION_FISH.slice(0, 9).map((f) => [f.sku, { count: 3 }]));
  for (const rod of ['rod_coral', 'rod_deep', 'rod_crafted'] as const)
    expect(fishingTackleRequirements(career, journal, rod).every(({ met }) => met)).toBe(true);
  expect(fishingTackleRequirements(career, journal, 'rod_swift').filter(({ met }) => !met)).toHaveLength(1);
});

it('caps the total Epic and Legendary share over valid tackle and keeps every starting mode in world generation', () => {
  let cases = 0;
  for (const rod of Object.keys(RODS) as FishingLoadout['rod'][]) {
    for (const line of Object.keys(LINES) as FishingLoadout['line'][]) {
      if (RODS[rod].power < LINES[line].minimumPower) continue;
      for (const hook of Object.keys(HOOKS) as FishingLoadout['hook'][]) {
        for (const bait of Object.keys(BAITS) as FishingLoadout['bait'][]) {
          for (const depth of [.125, RODS[rod].range / 2, RODS[rod].range]) {
            const pool = getFishingSpeciesWeights({ ...context, equipment: { ...STARTER_LOADOUT, rod, line, hook, bait, durability: RODS[rod].maximum } }, depth);
            const total = pool.reduce((sum, { weight }) => sum + weight, 0);
            expect(pool.filter(({ value }) => value.rarity === 'epic').reduce((sum, { weight }) => sum + weight, 0) / total).toBeLessThanOrEqual(.1200000001);
            expect(pool.filter(({ value }) => value.rarity === 'legendary').reduce((sum, { weight }) => sum + weight, 0) / total).toBeLessThanOrEqual(.0150000001);
            cases++;
          }
        }
      }
    }
  }
  expect(cases).toBeGreaterThan(2000);
  const modes = new Set();
  for (let seed = 0; seed < 256; seed++) {
    const location = 'meadow_pond';
    const encounter = generateFishingEncounter({ ...context, seed, location }, { location, depth: .4 }, FISHING_V20);
    modes.add(encounter.mode);
    expect(['common','uncommon']).toContain(encounter.fish.rarity);
    expect(encounter.stages).not.toContain('precision');
    expect(encounter.waitTicks).toBeGreaterThanOrEqual(120);
  }
  expect([...modes].sort()).toEqual(['relaxed','tension','tracking','underwater']);
});

it('replays a Ghìm hướng win and records the same state and rewards from authoritative steering inputs', () => {
  const encounter = buildFishingEncounter({ ...context, location: 'meadow_pond' }, .3, carp, ['tracking'], FISHING_V20);
  const changes: FishingInputChange[] = [];
  let state = createFishingState();
  while (state.tick < 3600 && state.phase !== 'landed' && state.phase !== 'escaped' && state.phase !== 'equipment_failure') {
    const control: FishingControls = state.activity?.mode === 'side'
      ? { ...NEUTRAL_CONTROLS, x: state.activity.state.dir < 0 ? 255 : 0 }
      : { ...NEUTRAL_CONTROLS, action: state.phase === 'prepare' || state.phase === 'bite' };
    const change = fishingInputChange(state.tick + 1, state.controls, control);
    if (change) changes.push(change);
    state = stepFishing(state, encounter, control);
  }
  expect(state.phase).toBe('landed');
  const body = { version: FISHING_V20, sessionId: encounter.sessionId, endTick: state.tick, changes };
  expect(replayFishing(encounter, body, state.tick)).toEqual({ state, outcome: fishingOutcome(state, encounter) });
  expect(fishingOutcome(state, encounter)?.catchPoints).toBeGreaterThan(14);
  expect(replayFishing(encounter, body, state.tick - 1)).toBeNull();
  expect(replayFishing(encounter, { ...body, version: 11 }, state.tick)).toBeNull();
});


it('V21 gives the farm and east stream different pools and reserves Relaxed for common fish', () => {
  const equipment = { ...STARTER_LOADOUT, bait: 'bait_dough' as const };
  const counts = (location: 'meadow_pond' | 'east_stream') => {
    let relaxed = 0;
    let streamTrout = 0;
    let farmCarp = 0;
    for (let seed = 0; seed < 512; seed++) {
      const encounter = generateFishingEncounter({ ...context, seed, location, equipment }, { location, depth: .4 });
      if (encounter.stages.includes('relaxed')) expect(encounter.fish.rarity).toBe('common');
      relaxed += Number(encounter.mode === 'relaxed');
      streamTrout += Number(encounter.fish.sku === 'donor_trout_stream');
      farmCarp += Number(encounter.fish.sku === 'carp_pond');
    }
    return { relaxed, streamTrout, farmCarp };
  };
  const pond = counts('meadow_pond');
  const stream = counts('east_stream');
  expect(pond.farmCarp).toBeGreaterThan(100);
  expect(stream.farmCarp).toBe(0);
  expect(pond.streamTrout).toBe(0);
  expect(stream.streamTrout).toBeGreaterThan(15);
  expect(pond.relaxed).toBeGreaterThan(stream.relaxed * 4);
});

it('V21 retrieves relaxed fish sooner with a fast rod and exhausted fish stop turning or surging', () => {
  const atPond = { ...context, location: 'meadow_pond' as const };
  const fightTicks = (equipment: FishingLoadout) => {
    const encounter = buildFishingEncounter({ ...atPond, equipment }, .2, carp, ['relaxed'], FISHING_V21);
    let state: FishingState = { ...createFishingState(), phase: 'fight', activity: { mode: 'relaxed', progress: 0 } };
    while (state.phase === 'fight' && state.tick < 750) state = stepFishing(state, encounter, NEUTRAL_CONTROLS);
    expect(state.phase).toBe('landed');
    expect(fishingOutcome(state, encounter)?.catchPoints).toBeUndefined();
    return state.tick;
  };
  expect(fightTicks({ ...STARTER_LOADOUT, rod: 'rod_deep' })).toBeLessThan(fightTicks(STARTER_LOADOUT));
  const encounter = buildFishingEncounter(atPond, .2, carp, ['tracking'], FISHING_V21);
  const exhausted = { ...startSidePressure(encounter), stamina: 0, until: 1 };
  const next = stepSidePressure(exhausted, encounter, NEUTRAL_CONTROLS);
  expect(next).toMatchObject({ dir: exhausted.dir, cycle: exhausted.cycle, warning: false, stamina: 0 });

  const tensionEncounter = buildFishingEncounter(atPond, .2, carp, ['tension'], FISHING_V21);
  const parameters = v19TensionParameters(tensionEncounter);
  const surge = { ...startV19Tension(encounter.seed, parameters), fatigue: 1, surge: 'active' as const, timer: 1 };
  expect(stepV19Tension(surge, parameters, true)).toMatchObject({ surge: 'calm', surgeAge: 0, fatigue: 1 });
  expect(stepV19Tension(surge, { ...parameters, stopAtExhaustion: false }, true).surge).toBe('active');
});
