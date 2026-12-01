import { createRng, deriveSeed } from '../../rng';
import {
  BAITS, FISH_BEHAVIORS, FISHING_LOCATIONS, HOOKS, LINES, PROGRESSION_FISH, RODS,
  type FishingLoadout, type FishingLocation, type FishingMode, type ProgressionFish,
} from './catalog';
import { FISHING_V20, FISHING_V21, POND_STREAM_WEIGHT, V19_MODES, V19_RARITY_WEIGHTS, fishingRodStats } from './balanceV19';
import { chooseFishingStages } from './profiles';
import { fishingTackleEligible, fishingTackleWeight } from './balanceV9';
import { fishingTackleProgress, fishingV11RarityWeight } from './balanceV11';

export const FISHING_HZ = 60;
export const FISHING_DT = 1 / FISHING_HZ;
export const MAX_FISHING_TICKS = FISHING_HZ * 75;
export const FISHING_SIM_VERSION = FISHING_V21;
export type FishingSimVersion = 7 | 8 | 9 | 10 | 11 | typeof FISHING_V20 | typeof FISHING_SIM_VERSION;
export const V19_MAX_TICKS = FISHING_HZ * 135;
export const fishingTickLimit = (version: number) => version >= FISHING_V20 ? V19_MAX_TICKS : MAX_FISHING_TICKS;
export const V8_WINDOW_SCALE = 1.18;

export interface FishingEnvironment {
  readonly weather: 'clear' | 'rain';
  readonly light: 'day' | 'dusk' | 'night';
  readonly season: 'spring' | 'summer' | 'autumn' | 'winter';
}

/** Authenticated location, equipment and randomness resolved by the caller on the server. */
export interface FishingCastContext {
  readonly sessionId: string;
  readonly worldId: string;
  readonly anglerId: string;
  readonly seed: number;
  readonly location: FishingLocation;
  readonly environment: FishingEnvironment;
  readonly equipment: FishingLoadout;
}

export interface FishingEncounter extends Readonly<FishingCastContext> {
  readonly version: FishingSimVersion;
  readonly depth: number;
  readonly mode: FishingMode;
  readonly stages: readonly [FishingMode, ...FishingMode[]];
  readonly fish: ProgressionFish;
  readonly sizeCm: number;
  readonly weightGrams: number;
  readonly strength: number;
  readonly initialStamina: number;
  readonly fightVariant: number;
  readonly hookFit: number;
  readonly safeWidth: number;
  readonly waitTicks: number;
  readonly biteTicks: number;
  readonly nibbles: readonly number[];
}

export function clamp(value: number, min = 0, max = 1): number {
  return Math.min(max, Math.max(min, value));
}

const RARITY_BAND = {
  common: { base: .505, gain: .250 },
  uncommon: { base: .312, gain: .280 },
  rare: { base: .168, gain: .270 },
  epic: { base: .110, gain: .210 },
  legendary: { base: .074, gain: .150 },
} as const;
const RARITY_WEIGHT = { common: 65, uncommon: 28, rare: 9, epic: 3.1, legendary: .25 };

export function effectiveSafeWidth(rarity: ProgressionFish['rarity'], strength: number, power: number): number {
  const band = RARITY_BAND[rarity];
  const tier = clamp((power - .22) / (.94 - .22), 0, 1);
  return clamp(band.base + band.gain * tier - .025 * strength, .045, .78);
}

/** The normal cast boundary accepts location and casting depth only. */
export function parseFishingCastIntent(raw: unknown, context: FishingCastContext, version: FishingSimVersion = FISHING_SIM_VERSION): number {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) throw new RangeError('Invalid fishing cast');
  const keys = Object.keys(raw);
  if (keys.length !== 2 || !keys.includes('location') || !keys.includes('depth')) throw new RangeError('Invalid fishing cast fields');
  const { location, depth } = raw as { location: unknown; depth: unknown };
  const range = Object.hasOwn(RODS, context.equipment.rod) ? fishingRodStats(context.equipment.rod, version).range : undefined;
  if (!Object.hasOwn(FISHING_LOCATIONS, context.location) || location !== context.location || typeof depth !== 'number'
      || !Number.isFinite(depth) || !range || depth < 0 || depth > range) throw new RangeError('Invalid fishing location or depth');
  return depth;
}

