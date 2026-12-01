// @vitest-environment node
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { PROGRESSION_FISH, RODS, STARTER_LOADOUT, type FishingLoadout, type FishingLocation, type FishingMode } from '../../src/shared/fishing/progression/catalog';
import { effectiveSafeWidth, type FishingCastContext, type FishingEncounter } from '../../src/shared/fishing/progression/encounter';
import { createFishingState, fishingOutcome, isFishingTerminal, NEUTRAL_CONTROLS, stepFishing, type FishingControls, type FishingState } from '../../src/shared/fishing/progression/engine';
import { createPrecision } from '../../src/shared/fishing/progression/precision';
import { createTension, TENSION_SAFE_WIDTH_MIN } from '../../src/shared/fishing/progression/tension';
import { createTracking } from '../../src/shared/fishing/progression/tracking';
import { createRng } from '../../src/shared/rng';
import { createFishingScenarioForDev } from '../../prototypes/fishing/scenario';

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
    sessionId: `hard-${mode}-${sku}-${seed}`,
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

/**
 * Delayed HUD policy: observes past HUD values (no instantaneous velocity
 * or exact internal load peeking) with reaction latency and imperfect input timing.
 */
function createHumanPolicy(encounter: FishingEncounter, delayTicks: number, jitter: number) {
  const rng = createRng(encounter.seed ^ 0x4a7b2c1d);
  const queue: { tension: number; low: number; high: number; phase: string; fish: number; center: number }[] = [];
  let holding = false;
  const checkEvery = Math.max(4, Math.floor(delayTicks / 2));

  return (state: FishingState): FishingControls => {
    if (state.phase === 'prepare') return { ...NEUTRAL_CONTROLS, action: true };
    if (state.phase === 'bite') return { ...NEUTRAL_CONTROLS, action: state.phaseTicks === delayTicks };
    if (state.phase !== 'fight' || !state.activity) return NEUTRAL_CONTROLS;

    const activity = state.activity;
    if (activity.mode === 'tension') {
      const s = activity.state;
      queue.push({ tension: s.tension, low: s.low, high: s.high, phase: s.fight.phase, fish: .5, center: .5 });
      if (queue.length > delayTicks) queue.shift();
      const seen = queue[0]!;
      if (state.phaseTicks % checkEvery === 1) {
        const noise = (rng.next() * 2 - 1) * jitter;
        const width = seen.high - seen.low;
        if (seen.phase === 'warning' || seen.phase === 'struggle' || seen.phase === 'dive' || seen.phase === 'final') {
          holding = seen.tension < seen.low + width * .30 + noise;
        } else {
          holding = seen.tension < (holding ? seen.high - width * .25 : seen.low + width * .55) + noise;
        }
      }
      return { ...NEUTRAL_CONTROLS, action: holding };
    }
    if (activity.mode === 'tracking') {
      const s = activity.state;
      queue.push({ tension: .5, low: 0, high: 1, phase: s.fight.phase, fish: s.fish, center: s.center });
      if (queue.length > delayTicks) queue.shift();
      const seen = queue[0]!;
      if (state.phaseTicks % checkEvery === 1) {
        const noise = (rng.next() * 2 - 1) * jitter;
        holding = seen.center < seen.fish + noise;
      }
      return { ...NEUTRAL_CONTROLS, action: holding };
    }
    return NEUTRAL_CONTROLS;
  };
}

function runHuman(encounter: FishingEncounter, delayTicks: number, jitter: number) {
  const policy = createHumanPolicy(encounter, delayTicks, jitter);
  let state = createFishingState();
  while (!isFishingTerminal(state)) {
    state = stepFishing(state, encounter, policy(state));
  }
  return { state, outcome: fishingOutcome(state, encounter)! };
}

