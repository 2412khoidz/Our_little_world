import { BAITS, HOOKS, LINES, RODS, type FishingLoadout, type FishingMode, type ProgressionFish } from './catalog';

import { fishingRodStats } from './balanceV19';

export const FISHING_V9 = {
  trackingWidthScale: 1.16,
  tensionWidthScale: 1.16,
  trackingWidthFloor: .048,
  tensionWidthFloor: .049,
  warningRisk: .48,
  relaxedBiteRetryTicks: 54,
  relaxedResetTicks: 42,
  stageSeconds: { relaxed: 3, precision: 12, tracking: 24, tension: 34, underwater: 26 } satisfies Record<FishingMode, number>,
} as const;

type Eligibility = Readonly<{
  power: number;
  range?: number;
  line?: number;
  grip?: number;
  reach?: number;
  bait?: readonly FishingLoadout['bait'][];
}>;

export const FISHING_V9_ELIGIBILITY: Readonly<Record<string, Eligibility>> = {
  koi_pastel: { power: .40, grip: .60 },
  lotus_trout: { power: .43, range: .58, bait: ['bait_shrimp', 'bait_insect', 'bait_lure'] },
  fish_pike: { power: .48, line: 1.02, grip: .60 },
  fish_puffer: { power: .49, range: .60, reach: .50, bait: ['bait_shrimp', 'bait_lure', 'bait_deep'] },
  fish_swordfish: { power: .63, range: .84, line: 1.14, grip: .75, bait: ['bait_deep', 'bait_lure'] },
  fish_golden_koi: { power: .85, range: .80, line: 1.14, reach: .85, bait: ['bait_dough', 'bait_deep'] },
};

/** Habitat and compatible modes are applied by the caller before checking tackle. */
export type FishingTackle = Pick<FishingLoadout, 'rod' | 'line' | 'hook' | 'bait'>;

export function fishingTackleEligible(fish: ProgressionFish, equipment: FishingTackle, version = 9): boolean {
  if (fish.rarity === 'common' || fish.rarity === 'uncommon') return true;
  const rule = FISHING_V9_ELIGIBILITY[fish.sku];
  if (!rule) return false;
  const rod = fishingRodStats(equipment.rod, version);
  const line = LINES[equipment.line];
  const hook = HOOKS[equipment.hook];
  return rod.power >= rule.power && rod.range >= (rule.range ?? 0) && line.capacity >= (rule.line ?? 0)
    && hook.grip >= (rule.grip ?? 0) && hook.reach >= (rule.reach ?? 0)
    && (!rule.bait || rule.bait.includes(equipment.bait)
      || (version >= 11 && fish.sku === 'fish_puffer' && equipment.bait === 'bait_dough'));
}

export function fishingTackleWeight(fish: ProgressionFish, equipment: FishingLoadout, version = 9): number {
  const hook = HOOKS[equipment.hook];
  const rod = RODS[equipment.rod];
  const size = (fish.sizeCm[0] + fish.sizeCm[1]) / 2;
  const fit = 1 - Math.abs(hook.sizeCm - size) / (hook.sizeCm + size);
  const bait = BAITS[equipment.bait];
  let flavor = bait.flavor === fish.flavor ? (equipment.bait === 'bait_free_worm' ? 1.35 : 2.25)
    : equipment.bait === 'bait_lure' && fish.behavior === 'dart' ? 1.25 : 1;
  if (version >= 11 && equipment.bait === 'bait_lure') {
    const special = fish.rarity !== 'common' && fish.rarity !== 'uncommon';
    flavor = (fish.flavor === 'lure' ? 1.55 : 1) * (special ? .56 : 1);
  }
  if (version >= 11 && fish.sku === 'fish_puffer' && equipment.bait === 'bait_dough') flavor = 1.28;
  return flavor * (.82 + .24 * fit) * (fish.rarity === 'common' ? 1 : 1 + rod.luck);
}
