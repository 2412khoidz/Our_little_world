// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { PROGRESSION_FISH, RODS, STARTER_LOADOUT, type FishingLoadout, type FishingLocation } from '../../src/shared/fishing/progression/catalog';
import { buildFishingEncounter, FISHING_HZ, generateFishingEncounter, type FishingEncounter, type FishingSimVersion } from '../../src/shared/fishing/progression/encounter';
import { createFishingState, fishingOutcome, isFishingTerminal, NEUTRAL_CONTROLS, stepFishing, type FishingControls } from '../../src/shared/fishing/progression/engine';
import { fishManeuverHold, FISH_MANEUVER_WARNING, startFishManeuver, tickFishManeuver } from '../../src/shared/fishing/progression/fishManeuver';
import { fishingInputChange, replayFishing, type FishingInputChange } from '../../src/shared/fishing/progression/replay';
import { fishingV10Width } from '../../src/shared/fishing/progression/balanceV10';
import { fishingHud } from '../../src/features/fishing/fishingHud';
import { anglerPolicy } from './fishingAnglerPolicy';

const sea = { weather: 'clear', light: 'day', season: 'summer' } as const;
const sturdy = { ...STARTER_LOADOUT, rod: 'rod_sturdy', durability: 135, line: 'line_flexible' } as const;
const deep = { ...STARTER_LOADOUT, rod: 'rod_deep', durability: 148, hook: 'hook_deep', line: 'line_heavy', bait: 'bait_deep' } as const;
function context(location: FishingLocation, seed = 23, equipment: FishingLoadout = STARTER_LOADOUT) {
  return { worldId: 'w', anglerId: 'a', sessionId: 'sample', seed, location, equipment, environment: sea };
}
function fixture(sku: string, mode: 'tracking' | 'tension', location: FishingLocation, seed: number,
    kit: FishingLoadout, version: FishingSimVersion) {
  const fish = PROGRESSION_FISH.find((candidate) => candidate.sku === sku)!;
  return buildFishingEncounter(context(location, seed, kit), Math.min(fish.depth, RODS[kit.rod].range), fish, [mode], version);
}

function play(encounter: FishingEncounter, policy: 'inactive' | 'repetitive' | 'casual' | 'expert' | 'miss',
    record = false) {
  let state = createFishingState();
  const input = anglerPolicy(policy === 'casual' ? 'casual' : 'expert', encounter);
  const trace: FishingInputChange[] = [];
  const cues = new Set<string>();
  while (!isFishingTerminal(state)) {
    let controls: FishingControls;
    if (policy === 'inactive') controls = { ...NEUTRAL_CONTROLS, action: state.phase === 'prepare' };
    else if (policy === 'repetitive') controls = { ...NEUTRAL_CONTROLS, action: Math.floor(state.tick / 18) % 2 === 0 };
    else if (state.maneuver) {
      // Counter policies read the visible prompt with delay. Warnings telegraph the first action.
      const move = state.maneuver;
      const action = fishManeuverHold({ ...move, elapsed: Math.max(FISH_MANEUVER_WARNING, move.elapsed - (policy === 'casual' ? 8 : 2)) });
      controls = { ...NEUTRAL_CONTROLS, action: policy === 'miss' ? !action : action };
      if (record) cues.add(fishingHud(encounter, state).cue);
    } else controls = input(state);
    if (record) {
      const change = fishingInputChange(state.tick + 1, state.controls, controls);
      if (change) trace.push(change);
    }
    state = stepFishing(state, encounter, controls);
  }
  return { state, trace, cues };
}