/** Raw weights include zero for species barred by tackle. */
export function getFishingSpeciesWeights(
  context: FishingCastContext, depth: number, version: FishingSimVersion = FISHING_SIM_VERSION,
) {
  const { equipment, location, environment } = context;
  const rod = RODS[equipment.rod];
  const bait = BAITS[equipment.bait];
  if (!bait) throw new RangeError('Invalid bait');
  const tackleProgress = version >= 11 ? fishingTackleProgress(equipment, version) : 0;
  const habitatWeights: Readonly<Record<string, number>> = POND_STREAM_WEIGHT[location];
  const pool = PROGRESSION_FISH.filter((fish) => fish.habitat.includes(location) && getCompatibleModes(fish, location, version).length > 0)
    .map((candidate) => {
      const ordinary = candidate.rarity === 'common' || candidate.rarity === 'uncommon';
      const minimumFit = candidate.rarity === 'common' ? .43 : version >= 11 && !ordinary ? .46 : .15;
      const depthFit = clamp(1 - 2.6 * Math.abs(depth - candidate.depth), minimumFit);
      const preference = Object.values(environment).includes(candidate.preference ?? 'none') ? 1.28 : 1;
      if (version >= 9) {
        const rarityBoost = version >= 11 ? fishingV11RarityWeight(candidate, tackleProgress, version) : 1;
        const weight = fishingTackleEligible(candidate, equipment, version)
          ? (version >= FISHING_V20 ? V19_RARITY_WEIGHTS : RARITY_WEIGHT)[candidate.rarity] * depthFit ** 1.4 * preference * fishingTackleWeight(candidate, equipment, version) * rarityBoost
          : 0;
        return { value: candidate, weight: weight * (version >= FISHING_V21 ? habitatWeights[candidate.sku] ?? 1 : 1) };
      }
      const reachable = candidate.depth <= rod.range + .1;
      const flavor = bait.flavor === candidate.flavor ? 1.65 : 1;
      const luck = candidate.rarity !== 'common' ? 1 + rod.luck : 1;
      return { value: candidate, weight: reachable ? RARITY_WEIGHT[candidate.rarity] * depthFit ** 2 * flavor * preference * luck : 0 };
    });
  if (version >= FISHING_V20) {
    const group = (fish: ProgressionFish) => fish.rarity === 'epic' || fish.rarity === 'legendary' ? fish.rarity : 'ordinary';
    const sums = { ordinary: 0, epic: 0, legendary: 0 };
    for (const entry of pool) sums[group(entry.value)] += entry.weight;
    const total = sums.ordinary + sums.epic + sums.legendary;
    if (sums.ordinary > 0) {
      const epic = Math.min(.12, sums.epic / total);
      const legendary = Math.min(.015, sums.legendary / total);
      const shares = { epic, legendary, ordinary: 1 - epic - legendary };
      for (const entry of pool) {
        const key = group(entry.value);
        if (sums[key] > 0) entry.weight = entry.weight / sums[key] * shares[key] * total;
      }
    }
  }
  return pool;
}

export function generateFishingEncounter(
  context: FishingCastContext, rawIntent: unknown, version: FishingSimVersion = FISHING_SIM_VERSION,
): FishingEncounter {
  const depth = parseFishingCastIntent(rawIntent, context, version);
  const { location, environment, seed } = context;
  const pool = getFishingSpeciesWeights(context, depth, version);
  const fallback = pool.find(({ value }) => value.sku === 'fish_minnow' && value.rarity === 'common')?.value;
  const fish = version >= 9 && !pool.some(({ weight }) => weight > 0)
    ? fallback : createRng(deriveSeed(seed, 'species', location)).weighted(pool);
  if (!fish) throw new RangeError('No common fallback at this fishing spot');
  return buildFishingEncounter(context, depth, fish, chooseFishingStages(fish, location, environment, seed, version), version);
}

