import { FISHING_V20, fishingRodStats } from './balanceV19';
import { HOOKS, LINES, type FishingLoadout, type ProgressionFish } from './catalog';

const improvement = (value: number, starter: number, maximum: number) =>
  Math.sqrt(Math.min(1, Math.max(0, (value - starter) / (maximum - starter))));

export function fishingTackleProgress(equipment: FishingLoadout, version = 11): number {
  const rod = fishingRodStats(equipment.rod, version);
  const line = LINES[equipment.line];
  const hook = HOOKS[equipment.hook];
  const rodProgress = .60 * improvement(rod.power, .22, .94)
    + .26 * improvement(rod.range, .43, .96) + .14 * improvement(rod.control, .43, .94);
  return .74 * rodProgress + .12 * improvement(line.capacity, .91, 1.23)
    + .08 * improvement(hook.grip, .61, .86) + .06 * improvement(hook.reach, .27, .94);
}

export function fishingV11RarityWeight(fish: ProgressionFish, tackleProgress: number, version = 11): number {
  if (version === FISHING_V20) {
    if (fish.rarity === 'common') return Math.max(.60, 1 - .36 * Math.sqrt(tackleProgress));
    const gain = { uncommon: .60, rare: 1.7, epic: fish.sku === 'fish_swordfish' ? 1.65 : 1.7, legendary: 2 };
    return 1 + gain[fish.rarity] * tackleProgress;
  }
  switch (fish.rarity) {
    case 'common': return Math.max(.18, 1 - .96 * Math.sqrt(tackleProgress));
    case 'uncommon': return 1 + .60 * tackleProgress;
    case 'rare': return 1 + 7 * tackleProgress;
    // A dedicated deep-water kit can qualify for swordfish without saturating the bay pool.
    case 'epic': return 1 + (fish.sku === 'fish_swordfish' ? 2.5 : 12) * tackleProgress;
    case 'legendary': return 1 + 6 * tackleProgress;
  }
}
