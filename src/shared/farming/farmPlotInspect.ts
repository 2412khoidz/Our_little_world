import { getCropDefinition } from './crops';
import { FERTILIZER_DEFS, SPRINKLER_DEFS } from './deepCropSimulation';
import type { FarmPlotView } from './farmSnapshotTypes';

const SOIL_LABEL: Record<FarmPlotView['soil'], string> = {
  empty: 'Đất trống — cầm cuốc để cày',
  tilled: 'Đất đã cày — cầm hạt để gieo',
  planted: 'Đang trồng',
};

/** Vietnamese inspect line for contextual J when no tool action applies. */
export function farmPlotInspectLabelVi(plot: FarmPlotView): string {
  const badges: string[] = [];
  if (plot.greenhouse) badges.push('Nhà kính');
  if (plot.sprinkler) badges.push(SPRINKLER_DEFS[plot.sprinkler]?.nameVi ?? 'Vòi phun');
  if (plot.fertilizer) badges.push(FERTILIZER_DEFS[plot.fertilizer]?.nameVi ?? 'Đã bón phân');

  if (plot.sprinkler && plot.soil !== 'planted') {
    const base = SPRINKLER_DEFS[plot.sprinkler]?.nameVi ?? 'Vòi phun tự động';
    return badges.length > 0 ? `${base} (${badges.join(' · ')})` : base;
  }

  if (plot.soil === 'planted' && plot.cropSku) {
    const name = getCropDefinition(plot.cropSku)?.nameVi ?? plot.cropSku;
    if (plot.seasonMatch === false && !plot.greenhouse) {
      badges.push('Trái mùa · lớn chậm 50%');
    }
    if (plot.autoWatered) badges.push('Tự tưới ẩm');
    const suffix = badges.length > 0 ? ` [${badges.join(' · ')}]` : '';
    if (plot.ready) return `${name} — sẵn sàng thu hoạch${suffix}`;
    return `${name}${suffix}`;
  }
  const baseLabel = SOIL_LABEL[plot.soil];
  return badges.length > 0 ? `${baseLabel} [${badges.join(' · ')}]` : baseLabel;
}
