import { describe, expect, it } from 'vitest';
import { farmPlotInspectLabelVi } from '../../src/shared/farming/farmPlotInspect';

describe('farmPlotInspect', () => {
  it('shows the crop name and condition while the countdown lives in the world widget', () => {
    const label = farmPlotInspectLabelVi(
      {
        plotId: 0,
        soil: 'planted',
        cropSku: 'wheat',
        plantedAtMs: 0,
        waterCount: 0,
        growthPermille: 500,
        ready: false,
        harvestReadyAtMs: 60_000,
        growthStage: 1,
        autoWatered: true,
      },
    );
    expect(label).toBe('Lúa mì [Tự tưới ẩm]');
  });

  it('labels empty and tilled soil', () => {
    expect(
      farmPlotInspectLabelVi(
        {
          plotId: 1,
          soil: 'empty',
          cropSku: null,
          plantedAtMs: null,
          waterCount: 0,
          growthPermille: 0,
          ready: false,
          harvestReadyAtMs: null,
          growthStage: null,
        },
      ),
    ).toContain('cuốc');
    expect(
      farmPlotInspectLabelVi(
        {
          plotId: 1,
          soil: 'tilled',
          cropSku: null,
          plantedAtMs: null,
          waterCount: 0,
          growthPermille: 0,
          ready: false,
          harvestReadyAtMs: null,
          growthStage: 0,
        },
      ),
    ).toContain('gieo');
  });
});
