import {
  PhysicalInventoryEdit, physicalError, physicalSlots, readPhysicalContainer,
  type PhysicalCatalog, type PhysicalInventory,
} from '../shared/inventory/physicalInventory';
import { STARTER_TOOL_FAMILIES, usablePhysicalTool } from '../shared/inventory/physicalToolPolicy';

export function pendingStarterTools(state: PhysicalInventory, userId: string, catalog: PhysicalCatalog): string[] {
  const claimed = new Set(state.starterClaims?.[userId]);
  const owned = new Set(
    (['backpack', 'overflow', 'home'] as const)
      .flatMap((kind) => physicalSlots(readPhysicalContainer(state, kind, userId)))
      .filter(({ stack }) => usablePhysicalTool(stack, userId))
      .map(({ stack }) => stack.itemSku),
  );
  const pending = STARTER_TOOL_FAMILIES.flatMap(([basic, ...alternatives]) =>
    catalog.has(basic) && ![basic, ...alternatives].some((sku) => owned.has(sku)) ? [basic] : []);
  return catalog.has('bait_free_worm') && !claimed.has('bait_free_worm') ? [...pending, 'bait_free_worm'] : pending;
}

export function claimStarterTools(state: PhysicalInventory, userId: string, catalog: PhysicalCatalog): PhysicalInventory {
  const pending = pendingStarterTools(state, userId, catalog);
  if (!pending.length) return state;
  const edit = new PhysicalInventoryEdit(state, userId, catalog, true);
  for (const sku of pending) {
    const id = edit.newId();
    const worms = sku === 'bait_free_worm';
    const qty = worms ? 8 : 1;
    if (edit.insert(edit.edit('backpack'), {
      id, itemSku: sku, qty, quality: 'normal',
      ...(worms ? {} : { metadata: { instanceId: 'starter-' + id, starterOwner: userId } }),
    }) !== qty) physicalError('FULL', 'Ba lô đầy.');
  }
  return { ...edit.finish(), starterClaims: { ...state.starterClaims, [userId]: [...new Set([...(state.starterClaims?.[userId] ?? []), ...pending])] } };
}
