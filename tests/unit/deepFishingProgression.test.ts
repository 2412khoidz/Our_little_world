// @vitest-environment node
import { describe, expect, it, vi } from 'vitest';
import { PROGRESSION_FISH, RODS, STARTER_LOADOUT, type FishingMode } from '../../src/shared/fishing/progression/catalog';
import {
  MAX_FISHING_TICKS, effectiveSafeWidth, generateFishingEncounter, type FishingCastContext, type FishingEncounter,
} from '../../src/shared/fishing/progression/encounter';
import { createFishingState, fishingOutcome, isFishingTerminal, NEUTRAL_CONTROLS, stepFishing, type FishingControls, type FishingState } from '../../src/shared/fishing/progression/engine';
import { fishingInputChange, replayFishing, type FishingInputChange } from '../../src/shared/fishing/progression/replay';
import { anglerPolicy, FISHING_MODES } from './fishingAnglerPolicy';
import { createFishingScenarioForDev } from '../../prototypes/fishing/scenario';
import { getFishingModeWeights } from '../../src/shared/fishing/progression/profiles';

const environment = { weather: 'clear', light: 'dusk', season: 'summer' } as const;
const base: FishingCastContext & { mode: FishingMode; depth: number } = {
  sessionId: 'session-a', worldId: 'world', anglerId: 'angler-a', seed: 23, mode: 'relaxed', location: 'meadow_pond',
  depth: .25, equipment: STARTER_LOADOUT, environment,
};

export function fixture(mode: FishingMode, seed = 23, sku?: string, durability?: number) {
  const deep = mode === 'underwater';
  const location = deep ? 'gull_bay' : mode === 'tension' ? 'east_stream' : 'meadow_pond';
  const equipment = deep ? { ...STARTER_LOADOUT, rod: 'rod_deep' as const, hook: 'hook_deep' as const, durability: 148 } : STARTER_LOADOUT;
  return createFishingScenarioForDev({ ...base, mode, location, seed, equipment: { ...equipment, durability: durability ?? equipment.durability } },
    sku ?? (deep ? 'fish_puffer' : 'fish_minnow'));
}

export function play(encounter: FishingEncounter, policy: (state: FishingState) => FishingControls) {
  let state = createFishingState();
  const changes: FishingInputChange[] = [];
  while (!isFishingTerminal(state)) {
    const next = policy(state);
    const change = fishingInputChange(state.tick + 1, state.controls, next);
    if (change) changes.push(change);
    state = stepFishing(state, encounter, next);
  }
  return { state, replay: { version: encounter.version, sessionId: encounter.sessionId, changes, endTick: state.tick } };
}

