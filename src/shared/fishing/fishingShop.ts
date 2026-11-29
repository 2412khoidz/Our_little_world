import type { InventoryCatalogItem } from '../inventory/inventoryTypes';
import { BAITS, HOOKS, LINES, RODS } from './progression/catalog';

const groups = { rod: RODS, line: LINES, hook: HOOKS, bait: BAITS } as const;
export const FISHING_SHOP_LIST = Object.entries(groups).flatMap(([category, group]) =>
  Object.entries(group).filter(([sku]) => sku !== 'bait_free_worm').map(([sku, gear]): InventoryCatalogItem & { buyPrice: number } => ({
    sku, nameVi: gear.name, descriptionVi: 'Trang bị dùng khi câu cá.',
    purpose: category === 'bait' ? 'ingredient' : 'tool',
    category, tradeable: false, stackLimit: category === 'bait' ? 99 : 1,
    buyPrice: sku === 'rod_basic' ? 35 : gear.price,
  })),
);
const stock = new Map(FISHING_SHOP_LIST.map((entry) => [entry.sku, entry]));
export const findFishingShopItem = (sku: string) => stock.get(sku);
