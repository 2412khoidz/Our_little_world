import { getCropDefinition, getCycleBaseMs, getWaterReductionMs, remainingCropRegrowth } from './crops';
import {
  computeEffectiveCropCycle,
  FERTILIZER_DEFS,
  isPlotCoveredBySprinkler,
  type CropEnvironmentContext,
} from './deepCropSimulation';
import { isGreenhousePlot } from './farmPlotIndex';
import { DEFAULT_CALENDAR_DAY_MS } from '../world/worldCalendar';
import type { CropGrowthCheckpoint, Farm, PlantedCrop } from './types';
import type { FarmPlotView } from './farmSnapshotTypes';

/**
 * Dev fast-grow: compress elapsed wall time when projecting growth (matches `applyFarmAction` harvest).
 * At `timeScale` 1 this is a no-op.
 */
export function growthClockMs(plantedAtMs: number, nowMs: number, timeScale: number): number {
  if (timeScale <= 1) return nowMs;
  return plantedAtMs + Math.floor((nowMs - plantedAtMs) * timeScale);
}

export function effectiveGrowDurationMs(crop: PlantedCrop): number {
  const baseMs = getCycleBaseMs(crop);
  const afterWater = Math.max(1, baseMs - getWaterReductionMs(crop));
  const fert = crop.fertilizer ? FERTILIZER_DEFS[crop.fertilizer] : undefined;
  if (!fert || fert.speedBp === 10_000) return afterWater;
  return Math.max(1, Math.round((afterWater * 10_000) / fert.speedBp));
}

/** Wall-clock ms when the crop becomes harvestable (accounts for dev `timeScale`). */
export function harvestReadyAtMs(crop: PlantedCrop, timeScale: number): number {
  const effectiveMs = effectiveGrowDurationMs(crop);
  if (timeScale <= 1) return crop.plantedAtMs + effectiveMs;
  return crop.plantedAtMs + Math.ceil(effectiveMs / timeScale);
}

function durationAt(farm: Farm, plotId: number, crop: PlantedCrop, atMs: number, timeScale: number, env?: CropEnvironmentContext) {
  if (!env) return Math.max(1, Math.ceil(effectiveGrowDurationMs(crop) / Math.max(1, timeScale)));
  return computeEffectiveCropCycle(farm, plotId, crop, atMs, { ...env, timeScale }).effectiveCycleMs;
}

function nextGrowthDay(farm: Farm, at: number, env: CropEnvironmentContext): number {
  if (env.conditionsAt) return env.conditionsAt(at).nextChangeAtMs;
  const epoch = env.worldEpochMs ?? farm.weatherEpochMs ?? 0;
  const dayMs = Math.max(1_000, Math.floor(env.calendarDayMs ?? DEFAULT_CALENDAR_DAY_MS));
  return epoch + (Math.max(0, Math.floor((at - epoch) / dayMs)) + 1) * dayMs;
}

/** Integrate only until maturity. Each segment uses the conditions in effect during that segment. */
export function evaluateCropGrowth(
  farm: Farm, plotId: number, crop: PlantedCrop, nowMs: number, timeScale: number, env?: CropEnvironmentContext,
): CropGrowthCheckpoint {
  const saved = crop.growth?.version === 1 ? crop.growth : undefined;
  let at = saved?.atMs ?? crop.plantedAtMs;
  let progress = saved?.progress ?? 0;
  const end = Math.max(at, nowMs);
  while (at < end && progress < 1) {
    const next = env ? Math.min(end, nextGrowthDay(farm, at, env)) : end;
    // Older saves may record the manual watering timestamp but have no checkpoint.
    const lateWater = !saved && crop.waterCount > 0 && crop.lastWateredAtMs != null && at < crop.lastWateredAtMs;
    const until = lateWater ? Math.min(next, crop.lastWateredAtMs!) : next;
    const activeCrop = lateWater ? { ...crop, waterCount: 0 } : crop;
    const duration = durationAt(farm, plotId, activeCrop, at, timeScale, env);
    progress = Math.min(1, progress + (until - at) / duration);
    at = until;
  }
  return { version: 1, atMs: end, progress: progress >= 1 - 1e-12 ? 1 : progress };
}

/** Persist a versioned anchor before changing modifiers. Legacy crops lazily acquire the same anchor. */
export function checkpointFarmGrowth(farm: Farm, nowMs: number, timeScale: number, env?: CropEnvironmentContext): Farm {
  return {
    ...farm,
    plots: farm.plots.map((plot) => {
      if (!plot.crop) return plot;
      const growth = evaluateCropGrowth(farm, plot.plotId, plot.crop, nowMs, timeScale, env);
      const crop = plot.crop;
      return { ...plot, crop: { ...crop, growth, regrowRemaining: remainingCropRegrowth(crop) } };
    }),
  };
}

/**
 * Older saves have no modifier history. At cutover retain the progress a player
 * could already see, including maturity, then apply future modifiers prospectively.
 */
