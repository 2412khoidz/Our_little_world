import { RODS, type FishingMode, type FishingLocation, type ProgressionFish } from './catalog';

import { FISHING_V20, FISHING_V21 } from './career';

export { FISHING_V20, FISHING_V21 };

export const POND_STREAM_WEIGHT = {
  meadow_pond: { carp_pond: 2.35, fish_minnow: 1.05, fish_catfish: .65, fish_bass: .60 },
  east_stream: { donor_trout_stream: 2.8, fish_catfish: 1.55, fish_minnow: .48, fish_bass: .82 },
  gull_bay: {},
} as const satisfies Record<FishingLocation, Readonly<Record<string, number>>>;
export const V19_MODES = ['relaxed', 'tracking', 'tension', 'underwater'] as const satisfies readonly FishingMode[];
type V19Mode = typeof V19_MODES[number];
type ModeWeights = Readonly<Partial<Record<FishingMode, number>>>;

export function fishingRodStats(id: keyof typeof RODS, version: number) {
  const rod = RODS[id];
  return version >= FISHING_V20 && id === 'rod_deep' ? { ...rod, reelSpeed: 1.06 } : rod;
}

export const V19_RARITY_WEIGHTS = {
  "common": 65,
  "uncommon": 30,
  "rare": 9,
  "epic": 2.25,
  "legendary": 0.2
};

export const V19_ARCHETYPE_WEIGHTS : Readonly<Record<ProgressionFish["behavior"], ModeWeights>> = {
  "calm": {
    "relaxed": 8,
    "tracking": 1.9,
    "underwater": 4
  },
  "zigzag": {
    "relaxed": 1,
    "tracking": 7.9,
    "tension": 4,
    "underwater": 3
  },
  "dart": {
    "relaxed": 4,
    "tracking": 7.6,
    "tension": 2,
    "underwater": 5
  },
  "tank": {
    "tracking": 2.6,
    "tension": 9,
    "underwater": 2
  },
  "diver": {
    "tracking": 5.6,
    "tension": 9,
    "underwater": 8
  },
  "burst": {
    "tracking": 7.6,
    "tension": 8,
    "underwater": 2
  },
  "trickster": {
    "relaxed": 1,
    "tracking": 7.1,
    "tension": 4,
    "underwater": 6
  },
  "legendary": {
    "tracking": 5.6,
    "tension": 10,
    "underwater": 3
  }
};

export const V19_SPECIES_WEIGHTS : Readonly<Record<string, ModeWeights>> = {
  "carp_pond": {
    "relaxed": 1.6
  },
  "fish_minnow": {
    "relaxed": 1.5,
    "underwater": 1.4
  },
  "fish_catfish": {
    "tension": 1.8
  },
  "fish_bass": {
    "tracking": 1.5
  },
  "donor_trout_stream": {
    "tracking": 1.8
  },
  "koi_pastel": {
    "tracking": 1.48
  },
  "lotus_trout": {
    "tension": 1.4
  },
  "fish_pike": {
    "tension": 1.6
  },
  "fish_puffer": {
    "underwater": 1.6
  },
  "fish_swordfish": {
    "tension": 1.45
  },
  "fish_golden_koi": {
    "tension": 1.55
  }
};

export const V19_RARITY_MODE_WEIGHTS : Readonly<Record<ProgressionFish["rarity"], ModeWeights>> = {
  "common": {
    "relaxed": 1.5,
    "tension": 0.7
  },
  "uncommon": {},
  "rare": {
    "tracking": 1.25,
    "tension": 1.3
  },
  "epic": {
    "tracking": 1.2,
    "tension": 1.28,
    "underwater": 1.2
  },
  "legendary": {
    "tension": 1.48,
    "underwater": 0.8
  }
};

export const V19_SECOND_PHASE_CHANCE = {
  "common": 0,
  "uncommon": 0.03,
  "rare": 0.2,
  "epic": 0.37,
  "legendary": 0.62
};

export const V19_FOLLOW_UP : Readonly<Record<FishingLocation, Partial<Record<FishingMode, V19Mode>>>> = {
  "meadow_pond": {
    "tracking": "tension",
    "tension": "tracking",
    "underwater": "tracking"
  },
  "east_stream": {
    "tracking": "tension",
    "tension": "tracking",
    "underwater": "tension"
  },
  "gull_bay": {
    "underwater": "tension",
    "tension": "tracking",
    "tracking": "tension"
  }
};

export function v19CatchPoints(fish: ProgressionFish, sizeCm: number, stages: readonly FishingMode[]): number {
  const weights: Record<FishingMode, number> = { relaxed: .85, precision: 1, tracking: 1.55, tension: 1.68, underwater: 1.65 };
  const size = Math.max(0, Math.min(1, (sizeCm - fish.sizeCm[0]) / Math.max(1, fish.sizeCm[1] - fish.sizeCm[0])));
  const weight = weights[stages[0] ?? 'relaxed'] + stages.slice(1).reduce((sum, mode) => sum + .68 * weights[mode], 0);
  return Math.max(1, Math.round(fish.sellPrice * weight * (.93 + .15 * size)));
}
