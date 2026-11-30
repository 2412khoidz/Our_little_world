import type { CSSProperties } from 'react';

const rows = [
  ['rod_basic', 'rod_precision', 'rod_sturdy', 'rod_bamboo', 'rod_heavy', 'rod_coastal', 'rod_deep', 'rod_crafted'],
  ['line_basic', 'line_flexible', 'line_reinforced', 'line_heavy', 'hook_small', 'hook_standard', 'hook_large', 'hook_deep'],
  ['bait_free_worm', 'bait_insect', 'bait_dough', 'bait_shrimp', 'bait_lure', 'bait_deep', 'rod_coral', 'rod_swift'],
] as const;
const cells = new Map<string, readonly [number, number]>(
  rows.flatMap((row, y) => row.map((sku, x) => [sku, [x, y]] as const)),
);

export function fishingTackleIcon(sku: string, size: number): CSSProperties | undefined {
  const cell = cells.get(sku);
  if (!cell) return undefined;
  const [x, y] = cell;
  return {
    display: 'inline-block', flexShrink: 0, width: size, height: size,
    imageRendering: 'pixelated',
    backgroundImage: 'url(/assets/farming/m3g-tackle.png)',
    backgroundSize: (8 * size) + 'px ' + (3 * size) + 'px',
    backgroundPosition: (-x * size) + 'px ' + (-y * size) + 'px',
  };
}
