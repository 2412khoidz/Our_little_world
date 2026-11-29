import {
  lighting,
  type LightingPresentationState,
  type TimeOfDayMode,
} from '../donor/ai-farm-xay-nha/dayCyclePresentation';
import { resolveWorldCalendar, SEASON_SHORT_VI, type WorldCalendarState } from './worldCalendar';
import { validWorldEpoch, type WorldConditions } from './worldRules';
import { environmentLighting } from './worldEnvironmentPresentation';
import type { LivingWorldEnvironment } from './livingWorldState';
import { weatherPresentationForId, weatherPresentationForDay, type WorldWeatherPresentation } from './worldWeatherPresentation';

export type { TimeOfDayMode };

export interface WorldClockPresentation {
  nowMs: number;
  hour: number;
  lightMode?: TimeOfDayMode;
  timeLabelVi: string;
  calendarDay: number;
  calendar?: WorldCalendarState;
  lighting: LightingPresentationState;
  weather: WorldWeatherPresentation;
  clockIcon: 'sun' | 'moon';
}

export function compactWorldDate(calendar?: WorldCalendarState): string {
  return calendar ? `N${calendar.dayOfSeason} ${SEASON_SHORT_VI[calendar.season]} · Năm ${calendar.year}` : '';
}

function gameLighting(hour: number): LightingPresentationState {
  return { ...lighting(hour, 'auto'), night: environmentLighting(hour).night };
}

function formatSharedHour(hour: number): string {
  const minutes = Math.floor(hour * 60);
  return [Math.floor(minutes / 60), minutes % 60].map(value => String(value).padStart(2, '0')).join(':');
}

/**
 * Single presentation authority: callers pass wall/server `nowMs` from App shell only.
 */
export function resolveWorldClockPresentation(input: {
  nowMs: number;
  worldId: string;
  worldCreatedAtMs: number;
  environment?: LivingWorldEnvironment;
  conditions?: WorldConditions;
}): WorldClockPresentation {
  const shared = input.environment;
  if (shared) {
    const { serverNowMs, worldEpochMs, hour, calendarDay, season, dayOfSeason, year } = shared;
    const lightingState = gameLighting(hour);
    return {
      nowMs: serverNowMs,
      hour,
      lightMode: 'auto',
      timeLabelVi: formatSharedHour(hour),
      calendarDay,
      calendar: shared.calendar ?? { ...resolveWorldCalendar(serverNowMs, worldEpochMs), totalDay: calendarDay, season, dayOfSeason, year },
      lighting: lightingState,
      weather: {
        ...weatherPresentationForId(shared.weatherId),
        kind: shared.weatherKind, intensity: shared.weatherIntensity, wet: shared.wet,
      },
      clockIcon: shared.night ? 'moon' : 'sun',
    };
  }
  const epoch = validWorldEpoch(input.worldCreatedAtMs, input.nowMs) ? input.worldCreatedAtMs : input.nowMs;
  const calendar = input.conditions?.calendar ?? resolveWorldCalendar(input.nowMs, epoch);
  const hour = input.conditions?.hour ?? 24 * calendar.dayElapsedMs / calendar.dayDurationMs;
  const lightingState = gameLighting(hour);
  const calendarDay = calendar.totalDay;
  const weather = input.conditions ? weatherPresentationForId(input.conditions.weather.id) : weatherPresentationForDay(
    input.worldId,
    calendarDay,
    input.nowMs,
    epoch,
  );
  if (input.conditions?.weatherIntensity !== undefined) weather.intensity = input.conditions.weatherIntensity;
  return {
    nowMs: input.nowMs,
    hour,
    lightMode: 'auto',
    timeLabelVi: formatSharedHour(hour),
    calendarDay,
    calendar,
    lighting: lightingState,
    weather,
    clockIcon: lightingState.night >= 0.45 ? 'moon' : 'sun',
  };
}

/** Map donor background + night factor to a Phaser-friendly fullscreen tint. */
export function phaserLightingOverlayFromPresentation(
  presentation: WorldClockPresentation,
): { color: number; alpha: number; weatherDim: number } {
  const { night, backgroundColor } = presentation.lighting;
  const hex = backgroundColor.replace('#', '');
  const color = Number.parseInt(hex, 16);
  const alpha = Math.min(0.42, night * 0.38 + (presentation.weather.kind === 'drizzle' ? 0.08 : 0));
  const weatherDim =
    presentation.weather.kind === 'cloudy' ? 0.06 : presentation.weather.kind === 'drizzle' ? 0.12 : 0;
  return { color, alpha: alpha + weatherDim, weatherDim };
}