describe('M3g isolated fishing simulation', () => {
  it('preserves canonical identity, profiles every species, and narrows green zones for stronger catches', () => {
    expect(new Set(PROGRESSION_FISH.map((fish) => fish.behavior)).size).toBe(8);
    expect(PROGRESSION_FISH.find((fish) => fish.sku === 'fish_minnow')?.labelVi).toBe('Cá bống nhỏ');
    for (let strength = 0; strength <= 1; strength += .05) {
      for (const rod of Object.values(RODS)) {
        const widths = (['common', 'uncommon', 'rare', 'epic', 'legendary'] as const)
          .map((rarity) => effectiveSafeWidth(rarity, strength, rod.power));
        expect(widths).toEqual([...widths].sort((a, b) => b - a));
        expect(widths[0]).toBeLessThan(.82);
      }
    }
    expect(effectiveSafeWidth('legendary', 1, .94)).toBeGreaterThan(effectiveSafeWidth('legendary', 1, .22));
    expect(effectiveSafeWidth('rare', .7, .5)).toBeLessThan(effectiveSafeWidth('rare', .3, .5));
  });

  it.each(FISHING_MODES)('lands %s and reproduces its terminal state from changes alone', (mode) => {
    const encounter = fixture(mode);
    const { state, replay } = play(encounter, anglerPolicy('expert', encounter));
    expect(state).toMatchObject({ phase: 'landed' });
    const result = replayFishing(encounter, JSON.parse(JSON.stringify(replay)), state.tick);
    expect(result?.state).toEqual(state);
    expect(result?.outcome).toMatchObject({ quantity: 1, fishSku: encounter.fish.sku, rodInstanceId: encounter.equipment.rodInstanceId });
    expect(stepFishing(state, encounter, NEUTRAL_CONTROLS)).toBe(state);
  });

  it('bounds replay changes, time, version and session identity before returning an outcome', () => {
    const encounter = fixture('relaxed');
    const { state, replay } = play(encounter, anglerPolicy('expert', encounter));
    const start = replay.changes[0]!;
    expect(replayFishing(encounter, replay, state.tick - 1)).toBeNull();
    expect(replayFishing(encounter, { ...replay, endTick: state.tick + 1 }, MAX_FISHING_TICKS)).toBeNull();
    expect(replayFishing(encounter, { ...replay, endTick: 1, changes: [start] }, MAX_FISHING_TICKS)).toBeNull();
    expect(replayFishing(encounter, { ...replay, version: 0 }, state.tick)).toBeNull();
    expect(replayFishing(encounter, { ...replay, sessionId: 'session-b' }, state.tick)).toBeNull();
    expect(replayFishing(encounter, { ...replay, changes: [start, start] }, state.tick)).toBeNull();
    expect(replayFishing(encounter, { ...replay, changes: [[1, 1, 256, 23]] }, state.tick)).toBeNull();
    expect(replayFishing(encounter, { ...replay, changes: [[1, 0, 128, 23]] }, state.tick)).toBeNull();
  });

  it('returns zero fish on an early hook and charges bait only after a committed cast', () => {
    const encounter = createFishingScenarioForDev({ ...base, equipment: { ...STARTER_LOADOUT, bait: 'bait_shrimp' } }, 'fish_minnow', [], 8);
    expect(fishingOutcome(createFishingState(), encounter)).toBeNull();
    const idle = play(encounter, () => NEUTRAL_CONTROLS).state;
    expect(fishingOutcome(idle, encounter)).toMatchObject({ quantity: 0, baitUnits: 0, wear: 0 });
    const { state } = play(encounter, (prior) => ({ ...NEUTRAL_CONTROLS, action: prior.phase === 'prepare' || prior.phase === 'nibble' }));
    expect(fishingOutcome(state, encounter)).toMatchObject({ quantity: 0, fishSku: null, baitUnits: 1, wear: 0, failure: 'early_hook' });
  });

  it('applies a grace period, then distinguishes slack, line snap and a critically worn rod', () => {
    const encounter = fixture('tension', 19, 'fish_catfish');
    const ready = (prior: FishingState) => prior.phase === 'prepare' || prior.phase === 'bite';
    const slack = play(encounter, (prior) => ({ ...NEUTRAL_CONTROLS, action: ready(prior) })).state;
    expect(fishingOutcome(slack, encounter)).toMatchObject({ quantity: 0, failure: 'slack', lineBroken: false });
    const hold = (prior: FishingState) => ({ ...NEUTRAL_CONTROLS, action: ready(prior) || prior.phase === 'fight' });
    const snap = play(encounter, hold).state;
    expect(fishingOutcome(snap, encounter)).toMatchObject({ quantity: 0, failure: 'line_snap', lineBroken: true });
    expect(snap.wear).toBeGreaterThan(1);
    const weak = fixture('tension', 19, 'fish_catfish', 1.0);
    const broken = play(weak, hold).state;
    expect(fishingOutcome(broken, weak)).toMatchObject({ quantity: 0, failure: 'rod_break', remainingDurability: 0, lineBroken: false });
    let transient = createFishingState();
    while (transient.phase !== 'fight') transient = stepFishing(transient, encounter, hold(transient));
    for (let i = 0; i < 34; i++) transient = stepFishing(transient, encounter, hold(transient));
    expect(transient.phase).toBe('fight');
    expect(transient.wear).toBeLessThan(1);
  });

  it('keeps separate encounters and rod instances independent through interleaved ticks', () => {
    const a = fixture('tension');
    const b = createFishingScenarioForDev({ ...base, sessionId: 'session-b', anglerId: 'angler-b',
      equipment: { ...STARTER_LOADOUT, rodInstanceId: 'other-rod' } }, 'carp_pond');
    const isolatedA = play(a, anglerPolicy('expert', a)).state;
    const isolatedB = play(b, anglerPolicy('expert', b)).state;
    const playerA = anglerPolicy('expert', a);
    const playerB = anglerPolicy('expert', b);
    let stateA = createFishingState();
    let stateB = createFishingState();
    while (!isFishingTerminal(stateA) || !isFishingTerminal(stateB)) {
      stateB = stepFishing(stateB, b, playerB(stateB));
      stateA = stepFishing(stateA, a, playerA(stateA));
    }
    expect(stateA).toEqual(isolatedA);
    expect(stateB).toEqual(isolatedB);
    expect(fishingOutcome(stateB, b)?.rodInstanceId).toBe('other-rod');
  });
});

