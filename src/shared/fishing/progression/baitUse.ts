import { BAITS, type FishingLoadout } from './catalog';

export const FISHING_LURE_USES = 4;

export function fishingBaitCharge(bait: FishingLoadout['bait'], version: number): {
  baitUnits: 0 | 1;
  baitWear?: 1;
} {
  if (version >= 11 && bait === 'bait_lure') return { baitUnits: 0, baitWear: 1 };
  return { baitUnits: version >= 11 || BAITS[bait].consumable ? 1 : 0 };
}
