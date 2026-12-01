import type { ItemQualityTier } from '../../shared/inventory/inventoryTypes';
import { FISHING_ROD_ECONOMY, fishingBaitFee } from '../../shared/fishing/progression/career';
import { fishingRodStats, FISHING_V20 } from '../../shared/fishing/progression/balanceV19';
import { FISHING_LURE_USES } from '../../shared/fishing/progression/baitUse';
import { BAITS, HOOKS, LINES, RODS } from '../../shared/fishing/progression/catalog';

export type FishingSlot = { index: number; stackId: string };
export type EquipmentItem = FishingSlot & {
  sku: string; qty: number; quality: ItemQualityTier; durability?: number; reserved: boolean; protected: boolean;
};
const gearCatalogs = { rod: RODS, line: LINES, hook: HOOKS, bait: BAITS } as const;
export type GearKind = keyof typeof gearCatalogs;
export const gearLabels = { rod: 'Cần câu', line: 'Dây câu', hook: 'Lưỡi câu', bait: 'Mồi câu' };
export const gearKinds = Object.keys(gearCatalogs) as GearKind[];

const qualityOrder = { normal: 0, silver: 1, gold: 2 } as const;

function gearGrade(kind: GearKind, sku: string): number {
  if (kind === 'rod') return FISHING_ROD_ECONOMY[sku as keyof typeof RODS].level;
  if (kind === 'line') return LINES[sku as keyof typeof LINES].price;
  if (kind === 'hook') return HOOKS[sku as keyof typeof HOOKS].price;
  return sku === 'bait_lure' ? 2 : BAITS[sku as keyof typeof BAITS].price;
}

function gearCondition(item: EquipmentItem): number {
  const rod = RODS[item.sku as keyof typeof RODS];
  if (rod) return (item.durability ?? rod.maximum) / rod.maximum;
  return item.sku === 'bait_lure' ? (item.durability ?? FISHING_LURE_USES) / FISHING_LURE_USES : 1;
}

export function gearOptions(kind: GearKind, items: readonly EquipmentItem[]) {
  return items.filter((item) => Object.hasOwn(gearCatalogs[kind], item.sku))
    .sort((a, b) => qualityOrder[b.quality] - qualityOrder[a.quality]
      || gearGrade(kind, b.sku) - gearGrade(kind, a.sku)
      || gearCondition(b) - gearCondition(a)
      || a.index - b.index);
}

export function chooseGear(options: readonly EquipmentItem[], preferred?: string, rod?: EquipmentItem) {
  const usable = options.filter((item) => !gearUnavailable(item, rod));
  return usable.find(({ stackId }) => stackId === preferred) ?? usable[0];
}

function toPercent(value: number) { return Math.round(value * 100) + '%'; }

export function describeGear(item: EquipmentItem) {
  const rod = RODS[item.sku as keyof typeof RODS];
  const quality = item.quality === 'gold' ? 'Vàng' : item.quality === 'silver' ? 'Bạc' : undefined;
  if (rod) {
    const durability = item.durability ?? rod.maximum;
    const specialty = item.sku === 'rod_coral' ? 'Chuyên Ghìm dây' : item.sku === 'rod_swift' ? 'Chuyên Ghìm hướng' : undefined;
    return { name: rod.name, quality, specialty, stats: `Độ bền ${Number(durability.toFixed(2))}/${rod.maximum} · Lực ${toPercent(rod.power)} · Kiểm soát ${toPercent(rod.control)} · Thu ×${fishingRodStats(item.sku as keyof typeof RODS, FISHING_V20).reelSpeed.toLocaleString('vi')} · Tầm ${toPercent(fishingRodStats(item.sku as keyof typeof RODS, FISHING_V20).range)}` };
  }
  const line = LINES[item.sku as keyof typeof LINES];
  if (line) return { name: line.name, quality, stats: `Chịu lực ${toPercent(line.capacity)} · Đàn hồi ${toPercent(line.elastic)}` };
  const hook = HOOKS[item.sku as keyof typeof HOOKS];
  if (hook) return { name: hook.name, quality, stats: `Cỡ cá ${hook.sizeCm} cm · Bám ${toPercent(hook.grip)}` };
  const bait = BAITS[item.sku as keyof typeof BAITS];
  const stats = item.index < 0 ? fishingBaitFee(item.sku as keyof typeof BAITS) + ' xu/lượt' : item.sku === 'bait_lure' ? `Còn ${item.durability ?? FISHING_LURE_USES}/${FISHING_LURE_USES} lượt` : 'Dùng 1 mồi/lượt';
  return { name: bait.name, quality, stats, specialty: item.sku === 'bait_lure' ? 'Ít hấp dẫn cá hiếm' : undefined };
}

export function gearUnavailable(item: EquipmentItem, rod?: EquipmentItem): string | undefined {
  if (item.reserved) return 'Đang được giữ';
  if (item.qty < 1) return 'Hết đồ câu';
  const rodStats = RODS[item.sku as keyof typeof RODS];
  if (rodStats) {
    const durability = item.durability ?? rodStats.maximum;
    if (item.qty !== 1 || !Number.isFinite(durability) || durability <= 0 || durability > rodStats.maximum) return 'Cần không dùng được';
  }
  if (Object.hasOwn(BAITS, item.sku) && item.protected) return 'Mồi đang khóa hoặc yêu thích';
  if (item.sku === 'bait_lure') {
    const uses = item.durability ?? FISHING_LURE_USES;
    if (item.qty !== 1 || !Number.isInteger(uses) || uses < 1 || uses > FISHING_LURE_USES) return 'Mồi giả không dùng được';
  }
  const line = LINES[item.sku as keyof typeof LINES];
  if (line && rod && RODS[rod.sku as keyof typeof RODS].power < line.minimumPower) return 'Cần câu chưa đủ lực';
}
