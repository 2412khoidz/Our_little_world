import { BAITS, HOOKS, LINES, RODS } from '../../shared/fishing/progression/catalog';

export type FishingSlot = { index: number; stackId: string };
export type EquipmentItem = FishingSlot & {
  sku: string; qty: number; durability?: number; reserved: boolean; protected: boolean;
};
const gearCatalogs = { rod: RODS, line: LINES, hook: HOOKS, bait: BAITS } as const;
export type GearKind = keyof typeof gearCatalogs;
export const gearLabels = { rod: 'Cần câu', line: 'Dây câu', hook: 'Lưỡi câu', bait: 'Mồi câu' };
export const FREE_WORM: EquipmentItem = {
  index: -1, stackId: 'free-worm', sku: 'bait_free_worm', qty: 1, reserved: false, protected: false,
};
export const gearKinds = Object.keys(gearCatalogs) as GearKind[];

export function gearOptions(kind: GearKind, items: readonly EquipmentItem[]) {
  const owned = items.filter((item) => Object.hasOwn(gearCatalogs[kind], item.sku));
  return kind === 'bait' && !owned.some((item) => item.sku === FREE_WORM.sku && !item.reserved)
    ? [FREE_WORM, ...owned] : owned;
}

function toPercent(value: number) { return Math.round(value * 100) + '%'; }

export function describeGear(item: EquipmentItem) {
  const rod = RODS[item.sku as keyof typeof RODS];
  if (rod) {
    const durability = item.durability ?? rod.maximum;
    return { name: rod.name, stats: `Độ bền ${Number(durability.toFixed(2))}/${rod.maximum} · Lực ${toPercent(rod.power)} · Kiểm soát ${toPercent(rod.control)}` };
  }
  const line = LINES[item.sku as keyof typeof LINES];
  if (line) return { name: line.name, stats: `Chịu lực ${toPercent(line.capacity)} · Đàn hồi ${toPercent(line.elastic)}` };
  const hook = HOOKS[item.sku as keyof typeof HOOKS];
  if (hook) return { name: hook.name, stats: `Cỡ cá ${hook.sizeCm} cm · Bám ${toPercent(hook.grip)}` };
  const bait = BAITS[item.sku as keyof typeof BAITS];
  return { name: bait.name, stats: `Tốc độ ${toPercent(bait.speed)} · ${bait.consumable ? 'Dùng 1 mồi/lượt' : 'Tái sử dụng'}` };
}

export function gearUnavailable(item: EquipmentItem, rod?: EquipmentItem): string | undefined {
  if (item.reserved) return 'Đang được giữ';
  const rodStats = RODS[item.sku as keyof typeof RODS];
  if (rodStats) {
    const durability = item.durability ?? rodStats.maximum;
    if (item.qty !== 1 || !Number.isFinite(durability) || durability <= 0 || durability > rodStats.maximum) return 'Cần không dùng được';
  }
  const bait = BAITS[item.sku as keyof typeof BAITS];
  if (bait?.consumable && item.protected) return 'Mồi đang khóa hoặc yêu thích';
  const line = LINES[item.sku as keyof typeof LINES];
  if (line && rod && RODS[rod.sku as keyof typeof RODS].power < line.minimumPower) return 'Cần câu chưa đủ lực';
}
