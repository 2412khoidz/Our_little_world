import type { InventoryCatalogItem } from '../inventory/inventoryTypes';
import { BAITS, HOOKS, LINES, RODS } from './progression/catalog';

const groups = { rod: RODS, line: LINES, hook: HOOKS, bait: BAITS } as const;
export const FISHING_SHOP_LIST = Object.entries(groups).flatMap(([category, group]) =>
  Object.entries(group).map(([sku, gear]): InventoryCatalogItem & { buyPrice: number; shopNote?: string } => ({
    sku, nameVi: gear.name, descriptionVi: 'specialty' in gear
      ? gear.specialty === 'tension' ? 'Vùng an toàn rộng hơn khi ghìm dây.' : 'Vùng bắt rộng hơn khi bám theo cá.'
      : sku === 'bait_lure' ? 'Dùng tối đa 4 lượt, ít hấp dẫn cá hiếm.' : 'Trang bị dùng khi câu cá.',
    shopNote: 'specialty' in gear
      ? gear.specialty === 'tension' ? 'Ghìm dây dễ hơn' : 'Bám cá dễ hơn'
      : sku === 'bait_lure' ? '4 lượt · Ít hút cá hiếm' : undefined,
    purpose: category === 'bait' ? 'ingredient' : 'tool',
    category, tradeable: false, stackLimit: category === 'bait' && sku !== 'bait_lure' ? 99 : 1,
    buyPrice: sku === 'rod_basic' ? 35 : gear.price,
  })),
);
const stock = new Map(FISHING_SHOP_LIST.map((entry) => [entry.sku, entry]));
export const findFishingShopItem = (sku: string) => stock.get(sku);
