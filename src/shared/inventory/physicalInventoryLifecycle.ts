import {
  canStackPhysical, checkPhysicalIndex, editBasicPhysicalInventory, physicalError,
  physicalHotbarIndices, physicalSlots, physicalStackLimit,
  type PhysicalCommand, type PhysicalDrop, type PhysicalInventoryEdit, type PhysicalPosition, type PhysicalStack,
} from './physicalInventory';

import { isPhysicalTool, lastToolDisposalReason } from './physicalToolPolicy';

export const MAX_PHYSICAL_DROPS = 64;
export const DROP_COOLDOWN_MS = 850;
const PICKUP_RADIUS = 26;

export function positionIsUsable(position: { mapId: string; x?: number; y?: number } | null): position is PhysicalPosition {
  return position !== null && Number.isFinite(position.x) && Number.isFinite(position.y);
}

export function canReachDrop(drop: PhysicalDrop, position: PhysicalPosition): boolean {
  return drop.mapId === position.mapId && Math.hypot(drop.x - position.x, drop.y - position.y) <= PICKUP_RADIUS;
}

export function isProtectedPhysicalStack(stack: PhysicalStack): boolean {
  return Boolean(stack.favorite || stack.metadata?.reserved === true);
}

function organize(edit: PhysicalInventoryEdit, kind: 'backpack' | 'home' | 'overflow') {
  const container = edit.edit(kind);
  const active = new Set(kind === 'backpack' ? physicalHotbarIndices(edit.player().activeRow) : []);
  const fixed = (index: number, stack?: PhysicalStack) =>
    Boolean(active.has(index) || container.locked[index] || (stack && isProtectedPhysicalStack(stack)));
  const items = physicalSlots(container)
    .filter(({ index, stack }) => !fixed(index, stack))
    .sort(({ stack: a }, { stack: b }) =>
      (edit.catalog.get(a.itemSku)?.category ?? '').localeCompare(edit.catalog.get(b.itemSku)?.category ?? '', 'vi')
      || a.itemSku.localeCompare(b.itemSku) || a.quality.localeCompare(b.quality) || a.id.localeCompare(b.id));
  for (const { index } of items) delete container.slots[index];
  let openIndex = 0;
  const packed: { index: number; stack: PhysicalStack }[] = [];
  for (const { stack } of items) {
    const limit = physicalStackLimit(stack, edit.catalog);
    let remaining = stack.qty;
    if (!stack.legacyParcel) {
      for (const target of packed) {
        if (remaining <= 0) break;
        if (!canStackPhysical(stack, target.stack, edit.catalog)) continue;
        const moved = Math.min(remaining, Math.max(0, limit - target.stack.qty));
        if (moved > 0) {
          target.stack = { ...target.stack, qty: target.stack.qty + moved };
          container.slots[target.index] = target.stack;
          remaining -= moved;
        }
      }
    }
    if (remaining === 0) continue;
    while (fixed(openIndex, container.slots[openIndex]) || container.slots[openIndex]) openIndex++;
    checkPhysicalIndex(container, openIndex);
    const next = { ...stack, qty: remaining };
    container.slots[openIndex] = next;
    packed.push({ index: openIndex, stack: next });
    openIndex++;
  }
}

type LifecycleCommand = Exclude<PhysicalCommand, { kind: 'upgrade_backpack' | 'sell' | 'claim_starter' }>;

