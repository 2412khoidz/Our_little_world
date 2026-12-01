import {
  readPhysicalContainer, type PhysicalInventory,
} from '../../shared/inventory/physicalInventory';
import { BAITS, HOOKS, LINES, RODS, type FishingLoadout } from '../../shared/fishing/progression/catalog';
import { FISHING_LURE_USES, fishingBaitCharge } from '../../shared/fishing/progression/baitUse';
import { FISHING_HOOK_DURABILITY, FISHING_LINE_DURABILITY } from '../../shared/fishing/progression/career';
import { FISHING_SIM_VERSION } from '../../shared/fishing/progression/encounter';
import type { FishingGearSelection } from './worldFishingService';

/** Resolve a proposed selection against the same locked snapshot used to stage the reservation. */
export function resolvePhysicalFishingLoadout(state: PhysicalInventory, anglerId: string, selected: FishingGearSelection, licensedBait?: FishingLoadout['bait']) {
  const bag = readPhysicalContainer(state, 'backpack', anglerId);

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
  if (!selected.bait && !licensedBait) throw new RangeError('Chưa có mồi trong Ba lô.');
  const bait = selected.bait ? resolveSku(selected.bait, BAITS) : undefined;
  const durability = rod.stack.metadata?.durability ?? RODS[rod.sku].maximum;
  if (rod.stack.qty !== 1 || !Number.isFinite(durability) || durability <= 0 || durability > RODS[rod.sku].maximum) {
    throw new RangeError('Cần câu đã hỏng hoặc có tình trạng không hợp lệ.');
  }
  if (RODS[rod.sku].power < LINES[line.sku].minimumPower) throw new RangeError('Dây câu này cần cần chịu lực tốt hơn.');
  for (const [stack, maximum] of [[line.stack, FISHING_LINE_DURABILITY[line.sku]], [hook.stack, FISHING_HOOK_DURABILITY[hook.sku]]] as const) {
    const condition = stack.metadata?.durability ?? maximum;
    if (!Number.isFinite(condition) || condition <= 0 || condition > maximum) throw new RangeError('Dây hoặc lưỡi đã hỏng.');
  }
  const charge = bait && fishingBaitCharge(bait.sku, FISHING_SIM_VERSION);
  if (selected.bait && bait && (charge?.baitUnits || charge?.baitWear) && (bag.locked[selected.bait.index] || bait.stack.favorite)) {
    throw new RangeError('Hãy mở khóa mồi câu trong ba lô trước khi dùng.');
  }

  if (bait && charge?.baitWear) {
    const uses = bait.stack.metadata?.durability ?? FISHING_LURE_USES;
    if (bait.stack.qty !== 1 || !Number.isInteger(uses) || uses < 1 || uses > FISHING_LURE_USES) {
      throw new RangeError('Mồi giả đã hết lượt hoặc có tình trạng không hợp lệ.');
    }
  }

  const loadout: FishingLoadout = {
    rod: rod.sku, line: line.sku, hook: hook.sku, bait: bait?.sku ?? licensedBait!,
    rodInstanceId: rod.stack.metadata?.instanceId ?? rod.stack.id, durability,
  };
  // Retain slot and stack identity for later release, breakage or debit.
  return { loadout, reservation: selected };
}
