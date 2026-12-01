import { z } from 'zod';
import { TILE_SIZE } from '../../shared/maps';
import { buildWalkableNpcWaypoints } from '../../shared/world/livingWorldSpawns';
import { getParsedTiledWorld } from '../../shared/world/tiledMapRegistry';
import { buildTiledWorldInteractableTargets } from '../../shared/world/tiledWorldInteractables';
import { BAITS, RODS } from '../../shared/fishing/progression/catalog';
import {
  FISHING_TACKLE_ECONOMY, fishingLevel, fishingRepairCost, fishingTackleRequirements,
  type FishingCareer, type FishingTackleSku, type FishingTackleStatus,
} from '../../shared/fishing/progression/career';
import { PhysicalInventoryEdit, physicalSlots, readPhysicalContainer, type PhysicalCatalog, type PhysicalInventory } from '../../shared/inventory/physicalInventory';
import type { FishingPosition } from './devLanFishingSite';

const sku = z.custom<FishingTackleSku>((value) => typeof value === 'string' && Object.hasOwn(FISHING_TACKLE_ECONOMY, value));
const requestId = z.uuid({ version: 'v4' });
export const fishingTackleCommand = z.discriminatedUnion('kind', [
  z.strictObject({ kind: z.literal('tackle_buy'), sku, requestId }),
  z.strictObject({ kind: z.literal('tackle_repair'), index: z.number().int().nonnegative(), stackId: z.string().min(1).max(128), requestId }),
]);
type TackleCommand = z.output<typeof fishingTackleCommand>;

export function nearFishingCounter(position: FishingPosition | null): boolean {
  if (!position || position.x === undefined || position.y === undefined) return false;
  if (position.mapId === 'shop_tool') {
    const counter = buildTiledWorldInteractableTargets('shop_tool', true).find(({ id }) => id === 'cabacos_interior_tool_shop_counter');
    if (counter && Math.hypot(position.x - counter.x, position.y - counter.y) <= counter.maxRadiusPx) return true;
  }
  if (position.mapId === 'shop_tool' || position.mapId === 'village') {
    const npc = getParsedTiledWorld(position.mapId)?.npcSpawns.find(({ id }) => id === 'chu_tu');
    if (!npc) return false;
    const homeX = (npc.tileX + 0.5) * TILE_SIZE;
    const homeY = (npc.tileY + 0.85) * TILE_SIZE;
    const waypoints = buildWalkableNpcWaypoints(position.mapId, npc.tileX, npc.tileY, homeX, homeY);
    return waypoints.some((pt) => Math.hypot(position.x! - pt.x, position.y! - pt.y) <= 56);
  }
  return false;
}

interface TackleContext {
  inventory: PhysicalInventory;
  catalog: PhysicalCatalog;
  userId: string;
  career: FishingCareer;
  journal: Readonly<Record<string, { count: number }>>;
  coins: number;
}

const isStockBait = (sku: FishingTackleSku) => sku === 'bait_free_worm' || sku === 'bait_lure';
const isRod = (sku: FishingTackleSku): sku is keyof typeof RODS => Object.hasOwn(RODS, sku);

