import { CANONICAL_FISH_CATALOG, type CanonicalFishSpec } from '../../donor/fishing/canonicalFishRegistry';
import { DONOR_FISHING_SPOTS, type DonorFishingSpotId } from '../../donor/donorFishingSpots';

export type FishingMode = 'relaxed' | 'precision' | 'tracking' | 'tension' | 'underwater';
export type FishingLocation = DonorFishingSpotId;
export type FishBehavior = 'calm' | 'zigzag' | 'dart' | 'tank' | 'diver' | 'burst' | 'trickster' | 'legendary';

export const FISHING_LOCATIONS = {
  meadow_pond: { label: DONOR_FISHING_SPOTS.meadow_pond.labelVi, biome: 'pond', modes: ['relaxed', 'precision', 'tracking'], current: 0.05 },
  east_stream: { label: DONOR_FISHING_SPOTS.east_stream.labelVi, biome: 'stream', modes: ['tracking', 'tension'], current: 0.23 },
  gull_bay: { label: DONOR_FISHING_SPOTS.gull_bay.labelVi, biome: 'coast', modes: ['tension', 'underwater'], current: 0.14 },
} as const satisfies Record<FishingLocation, { label: string; biome: string; modes: readonly FishingMode[]; current: number }>;

interface BehaviorStats {
  speed: number;
  acceleration: number;
  burst: number;
  frequency: number;
  turn: number;
  hook: number;
}

export const FISH_BEHAVIORS = {
  calm: { speed: .14, acceleration: .32, burst: .20, frequency: .33, turn: .16, hook: .10 },
  zigzag: { speed: .24, acceleration: .72, burst: .55, frequency: .83, turn: .88, hook: .38 },
  dart: { speed: .34, acceleration: .98, burst: .72, frequency: .77, turn: .58, hook: .28 },
  tank: { speed: .12, acceleration: .29, burst: .57, frequency: .38, turn: .10, hook: .37 },
  diver: { speed: .25, acceleration: .65, burst: .82, frequency: .62, turn: .34, hook: .55 },
  burst: { speed: .36, acceleration: .84, burst: .96, frequency: .68, turn: .48, hook: .65 },
  trickster: { speed: .23, acceleration: .70, burst: .49, frequency: .78, turn: .68, hook: .78 },
  legendary: { speed: .39, acceleration: .94, burst: 1, frequency: .84, turn: .72, hook: .93 },
} as const satisfies Record<FishBehavior, BehaviorStats>;

interface FishProfile {
  readonly behavior: FishBehavior;
  readonly strength: number;
  readonly stamina: number;
  readonly depth: number;
  readonly sizeCm: readonly [number, number];
  readonly habitat: readonly FishingLocation[];
  readonly modes: readonly FishingMode[];
  readonly flavor: BaitFlavor;
  readonly preference?: 'rain' | 'dusk' | 'spring' | 'summer' | 'autumn';
  /** Independent variation for species that share a behavior. */
  readonly pace: number;
}