export function migrateFarmGrowth(farm: Farm, worldId: string, nowMs: number, timeScale: number, enableEnvironment = true, calendarCutover?: number): Farm {
  const previousEnv = farm.weatherEpochMs === undefined ? undefined : { worldId, worldEpochMs: farm.weatherEpochMs };
  const env = previousEnv ?? (enableEnvironment ? { worldId, worldEpochMs: 0 } : undefined);
  const hasLegacy = farm.plots.some(({ crop }) => crop && !crop.growth);
  if (!hasLegacy && env === previousEnv) return farm;
  return {
    ...farm,
    ...(env ? { weatherEpochMs: env.worldEpochMs } : {}),
    plots: farm.plots.map((plot) => {
      const crop = plot.crop;
      if (!crop || crop.growth) return plot;
      const legacyNow = calendarCutover !== undefined && crop.plantedAtMs < calendarCutover
        ? Math.min(calendarCutover, nowMs) : nowMs;
      const inherited = Math.max(0, legacyNow - crop.plantedAtMs)
        / durationAt(farm, plot.plotId, crop, legacyNow, timeScale, previousEnv);
      const growth = evaluateCropGrowth(farm, plot.plotId, crop, legacyNow, timeScale, env);
      return {
        ...plot,
        crop: {
          ...crop,
          growth: { ...growth, progress: Math.min(1, Math.max(inherited, growth.progress)) },
          regrowRemaining: remainingCropRegrowth(crop),
        },
      };
    }),
  };
}

export function projectFarmPlots(
  farm: Farm,
  nowMs: number,
  timeScale = 1,
  env?: CropEnvironmentContext,
): FarmPlotView[] {
  env ??= farm.weatherEpochMs !== undefined ? { worldEpochMs: farm.weatherEpochMs } : undefined;
  return farm.plots.map((p) => {
    const crop = p.soil === 'planted' ? p.crop : undefined;
    const greenhouse = isGreenhousePlot(p.plotId);
    const sprinklerCovered = isPlotCoveredBySprinkler(farm, p.plotId);

    if (!crop) {
      return {
        plotId: p.plotId,
        soil: p.soil,
        cropSku: null,
        plantedAtMs: null,
        waterCount: 0,
        growthPermille: 0,
        ready: false,
        harvestReadyAtMs: null,
        growthStage: p.soil === 'tilled' ? 0 : null,
        fertilizer: p.fertilizer ?? null,
        sprinkler: p.sprinkler ?? null,
        greenhouse,
        autoWatered: sprinklerCovered,
        seasonMatch: true,
      };
    }

    let autoWatered = sprinklerCovered;
    let seasonMatch = true;

    if (env) {
      const reconciled = computeEffectiveCropCycle(farm, p.plotId, crop, nowMs, {
        ...env,
        timeScale,
      });
      autoWatered = reconciled.sprinklerCovered || reconciled.rainWatered;
      seasonMatch = reconciled.seasonMatch;
    }
    const growth = evaluateCropGrowth(farm, p.plotId, crop, nowMs, timeScale, env);
    const ready = growth.progress === 1;
    const growthPermille = Math.floor(growth.progress * 1000);
    let etaMs = ready ? Math.min(growth.atMs, nowMs) : growth.atMs;
    let remaining = 1 - growth.progress;
    while (remaining > 0) {
      const duration = durationAt(farm, p.plotId, crop, etaMs, timeScale, env);
      const span = env ? nextGrowthDay(farm, etaMs, env) - etaMs : Infinity;
      const needed = Math.max(1, Math.ceil(remaining * duration - 1e-7));
      if (needed <= span) {
        etaMs += needed;
        break;
      }
      etaMs += span;
      remaining -= span / duration;
    }

    return {
      plotId: p.plotId,
      soil: p.soil,
      cropSku: crop.cropSku,
      plantedAtMs: crop.plantedAtMs,
      waterCount: autoWatered ? Math.max(1, crop.waterCount) : crop.waterCount,
      growthPermille,
      ready,
      harvestReadyAtMs: etaMs,
      growthStage: cabacosGrowthStageForPermille(growthPermille, ready, crop.cropSku),
      fertilizer: crop.fertilizer ?? p.fertilizer ?? null,
      sprinkler: p.sprinkler ?? null,
      greenhouse,
      autoWatered,
      seasonMatch,
    };
  });
}

/**
 * Vendored presentation slice from Cabacos `stageGrowthDays` (3 growth frames + harvest).
 * Maps OLW authority `growthPermille` → sprite frame index 0..3.
 */
export function cabacosGrowthStageForPermille(
  growthPermille: number,
  ready: boolean,
  cropSku: string,
): number {
  if (ready) return 3;
  const def = getCropDefinition(cropSku);
  const stages = def ? 3 : 3;
  const step = 1000 / (stages + 1);
  return Math.min(stages - 1, Math.floor(growthPermille / step));
}