export function fishingTackleStatus(ctx: TackleContext): FishingTackleStatus {
  const bag = physicalSlots(readPhysicalContainer(ctx.inventory, 'backpack', ctx.userId));
  const overflow = physicalSlots(readPhysicalContainer(ctx.inventory, 'overflow', ctx.userId));
  const home = physicalSlots(readPhysicalContainer(ctx.inventory, 'home', ctx.userId))
    .filter(({ stack }) => stack.metadata?.fishingOwner === ctx.userId || stack.metadata?.starterOwner === ctx.userId);
  return {
    coins: ctx.coins, xp: ctx.career.xp, level: fishingLevel(ctx.career.xp),
    items: (Object.keys(FISHING_TACKLE_ECONOMY) as FishingTackleSku[]).map((sku) => {
      const spec = FISHING_TACKLE_ECONOMY[sku];
      const stockBait = isStockBait(sku);
      const bait = 'fee' in spec && !stockBait;
      const owned = Boolean(ctx.career.licenses[sku]);
      const matching = [...bag, ...overflow, ...home].filter(({ stack }) => stack.itemSku === sku);
      const unavailable = matching.length > 0 || Object.values(ctx.inventory.drops ?? {}).some(({ stack }) =>
        stack.itemSku === sku && (stack.metadata?.fishingOwner === ctx.userId || stack.metadata?.starterOwner === ctx.userId));
      const unlocked = owned || unavailable;
      const requirements = fishingTackleRequirements(ctx.career, ctx.journal, sku);
      const price = sku === 'bait_free_worm' ? 5 : sku === 'bait_lure' && unlocked ? 16
        : unlocked && 'replacement' in spec ? spec.replacement : spec.price;
      const service = isRod(sku) ? bag.filter(({ stack }) => stack.itemSku === sku && !stack.metadata?.reserved)
        .map(({ index, stack }) => {
          const maximum = RODS[sku].maximum;
          const durability = stack.metadata?.durability ?? maximum;
          return { index, stackId: stack.id, maximum, durability, price: fishingRepairCost(sku, durability, maximum) };
        }) : [];
      return { sku, owned: unlocked, price, ...('fee' in spec && !stockBait ? { fee: spec.fee } : {}),
        ...('replacement' in spec ? { replacement: spec.replacement } : {}), requirements, service,
        canBuy: ctx.coins >= price && (unlocked || requirements.every(({ met }) => met)) && (stockBait || (bait ? !owned : !unavailable)) };
    }),
  };
}

export function applyFishingTackle(ctx: TackleContext, command: TackleCommand) {
  const edit = new PhysicalInventoryEdit(ctx.inventory, ctx.userId, ctx.catalog, true);
  const bag = edit.edit('backpack');
  if (command.kind === 'tackle_repair') {
    const stack = bag.slots[command.index];
    if (!stack || stack.id !== command.stackId || !Object.hasOwn(RODS, stack.itemSku) || stack.metadata?.reserved === true)
      throw new RangeError('Hãy mang đúng cần câu đến quầy và kết thúc lượt đang chơi.');
    const rod = stack.itemSku as keyof typeof RODS;
    const maximum = RODS[rod].maximum;
    const durability = stack.metadata?.durability ?? maximum;
    if (!Number.isFinite(durability) || durability < 0 || durability >= maximum) throw new RangeError('Cần này chưa cần sửa.');
    const price = fishingRepairCost(rod, durability, maximum);
    if (ctx.coins < price) throw new RangeError('Chưa đủ xu để sửa cần.');
    bag.slots[command.index] = { ...stack, metadata: { ...stack.metadata, durability: maximum } };
    return { inventory: edit.finish(), career: ctx.career, coins: ctx.coins - price };
  }
  const listing = fishingTackleStatus(ctx).items.find(({ sku }) => sku === command.sku)!;
  if (!listing.canBuy) throw new RangeError(listing.requirements.find(({ met }) => !met)?.label ?? 'Món này đã có hoặc chưa đủ xu.');
  const physical = isStockBait(command.sku) || !Object.hasOwn(BAITS, command.sku);
  if (physical) {
    const id = edit.newId();
    const qty = command.sku === 'bait_free_worm' ? 5 : 1;
    const stack = { id, itemSku: command.sku, qty, quality: 'normal' as const,
      ...(!isStockBait(command.sku) ? { metadata: { instanceId: 'tackle-' + id, fishingOwner: ctx.userId } } : {}) };
    if (edit.insert(bag, stack) !== qty) throw new RangeError('Ba lô đầy.');
  }
  const career = { ...ctx.career, licenses: { ...ctx.career.licenses, [command.sku]: true as const } };
  return { inventory: physical ? edit.finish() : ctx.inventory, career, coins: ctx.coins - listing.price };
}