export function editPhysicalInventory(
  edit: PhysicalInventoryEdit,
  command: LifecycleCommand,
  position: PhysicalPosition | null,
  landing = position,
  nowMs = Date.now(),
): void {
  switch (command.kind) {
    case 'favorite': {
      if (command.at.container !== 'backpack') physicalError('FORBIDDEN', 'Chỉ đánh dấu món trong ba lô của bạn.');
      const { container, stack } = edit.source(command.at, command.stackId, 1, true);
      container.slots[command.at.index] = { ...stack, favorite: !stack.favorite };
      return;
    }
    case 'lock_slot': {
      if (command.at.container !== 'backpack') physicalError('FORBIDDEN', 'Chỉ khóa ô trong ba lô của bạn.');
      const bag = edit.edit('backpack');
      checkPhysicalIndex(bag, command.at.index);
      if (bag.locked[command.at.index]) delete bag.locked[command.at.index];
      else bag.locked[command.at.index] = true;
      return;
    }
    case 'organize':
      organize(edit, command.container);
      return;
    case 'deposit': {
      const bag = edit.edit('backpack');
      const home = edit.edit('home');
      const eligible = physicalSlots(home).filter(({ index }) => !home.locked[index]).map(({ stack }) => stack);
      for (const { index, stack } of physicalSlots(bag)) {
        if (bag.locked[index] || stack.metadata?.starterOwner || isProtectedPhysicalStack(stack) || edit.catalog.get(stack.itemSku)?.individual) continue;
        if (command.matchingOnly && !eligible.some((target) => canStackPhysical(stack, target, edit.catalog))) continue;
        const deposited = edit.insert(home, stack);
        if (deposited > 0) edit.take(bag, index, stack, deposited);
      }
      return;
    }
    case 'discard':
    case 'drop': {
      const { container, stack } = edit.source(command.from, command.stackId, command.qty);
      const tool = isPhysicalTool(stack.itemSku, edit.catalog);
      if (command.from.container !== 'backpack' && !(tool && command.kind === 'discard')) {
        physicalError('FORBIDDEN', 'Hãy chuyển món vào ba lô trước.');
      }
      if (isProtectedPhysicalStack(stack) || (stack.metadata?.starterOwner && stack.metadata.starterOwner !== edit.userId)
        || (command.kind === 'drop' && (stack.metadata?.starterOwner || edit.catalog.get(stack.itemSku)?.essential))) {
        physicalError('PROTECTED', 'Món này đang được bảo vệ.');
      }
      if (tool) {
        const reason = lastToolDisposalReason((kind) => edit.read(kind), edit.userId, command.from, stack, command.qty);
        if (reason) physicalError('PROTECTED', reason);
      }
      if (command.kind === 'drop') {
        if (command.qty > physicalStackLimit(stack, edit.catalog)) physicalError('INVALID', 'Số lượng thả vượt giới hạn một chồng.');
        if (!landing) physicalError('UNAVAILABLE', 'Chưa có chỗ trống để thả món đồ.');
        const compatible = Object.values(edit.readDrops()).find((drop) =>
          drop.droppedBy === edit.userId && !drop.dropperExited && canReachDrop(drop, landing) &&
          Math.hypot(drop.x - landing.x, drop.y - landing.y) <= 8 &&
          canStackPhysical(drop.stack, stack, edit.catalog) &&
          drop.stack.qty + command.qty <= physicalStackLimit(stack, edit.catalog));
        if (compatible) {
          edit.setDrop(compatible.id, { ...compatible, pickupAfterMs: nowMs + DROP_COOLDOWN_MS,
            stack: { ...compatible.stack, qty: compatible.stack.qty + command.qty } });
          edit.take(container, command.from.index, stack, command.qty);
          return;
        }
        if (Object.keys(edit.readDrops()).length >= MAX_PHYSICAL_DROPS) {
          physicalError('FULL', 'Đã có nhiều đồ rơi. Hãy nhặt bớt trước khi thả.');
        }
        const id = edit.newId();
        edit.setDrop(id, { ...landing, id, droppedBy: edit.userId, pickupAfterMs: nowMs + DROP_COOLDOWN_MS, stack: edit.span(stack, command.qty, command.qty === stack.qty) });
      } else if (!command.confirm) {
        physicalError('INVALID', 'Cần xác nhận trước khi bỏ món.');
      }
      edit.take(container, command.from.index, stack, command.qty);
      return;
    }
    case 'arm_pickup': {
      const drop = edit.readDrops()[command.dropId];
      if (!drop || drop.droppedBy !== edit.userId || drop.dropperExited || !position || canReachDrop(drop, position)) {
        physicalError('UNAVAILABLE', 'Hãy bước ra khỏi vùng nhặt đồ.');
      }
      edit.setDrop(drop.id, { ...drop, dropperExited: true });
      return;
    }
    case 'pickup': {
      const drop = edit.readDrops()[command.dropId];
      if (!drop || !position || !canReachDrop(drop, position)) physicalError('NOT_FOUND', 'Món này đã được nhặt hoặc ở quá xa.');
      if ((drop.pickupAfterMs ?? 0) > nowMs || (command.automatic && drop.droppedBy === edit.userId && !drop.dropperExited))
        physicalError('UNAVAILABLE', 'Chờ món đồ chạm đất rồi nhặt nhé.');
      const bag = edit.edit('backpack');
      const { legacyParcel: _parcel, ...pickupStack } = drop.stack;
      const inserted = edit.insert(bag, pickupStack);
      if (inserted === 0) physicalError('FULL', 'Ba lô đầy.');
      edit.setDrop(drop.id, inserted === drop.stack.qty ? null : {
        ...drop, stack: { ...drop.stack, qty: drop.stack.qty - inserted },
      });
      return;
    }
    default:
      editBasicPhysicalInventory(edit, command);
  }
}