type BaitFlavor = 'worm' | 'insect' | 'dough' | 'shrimp' | 'lure' | 'deep';
const profiles: Readonly<Record<string, FishProfile>> = {
  carp_pond: { behavior: 'calm', strength: .18, stamina: .26, depth: .25, sizeCm: [22, 60], habitat: ['meadow_pond'], modes: ['relaxed', 'precision', 'tracking'], flavor: 'dough', pace: .85 },
  fish_minnow: { behavior: 'dart', strength: .09, stamina: .12, depth: .16, sizeCm: [4, 11], habitat: ['meadow_pond', 'east_stream', 'gull_bay'], modes: ['relaxed', 'precision', 'tracking', 'tension', 'underwater'], flavor: 'worm', pace: .76 },
  fish_catfish: { behavior: 'tank', strength: .66, stamina: .72, depth: .48, sizeCm: [32, 77], habitat: ['meadow_pond', 'east_stream'], modes: ['precision', 'tracking', 'tension'], flavor: 'worm', preference: 'rain', pace: .87 },
  fish_bass: { behavior: 'zigzag', strength: .38, stamina: .47, depth: .34, sizeCm: [19, 49], habitat: ['meadow_pond', 'east_stream', 'gull_bay'], modes: ['relaxed', 'precision', 'tracking', 'tension', 'underwater'], flavor: 'lure', preference: 'summer', pace: 1.02 },
  donor_trout_stream: { behavior: 'dart', strength: .42, stamina: .51, depth: .37, sizeCm: [18, 43], habitat: ['east_stream'], modes: ['tracking', 'tension'], flavor: 'insect', preference: 'spring', pace: 1.20 },
  koi_pastel: { behavior: 'trickster', strength: .37, stamina: .48, depth: .29, sizeCm: [25, 52], habitat: ['meadow_pond'], modes: ['precision', 'tracking'], flavor: 'dough', preference: 'dusk', pace: .87 },
  lotus_trout: { behavior: 'diver', strength: .58, stamina: .57, depth: .48, sizeCm: [26, 62], habitat: ['meadow_pond', 'east_stream'], modes: ['precision', 'tracking', 'tension'], flavor: 'shrimp', preference: 'rain', pace: .92 },
  fish_pike: { behavior: 'burst', strength: .83, stamina: .70, depth: .57, sizeCm: [47, 105], habitat: ['east_stream'], modes: ['tracking', 'tension'], flavor: 'lure', preference: 'autumn', pace: 1.01 },
  fish_puffer: { behavior: 'trickster', strength: .48, stamina: .52, depth: .48, sizeCm: [13, 40], habitat: ['gull_bay'], modes: ['tension', 'underwater'], flavor: 'shrimp', pace: .68 },
  fish_swordfish: { behavior: 'diver', strength: .98, stamina: .92, depth: .77, sizeCm: [85, 155], habitat: ['gull_bay'], modes: ['tension', 'underwater'], flavor: 'deep', preference: 'autumn', pace: 1.25 },
  fish_golden_koi: { behavior: 'legendary', strength: .95, stamina: 1, depth: .70, sizeCm: [60, 100], habitat: ['gull_bay'], modes: ['tension', 'underwater'], flavor: 'dough', preference: 'dusk', pace: 1.10 },
};

export type ProgressionFish = CanonicalFishSpec & FishProfile;
export const PROGRESSION_FISH: readonly ProgressionFish[] = CANONICAL_FISH_CATALOG.map((fish) => {
  const profile = profiles[fish.sku];
  if (!profile) throw new Error('Missing fishing behavior for ' + fish.sku);
  return { ...fish, ...profile };
});

interface RodStats {
  name: string;
  power: number;
  control: number;
  reelSpeed: number;
  maximum: number;
  flex: number;
  range: number;
  sensitivity: number;
  luck: number;
  price: number;
  rank: number;
  specialty?: 'tracking' | 'tension';
}

