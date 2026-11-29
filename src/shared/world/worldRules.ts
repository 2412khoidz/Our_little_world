import { WEATHER_DEFS, weatherForWorldDay, weatherRollForWorldDay, type WeatherDef, type WeatherId } from '../donor/webfarmville-c420bc2/weatherRules';
import { CALENDAR_SEASONS, DAYS_PER_SEASON, DEFAULT_CALENDAR_DAY_MS, describeWorldCalendar, resolveWorldCalendar, type CalendarSeason, type WorldCalendarState } from './worldCalendar';

const HOUR_MS = 3_600_000;
const DAY_MS = 24 * HOUR_MS;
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
  hour: number;
  weatherOverride: WorldWeatherOverride | null;
  restoredFrom?: number;
}

export interface WorldConditions {
  rulesVersion: number;
  calendar: WorldCalendarState;
  weather: WeatherDef;
  weatherIntensity?: number;
  hour: number;
  nextChangeAtMs: number;
}

export type WorldConditionSource = (nowMs: number) => WorldConditions;

export function vietnamWorldHour(nowMs: number) {
  return ((nowMs + 7 * HOUR_MS) % DAY_MS + DAY_MS) % DAY_MS / HOUR_MS;
}

function positions(revision: WorldRuleRevision, atMs: number) {
  const { rules } = revision;
  const elapsed = (atMs - revision.atMs) * rules.speed;
  const days = elapsed / rules.dayDurationMs;
  const seasonStart = Math.floor(revision.seasonPosition / rules.daysPerSeason) * rules.daysPerSeason;
  return {
    total: revision.totalPosition + days,
    seasonal: rules.automaticSeasons
      ? revision.seasonPosition + days
      : seasonStart + (revision.seasonPosition + days - seasonStart) % rules.daysPerSeason,
    hour: (revision.hour + elapsed / HOUR_MS) % 24,
  };
}

function configuredWeather(worldId: string, calendar: WorldCalendarState, weights: WeatherWeights | null) {
  const { season, totalDay } = calendar;
  if (!weights) return weatherForWorldDay(worldId, totalDay, season);
  let roll = weatherRollForWorldDay(worldId, totalDay) * 100;
  for (const id of Object.keys(DEFAULT_WEATHER_WEIGHTS[season]) as WeatherId[]) {
    roll -= weights[season][id];
    if (roll < 0) return WEATHER_DEFS[id];
  }
  return WEATHER_DEFS.sunny;
}

/** Project using the rules in force at the requested instant, including historical growth intervals. */
export function createWorldConditionSource(worldId: string, epochMs: number, history: readonly WorldRuleRevision[] = []): WorldConditionSource {
  return (nowMs) => {
    const index = history.findLastIndex((revision) => revision.atMs <= nowMs);
    const revision = history[index];
    const nextRevision = history[index + 1]?.atMs ?? Infinity;
    if (!revision) {
      const calendar = resolveWorldCalendar(nowMs, epochMs);
      return {
        rulesVersion: 0, calendar, weather: weatherForWorldDay(worldId, calendar.totalDay, calendar.season),
        hour: vietnamWorldHour(nowMs),
        nextChangeAtMs: Math.min(nextRevision, Math.max(epochMs, nowMs) + calendar.dayDurationMs - calendar.dayElapsedMs),
      };
    }
    const { rules, weatherOverride } = revision;
    const position = positions(revision, nowMs);
    const elapsed = (position.total % 1) * rules.dayDurationMs;
    const calendar = describeWorldCalendar(Math.floor(position.total) + 1, Math.floor(position.seasonal), rules.daysPerSeason,
      Math.floor(elapsed), rules.dayDurationMs);
    const override = weatherOverride && weatherOverride.untilMs > nowMs ? weatherOverride : null;
    return {
      rulesVersion: revision.version, calendar, hour: position.hour,
      weather: override ? WEATHER_DEFS[override.id] : configuredWeather(worldId, calendar, rules.weatherWeights),
      weatherIntensity: override?.intensity,
      nextChangeAtMs: Math.min(nextRevision, override?.untilMs ?? Infinity,
        rules.speed === 0 ? Infinity : nowMs + Math.max(1, Math.ceil((rules.dayDurationMs - elapsed) / rules.speed))),
    };
  };
}

export function createWorldRuleRevision(input: {
  worldId: string; epochMs: number; history: readonly WorldRuleRevision[]; nowMs: number; actor: string;
  rules: WorldRules; hour?: number; season?: CalendarSeason; weatherOverride: WorldWeatherOverride | null;
  restoredFrom?: number;
}): WorldRuleRevision {
  const { history, nowMs, rules } = input;
  const previous = history.at(-1);
  const current = createWorldConditionSource(input.worldId, input.epochMs, history)(nowMs);
  const fraction = previous ? positions(previous, nowMs).total % 1 : current.calendar.dayElapsedMs / current.calendar.dayDurationMs;
  const seasonIndex = input.season ? CALENDAR_SEASONS.indexOf(input.season) : current.calendar.seasonIndex;
  const dayIndex = input.season ? 0 : Math.min(current.calendar.dayOfSeason, rules.daysPerSeason) - 1;
  return {
    version: (previous?.version ?? 0) + 1, atMs: nowMs, actor: input.actor, rules,
    totalPosition: current.calendar.totalDay - 1 + fraction,
    seasonPosition: ((current.calendar.year - 1) * CALENDAR_SEASONS.length + seasonIndex) * rules.daysPerSeason + dayIndex + fraction,
    hour: input.hour ?? current.hour,
    weatherOverride: input.weatherOverride,
    ...(input.restoredFrom === undefined ? {} : { restoredFrom: input.restoredFrom }),
  };
}