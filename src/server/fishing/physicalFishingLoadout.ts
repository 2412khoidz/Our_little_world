import {
  physicalHotbarIndices, playerBackpack, readPhysicalContainer, type PhysicalInventory,
} from '../../shared/inventory/physicalInventory';
import { BAITS, HOOKS, LINES, RODS, type FishingLoadout } from '../../shared/fishing/progression/catalog';
import type { FishingGearSelection } from './worldFishingService';

/** Resolve a proposed selection against the same locked snapshot used to stage the reservation. */
export function resolvePhysicalFishingLoadout(state: PhysicalInventory, anglerId: string, selected: FishingGearSelection) {
  const bag = readPhysicalContainer(state, 'backpack', anglerId);
  const active = physicalHotbarIndices(playerBackpack(state, anglerId).activeRow);
  if (!active.includes(selected.rod.index)) throw new RangeError('Hãy cầm cần câu trên hàng nhanh đang dùng.');

  function resolveSku<C extends object>(slot: FishingGearSelection['rod'], catalog: C) {
    const stack = bag.slots[slot.index];
    if (!stack || stack.id !== slot.stackId || stack.qty < 1 || stack.metadata?.reserved === true || !Object.hasOwn(catalog, stack.itemSku)) {
      throw new RangeError('Trang bị câu cá đã đổi hoặc không còn trong ba lô.');
    }
    return { sku: stack.itemSku as keyof C & string, stack };
  }

  const rod = resolveSku(selected.rod, RODS);
  const line = resolveSku(selected.line, LINES);
  const hook = resolveSku(selected.hook, HOOKS);
  const bait = selected.bait && resolveSku(selected.bait, BAITS);
  const durability = rod.stack.metadata?.durability ?? RODS[rod.sku].maximum;
  if (rod.stack.qty !== 1 || !Number.isFinite(durability) || durability <= 0 || durability > RODS[rod.sku].maximum) {
    throw new RangeError('Cần câu đã hỏng hoặc có tình trạng không hợp lệ.');
  }
  if (RODS[rod.sku].power < LINES[line.sku].minimumPower) throw new RangeError('Dây câu này cần cần chịu lực tốt hơn.');
  if (selected.bait && bait && BAITS[bait.sku].consumable && (bag.locked[selected.bait.index] || bait.stack.favorite)) {
    throw new RangeError('Hãy mở khóa mồi câu trong ba lô trước khi dùng.');
  }

  const loadout: FishingLoadout = {
    rod: rod.sku, line: line.sku, hook: hook.sku, bait: bait ? bait.sku : 'bait_free_worm',
    rodInstanceId: rod.stack.metadata?.instanceId ?? rod.stack.id, durability,
  };
  // Retain slot and stack identity for later release, breakage or debit.
  return { loadout, reservation: selected };
}