/** A domain action can use nearby authorized storage for inputs. Workflows must commit the resulting edit atomically. */
export function reservePhysicalIngredients(
  edit: PhysicalInventoryEdit,
  requirements: readonly { sku: string; qty: number }[],
  allowHomeStorage: boolean,
): { container: 'backpack' | 'home'; originalIndex: number; stack: PhysicalStack }[] {
  const reservations: { container: 'backpack' | 'home'; originalIndex: number; stack: PhysicalStack }[] = [];
  const sources = allowHomeStorage && edit.atHome ? ['backpack', 'home'] as const : ['backpack'] as const;
  for (const requirement of requirements) {
    let remaining = requirement.qty;
    if (!Number.isSafeInteger(remaining) || remaining < 1) physicalError('INVALID', 'Số nguyên liệu không hợp lệ.');
    for (const kind of sources) {
      const container = edit.edit(kind);
      for (const { index, stack } of physicalSlots(container)) {
        if (!remaining) break;
        if (container.locked[index] || isProtectedPhysicalStack(stack) || stack.itemSku !== requirement.sku
          || edit.catalog.get(stack.itemSku)?.individual) continue;
        const qty = Math.min(remaining, stack.qty);
        reservations.push({ container: kind, originalIndex: index, stack: edit.span(stack, qty, qty === stack.qty) });
        edit.take(container, index, stack, qty);
        remaining -= qty;
      }
    }
    if (remaining) physicalError('NOT_FOUND', 'Thiếu nguyên liệu trong ba lô hoặc kho đang mở.');
  }
  return reservations;
}

/** Rewards use the backpack. The domain retains any returned remainder as unclaimed. */
export function creditPhysicalReward(edit: PhysicalInventoryEdit, stack: PhysicalStack): PhysicalStack | null {
  if (!Number.isSafeInteger(stack.qty) || stack.qty < 1) physicalError('INVALID', 'Số lượng phần thưởng không hợp lệ.');
  if ((stack.metadata?.instanceId || edit.catalog.get(stack.itemSku)?.individual)
    && (!stack.metadata?.instanceId || stack.qty !== 1)) physicalError('INVALID', 'Trang bị phải có định danh riêng.');
  const awarded = edit.insert(edit.edit('backpack'), stack);
  return awarded === stack.qty ? null : edit.span(stack, stack.qty - awarded, awarded === 0);
}

/** Callers persist the returned amount if a cancelled reservation cannot yet be refunded. */
export function refundPhysicalIngredients(
  edit: PhysicalInventoryEdit,
  reservations: ReturnType<typeof reservePhysicalIngredients>,
): ReturnType<typeof reservePhysicalIngredients> {
  const residual: ReturnType<typeof reservePhysicalIngredients> = [];
  for (const entry of reservations) {
    if (entry.container === 'home' && !edit.atHome) {
      residual.push(entry);
      continue;
    }
    const bag = edit.edit(entry.container);
    const stack = entry.stack;
    const target = bag.slots[entry.originalIndex];
    let placed: number;
    if (!bag.locked[entry.originalIndex] && !target && stack.qty <= physicalStackLimit(stack, edit.catalog)) {
      bag.slots[entry.originalIndex] = stack;
      placed = stack.qty;
    } else {
      placed = edit.insert(bag, stack);
    }
    if (placed < stack.qty) residual.push({
      ...entry, stack: edit.span(stack, stack.qty - placed, placed === 0),
    });
  }
  return residual;
}