describe('v10 balance in world fishing', () => {
  it('keeps starter gear out of rare pools in every habitat and at both cast ranges', () => {
    for (const location of ['meadow_pond', 'east_stream', 'gull_bay'] as const) {
      for (const depth of [.125, .43]) {
        for (let seed = 0; seed < 128; seed++) {
          const base = context(location, seed);
          const { version, fish } = generateFishingEncounter(base, { location, depth }, 11);
          expect(version).toBe(11);
          expect(['common', 'uncommon']).toContain(fish.rarity);
        }
      }
    }
    const order = [
      fixture('fish_minnow', 'tension', 'gull_bay', 23, STARTER_LOADOUT, 10),
      fixture('fish_catfish', 'tension', 'east_stream', 23, STARTER_LOADOUT, 10),
      fixture('fish_pike', 'tension', 'east_stream', 23, sturdy, 10),
      fixture('fish_golden_koi', 'tension', 'gull_bay', 23, deep, 10),
    ];
    for (const mode of ['tracking', 'tension'] as const) {
      const widths = order.map((encounter) => fishingV10Width(encounter, mode));
      expect(widths).toEqual([...widths].sort((a, b) => b - a));
      expect(widths[1]).toBeGreaterThan(.25);
      expect(widths[3]).toBeGreaterThan(.13);
    }
  });

  it('makes release, hold and two-beat head shakes require different responses', () => {
    const inputs = (kind: Parameters<typeof startFishManeuver>[0], hold: (move: ReturnType<typeof startFishManeuver>) => boolean) => {
      let move = startFishManeuver(kind, 0, 1);
      let success: boolean | null = null;
      while (success === null) ({ next: move, success } = tickFishManeuver(move, hold(move)));
      return success;
    };
    expect(inputs('legendary', () => false)).toBe(true); // leap
    expect(inputs('diver', () => false)).toBe(false); // cover
    expect(inputs('diver', () => true)).toBe(true);
    expect(inputs('trickster', () => true)).toBe(false); // shake
    expect(inputs('trickster', fishManeuverHold)).toBe(true);
  });

  it('replays a rare counter catch as silver, and awards nothing after two missed windows', () => {
    const encounter = fixture('fish_pike', 'tension', 'east_stream', 23, sturdy, 10);
    const won = play(encounter, 'expert', true);
    expect(won.cues).toContain('Cá lao ngang · Chuẩn bị giữ');
    expect(fishingOutcome(won.state, encounter)).toMatchObject({ fishSku: 'fish_pike', quality: 'silver', quantity: 1 });
    const replay = replayFishing(encounter, { version: 10, sessionId: encounter.sessionId,
      endTick: won.state.tick, changes: won.trace }, won.state.tick);
    expect(replay?.state).toEqual(won.state);
    expect(replay?.outcome.quality).toBe('silver');
    const lost = play(encounter, 'miss', true);
    expect(lost.cues).toContain('Cá nhảy khỏi mặt nước · Thả ngay');
    expect(fishingOutcome(lost.state, encounter)).toMatchObject({ fishSku: null, quantity: 0, failure: 'maneuver_escape' });
  });

  it('makes ordinary catches faster for casual inputs while fixed rhythm and idle input stay poor', () => {
    const trials = [
      ['fish_minnow', 'tracking', 'meadow_pond', STARTER_LOADOUT],
      ['fish_minnow', 'tension', 'east_stream', STARTER_LOADOUT],
      ['fish_catfish', 'tracking', 'east_stream', STARTER_LOADOUT],
      ['fish_catfish', 'tension', 'east_stream', STARTER_LOADOUT],
      ['fish_pike', 'tension', 'east_stream', sturdy],
      ['fish_golden_koi', 'tension', 'gull_bay', deep],
    ] as const;
    const summarize = (runs: ReturnType<typeof play>[]) => {
      const times = runs.map(({ state }) => state.tick / FISHING_HZ).sort((a, b) => a - b);
      return { won: runs.filter(({ state }) => state.phase === 'landed').length, p50: times[31]!.toFixed(1),
        p95: times[60]!.toFixed(1), lost: runs.filter(({ state }) => state.phase === 'escaped').length };
    };
    const report: object[] = [];
    for (const [sku, mode, location, kit] of trials) {
      const results = ([9, 11] as const).map((version) => {
        const samples = Array.from({ length: 64 }, (_, seed) => fixture(sku, mode, location, seed, kit, version));
        const casual = summarize(samples.map((encounter) => play(encounter, 'casual')));
        const expert = summarize(samples.map((encounter) => play(encounter, 'expert')));
        const repetitive = summarize(samples.map((encounter) => play(encounter, 'repetitive')));
        const inactive = summarize(samples.map((encounter) => play(encounter, 'inactive')));
        report.push({ sku, mode, version, casual: casual.won, casualP50: casual.p50, casualP95: casual.p95,
          expert: expert.won, expertP50: expert.p50, repetitive: repetitive.won, inactive: inactive.won });
        expect(inactive.won).toBe(0);
        return { casual, expert, repetitive };
      });
      if (kit === STARTER_LOADOUT) {
        expect(results[1]!.casual.won).toBeGreaterThanOrEqual(results[0]!.casual.won);
        expect(Number(results[1]!.expert.p50)).toBeLessThan(Number(results[0]!.expert.p50));
      } else {
        expect(results[1]!.expert.won).toBeGreaterThan(48);
      }
      expect(results[1]!.repetitive.won).toBeLessThan(results[1]!.expert.won);
    }
    if (process.env.OLW_M3G_V10_REPORT === '1') console.table(report);
  });
});
