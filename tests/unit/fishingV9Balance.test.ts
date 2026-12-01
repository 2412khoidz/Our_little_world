// @vitest-environment node
import { writeFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { FISHING_V9, fishingTackleEligible } from '../../src/shared/fishing/progression/balanceV9';
import { BAITS, FISHING_LOCATIONS, HOOKS, LINES, PROGRESSION_FISH, RODS, STARTER_LOADOUT,
  type FishingLoadout, type FishingLocation, type FishingMode } from '../../src/shared/fishing/progression/catalog';
import {
  buildFishingEncounter, clamp, FISHING_HZ, generateFishingEncounter, getFishingSpeciesWeights,
  type FishingCastContext, type FishingEncounter, type FishingEnvironment, type FishingSimVersion,
} from '../../src/shared/fishing/progression/encounter';
import {
  createFishingState, fishingOutcome, isFishingTerminal, NEUTRAL_CONTROLS, stepFishing, type FishingControls, type FishingState,
} from '../../src/shared/fishing/progression/engine';
import { createTracking, stepTracking } from '../../src/shared/fishing/progression/tracking';
import { createUnderwater, stepUnderwater } from '../../src/shared/fishing/progression/underwater';
import { createTension } from '../../src/shared/fishing/progression/tension';
import { getFishingModeWeights } from '../../src/shared/fishing/progression/profiles';
import { castMeter, createPrecision, stepPrecision } from '../../src/shared/fishing/progression/precision';
import { findFishingShopItem } from '../../src/shared/fishing/fishingShop';
import { fishingHud } from '../../src/features/fishing/fishingHud';
import { anglerPolicy } from './fishingAnglerPolicy';

const clear: FishingEnvironment = { weather: 'clear', light: 'day', season: 'summer' };
const storm: FishingEnvironment = { weather: 'rain', light: 'dusk', season: 'autumn' };
const night: FishingEnvironment = { weather: 'clear', light: 'night', season: 'winter' };
const equip = (rod: FishingLoadout['rod'], line: FishingLoadout['line'], hook: FishingLoadout['hook'], bait: FishingLoadout['bait']): FishingLoadout =>
  ({ rod, line, hook, bait, rodInstanceId: 'fixture-rod', durability: RODS[rod].maximum });
const sturdy = equip('rod_sturdy', 'line_flexible', 'hook_standard', 'bait_free_worm');
const coastal = equip('rod_coastal', 'line_reinforced', 'hook_large', 'bait_lure');
const deep = equip('rod_deep', 'line_heavy', 'hook_deep', 'bait_deep');
const context = (location: FishingLocation, equipment = STARTER_LOADOUT, environment = clear, seed = 23): FishingCastContext =>
  ({ location, equipment, environment, seed, sessionId: 'balance-fixture', worldId: 'fixture', anglerId: 'angler' });
const fishWithSku = (sku: string) => PROGRESSION_FISH.find((fish) => fish.sku === sku)!;
const fixture = (sku: string, mode: FishingMode, base: FishingCastContext, version: FishingSimVersion = 9) =>
  buildFishingEncounter(base, Math.min(fishWithSku(sku).depth, RODS[base.equipment.rod].range), fishWithSku(sku), [mode], version);

type Policy = (state: FishingState) => FishingControls;
function play(encounter: FishingEncounter, policy: Policy) {
  let state = createFishingState();
  while (!isFishingTerminal(state)) state = stepFishing(state, encounter, policy(state));
  return state;
}
function nearOptimal(encounter: FishingEncounter): Policy {
  return (state) => {
    let action = state.phase === 'prepare' || (state.phase === 'bite' && state.phaseTicks === 6);
    const activity = state.activity;
    if (state.phase === 'cast' && encounter.mode === 'precision' && state.phaseTicks > 1) {
      action = Math.abs(castMeter(state.phaseTicks) * RODS[encounter.equipment.rod].range - encounter.depth) < .013;
    }
    if (state.phase !== 'fight') return { ...NEUTRAL_CONTROLS, action };
    if (activity?.mode === 'precision') {
      const { bar, cooldown } = activity.state;
      action = cooldown === 0 && Math.abs(bar.pointerNorm - bar.targetCenter) < bar.targetWidth * .19;
    } else if (activity?.mode === 'tracking') {
      const { center, velocity, fish, fishVelocity } = activity.state;
      action = center + velocity * .10 < fish + fishVelocity * .04;
    } else if (activity?.mode === 'tension') {
      const { tension, low, high } = activity.state;
      action = tension < low + (high - low) * .53;
    } else if (activity?.mode === 'underwater') {
      const { latched, hook, fish, fishVelocity, obstacles } = activity.state;
      let x = latched ? hook.x : fish.x + fishVelocity.x * .19;
      let y = latched ? .045 : fish.y + fishVelocity.y * .19;
      for (const obstacle of obstacles) {
        const crosses = (hook.y - obstacle.y) * (y - obstacle.y) <= 0;
        if (crosses && Math.abs(hook.x - obstacle.x) < obstacle.radius + .075) {
          x = obstacle.x + (obstacle.x < .5 ? .17 : -.17);
          y = Math.abs(x - hook.x) > .04 ? hook.y : y;
        }
      }
      return { action: false, x: Math.round(clamp(x) * 255), y: Math.round(clamp(y) * 255) };
    }
    return { ...NEUTRAL_CONTROLS, action };
  };
}

describe('World fishing v9', () => {
  it('gates rarity before weighted selection and exposes all five modes with starter tackle', () => {
    const seen = new Set<FishingMode>();
    for (const location of Object.keys(FISHING_LOCATIONS) as FishingLocation[]) {
      const base = context(location);
      const weights = getFishingSpeciesWeights(base, .31);
      expect(weights.some(({ weight }) => weight > 0)).toBe(true);
      expect(weights.filter(({ value }) => ['rare', 'epic', 'legendary'].includes(value.rarity)).every(({ weight }) => weight === 0)).toBe(true);
      for (let seed = 0; seed < 256; seed++) seen.add(generateFishingEncounter({ ...base, seed }, { location, depth: .31 }, 9).mode);
    }
    expect([...seen].sort()).toEqual(['precision', 'relaxed', 'tension', 'tracking', 'underwater']);
    expect(fishingTackleEligible(fishWithSku('fish_golden_koi'), deep)).toBe(true);
    expect(fishingTackleEligible(fishWithSku('fish_golden_koi'), { ...deep, hook: 'hook_large' })).toBe(false);
    expect(fishingTackleEligible(fishWithSku('lotus_trout'), sturdy)).toBe(false);
    expect(fishingTackleEligible(fishWithSku('lotus_trout'), { ...sturdy, bait: 'bait_shrimp' })).toBe(true);
    for (const sku of [deep.rod, deep.line, deep.hook, deep.bait, sturdy.rod, coastal.rod]) expect(findFishingShopItem(sku)?.buyPrice).toBeGreaterThan(0);
  });

  it('widens approved bands while preserving the skill and rarity gradient', () => {
    const basic = fixture('carp_pond', 'tracking', context('meadow_pond'));
    const rare = fixture('koi_pastel', 'tracking', context('meadow_pond', sturdy));
    const width = (fight: FishingEncounter) => createTracking(fight).width;
    expect(width(basic) / width({ ...basic, version: 8 })).toBeCloseTo(1.16);
    expect(width(basic)).toBeGreaterThan(width(rare));
    const sword = fixture('fish_swordfish', 'tension', context('gull_bay', deep));
    const safe = (fight: FishingEncounter) => { const band = createTension(fight, 0); return band.high - band.low; };
    expect(safe(sword) / safe({ ...sword, version: 8 })).toBeCloseTo(1.16);
    expect(safe(fixture('fish_golden_koi', 'tension', context('gull_bay')))).toBeGreaterThanOrEqual(.049 - 1e-10);
  });

  it('warns about loss of tracking, recovers when aligned, and eventually ends prolonged loss', () => {
    const encounter = fixture('koi_pastel', 'tracking', context('meadow_pond', sturdy));
    const ready = createTracking(encounter);
    const near = stepTracking({ ...ready, center: ready.fish, escapeRisk: .6 }, encounter, false);
    expect(near.escapeRisk).toBeLessThan(.6);
    const idle = { ...NEUTRAL_CONTROLS, action: false };
    let sawWarning = false;
    const final = play(encounter, (state) => {
      if (fishingHud(encounter, state).overloadLabel) sawWarning = true;
      return state.phase === 'prepare' || state.phase === 'bite' ? { ...idle, action: true } : idle;
    });
    expect(sawWarning).toBe(true);
    expect(final).toMatchObject({ phase: 'escaped', failure: 'lost_tracking' });
  });

  it('offers Relaxed a second real bite and ends after it is ignored', () => {
    const encounter = fixture('carp_pond', 'relaxed', context('meadow_pond'));
    const rescued = play(encounter, (state) => ({ ...NEUTRAL_CONTROLS,
      action: state.phase === 'prepare' || (state.phase === 'bite' && state.missedBites === 1) }));
    expect(rescued).toMatchObject({ phase: 'landed', missedBites: 1 });
    const missed = play(encounter, (state) => ({ ...NEUTRAL_CONTROLS, action: state.phase === 'prepare' }));
    expect(missed).toMatchObject({ phase: 'escaped', failure: 'missed_bite', missedBites: 1 });
    expect(play(encounter, policies.repetitive!(encounter))).toMatchObject({ phase: 'escaped' });
  });

  it('forgives the first small Precision miss and gives repeated errors a terminal cost', () => {
    const encounter = fixture('carp_pond', 'precision', context('meadow_pond'));
    const ready = createPrecision(encounter, 1);
    const miss = { ...ready, bar: { ...ready.bar, targetCenter: .8, pointerNorm: .1, progress: .10 } };
    const first = stepPrecision(miss, true, true);
    expect(first.bar.phase).toBe('minigame');
    expect(first.misses).toBe(1);
    const second = stepPrecision({ ...first, cooldown: 0, bar: { ...first.bar, targetCenter: .8, pointerNorm: .1 } }, true, true);
    expect(second.bar.phase).toBe('escaped');
  });

  it('makes fast near-fish movement accumulate wariness and calm movement recover', () => {
    const encounter = fixture('fish_puffer', 'underwater', context('gull_bay', deep));
    const start = { ...createUnderwater(encounter, 0), fish: { x: .5, y: .5 }, hook: { x: .34, y: .5 },
      velocity: { x: .6, y: 0 }, wariness: .46 };
    const rushing = stepUnderwater(start, encounter, { x: .85, y: .5 });
    expect(rushing.wariness).toBeGreaterThan(.46);
    const steady = stepUnderwater({ ...start, velocity: { x: 0, y: 0 } }, encounter, start.hook);
    expect(steady.wariness).toBeLessThan(.46);
    const frightened = stepFishing({ ...createFishingState(), phase: 'fight',
      activity: { mode: 'underwater', state: { ...start, obstacles: [], wariness: .99 } } },
    encounter, { x: 215, y: 128, action: false });
    expect(fishingOutcome(frightened, encounter)).toMatchObject({ quantity: 0, failure: 'spooked', hookBroken: false });
    const stationary = fixture('fish_minnow', 'underwater', context('gull_bay'));
    expect(play(stationary, policies.inactive!(stationary))).toMatchObject({ phase: 'escaped' });
  });
});

const inc = (counts: Map<string, number>, key: string) => counts.set(key, (counts.get(key) ?? 0) + 1);
const rates = (counts: Map<string, number>, n: number) => [...counts.entries()].sort(([a], [b]) => a.localeCompare(b))
  .map(([name, count]) => name + ' ' + (count * 100 / n).toFixed(2) + '%').join(', ');
type Sampling = { name: string; base: FishingCastContext; depth: number };
const sampling: Sampling[] = [
  { name: 'Ao starter', base: context('meadow_pond'), depth: .22 },
  { name: 'Ao starter mưa/chạng vạng', base: context('meadow_pond', STARTER_LOADOUT, storm), depth: .22 },
  { name: 'Ao chắc tay giun', base: context('meadow_pond', sturdy), depth: .42 },
  { name: 'Ao chắc tay tép', base: context('meadow_pond', { ...sturdy, bait: 'bait_shrimp' }), depth: .42 },
  { name: 'Suối starter', base: context('east_stream'), depth: .24 },
  { name: 'Suối starter mưa/chạng vạng', base: context('east_stream', STARTER_LOADOUT, storm), depth: .24 },
  { name: 'Suối chắc tay giun', base: context('east_stream', sturdy), depth: .45 },
  { name: 'Suối chắc tay tép', base: context('east_stream', { ...sturdy, bait: 'bait_shrimp' }), depth: .45 },
  { name: 'Vịnh starter', base: context('gull_bay'), depth: .28 },
  { name: 'Vịnh starter đêm', base: context('gull_bay', STARTER_LOADOUT, night), depth: .28 },
  { name: 'Vịnh cần xa mồi giả', base: context('gull_bay', coastal), depth: .68 },
  { name: 'Vịnh cần sâu mồi sâu', base: context('gull_bay', deep), depth: .70 },
  { name: 'Vịnh cần sâu mồi bột', base: context('gull_bay', { ...deep, bait: 'bait_dough' }), depth: .70 },
];

const policies: Record<string, (encounter: FishingEncounter) => Policy> = {
  inactive: () => (state) => ({ ...NEUTRAL_CONTROLS, action: state.phase === 'prepare' }),
  repetitive: () => (state) => ({ ...NEUTRAL_CONTROLS, action: Math.floor(state.tick / 18) % 2 === 0 }),
  casual: (encounter) => anglerPolicy('casual', encounter),
  skilled: (encounter) => anglerPolicy('expert', encounter),
  nearOptimal,
};
function statistics(encounters: readonly FishingEncounter[], policy: (encounter: FishingEncounter) => Policy) {
  const n = encounters.length;
  let caught = 0, broken = 0, gross = 0, supplies = 0, rodReplacement = 0;
  const failures = new Map<string, number>();
  const durations = encounters.map((encounter) => {
    const end = play(encounter, policy(encounter));
    caught += Number(end.phase === 'landed');
    broken += Number(end.phase === 'equipment_failure');
    if (end.failure) inc(failures, end.failure);
    if (end.phase === 'landed') gross += encounter.fish.sellPrice;
    const { rod, line, hook, bait } = encounter.equipment;
    supplies += (BAITS[bait].consumable ? BAITS[bait].price : 0) + (end.failure === 'line_snap' ? LINES[line].price : 0)
      + (end.failure === 'hook_failure' ? HOOKS[hook].price : 0);
    rodReplacement += (end.wear + .06) * (findFishingShopItem(rod)?.buyPrice ?? 0) / RODS[rod].maximum;
    return end.tick / FISHING_HZ;
  }).sort((a, b) => a - b);
  const landed = (100 * caught / n).toFixed(1);
  const escaped = (100 * (n - caught - broken) / n).toFixed(1);
  return { landed, escaped, broken: (100 * broken / n).toFixed(1), median: durations[Math.ceil(n * .5) - 1]!.toFixed(1),
    p95: durations[Math.ceil(n * .95) - 1]!.toFixed(1), gross: (gross / n).toFixed(2), supplies: (supplies / n).toFixed(2),
    rod: (rodReplacement / n).toFixed(2), net: ((gross - supplies - rodReplacement) / n).toFixed(2), failures: rates(failures, n) };
}

if (process.env.OLW_M3G_C12_REPORT === '1') {
  it('generates the deterministic C1.2 balance report', () => {
    const output = ['# M3g-C1.2 — Mô phỏng cân bằng', '', 'Seed 0–9.999 cho từng cấu hình × từng version. Tỷ lệ định lượng trên mô phỏng, chưa có số đo người chơi thực tế.',
      '', '## Phân bố encounter', '',
      '| Cấu hình | Version | Depth | SKU bị gate | Nhiều pha | Loài | Rarity | Mode đầu |',
      '| --- | --- | --- | --- | --- | --- | --- | --- |'];
    const samples = 10000;
    for (const { name, base, depth } of sampling) for (const version of [8, 9] as const) {
      const species = new Map<string, number>(), rarity = new Map<string, number>(), modes = new Map<string, number>();
      let stages = 0;
      for (let seed = 0; seed < samples; seed++) {
        const encounter = generateFishingEncounter({ ...base, seed }, { location: base.location, depth }, version);
        inc(species, encounter.fish.sku); inc(rarity, encounter.fish.rarity); inc(modes, encounter.mode);
        stages += Number(encounter.stages.length > 1);
      }
      const weights = getFishingSpeciesWeights(base, depth, version);
      output.push('| ' + [name, version, depth, weights.filter(({ weight }) => weight === 0).length + '/' + weights.length,
        (100 * stages / samples).toFixed(2) + '%', rates(species, samples), rates(rarity, samples), rates(modes, samples)].join(' | ') + ' |');
    }
    output.push('', '## Trọng số loài chính xác trước khi rút seed', '', 'Trong mỗi dòng, tỷ lệ là trọng số chia tổng. Trọng số thô được hiển thị đến sáu chữ số thập phân.',
      '', '| Cấu hình v9 | Trọng số → xác suất |', '| --- | --- |');
    for (const { name, base, depth } of sampling) {
      const weights = getFishingSpeciesWeights(base, depth);
      const total = weights.reduce((sum, { weight }) => sum + weight, 0);
      output.push('| ' + name + ' | ' + weights.map(({ value, weight }) =>
        value.sku + ': ' + Number(weight.toFixed(6)) + ' → ' + (weight / total * 100).toFixed(2) + '%').join(', ') + ' |');
    }
    output.push('', '## Trọng số mode ở trời quang, ban ngày', '', '| Habitat | Loài | Trọng số → xác suất |',
      '| --- | --- | --- |');
    for (const fish of PROGRESSION_FISH) for (const location of fish.habitat) {
      const modes = getFishingModeWeights(fish, location, clear);
      const total = modes.reduce((sum, { weight }) => sum + weight, 0);
      output.push('| ' + [location, fish.sku, modes.map(({ value, weight }) =>
        value + ': ' + Number(weight.toFixed(4)) + ' → ' + (weight / total * 100).toFixed(2) + '%').join(', ')].join(' | ') + ' |');
    }
    output.push('', '## Vùng xanh so với v7 và v8', '', 'Seed 23, cùng loài, vị trí và cần. Giá trị theo phần trăm toàn thanh.',
      '', '| Loài | Mode | Cần | v7 | v8 | v9 |', '| --- | --- | --- | --- | --- | --- |');
    const bands = [
      ['fish_minnow', 'tracking', 'meadow_pond', STARTER_LOADOUT],
      ['fish_bass', 'tension', 'east_stream', STARTER_LOADOUT],
      ['lotus_trout', 'tracking', 'meadow_pond', STARTER_LOADOUT],
      ['lotus_trout', 'tracking', 'meadow_pond', sturdy],
      ['fish_pike', 'tension', 'east_stream', sturdy],
      ['fish_swordfish', 'tension', 'gull_bay', coastal],
      ['fish_golden_koi', 'tension', 'gull_bay', deep],
    ] as const;
    for (const [sku, mode, location, kit] of bands) {
      const sizes = ([7, 8, 9] as const).map((version) => {
        const encounter = fixture(sku, mode, context(location, kit), version);
        if (mode === 'tracking') return createTracking(encounter).width;
        const range = createTension(encounter, 0);
        return range.high - range.low;
      });
      output.push('| ' + [sku, mode, kit.rod, ...sizes.map((size) => (size * 100).toFixed(2) + '%')].join(' | ') + ' |');
    }
    output.push('', '## So sánh ba mức nới vùng', '', 'Mỗi ô dùng 48 seed hợp lệ với cùng loài, cần và chiến thuật. Hai sàn giữ cố định.',
      '', '| Vùng | Nới thêm | Cấu hình | Kỹ năng | Bắt | p95 (s) |', '| --- | --- | --- | --- | --- | --- |');
    const mutable = FISHING_V9 as { trackingWidthScale: number; tensionWidthScale: number };
    const original = { trackingWidthScale: mutable.trackingWidthScale, tensionWidthScale: mutable.tensionWidthScale };
    const trials = [
      { sku: 'fish_minnow', location: 'meadow_pond', equipment: STARTER_LOADOUT, mode: 'tracking' },
      { sku: 'koi_pastel', location: 'meadow_pond', equipment: sturdy, mode: 'tracking' },
      { sku: 'fish_minnow', location: 'east_stream', equipment: STARTER_LOADOUT, mode: 'tension' },
      { sku: 'fish_pike', location: 'east_stream', equipment: sturdy, mode: 'tension' },
      { sku: 'fish_golden_koi', location: 'gull_bay', equipment: deep, mode: 'tension' },
    ] as const;
    try {
      for (const scale of [1.08, 1.16, 1.24]) {
        Object.assign(mutable, { trackingWidthScale: scale, tensionWidthScale: scale });
        for (const trial of trials) for (const skill of ['casual', 'skilled', 'nearOptimal'] as const) {
          const encounters = Array.from({ length: 48 }, (_, seed) => fixture(trial.sku, trial.mode, context(trial.location, trial.equipment, clear, seed)));
          const result = statistics(encounters, policies[skill]!);
          output.push('| ' + [trial.mode, Math.round((scale - 1) * 100) + '%', trial.sku + ' / ' + trial.equipment.rod,
            skill, result.landed + '%', result.p95].join(' | ') + ' |');
        }
      }
    } finally { Object.assign(mutable, original); }

    output.push('', '## Kết quả chơi mô phỏng', '',
      'Mỗi dòng có 120 encounter. Chi phí dùng giá Quầy dụng cụ, hao cần tính theo tỷ lệ thay cần trên độ bền tối đa (chưa có giá sửa), cá bán theo giá normal. Vòng mô phỏng không có thời gian di chuyển hoặc thao tác túi.',
      '', '| Cấu hình | v | Policy | Bắt % | Thoát % | Hỏng % | p50 s | p95 s | Xu cá | Vật tư | Hao cần | Xu ròng | Lý do thất bại |',
      '| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |');
    for (const i of [0, 3, 4, 7, 8, 10, 11]) for (const version of [8, 9] as const) {
      const { name, base, depth } = sampling[i]!;
      const encounters = Array.from({ length: 120 }, (_, offset) => generateFishingEncounter({ ...base, seed: offset },
        { location: base.location, depth }, version));
      for (const [skill, policy] of Object.entries(policies)) {
        const s = statistics(encounters, policy);
        output.push('| ' + [name, version, skill, s.landed, s.escaped, s.broken, s.median, s.p95, s.gross, s.supplies, s.rod, s.net, s.failures || '—'].join(' | ') + ' |');
      }
    }
    writeFileSync('docs/research/fishing/M3G_C1_2_SIMULATION.md', output.join('\n') + '\n', 'utf8');
    expect(output.length).toBeGreaterThan(150);
  }, 120_000);
}
