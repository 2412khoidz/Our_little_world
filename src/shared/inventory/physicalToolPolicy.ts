import {
  physicalSlots, type ContainerKind, type PhysicalCatalog, type PhysicalContainer,
  type PhysicalStack,
} from './physicalInventory';

export const STARTER_TOOL_FAMILIES = [
  ['tool_hoe', 'tool_hoe_copper', 'tool_hoe_iron', 'tool_hoe_gold'],
  ['tool_watering_can', 'tool_can_copper', 'tool_can_iron', 'tool_can_gold'],
  ['water_pitcher'],
  ['rod_basic', 'rod_precision', 'rod_sturdy', 'rod_bamboo', 'rod_heavy', 'rod_coastal', 'rod_coral', 'rod_swift', 'rod_deep', 'rod_crafted'],
  // M3g registers these SKUs. Starter grants skip families absent from the live catalog.
  ['line_basic', 'line_flexible', 'line_reinforced', 'line_heavy'],
  ['hook_standard', 'hook_small', 'hook_large', 'hook_deep'],
  ['tool_shovel'],
] as const satisfies readonly (readonly string[])[];

const toolFamilies = new Map<string, readonly string[]>();
for (const family of STARTER_TOOL_FAMILIES) {
  for (const sku of family) toolFamilies.set(sku, family);
}

export function isPhysicalTool(sku: string, catalog: PhysicalCatalog): boolean {
  return toolFamilies.has(sku) || /^(tool_|rod_)/.test(sku) || catalog.get(sku)?.category === 'tool';
}

export function usablePhysicalTool(stack: PhysicalStack, actor: string): boolean {
  return (!stack.metadata?.starterOwner || stack.metadata.starterOwner === actor)
    && (stack.metadata?.durability ?? 1) > 0;
}

export function lastToolDisposalReason(
  read: (kind: ContainerKind) => PhysicalContainer,
  actor: string,
  source: { container: ContainerKind; index: number },
  stack: PhysicalStack,
  qty: number,
): string | undefined {
  const family = toolFamilies.get(stack.itemSku);
  if (!family || !usablePhysicalTool(stack, actor) || stack.qty > qty) return undefined;
  // Direct cleanup in shared storage preserves a usable shared copy. The partner's
  // personal bag is never counted as gear the current actor can use.
  const accessible: ContainerKind[] = source.container === 'home' ? ['home'] : ['backpack', 'overflow', 'home'];
  const hasAlternative = accessible.some((kind) => physicalSlots(read(kind)).some(({ index, stack: candidate }) =>
    (kind !== source.container || index !== source.index) && family.includes(candidate.itemSku)
    && usablePhysicalTool(candidate, actor)));
  return hasAlternative ? undefined : 'Hãy giữ lại dụng cụ còn dùng được cuối cùng của loại này.';
}
