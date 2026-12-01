// @vitest-environment node
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { PROGRESSION_FISH, RODS, STARTER_LOADOUT, type FishingLoadout, type FishingLocation, type FishingMode } from '../../src/shared/fishing/progression/catalog';
import { effectiveSafeWidth, type FishingCastContext, type FishingEncounter } from '../../src/shared/fishing/progression/encounter';
import { createFishingState, fishingOutcome, isFishingTerminal, NEUTRAL_CONTROLS, stepFishing, type FishingControls, type FishingState } from '../../src/shared/fishing/progression/engine';
import { TENSION_SAFE_WIDTH_MAX, TENSION_SAFE_WIDTH_MIN } from '../../src/shared/fishing/progression/tension';
import { createFishingScenarioForDev } from '../../prototypes/fishing/scenario';
import { anglerPolicy } from './fishingAnglerPolicy';

const environment = { weather: 'clear', light: 'dusk', season: 'summer' } as const;

function makeEncounter(
  mode: FishingMode,
  sku: string,
  location: FishingLocation,
  equipment: FishingLoadout = STARTER_LOADOUT,
  seed = 23,
): FishingEncounter {
  const fish = PROGRESSION_FISH.find((entry) => entry.sku === sku);
  const rod = RODS[equipment.rod];
  const context: FishingCastContext & { mode: FishingMode; depth: number } = {
    sessionId: `bal-${mode}-${sku}-${seed}`,
    worldId: 'world',
    anglerId: 'angler-a',
    seed,
    mode,
    location,
    depth: Math.min(rod.range, fish?.depth ?? .35),
    equipment,
    environment,
  };
  return createFishingScenarioForDev(context, sku, [], 8);
}

function runPolicy(encounter: FishingEncounter, policy: (state: FishingState) => FishingControls) {
  let state = createFishingState();
  while (!isFishingTerminal(state)) {
    state = stepFishing(state, encounter, policy(state));
  }
  return { state, outcome: fishingOutcome(state, encounter)! };
}

function fixedTapPolicy(state: FishingState): FishingControls {
  if (state.phase === 'prepare' || state.phase === 'bite') return { ...NEUTRAL_CONTROLS, action: true };
  if (state.phase !== 'fight') return NEUTRAL_CONTROLS;
  return { ...NEUTRAL_CONTROLS, action: Math.floor(state.phaseTicks / 15) % 2 === 0 };
}

