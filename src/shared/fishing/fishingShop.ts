import type { InventoryCatalogItem } from '../inventory/inventoryTypes';
import { BAITS, HOOKS, LINES, RODS } from './progression/catalog';

const groups = { rod: RODS, line: LINES, hook: HOOKS, bait: BAITS } as const;
export const FISHING_SHOP_LIST = Object.entries(groups).flatMap(([category, group]) =>
  Object.entries(group).map(([sku, gear]): InventoryCatalogItem & { buyPrice: number; shopNote?: string } => ({
    sku, nameVi: gear.name, descriptionVi: 'specialty' in gear
      ? gear.specialty === 'tension' ? 'Cần chuyên Ghìm dây.' : 'Cần chuyên Ghìm hướng.'
      : sku === 'bait_lure' ? 'Ít hấp dẫn cá hiếm.' : 'Trang bị dùng khi câu cá.',
    shopNote: 'specialty' in gear
      ? gear.specialty === 'tension' ? 'Chuyên Ghìm dây' : 'Chuyên Ghìm hướng'
      : undefined,
    purpose: category === 'bait' ? 'ingredient' : 'tool',
    category, tradeable: false, stackLimit: category === 'bait' && sku !== 'bait_lure' ? 99 : 1,
    buyPrice: sku === 'rod_basic' ? 35 : gear.price,
  })),
);
const stock = new Map(FISHING_SHOP_LIST.map((entry) => [entry.sku, entry]));
export const findFishingShopItem = (sku: string) => stock.get(sku);
