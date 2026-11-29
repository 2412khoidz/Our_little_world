import {
  clockIconKind,
  hourFromTimestamp,
  lighting,
  type LightingPresentationState,
  type TimeOfDayMode,
} from '../donor/ai-farm-xay-nha/dayCyclePresentation';
import { resolveWorldCalendar, type WorldCalendarState } from './worldCalendar';
import type { WorldConditions } from './worldRules';
import type { LivingWorldEnvironment } from './livingWorldState';
import { weatherPresentationForId, weatherPresentationForDay, type WorldWeatherPresentation } from './worldWeatherPresentation';

export type { TimeOfDayMode };
export { loadTimeOfDayMode, saveTimeOfDayMode } from '../donor/ai-farm-xay-nha/dayCyclePresentation';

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

function formatTimeVi(nowMs: number): string {
  return new Date(nowMs).toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' });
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
  mode: TimeOfDayMode;
  sharedTime?: boolean;
  environment?: LivingWorldEnvironment;
  conditions?: WorldConditions;
}): WorldClockPresentation {
  const shared = input.environment;
  if (shared) {
    const { serverNowMs, worldEpochMs, hour, calendarDay, season, dayOfSeason, year } = shared;
    const lightingState = lighting(hour, shared.lightMode ?? 'auto');
    return {
      nowMs: serverNowMs,
      hour,
      lightMode: shared.lightMode ?? 'auto',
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
  const vietnamDayMs = (input.nowMs + 7 * 3_600_000) % 86_400_000;
  const hour = input.conditions?.hour ?? (input.sharedTime ? vietnamDayMs / 3_600_000 : hourFromTimestamp(input.nowMs));
  const lightingState = lighting(hour, input.mode);
  const calendar = input.conditions?.calendar ?? resolveWorldCalendar(input.nowMs, input.worldCreatedAtMs);
  const calendarDay = calendar.totalDay;
  const weather = input.conditions ? weatherPresentationForId(input.conditions.weather.id) : weatherPresentationForDay(
    input.worldId,
    calendarDay,
    input.nowMs,
    input.worldCreatedAtMs,
  );
  if (input.conditions?.weatherIntensity !== undefined) weather.intensity = input.conditions.weatherIntensity;
  return {
    nowMs: input.nowMs,
    hour,
    lightMode: input.mode,
    timeLabelVi: input.sharedTime ? formatSharedHour(hour) : formatTimeVi(input.nowMs),
    calendarDay,
    calendar,
    lighting: lightingState,
    weather,
    clockIcon: clockIconKind(hour, lightingState.night),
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
