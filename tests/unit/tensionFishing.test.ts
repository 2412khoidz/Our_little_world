// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { PROGRESSION_FISH, RODS, STARTER_LOADOUT, type FishingLoadout, type FishingLocation } from '../../src/shared/fishing/progression/catalog';
import { FISHING_SIM_VERSION, type FishingCastContext, type FishingEncounter } from '../../src/shared/fishing/progression/encounter';
import { createFishingState, fishingOutcome, isFishingTerminal, NEUTRAL_CONTROLS, stepFishing, type FishingControls, type FishingState } from '../../src/shared/fishing/progression/engine';
import { fishingInputChange, replayFishing, type FishingInputChange } from '../../src/shared/fishing/progression/replay';
import { TENSION_SAFE_WIDTH_MAX, TENSION_SAFE_WIDTH_MIN, type TensionState } from '../../src/shared/fishing/progression/tension';
import { createFishingScenarioForDev } from '../../prototypes/fishing/scenario';
import { anglerPolicy } from './fishingAnglerPolicy';

const environment = { weather: 'clear', light: 'dusk', season: 'summer' } as const;

function makeTensionEncounter(
  sku: string,
  location: FishingLocation = 'east_stream',
  equipment: FishingLoadout = STARTER_LOADOUT,
  seed = 23,
): FishingEncounter {
  const fish = PROGRESSION_FISH.find((entry) => entry.sku === sku);
  const rod = RODS[equipment.rod];
  const context: FishingCastContext & { mode: 'tension'; depth: number } = {
    sessionId: `tension-${sku}-${seed}`,
    worldId: 'world',
    anglerId: 'angler-a',
    seed,
    mode: 'tension',
    location,
    depth: Math.min(rod.range, fish?.depth ?? .35),
    equipment,
    environment,
  };
  return createFishingScenarioForDev(context, sku, [], 9);
}

function advanceToFight(encounter: FishingEncounter): FishingState {
  let state = createFishingState();
  while (state.phase !== 'fight' && !isFishingTerminal(state)) {
    const action = state.phase === 'prepare' || state.phase === 'bite';
    state = stepFishing(state, encounter, { ...NEUTRAL_CONTROLS, action });
  }
  if (state.phase !== 'fight' || state.activity?.mode !== 'tension') {
    throw new Error(`Expected tension fight, got ${state.phase}`);
  }
  return state;
}

function tensionOf(state: FishingState): TensionState {
  if (state.activity?.mode !== 'tension') throw new Error('Expected tension activity');
  return state.activity.state;
}

