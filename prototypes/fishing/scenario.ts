import { PROGRESSION_FISH, type FishingMode } from '../../src/shared/fishing/progression/catalog';
import { buildFishingEncounter, getCompatibleModes, type FishingCastContext, type FishingSimVersion } from '../../src/shared/fishing/progression/encounter';

export function createFishingScenarioForDev(
  request: FishingCastContext & { depth: number; mode: FishingMode },
  sku: string,
  followUps: readonly FishingMode[] = [],
  version?: FishingSimVersion,
) {
  if (!import.meta.env.DEV) throw new Error('Fishing debug overrides are development-only');
  const { mode, depth, ...context } = request;
  const fish = PROGRESSION_FISH.find((entry) => entry.sku === sku && entry.habitat.includes(context.location)
    && getCompatibleModes(entry, context.location, 11).includes(mode));
  if (!fish) throw new RangeError('Unknown fixture fish or mode for this location');
  return buildFishingEncounter(context, depth, fish, [mode, ...followUps], version);
}