describe('M3g Phase A.1b.1 — Harder fishing calibration', () => {
  it('hits aggressive Tension & Tracking safe-zone width targets while keeping Precision intact', () => {
    const rods = ['rod_basic', 'rod_sturdy', 'rod_coastal', 'rod_deep'] as const;
    const sample = [
      { sku: 'carp_pond', rarity: 'common', loc: 'meadow_pond', mode: 'tracking' },
      { sku: 'fish_catfish', rarity: 'uncommon', loc: 'east_stream', mode: 'tension' },
      { sku: 'fish_pike', rarity: 'rare', loc: 'east_stream', mode: 'tension' },
      { sku: 'fish_swordfish', rarity: 'epic', loc: 'gull_bay', mode: 'tension' },
      { sku: 'fish_golden_koi', rarity: 'legendary', loc: 'gull_bay', mode: 'tension' },
    ] as const;

    const table: Record<string, string>[] = [];
    for (const row of sample) {
      const fish = PROGRESSION_FISH.find((entry) => entry.sku === row.sku)!;
      const entry: Record<string, string> = { fish: `${row.sku} (${row.rarity})` };
      for (const rodId of rods) {
        const w = effectiveSafeWidth(fish.rarity, fish.strength, RODS[rodId].power);
        entry[rodId] = `${(w * 100).toFixed(1)}%`;
      }
      table.push(entry);
    }
    if (process.env.OLW_M3G_HUMAN_BENCH === '1') console.table(table);

    // Legendary + starter rod drops below old 8% floor (~5%).
    const legBasic = makeEncounter('tension', 'fish_golden_koi', 'gull_bay', STARTER_LOADOUT, 23);
    const legTension = createTension({ ...legBasic, version: 7 }, 0);
    expect(TENSION_SAFE_WIDTH_MIN).toBeLessThanOrEqual(.05);
    expect(legTension.high - legTension.low).toBeLessThanOrEqual(.01625);
    expect(legTension.high - legTension.low).toBeGreaterThanOrEqual(.01124);

    const lotus = makeEncounter('tracking', 'lotus_trout', 'meadow_pond', STARTER_LOADOUT, 23);
    const previousWidth = lotus.safeWidth * .88 + .035 * RODS.rod_basic.control;
    expect(createTracking({ ...lotus, version: 7 }).width).toBeCloseTo(previousWidth / 4, 10);
    expect(createTracking({ ...lotus, version: 7 }).width * 100).toBeCloseTo(3.75, 1);
    expect(createTracking(lotus).width * 100).toBeCloseTo(4.425, 1);

    const sturdyGear = { ...STARTER_LOADOUT, rod: 'rod_sturdy', durability: RODS.rod_sturdy.maximum } as const;
    const lotusSturdy = makeEncounter('tracking', 'lotus_trout', 'meadow_pond', sturdyGear, 23);
    expect(createTracking(lotusSturdy).width).toBeCloseTo((lotusSturdy.safeWidth * .88 + .035 * RODS.rod_sturdy.control) / 4 * 1.18, 10);
    const carp = makeEncounter('tracking', 'carp_pond', 'meadow_pond', STARTER_LOADOUT, 23);
    expect(createTracking(carp).width).toBeCloseTo((carp.safeWidth * .88 + .035 * RODS.rod_basic.control) / 4 * 1.18, 10);

    for (const rod of Object.keys(RODS) as (keyof typeof RODS)[]) {
      const equipment = { ...STARTER_LOADOUT, rod, durability: RODS[rod].maximum };
      for (const row of sample) {
        const current = makeEncounter(row.mode, row.sku, row.loc, equipment, 23);
        const approved = { ...current, version: 7 as const };
        const v7 = createTension(approved, 0);
        const v8 = createTension(current, 0);
        expect(v8.high - v8.low).toBeCloseTo((v7.high - v7.low) * 1.18, 12);
        expect(createTracking(current).width).toBeCloseTo(createTracking(approved).width * 1.18, 12);
      }
    }

    // Precision targetWidth stays preserved and unaffected by aggressive Tension/Tracking shrinking.
    const koiPrecision = makeEncounter('precision', 'koi_pastel', 'meadow_pond', STARTER_LOADOUT, 23);
    const prec = createPrecision(koiPrecision, .8);
    const starter = RODS.rod_basic;
    const previousPrecisionWidth = .145 + .34 * (.30 - .04 * koiPrecision.strength) + .11 * starter.control + .048 * .8;
    expect(prec.bar.targetWidth).toBeCloseTo(previousPrecisionWidth, 10);
    expect(makeEncounter('tension', 'fish_catfish', 'east_stream').version).toBe(8);
  });

  it('challenges human-delay play on rare/legendary starter setups while rewarding upgrades', () => {
    const deepGear: FishingLoadout = {
      ...STARTER_LOADOUT,
      rod: 'rod_deep',
      line: 'line_heavy',
      hook: 'hook_large',
      durability: RODS.rod_deep.maximum,
    };

    let commonWins = 0;
    let legBasicWins = 0;
    let legDeepWins = 0;
    for (let seed = 1; seed <= 12; seed++) {
      const common = makeEncounter('tension', 'fish_minnow', 'east_stream', STARTER_LOADOUT, seed);
      const legBasic = makeEncounter('tension', 'fish_golden_koi', 'gull_bay', STARTER_LOADOUT, seed);
      const legDeep = makeEncounter('tension', 'fish_golden_koi', 'gull_bay', deepGear, seed);
      commonWins += runHuman(common, 14, .04).outcome.quantity;
      legBasicWins += runHuman(legBasic, 11, .025).outcome.quantity;
      legDeepWins += runHuman(legDeep, 11, .025).outcome.quantity;
    }

    if (process.env.OLW_M3G_HUMAN_BENCH === '1') {
      console.log({ samples: 12, commonWins, legBasicWins, legDeepWins });
    }
    expect(commonWins).toBeGreaterThanOrEqual(10);
    expect(legBasicWins).toBeLessThanOrEqual(2);
    expect(legDeepWins).toBeGreaterThanOrEqual(legBasicWins);
  });

  it('exposes DEV-only difficulty telemetry readout in prototypes/fishing', () => {
    const html = readFileSync(resolve('prototypes/fishing/index.html'), 'utf8');
    const main = readFileSync(resolve('prototypes/fishing/main.ts'), 'utf8');
    expect(html).toContain('id="dev-difficulty"');
    expect(main).toContain("element('dev-difficulty')");
    expect(main).toContain('encounter.fish.rarity');
    expect(main).toContain('encounter.strength.toFixed(2)');
  });
});
