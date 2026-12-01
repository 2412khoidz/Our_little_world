import type { FishBehavior, FishingLocation, FishingMode, ProgressionFish } from './catalog';
import { FISHING_V20, FISHING_V21, V19_ARCHETYPE_WEIGHTS, V19_FOLLOW_UP, V19_RARITY_MODE_WEIGHTS, V19_SECOND_PHASE_CHANCE, V19_SPECIES_WEIGHTS } from './balanceV19';
import type { FishingEnvironment, FishingSimVersion } from './encounter';
import { getCompatibleModes } from './encounter';
import { createRng, deriveSeed } from '../../rng';

type ModeWeights = Readonly<Partial<Record<FishingMode, number>>>;

const ARCHETYPE_MODES: Readonly<Record<FishBehavior, ModeWeights>> = {
  calm: { relaxed: 8, precision: 3, tracking: 1, underwater: 4 },
  zigzag: { relaxed: 1, precision: 3, tracking: 7, tension: 4, underwater: 3 },
  dart: { relaxed: 4, precision: 2, tracking: 7, tension: 2, underwater: 5 },
  tank: { precision: 2, tracking: 2, tension: 9, underwater: 2 },
  diver: { precision: 2, tracking: 5, tension: 9, underwater: 8 },
  burst: { precision: 2, tracking: 7, tension: 8, underwater: 2 },
  trickster: { relaxed: 1, precision: 7, tracking: 5, tension: 4, underwater: 6 },
  legendary: { precision: 2, tracking: 5, tension: 10, underwater: 3 },
};
const SPECIES_MODES: Readonly<Record<string, ModeWeights>> = {
  carp_pond: { relaxed: 1.6 },
  fish_minnow: { relaxed: 1.5, underwater: 1.4 },
  fish_catfish: { tension: 1.8 },
  fish_bass: { tracking: 1.5 },
  donor_trout_stream: { tracking: 1.8 },
  koi_pastel: { precision: 1.6 },
  lotus_trout: { tension: 1.4 },
  fish_pike: { tension: 1.6 },
  fish_puffer: { underwater: 1.6 },
  fish_swordfish: { tension: 1.45 },
  fish_golden_koi: { tension: 1.55 },
};
const RARITY_MODES = {
  common: { relaxed: 1.5, tension: .70 },
  uncommon: {},
  rare: { tracking: 1.25, tension: 1.3 },
  epic: { tracking: 1.2, tension: 1.28, underwater: 1.2 },
  legendary: { tension: 1.48, underwater: .8 },
} as const satisfies Record<ProgressionFish['rarity'], ModeWeights>;
const COMPLEXITY_CHANCE = { common: 0, uncommon: .06, rare: .36, epic: .59, legendary: .92 };

const FOLLOW_UP = {
  meadow_pond: { precision: 'tracking', tracking: 'precision' },
  east_stream: { tracking: 'tension', tension: 'tracking' },
  gull_bay: { underwater: 'tension', tension: 'precision' },
} as const satisfies Record<FishingLocation, Partial<Record<FishingMode, FishingMode>>>;

export function getFishingModeWeights(fish: ProgressionFish, location: FishingLocation, environment: FishingEnvironment, version: FishingSimVersion = 11) {
  const rarity: ModeWeights = (version >= FISHING_V20 ? V19_RARITY_MODE_WEIGHTS : RARITY_MODES)[fish.rarity];
  const archetype = version >= FISHING_V20 ? V19_ARCHETYPE_WEIGHTS : ARCHETYPE_MODES;
  const species = version >= FISHING_V20 ? V19_SPECIES_WEIGHTS : SPECIES_MODES;
  return getCompatibleModes(fish, location, version).map((mode) => {
    const weather = environment.weather === 'rain' && mode === 'tension' ? 1.2 : 1;
    const light = environment.light === 'night' && mode === 'underwater' ? .82 : 1;
    const habitat = version >= FISHING_V21
      ? (location === 'east_stream' ? ({ relaxed: .25, precision: 1, tracking: 1.7, tension: 1.35, underwater: .85 })[mode]
        : location === 'meadow_pond' ? ({ relaxed: 2.35, precision: 1, tracking: .80, tension: .66, underwater: .91 })[mode] : 1)
      : location === 'east_stream' && mode === 'tracking' ? 1.17 : 1;
    return { value: mode, weight: (archetype[fish.behavior][mode] ?? 1) * (species[fish.sku]?.[mode] ?? 1)
      * (rarity[mode] ?? 1) * weather * light * habitat };
  });
}

export function compatibleFishingFollowUp(location: FishingLocation, first: FishingMode): FishingMode | undefined {
  const transitions: Readonly<Partial<Record<FishingMode, FishingMode>>> = FOLLOW_UP[location];
  return transitions[first];
}

export function chooseFishingStages(
  fish: ProgressionFish, location: FishingLocation, environment: FishingEnvironment, seed: number, version: FishingSimVersion = 11,
): readonly [FishingMode, ...FishingMode[]] {
  const rng = createRng(deriveSeed(seed, 'mode-profile', fish.sku, location));
  const first = rng.weighted(getFishingModeWeights(fish, location, environment, version));
  const followUp = version >= FISHING_V20 ? V19_FOLLOW_UP[location][first] : compatibleFishingFollowUp(location, first);
  const canFollow = followUp && (version < FISHING_V20 || getCompatibleModes(fish, location, version).includes(followUp));
  const chance = (version >= FISHING_V20 ? V19_SECOND_PHASE_CHANCE : COMPLEXITY_CHANCE)[fish.rarity];
  return canFollow && rng.chance(chance) ? [first, followUp] : [first];
}