describe('normal encounter generation', () => {
  const cast = { location: base.location, depth: base.depth };

  it.each(['mode', 'minigame', 'fishSku', 'fish', 'rarity', 'behavior', 'difficulty',
    'seed', 'stages', 'phaseSequence', 'stamina', 'sizeCm', 'equipment', 'sessionId', 'anglerId'])('rejects client-supplied %s', (field) => {
    expect(() => generateFishingEncounter(base, { ...cast, [field]: 'override' })).toThrow('Invalid fishing cast fields');
  });

  it('checks authorized location and range and never derives the seed from the client', () => {
    expect(() => generateFishingEncounter(base, { ...cast, location: 'gull_bay' })).toThrow();
    expect(() => generateFishingEncounter(base, { ...cast, depth: .95 })).toThrow();
    const first = generateFishingEncounter(base, cast);
    expect(first).toEqual(generateFishingEncounter(base, JSON.parse(JSON.stringify(cast))));
    expect(first.seed).toBe(base.seed);
  });

  it('uses recognizably different and non-uniform encounter profiles', () => {
    const carp = PROGRESSION_FISH.find((fish) => fish.sku === 'carp_pond')!;
    const koi = PROGRESSION_FISH.find((fish) => fish.sku === 'koi_pastel')!;
    const carpWeights = Object.fromEntries(getFishingModeWeights(carp, 'meadow_pond', environment).map(({ value, weight }) => [value, weight]));
    const koiWeights = Object.fromEntries(getFishingModeWeights(koi, 'meadow_pond', environment).map(({ value, weight }) => [value, weight]));
    expect(carpWeights.relaxed).toBeGreaterThan(carpWeights.precision!);
    expect(koiWeights.precision).toBeGreaterThan(koiWeights.tracking!);
    expect(koiWeights.relaxed).toBeUndefined();
    const generated = Array.from({ length: 768 }, (_, seed) => generateFishingEncounter({ ...base, seed }, cast));
    const common = generated.filter((entry) => entry.fish.sku === 'carp_pond');
    expect(new Set(common.map((entry) => entry.mode)).size).toBeGreaterThan(1);
    expect(new Set(common.map((entry) => entry.sizeCm)).size).toBeGreaterThan(12);
    expect(new Set(common.map((entry) => entry.fightVariant)).size).toBe(3);
    expect(common.every((entry) => entry.initialStamina >= .84 && entry.initialStamina <= 1)).toBe(true);
    expect(common.every((entry) => entry.stages.length === 1)).toBe(true);
    expect(common.filter((entry) => entry.mode === 'relaxed').length / common.length).toBeGreaterThan(.65);
    expect(generated.every(({ fish }) => fish.rarity === 'common' || fish.rarity === 'uncommon')).toBe(true);
    const equipment = { ...STARTER_LOADOUT, rod: 'rod_sturdy', bait: 'bait_shrimp', durability: 135 } as const;
    expect(Array.from({ length: 768 }, (_, seed) => generateFishingEncounter({ ...base, seed, equipment }, cast))
      .some((entry) => entry.fish.rarity === 'rare' && entry.stages.length === 2)).toBe(true);
  });

  it('awards only after all stages and preserves wear during phase transitions', () => {
    const encounter = createFishingScenarioForDev({ ...base, mode: 'tracking', location: 'east_stream' }, 'fish_catfish', ['tension']);
    const policy = anglerPolicy('expert', encounter);
    let state = createFishingState();
    while (!isFishingTerminal(state) && state.stageIndex === 0) state = stepFishing(state, encounter, policy(state));
    expect(state.stageIndex).toBe(1);
    expect(state.wear).toBeGreaterThan(0);
    expect(fishingOutcome(state, encounter)).toBeNull();
    const firstStageWear = state.wear;
    let failure = state;
    while (!isFishingTerminal(failure)) failure = stepFishing(failure, encounter, NEUTRAL_CONTROLS);
    expect(fishingOutcome(failure, encounter)).toMatchObject({ quantity: 0, failure: 'slack' });
    expect(failure.wear).toBeGreaterThan(firstStageWear);
    while (!isFishingTerminal(state)) state = stepFishing(state, encounter, policy(state));
    expect(fishingOutcome(state, encounter)).toMatchObject({ quantity: 1, fishSku: 'fish_catfish' });
    expect(state.wear).toBeGreaterThan(firstStageWear);
    const replayed = play(encounter, anglerPolicy('expert', encounter));
    expect(replayFishing(encounter, replayed.replay, replayed.state.tick)?.state).toEqual(state);
  });

  it('rejects even valid developer fixture parameters when DEV is off', () => {
    vi.stubEnv('DEV', false);
    try {
      expect(() => createFishingScenarioForDev(base, 'fish_minnow')).toThrow('development-only');
    } finally {
      vi.unstubAllEnvs();
    }
  });
});
