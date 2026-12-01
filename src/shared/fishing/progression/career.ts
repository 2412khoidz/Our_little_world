import { PROGRESSION_FISH, type FishingLoadout, type FishingLocation, type FishingMode, type ProgressionFish } from './catalog';

export const FISHING_V20 = 20;
export const FISHING_V21 = 21;

export const FISHING_XP = [0, 30, 60, 115, 180, 260, 350, 470, 600, 750, 920, 1100, 1350, 1650, 2000, 2400, 2850, 3400, 4150, 5000];
export const FISHING_SITE_LEVEL: Readonly<Record<FishingLocation, number>> = { meadow_pond: 1, east_stream: 3, gull_bay: 7 };

export const FISHING_ROD_ECONOMY = {
  rod_basic: { price: 0, level: 1 },
  rod_precision: { price: 250, level: 2 },
  rod_sturdy: { price: 550, level: 4 },
  rod_bamboo: { price: 850, level: 5 },
  rod_heavy: { price: 1_400, level: 7 },
  rod_coastal: { price: 2_000, level: 9 },
  rod_coral: { price: 3_200, level: 12 },
  rod_swift: { price: 3_200, level: 12 },
  rod_deep: { price: 6_000, level: 15 },
  rod_crafted: { price: 8_500, level: 18 },
} as const satisfies Record<FishingLoadout['rod'], { price: number; level: number }>;

export const FISHING_OTHER_ECONOMY = {
  line_basic: { price: 0, replacement: 0, level: 1 },
  line_flexible: { price: 30, replacement: 9, level: 2 },
  line_reinforced: { price: 80, replacement: 15, level: 5 },
  line_heavy: { price: 120, replacement: 22, level: 8 },
  hook_standard: { price: 0, replacement: 0, level: 1 },
  hook_small: { price: 20, replacement: 5, level: 1 },
  hook_large: { price: 70, replacement: 12, level: 4 },
  hook_deep: { price: 180, replacement: 16, level: 7 },
  bait_free_worm: { price: 1, fee: 1, level: 1 },
  bait_insect: { price: 15, fee: 3, level: 2 },
  bait_dough: { price: 20, fee: 3, level: 2 },
  bait_shrimp: { price: 45, fee: 6, level: 4 },
  bait_lure: { price: 80, fee: 4, level: 5 },
  bait_deep: { price: 100, fee: 8, level: 7 },
} as const satisfies Record<FishingLoadout['line' | 'hook' | 'bait'], { price: number; level: number; replacement?: number; fee?: number }>;

export const FISHING_TACKLE_ECONOMY = { ...FISHING_ROD_ECONOMY, ...FISHING_OTHER_ECONOMY };
export type FishingTackleSku = keyof typeof FISHING_TACKLE_ECONOMY;

export interface FishingCareer {
  readonly xp: number;
  readonly modeCatches: Partial<Record<FishingMode, number>>;
  readonly locationCatches: Partial<Record<FishingLocation, number>>;
  readonly licenses: Partial<Record<FishingTackleSku, true>>;
}

export const INITIAL_FISHING_CAREER: FishingCareer = { xp: 0, modeCatches: {}, locationCatches: {}, licenses: {} };
export const fishingLevel = (xp: number) => FISHING_XP.filter((threshold) => xp >= threshold).length;
export const FISHING_LINE_DURABILITY = { line_basic: 18, line_flexible: 24, line_reinforced: 32, line_heavy: 40 } satisfies Record<FishingLoadout['line'], number>;
export const FISHING_HOOK_DURABILITY = { hook_small: 16, hook_standard: 21, hook_large: 27, hook_deep: 34 } satisfies Record<FishingLoadout['hook'], number>;
export function tackleRemaining(current: number, strength: number, rodWear: number, kind: 'line' | 'hook') {
  const use = kind === 'line' ? .32 + strength * .28 + rodWear * .63 : .24 + strength * .23 + rodWear * .48;
  return Math.max(0, Math.round((current - use) * 100) / 100);
}

export const fishingBaitFee = (bait: FishingLoadout['bait']) => FISHING_OTHER_ECONOMY[bait].fee;

export function fishingRepairCost(rod: FishingLoadout['rod'], durability: number, maximum: number) {
  return Math.ceil(Math.max(0, maximum - durability) * FISHING_ROD_ECONOMY[rod].price * .08 / maximum);
}

export function fishingCatchXp(fish: ProgressionFish, mode: FishingMode, stages: number, first: boolean) {
  const base = { common: 5, uncommon: 9, rare: 16, epic: 27, legendary: 45 };
  const rate = { relaxed: .70, tracking: 1.25, tension: 1, underwater: 1.20, precision: 1 };
  return Math.max(1, Math.round(base[fish.rarity] * rate[mode] * (1 + .25 * (stages - 1)))) + (first ? 8 : 0);
}

export function fishingTackleRequirements(
  career: FishingCareer, journal: Readonly<Record<string, { count: number }>>, sku: FishingTackleSku,
) {
  const level = FISHING_TACKLE_ECONOMY[sku].level;
  const checks = [{ met: fishingLevel(career.xp) >= level, label: 'Cấp nghề ' + level }];
  const discovered = PROGRESSION_FISH.filter((fish) => (journal[fish.sku]?.count ?? 0) > 0);
  const epics = discovered.reduce((sum, fish) => sum + (fish.rarity === 'epic' ? journal[fish.sku]!.count : 0), 0);
  if (sku === 'rod_coral' || sku === 'rod_swift') {
    const mode = sku === 'rod_coral' ? 'tension' : 'tracking';
    const caught = career.modeCatches[mode] ?? 0;
    checks.push({ met: caught >= 15, label: (mode === 'tension' ? 'Ghìm dây' : 'Ghìm hướng') + ' ' + caught + '/15 lượt thành công' },
      { met: discovered.some(({ rarity }) => rarity === 'rare' || rarity === 'epic' || rarity === 'legendary'), label: 'Đã bắt cá Hiếm trở lên' });
  }
  if (sku === 'rod_deep' || sku === 'rod_crafted') {
    const [species, epic, bay] = sku === 'rod_deep' ? [7, 1, 5] as const : [9, 3, 10] as const;
    const visits = career.locationCatches.gull_bay ?? 0;
    checks.push({ met: discovered.length >= species, label: 'Sưu tập ' + discovered.length + '/' + species + ' loài' },
      { met: epics >= epic, label: 'Cá Sử thi ' + epics + '/' + epic },
      { met: visits >= bay, label: 'Bắt tại Gull Bay ' + visits + '/' + bay });
  }
  return checks;
}

export interface FishingTackleListing {
  sku: FishingTackleSku;
  owned: boolean;
  price: number;
  fee?: number;
  replacement?: number;
  requirements: ReturnType<typeof fishingTackleRequirements>;
  service: { index: number; stackId: string; durability: number; maximum: number; price: number }[];
  canBuy: boolean;
}
export interface FishingTackleStatus {
  coins: number;
  xp: number;
  level: number;
  items: FishingTackleListing[];
}
