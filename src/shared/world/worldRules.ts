import { WEATHER_DEFS, weatherForWorldDay, weatherRollForWorldDay, type WeatherDef, type WeatherId } from '../donor/webfarmville-c420bc2/weatherRules';
import { CALENDAR_SEASONS, DAYS_PER_SEASON, DEFAULT_CALENDAR_DAY_MS, describeWorldCalendar, resolveWorldCalendar, type CalendarSeason, type WorldCalendarState } from './worldCalendar';

export const ADMIN_WEATHER_IDS = Object.keys(WEATHER_DEFS) as WeatherId[];

export type WeatherWeights = Record<CalendarSeason, Record<WeatherId, number>>;
export const DEFAULT_WEATHER_WEIGHTS: WeatherWeights = {
  spring: { sunny: 38, rain: 24, cloudy: 18, windy: 10, storm: 5, rainbow: 5, snow: 0 },
  summer: { sunny: 44, cloudy: 18, rain: 16, storm: 12, windy: 6, rainbow: 4, snow: 0 },
  fall: { windy: 34, sunny: 24, cloudy: 20, rain: 16, rainbow: 6, storm: 0, snow: 0 },
  winter: { snow: 32, cloudy: 30, windy: 18, sunny: 16, rainbow: 4, rain: 0, storm: 0 },
};

export interface WorldRules {
  dayDurationMs: number;
  daysPerSeason: number;
  speed: number;
  automaticSeasons: boolean;
  weatherWeights: WeatherWeights | null;
}

export const DEFAULT_WORLD_RULES: WorldRules = {
  dayDurationMs: DEFAULT_CALENDAR_DAY_MS, daysPerSeason: DAYS_PER_SEASON,
  speed: 1, automaticSeasons: true, weatherWeights: null,
};

export interface WorldWeatherOverride {
  id: WeatherId;
  intensity: number;
  untilMs: number;
}

export interface WorldRuleRevision {
  version: number;
  atMs: number;
  actor: string;
  rules: WorldRules;
  totalPosition: number;
  seasonPosition: number;
  dayFraction?: number;
  weatherOverride: WorldWeatherOverride | null;
  restoredFrom?: number;
}

export interface WorldConditions {
  rulesVersion: number;
  calendar: WorldCalendarState;
  progressionDay: number;
  weather: WeatherDef;
  weatherIntensity?: number;
  hour: number;
  nextChangeAtMs: number;
}

export interface WorldCalendarMigration {
  version: 1;
  epochMs: number;
  legacyEpochMs: number;
  base: WorldRuleRevision;
  progressionDayOffset: number;
}

export type WorldConditionSource = (nowMs: number) => WorldConditions;

function positions(revision: WorldRuleRevision, atMs: number) {
  const { rules } = revision;
  const days = (atMs - revision.atMs) * rules.speed / rules.dayDurationMs;
  const seasonAnchor = Math.floor(revision.seasonPosition);
  const seasonStart = seasonAnchor - seasonAnchor % rules.daysPerSeason;
  const totalAnchor = Math.floor(revision.totalPosition);
  const phase = revision.dayFraction ?? 0;
  // Preserve the original arithmetic for saved history used by crop growth.
  const total = revision.dayFraction === undefined ? revision.totalPosition + days : phase + days;
  const seasonal = revision.dayFraction === undefined ? revision.seasonPosition + days : phase + days;
  return {
    totalDay: Math.floor(total) + 1 + (revision.dayFraction === undefined ? 0 : totalAnchor),
    seasonalDay: revision.dayFraction === undefined
      ? Math.floor(rules.automaticSeasons ? seasonal : seasonStart + (seasonal - seasonStart) % rules.daysPerSeason)
      : (rules.automaticSeasons ? seasonAnchor + Math.floor(seasonal)
        : seasonStart + (seasonAnchor - seasonStart + Math.floor(seasonal)) % rules.daysPerSeason),
    fraction: total % 1,
  };
}

function configuredWeather(worldId: string, season: CalendarSeason, day: number, weights: WeatherWeights | null) {
  if (!weights) return weatherForWorldDay(worldId, day, season);
  let roll = weatherRollForWorldDay(worldId, day) * 100;
  for (const id of Object.keys(DEFAULT_WEATHER_WEIGHTS[season]) as WeatherId[]) {
    roll -= weights[season][id];
    if (roll < 0) return WEATHER_DEFS[id];
  }
  return WEATHER_DEFS.sunny;
}