export const RODS = {
  rod_basic: { name: 'Cần câu gỗ', power: .22, control: .43, reelSpeed: .77, maximum: 80, flex: .35, range: .43, sensitivity: .45, luck: 0, price: 0, rank: 1 },
  rod_precision: { name: 'Cần ngọn nhẹ', power: .28, control: .94, reelSpeed: .89, maximum: 77, flex: .53, range: .55, sensitivity: .91, luck: .03, price: 185, rank: 3 },
  rod_sturdy: { name: 'Cần câu chắc tay', power: .49, control: .62, reelSpeed: .88, maximum: 135, flex: .66, range: .61, sensitivity: .52, luck: .01, price: 270, rank: 5 },
  rod_bamboo: { name: 'Cần câu trúc', power: .43, control: .77, reelSpeed: 1.04, maximum: 104, flex: .87, range: .62, sensitivity: .72, luck: .07, price: 340, rank: 6 },
  rod_heavy: { name: 'Cần tải nặng', power: .86, control: .44, reelSpeed: .83, maximum: 165, flex: .42, range: .72, sensitivity: .38, luck: .02, price: 490, rank: 8 },
  rod_coastal: { name: 'Cần quăng xa', power: .63, control: .72, reelSpeed: 1.11, maximum: 114, flex: .64, range: .96, sensitivity: .57, luck: .05, price: 620, rank: 10 },
  rod_deep: { name: 'Cần nước sâu', power: .94, control: .61, reelSpeed: 1.17, maximum: 148, flex: .73, range: .87, sensitivity: .68, luck: .04, price: 870, rank: 13 },
  rod_crafted: { name: 'Cần ghép thủ công', power: .86, control: .82, reelSpeed: 1.08, maximum: 128, flex: .91, range: .82, sensitivity: .79, luck: .10, price: 1150, rank: 17 },
  rod_coral: { name: 'Cần rạn san hô', power: .87, control: .51, reelSpeed: .92, maximum: 154, flex: .72, range: .83, sensitivity: .52, luck: .03, price: 870, rank: 13, specialty: 'tension' },
  rod_swift: { name: 'Cần lướt sóng', power: .67, control: .91, reelSpeed: 1.12, maximum: 99, flex: .68, range: .96, sensitivity: .82, luck: .05, price: 870, rank: 13, specialty: 'tracking' },
} as const satisfies Record<string, RodStats>;

export const LINES = {
  line_basic: { name: 'Dây thường', capacity: .91, elastic: .23, wear: .42, price: 4, minimumPower: 0 },
  line_flexible: { name: 'Dây đàn hồi', capacity: 1.02, elastic: .82, wear: .58, price: 9, minimumPower: 0 },
  line_reinforced: { name: 'Dây gia cường', capacity: 1.14, elastic: .47, wear: .79, price: 15, minimumPower: .35 },
  line_heavy: { name: 'Dây tải nặng', capacity: 1.23, elastic: .31, wear: .92, price: 22, minimumPower: .60 },
} as const;

export const HOOKS = {
  hook_small: { name: 'Lưỡi cá nhỏ', sizeCm: 18, grip: .46, reach: .13, price: 5 },
  hook_standard: { name: 'Lưỡi thường', sizeCm: 44, grip: .61, reach: .27, price: 7 },
  hook_large: { name: 'Lưỡi cá lớn', sizeCm: 93, grip: .86, reach: .51, price: 12 },
  hook_deep: { name: 'Lưỡi nước sâu', sizeCm: 74, grip: .77, reach: .94, price: 16 },
} as const;

export const BAITS = {
  bait_free_worm: { name: 'Mồi giun', flavor: 'worm', speed: 1, price: 1, consumable: false },
  bait_insect: { name: 'Mồi côn trùng', flavor: 'insect', speed: .89, price: 3, consumable: true },
  bait_dough: { name: 'Mồi bột', flavor: 'dough', speed: .95, price: 3, consumable: true },
  bait_shrimp: { name: 'Mồi tép', flavor: 'shrimp', speed: .91, price: 6, consumable: true },
  bait_lure: { name: 'Mồi giả', flavor: 'lure', speed: 1.08, price: 16, consumable: false },
  bait_deep: { name: 'Mồi nước sâu', flavor: 'deep', speed: .90, price: 8, consumable: true },
} as const satisfies Record<string, { name: string; flavor: BaitFlavor; speed: number; price: number; consumable: boolean }>;

export interface FishingLoadout {
  readonly rod: keyof typeof RODS;
  readonly line: keyof typeof LINES;
  readonly hook: keyof typeof HOOKS;
  readonly bait: keyof typeof BAITS;
  readonly rodInstanceId: string;
  readonly durability: number;
}

export const STARTER_LOADOUT: FishingLoadout = {
  rod: 'rod_basic',
  line: 'line_basic',
  hook: 'hook_standard',
  bait: 'bait_free_worm',
  rodInstanceId: 'starter-demo',
  durability: RODS.rod_basic.maximum,
};
