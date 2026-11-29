import { z } from 'zod';
import { CALENDAR_SEASONS } from '../shared/world/worldCalendar';
import { ADMIN_WEATHER_IDS } from '../shared/world/worldRules';
export { createWorldConditionSource, createWorldRuleRevision, migrateWorldCalendar, validWorldEpoch, DEFAULT_WORLD_RULES } from '../shared/world/worldRules';
export { checkpointFarmGrowth, migrateFarmGrowth } from '../shared/farming/farmGrowthClock';

const weights = z.record(z.enum(ADMIN_WEATHER_IDS), z.number().int().min(0).max(100))
  .refine((entries) => Object.values(entries).reduce((total, value) => total + value, 0) === 100);

const rules = z.strictObject({
  dayDurationMs: z.number().int().min(60_000).max(86_400_000),
  daysPerSeason: z.number().int().min(1).max(112),
  speed: z.number().min(0).max(16),
  automaticSeasons: z.boolean(),
  weatherWeights: z.record(z.enum(CALENDAR_SEASONS), weights).nullable(),
});

const revision = z.number().int().nonnegative();

export const worldAdminChange = z.discriminatedUnion('action', [
  z.strictObject({
    action: z.literal('configure'),
    expectedVersion: revision,
    rules,
    hour: z.number().min(0).lt(24).optional(),
    season: z.enum(CALENDAR_SEASONS).optional(),
    weather: z.union([
      z.literal('keep'),
      z.null(),
      z.strictObject({
        id: z.enum(ADMIN_WEATHER_IDS), intensity: z.number().min(0).max(1),
        durationMinutes: z.number().int().min(1).max(10_080),
      }),
    ]),
  }),
  z.strictObject({ action: z.literal('restore'), expectedVersion: revision, version: revision }),
]);