describe('M3g Phase A.1b — Fish difficulty & equipment balance', () => {
  it('differentiates safe-zone widths across rarities and rod tiers within target bounds', () => {
    const starter = RODS.rod_basic.power;
    const mid = RODS.rod_sturdy.power;
    const high = RODS.rod_coastal.power;
    const endgame = RODS.rod_deep.power;

    const commonStarter = effectiveSafeWidth('common', .18, starter);
    const rareStarter = effectiveSafeWidth('rare', .83, starter);
    const epicStarter = effectiveSafeWidth('epic', .98, starter);
    const legendaryStarter = effectiveSafeWidth('legendary', .95, starter);
    const legendaryEndgame = effectiveSafeWidth('legendary', .95, endgame);

    expect(commonStarter).toBeGreaterThanOrEqual(.46);
    expect(commonStarter).toBeLessThanOrEqual(.54);
    expect(rareStarter).toBeGreaterThanOrEqual(.13);
    expect(rareStarter).toBeLessThanOrEqual(.18);
    expect(epicStarter).toBeGreaterThanOrEqual(.07);
    expect(epicStarter).toBeLessThanOrEqual(.11);
    expect(legendaryStarter).toBeGreaterThanOrEqual(.045);
    expect(legendaryStarter).toBeLessThanOrEqual(.065);
    expect(legendaryEndgame).toBeGreaterThanOrEqual(.18);
    expect(legendaryEndgame).toBeLessThanOrEqual(.22);

    for (const rarity of ['common', 'uncommon', 'rare', 'epic', 'legendary'] as const) {
      expect(effectiveSafeWidth(rarity, .5, starter)).toBeLessThan(effectiveSafeWidth(rarity, .5, mid));
      expect(effectiveSafeWidth(rarity, .5, mid)).toBeLessThan(effectiveSafeWidth(rarity, .5, high));
      expect(effectiveSafeWidth(rarity, .5, high)).toBeLessThan(effectiveSafeWidth(rarity, .5, endgame));
    }
  });

  it('matches Tension rendered safe interval width exactly to clamped encounter.safeWidth', () => {
    for (const [sku, loc, rod] of [
      ['fish_minnow', 'east_stream', 'rod_basic'],
      ['fish_pike', 'east_stream', 'rod_sturdy'],
      ['fish_golden_koi', 'gull_bay', 'rod_deep'],
    ] as const) {
      const encounter = makeEncounter('tension', sku, loc, {
        ...STARTER_LOADOUT,
        rod,
        durability: RODS[rod].maximum,
      }, 23);
      let state = createFishingState();
      while (state.phase !== 'fight' && !isFishingTerminal(state)) {
        state = stepFishing(state, encounter, { ...NEUTRAL_CONTROLS, action: state.phase === 'prepare' || state.phase === 'bite' });
      }
      expect(state.activity?.mode).toBe('tension');
      if (state.activity?.mode === 'tension') {
        const expected = Math.min(TENSION_SAFE_WIDTH_MAX, Math.max(TENSION_SAFE_WIDTH_MIN, encounter.safeWidth / 4 * 1.18));
        expect(state.activity.state.high - state.activity.state.low).toBeCloseTo(expected, 10);
      }
    }
  });

  it('rewards stronger gear and active control in rare Tracking', () => {
    const sturdyGear = { ...STARTER_LOADOUT, rod: 'rod_sturdy', durability: RODS.rod_sturdy.maximum } as const;
    const carpStarter = makeEncounter('tracking', 'carp_pond', 'meadow_pond', STARTER_LOADOUT, 23);
    expect(runPolicy(carpStarter, anglerPolicy('expert', carpStarter)).outcome.quantity).toBe(1);

    let tapWins = 0;
    let starterExpertWins = 0;
    let sturdyExpertWins = 0;
    const samples = 32;
    for (let seed = 1; seed <= samples; seed++) {
      const starter = makeEncounter('tracking', 'fish_pike', 'east_stream', STARTER_LOADOUT, seed);
      const sturdy = makeEncounter('tracking', 'fish_pike', 'east_stream', sturdyGear, seed);
      starterExpertWins += runPolicy(starter, anglerPolicy('expert', starter)).outcome.quantity;
      sturdyExpertWins += runPolicy(sturdy, anglerPolicy('expert', sturdy)).outcome.quantity;
      tapWins += runPolicy(sturdy, fixedTapPolicy).outcome.quantity;
    }
    if (process.env.OLW_M3G_HUMAN_BENCH === '1') {
      console.log({ fish: 'fish_pike', samples, starterExpertWins, sturdyExpertWins, tapWins });
    }
    expect(sturdyExpertWins).toBeGreaterThan(starterExpertWins);
    expect(sturdyExpertWins).toBeGreaterThanOrEqual(samples * .5);
    expect(tapWins).toBeLessThanOrEqual(samples / 4);
  });

  it('defeats fixed-rhythm tapping on strong Tension fish and rewards upgraded equipment', () => {
    const midGear: FishingLoadout = {
      ...STARTER_LOADOUT,
      rod: 'rod_sturdy',
      line: 'line_reinforced',
      hook: 'hook_standard',
      durability: RODS.rod_sturdy.maximum,
    };
    const endgameGear: FishingLoadout = {
      ...STARTER_LOADOUT,
      rod: 'rod_deep',
      line: 'line_heavy',
      hook: 'hook_large',
      durability: RODS.rod_deep.maximum,
    };

    let tapWins = 0;
    let starterExpertWins = 0;
    let endgameExpertWins = 0;
    let starterWear = 0;
    let endgameWear = 0;
    for (let seed = 1; seed <= 8; seed++) {
      const starterKoi = makeEncounter('tension', 'fish_golden_koi', 'gull_bay', STARTER_LOADOUT, seed);
      const endgameKoi = makeEncounter('tension', 'fish_golden_koi', 'gull_bay', endgameGear, seed);
      if (runPolicy(endgameKoi, fixedTapPolicy).outcome.quantity === 1) tapWins++;
      const sRes = runPolicy(starterKoi, anglerPolicy('expert', starterKoi));
      const eRes = runPolicy(endgameKoi, anglerPolicy('expert', endgameKoi));
      starterExpertWins += sRes.outcome.quantity;
      endgameExpertWins += eRes.outcome.quantity;
      starterWear += sRes.outcome.wear;
      endgameWear += eRes.outcome.wear;
    }

    expect(tapWins).toBe(0);
    expect(endgameExpertWins).toBeGreaterThan(starterExpertWins);
    expect(endgameWear).toBeLessThan(starterWear);

    // Mid-tier gear catches rare pike reliably under skilled play.
    const pikeMid = makeEncounter('tension', 'fish_pike', 'east_stream', midGear, 23);
    expect(runPolicy(pikeMid, anglerPolicy('expert', pikeMid)).outcome.quantity).toBe(1);
    expect(makeEncounter('tension', 'fish_catfish', 'east_stream').version).toBe(8);
  });

  it('keeps the Tension-only panel hidden via explicit scoped CSS rule and synchronous reset', () => {
    const css = readFileSync(resolve('prototypes/fishing/style.css'), 'utf8');
    const main = readFileSync(resolve('prototypes/fishing/main.ts'), 'utf8');
    expect(css).toContain('.tension-panel[hidden] { display: none !important; }');
    expect(main).toContain('tensionPanel.hidden = true;');
    expect(main).toContain("meter.style.removeProperty('--safe-low');");
    expect(main).toContain("meter.style.removeProperty('--safe-high');");
  });
});