export function getCompatibleModes(fish: ProgressionFish, location: FishingLocation, version: FishingSimVersion = FISHING_SIM_VERSION): readonly FishingMode[] {
  if (version >= FISHING_V20) return V19_MODES.filter((mode) => mode !== 'relaxed' || fish.rarity === 'common' || (version === FISHING_V20 && fish.rarity === 'uncommon'));
  const modes: readonly FishingMode[] = FISHING_LOCATIONS[location].modes;
  return fish.modes.filter((mode) => modes.includes(mode));
}

/** Builds the immutable simulation input from a trusted plan. No transport calls this directly. */
export function buildFishingEncounter(
  context: FishingCastContext, depth: number, fish: ProgressionFish, stages: readonly [FishingMode, ...FishingMode[]],
  version: FishingSimVersion = 11,
): FishingEncounter {
  const { equipment, location, environment, seed } = context;
  const rod = Object.hasOwn(RODS, equipment.rod) ? fishingRodStats(equipment.rod, version) : undefined;
  const line = LINES[equipment.line];
  const bait = BAITS[equipment.bait];
  const hook = HOOKS[equipment.hook];
  const mode = stages[0];
  if (!context.sessionId || !context.worldId || !context.anglerId || !equipment.rodInstanceId ||
      !Number.isInteger(seed) || seed < 0 || seed > 0xffffffff ||
      !rod || !line || !bait || !hook || rod.power < line.minimumPower ||
      (version >= FISHING_V20
        ? stages.length > 2 || new Set(stages).size !== stages.length || stages.some((stage) => !getCompatibleModes(fish, location, version).includes(stage))
        : !getCompatibleModes(fish, location, version).includes(mode)) ||
      !['clear', 'rain'].includes(environment.weather) || !['day', 'dusk', 'night'].includes(environment.light) ||
      !['spring', 'summer', 'autumn', 'winter'].includes(environment.season) ||
      !Number.isFinite(depth) || depth < 0 || depth > rod.range ||
      !Number.isFinite(equipment.durability) || equipment.durability <= 0 || equipment.durability > rod.maximum) {
    throw new RangeError('Invalid fishing encounter or loadout');
  }

  const size = createRng(deriveSeed(seed, 'size', fish.sku));
  const sizeT = size.next();
  const sizeCm = Math.round(fish.sizeCm[0] + (fish.sizeCm[1] - fish.sizeCm[0]) * sizeT);
  const weightGrams = Math.round(sizeCm ** 3 * (.008 + .009 * size.next()));
  const strength = clamp(fish.strength * (.77 + .36 * sizeT), .05, 1.2);
  const hookFit = clamp(1 - Math.abs(hook.sizeCm - sizeCm) / Math.max(24, sizeCm + hook.sizeCm), .25);
  const behavior = FISH_BEHAVIORS[fish.behavior];
  const fight = createRng(deriveSeed(seed, 'fight-variant', fish.sku, location));
  const timing = createRng(deriveSeed(seed, 'bite', location, mode));
  const waitTicks = Math.round((version >= FISHING_V20 ? timing.int(120, 246) : timing.int(108, 230)) * bait.speed);
  const biteTicks = Math.round((mode === 'relaxed' ? 2.35 : version >= FISHING_V20 ? 1.9 : 1.72) * FISHING_HZ
    + 21 * rod.sensitivity + 12 * hookFit - 37 * behavior.hook);
  return {
    ...context, depth, mode, stages: [...stages],
    equipment: { ...equipment }, environment: { ...environment }, version,
    fish, sizeCm, weightGrams, strength, initialStamina: .84 + .16 * fight.next(), fightVariant: fight.int(0, 3), hookFit,
    safeWidth: effectiveSafeWidth(fish.rarity, strength, rod.power), waitTicks, biteTicks,
    nibbles: fish.behavior === 'trickster'
      ? [Math.round(waitTicks * .32), Math.round(waitTicks * .75)]
      : [Math.round(waitTicks * .56)],
  };
}