/** Project the rules in force at the requested instant, including historical growth intervals. */
export function createWorldConditionSource(
  worldId: string, epochMs: number, history: readonly WorldRuleRevision[] = [], migration?: WorldCalendarMigration,
): WorldConditionSource {
  return (nowMs) => {
    const migrated = migration && nowMs >= migration.base.atMs ? migration : undefined;
    const index = history.findLastIndex((revision) => revision.atMs <= nowMs);
    const saved = history[index];
    const revision = migrated && (!saved || saved.version <= migrated.base.version) ? migrated.base : saved;
    const nextRevision = Math.min(history[index + 1]?.atMs ?? Infinity,
      !migrated && migration ? migration.base.atMs : Infinity);
    if (!revision) {
      const epoch = migration?.legacyEpochMs ?? epochMs;
      const calendar = resolveWorldCalendar(nowMs, epoch);
      return {
        rulesVersion: 0, calendar, progressionDay: calendar.totalDay,
        weather: weatherForWorldDay(worldId, calendar.totalDay, calendar.season),
        hour: 24 * calendar.dayElapsedMs / calendar.dayDurationMs,
        nextChangeAtMs: Math.min(nextRevision, Math.max(epoch, nowMs) + calendar.dayDurationMs - calendar.dayElapsedMs),
      };
    }
    const { rules, weatherOverride } = revision;
    const position = positions(revision, nowMs);
    const elapsed = position.fraction * rules.dayDurationMs;
    const calendar = describeWorldCalendar(position.totalDay, position.seasonalDay, rules.daysPerSeason,
      Math.floor(elapsed), rules.dayDurationMs);
    const progressionDay = calendar.totalDay + (migrated?.progressionDayOffset ?? 0);
    const override = weatherOverride && weatherOverride.untilMs > nowMs ? weatherOverride : null;
    return {
      rulesVersion: revision.version, calendar, progressionDay, hour: position.fraction * 24,
      weather: override ? WEATHER_DEFS[override.id] : configuredWeather(worldId, calendar.season, progressionDay, rules.weatherWeights),
      weatherIntensity: override?.intensity,
      nextChangeAtMs: Math.min(nextRevision, override?.untilMs ?? Infinity,
        rules.speed === 0 ? Infinity : nowMs + Math.max(1, Math.ceil((1 - position.fraction) * rules.dayDurationMs / rules.speed - 1e-7))),
    };
  };
}

export function createWorldRuleRevision(input: {
  worldId: string; epochMs: number; history: readonly WorldRuleRevision[]; nowMs: number; actor: string;
  rules: WorldRules; hour?: number; season?: CalendarSeason; weatherOverride: WorldWeatherOverride | null;
  restoredFrom?: number; migration?: WorldCalendarMigration;
}): WorldRuleRevision {
  const { history, nowMs, rules } = input;
  const current = createWorldConditionSource(input.worldId, input.epochMs, history, input.migration)(nowMs);
  const seasonIndex = input.season ? CALENDAR_SEASONS.indexOf(input.season) : current.calendar.seasonIndex;
  const dayIndex = input.season ? 0 : Math.min(current.calendar.dayOfSeason, rules.daysPerSeason) - 1;
  return {
    version: (history.at(-1)?.version ?? 0) + 1, atMs: nowMs, actor: input.actor, rules,
    totalPosition: current.calendar.totalDay - 1,
    seasonPosition: ((current.calendar.year - 1) * CALENDAR_SEASONS.length + seasonIndex) * rules.daysPerSeason + dayIndex,
    dayFraction: (input.hour ?? current.hour) / 24,
    weatherOverride: input.weatherOverride,
    ...(input.restoredFrom === undefined ? {} : { restoredFrom: input.restoredFrom }),
  };
}

export function validWorldEpoch(epochMs: number | undefined, nowMs: number): epochMs is number {
  return epochMs !== undefined && Number.isSafeInteger(epochMs) && epochMs > 0 && epochMs <= nowMs;
}

/** Keep the original weather and daily-care keys, even when the visible calendar needs a new epoch. */
export function migrateWorldCalendar(input: {
  worldId: string; legacyEpochMs: number; intendedEpochMs: number; createdAtMs: number;
  nowMs: number; history: readonly WorldRuleRevision[];
}): WorldCalendarMigration {
  const prior = input.history.at(-1);
  const nowMs = Math.max(input.nowMs, prior?.atMs ?? 0);
  const legacyEpochMs = Number.isFinite(input.legacyEpochMs) ? input.legacyEpochMs : 0;
  const epochMs = validWorldEpoch(input.intendedEpochMs, nowMs) ? input.intendedEpochMs
    : validWorldEpoch(input.createdAtMs, nowMs) ? input.createdAtMs : nowMs;
  const current = createWorldConditionSource(input.worldId, legacyEpochMs, input.history)(nowMs);
  const rules = prior?.rules ?? DEFAULT_WORLD_RULES;
  const rebase = epochMs !== legacyEpochMs;
  const totalDay = rebase ? resolveWorldCalendar(nowMs, epochMs).totalDay : current.calendar.totalDay;
  const year = rebase ? Math.floor((totalDay - 1) / (rules.daysPerSeason * CALENDAR_SEASONS.length)) + 1 : current.calendar.year;
  return {
    version: 1, epochMs, legacyEpochMs, progressionDayOffset: current.progressionDay - totalDay,
    base: {
      version: prior?.version ?? 0, atMs: nowMs, actor: 'calendar-migration', rules,
      totalPosition: totalDay - 1,
      seasonPosition: ((year - 1) * CALENDAR_SEASONS.length + current.calendar.seasonIndex) * rules.daysPerSeason
        + current.calendar.dayOfSeason - 1,
      dayFraction: current.hour / 24,
      weatherOverride: prior?.weatherOverride ?? null,
    },
  };
}