function runEncounter(encounter: FishingEncounter, policy: (state: FishingState) => FishingControls) {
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

describe('M3g Phase A.1a — Tension mechanics', () => {
  it('increases tension and reels while holding in safe zone, and decreases tension on release', () => {
    const encounter = makeTensionEncounter('fish_bass', 'east_stream');
    let state = advanceToFight(encounter);
    const start = tensionOf(state);

    for (let i = 0; i < 15; i++) {
      state = stepFishing(state, encounter, { ...NEUTRAL_CONTROLS, action: true });
    }
    const afterHold = tensionOf(state);
    expect(afterHold.tension).toBeGreaterThan(start.tension);
    expect(afterHold.progress).toBeGreaterThan(start.progress);
    expect(afterHold.stamina).toBeLessThan(start.stamina);

    for (let i = 0; i < 15; i++) {
      state = stepFishing(state, encounter, { ...NEUTRAL_CONTROLS, action: false });
    }
    const afterRelease = tensionOf(state);
    expect(afterRelease.tension).toBeLessThan(afterHold.tension);
  });

  it('drops into slack and escapes with no input while keeping the safe interval constant', () => {
    const encounter = makeTensionEncounter('fish_catfish', 'east_stream');
    let state = advanceToFight(encounter);
    const initial = tensionOf(state);
    const initialLow = initial.low;
    const initialHigh = initial.high;
    let sawSlackZone = false;

    while (!isFishingTerminal(state)) {
      state = stepFishing(state, encounter, NEUTRAL_CONTROLS);
      if (state.activity?.mode === 'tension') {
        const current = state.activity.state;
        expect(current.low).toBe(initialLow);
        expect(current.high).toBe(initialHigh);
        if (current.zone === 'slack') sawSlackZone = true;
      }
    }

    expect(sawSlackZone).toBe(true);
    expect(fishingOutcome(state, encounter)).toMatchObject({
      quantity: 0,
      fishSku: null,
      failure: 'slack',
      lineBroken: false,
      hookBroken: false,
    });
  });

  it('keeps the safe interval strictly bounded and invariant against rapid hold/release toggling', () => {
    const encounter = makeTensionEncounter('fish_golden_koi', 'gull_bay', {
      ...STARTER_LOADOUT,
      rod: 'rod_deep',
      line: 'line_heavy',
      hook: 'hook_large',
      durability: RODS.rod_deep.maximum,
    }, 41);
    let state = advanceToFight(encounter);
    const { low: baseLow, high: baseHigh } = tensionOf(state);
    const baseWidth = baseHigh - baseLow;
    expect(baseWidth).toBeGreaterThanOrEqual(TENSION_SAFE_WIDTH_MIN);
    expect(baseWidth).toBeLessThanOrEqual(TENSION_SAFE_WIDTH_MAX);

    for (let i = 0; i < 360 && !isFishingTerminal(state); i++) {
      // Rapidly alternate hold/release to confirm input cannot expand the safe interval.
      const action = (i % 6) < 3;
      state = stepFishing(state, encounter, { ...NEUTRAL_CONTROLS, action });
      if (state.activity?.mode === 'tension') {
        const current = state.activity.state;
        expect(current.low).toBe(baseLow);
        expect(current.high).toBe(baseHigh);
        expect(current.high - current.low).toBeCloseTo(baseWidth, 10);
      }
    }
  });

  it('lands fish with controlled reeling and reduces fish stamina over the fight', () => {
    const encounter = makeTensionEncounter('fish_catfish', 'east_stream', STARTER_LOADOUT, 23);
    const { state } = runEncounter(encounter, anglerPolicy('expert', encounter));
    expect(state.phase).toBe('landed');
    expect(fishingOutcome(state, encounter)).toMatchObject({
      quantity: 1,
      fishSku: 'fish_catfish',
      failure: null,
      lineBroken: false,
      hookBroken: false,
    });
    expect(tensionOf(state).progress).toBe(1);
    expect(tensionOf(state).stamina).toBeLessThan(encounter.initialStamina);
  });

  it('triggers line_snap on sustained overload and rod_break when durability reaches zero', () => {
    const fullRod = makeTensionEncounter('fish_catfish', 'east_stream', STARTER_LOADOUT, 19);
    const holdAll = (state: FishingState): FishingControls => ({
      ...NEUTRAL_CONTROLS,
      action: state.phase === 'prepare' || state.phase === 'bite' || state.phase === 'fight',
    });
    const snapped = runEncounter(fullRod, holdAll).state;
    expect(fishingOutcome(snapped, fullRod)).toMatchObject({
      quantity: 0,
      failure: 'line_snap',
      lineBroken: true,
    });
    expect(snapped.wear).toBeGreaterThan(0);

    const wornRod = makeTensionEncounter('fish_catfish', 'east_stream', {
      ...STARTER_LOADOUT,
      durability: 1.0,
    }, 19);
    const broken = runEncounter(wornRod, holdAll).state;
    expect(fishingOutcome(broken, wornRod)).toMatchObject({
      quantity: 0,
      failure: 'rod_break',
      remainingDurability: 0,
      lineBroken: false,
    });
  });

  it('gives stronger equipment wider safe margins, faster reeling, and lower wear without eliminating challenge', () => {
    const starter = makeTensionEncounter('fish_catfish', 'east_stream', STARTER_LOADOUT, 23);
    const upgraded = makeTensionEncounter('fish_catfish', 'east_stream', {
      ...STARTER_LOADOUT,
      rod: 'rod_deep',
      line: 'line_heavy',
      hook: 'hook_large',
      durability: RODS.rod_deep.maximum,
    }, 23);

    const startState = tensionOf(advanceToFight(starter));
    const upState = tensionOf(advanceToFight(upgraded));
    expect(upState.high - upState.low).toBeGreaterThan(startState.high - startState.low);

    const starterWin = runEncounter(starter, anglerPolicy('expert', starter)).state;
    const upgradedWin = runEncounter(upgraded, anglerPolicy('expert', upgraded)).state;
    expect(starterWin.phase).toBe('landed');
    expect(upgradedWin.phase).toBe('landed');
    expect(upgradedWin.tick).toBeLessThan(starterWin.tick);
    expect(upgradedWin.wear).toBeLessThan(starterWin.wear);

    // Even top equipment still snaps if the player blindly holds continuously on a legendary fish.
    const legendary = makeTensionEncounter('fish_golden_koi', 'gull_bay', {
      ...STARTER_LOADOUT,
      rod: 'rod_deep',
      line: 'line_heavy',
      hook: 'hook_large',
      durability: RODS.rod_deep.maximum,
    }, 23);
    const blindHold = runEncounter(legendary, (state) => ({
      ...NEUTRAL_CONTROLS,
      action: state.phase === 'prepare' || state.phase === 'bite' || state.phase === 'fight',
    })).state;
    expect(fishingOutcome(blindHold, legendary)).toMatchObject({
      quantity: 0,
      failure: 'line_snap',
      lineBroken: true,
    });
  });

  it('reproduces Tension fights deterministically via replay and rejects earlier replay versions', () => {
    const encounter = makeTensionEncounter('fish_golden_koi', 'gull_bay', {
      ...STARTER_LOADOUT,
      rod: 'rod_deep',
      line: 'line_heavy',
      hook: 'hook_large',
      durability: RODS.rod_deep.maximum,
    }, 23);
    const { state, replay } = runEncounter(encounter, anglerPolicy('expert', encounter));
    expect(state.phase).toBe('landed');
    expect(FISHING_SIM_VERSION).toBe(11);

    const verified = replayFishing(encounter, JSON.parse(JSON.stringify(replay)), state.tick);
    expect(verified?.state).toEqual(state);
    expect(verified?.outcome).toEqual(fishingOutcome(state, encounter));

    const approved = { ...encounter, version: 7 as const };
    const previous = runEncounter(approved, anglerPolicy('expert', approved));
    expect(previous.state.phase).toBe('landed');
    expect(replayFishing(approved, previous.replay, previous.state.tick)?.state).toEqual(previous.state);
    expect(replayFishing(encounter, previous.replay, previous.state.tick)).toBeNull();

    // Unsupported earlier replays use different rules.
    expect(replayFishing(encounter, { ...replay, version: 2 }, state.tick)).toBeNull();
    expect(replayFishing(encounter, { ...replay, version: 3 }, state.tick)).toBeNull();
    expect(replayFishing(encounter, { ...replay, version: 4 }, state.tick)).toBeNull();
    expect(replayFishing(encounter, { ...replay, version: 5 }, state.tick)).toBeNull();
    expect(replayFishing(encounter, { ...replay, version: 6 }, state.tick)).toBeNull();
  });
});
